import ordersFile from "@data/purchase-orders.json";
import po009File from "@data/po-009-correction.json";
import quoteFile from "@data/quote.json";
import type { PoStatus, PoVersion, Quote } from "@/logic/types";

// The JSON fixtures are checked when this module loads, so a typo in data/
// fails the build and the tests instead of showing a wrong comparison.

function invalid(message: string): never {
  throw new Error(`Invalid fixture in data/: ${message}`);
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalid(`${what} must be an object`);
  return value as Record<string, unknown>;
}

function positiveInteger(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) invalid(`${what} must be a positive integer`);
  return value;
}

function nonEmptyString(value: unknown, what: string): string {
  if (typeof value !== "string" || value.trim() === "") invalid(`${what} must be a non-empty string`);
  return value;
}

function toPoVersion(raw: unknown): PoVersion {
  const o = asRecord(raw, "purchase order");
  const poId = nonEmptyString(o.poId, "poId");
  const where = `${poId}`;
  if (o.source !== "digital" && o.source !== "scan") invalid(`${where}: source must be "digital" or "scan"`);
  if (typeof o.priceConfidence !== "number" || o.priceConfidence < 0 || o.priceConfidence > 1) {
    invalid(`${where}: priceConfidence must be between 0 and 1`);
  }
  return {
    poId,
    version: positiveInteger(o.version, `${where} version`),
    source: o.source,
    sku: nonEmptyString(o.sku, `${where} sku`),
    quantity: positiveInteger(o.quantity, `${where} quantity`),
    unitPrice: positiveInteger(o.unitPrice, `${where} unitPrice`),
    priceConfidence: o.priceConfidence,
  };
}

function toQuote(raw: unknown): Quote {
  const o = asRecord(raw, "quote");
  if (o.currency !== "INR") invalid("quote currency must be INR");
  return {
    sku: nonEmptyString(o.sku, "quote sku"),
    quantity: positiveInteger(o.quantity, "quote quantity"),
    unitPrice: positiveInteger(o.unitPrice, "quote unitPrice"),
    currency: "INR",
  };
}

function toStatus(value: unknown): PoStatus {
  if (value === "open" || value === "in_review" || value === "approved") return value;
  return invalid(`initialStatus "${String(value)}" is not a PO status`);
}

/** The approved quote: SKU A100, quantity 10, ₹1,300 per unit. */
export const QUOTE: Quote = toQuote(quoteFile);

/** PO-001 to PO-008, all v1. These are the orders used to score the rules. */
export const SAMPLE_ORDERS: readonly PoVersion[] = ordersFile.orders.map(toPoVersion);

const po009Versions = po009File.versions.map(toPoVersion);

export const PO_009 = {
  /** PO-009 starts in manual review. */
  initialStatus: toStatus(po009File.initialStatus),
  v1: po009Versions.find((po) => po.version === 1) ?? invalid("PO-009 v1 is missing"),
  v2: po009Versions.find((po) => po.version === 2) ?? invalid("PO-009 v2 is missing"),
} as const;

/** Every PO version the app can show or deliver. */
export const ALL_PO_VERSIONS: readonly PoVersion[] = [...SAMPLE_ORDERS, ...po009Versions];

export function findPoVersion(poId: string, version: number): PoVersion | undefined {
  return ALL_PO_VERSIONS.find((po) => po.poId === poId && po.version === version);
}
