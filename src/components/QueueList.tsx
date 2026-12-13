import { QUOTE } from "@/fixtures/orders";
import { ACTIVE_RULE, RECOMMENDATION_LABEL, type Recommendation } from "@/logic/rules";
import type { QueueEntry } from "@/logic/versions";

export function statusLabel(entry: QueueEntry): string | null {
  if (entry.status === "approved") return `Approved v${entry.approvedVersion}`;
  if (entry.status === "in_review") return "In manual review";
  return null;
}

export function RecommendationText({ recommendation }: { recommendation: Recommendation }) {
  const eligible = recommendation === "eligible";
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${eligible ? "text-tick" : "text-ochre"}`}>
      <span
        aria-hidden="true"
        className={`inline-block size-2 ${eligible ? "rounded-full bg-tick" : "rotate-45 bg-ochre"}`}
      />
      {RECOMMENDATION_LABEL[recommendation]}
    </span>
  );
}

export function QueueList({
  entries,
  openPoId,
  onOpen,
}: {
  entries: QueueEntry[];
  openPoId: string | null;
  onOpen: (poId: string) => void;
}) {
  return (
    <section aria-labelledby="queue-heading" className="overflow-hidden rounded-lg border border-rule bg-sheet">
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="queue-heading" className="text-base font-bold">
            Queue
          </h2>
          <p className="text-sm text-ink-faint">{entries.length} orders</p>
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          Recommendations from {ACTIVE_RULE.label}, {ACTIVE_RULE.name.toLowerCase()}.
        </p>
      </div>
      <ul>
        {entries.map((entry) => {
          const recommendation = ACTIVE_RULE.decide(entry.current, QUOTE).recommendation;
          const isOpen = entry.poId === openPoId;
          const corrected = entry.history.length > 1;
          const status = statusLabel(entry);
          const source = entry.current.source === "scan" ? "Scan" : "Digital";
          // One punctuated name for screen readers, instead of the run-together
          // text of the row's pieces. It starts with the visible PO number.
          const label = [
            entry.poId,
            `version ${entry.current.version}${corrected ? " (corrected)" : ""}`,
            RECOMMENDATION_LABEL[recommendation],
            source,
            status,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <li key={entry.poId} className="border-t border-rule">
              <button
                type="button"
                onClick={() => onOpen(entry.poId)}
                aria-label={label}
                aria-current={isOpen ? "true" : undefined}
                className={`relative grid w-full grid-cols-[1fr_auto] gap-x-3 gap-y-1 px-4 py-2.5 text-left transition-colors focus-visible:-outline-offset-2 ${
                  isOpen ? "bg-pen-wash" : "hover:bg-paper/70"
                }`}
              >
                {corrected && <span aria-hidden="true" className="arrive pointer-events-none absolute inset-0" />}
                {isOpen && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-pen" />}
                <span className="relative font-bold tabular-nums">{entry.poId}</span>
                <span
                  className={`relative justify-self-end rounded px-1.5 text-xs leading-5 font-semibold tabular-nums ${
                    corrected ? "bg-ochre-wash text-ochre" : "bg-paper text-ink-soft"
                  }`}
                  title={corrected ? `Replaced v${entry.history.at(-2)?.version}` : undefined}
                >
                  v{entry.current.version}
                </span>
                <span className="relative text-sm">
                  <RecommendationText recommendation={recommendation} />
                </span>
                <span className="relative justify-self-end text-sm text-ink-faint">{source}</span>
                {status && <span className="relative col-span-2 text-xs font-semibold text-ink-soft">{status}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
