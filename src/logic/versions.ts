import { formatConfidence, formatInr } from "./format";
import type { PoStatus, PoVersion } from "./types";

export type { PoStatus };

export interface QueueEntry {
  poId: string;
  /** The newest version received. Reviews and approvals apply to this one. */
  current: PoVersion;
  /** Every version accepted for this PO, oldest first. */
  history: PoVersion[];
  status: PoStatus;
  /** The last version a person approved, if any. */
  approvedVersion: number | null;
}

/** The review queue holds one entry per PO number, however many deliveries arrive. */
export interface Queue {
  entries: Readonly<Record<string, QueueEntry>>;
}

export const EMPTY_QUEUE: Queue = { entries: {} };

export type TrackedField = "sku" | "quantity" | "unitPrice" | "priceConfidence" | "source";

export interface FieldChange {
  field: TrackedField;
  label: string;
  from: string;
  to: string;
}

const TRACKED_FIELDS: { field: TrackedField; label: string; show: (po: PoVersion) => string }[] = [
  { field: "sku", label: "SKU", show: (po) => po.sku },
  { field: "quantity", label: "Quantity", show: (po) => String(po.quantity) },
  { field: "unitPrice", label: "Unit price", show: (po) => formatInr(po.unitPrice) },
  { field: "priceConfidence", label: "Price confidence", show: (po) => formatConfidence(po.priceConfidence) },
  { field: "source", label: "Source", show: (po) => (po.source === "scan" ? "Scan" : "Digital") },
];

/** What changed between two versions of the same PO, in display form. */
export function diffVersions(from: PoVersion, to: PoVersion): FieldChange[] {
  return TRACKED_FIELDS.flatMap(({ field, label, show }) => {
    const before = show(from);
    const after = show(to);
    return before === after ? [] : [{ field, label, from: before, to: after }];
  });
}

function sameContent(a: PoVersion, b: PoVersion): boolean {
  return (
    a.poId === b.poId &&
    a.version === b.version &&
    a.source === b.source &&
    a.sku === b.sku &&
    a.quantity === b.quantity &&
    a.unitPrice === b.unitPrice &&
    a.priceConfidence === b.priceConfidence
  );
}

function withEntry(queue: Queue, entry: QueueEntry): Queue {
  return { entries: { ...queue.entries, [entry.poId]: entry } };
}

export type DeliveryOutcome =
  /** First delivery of this PO number. */
  | { kind: "added"; poId: string; version: number }
  /** A newer version replaced the current one. */
  | { kind: "updated"; poId: string; from: number; to: number; changes: FieldChange[]; reopened: boolean }
  /** The current version again, unchanged (a resend). Ignored. */
  | { kind: "duplicate"; poId: string; version: number }
  /** An older version than the current one (a replay). Ignored. */
  | { kind: "stale"; poId: string; version: number; current: number }
  /** The current version number with different values. Ignored: the first copy is kept. */
  | { kind: "conflict"; poId: string; version: number; changes: FieldChange[] };

/**
 * Applies one delivery. Deliveries are keyed by PO number and version, so
 * resends and replays are safe to apply any number of times: the newest
 * version wins and the queue never holds two rows for one PO.
 */
export function deliver(
  queue: Queue,
  delivery: PoVersion,
  statusIfNew: PoStatus = "open",
): { queue: Queue; outcome: DeliveryOutcome } {
  const { poId, version } = delivery;
  const existing = queue.entries[poId];

  if (!existing) {
    const entry: QueueEntry = {
      poId,
      current: delivery,
      history: [delivery],
      status: statusIfNew,
      approvedVersion: null,
    };
    return { queue: withEntry(queue, entry), outcome: { kind: "added", poId, version } };
  }

  const current = existing.current;
  if (version < current.version) {
    return { queue, outcome: { kind: "stale", poId, version, current: current.version } };
  }
  if (version === current.version) {
    return sameContent(delivery, current)
      ? { queue, outcome: { kind: "duplicate", poId, version } }
      : { queue, outcome: { kind: "conflict", poId, version, changes: diffVersions(current, delivery) } };
  }

  // A newer version. It becomes current; an approval of an older version no
  // longer stands, so an approved PO goes back to manual review.
  const reopened = existing.status === "approved";
  const entry: QueueEntry = {
    ...existing,
    current: delivery,
    history: [...existing.history, delivery],
    status: reopened ? "in_review" : existing.status,
  };
  return {
    queue: withEntry(queue, entry),
    outcome: {
      kind: "updated",
      poId,
      from: current.version,
      to: version,
      changes: diffVersions(current, delivery),
      reopened,
    },
  };
}

export type ApprovalOutcome =
  | { kind: "approved"; poId: string; version: number }
  /** The reviewer was looking at a version that is no longer current. */
  | { kind: "blocked"; poId: string; viewedVersion: number; currentVersion: number; changes: FieldChange[] }
  | { kind: "already_approved"; poId: string; version: number }
  | { kind: "not_found"; poId: string };

/**
 * Approves the version the reviewer was looking at, but only if it is still
 * the current version. Anything else is blocked and reports what changed.
 */
export function approve(
  queue: Queue,
  poId: string,
  viewedVersion: number,
): { queue: Queue; outcome: ApprovalOutcome } {
  const entry = queue.entries[poId];
  if (!entry) return { queue, outcome: { kind: "not_found", poId } };

  const currentVersion = entry.current.version;
  if (viewedVersion !== currentVersion) {
    const viewed = entry.history.find((po) => po.version === viewedVersion);
    return {
      queue,
      outcome: {
        kind: "blocked",
        poId,
        viewedVersion,
        currentVersion,
        changes: viewed ? diffVersions(viewed, entry.current) : [],
      },
    };
  }

  if (entry.status === "approved") {
    return { queue, outcome: { kind: "already_approved", poId, version: currentVersion } };
  }

  return {
    queue: withEntry(queue, { ...entry, status: "approved", approvedVersion: currentVersion }),
    outcome: { kind: "approved", poId, version: currentVersion },
  };
}

/** Queue entries in PO-number order. */
export function listEntries(queue: Queue): QueueEntry[] {
  return Object.values(queue.entries).sort((a, b) =>
    a.poId.localeCompare(b.poId, "en", { numeric: true }),
  );
}
