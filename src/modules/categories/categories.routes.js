import { Router } from "express";
import { createAdminCategory, listCategories } from "./categories.controller.js";

const router = Router();

router.get("/categories", listCategories);
router.post("/admin/categories", createAdminCategory);

export default router;
