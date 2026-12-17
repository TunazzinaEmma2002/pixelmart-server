import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT, jwtVerify } from "jose";
import { MongoClient, ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/env.js";

// Runs against an in-memory fake MongoDB (see ../testkit). Payment gateway and Gemini are mocked.
const config = loadConfig({ CLIENT_URL: "http://localhost:3000", AUTH_URL: "http://localhost:3000", SERVER_URL: "http://localhost:5000", SSLCOMMERZ_STORE_ID: "teststore", SSLCOMMERZ_STORE_PASSWORD: "x", GEMINI_API_KEY: "k", MONGODB_URI: "fake://" });
const { publicKey, privateKey } = await generateKeyPair("EdDSA");
const sign = (sub, exp = "10m") => new SignJWT({}).setProtectedHeader({ alg: "EdDSA" }).setSubject(String(sub)).setIssuer(config.authUrl).setAudience(config.authUrl).setIssuedAt().setExpirationTime(exp).sign(privateKey);
const db = (await new MongoClient("fake://").connect()).db("pixelmart");

let gateway = { validStatus: "VALID", amountOverride: null };
let aiMode = "ok";
const fakeFetch = async (url, opts) => {
  const u = String(url);
  const json = (b, status = 200) => ({ ok: status < 400, status, json: async () => b });
  if (u.includes("gwprocess")) return json({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.com/pay/abc" });
  if (u.includes("validationserverAPI")) {
    const order = await db.collection("orders").findOne({ paymentStatus: "unpaid" }, { sort: { createdAt: -1 } });
    return json({ status: gateway.validStatus, tran_id: order?.tranId, amount: String(gateway.amountOverride ?? order?.total), currency_type: "BDT", val_id: "VAL1", bank_tran_id: "BANK1", card_type: "VISA-Dutch Bangla" });
  }
  if (u.includes("generativelanguage")) {
    if (aiMode === "down") return json({}, 500);
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const id = prompt.match(/"id":"([a-f0-9]{24})"/)?.[1];
    const parts = aiMode === "bad" ? [{ text: JSON.stringify({ recommendations: [{ id: "ffffffffffffffffffffffff", reason: "x" }] }) }] : [{ text: JSON.stringify({ summary: "Here you go", recommendations: [{ id, reason: "Matches your request" }] }) }];
    return json({ candidates: [{ content: { parts } }] });
  }
  throw new Error("unexpected fetch " + u);
};
const app = createApp({ config, getDb: async () => db, verifyJwt: async (t) => (await jwtVerify(t, publicKey, { issuer: config.authUrl, audience: config.authUrl })).payload, fetch: fakeFetch });
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;
const call = async (path, { method = "GET", body, token, form, raw } = {}) => {
  const headers = {}; if (token) headers.Authorization = "Bearer " + token;
  let b; if (form) b = form; else if (body) { headers["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(base + path, { method, headers, body: b, redirect: "manual" });
  if (raw) return r;
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const mkUser = async (name, role, extra = {}) => { const _id = new ObjectId(); await db.collection("user").insertOne({ _id, name, email: `${name.toLowerCase()}@x.com`, role, status: "active", emailVerified: false, createdAt: new Date(), ...extra }); return { id: _id, token: await sign(_id) }; };

let admin, seller, buyer, buyer2, cat, pid, fileId;
test.after(() => { server.close(); process.exit(0); });

test("setup users and category", async () => {
  admin = await mkUser("Admin", "admin"); seller = await mkUser("Seller", "seller", { sellerApplication: { storeName: "Pixel Studio", status: "approved" } });
  buyer = await mkUser("Buyer", "buyer"); buyer2 = await mkUser("Buyer2", "buyer");
  cat = (await db.collection("categories").insertOne({ name: "UI Kits", slug: "ui-kits", active: true, createdAt: new Date() })).insertedId;
  await db.collection("categories").insertOne({ name: "Hidden", slug: "hidden", active: false, createdAt: new Date() });
  const r = await call("/categories"); assert.equal(r.data.length, 1);
});

test("401/403 handling for tokens", async () => {
  assert.equal((await call("/users/me")).code, "NO_TOKEN");
  assert.equal((await call("/users/me", { token: "garbage" })).code, "INVALID_TOKEN");
  assert.equal((await call("/users/me", { token: await sign(buyer.id, "-1m") })).code, "TOKEN_EXPIRED");
  assert.equal((await call("/admin/overview", { token: buyer.token })).status, 403);
  assert.equal((await call("/seller/products", { token: buyer.token })).status, 403);
  assert.equal((await call("/users/me", { token: buyer.token })).status, 200);
});

test("seller uploads a private file and creates a pending product", async () => {
  let f = new FormData(); f.append("file", new Blob(["hello"]), "run.exe");
  assert.equal((await call("/seller/files", { method: "POST", token: seller.token, form: f })).status, 400);
  f = new FormData(); f.append("file", new Blob([Buffer.alloc(5 * 1024 * 1024)]), "big.zip");
  assert.equal((await call("/seller/files", { method: "POST", token: seller.token, form: f })).status, 400);
  f = new FormData(); f.append("file", new Blob(["PRODUCT-CONTENT"]), "kit.zip");
  const up = await call("/seller/files", { method: "POST", token: seller.token, form: f });
  assert.equal(up.status, 201); fileId = up.data.fileId;
  const body = { name: "Neon UI Kit", categoryId: String(cat), shortDescription: "A neon dashboard UI kit", description: "A long description for the neon dashboard UI kit with many components.", thumbnail: "https://x.com/a.jpg", previews: ["https://x.com/b.jpg"], fileId, price: 500, discountPrice: 400, tags: ["Dashboard", "neon"], fileType: "ZIP", status: "approved" };
  assert.equal((await call("/seller/products", { method: "POST", token: buyer.token, body })).status, 403);
  assert.equal((await call("/seller/products", { method: "POST", token: seller.token, body: { ...body, discountPrice: 600 } })).status, 400);
  const c = await call("/seller/products", { method: "POST", token: seller.token, body });
  assert.equal(c.status, 201); assert.equal(c.data.status, "pending"); assert.equal(c.data.finalPrice, 400); pid = c.data._id;
  assert.equal((await call("/products")).pagination.total, 0);
  assert.equal((await call(`/products/${pid}`)).status, 404);
});

test("admin approves; public explore search/filter/sort/pagination", async () => {
  assert.equal((await call(`/admin/products/${pid}/status`, { method: "PATCH", token: seller.token, body: { status: "approved" } })).status, 403);
  assert.equal((await call(`/admin/products/${pid}/status`, { method: "PATCH", token: admin.token, body: { status: "rejected" } })).status, 400);
  assert.equal((await call(`/admin/products/${pid}/status`, { method: "PATCH", token: admin.token, body: { status: "approved" } })).status, 200);
  for (let i = 1; i <= 3; i++) await db.collection("products").insertOne({ name: `Extra ${i}`, categoryId: cat, categoryName: "UI Kits", shortDescription: "x", description: "y", thumbnail: "t", previews: [], tags: ["extra"], price: 100 * i, discountPrice: null, finalPrice: 100 * i, fileType: "PDF", sellerId: seller.id, sellerName: "Seller", storeName: "Pixel Studio", status: "approved", totalSales: i, avgRating: i, reviewCount: 1, createdAt: new Date(Date.now() + i), updatedAt: new Date() });
  let r = await call("/products?q=neon"); assert.equal(r.pagination.total, 1); assert.equal(r.data[0].fileId, undefined);
  r = await call("/products?q=pixel studio"); assert.equal(r.pagination.total, 4);
  r = await call("/products?category=ui-kits&fileType=PDF&minPrice=150&sort=price_desc"); assert.deepEqual(r.data.map((p) => p.finalPrice), [300, 200]);
  r = await call("/products?rating=2&sort=popular"); assert.equal(r.pagination.total, 2); assert.equal(r.data[0].name, "Extra 3");
  r = await call("/products?limit=2&page=2&sort=newest"); assert.equal(r.pagination.totalPages, 2); assert.equal(r.data.length, 2); assert.equal(r.pagination.page, 2);
  assert.equal((await call("/products?category=nope")).pagination.total, 0);
  assert.equal((await call("/products/featured")).data.length, 4);
  const d = await call(`/products/${pid}`); assert.equal(d.data.seller.storeName, "Pixel Studio"); assert.equal(d.data.fileId, undefined);
  assert.equal((await call("/sellers/featured")).data[0].productCount, 4);
});

test("checkout, SSLCommerz validation, download, no double purchase", async () => {
  assert.equal((await call("/orders/checkout", { method: "POST", body: { productIds: [pid] } })).status, 401);
  assert.equal((await call("/orders/checkout", { method: "POST", token: seller.token, body: { productIds: [pid] } })).status, 403);
  const co = await call("/orders/checkout", { method: "POST", token: buyer.token, body: { productIds: [pid], price: 1 } });
  assert.equal(co.status, 201); assert.equal(co.data.total, 400); assert.ok(co.data.gatewayUrl.startsWith("https://sandbox.sslcommerz.com"));
  const order = await db.collection("orders").findOne({ _id: new ObjectId(co.data.orderId) });
  assert.equal(order.items[0].commission, 40); assert.equal(order.items[0].sellerEarning, 360); assert.equal(order.subtotal, 500); assert.equal(order.discount, 100);
  // fake invalid payment: amount mismatch must NOT mark paid
  gateway.amountOverride = 1;
  let r = await call("/payments/success", { method: "POST", raw: true, form: new URLSearchParams({ tran_id: co.data.tranId, val_id: "V" }) , body: undefined }).catch(() => null);
  const bad = await fetch(base + "/payments/success", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tran_id: co.data.tranId, val_id: "V" }) });
  assert.equal(bad.status, 303); assert.match(bad.headers.get("location"), /payment\/failed/);
  assert.equal((await db.collection("orders").findOne({ _id: order._id })).paymentStatus, "failed");
  gateway.amountOverride = null;
  // new order, valid payment
  const co2 = await call("/orders/checkout", { method: "POST", token: buyer.token, body: { productIds: [pid] } });
  const ok = await fetch(base + "/payments/success", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tran_id: co2.data.tranId, val_id: "V" }) });
  assert.match(ok.headers.get("location"), /payment\/success\?tran_id=/);
  await fetch(base + "/payments/ipn", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tran_id: co2.data.tranId, val_id: "V" }) });
  assert.equal((await db.collection("products").findOne({ _id: new ObjectId(pid) })).totalSales, 1); // counted once
  const paid = await call(`/orders/by-tran/${co2.data.tranId}`, { token: buyer.token }); assert.equal(paid.data.paymentStatus, "paid"); assert.equal(paid.data.items[0].fileId, undefined);
  assert.equal((await call("/orders/checkout", { method: "POST", token: buyer.token, body: { productIds: [pid] } })).status, 409);
  const dl = await call(`/orders/${co2.data.orderId}/items/${pid}/download`, { token: buyer.token, raw: true });
  assert.equal(dl.status, 200); assert.equal(await dl.text(), "PRODUCT-CONTENT");
  assert.equal((await call(`/orders/${co2.data.orderId}/items/${pid}/download`, { token: buyer2.token, raw: true })).status, 403);
  assert.equal((await call(`/orders/${co2.data.orderId}`, { token: buyer2.token })).status, 403);
  global.orderId = co2.data.orderId;
});

