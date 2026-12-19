import { HttpError } from "../utils/httpError.js";

// Small Stripe Checkout client (plain REST calls, no extra npm package).
// Test keys (sk_test_...) never move real money. Prices are in BDT on the site; Stripe charges the same
// amount in US dollars using a fixed rate (STRIPE_BDT_PER_USD) because test cards are dollar based.
export function makeStripe(ctx) {
  const { config } = ctx;
  const need = () => {
    if (!config.stripe.secretKey) throw new HttpError(503, "Payment gateway is not configured yet", "GATEWAY_NOT_CONFIGURED");
  };
  const auth = () => ({ Authorization: `Bearer ${config.stripe.secretKey}` });
  const toCents = (bdt) => Math.max(50, Math.round((Number(bdt) / config.stripe.bdtPerUsd) * 100)); // Stripe minimum is 50 cents

  // Step 1: ask Stripe for a hosted payment page
  async function createSession({ tranId, orderNo, total, email, successUrl, cancelUrl }) {
    need();
    const body = new URLSearchParams({
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(toCents(total)),
      "line_items[0][price_data][product_data][name]": `PixelMart order ${orderNo}`,
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: tranId,
      customer_email: email,
      "metadata[tranId]": tranId,
    });
    let r, json;
    try {
      r = await ctx.fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { ...auth(), "Content-Type": "application/x-www-form-urlencoded" }, body });
      json = await r.json();
    } catch {
      throw new HttpError(502, "Could not reach the payment gateway. Please try again.", "GATEWAY_UNREACHABLE");
    }
    if (!r.ok || !json.url) throw new HttpError(502, json?.error?.message || "The payment gateway rejected the request", "GATEWAY_REJECTED");
    return json;
  }

  // Step 3: after the buyer returns, ask Stripe directly if the payment is real (never trust the browser)
  async function retrieve(sessionId) {
    need();
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new HttpError(400, "Invalid payment session", "BAD_SESSION");
    try {
      const r = await ctx.fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, { headers: auth() });
      return await r.json();
    } catch {
      throw new HttpError(502, "Could not verify the payment", "GATEWAY_UNREACHABLE");
    }
  }
  return { createSession, retrieve, toCents };
}
