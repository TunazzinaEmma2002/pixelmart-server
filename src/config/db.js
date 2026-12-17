import { MongoClient, GridFSBucket } from "mongodb";
import { ensureIndexes } from "./indexes.js";

// The connection is cached, so serverless functions (Vercel) reuse it between requests.
const cache = globalThis.__pixelmartMongo || (globalThis.__pixelmartMongo = {});

export function makeDbGetter(config) {
  return async function getDb() {
    if (!config.mongoUri) throw new Error("MONGODB_URI is not set");
    if (!cache.promise) {
      cache.promise = (async () => {
        const client = new MongoClient(config.mongoUri, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
        await client.connect();
        const db = client.db(config.dbName);
        try { await ensureIndexes(db); } catch (e) { console.error("index setup failed:", e.message); }
        return db;
      })().catch((e) => { cache.promise = null; throw e; });
    }
    return cache.promise;
  };
}
export const makeBucket = (db) => new GridFSBucket(db, { bucketName: "productFiles" });
