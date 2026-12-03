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
      INSERT INTO transactions (id, order_id, amount_in_cents, currency, method, status, description, created_at, updated_at)
      VALUES (@id, @orderId, @amountInCents, @currency, @method, 'pending', @description, @now, @now)
    `).run({ ...input, id, now, description: input.description ?? null });
    return toTransaction(selectById.get(id) as TransactionRow);
  },

  findById(id: string): Transaction | undefined {
    const row = selectById.get(id) as TransactionRow | undefined;
    return row ? toTransaction(row) : undefined;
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
