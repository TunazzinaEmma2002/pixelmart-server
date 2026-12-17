import { z } from "zod";
import { badRequest, notFound, forbidden } from "../../utils/httpError.js";
import { oid, finalPrice, pageParams, pageMeta, escapeRegex } from "../../utils/helpers.js";
import { FILE_TYPES } from "../../utils/constants.js";
import { deleteFile } from "../files/files.controller.js";

const idStr = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");
const productSchema = z.object({
  name: z.string().trim().min(3, "Product name needs at least 3 characters").max(120),
  categoryId: idStr,
  shortDescription: z.string().trim().min(10, "Short description needs at least 10 characters").max(200),
  description: z.string().trim().min(30, "Full description needs at least 30 characters").max(5000),
  thumbnail: z.string().trim().url("Thumbnail must be an image link"),
  previews: z.array(z.string().trim().url("Preview must be an image link")).min(1, "Add at least one preview image").max(8),
  fileId: idStr,
  price: z.coerce.number().min(1, "Price must be at least 1 BDT").max(1000000),
  discountPrice: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().min(0).optional()),
  tags: z.array(z.string().trim().min(1).max(30)).min(1, "Add at least one tag").max(10),
  fileType: z.enum(FILE_TYPES, { message: "Choose a valid file type" }),
});
const updateSchema = productSchema.partial();
// Changing any of these sends an approved product back to Pending so the admin can check it again.
const IMPORTANT = ["name", "categoryId", "shortDescription", "description", "thumbnail", "previews", "fileId", "fileType"];

async function checkRefs(req, data) {
  let category = null, file = null;
  if (data.categoryId) {
    category = await req.db.collection("categories").findOne({ _id: oid(data.categoryId), active: true });
    if (!category) throw badRequest("Choose an active category");
  }
  if (data.fileId) {
    file = await req.db.collection("productFiles.files").findOne({ _id: oid(data.fileId), "metadata.ownerId": req.user._id });
    if (!file) throw badRequest("Upload your product file first (it was not found)");
  }
  if (data.discountPrice !== undefined && data.price !== undefined && data.discountPrice >= data.price) throw badRequest("Discount price must be lower than the regular price");
  return { category, file };
}

export async function create(req, res) {
  const data = productSchema.parse(req.body);
  const { category, file } = await checkRefs(req, data);
  const me = await req.db.collection("user").findOne({ _id: req.user._id });
  const doc = {
    name: data.name, categoryId: category._id, categoryName: category.name,
    shortDescription: data.shortDescription, description: data.description,
    thumbnail: data.thumbnail, previews: data.previews, tags: [...new Set(data.tags.map((t) => t.toLowerCase()))],
    price: data.price, discountPrice: data.discountPrice ?? null, finalPrice: 0,
    fileType: data.fileType, fileId: file._id, fileName: file.filename, fileSizeBytes: file.length,
    sellerId: req.user._id, sellerName: req.user.name, storeName: me.sellerApplication?.storeName || req.user.name,
    status: "pending", rejectionReason: "", totalSales: 0, avgRating: 0, reviewCount: 0,
    createdAt: new Date(), updatedAt: new Date(),
  };
  doc.finalPrice = finalPrice(doc);
  const { insertedId } = await req.db.collection("products").insertOne(doc);
  res.status(201).json({ success: true, data: { ...doc, _id: insertedId } });
}

export async function listMine(req, res) {
  const { status, q } = req.query;
  const filter = { sellerId: req.user._id };
  if (status && status !== "all") filter.status = String(status);
  if (q) filter.name = { $regex: escapeRegex(q), $options: "i" };
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const col = req.db.collection("products");
  const [total, data] = await Promise.all([
    col.countDocuments(filter),
    col.find(filter, { projection: { fileId: 0 } }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
  ]);
  res.json({ success: true, data, pagination: pageMeta(total, page, limit) });
}

async function ownProduct(req) {
  const id = oid(req.params.id);
  const p = id && (await req.db.collection("products").findOne({ _id: id }));
  if (!p) throw notFound("Product not found");
  if (String(p.sellerId) !== String(req.user._id)) throw forbidden("This is not your product", "NOT_OWNER");
  return p;
}

export async function getMine(req, res) {
  const p = await ownProduct(req);
  res.json({ success: true, data: { ...p, fileId: String(p.fileId) } });
}

export async function update(req, res) {
  const p = await ownProduct(req);
  const data = updateSchema.parse(req.body);
  const { category, file } = await checkRefs(req, { ...data, price: data.price ?? p.price, discountPrice: data.discountPrice !== undefined ? data.discountPrice : p.discountPrice ?? undefined });
  const set = { updatedAt: new Date() };
  for (const k of ["name", "shortDescription", "description", "thumbnail", "previews", "price", "fileType"]) if (data[k] !== undefined) set[k] = data[k];
  if (data.tags) set.tags = [...new Set(data.tags.map((t) => t.toLowerCase()))];
  if (data.discountPrice !== undefined) set.discountPrice = data.discountPrice;
  if (category) { set.categoryId = category._id; set.categoryName = category.name; }
  if (file) { set.fileId = file._id; set.fileName = file.filename; set.fileSizeBytes = file.length; }
  const merged = { ...p, ...set };
  set.finalPrice = finalPrice(merged);
  const changedImportant = IMPORTANT.some((k) => data[k] !== undefined && JSON.stringify(data[k]) !== JSON.stringify(k === "categoryId" ? String(p.categoryId) : k === "fileId" ? String(p.fileId) : p[k]));
  if (changedImportant && ["approved", "rejected"].includes(p.status)) { set.status = "pending"; set.rejectionReason = ""; }
  await req.db.collection("products").updateOne({ _id: p._id }, { $set: set });
  if (file && String(file._id) !== String(p.fileId) && !p.totalSales) await deleteFile(req, p.fileId);
  const fresh = await req.db.collection("products").findOne({ _id: p._id });
  res.json({ success: true, data: { ...fresh, fileId: String(fresh.fileId) } });
}

// Products that were already sold are archived (buyers keep their downloads). Others are deleted.
export async function remove(req, res) {
  const p = await ownProduct(req);
  if (p.totalSales > 0) {
    await req.db.collection("products").updateOne({ _id: p._id }, { $set: { status: "archived", updatedAt: new Date() } });
    return res.json({ success: true, archived: true, message: "Product archived because it already has sales" });
  }
  await req.db.collection("products").deleteOne({ _id: p._id });
  await deleteFile(req, p.fileId);
  res.json({ success: true, deleted: true, message: "Product deleted" });
}
