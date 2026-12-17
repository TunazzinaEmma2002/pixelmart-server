import { Router } from "express";
import * as c from "./payments.controller.js";

// SSLCommerz sends the buyer's browser (POST) and its own server (IPN) to these addresses.
const router = Router();
for (const [path, handler] of [["/success", c.success], ["/fail", c.fail], ["/cancel", c.cancel], ["/ipn", c.ipn]]) {
  router.post(path, handler);
  if (path !== "/ipn") router.get(path, handler);
}
export default router;
