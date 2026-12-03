# NexPay API

API REST em Node.js e TypeScript para criar e consultar transações de pagamento associadas a pedidos. Os registros ficam persistidos em SQLite local. Esta API registra transações; ela não processa cobranças em uma operadora ou gateway de pagamentos.

## Requisitos e execução

- Node.js 20 ou superior
- npm

```bash
npm install
npm run dev
```

Para compilar e iniciar a versão compilada:

```bash
npm run build
npm start
```

Por padrão, a API escuta na porta `3000` e cria o banco em `data/nexpay.db`. Configure `PORT` ou `DATABASE_PATH` para alterar esses valores.

## Endpoints

### `POST /transactions`

Cria uma transação com estado inicial `pending`.

```json
{
  "orderId": "pedido-123",
  "amountInCents": 15990,
  "currency": "BRL",
  "method": "pix",
  "description": "Pedido 123"
}
```

`amountInCents` é um inteiro positivo (R$ 159,90 = `15990`). `currency` é um código de três letras e assume `BRL` por padrão. Métodos aceitos: `pix`, `credit_card`, `debit_card`, `boleto`.

### `GET /transactions`

Lista transações em ordem decrescente de criação. Filtros opcionais: `orderId`, `status`, `limit` (1 a 100, padrão 20) e `offset` (padrão 0).

Exemplo: `GET /transactions?orderId=pedido-123&status=pending&limit=10&offset=0`

### `GET /transactions/:id`

Consulta uma transação pelo identificador. Retorna `404` se não existir.

### `GET /health`

Retorna `{"status":"ok"}` para verificação de disponibilidade.

Erros de entrada retornam `400` com detalhes de validação. Respostas de transação usam `{ "data": ... }`; listas também incluem paginação com total de registros.
