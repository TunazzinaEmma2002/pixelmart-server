import { Router } from "express";
import { verifySeller } from "../../middleware/auth.js";
import { receiveFile, uploadProductFile } from "../files/files.controller.js";
import * as products from "./seller.products.controller.js";

const router = Router();
router.use(verifySeller);
router.post("/files", receiveFile, uploadProductFile);
router.get("/products", products.listMine);
router.post("/products", products.create);
router.get("/products/:id", products.getMine);
router.patch("/products/:id", products.update);
router.delete("/products/:id", products.remove);
export default router;
