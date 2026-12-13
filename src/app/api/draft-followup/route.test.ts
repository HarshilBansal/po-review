import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSavedDrafts } from "@/server/draft-cache";
import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/draft-followup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

const NOTE = "What to check:\n- Quantity 12 against the quote's 10.\nNext step:\n- Ask the buyer to confirm 12 units or send a corrected PO.";

describe("POST /api/draft-followup", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    clearSavedDrafts();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("drafts a note for the current version of a PO that needs review", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: NOTE }] } }] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const response = await post({ poId: "PO-009", version: 2 });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ note: NOTE, model: "gemini-3.5-flash-lite", saved: false });

    const sentPrompt = JSON.parse(fetchMock.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(sentPrompt).toContain("- Quantity: order 12, quote 10 (does not match)");
  });

  it("reuses the saved draft for a PO version unless a fresh one is asked for", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: NOTE }] } }] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await (await post({ poId: "PO-009", version: 2 })).json()).toMatchObject({ saved: false });
    expect(await (await post({ poId: "PO-009", version: 2 })).json()).toMatchObject({ note: NOTE, saved: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    expect(await (await post({ poId: "PO-009", version: 2, fresh: true })).json()).toMatchObject({ saved: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not save a failed draft", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    expect((await post({ poId: "PO-008", version: 1 })).status).toBe(502);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: NOTE }] } }] }), { status: 200 }),
      ),
    );
    expect(await (await post({ poId: "PO-008", version: 1 })).json()).toMatchObject({ saved: false });
  });

  it("reports the draft as unavailable when no key is configured", async () => {
    delete process.env.GEMINI_API_KEY;
    const response = await post({ poId: "PO-008", version: 1 });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "draft_unavailable",
      message: "No Gemini API key is set on the server.",
    });
  });

  it("reports the draft as unavailable when the provider fails", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const response = await post({ poId: "PO-008", version: 1 });
    expect(response.status).toBe(502);
    expect((await response.json()).error).toBe("draft_unavailable");
  });

  it("refuses POs that are eligible for auto-clear", async () => {
    const response = await post({ poId: "PO-001", version: 1 });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("not_needed");
  });

  it("refuses unknown orders and malformed requests", async () => {
    expect((await post({ poId: "PO-404", version: 1 })).status).toBe(404);
    expect((await post({ poId: "PO-009", version: 3 })).status).toBe(404);
    expect((await post({ poId: "DROP TABLE", version: 1 })).status).toBe(400);
    expect((await post({ poId: "PO-008", version: "1" })).status).toBe(400);
    expect((await post({ poId: "PO-008", version: 1, fresh: "yes" })).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
  });
});
