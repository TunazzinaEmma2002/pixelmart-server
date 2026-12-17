import { Router } from "express";
import * as c from "./orders.controller.js";
import { verifyBuyer, verifyToken } from "../../middleware/auth.js";

const router = Router();
router.post("/checkout", verifyBuyer, c.checkout);
router.get("/mine", verifyBuyer, c.listMine);
router.get("/by-tran/:tranId", verifyBuyer, c.getByTran);
router.get("/:id", verifyToken, c.getOne);
router.get("/:id/items/:productId/download", verifyBuyer, c.download);
export default router;
