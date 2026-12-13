import { describe, expect, it } from "vitest";
import { PO_009 } from "@/fixtures/orders";
import { listEntries } from "@/logic/versions";
import { deskReducer, initialDeskState, type DeskAction, type DeskState } from "./desk-state";

function run(actions: DeskAction[], state: DeskState = initialDeskState()): DeskState {
  return actions.reduce(deskReducer, state);
}

describe("review desk: PO-009 correction from the original view", () => {
  const opened = run([{ type: "open", poId: "PO-009" }]);
  const delivered = run([{ type: "deliver", po: PO_009.v2, replay: false, at: 1 }], opened);
  const attempted = run([{ type: "approve", at: 2 }], delivered);
  const reopened = run([{ type: "open", poId: "PO-009" }], attempted);
  const replayed = run([{ type: "deliver", po: PO_009.v1, replay: true, at: 3 }], reopened);

  it("opens v1 in manual review", () => {
    expect(opened.view?.po.version).toBe(1);
    expect(opened.queue.entries["PO-009"].status).toBe("in_review");
  });

  it("keeps showing v1 after v2 arrives, while the queue moves to v2", () => {
    expect(delivered.view?.po).toBe(PO_009.v1);
    expect(delivered.queue.entries["PO-009"].current).toBe(PO_009.v2);
    expect(delivered.log.at(-1)?.text).toBe("PO-009 v2 delivered. It replaces v1: quantity 10 → 12.");
  });

  it("blocks approving v1 and records what changed", () => {
    expect(attempted.approval).toMatchObject({
      kind: "blocked",
      viewedVersion: 1,
      currentVersion: 2,
      changes: [{ label: "Quantity", from: "10", to: "12" }],
    });
    expect(attempted.queue.entries["PO-009"].status).toBe("in_review");
    expect(attempted.log.at(-1)?.tone).toBe("blocked");
  });

  it("opens v2 and clears the blocked notice", () => {
    expect(reopened.view?.po).toBe(PO_009.v2);
    expect(reopened.approval).toBeNull();
  });

  it("ignores the replayed v1: one PO-009 row, v2 current, view unchanged", () => {
    const rows = listEntries(replayed.queue).filter((entry) => entry.poId === "PO-009");
    expect(rows).toHaveLength(1);
    expect(rows[0].current.version).toBe(2);
    expect(replayed.view?.po).toBe(PO_009.v2);
    expect(replayed.log.at(-1)?.text).toBe("PO-009 v1 replayed. Ignored, because v2 is current.");
  });

  it("ticks every step of the demo checklist", () => {
    expect(replayed.demo).toEqual({
      openedV1: true,
      deliveredV2: true,
      blockedV1: true,
      openedV2: true,
      replayedV1: true,
    });
  });

  it("approves v2 from the reopened view", () => {
    const approved = run([{ type: "approve", at: 4 }], replayed);
    expect(approved.approval).toEqual({ kind: "approved", poId: "PO-009", version: 2 });
    expect(approved.queue.entries["PO-009"].status).toBe("approved");
  });

  it("drops an 'approved' notice once a correction replaces the approved version", () => {
    const approvedV1 = run([
      { type: "open", poId: "PO-009" },
      { type: "approve", at: 1 },
    ]);
    expect(approvedV1.approval).toEqual({ kind: "approved", poId: "PO-009", version: 1 });

    const corrected = run([{ type: "deliver", po: PO_009.v2, replay: false, at: 2 }], approvedV1);
    expect(corrected.approval).toBeNull();
    expect(corrected.queue.entries["PO-009"].status).toBe("in_review");
    expect(corrected.log.at(-1)?.text).toContain("The approval of v1 no longer stands");
  });

  it("keeps a 'blocked' notice when another delivery arrives", () => {
    const replayedWhileBlocked = run([{ type: "deliver", po: PO_009.v1, replay: true, at: 3 }], attempted);
    expect(replayedWhileBlocked.approval?.kind).toBe("blocked");
  });

  it("starts over on reset", () => {
    const reset = run([{ type: "reset" }], replayed);
    expect(reset).toEqual(initialDeskState());
  });
});
