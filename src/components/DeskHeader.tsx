import { QUOTE } from "@/fixtures/orders";
import { formatInr } from "@/logic/format";
import { ACTIVE_RULE } from "@/logic/rules";

/** Static page header. Rendered on the server: nothing in it changes. */
export function DeskHeader() {
  return (
    <header className="border-b border-rule bg-sheet">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-end justify-between gap-x-10 gap-y-3 px-5 py-4">
        <div>
          <h1 className="text-[1.375rem] leading-tight font-bold">Purchase order review</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Check each order against the approved quote before accepting it.</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="text-ink-faint">Approved quote</dt>
            <dd className="font-semibold tabular-nums">
              {QUOTE.sku}, {QUOTE.quantity} units at {formatInr(QUOTE.unitPrice)} each
            </dd>
          </div>
          <div>
            <dt className="text-ink-faint">Auto-clear rule in use</dt>
            <dd className="font-semibold">
              <a href="#rules" className="text-pen underline decoration-pen/30 underline-offset-4 hover:decoration-pen">
                {ACTIVE_RULE.label}: {ACTIVE_RULE.name.toLowerCase()}
              </a>
            </dd>
          </div>
        </dl>
      </div>
    </header>
  );
}
