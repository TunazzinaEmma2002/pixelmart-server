import { Router } from "express";
import * as c from "./payments.controller.js";

// Stripe sends the buyer's browser back to one of these addresses after the hosted payment page.
const router = Router();
router.get("/success", c.success);
router.get("/cancel", c.cancel);
router.get("/fail", c.fail);
export default router;
