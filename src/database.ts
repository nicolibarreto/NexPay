import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { appConfig } from "./config/env.js";

const databasePath = resolve(appConfig.databasePath);
mkdirSync(dirname(databasePath), { recursive: true });

export const database = new Database(databasePath);
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    amount_in_cents INTEGER NOT NULL CHECK (amount_in_cents > 0),
    currency TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('pix', 'credit_card', 'debit_card', 'boleto')),
    status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
    description TEXT,
    provider TEXT NOT NULL DEFAULT 'se_faz',
    provider_payment_id TEXT,
    provider_pix_code TEXT,
    integration_error TEXT,
    simulated INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS transactions_order_id_idx ON transactions(order_id);
  CREATE INDEX IF NOT EXISTS transactions_status_idx ON transactions(status);
  CREATE INDEX IF NOT EXISTS transactions_created_at_idx ON transactions(created_at DESC);
`);

const transactionColumns = new Set(
  (database.pragma("table_info(transactions)") as Array<{ name: string }>).map((column) => column.name),
);
if (!transactionColumns.has("provider")) {
  database.exec("ALTER TABLE transactions ADD COLUMN provider TEXT NOT NULL DEFAULT 'legacy'");
}
database.exec("UPDATE transactions SET provider = 'legacy' WHERE provider <> 'se_faz'");
if (!transactionColumns.has("provider_payment_id")) {
  database.exec("ALTER TABLE transactions ADD COLUMN provider_payment_id TEXT");
}
if (!transactionColumns.has("provider_pix_code")) {
  database.exec("ALTER TABLE transactions ADD COLUMN provider_pix_code TEXT");
}
if (!transactionColumns.has("integration_error")) {
  database.exec("ALTER TABLE transactions ADD COLUMN integration_error TEXT");
}
if (!transactionColumns.has("simulated")) {
  database.exec("ALTER TABLE transactions ADD COLUMN simulated INTEGER NOT NULL DEFAULT 0");
}
