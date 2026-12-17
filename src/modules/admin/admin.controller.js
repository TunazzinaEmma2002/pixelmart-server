import { z } from "zod";
import { badRequest, conflict, notFound } from "../../utils/httpError.js";
import { oid, escapeRegex, pageParams, pageMeta } from "../../utils/helpers.js";
import { ROLES } from "../../utils/constants.js";
import { fillMonths, monthStart } from "../../utils/months.js";
import { recomputeRating } from "../reviews/reviews.controller.js";
import { deleteFile } from "../files/files.controller.js";

const list = async (req, col, filter, sort, defaultLimit = 10, projection) => {
  const { page, limit, skip } = pageParams(req.query, defaultLimit, 50);
  const c = req.db.collection(col);
  const [total, data] = await Promise.all([c.countDocuments(filter), c.find(filter, projection ? { projection } : undefined).sort(sort).skip(skip).limit(limit).toArray()]);
  return { data, pagination: pageMeta(total, page, limit) };
};

// ---------------- Overview (all numbers come from aggregation pipelines) ----------------
export async function overview(req, res) {
  const db = req.db;
  const paid = { paymentStatus: "paid" };
  const [roles, prodStatus, orderCount, revenue, monthlySales, registrations, categories, recentOrders, topProducts] = await Promise.all([
    db.collection("user").aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray(),
    db.collection("products").aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
    db.collection("orders").countDocuments({}),
    db.collection("orders").aggregate([{ $match: paid }, { $group: { _id: null, gross: { $sum: "$total" }, orders: { $sum: 1 } } }]).toArray(),
    db.collection("orders").aggregate([
      { $match: { ...paid, paidAt: { $gte: monthStart(12) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } }, revenue: { $sum: "$total" }, orders: { $sum: 1 } } },
    ]).toArray(),
    db.collection("user").aggregate([
      { $match: { createdAt: { $gte: monthStart(12) } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, users: { $sum: 1 } } },
    ]).toArray(),
    db.collection("products").aggregate([{ $match: { status: "approved" } }, { $group: { _id: "$categoryName", count: { $sum: 1 } } }, { $sort: { count: -1 } }]).toArray(),
    db.collection("orders").find({}).sort({ createdAt: -1 }).limit(6).project({ orderNo: 1, buyerName: 1, total: 1, paymentStatus: 1, createdAt: 1 }).toArray(),
    db.collection("products").find({ status: "approved" }).sort({ totalSales: -1 }).limit(5).project({ name: 1, totalSales: 1, thumbnail: 1, sellerName: 1 }).toArray(),
  ]);
  const role = (r) => roles.find((x) => x._id === r)?.count || 0;
  const ps = (s) => prodStatus.find((x) => x._id === s)?.count || 0;
  res.json({
    success: true,
    data: {
      totalUsers: roles.reduce((a, b) => a + b.count, 0), totalSellers: role("seller"), totalBuyers: role("buyer"), totalAdmins: role("admin"),
      totalProducts: prodStatus.reduce((a, b) => a + b.count, 0), approvedProducts: ps("approved"), pendingApprovals: ps("pending"),
      pendingSellerApplications: await db.collection("user").countDocuments({ "sellerApplication.status": "pending" }),
      totalOrders: orderCount, paidOrders: revenue[0]?.orders || 0, verifiedGrossRevenue: revenue[0]?.gross || 0,
      monthlySales: fillMonths(monthlySales, ["revenue", "orders"], 12),
      registrations: fillMonths(registrations, ["users"], 12),
      categoryDistribution: categories.map((c) => ({ name: c._id || "Uncategorised", value: c.count })),
      recentOrders, topProducts,
    },
  });
}

