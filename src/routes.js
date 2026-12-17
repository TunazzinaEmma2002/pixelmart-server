import { Router } from "express";
import { publicRouter as categoriesPublic, adminRouter as categoriesAdmin } from "./modules/categories/categories.routes.js";
import products from "./modules/products/products.routes.js";
import sellers from "./modules/sellers/sellers.routes.js";
import { latest } from "./modules/reviews/reviews.public.controller.js";
import { publicStats } from "./modules/products/stats.controller.js";

// Every feature lives in src/modules/<name>. They are mounted here.
const router = Router();
router.use("/categories", categoriesPublic);
router.use("/admin/categories", categoriesAdmin);
router.use("/products", products);
router.use("/sellers", sellers);
router.get("/reviews/latest", latest);
router.get("/stats/public", publicStats);
export default router;
