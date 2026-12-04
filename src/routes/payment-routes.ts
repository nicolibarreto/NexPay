import { Router } from "express";
import { paymentController } from "../controllers/payment-controller.js";
import { requireJson } from "../middleware/require-json.js";

const router = Router();

router.post(["/payments", "/transactions"], requireJson, paymentController.create);
router.get(["/payments", "/transactions"], paymentController.list);
router.get(["/payments/:id", "/transactions/:id"], paymentController.findById);

export default router;
