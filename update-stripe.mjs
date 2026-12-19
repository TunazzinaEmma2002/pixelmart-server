// Run inside the pixelmart-server folder:  node update-stripe.mjs
// Switches payments from SSLCommerz to Stripe Checkout (test mode). Safe to run twice.
import fs from "node:fs";
import path from "node:path";

const files = {"src/services/stripe.js": "import { HttpError } from \"../utils/httpError.js\";\n\n// Small Stripe Checkout client (plain REST calls, no extra npm package).\n// Test keys (sk_test_...) never move real money. Prices are in BDT on the site; Stripe charges the same\n// amount in US dollars using a fixed rate (STRIPE_BDT_PER_USD) because test cards are dollar based.\nexport function makeStripe(ctx) {\n  const { config } = ctx;\n  const need = () => {\n    if (!config.stripe.secretKey) throw new HttpError(503, \"Payment gateway is not configured yet\", \"GATEWAY_NOT_CONFIGURED\");\n  };\n  const auth = () => ({ Authorization: `Bearer ${config.stripe.secretKey}` });\n  const toCents = (bdt) => Math.max(50, Math.round((Number(bdt) / config.stripe.bdtPerUsd) * 100)); // Stripe minimum is 50 cents\n\n  // Step 1: ask Stripe for a hosted payment page\n  async function createSession({ tranId, orderNo, total, email, successUrl, cancelUrl }) {\n    need();\n    const body = new URLSearchParams({\n      mode: \"payment\",\n      \"line_items[0][quantity]\": \"1\",\n      \"line_items[0][price_data][currency]\": \"usd\",\n      \"line_items[0][price_data][unit_amount]\": String(toCents(total)),\n      \"line_items[0][price_data][product_data][name]\": `PixelMart order ${orderNo}`,\n      success_url: successUrl,\n      cancel_url: cancelUrl,\n      client_reference_id: tranId,\n      customer_email: email,\n      \"metadata[tranId]\": tranId,\n    });\n    let r, json;\n    try {\n      r = await ctx.fetch(\"https://api.stripe.com/v1/checkout/sessions\", { method: \"POST\", headers: { ...auth(), \"Content-Type\": \"application/x-www-form-urlencoded\" }, body });\n      json = await r.json();\n    } catch {\n      throw new HttpError(502, \"Could not reach the payment gateway. Please try again.\", \"GATEWAY_UNREACHABLE\");\n    }\n    if (!r.ok || !json.url) throw new HttpError(502, json?.error?.message || \"The payment gateway rejected the request\", \"GATEWAY_REJECTED\");\n    return json;\n  }\n\n  // Step 3: after the buyer returns, ask Stripe directly if the payment is real (never trust the browser)\n  async function retrieve(sessionId) {\n    need();\n    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new HttpError(400, \"Invalid payment session\", \"BAD_SESSION\");\n    try {\n      const r = await ctx.fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, { headers: auth() });\n      return await r.json();\n    } catch {\n      throw new HttpError(502, \"Could not verify the payment\", \"GATEWAY_UNREACHABLE\");\n    }\n  }\n  return { createSession, retrieve, toCents };\n}\n", "src/modules/payments/payments.controller.js": "import { makeStripe } from \"../../services/stripe.js\";\n\n// Keep only safe facts from the gateway answer (no card numbers are ever sent to us).\nconst safeSession = (s) => ({ id: s.id, payment_status: s.payment_status, amount_total: s.amount_total, currency: s.currency, payment_intent: s.payment_intent, client_reference_id: s.client_reference_id });\n\n/**\n * The single place where an order becomes \"paid\".\n * It asks Stripe for the checkout session and compares reference, currency and amount with OUR order.\n * The success page can be opened twice, so this is safe to run twice.\n */\nexport async function finalizePayment(req, src) {\n  const db = req.db;\n  const tranId = String(src.tran_id || \"\");\n  const order = tranId && (await db.collection(\"orders\").findOne({ tranId }));\n  if (!order) return { ok: false, tranId };\n  if (order.paymentStatus === \"paid\") return { ok: true, tranId, order };\n  if (!src.session_id) return { ok: false, tranId, order };\n\n  const stripe = makeStripe(req.ctx);\n  let s;\n  try { s = await stripe.retrieve(String(src.session_id)); } catch { return { ok: false, tranId, order }; }\n  const good = s.payment_status === \"paid\" && s.client_reference_id === order.tranId && s.currency === \"usd\" && s.amount_total === stripe.toCents(order.total);\n  if (!good) {\n    await db.collection(\"payments\").updateOne({ tranId }, { $set: { status: \"invalid\", validation: safeSession(s), validatedAt: new Date() } });\n    await db.collection(\"orders\").updateOne({ _id: order._id, paymentStatus: { $ne: \"paid\" } }, { $set: { paymentStatus: \"failed\", orderStatus: \"failed\" } });\n    return { ok: false, tranId, order };\n  }\n  const paid = await db.collection(\"orders\").findOneAndUpdate(\n    { _id: order._id, paymentStatus: { $ne: \"paid\" } },\n    { $set: { paymentStatus: \"paid\", orderStatus: \"completed\", paidAt: new Date() } },\n    { returnDocument: \"after\" },\n  );\n  if (paid) {\n    await db.collection(\"payments\").updateOne({ tranId }, { $set: { status: \"valid\", valId: s.id, bankTranId: String(s.payment_intent || \"\"), cardType: \"Card (Stripe)\", validation: safeSession(s), validatedAt: new Date() } });\n    for (const it of paid.items) await db.collection(\"products\").updateOne({ _id: it.productId }, { $inc: { totalSales: 1 } });\n  }\n  return { ok: true, tranId, order: paid || order };\n}\n\nconst go = (req, res, path, tranId) => res.redirect(303, `${req.ctx.config.clientUrl}/payment/${path}?tran_id=${encodeURIComponent(tranId || \"\")}`);\n\nexport async function success(req, res) {\n  const r = await finalizePayment(req, req.query);\n  go(req, res, r.ok ? \"success\" : \"failed\", r.tranId);\n}\nasync function markUnpaid(req, status) {\n  const tranId = String(req.query.tran_id || \"\");\n  if (!tranId) return tranId;\n  await req.db.collection(\"orders\").updateOne({ tranId, paymentStatus: \"unpaid\" }, { $set: { paymentStatus: status, orderStatus: status } });\n  await req.db.collection(\"payments\").updateOne({ tranId, status: \"initiated\" }, { $set: { status, validatedAt: new Date() } });\n  return tranId;\n}\nexport async function fail(req, res) { go(req, res, \"failed\", await markUnpaid(req, \"failed\")); }\nexport async function cancel(req, res) { go(req, res, \"cancelled\", await markUnpaid(req, \"cancelled\")); }\n", "src/modules/payments/payments.routes.js": "import { Router } from \"express\";\nimport * as c from \"./payments.controller.js\";\n\n// Stripe sends the buyer's browser back to one of these addresses after the hosted payment page.\nconst router = Router();\nrouter.get(\"/success\", c.success);\nrouter.get(\"/cancel\", c.cancel);\nrouter.get(\"/fail\", c.fail);\nexport default router;\n"};
for (const [p, content] of Object.entries(files)) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  console.log("written", p);
}

