const errorResponse = {
  description: "Erro na requisição ou no servidor.",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ErrorResponse" },
      example: { error: "Dados inválidos." },
    },
  },
};

const createPaymentOperation = {
  tags: ["Pagamentos"],
  security: [{ nexPayBearer: [] }],
  summary: "Criar pagamento",
  description: "Cria e persiste uma transação local e solicita o pagamento ao Gateway Se Faz STAGING. O ambiente STAGING é simulado e não gera uma cobrança pagável.",
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/CreatePaymentRequest" },
        example: {
          orderId: "pedido-123",
          amountInCents: 15990,
          currency: "BRL",
          method: "pix",
          description: "Pedido 123",
          buyerId: "cliente-456",
        },
      },
    },
  },
  responses: {
    "201": {
      description: "Pagamento criado e persistido.",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/PaymentResponse" },
          example: {
            data: {
              id: "a88f79c7-c4c1-4dd7-91e1-57bf08169912",
              orderId: "pedido-123",
              amountInCents: 15990,
              currency: "BRL",
              method: "pix",
              status: "pending",
              provider: "se_faz",
              providerPaymentId: "stg_123456",
              simulated: true,
              providerEnvironment: "staging",
              providerPixCode: "000201...",
              integrationError: null,
              description: "Pedido 123",
              createdAt: "2026-12-03T12:00:00.000Z",
              updatedAt: "2026-12-03T12:00:00.000Z",
            },
          },
        },
      },
    },
    "400": {
      description: "Corpo inválido ou rejeição do gateway com status HTTP 400.",
      content: {
        "application/json": {
          schema: {
            oneOf: [
              { $ref: "#/components/schemas/ErrorResponse" },
              { $ref: "#/components/schemas/IntegrationErrorResponse" },
            ],
          },
          examples: {
            validation: { value: { error: "Dados inválidos.", details: [] } },
            gateway: { value: { error: "Pagamento recusado pelo gateway.", paymentId: "a88f79c7-c4c1-4dd7-91e1-57bf08169912", status: "failed", outcomeUnknown: false } },
          },
        },
      },
    },
    "413": { ...errorResponse, description: "Corpo maior que 16 KB." },
    "415": { ...errorResponse, description: "Content-Type ou codificação não suportados." },
    "401": { ...errorResponse, description: "Bearer token ausente ou inválido." },
    "403": { ...errorResponse, description: "A chave de leitura não pode criar pagamentos." },
    "502": {
      description: "Falha de conectividade ou resposta inválida do gateway; o resultado externo pode ser incerto.",
      content: { "application/json": { schema: { $ref: "#/components/schemas/IntegrationErrorResponse" } } },
    },
    "503": {
      description: "Credencial/configuração local inválida ou resposta HTTP 503 do gateway.",
      content: {
        "application/json": {
          schema: {
            oneOf: [
              { $ref: "#/components/schemas/ErrorResponse" },
              { $ref: "#/components/schemas/IntegrationErrorResponse" },
            ],
          },
          examples: {
            configuration: { value: { error: "Configure SEFAZ_API_TOKEN com o token de staging do Gateway Se Faz." } },
            gateway: { value: { error: "Serviço temporariamente indisponível.", paymentId: "a88f79c7-c4c1-4dd7-91e1-57bf08169912", status: "pending", outcomeUnknown: true } },
          },
        },
      },
    },
    "500": errorResponse,
    default: {
      description: "Rejeição HTTP do gateway ou erro inesperado.",
      content: { "application/json": { schema: { $ref: "#/components/schemas/IntegrationErrorResponse" } } },
    },
  },
};

const listPaymentsOperation = {
  tags: ["Pagamentos"],
  security: [{ nexPayBearer: [] }],
  summary: "Listar pagamentos",
  description: "Lista transações locais em ordem decrescente de criação.",
  parameters: [
    { name: "orderId", in: "query", required: false, schema: { type: "string", minLength: 1, maxLength: 100 }, example: "pedido-123" },
    { name: "status", in: "query", required: false, schema: { $ref: "#/components/schemas/PaymentStatus" } },
    { name: "createdFrom", in: "query", required: false, description: "Data/hora inicial inclusiva em ISO 8601, com timezone.", schema: { type: "string", format: "date-time" }, example: "2026-12-01T00:00:00Z" },
    { name: "createdTo", in: "query", required: false, description: "Data/hora final inclusiva em ISO 8601, com timezone; deve ser igual ou posterior a createdFrom.", schema: { type: "string", format: "date-time" }, example: "2026-12-31T23:59:59Z" },
    { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100, default: 20 }, example: 20 },
    { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, maximum: 1000000, default: 0 }, example: 0 },
  ],
  responses: {
    "200": {
      description: "Página de pagamentos.",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/PaymentListResponse" },
          example: {
            data: [],
            pagination: { limit: 20, offset: 0, total: 0 },
          },
        },
      },
    },
    "400": { ...errorResponse, description: "Parâmetro inválido ou desconhecido." },
    "401": { ...errorResponse, description: "Bearer token ausente ou inválido." },
    "403": { ...errorResponse, description: "Permissão de leitura insuficiente." },
    "503": { ...errorResponse, description: "Chaves de API não configuradas." },
    "500": errorResponse,
  },
};