test("reviews: only verified buyers, one each, rating recalculated", async () => {
  const rv = { productId: pid, rating: 5, comment: "Great kit" };
  assert.equal((await call("/reviews", { method: "POST", token: buyer2.token, body: rv })).status, 403);
  const c = await call("/reviews", { method: "POST", token: buyer.token, body: rv }); assert.equal(c.status, 201);
  assert.equal((await call("/reviews", { method: "POST", token: buyer.token, body: rv })).status, 409);
  assert.equal((await call("/reviews", { method: "POST", token: seller.token, body: rv })).status, 403);
  let p = await db.collection("products").findOne({ _id: new ObjectId(pid) }); assert.equal(p.avgRating, 5);
  await call(`/reviews/${c.data._id}`, { method: "PATCH", token: buyer.token, body: { rating: 3 } });
  p = await db.collection("products").findOne({ _id: new ObjectId(pid) }); assert.equal(p.avgRating, 3);
  assert.equal((await call(`/reviews/${c.data._id}`, { method: "PATCH", token: buyer2.token, body: { rating: 1 } })).status, 403);
  assert.equal((await call("/reviews/latest")).data.length, 1);
  assert.equal((await call(`/products/${pid}/reviews`)).distribution[3], 1);
  global.reviewId = c.data._id;
});