// ---------------- Users ----------------
const userView = { password: 0 };
export async function users(req, res) {
  const { role, status, q } = req.query;
  const filter = {};
  if (role && ROLES.includes(role)) filter.role = role;
  if (status === "blocked") filter.status = "blocked";
  if (status === "active") filter.status = { $ne: "blocked" };
  if (q) { const rx = { $regex: escapeRegex(q), $options: "i" }; filter.$or = [{ name: rx }, { email: rx }]; }
  const out = await list(req, "user", filter, { createdAt: -1 }, 10, { name: 1, email: 1, role: 1, status: 1, image: 1, createdAt: 1, phone: 1, "sellerApplication.status": 1 });
  res.json({ success: true, ...out });
}
export async function userDetails(req, res) {
  const id = oid(req.params.id);
  const u = id && (await req.db.collection("user").findOne({ _id: id }, { projection: userView }));
  if (!u) throw notFound("User not found");
  const [orders, products, reviews] = await Promise.all([
    req.db.collection("orders").countDocuments({ buyerId: id, paymentStatus: "paid" }),
    req.db.collection("products").countDocuments({ sellerId: id }),
    req.db.collection("reviews").countDocuments({ buyerId: id }),
  ]);
  res.json({ success: true, data: { ...u, wishlist: undefined, stats: { orders, products, reviews } } });
}

// The platform must always keep at least one active admin
async function otherActiveAdmins(req, id) {
  return req.db.collection("user").countDocuments({ role: "admin", status: { $ne: "blocked" }, _id: { $ne: id } });
}
export async function changeRole(req, res) {
  const id = oid(req.params.id);
  const { role } = z.object({ role: z.enum(ROLES) }).parse(req.body);
  const u = id && (await req.db.collection("user").findOne({ _id: id }));
  if (!u) throw notFound("User not found");
  if (u.role === "admin" && role !== "admin" && (await otherActiveAdmins(req, id)) === 0) throw conflict("You cannot demote the only active admin");
  await req.db.collection("user").updateOne({ _id: id }, { $set: { role, updatedAt: new Date() } });
  res.json({ success: true, message: `Role changed to ${role}` });
}
export async function changeStatus(req, res) {
  const id = oid(req.params.id);
  const { status } = z.object({ status: z.enum(["active", "blocked"]) }).parse(req.body);
  const u = id && (await req.db.collection("user").findOne({ _id: id }));
  if (!u) throw notFound("User not found");
  if (status === "blocked") {
    if (u.role === "admin" && (await otherActiveAdmins(req, id)) === 0) throw conflict("You cannot block the only active admin");
    // blocked users lose every login session right away
    await req.db.collection("session").deleteMany({ userId: { $in: [id, String(id)] } });
  }
  await req.db.collection("user").updateOne({ _id: id }, { $set: { status, updatedAt: new Date() } });
  res.json({ success: true, message: status === "blocked" ? "User blocked" : "User unblocked" });
}

// ---------------- Seller applications ----------------
export async function applications(req, res) {
  const filter = { sellerApplication: { $exists: true, $ne: null } };
  if (req.query.status && req.query.status !== "all") filter["sellerApplication.status"] = String(req.query.status);
  const out = await list(req, "user", filter, { "sellerApplication.submittedAt": -1 }, 10, { name: 1, email: 1, image: 1, role: 1, sellerApplication: 1 });
  res.json({ success: true, ...out });
}
export async function decideApplication(req, res) {
  const id = oid(req.params.userId);
  const { decision, note } = z.object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().max(300).optional().default("") }).parse(req.body);
  const u = id && (await req.db.collection("user").findOne({ _id: id }));
  if (!u?.sellerApplication) throw notFound("Application not found");
  if (u.sellerApplication.status !== "pending") throw conflict("This application was already reviewed");
  if (decision === "reject" && !note) throw badRequest("Please write a reason for rejecting");
  const approved = decision === "approve";
  const set = { "sellerApplication.status": approved ? "approved" : "rejected", "sellerApplication.reviewedAt": new Date(), "sellerApplication.reviewNote": note, updatedAt: new Date() };
  if (approved && u.role === "buyer") set.role = "seller"; // approval turns the buyer into a seller
  await req.db.collection("user").updateOne({ _id: id }, { $set: set });
  res.json({ success: true, message: approved ? "Application approved. The user is now a seller." : "Application rejected" });
}

