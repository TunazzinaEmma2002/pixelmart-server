import { Router } from "express";
import * as c from "./wishlist.controller.js";
import { verifyBuyer } from "../../middleware/auth.js";

const router = Router();
router.use(verifyBuyer);
router.get("/", c.list);
router.post("/:productId", c.add);
router.delete("/:productId", c.removeOne);
export default router;
