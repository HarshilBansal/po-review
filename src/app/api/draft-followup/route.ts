import { findPoVersion, QUOTE } from "@/fixtures/orders";
import { ACTIVE_RULE } from "@/logic/rules";
import { draftFollowUp } from "@/server/followup";

// POST /api/draft-followup  { "poId": "PO-008", "version": 1 }
// 200 { note, model } or an error status with { error, message }.
//
// The server looks the PO up in its own fixtures instead of trusting fields
// sent by the browser, so this endpoint can only ever draft notes for known
// orders and can't be used as a general-purpose proxy to the LLM.

export const maxDuration = 30;

function failure(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status, headers: { "Cache-Control": "no-store" } });
}

function parseRequest(body: unknown): { poId: string; version: number } | null {
  if (typeof body !== "object" || body === null) return null;
  const { poId, version } = body as Record<string, unknown>;
  if (typeof poId !== "string" || !/^PO-\d{3,6}$/.test(poId)) return null;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || version > 999) return null;
  return { poId, version };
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
    return failure(400, "bad_request", "poId must look like PO-008 and version must be a whole number from 1.");
  }

  const po = findPoVersion(parsed.poId, parsed.version);
  if (!po) return failure(404, "not_found", `${parsed.poId} v${parsed.version} is not a known order.`);

  if (ACTIVE_RULE.decide(po, QUOTE).recommendation !== "needs_review") {
    return failure(409, "not_needed", `${po.poId} v${po.version} is eligible for auto-clear, so it needs no follow-up.`);
  }

  const result = await draftFollowUp(po, QUOTE, ACTIVE_RULE);
  if (!result.ok) return failure(result.status, "draft_unavailable", result.message);

  return Response.json({ note: result.note, model: result.model }, { headers: { "Cache-Control": "no-store" } });
}
