"use client";

import { useReducer, useState } from "react";
import { PO_009, QUOTE } from "@/fixtures/orders";
import { formatInr } from "@/logic/format";
import { ACTIVE_RULE } from "@/logic/rules";
import type { PoVersion } from "@/logic/types";
import { listEntries } from "@/logic/versions";
import { Button } from "./Button";
import { CorrectionDemo } from "./CorrectionDemo";
import { deskReducer, initialDeskState } from "./desk-state";
import { draftKey, FollowUpNote, requestFollowUp, type DraftState } from "./FollowUpNote";
import { QueueList } from "./QueueList";
import { ReviewPanel } from "./ReviewPanel";
import { RuleComparison } from "./RuleComparison";

export function ReviewDesk() {
  const [state, dispatch] = useReducer(deskReducer, undefined, initialDeskState);
  // Follow-up drafts, one per PO version, so switching orders keeps edits.
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});

  const entries = listEntries(state.queue);
  const view = state.view;
  const viewEntry = view ? state.queue.entries[view.poId] : undefined;

  async function draftFollowUp(po: PoVersion) {
    const key = draftKey(po);
    setDrafts((all) => ({ ...all, [key]: { status: "loading" } }));
    const result = await requestFollowUp(po);
    setDrafts((all) => ({ ...all, [key]: result }));
  }

  function editDraft(po: PoVersion, text: string) {
    const key = draftKey(po);
    setDrafts((all) => {
      const draft = all[key];
      return draft?.status === "ready" ? { ...all, [key]: { ...draft, text } } : all;
    });
  }

  // The follow-up controls for the open view. Only a PO that needs review gets
  // one, and only for its current version.
  let followUpAction = null;
  let followUpNote = null;
  if (view && viewEntry && ACTIVE_RULE.decide(view.po, QUOTE).recommendation === "needs_review") {
    const isCurrent = view.po.version === viewEntry.current.version;
    const draft = drafts[draftKey(view.po)];
    if (!isCurrent) {
      followUpAction = (
        <p className="text-sm text-ink-soft">Open v{viewEntry.current.version} to draft a follow-up.</p>
      );
    } else if (!draft) {
      followUpAction = <Button onClick={() => draftFollowUp(view.po)}>Draft follow-up</Button>;
    } else {
      followUpNote = (
        <FollowUpNote
          draft={draft}
          onChange={(text) => editDraft(view.po, text)}
          onRedraft={() => draftFollowUp(view.po)}
        />
      );
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-end justify-between gap-x-10 gap-y-3 px-5 py-4">
          <div>
            <h1 className="text-[1.375rem] leading-tight font-bold">Purchase order review</h1>
            <p className="mt-0.5 text-sm text-ink-soft">
              Check each order against the approved quote before accepting it.
            </p>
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

      <main className="mx-auto grid max-w-[1600px] grid-cols-[minmax(0,1fr)] items-start gap-4 p-3 sm:p-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_27rem]">
        <div className="lg:row-span-2 xl:row-span-1">
          <QueueList
            entries={entries}
            openPoId={view?.poId ?? null}
            onOpen={(poId) => dispatch({ type: "open", poId })}
          />
        </div>

        {view && viewEntry ? (
          <ReviewPanel
            po={view.po}
            entry={viewEntry}
            approval={state.approval}
            onApprove={() => dispatch({ type: "approve", at: Date.now() })}
            onOpenCurrent={() => dispatch({ type: "open", poId: view.poId })}
            actions={followUpAction}
          >
            {followUpNote}
          </ReviewPanel>
        ) : (
          <section className="rounded-lg border border-dashed border-rule-strong bg-sheet px-6 py-10 text-ink-soft">
            Choose an order in the queue to compare it with the quote.
          </section>
        )}

        <div className="space-y-4 lg:col-start-2 xl:col-start-3 xl:row-start-1">
          <CorrectionDemo
            progress={state.demo}
            log={state.log}
            onDeliverV2={() => dispatch({ type: "deliver", po: PO_009.v2, replay: false, at: Date.now() })}
            onReplayV1={() => dispatch({ type: "deliver", po: PO_009.v1, replay: true, at: Date.now() })}
            onReset={() => {
              dispatch({ type: "reset" });
              setDrafts({});
            }}
          />
          <RuleComparison />
        </div>
      </main>
    </div>
  );
}