test("dashboards use aggregation numbers", async () => {
  const s = await call("/seller/overview", { token: seller.token });
  assert.equal(s.data.totalSales, 1); assert.equal(s.data.estimatedEarnings, 360); assert.equal(s.data.approved, 4); assert.equal(s.data.monthly.length, 12);
  const e = await call("/seller/earnings", { token: seller.token }); assert.deepEqual([e.data.gross, e.data.commission, e.data.net], [400, 40, 360]);
  const sales = await call("/seller/sales", { token: seller.token }); assert.equal(sales.data[0].net, 360); assert.equal(sales.pagination.total, 1);
  const b = await call("/orders/overview", { token: buyer.token }); assert.equal(b.data.totalPurchases, 1); assert.equal(b.data.totalSpent, 400);
  assert.equal(b.data.recentDownloads.length, 1);
  const a = await call("/admin/overview", { token: admin.token }); assert.equal(a.data.verifiedGrossRevenue, 400); assert.equal(a.data.totalSellers, 1); assert.equal(a.data.categoryDistribution[0].name, "UI Kits");
  assert.equal((await call("/seller/overview", { token: buyer.token })).status, 403);
  assert.equal((await call("/admin/orders?q=buyer@x.com", { token: admin.token })).pagination.total, 2);
  assert.equal((await call("/admin/payments?status=valid", { token: admin.token })).pagination.total, 1);
});

