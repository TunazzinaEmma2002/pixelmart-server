import { z } from "zod";
import { conflict, forbidden, notFound } from "../../utils/httpError.js";
import { oid, pageParams, pageMeta } from "../../utils/helpers.js";

// Product rating is recalculated from published reviews with an aggregation.
export async function recomputeRating(db, productId) {
  const [r] = await db.collection("reviews").aggregate([
    { $match: { productId, status: "published" } },
    { $group: { _id: "$productId", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]).toArray();
  await db.collection("products").updateOne({ _id: productId }, { $set: { avgRating: r ? Math.round(r.avg * 10) / 10 : 0, reviewCount: r ? r.count : 0 } });
}

const hasPurchased = (req, productId) =>
  req.db.collection("orders").findOne({ buyerId: req.user._id, paymentStatus: "paid", "items.productId": productId });

const reviewSchema = z.object({
  productId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid product"),
  rating: z.coerce.number().int().min(1, "Choose a rating from 1 to 5").max(5, "Choose a rating from 1 to 5"),
  comment: z.string().trim().max(1000, "Comment is too long (max 1000 characters)").optional().default(""),
});

export async function create(req, res) {
  const body = reviewSchema.parse(req.body);
  const productId = oid(body.productId);
  const product = await req.db.collection("products").findOne({ _id: productId });
  if (!product) throw notFound("Product not found");
  if (String(product.sellerId) === String(req.user._id)) throw forbidden("You cannot review your own product", "OWN_PRODUCT");
  if (!(await hasPurchased(req, productId))) throw forbidden("Only buyers who purchased this product can review it", "NOT_PURCHASED");
  if (await req.db.collection("reviews").findOne({ productId, buyerId: req.user._id })) throw conflict("You already reviewed this product. You can edit your review.");
  const me = await req.db.collection("user").findOne({ _id: req.user._id });
  const doc = {
    productId, productName: product.name, productThumbnail: product.thumbnail, sellerId: product.sellerId,
    buyerId: req.user._id, buyerName: req.user.name, buyerImage: me?.image || "",
    rating: body.rating, comment: body.comment, verifiedPurchase: true, status: "published", createdAt: new Date(), updatedAt: new Date(),
  };
  const { insertedId } = await req.db.collection("reviews").insertOne(doc);
  await recomputeRating(req.db, productId);
  res.status(201).json({ success: true, data: { ...doc, _id: insertedId } });
}

async function ownReview(req) {
  const id = oid(req.params.id);
  const r = id && (await req.db.collection("reviews").findOne({ _id: id }));
  if (!r) throw notFound("Review not found");
  if (String(r.buyerId) !== String(req.user._id)) throw forbidden("This is not your review", "NOT_OWNER");
  return r;
}

export async function update(req, res) {
  const r = await ownReview(req);
  if (r.status !== "published") throw forbidden("This review was removed by a moderator", "REVIEW_REMOVED");
  const body = reviewSchema.pick({ rating: true, comment: true }).partial().parse(req.body);
  const set = { updatedAt: new Date() };
  // only change what was really sent (zod would fill comment with "" otherwise)
  if (req.body?.rating !== undefined) set.rating = body.rating;
  if (req.body?.comment !== undefined) set.comment = body.comment;
  const fresh = await req.db.collection("reviews").findOneAndUpdate({ _id: r._id }, { $set: set }, { returnDocument: "after" });
  await recomputeRating(req.db, r.productId);
  res.json({ success: true, data: fresh });
}

export async function remove(req, res) {
  const r = await ownReview(req);
  await req.db.collection("reviews").deleteOne({ _id: r._id });
  await recomputeRating(req.db, r.productId);
  res.json({ success: true, message: "Review deleted" });
}

export async function mine(req, res) {
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const filter = { buyerId: req.user._id };
  const col = req.db.collection("reviews");
  const [total, data] = await Promise.all([col.countDocuments(filter), col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray()]);
  res.json({ success: true, data, pagination: pageMeta(total, page, limit) });
}

// Tells the product page whether to show the review form
export async function eligibility(req, res) {
  const productId = oid(req.params.productId);
  if (!productId) throw notFound("Product not found");
  const existing = await req.db.collection("reviews").findOne({ productId, buyerId: req.user._id });
  if (existing) return res.json({ success: true, data: { canReview: false, reason: "reviewed", review: existing } });
  const bought = await hasPurchased(req, productId);
  res.json({ success: true, data: { canReview: !!bought, reason: bought ? "ok" : "not_purchased" } });
}
