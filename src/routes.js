import { Router } from "express";
import { publicRouter as categoriesPublic, adminRouter as categoriesAdmin } from "./modules/categories/categories.routes.js";
import products from "./modules/products/products.routes.js";
import sellers from "./modules/sellers/sellers.routes.js";
import reviews from "./modules/reviews/reviews.routes.js";
import users from "./modules/users/users.routes.js";
import wishlist from "./modules/wishlist/wishlist.routes.js";
import admin from "./modules/admin/admin.routes.js";
import seller from "./modules/seller/seller.routes.js";
import orders from "./modules/orders/orders.routes.js";
import payments from "./modules/payments/payments.routes.js";
import { publicStats } from "./modules/products/stats.controller.js";

// Every feature lives in src/modules/<name>. They are mounted here.
const router = Router();
router.use("/categories", categoriesPublic);
router.use("/admin/categories", categoriesAdmin);
router.use("/admin", admin);
router.use("/products", products);
router.use("/sellers", sellers);
router.use("/seller", seller);
router.use("/orders", orders);
router.use("/payments", payments);
router.use("/reviews", reviews);
router.use("/users", users);
router.use("/wishlist", wishlist);
router.get("/stats/public", publicStats);
export default router;
