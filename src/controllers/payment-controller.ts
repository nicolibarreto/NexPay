import type { Request, Response } from "express";
import { paymentService } from "../services/payment-service.js";
import {
  createPaymentSchema,
  listPaymentsQuerySchema,
  paymentIdSchema,
} from "../validation/payment-schemas.js";

export const paymentController = {
  async create(request: Request, response: Response) {
    const parsed = createPaymentSchema.safeParse(request.body);
    if (!parsed.success) {
      return response.status(400).json({ error: "Dados inválidos.", details: parsed.error.issues });
    }

    const result = await paymentService.create(parsed.data);
    if (result.kind === "integration-error") {
      return response.status(result.statusCode).json({
        error: result.message,
        paymentId: result.paymentId,
        status: result.status,
        outcomeUnknown: result.outcomeUnknown,
      });
    }
    return response.status(201).json({ data: result.transaction });
  },

  list(request: Request, response: Response) {
    const parsed = listPaymentsQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return response.status(400).json({ error: "Parâmetros inválidos.", details: parsed.error.issues });
    }
    return response.json(paymentService.list(parsed.data));
  },

  async findById(request: Request, response: Response) {
    const id = Array.isArray(request.params.id) ? request.params.id[0] : request.params.id;
    const parsed = paymentIdSchema.safeParse(id);
    if (!parsed.success) {
      return response.status(400).json({ error: "ID de transação inválido; informe um UUID." });
    }
    const result = await paymentService.findById(parsed.data);
    if (!result) return response.status(404).json({ error: "Transação não encontrada." });
    return response.json({ data: result.transaction, providerSync: result.providerSync });
  },
};
