import { create } from "zustand";
import { statusSortPositions } from "@/lib/listSort";
import { dueDay } from "@/lib/searchFilters";
import { getEffectiveStatuses } from "@/store/backlogStatusesStore";
import type { WorkItem } from "@/types/models";

/**
 * The order of search results (2026-12-18). Best match is what the search
 * itself ranks by (lib/itemSearch.ts); the others reorder the same results,
 * keeping the best match first among equals. Lists found by name have none
 * of these, so they follow the items.
 *
 * One choice for every search, kept in this browser like a list's sort. The
 * label and team filter results take the same choice, their own first order
 * being by name.
 */
export type SearchSortMode = "match" | "status" | "deadline" | "created-desc" | "created-asc";

export const SEARCH_SORT_MODES: ReadonlyArray<{ mode: SearchSortMode; label: string }> = [
  { mode: "match", label: "Best match" },
  { mode: "status", label: "Status" },
  { mode: "deadline", label: "Deadline, soonest first" },
  { mode: "created-desc", label: "Created, newest first" },
  { mode: "created-asc", label: "Created, oldest first" },
];

/** Deadline where the organisation uses deadlines, created where it shows created dates. */
export function searchSortModes(deadlinesEnabled: boolean, createdDatesEnabled: boolean) {
  return SEARCH_SORT_MODES.filter(
    ({ mode }) =>
      (deadlinesEnabled || mode !== "deadline") &&
      (createdDatesEnabled || (mode !== "created-desc" && mode !== "created-asc")),
  );
}

export function searchSortLabel(mode: SearchSortMode): string {
  return SEARCH_SORT_MODES.find((m) => m.mode === mode)?.label ?? "Best match";
}

/** A mode switched off since it was chosen falls back to best match. */
export function effectiveSearchSort(mode: SearchSortMode, deadlinesEnabled: boolean, createdDatesEnabled: boolean): SearchSortMode {
  return searchSortModes(deadlinesEnabled, createdDatesEnabled).some((m) => m.mode === mode) ? mode : "match";
}

const STORAGE_KEY = "search-sort-v1";

function readStored(): SearchSortMode {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return SEARCH_SORT_MODES.some((m) => m.mode === value) ? (value as SearchSortMode) : "match";
  } catch {
    return "match";
  }
}

export const useSearchSortStore = create<{ mode: SearchSortMode; setMode: (mode: SearchSortMode) => void }>((set) => ({
  mode: readStored(),
  setMode: (mode) => {
    try {
      if (mode === "match") localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* The choice still holds for this session. */
    }
    set({ mode });
  },
}));

/** Where the item's status sorts, by the same rule as a list's status sort; null when its list has no such status. */
export function statusPositionInList(item: Pick<WorkItem, "status">, backlogId: string): number | null {
  return statusSortPositions(getEffectiveStatuses(backlogId)).get(item.status) ?? null;
}

type Sortable = { kind: "workitem"; item: WorkItem; backlogId: string } | { kind: "backlog" };

/** Put nulls last, compare the rest with `compare`. */
function nullsLast<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compare(a, b);
}

const byText = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

/**
 * `results`, already in best-match order, in the order `mode` puts them.
 * `statusPosition` is where the item's status sorts (statusPositionInList), or
 * null when its list has no such status. Returns a new array.
 */
export function sortSearchResults<T extends Sortable>(
  results: readonly T[],
  mode: SearchSortMode,
  statusPosition: (item: WorkItem, backlogId: string) => number | null,
  now: Date = new Date(),
): T[] {
  if (mode === "match") return [...results];
  const key = (r: T): string | number | null => {
    if (r.kind !== "workitem") return null;
    switch (mode) {
      case "status":
        return statusPosition(r.item, r.backlogId);
      case "deadline":
        return dueDay(r.item, now) ?? null;
      default:
        return r.item.createdOn ?? null;
    }
  };
  const keyed = results.map((r, i) => ({ r, i, k: key(r) }));
  keyed.sort((a, b) => {
    // Lists after every item, whatever the order.
    if (a.r.kind !== b.r.kind) return a.r.kind === "workitem" ? -1 : 1;
    const order =
      mode === "status"
        ? nullsLast(a.k as number | null, b.k as number | null, (x, y) => x - y)
        : mode === "created-desc"
          ? nullsLast(a.k as string | null, b.k as string | null, (x, y) => byText(y, x))
          : nullsLast(a.k as string | null, b.k as string | null, byText);
    return order || a.i - b.i;
  });
  return keyed.map(({ r }) => r);
}
