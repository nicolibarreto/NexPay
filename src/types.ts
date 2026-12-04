export const paymentMethods = ["pix", "credit_card"] as const;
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
  provider: "se_faz" | "legacy";
  providerPaymentId: string | null;
  simulated: boolean;
  providerEnvironment: "staging" | null;
  providerPixCode: string | null;
  integrationError: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}
