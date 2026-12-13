import { describe, expect, it } from "vitest";
import { PO_009, SAMPLE_ORDERS } from "@/fixtures/orders";
import { initialQueue } from "@/fixtures/queue";
import type { PoVersion } from "./types";
import { approve, deliver, diffVersions, EMPTY_QUEUE, listEntries, type Queue } from "./versions";

function rowsFor(queue: Queue, poId: string) {
  return listEntries(queue).filter((entry) => entry.poId === poId);
}

describe("initial queue", () => {
  it("holds PO-001 to PO-009, with PO-009 v1 in manual review", () => {
    const queue = initialQueue();
    expect(listEntries(queue).map((entry) => entry.poId)).toEqual([
      "PO-001", "PO-002", "PO-003", "PO-004", "PO-005", "PO-006", "PO-007", "PO-008", "PO-009",
    ]);
    expect(queue.entries["PO-009"]).toMatchObject({ status: "in_review", current: { version: 1 } });
    expect(queue.entries["PO-001"]).toMatchObject({ status: "open", current: { version: 1 } });
  });
});

describe("PO-009 correction mid-review (the assignment's script)", () => {
  // 1. The reviewer opens PO-009 and is looking at v1.
  const start = initialQueue();
  const viewedVersion = start.entries["PO-009"].current.version;

  // 2. The buyer's correction arrives.
  const afterV2 = deliver(start, PO_009.v2);

  // 3. The reviewer approves from the original view, which still shows v1.
  const attempt = approve(afterV2.queue, "PO-009", viewedVersion);

  // 4. The reviewer opens v2 instead.
  const reopenedVersion = afterV2.queue.entries["PO-009"].current.version;

  // 5. The v1 delivery is replayed.
  const replay = deliver(afterV2.queue, PO_009.v1);

  it("starts on v1", () => {
    expect(viewedVersion).toBe(1);
  });

  it("makes v2 current and reports the quantity change", () => {
    expect(afterV2.outcome).toEqual({
      kind: "updated",
      poId: "PO-009",
      from: 1,
      to: 2,
      changes: [{ field: "quantity", label: "Quantity", from: "10", to: "12" }],
      reopened: false,
    });
    expect(afterV2.queue.entries["PO-009"].current).toBe(PO_009.v2);
    expect(afterV2.queue.entries["PO-009"].status).toBe("in_review");
  });

  it("blocks approving v1, says what changed, and leaves the PO unapproved", () => {
    expect(attempt.outcome).toEqual({
      kind: "blocked",
      poId: "PO-009",
      viewedVersion: 1,
      currentVersion: 2,
      changes: [{ field: "quantity", label: "Quantity", from: "10", to: "12" }],
    });
    expect(attempt.queue).toBe(afterV2.queue);
    expect(attempt.queue.entries["PO-009"]).toMatchObject({ status: "in_review", approvedVersion: null });
  });

  it("lets the reviewer open v2", () => {
    expect(reopenedVersion).toBe(2);
  });

  it("ignores the replayed v1 and keeps one PO-009 with v2 current", () => {
    expect(replay.outcome).toEqual({ kind: "stale", poId: "PO-009", version: 1, current: 2 });
    expect(replay.queue).toBe(afterV2.queue);
    const rows = rowsFor(replay.queue, "PO-009");
    expect(rows).toHaveLength(1);
    expect(rows[0].current.version).toBe(2);
    expect(rows[0].history.map((po) => po.version)).toEqual([1, 2]);
  });

  it("approves v2 once it is the version being viewed", () => {
    const approval = approve(replay.queue, "PO-009", reopenedVersion);
    expect(approval.outcome).toEqual({ kind: "approved", poId: "PO-009", version: 2 });
    expect(approval.queue.entries["PO-009"]).toMatchObject({ status: "approved", approvedVersion: 2 });
  });
});

describe("deliveries", () => {
  it("ignores a resend of the current version", () => {
    const queue = initialQueue();
    const resend = deliver(queue, { ...SAMPLE_ORDERS[0] });
    expect(resend.outcome).toEqual({ kind: "duplicate", poId: "PO-001", version: 1 });
    expect(resend.queue).toBe(queue);
  });

  it("is idempotent: delivering v2 twice equals delivering it once", () => {
    const once = deliver(initialQueue(), PO_009.v2).queue;
    const twice = deliver(once, PO_009.v2);
    expect(twice.outcome.kind).toBe("duplicate");
    expect(twice.queue).toBe(once);
  });

  it("keeps the first copy when a version number arrives again with different values", () => {
    const queue = initialQueue();
    const altered: PoVersion = { ...PO_009.v1, unitPrice: 1400 };
    const result = deliver(queue, altered);
    expect(result.outcome).toEqual({
      kind: "conflict",
      poId: "PO-009",
      version: 1,
      changes: [{ field: "unitPrice", label: "Unit price", from: "₹1,300", to: "₹1,400" }],
    });
    expect(result.queue.entries["PO-009"].current).toBe(PO_009.v1);
  });

  it("handles versions that arrive out of order", () => {
    const v2First = deliver(EMPTY_QUEUE, PO_009.v2).queue;
    const lateV1 = deliver(v2First, PO_009.v1);
    expect(lateV1.outcome.kind).toBe("stale");
    expect(rowsFor(lateV1.queue, "PO-009")).toHaveLength(1);
    expect(lateV1.queue.entries["PO-009"].current.version).toBe(2);
  });

  it("sends an approved PO back to manual review when a newer version arrives", () => {
    const approved = approve(initialQueue(), "PO-009", 1).queue;
    expect(approved.entries["PO-009"].status).toBe("approved");

    const corrected = deliver(approved, PO_009.v2);
    expect(corrected.outcome).toMatchObject({ kind: "updated", reopened: true });
    expect(corrected.queue.entries["PO-009"]).toMatchObject({
      status: "in_review",
      approvedVersion: 1,
      current: { version: 2 },
    });
    expect(approve(corrected.queue, "PO-009", 1).outcome.kind).toBe("blocked");
  });
});

describe("approvals", () => {
  it("does not approve the same version twice", () => {
    const once = approve(initialQueue(), "PO-001", 1).queue;
    expect(approve(once, "PO-001", 1).outcome).toEqual({ kind: "already_approved", poId: "PO-001", version: 1 });
  });

  it("reports an unknown PO", () => {
    expect(approve(initialQueue(), "PO-404", 1).outcome).toEqual({ kind: "not_found", poId: "PO-404" });
  });
});

describe("diffVersions", () => {
  it("lists every changed field in display form", () => {
    const from = SAMPLE_ORDERS[0];
    const to: PoVersion = { ...from, version: 2, source: "scan", unitPrice: 1800, priceConfidence: 0.61 };
    expect(diffVersions(from, to)).toEqual([
      { field: "unitPrice", label: "Unit price", from: "₹1,300", to: "₹1,800" },
      { field: "priceConfidence", label: "Price confidence", from: "0.99", to: "0.61" },
      { field: "source", label: "Source", from: "Digital", to: "Scan" },
    ]);
  });
});

describe("listEntries", () => {
  it("orders PO numbers numerically", () => {
    const later: PoVersion = { ...SAMPLE_ORDERS[0], poId: "PO-010" };
    const queue = deliver(initialQueue(), later).queue;
    expect(listEntries(queue).map((entry) => entry.poId).slice(-2)).toEqual(["PO-009", "PO-010"]);
  });
});
