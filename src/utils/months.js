// "2026-12" style keys for the last N months, so charts show empty months as zero.
export function lastMonthKeys(n = 12, from = new Date()) {
  const keys = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}
export const monthStart = (n = 12, from = new Date()) => new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() - (n - 1), 1));
export function fillMonths(rows, fields, n = 12) {
  const map = new Map(rows.map((r) => [r._id, r]));
  return lastMonthKeys(n).map((m) => {
    const r = map.get(m) || {};
    const out = { month: m };
    fields.forEach((f) => { out[f] = Math.round((r[f] || 0) * 100) / 100; });
    return out;
  });
}
