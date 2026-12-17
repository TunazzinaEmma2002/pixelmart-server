// A small error class that carries an HTTP status and a machine readable code.
export class HttpError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const badRequest = (m, details) => new HttpError(400, m, "BAD_REQUEST", details);
export const unauthorized = (m = "Authentication required", code = "UNAUTHORIZED") => new HttpError(401, m, code);
export const forbidden = (m = "You are not allowed to do this", code = "FORBIDDEN") => new HttpError(403, m, code);
export const notFound = (m = "Not found") => new HttpError(404, m, "NOT_FOUND");
export const conflict = (m) => new HttpError(409, m, "CONFLICT");
