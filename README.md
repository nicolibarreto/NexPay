# NexPay API

API REST em Node.js e TypeScript para criar e consultar pagamentos de pedidos. Os registros ficam persistidos em SQLite local e a API se integra ao Gateway STAGING do Juntos se Faz.

## Requisitos e execução

- Node.js 20 ou superior
- npm

```bash
npm install
npm run build
```

Copie `.env.example` para `.env` e preencha `SEFAZ_API_TOKEN` com o token de staging da sua conta no Gateway Se Faz. A URL do staging já é configurada por padrão; se necessário, ajuste `SEFAZ_API_URL`. Depois inicie:

```bash
npm run dev
```

Para compilar e iniciar a versão compilada:

```bash
npm run build
npm start
```

Por padrão, a API escuta na porta `3000`, usa o staging do Juntos se Faz e cria o banco em `data/nexpay.db`. Configure `PORT` ou `DATABASE_PATH` para alterar esses valores.

## Endpoints

### `POST /payments`

Cria um pagamento no ambiente de staging e salva uma cópia local. A integração aceita `pix` e `credit_card`.

```json
{
  "orderId": "pedido-123",
  "amountInCents": 15990,
  "currency": "BRL",
  "method": "pix",
  "description": "Pedido 123",
  "buyerId": "cliente-456"
}
```

`amountInCents` é um inteiro positivo (R$ 159,90 = `15990`). `currency` assume `BRL`. A resposta identifica `provider: "se_faz"`, `providerPaymentId` e `simulated: true`. O staging do Se Faz é uma simulação: não gera uma cobrança real, e o código Pix retornado é explicitamente não pagável. Não envie dados de cartão para esta API.

### `GET /payments`

Lista transações em ordem decrescente de criação. Filtros opcionais: `orderId`, `status`, `limit` (1 a 100, padrão 20) e `offset` (padrão 0).

Exemplo: `GET /payments?orderId=pedido-123&status=pending&limit=10&offset=0`

### `GET /payments/:id`

Consulta um pagamento salvo localmente e consulta também o endpoint de detalhe do staging. Retorna `404` se não existir. Se o provedor estiver temporariamente indisponível, a resposta inclui `providerSync: "unavailable"` e mantém o último estado salvo.

As rotas `/transactions` continuam disponíveis como aliases para compatibilidade.

## Estados e falhas de integração

Uma transação começa como `pending`. Respostas do Gateway podem movê-la para `paid`, `failed` ou `cancelled`; respostas intermediárias ou desconhecidas mantêm `pending`. Estados terminais não são revertidos por consultas posteriores ao provedor. Cada atualização de estado e dos dados de retorno do Gateway é gravada atomicamente no SQLite.

Falhas definitivas do Gateway (por exemplo, rejeições HTTP 4xx) salvam `integrationError` e marcam a transação como `failed`. Falhas de rede, timeout ou erro HTTP 5xx têm resultado incerto: a transação permanece `pending`, recebe `integrationError` e a resposta informa `outcomeUnknown: true`, pois o provedor pode ter processado a solicitação antes da falha. Em `GET /payments/:id`, uma falha na sincronização é indicada por `providerSync: "unavailable"`, preservando o último estado salvo.

O Gateway STAGING simula respostas e não persiste os pagamentos do lado do provedor. O banco SQLite do NexPay mantém a cópia local criada pela API. O token de staging pode ser obtido após ativar uma conta de desenvolvedor no portal do [Gateway Se Faz](https://www.juntosefaz.com.br/gateway).

### `GET /health`

Retorna `{"status":"ok"}` para verificação de disponibilidade.

O corpo de `POST` deve usar `Content-Type: application/json`; campos desconhecidos são rejeitados. `orderId`, `amountInCents`, moeda `BRL`, método, descrição e `buyerId` são validados antes de chamar o provedor. `limit` vai de 1 a 100 e `offset` de 0 a 1.000.000. IDs de transação devem ser UUIDs.

Erros de entrada retornam `400` com detalhes de validação; conteúdo acima de 16 KB retorna `413`, tipo de mídia ou codificação não suportados retornam `415`, transação inexistente ou rota não encontrada retornam `404`, falha de configuração do gateway retorna `503` e falha de integração retorna o status adequado do provedor (ou `502` para timeout/conectividade). Criações aceitas retornam `201`. Respostas de transação usam `{ "data": ... }`; listas também incluem paginação com total de registros.
