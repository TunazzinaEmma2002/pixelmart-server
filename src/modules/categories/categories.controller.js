import { z } from "zod";
import { conflict, notFound } from "../../utils/httpError.js";
import { oid } from "../../utils/helpers.js";

const slugify = (s) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// Public: active categories with how many approved products each one has
export async function listActive(req, res) {
  const cats = await req.db.collection("categories").find({ active: true }).sort({ name: 1 }).toArray();
  const counts = await req.db.collection("products").aggregate([
    { $match: { status: "approved" } },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
  ]).toArray();
  const map = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({ success: true, data: cats.map((c) => ({ ...c, count: map.get(String(c._id)) || 0 })) });
}

// Admin
export async function listAll(req, res) {
  const cats = await req.db.collection("categories").find({}).sort({ name: 1 }).toArray();
  res.json({ success: true, data: cats });
}

const createSchema = z.object({ name: z.string().trim().min(2).max(40), icon: z.string().trim().max(30).optional() });
export async function create(req, res) {
  const body = createSchema.parse(req.body);
  const slug = slugify(body.name);
  if (!slug) throw conflict("Please use letters or numbers in the name");
  const col = req.db.collection("categories");
  if (await col.findOne({ slug })) throw conflict("This category already exists");
  const doc = { name: body.name, slug, icon: body.icon || "", active: true, createdAt: new Date() };
  const { insertedId } = await col.insertOne(doc);
  res.status(201).json({ success: true, data: { ...doc, _id: insertedId } });
}

const updateSchema = z.object({ name: z.string().trim().min(2).max(40).optional(), active: z.boolean().optional() });
export async function update(req, res) {
  const id = oid(req.params.id);
  if (!id) throw notFound("Category not found");
  const body = updateSchema.parse(req.body);
  const set = {};
  if (body.name) set.name = body.name;
  if (typeof body.active === "boolean") set.active = body.active;
  const cat = await req.db.collection("categories").findOneAndUpdate({ _id: id }, { $set: set }, { returnDocument: "after" });
  if (!cat) throw notFound("Category not found");
  if (set.name) await req.db.collection("products").updateMany({ categoryId: id }, { $set: { categoryName: set.name } });
  res.json({ success: true, data: cat });
}
