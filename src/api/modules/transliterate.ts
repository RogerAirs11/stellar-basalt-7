import { z } from "zod";
import { HttpError, json, readJson } from "../http";
import { requireAuth, requireCsrf } from "../../auth/guards";
import { loadGeminiKeyRing } from "../../ai/core/keyRing";
import { resolveAiStateDatabase } from "../../ai/runtime/config";
import { GEMINI_RELAY_BASE, geminiRelayActive, makeGeminiRelayFetch } from "../../ai/providers/gemini/relay";
import { draftTransliteratePersian } from "../../search/phonetic";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash"] as const;
const TIMEOUT_MS = 18_000;

const TransliterateSchema = z.object({
  text: z.string().trim().min(1, "Enter a name first").max(200),
  direction: z.enum(["fa_to_en", "en_to_fa"]),
  entity_type: z.enum(["horse", "person"]).default("horse"),
});

function cleanSuggestion(raw: string, direction: "fa_to_en" | "en_to_fa", entityType: "horse" | "person"): string {
  let out = raw.trim();
  out = out.replace(/^```[\w-]*\s*|\s*```$/g, "").trim();
  out = out.replace(/^["'«»“”`]+|["'«»“”`]+$/g, "").trim();
  const firstLine = out.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
  out = firstLine.replace(/^(output|result|transliteration|persian|english|پیشنهاد)\s*[:：]\s*/i, "").trim();
  if (direction === "en_to_fa") {
    out = out.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200f|\u200e/g, "");
  } else if (entityType === "horse") {
    out = out.toUpperCase();
  }
  return out.slice(0, 200);
}

function buildPrompt(text: string, direction: "fa_to_en" | "en_to_fa", entityType: "horse" | "person"): string {
  const kind = entityType === "horse" ? "registered horse name" : "person or stud farm / club name";
  if (direction === "fa_to_en") {
    return [
      `Transliterate this Persian ${kind} into accurate standard English/Latin spelling used in international equine studbooks.`,
      entityType === "horse"
        ? "Return uppercase Latin letters matching common Arabian/equine studbook conventions (preserve country codes like (IR) if present)."
        : "Return standard Title Case Latin spelling (e.g. Mohammadreza Shirazi, Alireza Rafi).",
      "Do NOT translate meanings unless it is an obvious organization word like Farm/Club/Stud; preserve proper name pronunciation.",
      "Reply with ONLY the transliterated name — no quotes, no explanation, no punctuation around it.",
      `Input: ${text}`,
    ].join("\n");
  }
  return [
    `Transliterate this Latin/English ${kind} into natural, accurate standard Iranian Persian script (using ی and ک, never Arabic ي/ك).`,
    "Preserve pronunciation accurately (for European/foreign horse names, write how they are pronounced in Persian, e.g. YORIT VAN HET BINNENVELD -> یوریت ون هت بیننولد).",
    "Do NOT invent extra titles or notes. Reply with ONLY the Persian name — no quotes, no explanation.",
    `Input: ${text}`,
  ].join("\n");
}

async function callInteractions(base: string, model: string, apiKey: string, prompt: string, fetchImpl: typeof fetch): Promise<string> {
  const res = await fetchImpl(`${base}/interactions`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ model, input: prompt, store: false, generation_config: { thinking_level: "minimal" } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) throw new HttpError(res.status, "gemini_error", String(payload?.error?.message ?? `Gemini error (${res.status})`));
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text;
  const outputs = Array.isArray(payload.outputs) ? payload.outputs : [];
  for (const out of outputs) if (typeof out?.text === "string" && out.text.trim()) return out.text;
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  for (const step of steps) {
    if (step?.type === "model_output") {
      if (typeof step.content === "string" && step.content.trim()) return step.content;
      if (Array.isArray(step.content)) {
        const txt = step.content.map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("").trim();
        if (txt) return txt;
      }
    }
  }
  throw new HttpError(502, "gemini_empty", "Gemini returned an empty transliteration");
}

async function callGenerateContent(base: string, model: string, apiKey: string, prompt: string, fetchImpl: typeof fetch): Promise<string> {
  const res = await fetchImpl(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 120, temperature: 0.1 } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const payload = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) throw new HttpError(res.status, "gemini_error", String(payload?.error?.message ?? `Gemini error (${res.status})`));
  const text = payload?.candidates?.[0]?.content?.parts?.map((p: any) => String(p?.text ?? "")).join("").trim() ?? "";
  if (!text) throw new HttpError(502, "gemini_empty", "Gemini returned an empty transliteration");
  return text;
}

