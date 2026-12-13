import "server-only";
import { formatConfidence } from "@/logic/format";
import {
  isLowConfidence,
  LOW_PRICE_CONFIDENCE,
  RECOMMENDATION_LABEL,
  type ClearanceRule,
} from "@/logic/rules";
import type { PoVersion, Quote } from "@/logic/types";
import { DEFAULT_FALLBACK_MODEL, DEFAULT_MODEL, generateText, type GeminiFailure } from "./gemini";

// The prompt carries only the PO version, the quote and the rule's decision.
// Verified outcomes are never sent: they exist only to score rules.

export const SYSTEM_INSTRUCTION = `You draft short internal notes for an operator at a distributor's order desk. The operator checks each purchase order (PO) against the approved quote before accepting it.

Write to the operator, not to the buyer. Use only the facts provided. Never invent names, dates, prices, quantities, SKUs, document numbers, policies or contact details.

Use exactly this plain-text format. No greeting, no sign-off, no markdown, and no headings other than these two:
What to check:
- one to three bullets naming the field or document to verify, with the values involved
Next step:
- one to three bullets, in the order the operator should do them

Keep it under 110 words.`;

const ORIGINAL_CHECK_STEP = "- Check the original scanned PO before contacting the buyer.";

/** The case the note must handle specially: a scanned order whose price was read with low confidence. */
export function isLowConfidenceScan(po: PoVersion): boolean {
  return po.source === "scan" && isLowConfidence(po);
}

function guidance(po: PoVersion, hasMismatch: boolean): string {
  if (isLowConfidenceScan(po)) {
    return "This is a low-confidence scan. The first next step must be to check the original scanned PO before contacting the buyer; the extracted value may simply be misread.";
  }
  if (po.source === "scan") {
    return "This is a scan. Values read from scans can be wrong even at high confidence, so the operator should compare the extracted values with the original scanned PO before acting on them.";
  }
  if (hasMismatch) {
    return "This is the buyer's own digital order, so a mismatch is not an extraction error. The next steps should resolve it with the buyer, for example by asking for a corrected PO or confirming a revised quote.";
  }
  return "The fields match the quote. Say what the operator should confirm before approving.";
}

export function buildFollowUpPrompt(po: PoVersion, quote: Quote, rule: ClearanceRule): string {
  const decision = rule.decide(po, quote);
  const confidence = formatConfidence(po.priceConfidence);
  const confidenceNote = isLowConfidence(po)
    ? ` (low: below ${formatConfidence(LOW_PRICE_CONFIDENCE)})`
    : "";
  const arrival =
    po.source === "scan"
      ? "a scanned paper order; the values below were extracted from the scan"
      : "a digital order; the values below came straight from the buyer's system";

  return [
    `Purchase order: ${po.poId}, version ${po.version}`,
    `Arrived as: ${arrival}`,
    `Extractor's confidence in the unit price: ${confidence}${confidenceNote}`,
    "",
    "Compared with the approved quote:",
    ...decision.checks.map(
      (check) =>
        `- ${check.label}: order ${check.po}, quote ${check.quote} (${check.matches ? "matches" : "does not match"})`,
    ),
    "",
    `Auto-clear rule in use: ${rule.label}, ${rule.name.toLowerCase()}`,
    `Recommendation: ${RECOMMENDATION_LABEL[decision.recommendation]}`,
    "Reasons:",
    ...decision.reasons.map((reason) => `- ${reason}`),
    "",
    `Must include: ${guidance(po, decision.checks.some((check) => !check.matches))}`,
  ].join("\n");
}

const MAX_NOTE_LENGTH = 1200;

/**
 * Normalises the model's text into the plain note format, and makes sure a
 * low-confidence scan always starts its next steps with checking the original.
 */
export function tidyNote(raw: string, po: PoVersion): string {
  let note = raw
    .replace(/\r\n?/g, "\n")
    .replace(/^[ \t]*```[a-z]*[ \t]*$/gim, "")
    .replace(/\*\*|__/g, "")
    .replace(/^[ \t]*#+[ \t]*/gm, "")
    .replace(/^[ \t]*[*•][ \t]+/gm, "- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (note.length > MAX_NOTE_LENGTH) {
    const cut = note.lastIndexOf("\n", MAX_NOTE_LENGTH);
    note = note.slice(0, cut > 0 ? cut : MAX_NOTE_LENGTH).trim();
  }

  if (isLowConfidenceScan(po) && !/\boriginal\b/i.test(note)) {
    const heading = /^next steps?:?\s*$/im.exec(note);
    if (heading) {
      const insertAt = heading.index + heading[0].length;
      note = `${note.slice(0, insertAt)}\n${ORIGINAL_CHECK_STEP}${note.slice(insertAt)}`;
    } else {
      note = `${note}\n\nNext step:\n${ORIGINAL_CHECK_STEP}`;
    }
  }
  return note;
}

export type FollowUpResult =
  | { ok: true; note: string; model: string }
  | { ok: false; status: number; message: string };

const FAILURE_RESPONSES: Record<GeminiFailure, { status: number; message: string }> = {
  not_configured: { status: 503, message: "No Gemini API key is set on the server." },
  auth: { status: 502, message: "Gemini rejected the API key set on the server." },
  forbidden: { status: 502, message: "Gemini refused requests from this key's project." },
  rate_limited: { status: 503, message: "Gemini's free-tier limit was reached. Try again later." },
  model_unavailable: { status: 502, message: "The configured Gemini model isn't available." },
  timeout: { status: 504, message: "Gemini didn't answer in time." },
  blocked: { status: 502, message: "Gemini declined to answer." },
  empty: { status: 502, message: "Gemini returned an empty draft." },
  provider_error: { status: 502, message: "Gemini returned an error." },
  network: { status: 502, message: "The server couldn't reach Gemini." },
};

/** Reads GEMINI_API_KEY, and optionally GEMINI_MODEL and GEMINI_FALLBACK_MODEL. */
export type FollowUpEnv = Readonly<Record<string, string | undefined>>;

export async function draftFollowUp(
  po: PoVersion,
  quote: Quote,
  rule: ClearanceRule,
  env: FollowUpEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<FollowUpResult> {
  const result = await generateText({
    apiKey: env.GEMINI_API_KEY,
    models: [env.GEMINI_MODEL || DEFAULT_MODEL, env.GEMINI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL],
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt: buildFollowUpPrompt(po, quote, rule),
    fetchImpl,
  });

  if (!result.ok) return { ok: false, ...FAILURE_RESPONSES[result.failure] };

  const note = tidyNote(result.text, po);
  if (!note) return { ok: false, ...FAILURE_RESPONSES.empty };
  return { ok: true, note, model: result.model };
}
