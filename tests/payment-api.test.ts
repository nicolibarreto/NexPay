import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const testDirectory = mkdtempSync(join(tmpdir(), "nexpay-api-test-"));
process.env.DATABASE_PATH = join(testDirectory, "payments.db");
process.env.PORT = "3000";
process.env.SEFAZ_API_TOKEN = "nexpay-test-provider-token";
process.env.NEXPAY_READ_API_KEY = `nexpay-test-read-${"r".repeat(40)}`;
process.env.NEXPAY_WRITE_API_KEY = `nexpay-test-write-${"w".repeat(40)}`;

const readKey = process.env.NEXPAY_READ_API_KEY;
const writeKey = process.env.NEXPAY_WRITE_API_KEY;
const nativeFetch = globalThis.fetch.bind(globalThis);
let providerMode: "success" | "reject" | "network" | "lookup" = "success";
let server: import("node:http").Server | undefined;
let baseUrl: string;
let database: typeof import("../src/database.js").database | undefined;

globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (init?.method === "POST" && url.endsWith("/payments")) {
    if (providerMode === "reject") return Response.json({ error: "staging_recusou" }, { status: 422 });
    if (providerMode === "network") throw new Error("simulated network failure");
    const body = JSON.parse(String(init.body)) as { reference: string };
    return Response.json({ id: `stg-${body.reference}`, status: "pending", simulated: true }, { status: 201 });
  }
  if (providerMode === "network") throw new Error("simulated network failure");
  if (url.includes("/payments/stg-")) return Response.json({ status: "approved" });
  throw new Error(`Unexpected provider request: ${url}`);
};

before(async () => {
  const [{ default: app }, databaseModule] = await Promise.all([
    import("../src/app.js"),
    import("../src/database.js"),
  ]);
  database = databaseModule.database;
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server?.listening) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  database?.close();
  globalThis.fetch = nativeFetch;
  rmSync(testDirectory, { recursive: true, force: true });
});

function jsonRequest(path: string, body: unknown, key = writeKey): Promise<Response> {
  return nativeFetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("documents public routes and protects payment history", async () => {
  const docs = await nativeFetch(`${baseUrl}/openapi.json`);
  assert.equal(docs.status, 200);
  const spec = await docs.json() as { openapi: string; paths: Record<string, unknown> };
  assert.equal(spec.openapi, "3.1.0");
  assert.ok(spec.paths["/payments"]);
  assert.ok(spec.paths["/transactions/{id}"]);
  const swaggerUi = await nativeFetch(`${baseUrl}/docs`);
  assert.equal(swaggerUi.status, 200);
  assert.match(swaggerUi.headers.get("content-type") ?? "", /text\/html/);
  assert.equal((await nativeFetch(`${baseUrl}/payments`)).status, 401);
  const denied = await nativeFetch(`${baseUrl}/payments`, { headers: { authorization: `Bearer ${readKey}` } });
  assert.equal(denied.status, 200);
});

test("fails closed when API access keys are not configured", async () => {
  const previousReadKey = process.env.NEXPAY_READ_API_KEY;
  const previousWriteKey = process.env.NEXPAY_WRITE_API_KEY;
  delete process.env.NEXPAY_READ_API_KEY;
  delete process.env.NEXPAY_WRITE_API_KEY;
  try {
    const response = await nativeFetch(`${baseUrl}/payments`);
    assert.equal(response.status, 503);
  } finally {
    process.env.NEXPAY_READ_API_KEY = previousReadKey;
    process.env.NEXPAY_WRITE_API_KEY = previousWriteKey;
  }
});

test("read-only key cannot create payments; validation rejects invalid input", async () => {
  const forbidden = await jsonRequest("/payments", { orderId: "pedido-read-only", amountInCents: 100, method: "pix" }, readKey);
  assert.equal(forbidden.status, 403);
  const invalid = await jsonRequest("/payments", { orderId: "pedido-invalido", amountInCents: 0, currency: "USD", method: "pix" });
  assert.equal(invalid.status, 400);
  const wrongMediaType = await nativeFetch(`${baseUrl}/payments`, {
    method: "POST",
    headers: { authorization: `Bearer ${writeKey}`, "content-type": "text/plain" },
    body: "{}",
  });
  assert.equal(wrongMediaType.status, 415);
  const tooLarge = await nativeFetch(`${baseUrl}/payments`, {
    method: "POST",
    headers: { authorization: `Bearer ${writeKey}`, "content-type": "application/json" },
    body: JSON.stringify({ note: "x".repeat(20_000) }),
  });
  assert.equal(tooLarge.status, 413);
});

test("creates and lists transactions with date and status filters", async () => {
  const created = await jsonRequest("/payments", { orderId: "pedido-history-1", amountInCents: 15990, method: "pix" });
  assert.equal(created.status, 201);
  const body = await created.json() as { data: { id: string; status: string } };
  assert.equal(body.data.status, "pending");

  const query = new URLSearchParams({ orderId: "pedido-history-1", status: "pending", createdFrom: "2020-01-01T00:00:00Z", createdTo: "2030-01-01T00:00:00Z" });
  const listed = await nativeFetch(`${baseUrl}/payments?${query}`, { headers: { authorization: `Bearer ${readKey}` } });
  assert.equal(listed.status, 200);
  const page = await listed.json() as { pagination: { total: number }; data: Array<{ id: string }> };
  assert.equal(page.pagination.total, 1);
  assert.equal(page.data[0].id, body.data.id);

  const badRange = await nativeFetch(`${baseUrl}/payments?createdFrom=2030-01-01T00%3A00%3A00Z&createdTo=2020-01-01T00%3A00%3A00Z`, { headers: { authorization: `Bearer ${readKey}` } });
  assert.equal(badRange.status, 400);
});

test("syncs provider state for a transaction", async () => {
  const created = await jsonRequest("/payments", { orderId: "pedido-sync-1", amountInCents: 200, method: "pix" });
  const { data } = await created.json() as { data: { id: string } };
  providerMode = "lookup";
  const response = await nativeFetch(`${baseUrl}/payments/${data.id}`, { headers: { authorization: `Bearer ${readKey}` } });
  const detail = await response.json() as { data: { status: string }; providerSync: string };
  assert.equal(response.status, 200);
  assert.equal(detail.data.status, "paid");
  assert.equal(detail.providerSync, "ok");
  providerMode = "success";
});

test("returns integration rejection and ambiguous network failure correctly", async () => {
  providerMode = "reject";
  const rejectedResponse = await jsonRequest("/payments", { orderId: "pedido-rejected", amountInCents: 300, method: "pix" });
  assert.equal(rejectedResponse.status, 422);
  const rejected = await rejectedResponse.json() as { status: string; outcomeUnknown: boolean };
  assert.equal(rejected.status, "failed");
  assert.equal(rejected.outcomeUnknown, false);

  providerMode = "network";
  const networkResponse = await jsonRequest("/payments", { orderId: "pedido-network", amountInCents: 400, method: "pix" });
  assert.equal(networkResponse.status, 502);
  const networkFailure = await networkResponse.json() as { status: string; outcomeUnknown: boolean };
  assert.equal(networkFailure.status, "pending");
  assert.equal(networkFailure.outcomeUnknown, true);
  providerMode = "success";
});
