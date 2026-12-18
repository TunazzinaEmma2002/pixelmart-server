// Demo data: categories, 6 creators, 48 products, paid orders and reviews.
// Run once after setting MONGODB_URI:  npm run seed      (use  npm run seed -- --fresh  to wipe demo data first)
import { ObjectId, MongoClient, GridFSBucket } from "mongodb";
import { loadConfig } from "../src/config/env.js";
const config = loadConfig();
import { ensureIndexes } from "../src/config/indexes.js";

const fresh = process.argv.includes("--fresh");
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[rnd(0, arr.length - 1)];
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const img = (seed, w = 800, h = 600) => `https://picsum.photos/seed/${seed}/${w}/${h}`;
const ago = (days) => new Date(Date.now() - days * 864e5 - rnd(0, 36e5 * 20));

const CATEGORIES = [
  ["UI Kits", "layout"], ["Icons & Illustrations", "shapes"], ["Fonts", "type"], ["E-books", "book"],
  ["Templates", "file-text"], ["Presentations", "presentation"], ["Photos & Textures", "image"], ["Audio & Music", "music"],
];
const CREATORS = [
  ["Nabila Rahman", "nabila@pixelmart-demo.com", "Nabila Studio"],
  ["Tanvir Ahmed", "tanvir@pixelmart-demo.com", "Pixel Forge"],
  ["Mim Chowdhury", "mim@pixelmart-demo.com", "Mim Makes"],
  ["Rafi Hasan", "rafi@pixelmart-demo.com", "Type & Tone"],
  ["Sadia Islam", "sadia@pixelmart-demo.com", "Slide Lab"],
  ["Imran Khan", "imran@pixelmart-demo.com", "Grid Garage"],
];
const BUYERS = ["Arif Hossain", "Lamia Akter", "Sohan Mia", "Ritu Barua", "Jahid Alam", "Fahim Reza", "Tania Sultana", "Mahin Uddin"].map((n, i) => [n, `buyer${i + 1}@pixelmart-demo.com`]);
const PRODUCTS = [
  ["Dashboard UI Kit", 0, "FIG", 1800], ["Mobile Banking App Kit", 0, "FIG", 2400], ["E-commerce Web UI Pack", 0, "FIG", 2100], ["Admin Panel Components", 0, "FIG", 1500],
  ["Line Icon Set 500", 1, "SVG", 900], ["Isometric Illustration Pack", 1, "AI", 1600], ["3D Emoji Collection", 1, "PNG", 1200], ["Hand-drawn Doodles", 1, "SVG", 700],
  ["Bangla Display Font Bundle", 2, "ZIP", 1400], ["Modern Sans Family", 2, "ZIP", 1900], ["Brush Script Duo", 2, "ZIP", 800], ["Mono Code Font", 2, "ZIP", 600],
  ["Freelancing Starter Guide", 3, "EPUB", 500], ["Design Systems Handbook", 3, "PDF", 950], ["Learn React in 30 Days", 3, "PDF", 700], ["Pricing Psychology E-book", 3, "EPUB", 450],
  ["Resume Template Pack", 4, "DOCX", 400], ["Invoice & Proposal Templates", 4, "DOCX", 550], ["Notion Life Planner", 4, "ZIP", 650], ["Social Media Post Templates", 4, "PSD", 1100],
  ["Startup Pitch Deck", 5, "PPTX", 1300], ["Minimal Keynote Theme", 5, "PPTX", 1000], ["Agency Proposal Deck", 5, "PPTX", 1250], ["Webinar Slide Kit", 5, "PPTX", 850],
  ["Paper Texture Pack", 6, "PNG", 750], ["Dhaka Street Photo Set", 6, "ZIP", 1500], ["Gradient Mesh Backgrounds", 6, "PNG", 650], ["Product Mockup Scenes", 6, "PSD", 1700],
  ["Lo-fi Beats Loop Pack", 7, "ZIP", 1200], ["UI Sound Effects", 7, "ZIP", 800], ["Podcast Intro Music", 7, "ZIP", 600], ["Cinematic Ambient Pack", 7, "ZIP", 1400],
  ["SaaS Landing Page Kit", 0, "FIG", 2200], ["Wireframe Library", 0, "FIG", 1000], ["Sticker Illustration Set", 1, "PNG", 850], ["Logo Grid Templates", 4, "AI", 900],
  ["Serif Editorial Font", 2, "ZIP", 1700], ["Chart & Infographic Pack", 5, "PPTX", 1150], ["Business Plan Template", 4, "DOCX", 700], ["Photo Preset Collection", 6, "ZIP", 950],
];
const COMMENTS = [
  "Clean files and very easy to edit. Saved me a full weekend of work.", "Exactly as described. The layers are named properly, which I really appreciate.",
  "Good value for the price. I used it in a client project and they loved it.", "Well organised and the preview images match the real quality.",
  "Great quality. I would like a few more variations, but overall I am happy.", "Downloaded instantly after payment and opened without any problem.",
  "The best purchase I made this month. Highly recommended for beginners.", "Solid pack. Documentation could be longer, but the assets are excellent.",
];

