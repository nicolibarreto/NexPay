import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { logEvent } from "../logger.js";

export function requestLogger(request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  const startedAt = performance.now();
  response.locals.requestId = requestId;
  response.setHeader("x-request-id", requestId);
  response.once("finish", () => {
    const route = request.route ? String(request.route.path) : "unmatched";
    logEvent(response.statusCode >= 500 ? "error" : "info", "http.request", {
      requestId,
      method: request.method,
      route,
      statusCode: response.statusCode,
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
  });
  next();
}
