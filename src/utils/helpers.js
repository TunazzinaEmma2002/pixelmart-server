import { ObjectId } from "mongodb";

export const oid = (v) => (typeof v === "string" && /^[a-f0-9]{24}$/i.test(v) ? new ObjectId(v) : v instanceof ObjectId ? v : null);
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const finalPrice = (p) => (p.discountPrice != null && p.discountPrice < p.price ? p.discountPrice : p.price);

// ?page=2&limit=12  ->  { page, limit, skip }
export function pageParams(query, defaultLimit = 12, maxLimit = 50) {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}
export function pageMeta(total, page, limit) {
  const totalPages = Math.max(Math.ceil(total / limit), 1);
  return { total, page, limit, totalPages, hasNext: page < totalPages, hasPrev: page > 1 };
}
export const now = () => new Date();
export const orderNo = () => "PM-" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
