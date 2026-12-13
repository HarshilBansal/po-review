import "server-only";

// Drafts are saved per PO version. The inputs for a version never change, so
// every reviewer can share one draft: it appears at once and spends no
// free-tier quota. "Draft again" skips the cache and replaces the entry.
// The cache lives in the server instance's memory, so a cold start begins empty.

const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 32;

export interface SavedDraft {
  note: string;
  model: string;
}

const saved = new Map<string, SavedDraft & { savedAt: number }>();

export function findSavedDraft(key: string, now = Date.now()): SavedDraft | undefined {
  const entry = saved.get(key);
  if (!entry) return undefined;
  if (now - entry.savedAt > TTL_MS) {
    saved.delete(key);
    return undefined;
  }
  return { note: entry.note, model: entry.model };
}

export function saveDraft(key: string, draft: SavedDraft, now = Date.now()): void {
  saved.delete(key);
  saved.set(key, { ...draft, savedAt: now });
  while (saved.size > MAX_ENTRIES) {
    const oldest = saved.keys().next().value;
    if (oldest === undefined) break;
    saved.delete(oldest);
  }
}

export function clearSavedDrafts(): void {
  saved.clear();
}
