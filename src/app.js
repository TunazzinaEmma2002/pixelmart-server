import express from "express";
import cors from "cors";
import helmet from "helmet";
import { loadConfig } from "./config/env.js";
import { makeDbGetter, makeBucket } from "./config/db.js";
import { makeJwtVerifier } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import routes from "./routes.js";

// createApp accepts overrides so tests can plug in a fake database, a local JWT key and a fake gateway.
export function createApp(overrides = {}) {
  const config = overrides.config || loadConfig();
  const getDb = overrides.getDb || makeDbGetter(config);
  const ctx = {
    config,
    getDb,
    getBucket: overrides.getBucket || (async () => makeBucket(await getDb())),
    verifyJwt: overrides.verifyJwt || makeJwtVerifier(config),
    fetch: overrides.fetch || globalThis.fetch,
  };

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({
    origin(origin, cb) {
      if (!origin || config.clientUrls.includes(origin)) return cb(null, true);
      cb(null, false);
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  }));
  app.use(express.json({ limit: "200kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" })); // SSLCommerz posts forms

  // Every request gets the shared context and a database handle.
  app.use(async (req, _res, next) => {
    req.ctx = ctx;
    if (req.path === "/" || req.path === "/api/health") return next();
    req.db = await getDb();
    req.bucket = () => ctx.getBucket();
    next();
  });

  app.get("/", (_req, res) => res.json({ name: "PixelMart API", status: "ok" }));
  app.get("/api/health", (_req, res) => res.json({ success: true, status: "ok", time: new Date().toISOString() }));
  app.use("/api", routes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
export default createApp();