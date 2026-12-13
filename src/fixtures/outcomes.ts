import outcomesFile from "@data/verified-outcomes.json";
import type { LabeledPo, VerifiedOutcome } from "@/logic/types";
import { SAMPLE_ORDERS } from "./orders";

// Verified outcomes live apart from the orders on purpose: only scoring code
// imports this module. The queue, the rules and the follow-up endpoint don't.

export interface VerifiedRecord {
  outcome: VerifiedOutcome;
  note?: string;
}

function toRecord(raw: { poId: string; outcome: string; note?: string }): [string, VerifiedRecord] {
  if (raw.outcome !== "clear" && raw.outcome !== "review") {
    throw new Error(`Invalid fixture in data/: ${raw.poId} outcome must be "clear" or "review"`);
  }
  return [raw.poId, { outcome: raw.outcome, ...(raw.note ? { note: raw.note } : {}) }];
}

export const VERIFIED: ReadonlyMap<string, VerifiedRecord> = new Map(outcomesFile.outcomes.map(toRecord));

/** PO-001 to PO-008 (v1) with their verified outcomes, for scoring. */
export const SCORING_SAMPLE: readonly LabeledPo[] = SAMPLE_ORDERS.map((po) => {
  const record = VERIFIED.get(po.poId);
  if (!record) throw new Error(`Invalid fixture in data/: no verified outcome for ${po.poId}`);
  return { po, verified: record.outcome };
});
