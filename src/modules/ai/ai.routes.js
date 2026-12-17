import { Router } from "express";
import { recommend } from "./ai.controller.js";

const router = Router();
router.post("/recommend", recommend);
export default router;
