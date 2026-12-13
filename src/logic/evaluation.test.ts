import { describe, expect, it } from "vitest";
import { QUOTE } from "@/fixtures/orders";
import { SCORING_SAMPLE } from "@/fixtures/outcomes";
import { scoreRule, type LabeledPo } from "./evaluation";
import { formatPercent, formatRatio } from "./format";
import { exactMatchDigitalRule, exactMatchRule, type ClearanceRule } from "./rules";

describe("scoring Rule A (exact match) on PO-001 to PO-008", () => {
  const score = scoreRule(exactMatchRule, SCORING_SAMPLE, QUOTE);

  it("auto-clears 4 of 8 overall, and 1 of those 4 is incorrect", () => {
    expect(score.overall.autoClears).toEqual({ numerator: 4, denominator: 8 });
    expect(score.overall.incorrectClears).toEqual({ numerator: 1, denominator: 4 });
  });

  it("auto-clears 3 of 4 scans, and 1 of those 3 is incorrect", () => {
    expect(score.scans.autoClears).toEqual({ numerator: 3, denominator: 4 });
    expect(score.scans.incorrectClears).toEqual({ numerator: 1, denominator: 3 });
  });

  it("marks PO-006 as the incorrect clear", () => {
    expect(score.rows.filter((row) => row.incorrectClear).map((row) => row.poId)).toEqual(["PO-006"]);
  });
});

describe("scoring Rule B (exact match, digital only) on PO-001 to PO-008", () => {
  const score = scoreRule(exactMatchDigitalRule, SCORING_SAMPLE, QUOTE);

  it("auto-clears 1 of 8 overall with no incorrect clears", () => {
    expect(score.overall.autoClears).toEqual({ numerator: 1, denominator: 8 });
    expect(score.overall.incorrectClears).toEqual({ numerator: 0, denominator: 1 });
  });

  it("auto-clears no scans, so the scan incorrect-clear rate is N/A", () => {
    expect(score.scans.autoClears).toEqual({ numerator: 0, denominator: 4 });
    expect(score.scans.incorrectClears).toEqual({ numerator: 0, denominator: 0 });
    expect(formatRatio(score.scans.incorrectClears)).toBe("N/A");
  });
});

describe("the alternative that was rejected: exact match plus price confidence >= 0.9", () => {
  const withConfidence: ClearanceRule = {
    ...exactMatchRule,
    decide(po, quote) {
      const decision = exactMatchRule.decide(po, quote);
      return po.priceConfidence >= 0.9 ? decision : { ...decision, recommendation: "needs_review" };
    },
  };
  const score = scoreRule(withConfidence, SCORING_SAMPLE, QUOTE);

  it("clears fewer orders than Rule A and still clears PO-006", () => {
    expect(score.overall.autoClears).toEqual({ numerator: 3, denominator: 8 });
    expect(score.overall.incorrectClears).toEqual({ numerator: 1, denominator: 3 });
    expect(score.rows.filter((row) => row.incorrectClear).map((row) => row.poId)).toEqual(["PO-006"]);
  });
});

describe("verified outcomes are used only to score", () => {
  it("does not change any rule decision when the outcomes change", () => {
    const flipped: LabeledPo[] = SCORING_SAMPLE.map(({ po, verified }) => ({
      po,
      verified: verified === "clear" ? "review" : "clear",
    }));
    for (const rule of [exactMatchRule, exactMatchDigitalRule]) {
      const original = scoreRule(rule, SCORING_SAMPLE, QUOTE).rows.map((row) => row.recommendation);
      const withFlipped = scoreRule(rule, flipped, QUOTE).rows.map((row) => row.recommendation);
      expect(withFlipped).toEqual(original);
    }
  });
});

describe("ratio formatting", () => {
  it("shows the fraction and a percentage", () => {
    expect(formatRatio({ numerator: 4, denominator: 8 })).toBe("4/8 (50%)");
    expect(formatRatio({ numerator: 1, denominator: 3 })).toBe("1/3 (33.3%)");
    expect(formatRatio({ numerator: 1, denominator: 8 })).toBe("1/8 (12.5%)");
    expect(formatRatio({ numerator: 0, denominator: 4 })).toBe("0/4 (0%)");
  });

  it("uses N/A for a zero denominator", () => {
    expect(formatRatio({ numerator: 0, denominator: 0 })).toBe("N/A");
  });

  it("rounds to one decimal place", () => {
    expect(formatPercent(2 / 3)).toBe("66.7%");
    expect(formatPercent(1)).toBe("100%");
  });
});
