import { formatInr } from "./format";
import type { PoVersion, Quote } from "./types";

export type Recommendation = "eligible" | "needs_review";

export const RECOMMENDATION_LABEL: Record<Recommendation, string> = {
  eligible: "Eligible for auto-clear",
  needs_review: "Needs review",
};

export type ComparedField = "sku" | "quantity" | "unitPrice";

/** One field of the PO set against the quote, with display values. */
export interface FieldCheck {
  field: ComparedField;
  label: string;
  po: string;
  quote: string;
  matches: boolean;
}

export type RuleId = "exact-match" | "exact-match-digital";

export interface RuleDecision {
  ruleId: RuleId;
  recommendation: Recommendation;
  /** Plain-language reasons, most important first. */
  reasons: string[];
  checks: FieldCheck[];
}

/**
 * A clearance rule sees only the PO version and the quote. It never sees the
 * verified outcome, which exists only to score rules after the fact.
 */
export interface ClearanceRule {
  id: RuleId;
  /** Short handle shown in the UI, e.g. "Rule A". */
  label: string;
  name: string;
  /** When the rule auto-clears, in one sentence. */
  summary: string;
  decide(po: PoVersion, quote: Quote): RuleDecision;
}

/** Below this, the extracted unit price counts as low confidence. */
export const LOW_PRICE_CONFIDENCE = 0.9;

export function isLowConfidence(po: PoVersion): boolean {
  return po.priceConfidence < LOW_PRICE_CONFIDENCE;
}

export function compareWithQuote(po: PoVersion, quote: Quote): FieldCheck[] {
  return [
    {
      field: "sku",
      label: "SKU",
      po: po.sku,
      quote: quote.sku,
      matches: po.sku === quote.sku,
    },
    {
      field: "quantity",
      label: "Quantity",
      po: String(po.quantity),
      quote: String(quote.quantity),
      matches: po.quantity === quote.quantity,
    },
    {
      field: "unitPrice",
      label: "Unit price",
      po: formatInr(po.unitPrice),
      quote: formatInr(quote.unitPrice),
      matches: po.unitPrice === quote.unitPrice,
    },
  ];
}

function mismatchReasons(checks: FieldCheck[]): string[] {
  return checks
    .filter((check) => !check.matches)
    .map((check) => `${check.label} is ${check.po}, but the quote has ${check.quote}.`);
}

export const SCAN_REASON =
  "Scanned order. Values read from a scan can be wrong even when the extractor reports high confidence, so a person checks them against the original.";

/** Rule A: auto-clear when SKU, quantity and unit price all equal the quote. */
export const exactMatchRule: ClearanceRule = {
  id: "exact-match",
  label: "Rule A",
  name: "Exact match",
  summary: "Auto-clears when SKU, quantity and unit price all equal the quote.",
  decide(po, quote) {
    const checks = compareWithQuote(po, quote);
    const mismatches = mismatchReasons(checks);
    if (mismatches.length === 0) {
      return {
        ruleId: "exact-match",
        recommendation: "eligible",
        reasons: ["SKU, quantity and unit price all match the quote."],
        checks,
      };
    }
    return { ruleId: "exact-match", recommendation: "needs_review", reasons: mismatches, checks };
  },
};

/** Rule B: Rule A, and the order must have arrived digitally. Scans always go to a person. */
export const exactMatchDigitalRule: ClearanceRule = {
  id: "exact-match-digital",
  label: "Rule B",
  name: "Exact match, digital orders only",
  summary: "Auto-clears digital orders whose SKU, quantity and unit price all equal the quote. Scans always go to a person.",
  decide(po, quote) {
    const checks = compareWithQuote(po, quote);
    const reasons = mismatchReasons(checks);
    if (po.source === "scan") reasons.push(SCAN_REASON);
    if (reasons.length === 0) {
      return {
        ruleId: "exact-match-digital",
        recommendation: "eligible",
        reasons: ["Digital order, and SKU, quantity and unit price all match the quote."],
        checks,
      };
    }
    return { ruleId: "exact-match-digital", recommendation: "needs_review", reasons, checks };
  },
};

export const RULES: readonly ClearanceRule[] = [exactMatchRule, exactMatchDigitalRule];

/**
 * The rule the queue uses. Rule B is the only rule with no incorrect clears on
 * PO-001 to PO-008; see the rule comparison in the UI and README.
 */
export const ACTIVE_RULE: ClearanceRule = exactMatchDigitalRule;
