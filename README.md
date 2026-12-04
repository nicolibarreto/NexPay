# NexPay API

API REST em Node.js e TypeScript para criar e consultar pagamentos de pedidos. Os registros ficam persistidos em SQLite local e a API se integra ao Gateway STAGING do Juntos se Faz.

## Organização do código

- `src/app.ts` configura o Express e conecta os middlewares e rotas.
- `src/routes/` mapeia os caminhos HTTP para os controladores.
- `src/controllers/` valida a entrada HTTP, chama os serviços e monta as respostas.
- `src/validation/` concentra os schemas Zod para corpos, consultas e IDs.
- `src/services/` contém os fluxos de negócio de criação, listagem e consulta de pagamentos.
- `src/transaction-repository.ts` concentra consultas e gravações de transações; `src/database.ts` configura o SQLite e suas migrações.
- `src/se-faz-client.ts` encapsula a comunicação e tradução de erros do Gateway Se Faz.
- `src/middleware/` contém validação de tipo de conteúdo e tratamento de erros HTTP.

## Requisitos e execução

- Node.js 20 ou superior
- npm

```bash
npm install
npm run build
```

Copie `.env.example` para `.env`, preencha `SEFAZ_API_TOKEN` com o token de staging e gere duas chaves distintas para a API conforme a seção de segurança abaixo. A URL do staging já é configurada por padrão; se necessário, ajuste `SEFAZ_API_URL`. Depois inicie:

```bash
npm run dev
```

Para compilar e iniciar a versão compilada:

```bash
npm run build
npm start
```

## Documentação interativa (Swagger/OpenAPI)

Com a API iniciada, abra `http://localhost:3000/docs` para explorar e enviar requisições pela interface Swagger. A especificação OpenAPI 3.1 em JSON está disponível em `http://localhost:3000/openapi.json`. Ela documenta `/`, `/health`, todos os endpoints de pagamentos e seus aliases `/transactions`, schemas, parâmetros, exemplos e respostas HTTP.

Por padrão, a API escuta na porta `3000`, usa o staging do Juntos se Faz e cria o banco em `data/nexpay.db`. Configure `PORT` ou `DATABASE_PATH` para alterar esses valores.

## Configuração e credenciais

Para desenvolvimento local, copie `.env.example` para `.env` e preencha o token sandbox nesse arquivo local. `.env` e variantes (`.env.*`) são ignorados pelo Git; somente `.env.example`, que contém um valor fictício, deve ser versionado. Não coloque tokens no código, em respostas HTTP, em logs ou em commits. Em hospedagem, injete `SEFAZ_API_TOKEN` pelo mecanismo de segredos do ambiente, sem salvar o valor na imagem ou no repositório.

As configurações são centralizadas em `src/config/env.ts`. `PORT` e `DATABASE_PATH` são validados/usam padrões seguros; a URL do gateway deve usar HTTPS e não pode conter credenciais na URL, query ou fragmento. Redirecionamentos HTTP do gateway são rejeitados para impedir o encaminhamento do token. Se o token estiver ausente ou ainda for o valor de exemplo, pagamentos retornam `503`; o token não é impresso pelo aplicativo.

As rotas de pagamento exigem `Authorization: Bearer <chave>`. Gere duas chaves aleatórias distintas (cada uma com pelo menos 32 caracteres), por exemplo executando duas vezes `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`, e defina `NEXPAY_READ_API_KEY` e `NEXPAY_WRITE_API_KEY` no `.env`. A chave de leitura só consulta; a de escrita cria e também pode consultar. `/`, `/health`, `/docs` e `/openapi.json` são públicos. Chaves ausentes ou inválidas falham fechadas (`503` para configuração ausente, `401` para credencial inválida e `403` para permissão insuficiente). Nunca envie credenciais no query string.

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

Lista o histórico de transações em ordem decrescente de criação. Filtros opcionais: `orderId`, `status`, `createdFrom` e `createdTo` (ISO 8601 com timezone; inclusivos), `limit` (1 a 100, padrão 20) e `offset` (padrão 0). A data inicial não pode ser posterior à final.

