import { z } from "zod";
import { badRequest, conflict, forbidden, notFound } from "../../utils/httpError.js";
import { oid, round2, finalPrice, pageParams, pageMeta, orderNo, escapeRegex } from "../../utils/helpers.js";
import { makeSslCommerz } from "../../services/sslcommerz.js";
import { streamFile } from "../files/files.controller.js";

// What the browser may see: never the private file reference
export const publicOrder = (o) => ({ ...o, items: o.items.map(({ fileId, ...rest }) => rest) });

const checkoutSchema = z.object({ productIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1, "Your cart is empty").max(20) });

/**
 * Checkout: the server decides the price. The browser only sends product ids.
 * 1) create an unpaid order  2) ask SSLCommerz for a payment page  3) send the page address back.
 */
export async function checkout(req, res) {
  const { productIds } = checkoutSchema.parse(req.body);
  const ids = [...new Set(productIds)].map(oid);
  const products = await req.db.collection("products").find({ _id: { $in: ids }, status: "approved" }).toArray();
  if (products.length !== ids.length) throw badRequest("Some products in your cart are no longer available");

  const owned = await req.db.collection("orders").find({ buyerId: req.user._id, paymentStatus: "paid", "items.productId": { $in: ids } }).toArray();
  if (owned.length) {
    const have = new Set(owned.flatMap((o) => o.items.map((i) => String(i.productId))));
    const dup = products.find((p) => have.has(String(p._id)));
    if (dup) throw conflict(`You already own "${dup.name}". Download it from your purchases.`);
  }

  const rate = req.ctx.config.commissionRate;
  const items = products.map((p) => {
    const price = finalPrice(p);
    const commission = round2(price * rate);
    return { productId: p._id, name: p.name, thumbnail: p.thumbnail, sellerId: p.sellerId, sellerName: p.sellerName, regularPrice: p.price, price, commission, sellerEarning: round2(price - commission), fileId: p.fileId, fileName: p.fileName, downloadCount: 0, lastDownloadAt: null };
  });
  const subtotal = round2(items.reduce((s, i) => s + i.regularPrice, 0));
  const total = round2(items.reduce((s, i) => s + i.price, 0));
  const tranId = `PM${Date.now()}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const order = {
    orderNo: orderNo(), tranId, buyerId: req.user._id, buyerName: req.user.name, buyerEmail: req.user.email,
    items, subtotal, discount: round2(subtotal - total), total, currency: "BDT",
    paymentStatus: "unpaid", orderStatus: "pending", createdAt: new Date(), paidAt: null,
  };
  const { insertedId } = await req.db.collection("orders").insertOne(order);
  await req.db.collection("payments").insertOne({
    orderId: insertedId, tranId, buyerId: req.user._id, buyerName: req.user.name, buyerEmail: req.user.email,
    gateway: "SSLCommerz", amount: total, currency: "BDT", status: "initiated", createdAt: new Date(), validatedAt: null,
  });

  const { serverUrl } = req.ctx.config;
  try {
    const session = await makeSslCommerz(req.ctx).createSession({
      total_amount: total.toFixed(2), currency: "BDT", tran_id: tranId,
      success_url: `${serverUrl}/api/payments/success`, fail_url: `${serverUrl}/api/payments/fail`,
      cancel_url: `${serverUrl}/api/payments/cancel`, ipn_url: `${serverUrl}/api/payments/ipn`,
      shipping_method: "NO", product_name: items.map((i) => i.name).join(", ").slice(0, 200), product_category: "digital", product_profile: "non-physical-goods",
      cus_name: req.user.name, cus_email: req.user.email, cus_add1: "Dhaka", cus_city: "Dhaka", cus_country: "Bangladesh", cus_phone: "01700000000",
    });
    res.status(201).json({ success: true, data: { orderId: insertedId, tranId, total, gatewayUrl: session.GatewayPageURL } });
  } catch (e) {
    await req.db.collection("orders").updateOne({ _id: insertedId }, { $set: { paymentStatus: "failed", orderStatus: "failed" } });
    await req.db.collection("payments").updateOne({ tranId }, { $set: { status: "failed", failureReason: e.message } });
    throw e;
  }
}

export async function listMine(req, res) {
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const filter = { buyerId: req.user._id };
  if (req.query.paymentStatus && req.query.paymentStatus !== "all") filter.paymentStatus = String(req.query.paymentStatus);
  const col = req.db.collection("orders");
  const [total, data] = await Promise.all([col.countDocuments(filter), col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()]);
  res.json({ success: true, data: data.map(publicOrder), pagination: pageMeta(total, page, limit) });
}

async function loadOrder(req, id) {
  const o = id && (await req.db.collection("orders").findOne({ _id: id }));
  if (!o) throw notFound("Order not found");
  if (req.user.role !== "admin" && String(o.buyerId) !== String(req.user._id)) throw forbidden("This is not your order", "NOT_OWNER");
  return o;
}

export async function getOne(req, res) {
  const o = await loadOrder(req, oid(req.params.id));
  const payment = await req.db.collection("payments").findOne({ orderId: o._id }, { projection: { validation: 0 } });
  res.json({ success: true, data: { ...publicOrder(o), payment } });
}

export async function getByTran(req, res) {
  const o = await req.db.collection("orders").findOne({ tranId: String(req.params.tranId) });
  if (!o || String(o.buyerId) !== String(req.user._id)) throw notFound("Order not found");
  res.json({ success: true, data: publicOrder(o) });
}

export async function download(req, res) {
  const o = await loadOrder(req, oid(req.params.id));
  if (req.user.role === "admin") throw forbidden("Admins cannot download buyer files", "WRONG_ROLE");
  if (o.paymentStatus !== "paid") throw forbidden("Payment is not completed for this order", "NOT_PAID");
  const idx = o.items.findIndex((i) => String(i.productId) === req.params.productId);
  if (idx < 0) throw notFound("This product is not in the order");
  const item = o.items[idx];
  const ok = await streamFile(req, res, item.fileId, item.fileName);
  if (!ok) throw notFound("The file is no longer available");
  await req.db.collection("orders").updateOne({ _id: o._id }, { $set: { [`items.${idx}.lastDownloadAt`]: new Date() }, $inc: { [`items.${idx}.downloadCount`]: 1 } });
}
export { escapeRegex };
