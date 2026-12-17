import { Router } from "express";
import * as c from "./sellers.controller.js";
import { verifyBuyer } from "../../middleware/auth.js";
import { verifyToken } from "../../middleware/auth.js";

const router = Router();
router.get("/featured", c.featuredCreators);
router.post("/apply", verifyBuyer, c.apply);
router.get("/application/me", verifyToken, c.myApplication);
router.get("/:id", c.publicProfile);
export default router;
