import { makeSslCommerz } from "../../services/sslcommerz.js";
import { round2 } from "../../utils/helpers.js";

const VALID = ["VALID", "VALIDATED"];

// Keep only safe facts from the gateway answer (no passwords, no card numbers).
const safeValidation = (v) => ({
  status: v.status, tran_date: v.tran_date, tran_id: v.tran_id, val_id: v.val_id, amount: v.amount,
  store_amount: v.store_amount, currency: v.currency_type || v.currency, bank_tran_id: v.bank_tran_id,
  card_type: v.card_type, risk_level: v.risk_level, risk_title: v.risk_title,
});

/**
 * The single place where an order becomes "paid".
 * It asks SSLCommerz to validate the payment and compares transaction id and amount with OUR order.
 * Success page and IPN may both arrive, so this is safe to run twice.
 */
export async function finalizePayment(req, src) {
  const db = req.db;
  const tranId = String(src.tran_id || "");
  const order = tranId && (await db.collection("orders").findOne({ tranId }));
  if (!order) return { ok: false, tranId };
  if (order.paymentStatus === "paid") return { ok: true, tranId, order };
  if (!src.val_id) return { ok: false, tranId, order };

  const v = await makeSslCommerz(req.ctx).validate(String(src.val_id));
  const amount = Number(v.currency_amount ?? v.amount);
  const good = VALID.includes(v.status) && v.tran_id === order.tranId && Math.abs(amount - order.total) < 0.01;
  if (!good) {
    await db.collection("payments").updateOne({ tranId }, { $set: { status: "invalid", validation: safeValidation(v), validatedAt: new Date() } });
    await db.collection("orders").updateOne({ _id: order._id, paymentStatus: { $ne: "paid" } }, { $set: { paymentStatus: "failed", orderStatus: "failed" } });
    return { ok: false, tranId, order };
  }
  const paid = await db.collection("orders").findOneAndUpdate(
    { _id: order._id, paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "paid", orderStatus: "completed", paidAt: new Date() } },
    { returnDocument: "after" },
  );
  if (paid) {
    await db.collection("payments").updateOne({ tranId }, { $set: { status: "valid", valId: v.val_id, bankTranId: v.bank_tran_id || "", cardType: v.card_type || "", validation: safeValidation(v), validatedAt: new Date() } });
    for (const it of paid.items) await db.collection("products").updateOne({ _id: it.productId }, { $inc: { totalSales: 1 } });
  }
  return { ok: true, tranId, order: paid || order };
}

const go = (req, res, path, tranId) => res.redirect(303, `${req.ctx.config.clientUrl}/payment/${path}?tran_id=${encodeURIComponent(tranId || "")}`);
const input = (req) => ({ ...req.query, ...req.body });

export async function success(req, res) {
  const r = await finalizePayment(req, input(req));
  go(req, res, r.ok ? "success" : "failed", r.tranId);
}
async function markUnpaid(req, status) {
  const tranId = String(input(req).tran_id || "");
  if (!tranId) return tranId;
  await req.db.collection("orders").updateOne({ tranId, paymentStatus: "unpaid" }, { $set: { paymentStatus: status, orderStatus: status } });
  await req.db.collection("payments").updateOne({ tranId, status: "initiated" }, { $set: { status, validatedAt: new Date() } });
  return tranId;
}
export async function fail(req, res) { go(req, res, "failed", await markUnpaid(req, "failed")); }
export async function cancel(req, res) { go(req, res, "cancelled", await markUnpaid(req, "cancelled")); }
export async function ipn(req, res) {
  const r = await finalizePayment(req, input(req));
  res.status(200).send(r.ok ? "OK" : "IGNORED");
}
export { round2 };
