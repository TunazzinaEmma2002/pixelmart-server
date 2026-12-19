import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
import "dotenv/config";

// Reads every setting from environment variables. Nothing secret is written in the code.
export function loadConfig(env = process.env) {
  const list = (v) => String(v || "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  const clientUrls = list(env.CLIENT_URL || "http://localhost:3000");
  return {
    nodeEnv: env.NODE_ENV || "development",
    port: Number(env.PORT) || 5000,
    mongoUri: env.MONGODB_URI || "",
    dbName: env.MONGODB_DB || "pixelmart",
    clientUrls,
    clientUrl: clientUrls[0],
    authUrl: String(env.AUTH_URL || clientUrls[0]).replace(/\/$/, ""),
    serverUrl: String(env.SERVER_URL || `http://localhost:${env.PORT || 5000}`).replace(/\/$/, ""),
    commissionRate: Number(env.COMMISSION_RATE ?? 0.1),
    maxFileBytes: 4 * 1024 * 1024, // Vercel functions accept about 4.5 MB per request
    ssl: {
      storeId: env.SSLCOMMERZ_STORE_ID || "",
      storePassword: env.SSLCOMMERZ_STORE_PASSWORD || "",
      isLive: env.SSLCOMMERZ_IS_LIVE === "true",
    },
    stripe: { secretKey: env.STRIPE_SECRET_KEY || "", bdtPerUsd: Number(env.STRIPE_BDT_PER_USD) || 120 },
    gemini: { apiKey: env.GEMINI_API_KEY || "", model: env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
  };
}