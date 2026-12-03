export const paymentMethods = ["pix", "credit_card", "debit_card", "boleto"] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const transactionStatuses = ["pending", "paid", "failed", "cancelled"] as const;
export type TransactionStatus = (typeof transactionStatuses)[number];

export interface Transaction {
  id: string;
  orderId: string;
  amountInCents: number;
  currency: string;
  method: PaymentMethod;
  status: TransactionStatus;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}