const client = new MongoClient(config.mongoUri);
await client.connect();
const db = client.db(config.dbName);
await ensureIndexes(db);
const bucket = new GridFSBucket(db, { bucketName: "productFiles" });

if (fresh) {
  const demo = await db.collection("user").find({ email: /@pixelmart-demo\.com$/ }).project({ _id: 1 }).toArray();
  const ids = demo.map((u) => u._id);
  await Promise.all(["products", "orders", "payments", "reviews"].map((c) => db.collection(c).deleteMany({ seedTag: "pixelmart-demo" })));
  await db.collection("user").deleteMany({ _id: { $in: ids } });
  await db.collection("categories").deleteMany({ seedTag: "pixelmart-demo" });
  const old = await bucket.find({ "metadata.seedTag": "pixelmart-demo" }).toArray();
  for (const f of old) await bucket.delete(f._id);
  console.log("Old demo data removed");
}

const now = new Date();
const catDocs = [];
for (const [name, icon] of CATEGORIES) {
  const slug = slugify(name);
  await db.collection("categories").updateOne({ slug }, { $setOnInsert: { name, slug, icon, active: true, createdAt: now, seedTag: "pixelmart-demo" } }, { upsert: true });
  catDocs.push(await db.collection("categories").findOne({ slug }));
}

const upsertUser = async (name, email, role, extra = {}) => {
  await db.collection("user").updateOne({ email }, {
    $setOnInsert: { name, email, emailVerified: false, image: `https://i.pravatar.cc/200?u=${encodeURIComponent(email)}`, role, status: "active", phone: "", bio: "", createdAt: ago(rnd(40, 120)), updatedAt: now, ...extra },
  }, { upsert: true });
  return db.collection("user").findOne({ email });
};
const sellers = [];
for (const [name, email, storeName] of CREATORS) {
  sellers.push(await upsertUser(name, email, "seller", {
    bio: `${storeName} makes digital assets for designers and developers.`,
    sellerApplication: { status: "approved", storeName, portfolio: "https://example.com", storeDescription: "Creating premium digital assets since 2021.", experience: "expert", productTypes: ["UI kits"], phone: "01700000000", submittedAt: ago(90), reviewedAt: ago(85) },
  }));
}
const buyers = [];
for (const [name, email] of BUYERS) buyers.push(await upsertUser(name, email, "buyer"));

const existing = await db.collection("products").countDocuments({ seedTag: "pixelmart-demo" });
if (existing) { console.log(`Demo products already exist (${existing}). Use --fresh to rebuild.`); await client.close(); process.exit(0); }

const products = [];
for (const [i, [name, ci, fileType, price]] of PRODUCTS.entries()) {
  const seller = sellers[i % sellers.length];
  const cat = catDocs[ci];
  const fileName = `${slugify(name)}.${fileType === "OTHER" ? "zip" : fileType.toLowerCase()}`;
  const content = Buffer.from(`PixelMart demo file for "${name}".\nThis is a placeholder asset created by the seed script.\n`);
  const fileId = await new Promise((resolve, reject) => {
    const s = bucket.openUploadStream(fileName, { metadata: { ownerId: seller._id, fileType, size: content.length, seedTag: "pixelmart-demo", uploadedAt: now } });
    s.on("error", reject); s.on("finish", () => resolve(s.id)); s.end(content);
  });
  const discountPrice = i % 3 === 0 ? Math.round(price * 0.8) : null;
  products.push({
    name, categoryId: cat._id, categoryName: cat.name,
    shortDescription: `${name}: a ready-to-use ${cat.name.toLowerCase()} asset for your next project.`,
    description: `${name} is a carefully made ${cat.name.toLowerCase()} product by ${seller.sellerApplication.storeName}. It includes well organised source files, clear naming, and works with the tools most designers and developers already use. You get a lifetime licence for personal and commercial projects, and free updates from the creator. Perfect for freelancers, students and small teams who want professional results quickly.`,
    thumbnail: img(`pm-${i}`, 640, 480), previews: [img(`pm-${i}-a`, 1200, 800), img(`pm-${i}-b`, 1200, 800), img(`pm-${i}-c`, 1200, 800)],
    tags: [slugify(cat.name).split("-")[0], fileType.toLowerCase(), pick(["modern", "minimal", "bold", "clean", "creative"])],
    price, discountPrice, finalPrice: discountPrice ?? price, fileType, fileId, fileName, fileSizeBytes: content.length,
    sellerId: seller._id, sellerName: seller.name, storeName: seller.sellerApplication.storeName,
    status: i === 37 ? "pending" : "approved", rejectionReason: "", totalSales: 0, avgRating: 0, reviewCount: 0,
    createdAt: ago(rnd(3, 100)), updatedAt: now, seedTag: "pixelmart-demo",
  });
}
const { insertedIds } = await db.collection("products").insertMany(products);
products.forEach((p, i) => (p._id = insertedIds[i]));

