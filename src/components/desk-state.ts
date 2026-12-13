import { initialQueue } from "@/fixtures/queue";
import type { PoVersion } from "@/logic/types";
import {
  approve,
  deliver,
  type ApprovalOutcome,
  type DeliveryOutcome,
  type FieldChange,
  type Queue,
} from "@/logic/versions";

export type LogTone = "neutral" | "update" | "ignored" | "blocked" | "approved";

export interface LogEntry {
  id: number;
  /** Epoch ms. Null for the entry written when the page loads. */
  at: number | null;
  tone: LogTone;
  text: string;
}

/** Progress through the PO-009 correction script, for the demo checklist. */
export interface DemoProgress {
  openedV1: boolean;
  deliveredV2: boolean;
  blockedV1: boolean;
  openedV2: boolean;
  replayedV1: boolean;
}

export interface DeskState {
  queue: Queue;
  /**
   * What the reviewer has open: a snapshot of the version they opened. It does
   * not follow new deliveries, so an approval always names the version that
   * was on screen.
   */
  view: { poId: string; po: PoVersion } | null;
  /** Result of the last approval attempt in the open view. */
  approval: ApprovalOutcome | null;
  log: LogEntry[];
  demo: DemoProgress;
}

export type DeskAction =
  | { type: "open"; poId: string }
  | { type: "deliver"; po: PoVersion; replay: boolean; at: number }
  | { type: "approve"; at: number }
  | { type: "reset" };

const NO_PROGRESS: DemoProgress = {
  openedV1: false,
  deliveredV2: false,
  blockedV1: false,
  openedV2: false,
  replayedV1: false,
};

export function initialDeskState(): DeskState {
  const queue = initialQueue();
  return {
    queue,
    view: { poId: "PO-001", po: queue.entries["PO-001"].current },
    approval: null,
    log: [
      {
        id: 0,
        at: null,
        tone: "neutral",
        text: "Queue loaded: PO-001 to PO-008 as v1, and PO-009 v1 in manual review.",
      },
    ],
    demo: NO_PROGRESS,
  };
}

function describeChanges(changes: FieldChange[]): string {
  return changes.map((change) => `${change.label.toLowerCase()} ${change.from} → ${change.to}`).join(", ");
}

function deliveryLog(outcome: DeliveryOutcome, replay: boolean): { tone: LogTone; text: string } {
  const verb = replay ? "replayed" : "delivered";
  switch (outcome.kind) {
    case "added":
      return { tone: "update", text: `${outcome.poId} v${outcome.version} ${verb}. Added to the queue.` };
    case "updated": {
      const changed = outcome.changes.length > 0 ? `: ${describeChanges(outcome.changes)}` : "";
      const reopened = outcome.reopened ? ` The approval of v${outcome.from} no longer stands, so it is back in manual review.` : "";
      return {
        tone: "update",
        text: `${outcome.poId} v${outcome.to} ${verb}. It replaces v${outcome.from}${changed}.${reopened}`,
      };
    }
    case "duplicate":
      return {
        tone: "ignored",
        text: `${outcome.poId} v${outcome.version} ${verb} again. Already in the queue, so nothing changed.`,
      };
    case "stale":
      return {
        tone: "ignored",
        text: `${outcome.poId} v${outcome.version} ${verb}. Ignored, because v${outcome.current} is current.`,
      };
    case "conflict":
      return {
        tone: "blocked",
        text: `${outcome.poId} v${outcome.version} arrived again with different values (${describeChanges(outcome.changes)}). Kept the first copy.`,
      };
  }
}

function appendLog(state: DeskState, at: number, entry: { tone: LogTone; text: string }): LogEntry[] {
  const id = (state.log.at(-1)?.id ?? 0) + 1;
  return [...state.log, { id, at, ...entry }];
}

export function deskReducer(state: DeskState, action: DeskAction): DeskState {
  switch (action.type) {
    case "open": {
      const entry = state.queue.entries[action.poId];
      if (!entry) return state;
      const isPo009 = action.poId === "PO-009";
      return {
        ...state,
        view: { poId: entry.poId, po: entry.current },
        approval: null,
        demo: {
          ...state.demo,
          openedV1: state.demo.openedV1 || (isPo009 && entry.current.version === 1),
          openedV2: state.demo.openedV2 || (isPo009 && entry.current.version === 2 && state.demo.blockedV1),
        },
      };
    }

    case "deliver": {
      const { queue, outcome } = deliver(state.queue, action.po);
      const isPo009 = outcome.poId === "PO-009";
      // An "approved" notice for the open PO is no longer true once a newer
      // version replaces it, so it goes. A "blocked" notice stays: it is
      // still accurate and still offers the way forward.
      const approvalOutdated =
        outcome.kind === "updated" &&
        state.view?.poId === outcome.poId &&
        (state.approval?.kind === "approved" || state.approval?.kind === "already_approved");
      return {
        ...state,
        queue,
        // The open view keeps its snapshot: a delivery never swaps what the
        // reviewer is looking at.
        approval: approvalOutdated ? null : state.approval,
        log: appendLog(state, action.at, deliveryLog(outcome, action.replay)),
        demo: {
          ...state.demo,
          deliveredV2: state.demo.deliveredV2 || (isPo009 && action.po.version === 2),
          replayedV1:
            state.demo.replayedV1 || (isPo009 && action.replay && action.po.version === 1 && outcome.kind === "stale"),
        },
      };
    }

    case "approve": {
      if (!state.view) return state;
      const { poId, po } = state.view;
      const { queue, outcome } = approve(state.queue, poId, po.version);
      let entry: { tone: LogTone; text: string } | null = null;
      if (outcome.kind === "approved") {
        entry = { tone: "approved", text: `Approved ${poId} v${outcome.version}.` };
      } else if (outcome.kind === "blocked") {
        entry = {
          tone: "blocked",
          text: `Blocked approval of ${poId} v${outcome.viewedVersion}, because v${outcome.currentVersion} is current.`,
        };
      }
      return {
        ...state,
        queue,
        approval: outcome,
        log: entry ? appendLog(state, action.at, entry) : state.log,
        demo: {
          ...state.demo,
          blockedV1: state.demo.blockedV1 || (outcome.kind === "blocked" && poId === "PO-009" && outcome.viewedVersion === 1),
        },
      };
    }

    case "reset":
      return initialDeskState();
  }
}
