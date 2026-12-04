import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "../docs/openapi.js";

const router = Router();

router.get("/openapi.json", (_request, response) => response.json(openApiDocument));
router.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    explorer: true,
    customSiteTitle: "NexPay API — Swagger",
    swaggerOptions: { persistAuthorization: false, displayRequestDuration: true },
  }),
);

export default router;
