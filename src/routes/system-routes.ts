import { Router } from "express";

const router = Router();

router.get("/", (_request, response) => response.json({
  name: "NexPay API",
  status: "ok",
  provider: "Se Faz Gateway STAGING",
  simulated: true,
  endpoints: {
    health: "GET /health",
    createPayment: "POST /payments",
    listPayments: "GET /payments",
    getPayment: "GET /payments/:id",
    docs: "GET /docs",
    openApi: "GET /openapi.json",
  },
}));

router.get("/health", (_request, response) => response.json({ status: "ok" }));

export default router;
