// Latest genuine reviews for the home page. Reviews can only be written by verified purchasers.
export async function latest(req, res) {
  const limit = Math.min(parseInt(req.query.limit) || 6, 12);
  const data = await req.db.collection("reviews").find({ status: "published", comment: { $ne: "" } }).sort({ createdAt: -1 }).limit(limit).toArray();
  res.json({ success: true, data });
}
