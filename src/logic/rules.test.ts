import { describe, expect, it } from "vitest";
import { PO_009, QUOTE, SAMPLE_ORDERS } from "@/fixtures/orders";
import {
  ACTIVE_RULE,
  compareWithQuote,
  exactMatchDigitalRule,
  exactMatchRule,
  isLowConfidence,
  SCAN_REASON,
} from "./rules";

function order(poId: string) {
  const po = SAMPLE_ORDERS.find((candidate) => candidate.poId === poId);
  if (!po) throw new Error(`missing ${poId}`);
  return po;
}

function recommendations(rule: typeof exactMatchRule) {
  return Object.fromEntries(SAMPLE_ORDERS.map((po) => [po.poId, rule.decide(po, QUOTE).recommendation]));
}

describe("compareWithQuote", () => {
  it("lines up SKU, quantity and unit price with display values", () => {
    expect(compareWithQuote(order("PO-002"), QUOTE)).toEqual([
      { field: "sku", label: "SKU", po: "A100", quote: "A100", matches: true },
      { field: "quantity", label: "Quantity", po: "10", quote: "10", matches: true },
      { field: "unitPrice", label: "Unit price", po: "₹1,350", quote: "₹1,300", matches: false },
    ]);
  });
});

describe("Rule A: exact match", () => {
  it("auto-clears exactly the POs whose three fields equal the quote", () => {
    expect(recommendations(exactMatchRule)).toEqual({
      "PO-001": "eligible",
      "PO-002": "needs_review",
      "PO-003": "needs_review",
      "PO-004": "needs_review",
      "PO-005": "eligible",
      "PO-006": "eligible",
      "PO-007": "eligible",
      "PO-008": "needs_review",
    });
  });

  it("explains each mismatch in plain words", () => {
    expect(exactMatchRule.decide(order("PO-002"), QUOTE).reasons).toEqual([
      "Unit price is ₹1,350, but the quote has ₹1,300.",
    ]);
    expect(exactMatchRule.decide(order("PO-003"), QUOTE).reasons).toEqual([
      "Quantity is 12, but the quote has 10.",
    ]);
    expect(exactMatchRule.decide(order("PO-004"), QUOTE).reasons).toEqual([
      "SKU is B200, but the quote has A100.",
    ]);
  });

  it("gives a reason when it clears", () => {
    expect(exactMatchRule.decide(order("PO-001"), QUOTE).reasons).toEqual([
      "SKU, quantity and unit price all match the quote.",
    ]);
  });
});

describe("Rule B: exact match, digital orders only", () => {
  it("auto-clears only digital exact matches", () => {
    expect(recommendations(exactMatchDigitalRule)).toEqual({
      "PO-001": "eligible",
      "PO-002": "needs_review",
      "PO-003": "needs_review",
      "PO-004": "needs_review",
      "PO-005": "needs_review",
      "PO-006": "needs_review",
      "PO-007": "needs_review",
      "PO-008": "needs_review",
    });
  });

  it("sends a matching scan to review because it is a scan", () => {
    expect(exactMatchDigitalRule.decide(order("PO-006"), QUOTE).reasons).toEqual([SCAN_REASON]);
  });

  it("lists field mismatches before the scan reason", () => {
    expect(exactMatchDigitalRule.decide(order("PO-008"), QUOTE).reasons).toEqual([
      "Unit price is ₹1,800, but the quote has ₹1,300.",
      SCAN_REASON,
    ]);
  });

  it("is the rule the queue uses", () => {
    expect(ACTIVE_RULE).toBe(exactMatchDigitalRule);
  });
});

describe("PO-009 versions", () => {
  it("v1 is eligible and v2 needs review for the quantity change", () => {
    expect(ACTIVE_RULE.decide(PO_009.v1, QUOTE).recommendation).toBe("eligible");
    const v2 = ACTIVE_RULE.decide(PO_009.v2, QUOTE);
    expect(v2.recommendation).toBe("needs_review");
    expect(v2.reasons).toEqual(["Quantity is 12, but the quote has 10."]);
  });
});

describe("isLowConfidence", () => {
  it("flags the two low-confidence scans only", () => {
    expect(SAMPLE_ORDERS.filter(isLowConfidence).map((po) => po.poId)).toEqual(["PO-007", "PO-008"]);
  });
});
