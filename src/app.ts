import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";
import { transactionRepository } from "./transaction-repository.js";
import { transactionStatuses, paymentMethods } from "./types.js";
import { mapSeFazStatus, SeFazError, seFazClient } from "./se-faz-client.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const createTransactionSchema = z.object({
  orderId: z.string().trim().min(1).max(100),
  amountInCents: z.number().int().positive().max(100_000_000),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Informe uma moeda de três letras.")
    .transform((value) => value.toUpperCase())
    .refine((value) => value === "BRL", "A moeda suportada é BRL.").default("BRL"),
  method: z.enum(paymentMethods),
  description: z.string().trim().max(500).optional(),
  buyerId: z.string().trim().min(1).max(100).optional(),
}).strict();

const listQuerySchema = z.object({
  orderId: z.string().trim().min(1).max(100).optional(),
  status: z.enum(transactionStatuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).strict();

const paymentIdSchema = z.string().uuid();

function requireJson(request: express.Request, response: express.Response, next: express.NextFunction): void {
  if (!request.is("application/json")) {
    response.status(415).json({ error: "Content-Type deve ser application/json." });
    return;
  }
  next();
}

app.get("/", (_request, response) => response.json({
  name: "NexPay API",
  status: "ok",
  provider: "Se Faz Gateway STAGING",
  simulated: true,
  endpoints: {
    health: "GET /health",
    createPayment: "POST /payments",
    listPayments: "GET /payments",
    getPayment: "GET /payments/:id",
  },
}));

app.get("/health", (_request, response) => response.json({ status: "ok" }));

app.post(["/payments", "/transactions"], requireJson, async (request, response) => {
  const parsed = createTransactionSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: "Dados inválidos.", details: parsed.error.issues });
  }

  seFazClient.assertConfigured();
  const transaction = transactionRepository.create(parsed.data);
  try {
    const result = await seFazClient.createPayment({ ...parsed.data, id: transaction.id });
    if (!result.id) throw new SeFazError("O Gateway Se Faz não retornou o ID do pagamento.", 502, true);
    transactionRepository.applyProviderResult({
      id: transaction.id,
      providerPaymentId: result.id,
      simulated: result.simulated ?? true,
      pixCode: result.pix_code ?? null,
      status: mapSeFazStatus(result.status),
    });
    return response.status(201).json({ data: transactionRepository.findById(transaction.id) });
  } catch (error) {
    const integrationError = error instanceof SeFazError
      ? error
      : new SeFazError("Falha inesperada ao integrar com o Gateway Se Faz.", 502, true);
    transactionRepository.recordIntegrationError(
      transaction.id,
      integrationError.message,
      !integrationError.outcomeUnknown,
    );
    const savedTransaction = transactionRepository.findById(transaction.id);
    return response.status(integrationError.statusCode).json({
      error: integrationError.message,
      paymentId: transaction.id,
      status: savedTransaction?.status ?? "pending",
      outcomeUnknown: integrationError.outcomeUnknown,
    });
  }
});

app.get(["/payments", "/transactions"], (request, response) => {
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

app.get(["/payments/:id", "/transactions/:id"], async (request, response) => {
  const paymentId = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
  const parsedId = paymentIdSchema.safeParse(paymentId);
  if (!parsedId.success) {
    return response.status(400).json({ error: "ID de transação inválido; informe um UUID." });
  }
  let transaction = transactionRepository.findById(paymentId);
  if (!transaction) return response.status(404).json({ error: "Transação não encontrada." });
  let providerSync: "ok" | "unavailable" = "ok";
  if (transaction.provider === "se_faz" && transaction.providerPaymentId) {
    try {
      const result = await seFazClient.getPayment(transaction.providerPaymentId);
      transactionRepository.applyProviderResult({ id: transaction.id, status: mapSeFazStatus(result.status) });
      transaction = transactionRepository.findById(transaction.id) ?? transaction;
    } catch (error) {
      if (!(error instanceof SeFazError)) throw error;
      transactionRepository.recordIntegrationError(transaction.id, error.message, false);
      transaction = transactionRepository.findById(transaction.id) ?? transaction;
      providerSync = "unavailable";
    }
  }
  return response.json({ data: transaction, providerSync });
});

app.use((_request, response) => response.status(404).json({ error: "Rota não encontrada." }));

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  const parserError = error as { type?: string };
  if (parserError.type === "entity.parse.failed" || (error instanceof SyntaxError && "body" in error)) {
    return response.status(400).json({ error: "JSON inválido." });
  }
  if (parserError.type === "entity.too.large") {
    return response.status(413).json({ error: "Corpo da requisição excede o limite de 16 KB." });
  }
  if (parserError.type === "charset.unsupported" || parserError.type === "encoding.unsupported") {
    return response.status(415).json({ error: "Charset ou codificação não suportados." });
  }
  if (error instanceof SeFazError) {
    return response.status(error.statusCode).json({ error: error.message });
  }
  console.error(error);
  return response.status(500).json({ error: "Erro interno do servidor." });
};
app.use(errorHandler);

export default app;
