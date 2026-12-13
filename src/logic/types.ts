export type Source = "digital" | "scan";

/** One delivered version of a purchase order, with its values as extracted. */
export interface PoVersion {
  poId: string;
  version: number;
  source: Source;
  sku: string;
  quantity: number;
  /** Extracted unit price, in whole rupees. */
  unitPrice: number;
  /** The extractor's confidence in the unit price, from 0 to 1. */
  priceConfidence: number;
}

/** The approved quote that every PO is checked against. */
export interface Quote {
  sku: string;
  quantity: number;
  /** Unit price, in whole rupees. */
  unitPrice: number;
  currency: "INR";
}

/** What a person decided after checking a PO. Used only to score rules. */
export type VerifiedOutcome = "clear" | "review";

/** A PO paired with what a person later decided about it. */
export interface LabeledPo {
  po: PoVersion;
  verified: VerifiedOutcome;
}

/** Where a PO is in the review workflow. */
export type PoStatus = "open" | "in_review" | "approved";
