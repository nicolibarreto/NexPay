import { z } from "zod";
import { paymentMethods, transactionStatuses } from "../types.js";

export const createPaymentSchema = z.object({
  orderId: z.string().trim().min(1).max(100),
  amountInCents: z.number().int().positive().max(100_000_000),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Informe uma moeda de três letras.")
    .transform((value) => value.toUpperCase())
    .refine((value) => value === "BRL", "A moeda suportada é BRL.").default("BRL"),
  method: z.enum(paymentMethods),
  description: z.string().trim().max(500).optional(),
  buyerId: z.string().trim().min(1).max(100).optional(),
}).strict();

export const listPaymentsQuerySchema = z.object({
  orderId: z.string().trim().min(1).max(100).optional(),
  status: z.enum(transactionStatuses).optional(),
  createdFrom: z.string().datetime({ offset: true }).transform((value) => new Date(value).toISOString()).optional(),
  createdTo: z.string().datetime({ offset: true }).transform((value) => new Date(value).toISOString()).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).strict().superRefine((query, context) => {
  if (query.createdFrom && query.createdTo && query.createdFrom > query.createdTo) {
    context.addIssue({ code: "custom", path: ["createdTo"], message: "createdTo deve ser igual ou posterior a createdFrom." });
  }
});

export const paymentIdSchema = z.string().uuid();

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
