import { notFound } from "../../utils/httpError.js";
import { oid } from "../../utils/helpers.js";
import { PUBLIC_FIELDS } from "../products/products.controller.js";

// The wishlist is stored inside the user document as a list of product ids ($addToSet prevents duplicates).
export async function list(req, res) {
  const me = await req.db.collection("user").findOne({ _id: req.user._id });
  const ids = me.wishlist || [];
  const data = ids.length ? await req.db.collection("products").find({ _id: { $in: ids }, status: "approved" }, { projection: PUBLIC_FIELDS }).toArray() : [];
  res.json({ success: true, data, ids: ids.map(String) });
}
export async function add(req, res) {
  const id = oid(req.params.productId);
  const p = id && (await req.db.collection("products").findOne({ _id: id, status: "approved" }));
  if (!p) throw notFound("Product not found");
  await req.db.collection("user").updateOne({ _id: req.user._id }, { $addToSet: { wishlist: id } });
  res.status(201).json({ success: true, message: "Saved to wishlist" });
}
export async function removeOne(req, res) {
  const id = oid(req.params.productId);
  await req.db.collection("user").updateOne({ _id: req.user._id }, { $pull: { wishlist: id } });
  res.json({ success: true, message: "Removed from wishlist" });
}
