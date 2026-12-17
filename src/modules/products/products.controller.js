import { notFound } from "../../utils/httpError.js";
import { oid, escapeRegex, pageParams, pageMeta } from "../../utils/helpers.js";

// The private file reference and moderation notes never go to the public.
export const PUBLIC_FIELDS = { fileId: 0, fileName: 0, rejectionReason: 0 };

const SORTS = {
  price_asc: { finalPrice: 1, _id: 1 },
  price_desc: { finalPrice: -1, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
  popular: { totalSales: -1, createdAt: -1, _id: 1 },
};

/**
 * Explore page. Search + filters + sorting + pagination all happen in MongoDB
 * and all of them read from the URL query, so they work together.
 *   /products?q=ui&category=ui-kits&minPrice=10&maxPrice=500&rating=4&fileType=ZIP&sort=popular&page=2&limit=12
 */
export async function explore(req, res) {
  const { q, category, minPrice, maxPrice, rating, fileType, sort } = req.query;
  const filter = { status: "approved" };
  const and = [];

  if (q && String(q).trim()) {
    const words = String(q).trim().split(/\s+/).slice(0, 6);
    for (const w of words) {
      const rx = { $regex: escapeRegex(w), $options: "i" };
      and.push({ $or: [{ name: rx }, { description: rx }, { shortDescription: rx }, { tags: rx }, { sellerName: rx }, { storeName: rx }, { categoryName: rx }, { fileType: rx }] });
    }
  }
  if (category && category !== "all") {
    const id = oid(String(category));
    const cat = await req.db.collection("categories").findOne(id ? { _id: id } : { slug: String(category) });
    filter.categoryId = cat ? cat._id : null; // unknown category -> no results
  }
  const min = Number(minPrice), max = Number(maxPrice);
  if (minPrice !== undefined && minPrice !== "" && !Number.isNaN(min)) filter.finalPrice = { ...(filter.finalPrice || {}), $gte: min };
  if (maxPrice !== undefined && maxPrice !== "" && !Number.isNaN(max)) filter.finalPrice = { ...(filter.finalPrice || {}), $lte: max };
  const r = Number(rating);
  if (rating && !Number.isNaN(r) && r > 0) filter.avgRating = { $gte: r };
  if (fileType && fileType !== "all") filter.fileType = { $in: String(fileType).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) };
  if (and.length) filter.$and = and;

  const { page, limit, skip } = pageParams(req.query, 12, 48);
  const col = req.db.collection("products");
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter, { projection: PUBLIC_FIELDS }).sort(SORTS[sort] || SORTS.newest).skip(skip).limit(limit).toArray(),
  ]);
  res.json({ success: true, data, pagination: pageMeta(total, page, limit) });
}

const list = (sort, defaultLimit) => async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || defaultLimit, 24);
  const data = await req.db.collection("products").find({ status: "approved" }, { projection: PUBLIC_FIELDS }).sort(sort).limit(limit).toArray();
  res.json({ success: true, data });
};
// Home page sections: 6 featured (best rated), trending (by totalSales), recently added
export const featured = list({ avgRating: -1, totalSales: -1, createdAt: -1 }, 6);
export const trending = list({ totalSales: -1, createdAt: -1 }, 8);
export const recent = list({ createdAt: -1 }, 8);

export async function details(req, res) {
  const id = oid(req.params.id);
  if (!id) throw notFound("Product not found");
  const product = await req.db.collection("products").findOne({ _id: id, status: "approved" }, { projection: PUBLIC_FIELDS });
  if (!product) throw notFound("Product not found");
  const [seller, productCount, related] = await Promise.all([
    req.db.collection("user").findOne({ _id: product.sellerId }),
    req.db.collection("products").countDocuments({ sellerId: product.sellerId, status: "approved" }),
    req.db.collection("products").find({ status: "approved", categoryId: product.categoryId, _id: { $ne: id } }, { projection: PUBLIC_FIELDS }).sort({ totalSales: -1 }).limit(4).toArray(),
  ]);
  res.json({
    success: true,
    data: {
      ...product,
      seller: seller ? { _id: seller._id, name: seller.name, storeName: seller.sellerApplication?.storeName || seller.name, image: seller.image || "", productCount } : null,
      related,
    },
  });
}

export async function productReviews(req, res) {
  const id = oid(req.params.id);
  if (!id) throw notFound("Product not found");
  const { page, limit, skip } = pageParams(req.query, 6, 30);
  const filter = { productId: id, status: "published" };
  const col = req.db.collection("reviews");
  const [total, data, dist] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    col.aggregate([{ $match: filter }, { $group: { _id: "$rating", count: { $sum: 1 } } }]).toArray(),
  ]);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  dist.forEach((d) => { distribution[d._id] = d.count; });
  res.json({ success: true, data, distribution, pagination: pageMeta(total, page, limit) });
}

// Compare up to three products side by side
export async function compare(req, res) {
  const ids = String(req.query.ids || "").split(",").map((s) => oid(s.trim())).filter(Boolean).slice(0, 3);
  if (!ids.length) return res.json({ success: true, data: [] });
  const data = await req.db.collection("products").find({ _id: { $in: ids }, status: "approved" }, { projection: PUBLIC_FIELDS }).toArray();
  res.json({ success: true, data });
}