// 1) orders.controller.js: use Stripe to create the payment page
let p = "src/modules/orders/orders.controller.js";
let s = fs.readFileSync(p, "utf8");
if (!s.includes("makeStripe")) {
  s = s.replace('import { makeSslCommerz } from "../../services/sslcommerz.js";', 'import { makeStripe } from "../../services/stripe.js";');
  s = s.replace('gateway: "SSLCommerz"', 'gateway: "Stripe"');
  const a = s.indexOf("  const { serverUrl } = req.ctx.config;");
  const endMark = "gatewayUrl: session.GatewayPageURL } });";
  const b = s.indexOf(endMark) + endMark.length;
  if (a < 0 || b < endMark.length) throw new Error("Could not find the SSLCommerz block in orders.controller.js");
  const block = `  const { serverUrl } = req.ctx.config;
  try {
    const session = await makeStripe(req.ctx).createSession({
      tranId, orderNo: order.orderNo, total, email: req.user.email,
      successUrl: \`\${serverUrl}/api/payments/success?tran_id=\${tranId}&session_id={CHECKOUT_SESSION_ID}\`,
      cancelUrl: \`\${serverUrl}/api/payments/cancel?tran_id=\${tranId}\`,
    });
    res.status(201).json({ success: true, data: { orderId: insertedId, tranId, total, gatewayUrl: session.url } });`;
  s = s.slice(0, a) + block + s.slice(b);
  fs.writeFileSync(p, s);
  console.log("patched", p);
}

// 2) env.js: read the Stripe settings
p = "src/config/env.js";
s = fs.readFileSync(p, "utf8");
if (!s.includes("STRIPE_SECRET_KEY")) {
  s = s.replace("    gemini:", '    stripe: { secretKey: env.STRIPE_SECRET_KEY || "", bdtPerUsd: Number(env.STRIPE_BDT_PER_USD) || 120 },\n    gemini:');
  s = s.replace("gemini-2.5-flash", "gemini-3.5-flash-lite");
  fs.writeFileSync(p, s);
  console.log("patched", p);
}

// 3) .env.example: Stripe placeholder (fake, no secrets)
p = ".env.example";
if (fs.existsSync(p)) {
  s = fs.readFileSync(p, "utf8");
  if (!s.includes("STRIPE_SECRET_KEY")) {
    s += "\n# ---- Stripe (test mode: sk_test_...) ----\nSTRIPE_SECRET_KEY=\n# Prices are in BDT on the site; Stripe charges the same amount in USD at this fixed rate\nSTRIPE_BDT_PER_USD=120\n";
    fs.writeFileSync(p, s);
    console.log("patched", p);
  }
}
console.log("\nDone. Now add STRIPE_SECRET_KEY=sk_test_... to your .env and restart: npm run dev");
