import express from "express";
import { errorHandler } from "./middleware/error-handler.js";
import paymentRoutes from "./routes/payment-routes.js";
import systemRoutes from "./routes/system-routes.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use(systemRoutes);
app.use(paymentRoutes);
app.use((_request, response) => response.status(404).json({ error: "Rota não encontrada." }));
app.use(errorHandler);

export default app;
