import { useRef, type ReactNode } from "react";
import { QUOTE } from "@/fixtures/orders";
import { formatConfidence } from "@/logic/format";
import {
  ACTIVE_RULE,
  isLowConfidence,
  LOW_PRICE_CONFIDENCE,
  RECOMMENDATION_LABEL,
  type FieldCheck,
  type RuleDecision,
} from "@/logic/rules";
import type { PoVersion } from "@/logic/types";
import type { ApprovalOutcome, QueueEntry } from "@/logic/versions";
import { Button } from "./Button";
import { ArrowMark, EqualMark, NotEqualMark, TickMark } from "./marks";

interface ReviewPanelProps {
  /** The version the reviewer opened. Stays put when new versions arrive. */
  po: PoVersion;
  /** The live queue entry for this PO. */
  entry: QueueEntry;
  approval: ApprovalOutcome | null;
  onApprove: () => void;
  onOpenCurrent: () => void;
  /** Extra actions for the action row, such as drafting a follow-up. */
  actions?: ReactNode;
  children?: ReactNode;
}

export function ReviewPanel({ po, entry, approval, onApprove, onOpenCurrent, actions, children }: ReviewPanelProps) {
  const decision = ACTIVE_RULE.decide(po, QUOTE);
  const newerVersion = entry.current.version !== po.version ? entry.current.version : null;
  const approvedThisVersion = entry.status === "approved" && entry.approvedVersion === po.version;
  const headingRef = useRef<HTMLHeadingElement>(null);

  function openCurrent() {
    onOpenCurrent();
    // The button that was used goes away with the notice, so focus moves to
    // the PO heading instead of being dropped on the page.
    headingRef.current?.focus();
  }

  return (
    <section aria-labelledby="review-heading" className="rounded-lg border border-rule bg-sheet">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-rule px-4 py-5 sm:px-6">
        <div>
          <h2
            id="review-heading"
            ref={headingRef}
            tabIndex={-1}
            className="flex flex-wrap items-center gap-3 rounded-sm text-2xl font-bold tabular-nums"
          >
            {po.poId}
            <span className="rounded-md bg-pen px-2 py-0.5 text-sm font-semibold text-white">Version {po.version}</span>
          </h2>
          <p className="mt-1.5 text-sm text-ink-soft">
            {po.source === "scan" ? "Scanned order" : "Digital order"}. Price confidence{" "}
            <span className="font-semibold text-ink tabular-nums">{formatConfidence(po.priceConfidence)}</span>
            {isLowConfidence(po) && (
              <span className="font-semibold text-ochre"> (low, below {formatConfidence(LOW_PRICE_CONFIDENCE)})</span>
            )}
            .
          </p>
        </div>
        <div className="text-sm sm:text-right">
          <StatusLine entry={entry} viewedVersion={po.version} />
          {newerVersion !== null && (
            <p className="mt-1 font-semibold text-ochre">v{newerVersion} has arrived since you opened this</p>
          )}
        </div>
      </header>

      <ComparisonLedger checks={decision.checks} version={po.version} />
      <RecommendationBlock decision={decision} />

      <div className="flex flex-wrap items-center gap-3 px-4 pb-6 sm:px-6">
        {approvedThisVersion ? (
          <p className="inline-flex items-center gap-2 font-semibold text-tick">
            <TickMark /> Approved v{po.version}
          </p>
        ) : (
          <Button variant="primary" onClick={onApprove}>
            Approve v{po.version}
          </Button>
        )}
        {actions}
      </div>

      <ApprovalNotice approval={approval} onOpenCurrent={openCurrent} />
      {children}
    </section>
  );
}

function StatusLine({ entry, viewedVersion }: { entry: QueueEntry; viewedVersion: number }) {
  if (entry.status === "approved") {
    return <p className="font-semibold text-tick">Approved v{entry.approvedVersion}</p>;
  }
  if (entry.status === "in_review") {
    const reopened = entry.approvedVersion !== null && entry.approvedVersion < entry.current.version;
    return (
      <p className="font-semibold text-pen">
        In manual review
        {reopened && viewedVersion === entry.current.version && (
          <span className="block font-normal text-ink-soft">v{entry.approvedVersion} was approved before this correction</span>
        )}
      </p>
    );
  }
  return <p className="text-ink-faint">Not approved yet</p>;
}

