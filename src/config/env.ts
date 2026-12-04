import { SeFazError } from "../errors/se-faz-error.js";
import { ConfigurationError } from "../errors/configuration-error.js";

function readPort(): number {
  const rawPort = process.env.PORT?.trim() || "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT deve ser um número entre 1 e 65535.");
  }
  return port;
}

export const appConfig = {
  port: readPort(),
  databasePath: process.env.DATABASE_PATH?.trim() || "data/nexpay.db",
};

export function getApiKeyConfig(): { readKey?: string; writeKey?: string } {
  const readKey = process.env.NEXPAY_READ_API_KEY?.trim() || undefined;
  const writeKey = process.env.NEXPAY_WRITE_API_KEY?.trim() || undefined;
  for (const key of [readKey, writeKey]) {
    if (key && (key.length < 32 || /replace_me|placeholder|example|changeme/i.test(key))) {
      throw new ConfigurationError("As chaves da API NexPay devem ser segredos aleatórios com pelo menos 32 caracteres.");
    }
  }
  if (readKey && writeKey && readKey === writeKey) {
    throw new ConfigurationError("NEXPAY_READ_API_KEY e NEXPAY_WRITE_API_KEY devem ser diferentes.");
  }
  return { readKey, writeKey };
}

export function getSeFazConfig(): { token: string; baseUrl: string } {
  const token = process.env.SEFAZ_API_TOKEN?.trim();
  if (!token || /seu_token|placeholder|example|changeme|replace_me/i.test(token)) {
    throw new SeFazError("Configure SEFAZ_API_TOKEN com o token de staging do Gateway Se Faz.", 503);
  }

  const configuredUrl = process.env.SEFAZ_API_URL?.trim()
    || "https://www.juntosefaz.com.br/gateway/api/v1";
  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new SeFazError("SEFAZ_API_URL deve conter uma URL HTTPS válida.", 503);
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new SeFazError("SEFAZ_API_URL deve usar HTTPS e não pode conter credenciais, query ou fragmento.", 503);
  }

  return { token, baseUrl: url.toString().replace(/\/+$/, "") };
}
