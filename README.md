# PixelMart Server

REST API for **PixelMart – Digital Product Marketplace**, where creators sell digital assets (UI kits, fonts, e-books, templates…) and buyers purchase and download them securely.

- **Live API:** https://pixelmart-server-kohl.vercel.app
- **Client repo:** https://github.com/TunazzinaEmma2002/pixelmart-client
- **Live site:** https://pixelmart-client-silk.vercel.app

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | admin@pixelmart.com | Demo@123 |
| Seller | seller@pixelmart.com | Demo@123 |
| Buyer | buyer@pixelmart.com | Demo@123 |

**Test payment (Stripe test mode):** card `4242 4242 4242 4242`, any future expiry date, any CVC. No real money is charged.

## Features
- Role-based API: **Admin / Seller / Buyer** (new users are Buyers by default)
- Public: explore with **server-side** search, filter (category, price, rating, file type), sort and pagination; featured, trending, compare, creators, public stats
- Seller: private file upload (MongoDB **GridFS**), product CRUD (edits to important fields send the product back to review), sales, earnings (10% commission / 90% net), reviews, monthly charts data
- Buyer: checkout through **Stripe** (test mode), purchases, secure download (only the paying owner), verified reviews (one per product), wishlist
- Admin: users (role, block/unblock, last admin is protected), seller applications, product moderation (approve/reject with reason/archive/delete), orders, payments, reviews (remove with reason), categories, overview aggregations
- **AI recommendations** with Google Gemini (key stays on the server, rate limited, keyword fallback if AI fails)
- Helmet, CORS allow-list, zod validation, central error handler, MongoDB indexes

## Packages
express, cors, helmet, dotenv, mongodb, jose, multer, zod

## How authentication is verified (Better Auth → Express)
1. Better Auth lives in the Next.js client with the `jwt` plugin. After login the browser asks `authClient.token()` and sends `Authorization: Bearer <jwt>` to this server.
2. `middleware/auth.js` verifies the token with **jose** `createRemoteJWKSet(AUTH_URL/api/auth/jwks)` (signature, issuer and audience = `AUTH_URL`, expiry).
3. The user is then loaded from the MongoDB `user` collection. **Role and blocked status always come from the database**, never from the token or the request body.
4. `verifyToken`, `verifyAdmin`, `verifySeller`, `verifyBuyer` guard routes. Error codes: `NO_TOKEN`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `USER_NOT_FOUND`, `ACCOUNT_BLOCKED`, `WRONG_ROLE`.

## Environment variables
Copy `.env.example` to `.env`:

| Name | Meaning |
|---|---|
| MONGODB_URI / MONGODB_DB | MongoDB Atlas connection string / database name (same DB as the client) |
| CLIENT_URL | Client URL(s), comma separated (CORS) |
| AUTH_URL | Client URL where Better Auth runs (JWKS + issuer) |
| SERVER_URL | Public URL of this server (payment return links) |
| STRIPE_SECRET_KEY / STRIPE_BDT_PER_USD | Stripe test secret key (sk_test_...) / BDT per USD rate (default 120) |
| GEMINI_API_KEY / GEMINI_MODEL | Google AI Studio key |
| COMMISSION_RATE | default 0.1 |

## Run
```bash
npm install
npm run dev      # http://localhost:5000
npm run seed     # demo categories, 40 products, orders, reviews
```

## Challenges implemented
- **Server-side search/filter/sort/pagination** in `modules/products`.
- **Aggregation + indexes**: dashboards, charts and earnings use `$group/$lookup/$dateToString`; indexes are listed with reasons in `src/config/indexes.js`.
- **Payment safety**: price is calculated on the server; the Stripe Checkout session is verified on the server (payment status, `tran_id`, currency and amount); the finalizer is idempotent.
- **Private files**: never exposed in public product JSON; streamed from GridFS only to the paying owner.

## Notes
- Vercel accepts ~4.5 MB per request, so product files are limited to **4 MB**.
- Entry for Vercel: `api/index.js` with a rewrite in `vercel.json`.