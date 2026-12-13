"use client";

import { useEffect, useId, useState } from "react";
import type { PoVersion } from "@/logic/types";
import { Button } from "./Button";

export type DraftState =
  | { status: "loading" }
  | { status: "ready"; text: string; model: string }
  | { status: "unavailable"; message: string };

export function draftKey(po: PoVersion): string {
  return `${po.poId}@v${po.version}`;
}

/** Asks the server for a draft. Never throws: every failure becomes an "unavailable" state. */
export async function requestFollowUp(po: PoVersion): Promise<DraftState> {
  try {
    const response = await fetch("/api/draft-followup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poId: po.poId, version: po.version }),
      signal: AbortSignal.timeout(35_000),
    });
    const body: unknown = await response.json().catch(() => null);
    const data = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if (response.ok && typeof data.note === "string" && data.note.trim()) {
      return { status: "ready", text: data.note, model: typeof data.model === "string" ? data.model : "Gemini" };
    }
    return {
      status: "unavailable",
      message: typeof data.message === "string" ? data.message : `The draft service answered with HTTP ${response.status}.`,
    };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return {
      status: "unavailable",
      message: timedOut ? "The draft service didn't answer in time." : "The draft service couldn't be reached.",
    };
  }
}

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

  if (draft.status === "loading") {
    return (
      <section aria-busy="true" className="notice-in mx-4 sm:mx-6 mb-6 rounded-md border border-rule px-5 py-4">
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
      <section role="status" className="notice-in mx-4 sm:mx-6 mb-6 rounded-md border border-ochre/40 bg-ochre-wash px-5 py-4">
        <h3 className="font-bold text-ochre">Draft unavailable</h3>
        <p className="mt-1">{draft.message}</p>
        <p className="mt-1 text-sm text-ink-soft">
          The review still works: compare the fields above, then approve or follow up by hand.
        </p>
        <Button className="mt-3" onClick={onRedraft}>
          Try again
        </Button>
      </section>
    );
  }

  async function copyNote() {
    if (draft.status !== "ready") return;
    try {
      await navigator.clipboard.writeText(draft.text);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <section className="notice-in mx-4 sm:mx-6 mb-6 rounded-md border border-rule px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-bold">
          <label htmlFor={textareaId}>Follow-up note</label>
        </h3>
        <p className="text-xs text-ink-faint">Drafted by {draft.model}</p>
      </div>
      <textarea
        id={textareaId}
        value={draft.text}
        onChange={(event) => onChange(event.target.value)}
        rows={8}
        spellCheck
        className="mt-2 block w-full resize-y rounded-md border border-rule-strong bg-white px-3 py-2.5 leading-relaxed text-ink focus:border-pen focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-pen"
      />
      <p className="mt-1.5 text-xs text-ink-soft">Edit it before you use it. Edits stay in this tab.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={copyNote}>{copy === "copied" ? "Copied" : "Copy note"}</Button>
        <Button variant="quiet" onClick={onRedraft}>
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
