export async function publicStats(req, res) {
  const db = req.db;
  const [products, sellers, buyers, orders] = await Promise.all([
    db.collection("products").countDocuments({ status: "approved" }),
    db.collection("user").countDocuments({ role: "seller" }),
    db.collection("user").countDocuments({ role: "buyer" }),
    db.collection("orders").countDocuments({ paymentStatus: "paid" }),
  ]);
  res.json({ success: true, data: { products, sellers, buyers, downloads: orders } });
}
