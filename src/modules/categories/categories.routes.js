import { Router } from "express";
import * as c from "./categories.controller.js";
import { verifyAdmin } from "../../middleware/auth.js";

export const publicRouter = Router();
publicRouter.get("/", c.listActive);

export const adminRouter = Router();
adminRouter.use(verifyAdmin);
adminRouter.get("/", c.listAll);
adminRouter.post("/", c.create);
adminRouter.patch("/:id", c.update);
