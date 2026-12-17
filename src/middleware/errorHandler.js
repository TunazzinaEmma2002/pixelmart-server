import { ZodError } from "zod";
import { HttpError } from "../utils/httpError.js";

export function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}`, code: "ROUTE_NOT_FOUND" });
}

// One place that turns every error into a clean JSON answer.
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ success: false, message: err.message, code: err.code, details: err.details });
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return res.status(400).json({ success: false, message: details[0]?.message ? `${details[0].field ? details[0].field + ": " : ""}${details[0].message}` : "Invalid data", code: "VALIDATION_ERROR", details });
  }
  if (err?.name === "MulterError") {
    const msg = err.code === "LIMIT_FILE_SIZE" ? "File is too large (max 4 MB)" : err.message;
    return res.status(400).json({ success: false, message: msg, code: "UPLOAD_ERROR" });
  }
  if (err?.code === 11000) return res.status(409).json({ success: false, message: "This record already exists", code: "DUPLICATE" });
  if (err?.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Invalid JSON body", code: "BAD_JSON" });
  console.error("[server error]", err);
  res.status(500).json({ success: false, message: "Something went wrong on the server", code: "SERVER_ERROR" });
}
