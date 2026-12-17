import { Router } from "express";
import * as c from "./products.controller.js";

const router = Router();
router.get("/", c.explore);
router.get("/featured", c.featured);
router.get("/trending", c.trending);
router.get("/recent", c.recent);
router.get("/compare", c.compare);
router.get("/:id", c.details);
router.get("/:id/reviews", c.productReviews);
export default router;
