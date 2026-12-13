"use client";

import { useReducer, type ReactNode } from "react";
import { PO_009, QUOTE } from "@/fixtures/orders";
import { ACTIVE_RULE } from "@/logic/rules";
import { listEntries } from "@/logic/versions";
import { Button } from "./Button";
import { CorrectionDemo } from "./CorrectionDemo";
import { deskReducer, initialDeskState } from "./desk-state";
import { FollowUpNote } from "./FollowUpNote";
import { QueueList } from "./QueueList";
import { ReviewPanel } from "./ReviewPanel";
import { draftKey, useFollowUpDrafts } from "./use-follow-up-drafts";

/** The interactive part of the page: queue, review panel and the PO-009 demo. */
export function ReviewDesk({ rules }: { rules?: ReactNode }) {
  const [state, dispatch] = useReducer(deskReducer, undefined, initialDeskState);
  const drafts = useFollowUpDrafts();

  const entries = listEntries(state.queue);
  const view = state.view;
  const viewEntry = view ? state.queue.entries[view.poId] : undefined;

  // Follow-up controls for the open view. Only a PO that needs review gets
  // them, and only for its current version.
  let followUpAction: ReactNode = null;
  let followUpNote: ReactNode = null;
  if (view && viewEntry && ACTIVE_RULE.decide(view.po, QUOTE).recommendation === "needs_review") {
    const draft = drafts.drafts[draftKey(view.po)];
    if (view.po.version !== viewEntry.current.version) {
      followUpAction = (
        <p className="text-sm text-ink-soft">Open v{viewEntry.current.version} to draft a follow-up.</p>
      );
    } else if (!draft) {
      followUpAction = <Button onClick={() => drafts.request(view.po, false)}>Draft follow-up</Button>;
    } else {
      followUpNote = (
        <FollowUpNote
          draft={draft}
          onChange={(text) => drafts.edit(view.po, text)}
          onRedraft={() => drafts.request(view.po, true)}
        />
      );
    }
  }

  return (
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
            drafts.reset();
          }}
        />
        {rules}
      </div>
    </main>
  );
}
