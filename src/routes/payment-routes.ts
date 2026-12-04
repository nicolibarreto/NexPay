import { Router } from "express";
import { paymentController } from "../controllers/payment-controller.js";
import { requireApiAccess } from "../middleware/require-api-access.js";
import { requireJson } from "../middleware/require-json.js";

const router = Router();

router.post(["/payments", "/transactions"], requireApiAccess("write"), requireJson, paymentController.create);
router.get(["/payments", "/transactions"], requireApiAccess("read"), paymentController.list);
router.get(["/payments/:id", "/transactions/:id"], requireApiAccess("read"), paymentController.findById);

export default router;
