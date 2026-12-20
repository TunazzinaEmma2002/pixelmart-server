// Run inside the pixelmart-server folder:  node give-products.mjs 12
// Moves some demo products to the demo seller (seller@pixelmart.com) so you can change their images
// from Seller dashboard -> My products -> Edit. The number is how many products (default 12, max 40).
import { MongoClient } from "mongodb";
import { loadConfig } from "./src/config/env.js";

const config = loadConfig();
const count = Math.min(Math.max(parseInt(process.argv[2], 10) || 12, 1), 40);
const client = await new MongoClient(config.mongoUri).connect();
const db = client.db(config.dbName);

const seller = await db.collection("user").findOne({ email: "seller@pixelmart.com" });
if (!seller) { console.log("seller@pixelmart.com not found. Run: npm run seed:users in the client project first."); process.exit(1); }
const store = seller.sellerApplication?.storeName || "Demo Studio";

// take products round-robin from every category so the demo seller gets a nice mix
const products = await db.collection("products").find({ status: "approved", sellerId: { $ne: seller._id } }).sort({ createdAt: 1 }).toArray();
const byCat = new Map();
for (const p of products) { if (!byCat.has(p.categoryName)) byCat.set(p.categoryName, []); byCat.get(p.categoryName).push(p); }
const chosen = [];
while (chosen.length < count && [...byCat.values()].some((l) => l.length)) {
  for (const list of byCat.values()) { if (list.length && chosen.length < count) chosen.push(list.shift()); }
}

const ids = chosen.map((p) => p._id);
await db.collection("products").updateMany({ _id: { $in: ids } }, { $set: { sellerId: seller._id, sellerName: seller.name, storeName: store } });
await db.collection("reviews").updateMany({ productId: { $in: ids } }, { $set: { sellerId: seller._id } });
// keep old orders and earnings consistent with the new owner
const idSet = new Set(ids.map(String));
const orders = await db.collection("orders").find({ "items.productId": { $in: ids } }).toArray();
for (const o of orders) {
  const items = o.items.map((it) => (idSet.has(String(it.productId)) ? { ...it, sellerId: seller._id, sellerName: seller.name } : it));
  await db.collection("orders").updateOne({ _id: o._id }, { $set: { items } });
}
console.log(`Done. ${chosen.length} products now belong to ${seller.email}:`);
for (const p of chosen) console.log(" -", p.name, `(${p.categoryName})`);
await client.close();
