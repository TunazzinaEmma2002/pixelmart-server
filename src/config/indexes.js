// Indexes for the fields we query most. Each line says why it exists.
export async function ensureIndexes(db) {
  const c = (n) => db.collection(n);
  await Promise.all([
    // Explore page: filter by status + category/price/rating, then sort
    c("products").createIndex({ status: 1, categoryId: 1, finalPrice: 1 }),
    c("products").createIndex({ status: 1, createdAt: -1 }),            // Recently added
    c("products").createIndex({ status: 1, totalSales: -1 }),           // Best selling / trending
    c("products").createIndex({ status: 1, avgRating: -1 }),            // Rating filter
    c("products").createIndex({ sellerId: 1, status: 1 }),              // Seller "My products"
    c("products").createIndex({ tags: 1 }),                             // Tag search
    // Orders
    c("orders").createIndex({ buyerId: 1, createdAt: -1 }),             // Buyer purchases
    c("orders").createIndex({ "items.sellerId": 1, paymentStatus: 1 }), // Seller sales
    c("orders").createIndex({ tranId: 1 }, { unique: true }),           // Gateway callbacks
    c("orders").createIndex({ paymentStatus: 1, paidAt: -1 }),          // Revenue charts
    // Payments
    c("payments").createIndex({ tranId: 1 }, { unique: true }),
    c("payments").createIndex({ orderId: 1 }),
    // Reviews: one review per buyer per product
    c("reviews").createIndex({ productId: 1, buyerId: 1 }, { unique: true }),
    c("reviews").createIndex({ sellerId: 1, createdAt: -1 }),
    c("reviews").createIndex({ status: 1, createdAt: -1 }),
    // Categories
    c("categories").createIndex({ slug: 1 }, { unique: true }),
    // Users (Better Auth creates its own email index)
    c("user").createIndex({ role: 1, createdAt: -1 }),
    c("user").createIndex({ "sellerApplication.status": 1 }),
  ]);
}