async function transliterateNameForRole(request: Request, env: Env, minRole: "user" | "editor"): Promise<Response> {
  const auth = await requireAuth(env.DB, request, env.SESSION_COOKIE_NAME, minRole);
  requireCsrf(request, auth);

  const parsed = TransliterateSchema.safeParse(await readJson<unknown>(request, 4 * 1024));
  if (!parsed.success) throw new HttpError(400, "invalid_input", parsed.error.issues[0]?.message || "Invalid transliteration input");
  const { text, direction, entity_type } = parsed.data;

  const stateDb = resolveAiStateDatabase(env);
  const ring = await loadGeminiKeyRing(env, stateDb).catch(() => null);
  const envKey = env.GEMINI_API_KEY?.trim() || null;

  const relayActive = geminiRelayActive(env);
  const relayFetch = relayActive && env.GEMINI_RELAY ? makeGeminiRelayFetch(env.GEMINI_RELAY) : null;
  const base = relayFetch ? GEMINI_RELAY_BASE : (env.GEMINI_BASE_URL?.trim() || BASE);
  const fetchImpl = relayFetch ?? fetch;

  const fallbackDraft = (warning: string) => {
    if (direction === "fa_to_en") {
      const draft = draftTransliteratePersian(text);
      return json({
        suggestion: entity_type === "horse" ? draft.toUpperCase() : draft,
        source: "offline" as const,
        model: "rule-based-fa-en",
        direction,
        entity_type,
        warning,
      });
    }
    return json({ suggestion: null, source: "unavailable" as const, model: null, direction, entity_type, warning }, { status: 200 });
  };

  if (!ring?.size && !envKey) return fallbackDraft("Gemini AI key is not configured on this worker.");

  const prompt = buildPrompt(text, direction, entity_type);
  let lastWarning = "AI transliteration is temporarily unavailable.";

  for (const model of MODELS) {
    const keyEntry = ring?.size ? ring.pickForModel(model) : null;
    const apiKey = keyEntry?.key ?? envKey;
    if (!apiKey) continue;
    for (const transport of ["interactions", "generate-content"] as const) {
      try {
        const raw =
          transport === "interactions"
            ? await callInteractions(base, model, apiKey, prompt, fetchImpl)
            : await callGenerateContent(base, model, apiKey, prompt, fetchImpl);
        if (keyEntry) ring?.markUsed(keyEntry.id);
        const suggestion = cleanSuggestion(raw, direction, entity_type);
        if (!suggestion) throw new HttpError(502, "gemini_empty", "Empty suggestion after normalization");
        return json({ suggestion, source: "ai" as const, model, direction, entity_type, warning: null });
      } catch (err) {
        lastWarning = (err instanceof Error ? err.message : String(err)).slice(0, 180);
        if (err instanceof HttpError && err.status === 429 && keyEntry) {
          ring?.markRateLimited(keyEntry.id, 60_000, model);
          break;
        }
        if (transport === "interactions") continue;
      }
    }
  }

  return fallbackDraft(lastWarning);
}

export async function adminTransliterateName(request: Request, env: Env): Promise<Response> {
  return transliterateNameForRole(request, env, "editor");
}

export async function userTransliterateName(request: Request, env: Env): Promise<Response> {
  return transliterateNameForRole(request, env, "user");
}