// Paid orders (spread over the last 6 months so the charts look real) + reviews for verified buyers
const rate = config.commissionRate;
const r2 = (n) => Math.round(n * 100) / 100;
const approved = products.filter((p) => p.status === "approved");
const reviews = [];
let orderCount = 0;
for (const buyer of buyers) {
  const picks = [...approved].sort(() => Math.random() - 0.5).slice(0, rnd(5, 9));
  for (const p of picks) {
    const paidAt = ago(rnd(1, 170));
    const commission = r2(p.finalPrice * rate);
    const tranId = `PMSEED${Date.now()}${orderCount}${rnd(100, 999)}`;
    const order = {
      orderNo: `PM-${rnd(100000, 999999)}`, tranId, buyerId: buyer._id, buyerName: buyer.name, buyerEmail: buyer.email,
      items: [{ productId: p._id, name: p.name, thumbnail: p.thumbnail, sellerId: p.sellerId, sellerName: p.sellerName, regularPrice: p.price, price: p.finalPrice, commission, sellerEarning: r2(p.finalPrice - commission), fileId: p.fileId, fileName: p.fileName, downloadCount: 0, lastDownloadAt: null }],
      subtotal: p.price, discount: r2(p.price - p.finalPrice), total: p.finalPrice, currency: "BDT",
      paymentStatus: "paid", orderStatus: "completed", createdAt: paidAt, paidAt, seedTag: "pixelmart-demo",
    };
    const { insertedId } = await db.collection("orders").insertOne(order);
    await db.collection("payments").insertOne({ orderId: insertedId, tranId, buyerId: buyer._id, buyerName: buyer.name, buyerEmail: buyer.email, gateway: "SSLCommerz", amount: p.finalPrice, currency: "BDT", status: "paid", createdAt: paidAt, validatedAt: paidAt, seedTag: "pixelmart-demo" });
    await db.collection("products").updateOne({ _id: p._id }, { $inc: { totalSales: 1 } });
    orderCount++;
    if (Math.random() < 0.8) {
      reviews.push({
        productId: p._id, productName: p.name, productThumbnail: p.thumbnail, sellerId: p.sellerId,
        buyerId: buyer._id, buyerName: buyer.name, buyerImage: buyer.image || "", rating: pick([3, 4, 4, 5, 5, 5]),
        comment: pick(COMMENTS), verifiedPurchase: true, status: "published", createdAt: new Date(paidAt.getTime() + 864e5), updatedAt: now, seedTag: "pixelmart-demo",
      });
    }
  }
}
if (reviews.length) await db.collection("reviews").insertMany(reviews, { ordered: false }).catch((e) => console.log("some duplicate reviews skipped:", e.message));
for (const p of approved) {
  const [r] = await db.collection("reviews").aggregate([{ $match: { productId: p._id } }, { $group: { _id: null, avg: { $avg: "$rating" }, c: { $sum: 1 } } }]).toArray();
  if (r) await db.collection("products").updateOne({ _id: p._id }, { $set: { avgRating: Math.round(r.avg * 10) / 10, reviewCount: r.c } });
}
console.log(`Seeded: ${catDocs.length} categories, ${sellers.length} creators, ${buyers.length} buyers, ${products.length} products, ${orderCount} paid orders, ${reviews.length} reviews`);
await client.close();