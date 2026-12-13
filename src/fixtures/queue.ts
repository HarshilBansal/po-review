import type { PoStatus, PoVersion } from "@/logic/types";
import { deliver, EMPTY_QUEUE, type Queue } from "@/logic/versions";
import { PO_009, SAMPLE_ORDERS } from "./orders";

/** What is in the queue when the app opens: PO-001 to PO-008, and PO-009 v1 in manual review. */
export const INITIAL_DELIVERIES: readonly { po: PoVersion; status: PoStatus }[] = [
  ...SAMPLE_ORDERS.map((po) => ({ po, status: "open" as const })),
  { po: PO_009.v1, status: PO_009.initialStatus },
];

export function initialQueue(): Queue {
  return INITIAL_DELIVERIES.reduce((queue, { po, status }) => deliver(queue, po, status).queue, EMPTY_QUEUE);
}
