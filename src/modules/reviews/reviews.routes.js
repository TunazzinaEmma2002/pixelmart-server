import { Router } from "express";
import * as c from "./reviews.controller.js";
import { latest } from "./reviews.public.controller.js";
import { verifyBuyer } from "../../middleware/auth.js";

const router = Router();
router.get("/latest", latest);
router.get("/mine", verifyBuyer, c.mine);
router.get("/eligibility/:productId", verifyBuyer, c.eligibility);
router.post("/", verifyBuyer, c.create);
router.patch("/:id", verifyBuyer, c.update);
router.delete("/:id", verifyBuyer, c.remove);
export default router;