// ---------------- Products ----------------
export async function products(req, res) {
  const { status, q, category, seller } = req.query;
  const filter = {};
  if (status && status !== "all") filter.status = String(status);
  if (q) filter.name = { $regex: escapeRegex(q), $options: "i" };
  if (category && oid(String(category))) filter.categoryId = oid(String(category));
  if (seller && oid(String(seller))) filter.sellerId = oid(String(seller));
  const out = await list(req, "products", filter, { createdAt: -1 }, 10, { fileId: 0 });
  res.json({ success: true, ...out });
}
export async function productDetails(req, res) {
  const id = oid(req.params.id);
  const p = id && (await req.db.collection("products").findOne({ _id: id }, { projection: { fileId: 0 } }));
  if (!p) throw notFound("Product not found");
  res.json({ success: true, data: p });
}
export async function moderateProduct(req, res) {
  const id = oid(req.params.id);
  const body = z.object({ status: z.enum(["approved", "rejected", "archived", "pending"]), reason: z.string().trim().max(300).optional().default("") }).parse(req.body);
  if (body.status === "rejected" && !body.reason) throw badRequest("A rejection reason is required");
  const set = { status: body.status, updatedAt: new Date(), rejectionReason: body.status === "rejected" ? body.reason : "" };
  if (body.status === "approved") set.approvedAt = new Date();
  const p = id && (await req.db.collection("products").findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: "after" }));
  if (!p) throw notFound("Product not found");
  res.json({ success: true, message: `Product ${body.status}`, data: { _id: p._id, status: p.status, rejectionReason: p.rejectionReason } });
}
export async function deleteProduct(req, res) {
  const id = oid(req.params.id);
  const p = id && (await req.db.collection("products").findOne({ _id: id }));
  if (!p) throw notFound("Product not found");
  await req.db.collection("products").deleteOne({ _id: id });
  await req.db.collection("reviews").deleteMany({ productId: id });
  if (!p.totalSales) await deleteFile(req, p.fileId); // paid buyers keep access to their files
  await req.db.collection("user").updateMany({ wishlist: id }, { $pull: { wishlist: id } });
  res.json({ success: true, message: "Product deleted" });
}

// ---------------- Orders and payments (read only: an admin can never mark an order paid) ----------------
export async function orders(req, res) {
  const { q, status } = req.query;
  const filter = {};
  if (status && status !== "all") filter.paymentStatus = String(status);
  if (q) { const rx = { $regex: escapeRegex(q.trim()), $options: "i" }; filter.$or = [{ orderNo: rx }, { buyerEmail: rx }, { tranId: rx }]; }
  const out = await list(req, "orders", filter, { createdAt: -1 }, 10, { "items.fileId": 0 });
  res.json({ success: true, ...out });
}
export async function orderDetails(req, res) {
  const id = oid(req.params.id);
  const o = id && (await req.db.collection("orders").findOne({ _id: id }, { projection: { "items.fileId": 0 } }));
  if (!o) throw notFound("Order not found");
  const payment = await req.db.collection("payments").findOne({ orderId: id });
  res.json({ success: true, data: { ...o, payment } });
}
export async function payments(req, res) {
  const { q, status } = req.query;
  const filter = {};
  if (status && status !== "all") filter.status = String(status);
  if (q) filter.tranId = { $regex: escapeRegex(q.trim()), $options: "i" };
  const out = await list(req, "payments", filter, { createdAt: -1 }, 10);
  res.json({ success: true, ...out });
}

// ---------------- Reviews ----------------
export async function reviews(req, res) {
  const filter = req.query.status && req.query.status !== "all" ? { status: String(req.query.status) } : {};
  const out = await list(req, "reviews", filter, { createdAt: -1 }, 10);
  res.json({ success: true, ...out });
}
export async function removeReview(req, res) {
  const id = oid(req.params.id);
  const { reason } = z.object({ reason: z.string().trim().min(5, "Write a moderation reason (at least 5 characters)").max(300) }).parse(req.body);
  const r = id && (await req.db.collection("reviews").findOneAndUpdate({ _id: id, status: "published" }, { $set: { status: "removed", removalReason: reason, removedAt: new Date(), removedBy: req.user._id } }, { returnDocument: "after" }));
  if (!r) throw notFound("Review not found or already removed");
  await recomputeRating(req.db, r.productId);
  res.json({ success: true, message: "Review removed" });
}
