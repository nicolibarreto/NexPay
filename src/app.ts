import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { transactionRepository } from "./transaction-repository.js";
import { transactionStatuses, paymentMethods } from "./types.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const createTransactionSchema = z.object({
  orderId: z.string().trim().min(1).max(100),
  amountInCents: z.number().int().positive().max(100_000_000),
  currency: z.string().trim().length(3).transform((value) => value.toUpperCase()).default("BRL"),
  method: z.enum(paymentMethods),
  description: z.string().trim().max(500).optional(),
}).strict();

const listQuerySchema = z.object({
  orderId: z.string().trim().min(1).max(100).optional(),
  status: z.enum(transactionStatuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
}).strict();

app.get("/health", (_request, response) => response.json({ status: "ok" }));

app.post("/transactions", (request, response) => {
  const parsed = createTransactionSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: "Dados inválidos.", details: parsed.error.issues });
  }

  const transaction = transactionRepository.create(parsed.data);
  return response.status(201).json({ data: transaction });
});

app.get("/transactions", (request, response) => {
  const parsed = listQuerySchema.safeParse(request.query);
  if (!parsed.success) {
    return response.status(400).json({ error: "Parâmetros inválidos.", details: parsed.error.issues });
  }

  const { orderId, status, limit, offset } = parsed.data;
  const filters = { orderId, status };
  return response.json({
    data: transactionRepository.list({ ...filters, limit, offset }),
    pagination: { limit, offset, total: transactionRepository.count(filters) },
  });
});

app.get("/transactions/:id", (request, response) => {
  const transaction = transactionRepository.findById(request.params.id);
  if (!transaction) return response.status(404).json({ error: "Transação não encontrada." });
  return response.json({ data: transaction });
});

app.use((_request, response) => response.status(404).json({ error: "Rota não encontrada." }));

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return response.status(400).json({ error: "JSON inválido." });
  }
  console.error(error);
  return response.status(500).json({ error: "Erro interno do servidor." });
};
app.use(errorHandler);

export default app;
