import type { DemoProgress, LogEntry, LogTone } from "./desk-state";
import { Button } from "./Button";
import { TickMark } from "./marks";

const STEPS: { key: keyof DemoProgress; text: string }[] = [
  { key: "openedV1", text: "Open PO-009 from the queue. It shows v1, in manual review." },
  { key: "deliveredV2", text: "Deliver v2, the buyer's correction. The open view stays on v1." },
  { key: "blockedV1", text: "Approve v1 from that view. The approval is blocked." },
  { key: "openedV2", text: "Open v2 from the blocked notice." },
  { key: "replayedV1", text: "Replay the v1 delivery. It is ignored." },
];

const TONE_CLASSES: Record<LogTone, string> = {
  neutral: "text-ink-soft",
  update: "text-ink",
  ignored: "text-ink-soft",
  blocked: "text-red",
  approved: "text-tick",
};

const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function CorrectionDemo({
  progress,
  log,
  onDeliverV2,
  onReplayV1,
  onReset,
}: {
  progress: DemoProgress;
  log: LogEntry[];
  onDeliverV2: () => void;
  onReplayV1: () => void;
  onReset: () => void;
}) {
  return (
    <section aria-labelledby="demo-heading" className="rounded-lg border border-rule bg-sheet">
      <div className="px-5 pt-4">
        <h2 id="demo-heading" className="text-base font-bold">
          Correction during review
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          The buyer corrects PO-009 while it is in manual review: v2 raises the quantity from 10 to 12. These buttons
          simulate the deliveries.
        </p>
      </div>

      <ol className="mt-3 space-y-2 px-5 text-sm">
        {STEPS.map((step, index) => {
          const done = progress[step.key];
          return (
            <li key={step.key} className="flex gap-2.5">
              <span
                aria-hidden="true"
                className={`mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  done ? "bg-tick text-white" : "border border-rule-strong text-ink-soft"
                }`}
              >
                {done ? <TickMark /> : index + 1}
              </span>
              <span className={done ? "text-ink-soft" : "text-ink"}>
                {step.text}
                {done && <span className="sr-only"> Done.</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-2 px-5">
        <Button onClick={onDeliverV2}>Deliver v2</Button>
        <Button onClick={onReplayV1}>Replay v1 delivery</Button>
        <Button variant="quiet" className="ml-auto" onClick={onReset}>
          Reset demo
        </Button>
      </div>

      <div className="mt-4 border-t border-rule px-5 pt-3 pb-4">
        <h3 className="text-sm font-semibold">Delivery log</h3>
        <ol aria-live="polite" className="mt-2 max-h-52 space-y-2 overflow-y-auto pr-1 text-sm">
          {[...log].reverse().map((entry) => (
            <li key={entry.id} className="grid grid-cols-[4.25rem_1fr] gap-2">
              <span className="text-ink-faint tabular-nums">
                {entry.at === null ? "Start" : <time dateTime={new Date(entry.at).toISOString()}>{timeFormat.format(entry.at)}</time>}
              </span>
              <span className={TONE_CLASSES[entry.tone]}>{entry.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
