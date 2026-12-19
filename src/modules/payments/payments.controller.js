import { makeStripe } from "../../services/stripe.js";

// Keep only safe facts from the gateway answer (no card numbers are ever sent to us).
const safeSession = (s) => ({ id: s.id, payment_status: s.payment_status, amount_total: s.amount_total, currency: s.currency, payment_intent: s.payment_intent, client_reference_id: s.client_reference_id });

/**
 * The single place where an order becomes "paid".
 * It asks Stripe for the checkout session and compares reference, currency and amount with OUR order.
 * The success page can be opened twice, so this is safe to run twice.
 */
export async function finalizePayment(req, src) {
  const db = req.db;
  const tranId = String(src.tran_id || "");
  const order = tranId && (await db.collection("orders").findOne({ tranId }));
  if (!order) return { ok: false, tranId };
  if (order.paymentStatus === "paid") return { ok: true, tranId, order };
  if (!src.session_id) return { ok: false, tranId, order };

  const stripe = makeStripe(req.ctx);
  let s;
  try { s = await stripe.retrieve(String(src.session_id)); } catch { return { ok: false, tranId, order }; }
  const good = s.payment_status === "paid" && s.client_reference_id === order.tranId && s.currency === "usd" && s.amount_total === stripe.toCents(order.total);
  if (!good) {
    await db.collection("payments").updateOne({ tranId }, { $set: { status: "invalid", validation: safeSession(s), validatedAt: new Date() } });
    await db.collection("orders").updateOne({ _id: order._id, paymentStatus: { $ne: "paid" } }, { $set: { paymentStatus: "failed", orderStatus: "failed" } });
    return { ok: false, tranId, order };
  }
  const paid = await db.collection("orders").findOneAndUpdate(
    { _id: order._id, paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "paid", orderStatus: "completed", paidAt: new Date() } },
    { returnDocument: "after" },
  );
  if (paid) {
    await db.collection("payments").updateOne({ tranId }, { $set: { status: "valid", valId: s.id, bankTranId: String(s.payment_intent || ""), cardType: "Card (Stripe)", validation: safeSession(s), validatedAt: new Date() } });
    for (const it of paid.items) await db.collection("products").updateOne({ _id: it.productId }, { $inc: { totalSales: 1 } });
  }
  return { ok: true, tranId, order: paid || order };
}

const go = (req, res, path, tranId) => res.redirect(303, `${req.ctx.config.clientUrl}/payment/${path}?tran_id=${encodeURIComponent(tranId || "")}`);

export async function success(req, res) {
  const r = await finalizePayment(req, req.query);
  go(req, res, r.ok ? "success" : "failed", r.tranId);
}
async function markUnpaid(req, status) {
  const tranId = String(req.query.tran_id || "");
  if (!tranId) return tranId;
  await req.db.collection("orders").updateOne({ tranId, paymentStatus: "unpaid" }, { $set: { paymentStatus: status, orderStatus: status } });
  await req.db.collection("payments").updateOne({ tranId, status: "initiated" }, { $set: { status, validatedAt: new Date() } });
  return tranId;
}
export async function fail(req, res) { go(req, res, "failed", await markUnpaid(req, "failed")); }
export async function cancel(req, res) { go(req, res, "cancelled", await markUnpaid(req, "cancelled")); }
