import { z } from "zod";
import { conflict, forbidden, notFound } from "../../utils/httpError.js";
import { oid, pageParams, pageMeta } from "../../utils/helpers.js";
import { PUBLIC_FIELDS } from "../products/products.controller.js";

// Featured creators: sellers ranked by how many approved products they published
export async function featuredCreators(req, res) {
  const limit = Math.min(parseInt(req.query.limit) || 6, 12);
  const rows = await req.db.collection("products").aggregate([
    { $match: { status: "approved" } },
    { $group: { _id: "$sellerId", productCount: { $sum: 1 }, totalSales: { $sum: "$totalSales" } } },
    { $sort: { productCount: -1, totalSales: -1 } },
    { $limit: limit },
    { $lookup: { from: "user", localField: "_id", foreignField: "_id", as: "u" } },
    { $unwind: "$u" },
    { $project: { _id: 1, productCount: 1, totalSales: 1, name: "$u.name", storeName: "$u.sellerApplication.storeName", image: "$u.image", bio: "$u.bio" } },
  ]).toArray();
  res.json({ success: true, data: rows.map((r) => ({ ...r, storeName: r.storeName || r.name })) });
}

// Public seller profile + approved products
export async function publicProfile(req, res) {
  const id = oid(req.params.id);
  const seller = id && (await req.db.collection("user").findOne({ _id: id, role: "seller" }));
  if (!seller) throw notFound("Seller not found");
  const { page, limit, skip } = pageParams(req.query, 8, 24);
  const filter = { sellerId: id, status: "approved" };
  const col = req.db.collection("products");
  const [total, products, stats] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter, { projection: PUBLIC_FIELDS }).sort({ totalSales: -1, createdAt: -1 }).skip(skip).limit(limit).toArray(),
    col.aggregate([{ $match: filter }, { $group: { _id: null, sales: { $sum: "$totalSales" }, rating: { $avg: "$avgRating" } } }]).toArray(),
  ]);
  res.json({
    success: true,
    data: {
      _id: seller._id, name: seller.name, image: seller.image || "", bio: seller.bio || "",
      storeName: seller.sellerApplication?.storeName || seller.name,
      storeDescription: seller.sellerApplication?.storeDescription || "",
      joinedAt: seller.createdAt, productCount: total,
      totalSales: stats[0]?.sales || 0, avgRating: stats[0]?.rating ? Math.round(stats[0].rating * 10) / 10 : 0,
    },
    products, pagination: pageMeta(total, page, limit),
  });
}

// ---- Become a seller (buyer applies, admin decides) ----
const applySchema = z.object({
  storeName: z.string().trim().min(3, "Store name needs at least 3 characters").max(60),
  storeDescription: z.string().trim().min(20, "Describe your store in at least 20 characters").max(600),
  portfolioUrl: z.string().trim().url("Portfolio link must be a valid URL").optional().or(z.literal("")),
  experience: z.enum(["beginner", "intermediate", "expert"]),
  productTypes: z.array(z.string().trim().min(1).max(40)).min(1, "Choose at least one product type").max(8),
  phone: z.string().trim().regex(/^(\+?88)?01[3-9]\d{8}$/, "Enter a valid Bangladeshi phone number"),
  agreed: z.literal(true, { message: "You must accept the seller terms" }),
});

export async function apply(req, res) {
  if (req.user.role !== "buyer") throw forbidden("Only buyers can apply to become a seller", "WRONG_ROLE");
  const body = applySchema.parse(req.body);
  const users = req.db.collection("user");
  const me = await users.findOne({ _id: req.user._id });
  const st = me.sellerApplication?.status;
  if (st === "pending") throw conflict("Your application is already pending");
  if (st === "approved") throw conflict("Your application is already approved");
  const { agreed, ...fields } = body;
  const sellerApplication = { ...fields, status: "pending", submittedAt: new Date(), reviewedAt: null, reviewNote: "" };
  await users.updateOne({ _id: req.user._id }, { $set: { sellerApplication, updatedAt: new Date() } });
  res.status(201).json({ success: true, data: sellerApplication });
}

export async function myApplication(req, res) {
  const me = await req.db.collection("user").findOne({ _id: req.user._id });
  res.json({ success: true, data: me.sellerApplication || null, role: me.role });
}
