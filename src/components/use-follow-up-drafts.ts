import { useCallback, useRef, useState } from "react";
import type { PoVersion } from "@/logic/types";

export interface ReadyDraft {
  status: "ready";
  text: string;
  model: string;
  /** Set when asking for a new draft failed; the note itself is unchanged. */
  error?: string;
}

export type DraftState =
  /** `previous` is the note on screen while a new draft is on its way. */
  | { status: "loading"; previous?: ReadyDraft }
  | ReadyDraft
  | { status: "unavailable"; message: string };

export function draftKey(po: PoVersion): string {
  return `${po.poId}@v${po.version}`;
}

/**
 * Asks the server for a draft. Never throws: every failure becomes an
 * "unavailable" state. `fresh` asks for a new draft instead of a saved one.
 */
export async function requestFollowUp(
  po: PoVersion,
  fresh: boolean,
): Promise<ReadyDraft | { status: "unavailable"; message: string }> {
  try {
    const response = await fetch("/api/draft-followup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poId: po.poId, version: po.version, fresh }),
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

/**
 * Follow-up drafts, one per PO version, so switching orders keeps edits.
 * Only the latest request for a version may write its result: a slow answer
 * to an earlier request, or one that lands after a reset, is dropped. If
 * asking for a new draft fails, the note already on screen (with any edits)
 * stays, with the error beside it.
 */
export function useFollowUpDrafts() {
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const latestRequest = useRef(new Map<string, number>());
  const requestCount = useRef(0);

  const request = useCallback(async (po: PoVersion, fresh: boolean) => {
    const key = draftKey(po);
    const id = ++requestCount.current;
    latestRequest.current.set(key, id);
    setDrafts((all) => {
      const current = all[key];
      const previous = current?.status === "ready" ? { ...current, error: undefined } : undefined;
      return { ...all, [key]: { status: "loading", previous } };
    });

    const result = await requestFollowUp(po, fresh);
    if (latestRequest.current.get(key) !== id) return;
    setDrafts((all) => {
      const current = all[key];
      const previous = current?.status === "loading" ? current.previous : undefined;
      const next: DraftState =
        result.status === "unavailable" && previous ? { ...previous, error: result.message } : result;
      return { ...all, [key]: next };
    });
  }, []);

  const edit = useCallback((po: PoVersion, text: string) => {
    const key = draftKey(po);
    setDrafts((all) => {
      const draft = all[key];
      return draft?.status === "ready" ? { ...all, [key]: { ...draft, text, error: undefined } } : all;
    });
  }, []);

  const reset = useCallback(() => {
    latestRequest.current.clear();
    setDrafts({});
  }, []);

  return { drafts, request, edit, reset };
}
