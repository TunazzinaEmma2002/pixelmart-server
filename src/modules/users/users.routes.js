import { Router } from "express";
import * as c from "./users.controller.js";
import { verifyToken } from "../../middleware/auth.js";

const router = Router();
router.get("/me", verifyToken, c.me);
router.patch("/me", verifyToken, c.updateMe);
export default router;
