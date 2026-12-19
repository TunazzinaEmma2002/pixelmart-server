import { HttpError } from "../utils/httpError.js";

// Calls Google Gemini from the backend only. The API key comes from an environment variable.
export async function askGemini(ctx, prompt) {
  const { apiKey, model } = ctx.config.gemini;
  if (!apiKey) throw new HttpError(503, "AI recommendations are not configured yet", "AI_NOT_CONFIGURED");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  let r;
  try {
    r = await ctx.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json" } }),
    });
  } catch (e) {
    throw new HttpError(504, e?.name === "AbortError" ? "The AI took too long to answer. Please try again." : "Could not reach the AI service. Please try again.", "AI_UNREACHABLE");
  } finally { clearTimeout(timer); }
  if (r.status === 429) throw new HttpError(429, "The AI is busy right now. Please try again in a minute.", "AI_BUSY");
  if (!r.ok) {
    console.error("[gemini]", r.status, (await r.text().catch(() => "")).slice(0, 400));
    throw new HttpError(502, "The AI service returned an error. Please try again later.", "AI_ERROR");
  }
    const data = await r.json().catch(() => null);
  if (data?.promptFeedback?.blockReason) throw new HttpError(422, "The AI could not answer that request. Try rephrasing it.", "AI_BLOCKED");
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  try { return JSON.parse(text.replace(/^```json\s*|\s*```$/g, "")); }
  catch { throw new HttpError(502, "The AI answer was not readable. Please try again.", "AI_BAD_ANSWER"); }
}