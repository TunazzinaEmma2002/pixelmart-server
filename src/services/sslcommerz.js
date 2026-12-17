import { HttpError } from "../utils/httpError.js";

// Small client for SSLCommerz. Sandbox and live use the same API on different hosts.
export function makeSslCommerz(ctx) {
  const { config } = ctx;
  const base = config.ssl.isLive ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
  const need = () => {
    if (!config.ssl.storeId || !config.ssl.storePassword) throw new HttpError(503, "Payment gateway is not configured yet", "GATEWAY_NOT_CONFIGURED");
  };

  // Step 1: ask SSLCommerz for a payment page address
  async function createSession(fields) {
    need();
    const body = new URLSearchParams({ store_id: config.ssl.storeId, store_passwd: config.ssl.storePassword, ...fields });
    let json;
    try {
      const r = await ctx.fetch(`${base}/gwprocess/v4/api.php`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
      json = await r.json();
    } catch {
      throw new HttpError(502, "Could not reach the payment gateway. Please try again.", "GATEWAY_UNREACHABLE");
    }
    if (json.status !== "SUCCESS" || !json.GatewayPageURL) throw new HttpError(502, json.failedreason || "The payment gateway rejected the request", "GATEWAY_REJECTED");
    return json;
  }

  // Step 3: after the buyer pays, ask SSLCommerz directly if the payment is real (never trust the browser)
  async function validate(valId) {
    need();
    const url = `${base}/validator/api/validationserverAPI.php?${new URLSearchParams({ val_id: valId, store_id: config.ssl.storeId, store_passwd: config.ssl.storePassword, format: "json" })}`;
    try {
      const r = await ctx.fetch(url);
      return await r.json();
    } catch {
      throw new HttpError(502, "Could not validate the payment", "GATEWAY_UNREACHABLE");
    }
  }
  return { createSession, validate };
}