Exemplo: `GET /payments?orderId=pedido-123&status=pending&createdFrom=2026-12-01T00:00:00Z&createdTo=2026-12-31T23:59:59Z&limit=10&offset=0`

### `GET /payments/:id`

Consulta um pagamento salvo localmente e consulta também o endpoint de detalhe do staging. Retorna `404` se não existir. Se o provedor estiver temporariamente indisponível, a resposta inclui `providerSync: "unavailable"` e mantém o último estado salvo.

As rotas `/transactions` continuam disponíveis como aliases para compatibilidade.

## Estados e falhas de integração

Uma transação começa como `pending`. Respostas do Gateway podem movê-la para `paid`, `failed` ou `cancelled`; respostas intermediárias ou desconhecidas mantêm `pending`. Estados terminais não são revertidos por consultas posteriores ao provedor. Cada atualização de estado e dos dados de retorno do Gateway é gravada atomicamente no SQLite.

Falhas definitivas do Gateway (por exemplo, rejeições HTTP 4xx) salvam `integrationError` e marcam a transação como `failed`. Falhas de rede, timeout ou erro HTTP 5xx têm resultado incerto: a transação permanece `pending`, recebe `integrationError` e a resposta informa `outcomeUnknown: true`, pois o provedor pode ter processado a solicitação antes da falha. Em `GET /payments/:id`, uma falha na sincronização é indicada por `providerSync: "unavailable"`, preservando o último estado salvo.

