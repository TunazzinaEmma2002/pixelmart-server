export function loadConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  return {
    port: Number(env.PORT || 5000),
    clientUrl: env.CLIENT_URL || "http://localhost:3000",
    authUrl: env.AUTH_URL || "http://localhost:3000",
    serverUrl: env.SERVER_URL || "http://localhost:5000",
    mongodbUri: env.MONGODB_URI || "",
    sslcommerzStoreId: env.SSLCOMMERZ_STORE_ID || "",
    sslcommerzStorePassword: env.SSLCOMMERZ_STORE_PASSWORD || "",
    geminiApiKey: env.GEMINI_API_KEY || "",
  };
}
