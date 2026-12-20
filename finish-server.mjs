// Run inside the pixelmart-server folder:  node finish-server.mjs
// Updates README with live links, demo accounts and Stripe wording.
import fs from "node:fs";

const CLIENT = "https://pixelmart-client-silk.vercel.app";
const SERVER = "https://pixelmart-server-kohl.vercel.app";
const p = "README.md";
let r = fs.readFileSync(p, "utf8");

r = r.replace("https://YOUR-SERVER.vercel.app  *(replace after deploy)*", SERVER);
r = r.replace("https://YOUR-CLIENT.vercel.app", CLIENT);
r = r.replace("checkout through **SSLCommerz**", "checkout through **Stripe** (test mode)");
r = r.replace("| SERVER_URL | Public URL of this server (SSLCommerz callbacks) |", "| SERVER_URL | Public URL of this server (payment return links) |");
r = r.replace("| SSLCOMMERZ_STORE_ID / PASSWORD / IS_LIVE | Sandbox store credentials |", "| STRIPE_SECRET_KEY / STRIPE_BDT_PER_USD | Stripe test secret key (sk_test_...) / BDT per USD rate (default 120) |");
r = r.replace("the SSLCommerz validator API, `tran_id` and amount are checked", "the Stripe Checkout session is verified on the server (payment status, `tran_id`, currency and amount)");

if (!r.includes("## Demo accounts")) {
  const demo = `## Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | admin@pixelmart.com | Demo@123 |
| Seller | seller@pixelmart.com | Demo@123 |
| Buyer | buyer@pixelmart.com | Demo@123 |

**Test payment (Stripe test mode):** card \`4242 4242 4242 4242\`, any future expiry date, any CVC. No real money is charged.

`;
  r = r.replace("## Features", demo + "## Features");
}
r = r.replace(/SSLCommerz/g, "Stripe");
fs.writeFileSync(p, r);
console.log("updated", p, "\nDone. Now commit and push.");
