import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { getApiKeyConfig } from "../config/env.js";
import { ConfigurationError } from "../errors/configuration-error.js";

type Permission = "read" | "write";

function secureEquals(actual: string, expected: string): boolean {
  const actualHash = createHash("sha256").update(actual).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

function unauthorized(response: Response): void {
  response.setHeader("WWW-Authenticate", 'Bearer realm="NexPay API"');
  response.status(401).json({ error: "Credencial de API ausente ou inválida." });
}

export function requireApiAccess(permission: Permission) {
  return (request: Request, response: Response, next: NextFunction): void => {
    let keys: ReturnType<typeof getApiKeyConfig>;
    try {
      keys = getApiKeyConfig();
    } catch (error) {
      if (!(error instanceof ConfigurationError)) throw error;
      response.status(error.statusCode).json({ error: error.message });
      return;
    }

    const availableKeys = [
      ...(keys.readKey ? [{ value: keys.readKey, permission: "read" as const }] : []),
      ...(keys.writeKey ? [{ value: keys.writeKey, permission: "write" as const }] : []),
    ];
    if (!availableKeys.length || (permission === "write" && !keys.writeKey)) {
      response.status(503).json({ error: "As credenciais de acesso da API não estão configuradas para esta operação." });
      return;
    }

    const match = /^Bearer\s+([^\s]+)$/i.exec(request.get("authorization") ?? "");
    if (!match) {
      unauthorized(response);
      return;
    }
    const key = availableKeys.find((candidate) => secureEquals(match[1], candidate.value));
    if (!key) {
      unauthorized(response);
      return;
    }
    if (permission === "write" && key.permission !== "write") {
      response.status(403).json({ error: "Esta credencial não tem permissão para criar pagamentos." });
      return;
    }
    next();
  };
}
