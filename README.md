# Purchase order review

A one-screen app for checking purchase orders (POs) against an approved quote before they are accepted. It covers four things: reviewing a PO, handling a correction that arrives mid-review, comparing two auto-clear rules, and drafting a follow-up note with an LLM.

Built with Next.js 16 (App Router), TypeScript and Tailwind CSS. The queue lives in browser state, seeded from the fixtures in `data/`. The follow-up draft calls Gemini from a server-side route.

## Try it

1. **Review a PO.** Click any order in the queue. The panel puts the PO's SKU, quantity and extracted unit price next to the quote, shows the version, and shows Rule B's recommendation (*Eligible for auto-clear* or *Needs review*) with the reason.
2. **Correction mid-review.** PO-009 v1 starts in manual review. Open it, then click **Deliver v2** in *Correction during review*. Now click **Approve v1** in the view that is still open. The approval is blocked, the panel shows that quantity went from 10 to 12, and it offers **Open v2**. Then click **Replay v1 delivery**: the replay is ignored, and the queue still has one PO-009 with v2 current. A checklist in that panel ticks off each step, and the delivery log records each event. **Reset demo** starts over.
3. **Rule comparison.** *Auto-clear rules compared* scores both rules on PO-001 to PO-008. The rule in use is named in the header, at the top of the queue and in every recommendation.
4. **Draft follow-up.** Open a PO that needs review (try PO-008, a low-confidence scan) and click **Draft follow-up**. The note can be edited, and **Draft again** asks for a new one. If the LLM call fails, the panel says the draft is unavailable and why, and the rest of the review keeps working.

## The rules

| | Rule A: exact match | **Rule B: exact match, digital orders only (in use)** |
|---|---|---|
| Auto-clears / total | 4/8 (50%) | 1/8 (12.5%) |
| Incorrect clears / auto-clears | 1/4 (25%) | 0/1 (0%) |
| Scans: auto-clears / total | 3/4 (75%) | 0/4 (0%) |
| Scans: incorrect clears / auto-clears | 1/3 (33.3%) | N/A |

A clear is incorrect when its verified outcome is Review. N/A means a zero denominator.

**Why Rule B.** It is the only rule with no incorrect clears. Rule A clears PO-006: the scan was read as ₹1,300 with 0.98 confidence, but the real price was ₹1,800. A wrong clear means accepting an order nobody checked. A missed clear only costs an operator a few minutes. So Rule B accepts fewer auto-clears (every scan goes to a person) in exchange for no wrong ones.

**Why not a confidence threshold.** Confidence doesn't separate good scans from bad ones in this sample. The wrong scan reported 0.98, and a correct one (PO-007) reported 0.62. Adding "confidence ≥ 0.9" to Rule A drops PO-007 and keeps PO-006: 3/8 auto-clears, 1/3 incorrect. That is worse on both counts.

The rules read only the PO and the quote. Verified outcomes sit in their own file (`data/verified-outcomes.json`), and only the scoring code imports them. The comparison renders on the server, so the outcomes never ship in the browser's JavaScript. A test checks that flipping every outcome changes no rule decision. Eight orders is a small sample, so Rule B is a cautious default rather than a final answer. Measuring extraction accuracy on more verified scans could justify auto-clearing some of them later.

## Versions and stale approvals

- The queue is keyed by PO number, so it can never hold two rows for one PO. Deliveries are keyed by PO number and version, which makes them idempotent.
- A newer version becomes current. A resend of the current version is ignored. A replay of an older version is ignored. If the same version number arrives with different values, the first copy is kept and the conflict is logged.
- The review panel holds a snapshot of the version that was opened. It doesn't change underneath the reviewer. Approval carries that version number and succeeds only if it is still current. Otherwise it is blocked and returns a field-by-field diff (an optimistic-concurrency check). In production this would be a conditional update in the database, such as `UPDATE … WHERE version = :viewed`.
- If a newer version arrives after approval, the PO goes back to manual review.

## Follow-up drafts

- `POST /api/draft-followup` takes `{ poId, version, fresh? }`. The server looks the PO up in its own fixtures instead of trusting fields sent from the browser. As a result, the endpoint only drafts notes for known orders that need review, and it can't be used as an open proxy to the LLM.
- The prompt contains the current PO fields, the quote and Rule B's decision, and asks for *What to check* and *Next step*. Verified outcomes are never sent.
- For a low-confidence scan (price confidence below 0.90), the note must start its next steps with checking the original before contacting the buyer. The prompt asks for this. If the model leaves it out, the server adds that step to the note.
- The key is read from `GEMINI_API_KEY` on the server and never reaches the browser. The default model is `gemini-3.5-flash-lite`. If that model is rate limited or unavailable, the server tries `gemini-3.1-flash-lite`. Both have a free tier, and both can be changed with `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL`.
- Drafts are saved in server memory per PO version. A version's inputs never change, so reviewers share one draft: it appears at once and spends no quota. **Draft again** sends `fresh: true` for a new one. Failed drafts are never saved.
- When the call fails, the server returns a plain reason and the UI shows it: missing key, rejected key, rate limit, timeout or provider error. If **Draft again** fails, the current note and any edits stay on screen.

## Project layout

```
data/                 PO, quote, PO-009 correction and verified-outcome fixtures
src/logic/            Version handling, clearance rules and evaluation (pure TypeScript, unit tested)
src/fixtures/         Typed, validated loaders for data/; outcomes are kept apart from orders
src/server/           Gemini client and follow-up prompt (server only)
src/app/              Page, self-hosted font, and the server-side LLM route at api/draft-followup
src/components/       Review UI, its state reducer and the UI tests
.env.example          Environment variable names with placeholder values
```

## Run locally

```bash
npm install
cp .env.example .env.local   # add your Gemini key to use Draft follow-up
npm run dev                  # http://localhost:3000
npm test                     # logic, reducer, LLM client, API route and the four UI flows
npm run lint && npm run typecheck
```

Without a key, everything works except the draft, which reports that it is unavailable.

## Deploy on Vercel

1. Import the repository in Vercel. It detects Next.js, and no build settings need changing.
2. Under **Environment Variables**, add `GEMINI_API_KEY` with type **Secret** for Production (and Preview if wanted). Get a free key at [Google AI Studio](https://aistudio.google.com/apikey).
3. Deploy. If you add or change the key later, redeploy so the deployment picks it up.
4. Share the production domain (`<project>.vercel.app`). Vercel's Standard Protection leaves production domains public, so reviewers don't need to sign in. Deployment-specific URLs stay protected.

If **Draft follow-up** says the draft is unavailable, the message gives the reason. The usual causes are a key added after the last deployment (redeploy), or a key restricted to HTTP referrers (the call comes from the server, so leave the application restriction off). Free-tier daily limits reset at midnight Pacific time.