O Gateway STAGING simula respostas e não persiste os pagamentos do lado do provedor. O banco SQLite do NexPay mantém a cópia local criada pela API. O token de staging pode ser obtido após ativar uma conta de desenvolvedor no portal do [Gateway Se Faz](https://www.juntosefaz.com.br/gateway).

## Webhooks e idempotência

A documentação pública do [Gateway Se Faz STAGING](https://www.juntosefaz.com.br/gateway/docs) inclui operações CRUD simuladas para o recurso `/webhooks`, mas não documenta entrega de callbacks para a NexPay, assinatura/verificação de eventos nem um identificador de entrega idempotente. O ambiente também informa que não persiste operações. Portanto, essas operações de demonstração não constituem uma integração de webhook recebida: a API não expõe um callback especulativo e sincroniza o pagamento por `GET /payments/:id`. Se o provedor disponibilizar um contrato real de eventos, a implementação deverá validar sua assinatura e deduplicar pelo ID do evento antes de atualizar transações.

## Testes automatizados

Execute `npm test`. Os testes usam um SQLite temporário e respostas simuladas do gateway; cobrem autenticação/autorização, validação, filtros do histórico, sincronização, rejeição do provedor e falha de rede sem enviar pagamentos reais.

## Ambiente de testes com Docker Compose

1. Copie `.env.example` para `.env` e preencha o token sandbox e as duas chaves aleatórias distintas.
2. Inicie o ambiente local conteinerizado: `docker compose up --build -d`.
3. Confira `docker compose ps`, `http://localhost:3000/health` e `http://localhost:3000/docs`.
4. Consulte logs JSON com `docker compose logs -f nexpay-api` e encerre com `docker compose down`. O volume SQLite nomeado é preservado ao encerrar; `docker compose down -v` o remove.

O container usa usuário sem privilégios, filesystem somente leitura exceto pelo volume de dados, e o health check consulta `/health`. Este compose inicia um ambiente local apontado ao sandbox Se Faz, não provisiona uma conta ou hospedagem externa. Para um deploy remoto, use um ambiente de staging próprio, injete os segredos no provedor de hospedagem e exponha o serviço atrás de HTTPS.

## Logs e segurança operacional

Cada requisição gera uma linha JSON com timestamp, nível, ID de correlação (`x-request-id`), método, rota, status e duração. Corpos, cabeçalhos Authorization, tokens e query strings não são registrados. Use HTTPS em todo acesso remoto, mantenha chaves diferentes por permissão, rotacione-as se houver suspeita de exposição e não envie números de cartão ou CVV. A API de sandbox é simulada e seus códigos Pix não são pagáveis.

### `GET /health`

Retorna `{"status":"ok"}` para verificação de disponibilidade.

O corpo de `POST` deve usar `Content-Type: application/json`; campos desconhecidos são rejeitados. `orderId`, `amountInCents`, moeda `BRL`, método, descrição e `buyerId` são validados antes de chamar o provedor. `limit` vai de 1 a 100 e `offset` de 0 a 1.000.000. IDs de transação devem ser UUIDs.

Erros de entrada retornam `400` com detalhes de validação; conteúdo acima de 16 KB retorna `413`, tipo de mídia ou codificação não suportados retornam `415`, transação inexistente ou rota não encontrada retornam `404`, falha de configuração do gateway retorna `503` e falha de integração retorna o status adequado do provedor (ou `502` para timeout/conectividade). Criações aceitas retornam `201`. Respostas de transação usam `{ "data": ... }`; listas também incluem paginação com total de registros.

## Ferramentas e etapas de desenvolvimento

| Ferramenta | Etapa em que foi empregada |
| --- | --- |
| Node.js e TypeScript | Implementação e execução da API, dos serviços e dos middlewares HTTP. |
| Express | Definição das rotas, composição da aplicação e respostas HTTP. |
| Zod | Validação dos corpos, parâmetros e filtros recebidos. |
| SQLite e `better-sqlite3` | Persistência local, consultas e atualização dos estados das transações. |
| Gateway Se Faz STAGING | Integração externa de pagamentos; nos testes automatizados as respostas são simuladas. |
| OpenAPI 3.1 e Swagger UI | Especificação dos endpoints e documentação interativa em `/docs`. |
| npm | Instalação de dependências, compilação (`npm run build`) e execução da suíte (`npm test`). |
| Node.js `node:test` | Testes automatizados HTTP com banco temporário e gateway simulado. |
| Git | Controle de alterações e revisão do diff durante a implementação. |
| Docker e Docker Compose | Construção e execução local do ambiente de testes conteinerizado, com volume SQLite e health check. |

## Uso de inteligência artificial

Codex foi usado como assistente de programação para analisar e organizar a estrutura em rotas, controladores e serviços; implementar validações, persistência, estados, integração e tratamento de erros; preparar autenticação/autorização, filtros de histórico, logs estruturados, OpenAPI, testes e arquivos Docker; e atualizar esta documentação. A finalidade foi acelerar a implementação e produzir cenários verificáveis. As sugestões foram incorporadas ao código e verificadas com compilação e testes automatizados; este uso não substitui a revisão do mantenedor antes de publicar alterações.

## Revisão, validação e testes

- As alterações foram revisadas por inspeção do diff e comparação entre rotas, schemas Zod, serviços, repositório SQLite e especificação OpenAPI. `git diff --check` não apontou erros de whitespace.
- `npm run build` compilou o projeto TypeScript sem erros.
- `npm test` executou 6 testes automatizados, todos aprovados. Eles cobrem documentação Swagger/OpenAPI, autenticação e autorização, validação de entrada, filtros por pedido/estado/período, sincronização de estado, rejeição do gateway e falha de rede com resultado incerto.
- Os testes usam respostas simuladas do Se Faz e banco temporário; não criam pagamentos no gateway nem usam credenciais reais.
- `docker compose up --build -d` construiu a imagem e iniciou `nexpay-api`; o container estava `healthy` e `/health`, `/docs` e `/openapi.json` responderam HTTP 200.
- Uma verificação ponta a ponta no Se Faz STAGING retornou HTTP 201, ID de pagamento e `simulated: true`; a transação foi persistida no SQLite local e encontrada por `GET /payments?orderId=...`. O staging não realiza cobranças reais e não persiste transações no provedor.
- O Compose executa o serviço local contra o sandbox. Um deploy remoto em hospedagem de testes ainda não foi feito: falta escolher/provisionar o provedor de hospedagem e configurar nele os segredos e a URL HTTPS pública. Não foi feita auditoria externa de segurança.
