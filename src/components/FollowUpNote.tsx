import { useEffect, useId, useState } from "react";
import { Button } from "./Button";
import type { DraftState } from "./use-follow-up-drafts";

export function FollowUpNote({
  draft,
  onChange,
  onRedraft,
}: {
  draft: DraftState;
  onChange: (text: string) => void;
  onRedraft: () => void;
}) {
  const textareaId = useId();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (copy !== "copied") return;
    const timer = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copy]);

  // First draft on its way: nothing to show yet.
  if (draft.status === "loading" && !draft.previous) {
    return (
      <section aria-busy="true" className="notice-in mx-4 mb-6 rounded-md border border-rule px-5 py-4 sm:mx-6">
        <h3 className="font-bold">Follow-up note</h3>
        <p role="status" className="mt-1 text-sm text-ink-soft">
          Drafting with Gemini from this version and the quote…
        </p>
        <div aria-hidden="true" className="mt-3 space-y-2 motion-safe:animate-pulse">
          <div className="h-3 w-2/5 rounded bg-rule" />
          <div className="h-3 w-4/5 rounded bg-rule" />
          <div className="h-3 w-3/5 rounded bg-rule" />
        </div>
      </section>
    );
  }

  if (draft.status === "unavailable") {
    return (
      <section className="notice-in mx-4 mb-6 rounded-md border border-ochre/40 bg-ochre-wash px-5 py-4 sm:mx-6">
        <div role="status">
          <h3 className="font-bold text-ochre">Draft unavailable</h3>
          <p className="mt-1">{draft.message}</p>
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          The review still works: compare the fields above, then approve or follow up by hand.
        </p>
        <Button className="mt-3" onClick={onRedraft}>
          Try again
        </Button>
      </section>
    );
  }

  // A note to show: a ready draft, or the current one while a new draft loads.
  const note = draft.status === "ready" ? draft : draft.previous!;
  const busy = draft.status === "loading";

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(note.text);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <section aria-busy={busy} className="notice-in mx-4 mb-6 rounded-md border border-rule px-5 py-4 sm:mx-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-bold">
          <label htmlFor={textareaId}>Follow-up note</label>
        </h3>
        <p className="text-xs text-ink-faint">Drafted by {note.model}</p>
      </div>
      <textarea
        id={textareaId}
        value={note.text}
        readOnly={busy}
        onChange={(event) => onChange(event.target.value)}
        rows={8}
        spellCheck
        className="mt-2 block w-full resize-y rounded-md border border-rule-strong bg-white px-3 py-2.5 leading-relaxed text-ink read-only:text-ink-soft focus:border-pen focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-pen"
      />
      <div role="status" className="mt-1.5 text-xs">
        {busy ? (
          <p className="text-ink-soft">Drafting a new note…</p>
        ) : note.error ? (
          <p className="text-red">Couldn&apos;t draft a new note: {note.error} This note is unchanged.</p>
        ) : (
          <p className="text-ink-soft">Edit it before you use it. Edits stay in this tab.</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={copyNote} disabled={busy}>
          {copy === "copied" ? "Copied" : "Copy note"}
        </Button>
        <Button variant="quiet" onClick={onRedraft} disabled={busy}>
          Draft again
        </Button>
        {copy === "failed" && (
          <p role="status" className="text-sm text-red">
            Couldn&apos;t copy. Select the text and copy it instead.
          </p>
        )}
      </div>
    </section>
  );
}
