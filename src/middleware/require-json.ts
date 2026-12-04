import type { NextFunction, Request, Response } from "express";

export function requireJson(request: Request, response: Response, next: NextFunction): void {
  if (!request.is("application/json")) {
    response.status(415).json({ error: "Content-Type deve ser application/json." });
    return;
  }
  next();
}
