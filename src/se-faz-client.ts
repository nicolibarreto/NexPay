import type { PaymentMethod, TransactionStatus } from "./types.js";

interface SeFazPaymentResponse {
  id?: string;
  status?: string;
  environment?: string;
  simulated?: boolean;
  pix_code?: string;
  error?: string;
}

export class SeFazError extends Error {
  constructor(message: string, readonly statusCode = 502, readonly outcomeUnknown = false) {
    super(message);
    this.name = "SeFazError";
  }
}

function config(): { token: string; baseUrl: string } {
  const token = process.env.SEFAZ_API_TOKEN?.trim();
  if (!token || /seu_token|placeholder|example|changeme/i.test(token)) {
    throw new SeFazError("Configure SEFAZ_API_TOKEN com o token de staging do Gateway Se Faz.", 503);
  }
  return {
    token,
    baseUrl: process.env.SEFAZ_API_URL?.replace(/\/+$/, "") || "https://www.juntosefaz.com.br/gateway/api/v1",
  };
}

async function request(path: string, init: RequestInit = {}): Promise<SeFazPaymentResponse> {
  const settings = config();
  let response: Response;
  try {
    response = await fetch(`${settings.baseUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${settings.token}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    throw new SeFazError(error instanceof Error && error.name === "TimeoutError"
      ? "O Gateway Se Faz não respondeu a tempo."
      : "Não foi possível conectar ao Gateway Se Faz STAGING.", 502, true);
  }

  let result: SeFazPaymentResponse;
  try {
    result = await response.json() as SeFazPaymentResponse;
  } catch {
    throw new SeFazError("O Gateway Se Faz retornou uma resposta inválida.", 502, true);
  }
  if (!response.ok) {
    const statusCode = response.status === 401 ? 503 : response.status;
    throw new SeFazError(result.error ?? "O Gateway Se Faz recusou a solicitação.", statusCode, response.status >= 500);
  }
  return result;
}

export function mapSeFazStatus(status: string | undefined): TransactionStatus {
  switch (status?.toLowerCase()) {
    case "approved": return "paid";
    case "paid": return "paid";
    case "declined":
    case "failed": return "failed";
    case "cancelled": return "cancelled";
    default: return "pending";
  }
}

export const seFazClient = {
  assertConfigured(): void {
    config();
  },

  async createPayment(input: {
    id: string;
    orderId: string;
    amountInCents: number;
    currency: string;
    method: PaymentMethod;
    description?: string;
    buyerId?: string;
  }): Promise<SeFazPaymentResponse> {
    return request("/payments", {
      method: "POST",
      body: JSON.stringify({
        amount: input.amountInCents / 100,
        currency: input.currency,
        method: input.method,
        description: input.description ?? `Pagamento do pedido ${input.orderId}`,
        reference: input.id,
        order_id: input.orderId,
        customer_id: input.buyerId,
      }),
    });
  },

  async getPayment(id: string): Promise<SeFazPaymentResponse> {
    return request(`/payments/${encodeURIComponent(id)}`);
  },
};
