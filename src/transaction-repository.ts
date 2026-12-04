import { randomUUID } from "node:crypto";
import { database } from "./database.js";
import type { PaymentMethod, Transaction, TransactionStatus } from "./types.js";

interface TransactionRow {
  id: string;
  order_id: string;
  amount_in_cents: number;
  currency: string;
  method: PaymentMethod;
  status: TransactionStatus;
  provider: "se_faz" | "legacy";
  provider_payment_id: string | null;
  provider_pix_code: string | null;
  integration_error: string | null;
  simulated: number;
  description: string | null;
  created_at: string;
  updated_at: string;
}

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    orderId: row.order_id,
    amountInCents: row.amount_in_cents,
    currency: row.currency,
    method: row.method,
    status: row.status,
    provider: row.provider,
    providerPaymentId: row.provider_payment_id,
    simulated: row.simulated === 1,
    providerEnvironment: row.provider === "se_faz" ? "staging" : null,
    providerPixCode: row.provider_pix_code,
    integrationError: row.integration_error,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const selectById = database.prepare("SELECT * FROM transactions WHERE id = ?");

export const transactionRepository = {
  create(input: {
    orderId: string;
    amountInCents: number;
    currency: string;
    method: PaymentMethod;
    description?: string;
  }): Transaction {
    const id = randomUUID();
    const now = new Date().toISOString();
    database.prepare(`
      INSERT INTO transactions (id, order_id, amount_in_cents, currency, method, status, description, provider, simulated, created_at, updated_at)
      VALUES (@id, @orderId, @amountInCents, @currency, @method, 'pending', @description, 'se_faz', 1, @now, @now)
    `).run({ ...input, id, now, description: input.description ?? null });
    return toTransaction(selectById.get(id) as TransactionRow);
  },

  findById(id: string): Transaction | undefined {
    const row = selectById.get(id) as TransactionRow | undefined;
    return row ? toTransaction(row) : undefined;
  },

  applyProviderResult(input: {
    id: string;
    providerPaymentId?: string | null;
    simulated?: boolean;
    pixCode?: string | null;
    status: TransactionStatus;
  }): void {
    database.transaction(() => {
      const current = selectById.get(input.id) as TransactionRow | undefined;
      if (!current) return;
      // Once a payment reaches a terminal state, later provider responses cannot reverse it.
      const status = current.status === "pending" ? input.status : current.status;
      database.prepare(`
        UPDATE transactions SET
          status = ?,
          provider_payment_id = COALESCE(?, provider_payment_id),
          simulated = COALESCE(?, simulated),
          provider_pix_code = COALESCE(?, provider_pix_code),
          integration_error = NULL,
          updated_at = ?
        WHERE id = ?
      `).run(
        status,
        input.providerPaymentId ?? null,
        input.simulated === undefined ? null : input.simulated ? 1 : 0,
        input.pixCode ?? null,
        new Date().toISOString(),
        input.id,
      );
    })();
  },

  recordIntegrationError(id: string, message: string, definitiveFailure: boolean): void {
    database.prepare(`
      UPDATE transactions SET
        status = CASE WHEN status = 'pending' AND ? = 1 THEN 'failed' ELSE status END,
        integration_error = ?,
        updated_at = ?
      WHERE id = ?
    `).run(definitiveFailure ? 1 : 0, message.trim().slice(0, 500), new Date().toISOString(), id);
  },

  list(filters: {
    orderId?: string;
    status?: TransactionStatus;
    createdFrom?: string;
    createdTo?: string;
    limit: number;
    offset: number;
  }): Transaction[] {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (filters.orderId) {
      conditions.push("order_id = ?");
      values.push(filters.orderId);
    }
    if (filters.status) {
      conditions.push("status = ?");
      values.push(filters.status);
    }
    if (filters.createdFrom) {
      conditions.push("created_at >= ?");
      values.push(filters.createdFrom);
    }
    if (filters.createdTo) {
      conditions.push("created_at <= ?");
      values.push(filters.createdTo);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = database.prepare(`
      SELECT * FROM transactions ${where}
      ORDER BY created_at DESC LIMIT ? OFFSET ?
    `).all(...values, filters.limit, filters.offset) as TransactionRow[];
    return rows.map(toTransaction);
  },

  count(filters: { orderId?: string; status?: TransactionStatus; createdFrom?: string; createdTo?: string }): number {
    const conditions: string[] = [];
    const values: unknown[] = [];
    if (filters.orderId) {
      conditions.push("order_id = ?");
      values.push(filters.orderId);
    }
    if (filters.status) {
      conditions.push("status = ?");
      values.push(filters.status);
    }
    if (filters.createdFrom) {
      conditions.push("created_at >= ?");
      values.push(filters.createdFrom);
    }
    if (filters.createdTo) {
      conditions.push("created_at <= ?");
      values.push(filters.createdTo);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    return (database.prepare(`SELECT COUNT(*) AS total FROM transactions ${where}`)
      .get(...values) as { total: number }).total;
  },
};
