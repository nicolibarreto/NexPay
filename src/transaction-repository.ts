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

  updateProviderInfo(id: string, providerPaymentId: string | null, simulated: boolean, pixCode: string | null): void {
    database.prepare(`
      UPDATE transactions SET provider_payment_id = ?, simulated = ?, provider_pix_code = ?, updated_at = ? WHERE id = ?
    `).run(providerPaymentId, simulated ? 1 : 0, pixCode, new Date().toISOString(), id);
  },

  updateStatus(id: string, status: TransactionStatus): void {
    database.prepare("UPDATE transactions SET status = ?, updated_at = ? WHERE id = ?")
      .run(status, new Date().toISOString(), id);
  },

  list(filters: {
    orderId?: string;
    status?: TransactionStatus;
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
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = database.prepare(`
      SELECT * FROM transactions ${where}
      ORDER BY created_at DESC LIMIT ? OFFSET ?
    `).all(...values, filters.limit, filters.offset) as TransactionRow[];
    return rows.map(toTransaction);
  },

  count(filters: { orderId?: string; status?: TransactionStatus }): number {
    const conditions: string[] = [];
    const values: string[] = [];
    if (filters.orderId) {
      conditions.push("order_id = ?");
      values.push(filters.orderId);
    }
    if (filters.status) {
      conditions.push("status = ?");
      values.push(filters.status);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    return (database.prepare(`SELECT COUNT(*) AS total FROM transactions ${where}`)
      .get(...values) as { total: number }).total;
  },
};
