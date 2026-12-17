import express from "express";
import categoriesRoutes from "./modules/categories/categories.routes.js";

export function createApp({ config = {}, getDb, verifyJwt, fetch } = {}) {
  const app = express();
  app.use(express.json());

  app.use((req, res, next) => {
    const allowedOrigins = [config.clientUrl, "http://localhost:3000"].filter(Boolean);
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.locals.config = config;
  app.locals.getDb = getDb;
  app.locals.verifyJwt = verifyJwt;
  app.locals.fetch = fetch;

  app.get("/api/health", (req, res) => {
    res.status(200).json({ ok: true, service: "pixelmart-server" });
  });

  app.use("/api", categoriesRoutes);

  app.use((req, res) => {
    res.status(404).json({ code: "ROUTE_NOT_FOUND", message: "Route not found" });
  });

  app.use((err, req, res, next) => {
    const status = err.status || 500;
    res.status(status).json({
      code: err.code || "INTERNAL_SERVER_ERROR",
      message: err.message || "Something went wrong",
    });
  });

  return app;
}
