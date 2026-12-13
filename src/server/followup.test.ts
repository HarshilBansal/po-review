import { describe, expect, it, vi } from "vitest";
import { PO_009, QUOTE, SAMPLE_ORDERS } from "@/fixtures/orders";
import { ACTIVE_RULE } from "@/logic/rules";
import { buildFollowUpPrompt, draftFollowUp, isLowConfidenceScan, tidyNote } from "./followup";
import { extractText, generateText } from "./gemini";

function order(poId: string) {
  const po = SAMPLE_ORDERS.find((candidate) => candidate.poId === poId);
  if (!po) throw new Error(`missing ${poId}`);
  return po;
}

function geminiReply(text: string, extraParts: object[] = []) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { role: "model", parts: [...extraParts, { text }] } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function geminiError(status: number, message: string, reason?: string) {
  return new Response(
    JSON.stringify({ error: { code: status, message, details: reason ? [{ reason }] : [] } }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const NOTE = "What to check:\n- Unit price ₹1,800 against the quote's ₹1,300.\nNext step:\n- Check the original scanned PO, then contact the buyer.";

describe("buildFollowUpPrompt", () => {
  it("gives the model the current PO fields, the quote and the rule's decision", () => {
    const prompt = buildFollowUpPrompt(order("PO-008"), QUOTE, ACTIVE_RULE);
    expect(prompt).toContain("Purchase order: PO-008, version 1");
    expect(prompt).toContain("- Unit price: order ₹1,800, quote ₹1,300 (does not match)");
    expect(prompt).toContain("- SKU: order A100, quote A100 (matches)");
    expect(prompt).toContain("Extractor's confidence in the unit price: 0.61 (low: below 0.90)");
    expect(prompt).toContain("Recommendation: Needs review");
  });

  it("tells the model to check the original before contacting the buyer for a low-confidence scan", () => {
    for (const poId of ["PO-007", "PO-008"]) {
      expect(isLowConfidenceScan(order(poId))).toBe(true);
      expect(buildFollowUpPrompt(order(poId), QUOTE, ACTIVE_RULE)).toContain(
        "check the original scanned PO before contacting the buyer",
      );
    }
  });

  it("asks a digital mismatch to be resolved with the buyer instead", () => {
    const prompt = buildFollowUpPrompt(order("PO-002"), QUOTE, ACTIVE_RULE);
    expect(prompt).toContain("not an extraction error");
    expect(prompt).not.toContain("original scanned PO");
  });

  it("uses the version it is given, such as PO-009 v2", () => {
    const prompt = buildFollowUpPrompt(PO_009.v2, QUOTE, ACTIVE_RULE);
    expect(prompt).toContain("Purchase order: PO-009, version 2");
    expect(prompt).toContain("- Quantity: order 12, quote 10 (does not match)");
  });

  it("never includes verified outcomes", () => {
    const prompt = buildFollowUpPrompt(order("PO-006"), QUOTE, ACTIVE_RULE);
    expect(prompt).not.toContain("₹1,800");
    expect(prompt).not.toMatch(/actual unit price|verified/i);
  });
});

describe("tidyNote", () => {
  it("strips markdown and normalises bullets", () => {
    const raw = "**What to check:**\n* Quantity 12 vs 10\n\n\n\n## Next step:\n• Ask the buyer";
    expect(tidyNote(raw, order("PO-003"))).toBe("What to check:\n- Quantity 12 vs 10\n\nNext step:\n- Ask the buyer");
  });

  it("adds the check-the-original step for a low-confidence scan when the model left it out", () => {
    const raw = "What to check:\n- Unit price ₹1,800 vs ₹1,300.\nNext step:\n- Contact the buyer.";
    expect(tidyNote(raw, order("PO-008"))).toBe(
      "What to check:\n- Unit price ₹1,800 vs ₹1,300.\nNext step:\n- Check the original scanned PO before contacting the buyer.\n- Contact the buyer.",
    );
  });

  it("removes code fences around the note", () => {
    expect(tidyNote("```text\nWhat to check:\n- Price.\nNext step:\n- Ask the buyer.\n```", order("PO-002"))).toBe(
      "What to check:\n- Price.\nNext step:\n- Ask the buyer.",
    );
  });

  it("leaves a low-confidence scan note alone when it already mentions the original", () => {
    expect(tidyNote(NOTE, order("PO-008"))).toBe(NOTE);
  });

  it("does not add the step for digital orders", () => {
    const raw = "What to check:\n- Price.\nNext step:\n- Ask the buyer.";
    expect(tidyNote(raw, order("PO-002"))).toBe(raw);
  });

  it("caps very long notes at a line break", () => {
    const raw = Array.from({ length: 200 }, (_, i) => `- line ${i}`).join("\n");
    const note = tidyNote(raw, order("PO-002"));
    expect(note.length).toBeLessThanOrEqual(1200);
    expect(note.endsWith("\n")).toBe(false);
  });
});

describe("generateText", () => {
  const base = { systemInstruction: "sys", prompt: "facts", models: ["model-a", "model-b"] };

  it("does not call the provider without a key", async () => {
    const fetchImpl = vi.fn();
    const result = await generateText({ ...base, apiKey: "  ", fetchImpl });
    expect(result).toEqual({ ok: false, failure: "not_configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("calls generateContent with the key in a header, and returns the text", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(geminiReply(NOTE, [{ text: "thinking…", thought: true }]));
    const result = await generateText({ ...base, apiKey: "test-key", fetchImpl });

    expect(result).toEqual({ ok: true, text: NOTE, model: "model-a" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/model-a:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    expect(String(url)).not.toContain("test-key");
    expect(JSON.parse(init.body)).toEqual({
      systemInstruction: { parts: [{ text: "sys" }] },
      contents: [{ role: "user", parts: [{ text: "facts" }] }],
    });
  });

  it("falls back to the next model when the first is rate limited", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(geminiError(429, "Resource has been exhausted"))
      .mockResolvedValueOnce(geminiReply(NOTE));
    const result = await generateText({ ...base, apiKey: "k", fetchImpl });
    expect(result).toEqual({ ok: true, text: NOTE, model: "model-b" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("stops at a rejected key instead of trying another model", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(geminiError(400, "API key not valid. Please pass a valid API key.", "API_KEY_INVALID"));
    const result = await generateText({ ...base, apiKey: "bad", fetchImpl });
    expect(result).toMatchObject({ ok: false, failure: "auth", status: 400 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("treats expired or referrer-restricted keys as key problems", async () => {
    for (const [status, message, reason] of [
      [400, "API key expired. Please renew the API key.", "API_KEY_EXPIRED"],
      [403, "Requests from referer <empty> are blocked.", "API_KEY_HTTP_REFERRER_BLOCKED"],
    ] as const) {
      const fetchImpl = vi.fn().mockResolvedValue(geminiError(status, message, reason));
      expect(await generateText({ ...base, apiKey: "k", fetchImpl })).toMatchObject({ ok: false, failure: "auth" });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it("tries the next model when a model is refused for other reasons", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(geminiError(403, "Permission denied on this model."))
      .mockResolvedValueOnce(geminiReply(NOTE));
    expect(await generateText({ ...base, apiKey: "k", fetchImpl })).toEqual({ ok: true, text: NOTE, model: "model-b" });
  });

  it("reports a timeout when every model times out", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
    const result = await generateText({ ...base, apiKey: "k", fetchImpl });
    expect(result).toMatchObject({ ok: false, failure: "timeout" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("treats a blocked prompt as a failure", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 }));
    const result = await generateText({ ...base, models: ["model-a"], apiKey: "k", fetchImpl });
    expect(result).toMatchObject({ ok: false, failure: "blocked" });
  });
});

describe("extractText", () => {
  it("returns an empty string for shapes it does not recognise", () => {
    expect(extractText(null)).toBe("");
    expect(extractText({ candidates: [] })).toBe("");
    expect(extractText({ candidates: [{ content: { parts: [{ inlineData: {} }] } }] })).toBe("");
  });
});

describe("draftFollowUp", () => {
  it("returns a tidy note and the model that wrote it", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(geminiReply(`**${NOTE}**`));
    const result = await draftFollowUp(order("PO-008"), QUOTE, ACTIVE_RULE, { GEMINI_API_KEY: "k" }, fetchImpl);
    expect(result).toEqual({ ok: true, note: NOTE, model: "gemini-3.5-flash-lite" });
  });

  it("uses the configured model first", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(geminiReply(NOTE));
    await draftFollowUp(order("PO-008"), QUOTE, ACTIVE_RULE, { GEMINI_API_KEY: "k", GEMINI_MODEL: "my-model" }, fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toContain("/models/my-model:generateContent");
  });

  it("says plainly why a draft is unavailable", async () => {
    expect(await draftFollowUp(order("PO-008"), QUOTE, ACTIVE_RULE, {})).toEqual({
      ok: false,
      status: 503,
      message: "No Gemini API key is set on the server.",
    });
    const limited = vi.fn().mockResolvedValue(geminiError(429, "quota"));
    expect(await draftFollowUp(order("PO-008"), QUOTE, ACTIVE_RULE, { GEMINI_API_KEY: "k" }, limited)).toEqual({
      ok: false,
      status: 503,
      message: "Gemini's free-tier limit was reached. Try again later.",
    });
  });
});
