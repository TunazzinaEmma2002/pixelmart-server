import { Router } from "express";
import { recommend } from "./ai.controller.js";

const router = Router();
router.post("/recommend", async (req, res, next) => {
  try {
    await recommend(req, res);
  } catch (e) {
    next(e);
  }
});
export default router;