export class SeFazError extends Error {
  constructor(message: string, readonly statusCode = 502, readonly outcomeUnknown = false) {
    super(message);
    this.name = "SeFazError";
  }
}
