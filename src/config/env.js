
export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };

  return {
    port: Number(env.PORT || 5000),

    clientUrl: env.CLIENT_URL || "http://localhost:3000",

    authUrl: env.AUTH_URL || "http://localhost:3000",

    serverUrl: env.SERVER_URL || "http://localhost:5000",

    mongodbUri: env.MONGODB_URI || "",

    mongodbDb: env.MONGODB_DB || "pixelmart",

    sslcommerzStoreId: env.SSLCOMMERZ_STORE_ID || "",

    sslcommerzStorePassword:
      env.SSLCOMMERZ_STORE_PASSWORD || "",

    sslcommerzIsLive:
      env.SSLCOMMERZ_IS_LIVE === "true",

    geminiApiKey: env.GEMINI_API_KEY || "",

    geminiModel: env.GEMINI_MODEL || "gemini-2.5-flash",

    commissionRate: Number(env.COMMISSION_RATE || 0.1),
  };
}
