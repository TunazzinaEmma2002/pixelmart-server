import { pageParams, pageMeta, oid } from "../../utils/helpers.js";
import { fillMonths, monthStart } from "../../utils/months.js";

const MONTH = { $dateToString: { format: "%Y-%m", date: "$paidAt" } };

// ---------------- Buyer ----------------
export async function buyerOverview(req, res) {
  const orders = req.db.collection("orders");
  const base = { buyerId: req.user._id, paymentStatus: "paid" };
  const [sum] = await orders.aggregate([
    { $match: base },
    { $group: { _id: null, purchases: { $sum: 1 }, spent: { $sum: "$total" }, products: { $sum: { $size: "$items" } } } },
  ]).toArray();
  const [recent, downloads, reviews, monthly] = await Promise.all([
    orders.find(base).sort({ paidAt: -1 }).limit(5).toArray(),
    orders.aggregate([
      { $match: { ...base, "items.lastDownloadAt": { $ne: null } } },
      { $unwind: "$items" },
      { $match: { "items.lastDownloadAt": { $ne: null } } },
      { $sort: { "items.lastDownloadAt": -1 } },
      { $limit: 5 },
      { $project: { orderId: "$_id", productId: "$items.productId", name: "$items.name", thumbnail: "$items.thumbnail", lastDownloadAt: "$items.lastDownloadAt" } },
    ]).toArray(),
    req.db.collection("reviews").countDocuments({ buyerId: req.user._id }),
    orders.aggregate([
      { $match: { ...base, paidAt: { $gte: monthStart(6) } } },
      { $group: { _id: MONTH, spent: { $sum: "$total" }, orders: { $sum: 1 } } },
    ]).toArray(),
  ]);
  res.json({
    success: true,
    data: {
      totalPurchases: sum?.purchases || 0, totalSpent: sum?.spent || 0, downloadable: sum?.products || 0, totalReviews: reviews,
      recentPurchases: recent.map(({ items, ...o }) => ({ ...o, items: items.map(({ fileId, ...i }) => i) })),
      recentDownloads: downloads, monthly: fillMonths(monthly, ["spent", "orders"], 6),
    },
  });
}

// ---------------- Seller ----------------
export async function sellerOverview(req, res) {
  const sid = req.user._id;
  const products = req.db.collection("products"), orders = req.db.collection("orders");
  const [byStatus, ratingRow, sales, monthly, best] = await Promise.all([
    products.aggregate([{ $match: { sellerId: sid } }, { $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
    products.aggregate([{ $match: { sellerId: sid, reviewCount: { $gt: 0 } } }, { $group: { _id: null, avg: { $avg: "$avgRating" }, reviews: { $sum: "$reviewCount" } } }]).toArray(),
    orders.aggregate([
      { $match: { paymentStatus: "paid", "items.sellerId": sid } }, { $unwind: "$items" }, { $match: { "items.sellerId": sid } },
      { $group: { _id: null, sales: { $sum: 1 }, gross: { $sum: "$items.price" }, commission: { $sum: "$items.commission" }, net: { $sum: "$items.sellerEarning" } } },
    ]).toArray(),
    orders.aggregate([
      { $match: { paymentStatus: "paid", "items.sellerId": sid, paidAt: { $gte: monthStart(12) } } }, { $unwind: "$items" }, { $match: { "items.sellerId": sid } },
      { $group: { _id: MONTH, sales: { $sum: 1 }, earnings: { $sum: "$items.sellerEarning" } } },
    ]).toArray(),
    products.find({ sellerId: sid, status: { $in: ["approved", "archived"] } }, { projection: { name: 1, thumbnail: 1, totalSales: 1, avgRating: 1, finalPrice: 1 } }).sort({ totalSales: -1 }).limit(5).toArray(),
  ]);
  const count = (s) => byStatus.find((x) => x._id === s)?.count || 0;
  res.json({
    success: true,
    data: {
      totalProducts: byStatus.reduce((a, b) => a + b.count, 0), approved: count("approved"), pending: count("pending"), rejected: count("rejected"), archived: count("archived"),
      totalSales: sales[0]?.sales || 0, grossSales: sales[0]?.gross || 0, commission: sales[0]?.commission || 0, estimatedEarnings: sales[0]?.net || 0,
      avgRating: ratingRow[0] ? Math.round(ratingRow[0].avg * 10) / 10 : 0, totalReviews: ratingRow[0]?.reviews || 0,
      monthly: fillMonths(monthly, ["sales", "earnings"], 12), bestSelling: best,
    },
  });
}

const sellerRows = (sid) => [
  { $match: { paymentStatus: "paid", "items.sellerId": sid } }, { $unwind: "$items" }, { $match: { "items.sellerId": sid } }, { $sort: { paidAt: -1, _id: -1 } },
];
export async function sellerSales(req, res) {
  const sid = req.user._id;
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const orders = req.db.collection("orders");
  const [cnt] = await orders.aggregate([...sellerRows(sid), { $count: "n" }]).toArray();
  const rows = await orders.aggregate([
    ...sellerRows(sid), { $skip: skip }, { $limit: limit },
    { $project: { orderId: "$_id", orderNo: 1, productId: "$items.productId", product: "$items.name", purchasedAt: "$paidAt", quantity: { $literal: 1 }, gross: "$items.price", commission: "$items.commission", net: "$items.sellerEarning" } },
  ]).toArray();
  res.json({ success: true, data: rows, pagination: pageMeta(cnt?.n || 0, page, limit) });
}

export async function sellerEarnings(req, res) {
  const sid = req.user._id;
  const orders = req.db.collection("orders");
  const [totals] = await orders.aggregate([
    ...sellerRows(sid), { $group: { _id: null, gross: { $sum: "$items.price" }, commission: { $sum: "$items.commission" }, net: { $sum: "$items.sellerEarning" }, sales: { $sum: 1 } } },
  ]).toArray();
  const history = await orders.aggregate([
    { $match: { paymentStatus: "paid", "items.sellerId": sid } }, { $unwind: "$items" }, { $match: { "items.sellerId": sid } },
    { $group: { _id: MONTH, sales: { $sum: 1 }, gross: { $sum: "$items.price" }, commission: { $sum: "$items.commission" }, net: { $sum: "$items.sellerEarning" } } },
    { $sort: { _id: -1 } },
  ]).toArray();
  res.json({
    success: true,
    data: {
      commissionRate: req.ctx.config.commissionRate,
      gross: totals?.gross || 0, commission: totals?.commission || 0, net: totals?.net || 0, sales: totals?.sales || 0,
      history: history.map((h) => ({ month: h._id, sales: h.sales, gross: h.gross, commission: h.commission, net: h.net })),
    },
  });
}

export async function sellerReviews(req, res) {
  const { productId, rating } = req.query;
  const filter = { sellerId: req.user._id, status: "published" };
  if (productId && oid(String(productId))) filter.productId = oid(String(productId));
  if (rating && Number(rating) >= 1 && Number(rating) <= 5) filter.rating = Number(rating);
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const col = req.db.collection("reviews");
  const [total, data] = await Promise.all([col.countDocuments(filter), col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()]);
  res.json({ success: true, data, pagination: pageMeta(total, page, limit) });
}
