import { QUOTE } from "@/fixtures/orders";
import { SCORING_SAMPLE } from "@/fixtures/outcomes";
import { scoreRule, type RuleScore, type ScoredPo } from "@/logic/evaluation";
import { describeRatio, formatConfidence, type Ratio } from "@/logic/format";
import { ACTIVE_RULE, RULES } from "@/logic/rules";
import { CrossMark } from "./marks";

// Scored once: the sample and the rules are fixed.
const SCORES: { rule: (typeof RULES)[number]; score: RuleScore }[] = RULES.map((rule) => ({
  rule,
  score: scoreRule(rule, SCORING_SAMPLE, QUOTE),
}));

const SCAN_COUNT = SCORING_SAMPLE.filter(({ po }) => po.source === "scan").length;

const METRICS: { group: string; rows: { label: string; pick: (score: RuleScore) => Ratio; emptyNote: string }[] }[] = [
  {
    group: `All ${SCORING_SAMPLE.length} orders`,
    rows: [
      { label: "Auto-clears / total", pick: (s) => s.overall.autoClears, emptyNote: "No orders" },
      { label: "Incorrect clears / auto-clears", pick: (s) => s.overall.incorrectClears, emptyNote: "No auto-clears" },
    ],
  },
  {
    group: `Scans (${SCAN_COUNT} orders)`,
    rows: [
      { label: "Auto-clears / total", pick: (s) => s.scans.autoClears, emptyNote: "No scans" },
      { label: "Incorrect clears / auto-clears", pick: (s) => s.scans.incorrectClears, emptyNote: "No auto-clears" },
    ],
  },
];

function RatioCell({ ratio, emptyNote, active }: { ratio: Ratio; emptyNote: string; active: boolean }) {
  const parts = describeRatio(ratio);
  return (
    <td className={`px-3 py-2 align-top tabular-nums ${active ? "bg-pen-wash" : ""}`}>
      {parts ? (
        <span className="whitespace-nowrap">
          <span className="text-base font-bold">{parts.fraction}</span>{" "}
          <span className="text-ink-soft">{parts.percent}</span>
        </span>
      ) : (
        <>
          <span className="block text-base font-bold text-ink-soft">N/A</span>
          <span className="block text-xs text-ink-faint">{emptyNote}</span>
        </>
      )}
    </td>
  );
}

function DecisionCell({ row }: { row: ScoredPo }) {
  if (row.recommendation === "needs_review") return <td className="px-2 py-1.5 text-ochre">Review</td>;
  if (row.incorrectClear) {
    return (
      <td className="px-2 py-1.5 font-semibold text-red">
        <span className="inline-flex items-center gap-1">
          Clear <CrossMark />
        </span>
        <span className="sr-only"> (incorrect)</span>
      </td>
    );
  }
  return <td className="px-2 py-1.5 text-tick">Clear</td>;
}

export function RuleComparison() {
  // score.rows follows the order of SCORING_SAMPLE.
  const rowsByPo = SCORING_SAMPLE.map(({ po, verified }, index) => ({
    po,
    verified,
    decisions: SCORES.map(({ score }) => score.rows[index]),
  }));

  return (
    <section id="rules" aria-labelledby="rules-heading" className="rounded-lg border border-rule bg-sheet">
      <div className="px-5 pt-4">
        <h2 id="rules-heading" className="text-base font-bold">
          Auto-clear rules compared
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          Both rules run on PO-001 to PO-008 (v1). A clear is incorrect when a person later found the order needed
          review.
        </p>
      </div>

      <table className="mt-3 w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col />
          <col className="w-[8.5rem]" />
          <col className="w-[8.5rem]" />
        </colgroup>
        <thead>
          <tr>
            <td className="px-5" />
            {SCORES.map(({ rule }) => {
              const active = rule.id === ACTIVE_RULE.id;
              return (
                <th
                  key={rule.id}
                  scope="col"
                  className={`px-3 pt-2 pb-2 text-left align-bottom ${active ? "rounded-t-md bg-pen-wash" : ""}`}
                >
                  {active && (
                    <span className="mb-1 inline-block rounded bg-pen px-1.5 py-px text-xs font-semibold text-white">
                      In use
                    </span>
                  )}
                  <span className={`block font-bold ${active ? "text-pen" : ""}`}>{rule.label}</span>
                  <span className="block font-normal text-ink-soft">{rule.name}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        {METRICS.map((group) => (
          <tbody key={group.group} className="border-t border-rule">
            <tr>
              <th colSpan={3} scope="colgroup" className="px-5 pt-3 pb-1 text-left font-semibold">
                {group.group}
              </th>
            </tr>
            {group.rows.map((metric) => (
              <tr key={metric.label}>
                <th scope="row" className="py-2 pr-2 pl-5 text-left align-top font-normal text-ink-soft">
                  {metric.label}
                </th>
                {SCORES.map(({ rule, score }) => (
                  <RatioCell
                    key={rule.id}
                    ratio={metric.pick(score)}
                    emptyNote={metric.emptyNote}
                    active={rule.id === ACTIVE_RULE.id}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <div className="space-y-2 border-t border-rule px-5 py-4 text-sm">
        <p>
          <strong>Rule B is in use</strong> because it is the only rule with no incorrect clears. Rule A clears PO-006,
          a scan read as ₹1,300 at 0.98 confidence whose real price was ₹1,800. The cost is fewer auto-clears: 1 of
          8, since every scan now goes to a person.
        </p>
        <p className="text-ink-soft">
          A confidence threshold would not help on this data: the wrong scan reported 0.98, and a correct scan
          (PO-007) reported 0.62.
        </p>
      </div>

      <details className="border-t border-rule px-5 py-3">
        <summary className="text-sm font-semibold">Decision for each order</summary>
        <table className="mt-2 w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="text-left text-ink-faint">
              <th scope="col" className="py-1.5 pr-2 font-normal">Order</th>
              <th scope="col" className="px-2 py-1.5 font-normal">Source</th>
              <th scope="col" className="px-2 py-1.5 font-normal">Price conf.</th>
              {SCORES.map(({ rule }) => (
                <th key={rule.id} scope="col" className="px-2 py-1.5 font-normal">
                  {rule.label}
                </th>
              ))}
              <th scope="col" className="px-2 py-1.5 font-normal">Verified</th>
            </tr>
          </thead>
          <tbody>
            {rowsByPo.map(({ po, verified, decisions }) => (
              <tr key={po.poId} className="border-t border-rule">
                <th scope="row" className="py-1.5 pr-2 text-left font-semibold">
                  {po.poId}
                </th>
                <td className="px-2 py-1.5">{po.source === "scan" ? "Scan" : "Digital"}</td>
                <td className="px-2 py-1.5">{formatConfidence(po.priceConfidence)}</td>
                {decisions.map((row, index) => (
                  <DecisionCell key={SCORES[index].rule.id} row={row} />
                ))}
                <td className="px-2 py-1.5">{verified === "clear" ? "Clear" : "Review"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-soft">
          <span className="inline-flex items-center gap-1 font-semibold text-red">
            Clear <CrossMark />
          </span>
          marks an incorrect clear.
        </p>
      </details>
    </section>
  );
}