test("admin: seller applications, roles, blocking, last admin, review removal", async () => {
  const form = { storeName: "Buyer Store", storeDescription: "We make beautiful templates for everyone.", experience: "expert", productTypes: ["Templates"], phone: "01712345678", agreed: true };
  assert.equal((await call("/sellers/apply", { method: "POST", token: seller.token, body: form })).status, 403);
  assert.equal((await call("/sellers/apply", { method: "POST", token: buyer2.token, body: { ...form, agreed: false } })).status, 400);
  assert.equal((await call("/sellers/apply", { method: "POST", token: buyer2.token, body: form })).status, 201);
  assert.equal((await call("/sellers/apply", { method: "POST", token: buyer2.token, body: form })).status, 409);
  assert.equal((await call("/seller/products", { token: buyer2.token })).status, 403); // pending cannot use seller APIs
  assert.equal((await call(`/admin/seller-applications/${buyer2.id}`, { method: "PATCH", token: buyer2.token, body: { decision: "approve" } })).status, 403);
  assert.equal((await call(`/admin/seller-applications/${buyer2.id}`, { method: "PATCH", token: admin.token, body: { decision: "approve" } })).status, 200);
  assert.equal((await call("/seller/products", { token: buyer2.token })).status, 200);
  // role cannot be self-assigned
  await call("/users/me", { method: "PATCH", token: buyer.token, body: { name: "New Name", role: "admin", status: "active" } });
  const u = await db.collection("user").findOne({ _id: buyer.id }); assert.equal(u.role, "buyer"); assert.equal(u.name, "New Name");
  // blocking
  assert.equal((await call(`/admin/users/${buyer.id}/status`, { method: "PATCH", token: admin.token, body: { status: "blocked" } })).status, 200);
  assert.equal((await call("/orders/mine", { token: buyer.token })).code, "ACCOUNT_BLOCKED");
  await call(`/admin/users/${buyer.id}/status`, { method: "PATCH", token: admin.token, body: { status: "active" } });
  assert.equal((await call("/orders/mine", { token: buyer.token })).status, 200);
  // last admin protection
  assert.equal((await call(`/admin/users/${admin.id}/role`, { method: "PATCH", token: admin.token, body: { role: "buyer" } })).status, 409);
  assert.equal((await call(`/admin/users/${admin.id}/status`, { method: "PATCH", token: admin.token, body: { status: "blocked" } })).status, 409);
  // review moderation
  assert.equal((await call(`/admin/reviews/${global.reviewId}`, { method: "DELETE", token: admin.token, body: { reason: "x" } })).status, 400);
  assert.equal((await call(`/admin/reviews/${global.reviewId}`, { method: "DELETE", token: admin.token, body: { reason: "Contains spam links" } })).status, 200);
  assert.equal((await db.collection("products").findOne({ _id: new ObjectId(pid) })).reviewCount, 0);
  // product edit sends it back to pending; archive when sold
  const ed = await call(`/seller/products/${pid}`, { method: "PATCH", token: seller.token, body: { name: "Neon UI Kit v2" } }); assert.equal(ed.data.status, "pending");
  const price = await call(`/seller/products/${pid}`, { method: "PATCH", token: seller.token, body: { price: 450 } }); assert.equal(price.data.finalPrice, 400);
  assert.equal((await call(`/seller/products/${pid}`, { method: "DELETE", token: seller.token })).archived, true);
  assert.equal((await call(`/seller/products/${pid}`, { method: "PATCH", token: buyer2.token, body: { name: "hack" } })).status, 403);
});

