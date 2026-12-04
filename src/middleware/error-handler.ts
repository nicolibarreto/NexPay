import type { ErrorRequestHandler } from "express";
import { SeFazError } from "../errors/se-faz-error.js";
import { ConfigurationError } from "../errors/configuration-error.js";
import { logEvent } from "../logger.js";

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  const parserError = error as { type?: string };
  if (parserError.type === "entity.parse.failed" || (error instanceof SyntaxError && "body" in error)) {
    return response.status(400).json({ error: "JSON inválido." });
  }
  if (parserError.type === "entity.too.large") {
    return response.status(413).json({ error: "Corpo da requisição excede o limite de 16 KB." });
  }
  if (parserError.type === "charset.unsupported" || parserError.type === "encoding.unsupported") {
    return response.status(415).json({ error: "Charset ou codificação não suportados." });
  }
  if (error instanceof SeFazError || error instanceof ConfigurationError) {
    return response.status(error.statusCode).json({ error: error.message });
  }
  logEvent("error", "http.unhandled_error", {
    requestId: response.locals.requestId,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  return response.status(500).json({ error: "Erro interno do servidor." });
};
