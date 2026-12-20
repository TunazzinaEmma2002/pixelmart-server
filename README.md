# PixelMart Server

REST API for **PixelMart – Digital Product Marketplace**, where creators sell digital assets and buyers purchase and download them securely.

- **Live API:** https://pixelmart-server-kohl.vercel.app
- **Live site:** https://pixelmart-client-silk.vercel.app
- **Client repository:** https://github.com/TunazzinaEmma2002/pixelmart-client
- **Server repository:** https://github.com/TunazzinaEmma2002/pixelmart-server

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | admin@pixelmart.com | Demo@123 |
| Seller | seller@pixelmart.com | Demo@123 |
| Buyer | buyer@pixelmart.com | Demo@123 |

**Test payment (Stripe test mode):** use card `4242 4242 4242 4242`, any future expiry date (for example `12/30`), any 3 digit CVC and any name or email. No real money is charged.

## Features
- Role-based API: **Admin / Seller / Buyer** (new users are Buyers by default).
- **Public:** explore with server-side search, filters (category, price, rating, file type), sort and pagination; featured, trending, compare, creators, public stats.
- **Seller:** private file upload (MongoDB GridFS), product CRUD (important edits send a product back to review), sales, earnings (10% commission, 90% to the seller), reviews and monthly chart data.
- **Buyer:** checkout with **Stripe** (test mode), purchases, secure download (only the paying owner), verified reviews (one per product), wishlist.
- **Admin:** users (role, block / unblock, last admin is protected), seller applications, product moderation, orders, payments, reviews, categories, overview aggregations.
- **AI recommendations** with Google Gemini (key stays on the server, rate limited, keyword fallback if the AI fails).
- Helmet, CORS allow-list, zod validation, central error handler and MongoDB indexes.

## npm packages
`express`, `cors`, `helmet`, `dotenv`, `mongodb`, `jose`, `multer`, `zod`

## How authentication is verified (Better Auth → Express)
1. Better Auth lives in the Next.js client with the `jwt` plugin. After login the browser asks `authClient.token()` and sends `Authorization: Bearer <jwt>` to this server.
2. `middleware/auth.js` verifies the token with **jose** `createRemoteJWKSet(AUTH_URL/api/auth/jwks)` (signature, issuer, audience and expiry).
3. The user is loaded from the MongoDB `user` collection. **Role and blocked status always come from the database**, never from the token or request body.
4. `verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer` protect the routes.

## Payment flow (Stripe)
1. Checkout: the browser sends only product ids; the server calculates the price, creates an unpaid order and a Stripe Checkout session.
2. After payment Stripe returns the buyer to `/api/payments/success`; the server asks Stripe for the session and checks payment status, order reference, currency and amount before marking the order paid. The step is idempotent.
3. Prices are in BDT on the site. Stripe charges the same amount in USD at a fixed demo rate (`STRIPE_BDT_PER_USD`, default 120).

## Environment variables
Copy `.env.example` to `.env`. Secrets are never committed.

| Name | Meaning |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | MongoDB Atlas connection string and database name (same database as the client) |
| `CLIENT_URL` | client URL(s), comma separated (CORS) |
| `AUTH_URL` | client URL where Better Auth runs (JWKS and issuer) |
| `SERVER_URL` | public URL of this server (payment return links) |
| `STRIPE_SECRET_KEY` | Stripe test secret key (`sk_test_...`) |
| `STRIPE_BDT_PER_USD` | BDT per USD rate, default 120 |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Google AI Studio key and model (`gemini-3.5-flash-lite`) |
| `COMMISSION_RATE` | default 0.1 |

## Run locally
```bash
npm install
npm run dev      # http://localhost:5000
npm run seed     # demo categories, 40 products, orders and reviews
```

## Challenges implemented
- **Server-side search, filter, sort and pagination** in `modules/products`.
- **Aggregations and indexes:** dashboards, charts and earnings use `$group`, `$lookup`, `$dateToString`; indexes are listed with reasons in `src/config/indexes.js`.
- **Payment safety:** price is calculated on the server and the Stripe session is verified (status, reference, currency, amount).
- **Private files:** never exposed in public product JSON; streamed from GridFS only to the paying owner.

## Notes
- Vercel accepts about 4.5 MB per request, so product files are limited to **4 MB**.
- Vercel entry: `api/index.js` with a rewrite in `vercel.json`.