test("wishlist, compare, categories admin", async () => {
  const any = (await call("/products?limit=3")).data;
  assert.equal((await call(`/wishlist/${any[0]._id}`, { method: "POST", token: buyer.token })).status, 201);
  await call(`/wishlist/${any[0]._id}`, { method: "POST", token: buyer.token });
  assert.equal((await call("/wishlist", { token: buyer.token })).data.length, 1);
  assert.equal((await call(`/wishlist/${any[0]._id}`, { method: "DELETE", token: buyer.token })).status, 200);
  assert.equal((await call(`/products/compare?ids=${any.map((p) => p._id).join(",")}`)).data.length, 3);
  assert.equal((await call("/admin/categories", { method: "POST", token: admin.token, body: { name: "Fonts" } })).status, 201);
  assert.equal((await call("/admin/categories", { method: "POST", token: admin.token, body: { name: "Fonts" } })).status, 409);
});

test("AI recommendations and graceful errors", async () => {
  let r = await call("/ai/recommend", { method: "POST", body: { query: "neon dashboard kit" } });
  assert.equal(r.status, 200); assert.equal(r.data.recommendations.length, 1); assert.ok(r.data.recommendations[0].product.name);
  aiMode = "down"; r = await call("/ai/recommend", { method: "POST", body: { query: "neon dashboard kit" } }); assert.equal(r.status, 502); assert.ok(Array.isArray(r.details.fallback));
  aiMode = "bad"; r = await call("/ai/recommend", { method: "POST", body: { query: "neon dashboard kit" } }); assert.equal(r.code, "AI_NO_MATCH");
  assert.equal((await call("/ai/recommend", { method: "POST", body: { query: "a" } })).status, 400);
});

test("CORS and 404", async () => {
  const r = await fetch(base + "/products", { headers: { Origin: "http://localhost:3000" } });
  assert.equal(r.headers.get("access-control-allow-origin"), "http://localhost:3000");
  const bad = await fetch(base + "/products", { headers: { Origin: "http://evil.com" } });
  assert.equal(bad.headers.get("access-control-allow-origin"), null);
  assert.equal((await call("/nope")).code, "ROUTE_NOT_FOUND");
});
