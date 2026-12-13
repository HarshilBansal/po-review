import "server-only";

// Minimal Gemini client: one generateContent call per model, tried in order.
// Runs only on the server; the API key never reaches the browser.

/** Current free-tier models (Dec 2026). Override with GEMINI_MODEL and GEMINI_FALLBACK_MODEL. */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_FALLBACK_MODEL = "gemini-3.1-flash-lite";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const ATTEMPT_TIMEOUT_MS = 12_000;

export type GeminiFailure =
  | "not_configured"
  | "auth"
  | "forbidden"
  | "rate_limited"
  | "model_unavailable"
  | "timeout"
  | "blocked"
  | "empty"
  | "provider_error"
  | "network";

export type GeminiResult =
  | { ok: true; text: string; model: string }
  | { ok: false; failure: GeminiFailure; model?: string; status?: number };

export interface GeminiRequest {
  apiKey: string | undefined;
  /** Tried in order until one answers. */
  models: readonly string[];
  systemInstruction: string;
  prompt: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Failures worth retrying on the next model: they are about this model or this moment, not the key. */
const TRY_NEXT_MODEL: ReadonlySet<GeminiFailure> = new Set([
  "forbidden",
  "rate_limited",
  "model_unavailable",
  "timeout",
  "empty",
  "provider_error",
  "network",
]);

export async function generateText(request: GeminiRequest): Promise<GeminiResult> {
  const apiKey = request.apiKey?.trim();
  if (!apiKey) return { ok: false, failure: "not_configured" };

  const models = [...new Set(request.models.map((model) => model.trim()).filter(Boolean))];
  let last: GeminiResult = { ok: false, failure: "model_unavailable" };
  for (const model of models) {
    const result = await callModel(model, apiKey, request);
    if (result.ok) return result;
    last = result;
    if (!TRY_NEXT_MODEL.has(result.failure)) break;
  }
  return last;
}

async function callModel(model: string, apiKey: string, request: GeminiRequest): Promise<GeminiResult> {
  const fetchImpl = request.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(`${API_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: request.prompt }] }],
      }),
      signal: AbortSignal.timeout(request.timeoutMs ?? ATTEMPT_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    logFailure(model, timedOut ? "timed out" : `network error: ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, failure: timedOut ? "timeout" : "network", model };
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    logFailure(model, `HTTP ${response.status}: ${errorMessage(body)}`);
    return { ok: false, failure: classify(response.status, body), model, status: response.status };
  }

  if (blockReason(body)) {
    logFailure(model, `prompt blocked: ${blockReason(body)}`);
    return { ok: false, failure: "blocked", model };
  }

  const text = extractText(body);
  if (!text) {
    logFailure(model, "response had no text");
    return { ok: false, failure: "empty", model };
  }
  return { ok: true, text, model };
}

function classify(status: number, body: unknown): GeminiFailure {
  // Key problems (invalid, expired, referrer-restricted) all name the API key
  // in the message or reason, e.g. API_KEY_INVALID, "API key expired".
  const details = JSON.stringify(body ?? "").toLowerCase();
  const aboutTheKey = /api[ _]key/.test(details);
  if (status === 401 || ((status === 400 || status === 403) && aboutTheKey)) return "auth";
  if (status === 403) return "forbidden";
  if (status === 429) return "rate_limited";
  if (status === 404) return "model_unavailable";
  return "provider_error";
}

type Json = Record<string, unknown>;

function asJson(value: unknown): Json | null {
  return typeof value === "object" && value !== null ? (value as Json) : null;
}

function errorMessage(body: unknown): string {
  const error = asJson(asJson(body)?.error);
  return typeof error?.message === "string" ? error.message : "no error message";
}

function blockReason(body: unknown): string | null {
  const reason = asJson(asJson(body)?.promptFeedback)?.blockReason;
  return typeof reason === "string" && reason !== "BLOCK_REASON_UNSPECIFIED" ? reason : null;
}

/** Joins the text parts of the first candidate, skipping any thought summaries. */
export function extractText(body: unknown): string {
  const candidates = asJson(body)?.candidates;
  if (!Array.isArray(candidates)) return "";
  const parts = asJson(asJson(candidates[0])?.content)?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map(asJson)
    .filter((part): part is Json => part !== null && typeof part.text === "string" && part.thought !== true)
    .map((part) => part.text as string)
    .join("")
    .trim();
}

function logFailure(model: string, detail: string) {
  // Never log the key or the prompt; the model and the provider's message are enough to debug.
  console.warn(`[draft-followup] ${model} failed: ${detail}`);
}