function ComparisonLedger({ checks, version }: { checks: FieldCheck[]; version: number }) {
  // Laid out as an equation, order value = quote value, so the mark between
  // them is the thing the eye lands on.
  return (
    <div className="overflow-x-auto px-4 pt-4 pb-5 sm:px-6">
      <table className="w-full min-w-[19rem] table-fixed border-collapse">
        <caption className="sr-only">Version {version} of this order compared with the approved quote</caption>
        <colgroup>
          <col className="w-24 sm:w-32" />
          <col />
          <col className="w-12 sm:w-20" />
          <col />
        </colgroup>
        <thead>
          <tr className="text-sm text-ink-faint">
            <th scope="col" className="pb-2 font-normal">
              <span className="sr-only">Field</span>
            </th>
            <th scope="col" className="pb-2 text-right font-normal">
              This order, v{version}
            </th>
            <th scope="col" className="pb-2">
              <span className="sr-only">Result</span>
            </th>
            <th scope="col" className="pb-2 text-left font-normal">
              Approved quote
            </th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.field} className={`border-t border-rule ${check.matches ? "" : "bg-red-wash"}`}>
              <th scope="row" className="py-3 pr-2 pl-2 text-left align-middle font-semibold">
                {check.label}
                {check.field === "unitPrice" && (
                  <span className="block text-xs font-normal text-ink-faint">as extracted</span>
                )}
              </th>
              <td
                className={`py-3 text-right text-[1.375rem] leading-tight font-semibold tabular-nums sm:text-[1.75rem] ${
                  check.matches ? "text-ink" : "text-red"
                }`}
              >
                {check.po}
              </td>
              <td className={`py-3 text-center text-[1.375rem] sm:text-[1.75rem] ${check.matches ? "text-tick" : "text-red"}`}>
                <span className="inline-flex align-middle">{check.matches ? <EqualMark /> : <NotEqualMark />}</span>
                <span className="sr-only">{check.matches ? "matches" : "does not match"}</span>
              </td>
              <td className="py-3 text-left text-[1.375rem] leading-tight font-semibold text-ink-soft tabular-nums sm:text-[1.75rem]">
                {check.quote}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RecommendationBlock({ decision }: { decision: RuleDecision }) {
  const eligible = decision.recommendation === "eligible";
  return (
    <div
      className={`mx-4 sm:mx-6 mb-5 border-l-4 px-4 py-3 ${
        eligible ? "border-tick bg-tick-wash" : "border-ochre bg-ochre-wash"
      }`}
    >
      <p className="text-sm text-ink-soft">
        {ACTIVE_RULE.label} recommendation{" "}
        <span className="text-ink-faint">({ACTIVE_RULE.name.toLowerCase()})</span>
      </p>
      <p className={`text-xl font-bold ${eligible ? "text-tick" : "text-ochre"}`}>
        {RECOMMENDATION_LABEL[decision.recommendation]}
      </p>
      <h3 className="mt-2 text-sm font-semibold">{decision.reasons.length > 1 ? "Reasons" : "Reason"}</h3>
      <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
        {decision.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  );
}

function ApprovalNotice({
  approval,
  onOpenCurrent,
}: {
  approval: ApprovalOutcome | null;
  onOpenCurrent: () => void;
}) {
  if (!approval) return null;

  if (approval.kind === "blocked") {
    return (
      <div role="alert" className="notice-in mx-4 sm:mx-6 mb-6 rounded-md border border-red bg-red-wash px-5 py-4">
        <p className="text-lg font-bold text-red">
          Approval blocked: {approval.poId} is now on v{approval.currentVersion}
        </p>
        <p className="mt-1 max-w-prose">
          You were reviewing v{approval.viewedVersion}. The buyer sent a correction while it was open, so approving
          v{approval.viewedVersion} would accept an order that has been replaced.
        </p>
        <h3 className="mt-3 text-sm font-semibold">
          What changed from v{approval.viewedVersion} to v{approval.currentVersion}
        </h3>
        {approval.changes.length > 0 ? (
          <table className="mt-1">
            <tbody>
              {approval.changes.map((change) => (
                <tr key={change.field}>
                  <th scope="row" className="py-0.5 pr-5 text-left font-normal text-ink-soft">
                    {change.label}
                  </th>
                  <td className="py-0.5 text-lg font-semibold tabular-nums">{change.from}</td>
                  <td className="px-2 py-0.5 text-ink-soft">
                    <ArrowMark />
                    <span className="sr-only">changed to</span>
                  </td>
                  <td className="py-0.5 text-lg font-semibold text-red tabular-nums">{change.to}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-1 text-sm">The values are the same; only the version number changed.</p>
        )}
        <Button variant="primary" className="mt-4" onClick={onOpenCurrent}>
          Open v{approval.currentVersion}
        </Button>
      </div>
    );
  }

  if (approval.kind === "approved") {
    return (
      <p role="status" className="notice-in mx-4 sm:mx-6 -mt-2 mb-6 text-sm text-ink-soft">
        {approval.poId} v{approval.version} is approved. A newer version would send it back to manual review.
      </p>
    );
  }

  if (approval.kind === "already_approved") {
    return (
      <p role="status" className="mx-4 sm:mx-6 -mt-2 mb-6 text-sm text-ink-soft">
        {approval.poId} v{approval.version} was already approved.
      </p>
    );
  }

  return (
    <p role="alert" className="mx-4 sm:mx-6 mb-6 text-sm text-red">
      {approval.poId} is not in the queue.
    </p>
  );
}
