import type { Ratio } from "./format";
import type { ClearanceRule, Recommendation, RuleId } from "./rules";
import type { LabeledPo, Quote, Source, VerifiedOutcome } from "./types";

export type { LabeledPo };

export interface ScoredPo {
  poId: string;
  source: Source;
  priceConfidence: number;
  recommendation: Recommendation;
  verified: VerifiedOutcome;
  /** The rule auto-cleared it, but a person found it needed review. */
  incorrectClear: boolean;
}

export interface SegmentScore {
  total: number;
  /** Auto-clears / total POs in the segment. */
  autoClears: Ratio;
  /** Incorrect clears / auto-clears. Zero auto-clears gives a zero denominator (N/A). */
  incorrectClears: Ratio;
}

export interface RuleScore {
  ruleId: RuleId;
  overall: SegmentScore;
  scans: SegmentScore;
  rows: ScoredPo[];
}

/**
 * Runs a rule over a labeled sample and scores it. The rule decides from the PO
 * and the quote only; the verified outcome is used afterwards, to score.
 */
export function scoreRule(rule: ClearanceRule, sample: readonly LabeledPo[], quote: Quote): RuleScore {
  const rows: ScoredPo[] = sample.map(({ po, verified }) => {
    const { recommendation } = rule.decide(po, quote);
    return {
      poId: po.poId,
      source: po.source,
      priceConfidence: po.priceConfidence,
      recommendation,
      verified,
      incorrectClear: recommendation === "eligible" && verified === "review",
    };
  });

  return {
    ruleId: rule.id,
    overall: scoreSegment(rows),
    scans: scoreSegment(rows.filter((row) => row.source === "scan")),
    rows,
  };
}

function scoreSegment(rows: readonly ScoredPo[]): SegmentScore {
  const autoCleared = rows.filter((row) => row.recommendation === "eligible");
  const incorrect = autoCleared.filter((row) => row.incorrectClear);
  return {
    total: rows.length,
    autoClears: { numerator: autoCleared.length, denominator: rows.length },
    incorrectClears: { numerator: incorrect.length, denominator: autoCleared.length },
  };
}
