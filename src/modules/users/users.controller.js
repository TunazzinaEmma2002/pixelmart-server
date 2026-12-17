import { z } from "zod";

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name needs at least 2 characters").max(60).optional(),
  image: z.string().trim().url("Photo must be an image link").or(z.literal("")).optional(),
  phone: z.string().trim().regex(/^(\+?88)?01[3-9]\d{8}$/, "Enter a valid Bangladeshi phone number").or(z.literal("")).optional(),
  bio: z.string().trim().max(300, "Bio can be at most 300 characters").optional(),
});

const shape = (u) => ({
  _id: u._id, name: u.name, email: u.email, image: u.image || "", phone: u.phone || "", bio: u.bio || "",
  role: u.role || "buyer", status: u.status || "active", createdAt: u.createdAt,
  sellerApplication: u.sellerApplication || null, storeName: u.sellerApplication?.storeName || "",
});

export async function me(req, res) {
  const u = await req.db.collection("user").findOne({ _id: req.user._id });
  res.json({ success: true, data: shape(u) });
}

// Only name, photo, phone and bio can be changed here. Role and status are never accepted from the browser.
export async function updateMe(req, res) {
  const body = profileSchema.parse(req.body);
  const set = { updatedAt: new Date() };
  for (const k of ["name", "image", "phone", "bio"]) if (body[k] !== undefined) set[k] = body[k];
  const u = await req.db.collection("user").findOneAndUpdate({ _id: req.user._id }, { $set: set }, { returnDocument: "after" });
  if (set.name) {
    await req.db.collection("products").updateMany({ sellerId: req.user._id }, { $set: { sellerName: set.name } });
    await req.db.collection("reviews").updateMany({ buyerId: req.user._id }, { $set: { buyerName: set.name } });
  }
  if (set.image !== undefined) await req.db.collection("reviews").updateMany({ buyerId: req.user._id }, { $set: { buyerImage: set.image } });
  res.json({ success: true, data: shape(u) });
}
