import { DeskHeader } from "@/components/DeskHeader";
import { ReviewDesk } from "@/components/ReviewDesk";
import { RuleComparison } from "@/components/RuleComparison";

// The header and the rule comparison never change, so they render on the
// server. Only the queue, review panel and demo controls ship as client code,
// which also keeps the verified outcomes out of the browser bundle.
export default function Home() {
  return (
    <>
      <DeskHeader />
      <ReviewDesk rules={<RuleComparison />} />
    </>
  );
}
