import { findPoVersion, QUOTE } from "@/fixtures/orders";
import { ACTIVE_RULE } from "@/logic/rules";
import { findSavedDraft, saveDraft } from "@/server/draft-cache";
import { draftFollowUp } from "@/server/followup";

// POST /api/draft-followup  { "poId": "PO-008", "version": 1, "fresh": false }
// 200 { note, model, saved } or an error status with { error, message }.
//
// The server looks the PO up in its own fixtures instead of trusting fields
// sent by the browser, so this endpoint only drafts notes for known orders and
// can't be used as a general-purpose proxy to the LLM. Without `fresh`, a
// draft already written for the same PO version is returned from memory.

export const maxDuration = 30;

function failure(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

function success(note: string, model: string, saved: boolean): Response {
  return Response.json({ note, model, saved }, { headers: { "Cache-Control": "no-store" } });
}

function parseRequest(body: unknown): { poId: string; version: number; fresh: boolean } | null {
  if (typeof body !== "object" || body === null) return null;
  const { poId, version, fresh } = body as Record<string, unknown>;
  if (typeof poId !== "string" || !/^PO-\d{3,6}$/.test(poId)) return null;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 999) return null;
  if (fresh !== undefined && typeof fresh !== "boolean") return null;
  return { poId, version, fresh: fresh === true };
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return failure(400, "bad_request", "Send a JSON body with poId and version.");
  }

  const parsed = parseRequest(body);
  if (!parsed) {
    return failure(
      400,
      "bad_request",
      "poId must look like PO-008, version must be a whole number from 1, and fresh, if sent, must be true or false.",
    );
  }

  const po = findPoVersion(parsed.poId, parsed.version);
  if (!po) return failure(404, "not_found", `${parsed.poId} v${parsed.version} is not a known order.`);

  if (ACTIVE_RULE.decide(po, QUOTE).recommendation !== "needs_review") {
    return failure(409, "not_needed", `${po.poId} v${po.version} is eligible for auto-clear, so it needs no follow-up.`);
  }

  const key = `${po.poId}@v${po.version}`;
  if (!parsed.fresh) {
    const saved = findSavedDraft(key);
    if (saved) return success(saved.note, saved.model, true);
  }

  const result = await draftFollowUp(po, QUOTE, ACTIVE_RULE);
  if (!result.ok) return failure(result.status, "draft_unavailable", result.message);

  saveDraft(key, { note: result.note, model: result.model });
  return success(result.note, result.model, false);
}
