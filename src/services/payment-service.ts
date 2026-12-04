import { transactionRepository } from "../transaction-repository.js";
import { mapSeFazStatus, seFazClient } from "../se-faz-client.js";
import { SeFazError } from "../errors/se-faz-error.js";
import type { Transaction, TransactionStatus } from "../types.js";
import type { CreatePaymentInput, ListPaymentsQuery } from "../validation/payment-schemas.js";

export type CreatePaymentResult =
  | { kind: "created"; transaction: Transaction }
  | {
      kind: "integration-error";
      statusCode: number;
      message: string;
      paymentId: string;
      status: TransactionStatus;
      outcomeUnknown: boolean;
    };

export const paymentService = {
  async create(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    seFazClient.assertConfigured();
    const transaction = transactionRepository.create(input);
    let providerResult: Awaited<ReturnType<typeof seFazClient.createPayment>>;
    try {
      providerResult = await seFazClient.createPayment({ ...input, id: transaction.id });
      if (!providerResult.id) {
        throw new SeFazError("O Gateway Se Faz não retornou o ID do pagamento.", 502, true);
      }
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
      return {
        kind: "integration-error",
        statusCode: integrationError.statusCode,
        message: integrationError.message,
        paymentId: transaction.id,
        status: savedTransaction?.status ?? "pending",
        outcomeUnknown: integrationError.outcomeUnknown,
      };
    }

    transactionRepository.applyProviderResult({
      id: transaction.id,
      providerPaymentId: providerResult.id,
      simulated: providerResult.simulated ?? true,
      pixCode: providerResult.pix_code ?? null,
      status: mapSeFazStatus(providerResult.status),
    });
    return {
      kind: "created",
      transaction: transactionRepository.findById(transaction.id) ?? transaction,
    };
  },

  list(query: ListPaymentsQuery) {
    const { orderId, status, createdFrom, createdTo, limit, offset } = query;
    const filters = { orderId, status, createdFrom, createdTo };
    return {
      data: transactionRepository.list({ ...filters, limit, offset }),
      pagination: { limit, offset, total: transactionRepository.count(filters) },
    };
  },

  async findById(id: string): Promise<{ transaction: Transaction; providerSync: "ok" | "unavailable" } | undefined> {
    let transaction = transactionRepository.findById(id);
    if (!transaction) return undefined;
    let providerSync: "ok" | "unavailable" = "ok";

    if (transaction.provider === "se_faz" && transaction.providerPaymentId) {
      try {
        const result = await seFazClient.getPayment(transaction.providerPaymentId);
        transactionRepository.applyProviderResult({
          id: transaction.id,
          status: mapSeFazStatus(result.status),
        });
      } catch (error) {
        if (!(error instanceof SeFazError)) throw error;
        transactionRepository.recordIntegrationError(transaction.id, error.message, false);
        providerSync = "unavailable";
      }
      transaction = transactionRepository.findById(transaction.id) ?? transaction;
    }

    return { transaction, providerSync };
  },
};
