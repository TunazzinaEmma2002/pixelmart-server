import { Router } from "express";
import { publicRouter as categoriesPublic, adminRouter as categoriesAdmin } from "./modules/categories/categories.routes.js";
import products from "./modules/products/products.routes.js";
import sellers from "./modules/sellers/sellers.routes.js";
import { latest } from "./modules/reviews/reviews.public.controller.js";
import seller from "./modules/seller/seller.routes.js";
import orders from "./modules/orders/orders.routes.js";
import payments from "./modules/payments/payments.routes.js";
import { publicStats } from "./modules/products/stats.controller.js";

// Every feature lives in src/modules/<name>. They are mounted here.
const router = Router();
router.use("/categories", categoriesPublic);
router.use("/admin/categories", categoriesAdmin);
router.use("/products", products);
router.use("/sellers", sellers);
router.use("/seller", seller);
router.use("/orders", orders);
router.use("/payments", payments);
router.get("/reviews/latest", latest);
router.get("/stats/public", publicStats);
export default router;