const getPaymentOperation = {
  tags: ["Pagamentos"],
  security: [{ nexPayBearer: [] }],
  summary: "Consultar pagamento",
  description: "Consulta o registro local e sincroniza o estado com o gateway quando há um ID externo.",
  parameters: [
    {
      name: "id",
      in: "path",
      required: true,
      description: "UUID local da transação.",
      schema: { type: "string", format: "uuid" },
      example: "a88f79c7-c4c1-4dd7-91e1-57bf08169912",
    },
  ],
  responses: {
    "200": {
      description: "Pagamento encontrado. `providerSync` indica se a sincronização remota foi possível.",
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/PaymentDetailResponse" },
          examples: {
            synchronized: {
              value: {
                data: {
                  id: "a88f79c7-c4c1-4dd7-91e1-57bf08169912",
                  orderId: "pedido-123",
                  amountInCents: 15990,
                  currency: "BRL",
                  method: "pix",
                  status: "paid",
                  provider: "se_faz",
                  providerPaymentId: "stg_123456",
                  simulated: true,
                  providerEnvironment: "staging",
                  providerPixCode: null,
                  integrationError: null,
                  description: "Pedido 123",
                  createdAt: "2026-12-03T12:00:00.000Z",
                  updatedAt: "2026-12-03T12:05:00.000Z",
                },
                providerSync: "ok",
              },
            },
            providerUnavailable: {
              value: {
                data: {
                  id: "a88f79c7-c4c1-4dd7-91e1-57bf08169912",
                  orderId: "pedido-123",
                  amountInCents: 15990,
                  currency: "BRL",
                  method: "pix",
                  status: "pending",
                  provider: "se_faz",
                  providerPaymentId: "stg_123456",
                  simulated: true,
                  providerEnvironment: "staging",
                  providerPixCode: null,
                  integrationError: "O Gateway Se Faz não respondeu a tempo.",
                  description: "Pedido 123",
                  createdAt: "2026-12-03T12:00:00.000Z",
                  updatedAt: "2026-12-03T12:05:00.000Z",
                },
                providerSync: "unavailable",
              },
            },
          },
        },
      },
    },
    "400": { ...errorResponse, description: "O parâmetro `id` não é um UUID válido." },
    "404": { ...errorResponse, description: "Transação não encontrada." },
    "500": errorResponse,
    "401": { ...errorResponse, description: "Bearer token ausente ou inválido." },
    "403": { ...errorResponse, description: "Permissão de leitura insuficiente." },
    "503": { ...errorResponse, description: "Chaves de API não configuradas." },
  },
};

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "NexPay Payments API",
    version: "1.0.0",
    description: [
      "API HTTP para criação e consulta de pagamentos de pedidos.",
      "Os pagamentos locais são persistidos em SQLite. A integração Se Faz STAGING é simulada; não gera cobranças reais.",
      "As rotas de pagamento exigem Bearer token. Use a chave read-only nas consultas e a chave write nas criações; a chave write também pode consultar. A credencial do Gateway é mantida somente no servidor via variável de ambiente.",
      "A moeda aceita é BRL. Valores são enviados em centavos inteiros. Não envie dados de cartão.",
    ].join("\n\n"),
  },
  servers: [{ url: "/", description: "Servidor atual" }],
  tags: [
    { name: "Sistema", description: "Informações e disponibilidade da API." },
    { name: "Pagamentos", description: "Criação e consulta das transações de pedido." },
    { name: "Documentação", description: "Especificação OpenAPI e interface Swagger." },
  ],
  paths: {
    "/": {
      get: {
        tags: ["Sistema"],
        summary: "Informações da API",
        responses: {
          "200": {
            description: "API disponível e lista de operações principais.",
            content: { "application/json": { schema: { $ref: "#/components/schemas/ApiInfo" } } },
          },
        },
      },
    },
    "/health": {
      get: {
        tags: ["Sistema"],
        summary: "Verificar disponibilidade",
        responses: {
          "200": {
            description: "API saudável.",
            content: { "application/json": { schema: { $ref: "#/components/schemas/HealthResponse" }, example: { status: "ok" } } },
          },
        },
      },
    },
    "/payments": { post: createPaymentOperation, get: listPaymentsOperation },
    "/transactions": { post: createPaymentOperation, get: listPaymentsOperation },
    "/payments/{id}": { get: getPaymentOperation },
    "/transactions/{id}": { get: getPaymentOperation },
    "/openapi.json": {
      get: {
        tags: ["Documentação"],
        summary: "Obter especificação OpenAPI",
        responses: {
          "200": {
            description: "Documento OpenAPI 3.1 em JSON.",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
    "/docs": {
      get: {
        tags: ["Documentação"],
        summary: "Abrir interface Swagger UI",
        responses: { "200": { description: "Interface interativa da documentação." } },
      },
    },
  },
  components: {
    securitySchemes: {
      nexPayBearer: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "API key",
        description: "Use NEXPAY_READ_API_KEY para consultas e NEXPAY_WRITE_API_KEY para criar pagamentos (a chave write também pode consultar).",
      },
    },
    schemas: {
      CreatePaymentRequest: {
        type: "object",
        additionalProperties: false,
        required: ["orderId", "amountInCents", "method"],
        properties: {
          orderId: { type: "string", minLength: 1, maxLength: 100, description: "Identificador do pedido." },
          amountInCents: { type: "integer", minimum: 1, maximum: 100000000, description: "Valor em centavos; R$ 159,90 deve ser enviado como 15990.", example: 15990 },
          currency: { type: "string", enum: ["BRL"], default: "BRL" },
          method: { $ref: "#/components/schemas/PaymentMethod" },
          description: { type: "string", maxLength: 500, example: "Pedido 123" },
          buyerId: { type: "string", minLength: 1, maxLength: 100, description: "Identificador do comprador no sistema de pedidos.", example: "cliente-456" },
        },
      },
      PaymentMethod: { type: "string", enum: ["pix", "credit_card"], description: "Método de pagamento. Não envie número de cartão ou CVV." },
      PaymentStatus: { type: "string", enum: ["pending", "paid", "failed", "cancelled"] },
      Transaction: {
        type: "object",
        required: ["id", "orderId", "amountInCents", "currency", "method", "status", "provider", "providerPaymentId", "simulated", "providerEnvironment", "providerPixCode", "integrationError", "description", "createdAt", "updatedAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          orderId: { type: "string" },
          amountInCents: { type: "integer", minimum: 1 },
          currency: { type: "string", enum: ["BRL"] },
          method: { $ref: "#/components/schemas/PaymentMethod" },
          status: { $ref: "#/components/schemas/PaymentStatus" },
          provider: { type: "string", enum: ["se_faz", "legacy"] },
          providerPaymentId: { type: ["string", "null"] },
          simulated: { type: "boolean" },
          providerEnvironment: { type: ["string", "null"], enum: ["staging", null] },
          providerPixCode: { type: ["string", "null"], description: "Em STAGING, o código é simulado e não pode ser pago." },
          integrationError: { type: ["string", "null"] },
          description: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      PaymentResponse: {
        type: "object",
        required: ["data"],
        properties: { data: { $ref: "#/components/schemas/Transaction" } },
      },
      PaymentListResponse: {
        type: "object",
        required: ["data", "pagination"],
        properties: {
          data: { type: "array", items: { $ref: "#/components/schemas/Transaction" } },
          pagination: {
            type: "object",
            required: ["limit", "offset", "total"],
            properties: {
              limit: { type: "integer" },
              offset: { type: "integer" },
              total: { type: "integer" },
            },
          },
        },
      },
      PaymentDetailResponse: {
        type: "object",
        required: ["data", "providerSync"],
        properties: {
          data: { $ref: "#/components/schemas/Transaction" },
          providerSync: { type: "string", enum: ["ok", "unavailable"] },
        },
      },
      IntegrationErrorResponse: {
        type: "object",
        required: ["error", "paymentId", "status", "outcomeUnknown"],
        properties: {
          error: { type: "string" },
          paymentId: { type: "string", format: "uuid" },
          status: { $ref: "#/components/schemas/PaymentStatus" },
          outcomeUnknown: { type: "boolean", description: "True quando o gateway pode ter processado o pagamento apesar da falha de comunicação." },
        },
      },
      ErrorResponse: {
        type: "object",
        required: ["error"],
        properties: {
          error: { type: "string" },
          details: { type: "array", items: { type: "object", additionalProperties: true } },
        },
      },
      ApiInfo: {
        type: "object",
        properties: {
          name: { type: "string", example: "NexPay API" },
          status: { type: "string", example: "ok" },
          provider: { type: "string", example: "Se Faz Gateway STAGING" },
          simulated: { type: "boolean", example: true },
          endpoints: { type: "object", additionalProperties: { type: "string" } },
        },
      },
      HealthResponse: {
        type: "object",
        required: ["status"],
        properties: { status: { type: "string", enum: ["ok"] } },
      },
    },
  },
} as const;
