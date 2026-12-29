/**
 * How a backlog's list orders its top-level items.
 *
 * Rank is the order stored for everyone. Every other mode is a view: it
 * rearranges what this browser shows and writes nothing, until someone chooses
 * to save the order as rank. Only the top level is ever resorted — children
 * always keep their rank order.
 *
 * Every mode falls back on rank, then id, so items that tie keep the order they
 * already had, and the result is the same on every render.
 */
import type { WorkItem } from "@/types/models";
import { byRank } from "@/lib/workItemRows";

export type ListSortMode =
  | "rank"
  | "name-asc"
  | "name-desc"
  | "status"
  | "team"
  | "rating-desc"
  | "deadline-asc"
  | "deadline-rating"
  | "created-desc"
  | "created-asc";

export const LIST_SORT_MODES: { mode: ListSortMode; label: string }[] = [
  { mode: "rank", label: "Rank" },
  { mode: "name-asc", label: "Name A→Z" },
  { mode: "name-desc", label: "Name Z→A" },
  { mode: "status", label: "Status" },
  { mode: "team", label: "Team A→Z" },
  // Offered only where the organization has ratings on; see ratingsVisible.
  { mode: "rating-desc", label: "Rating ★ best first" },
  // Offered only where the organization has deadlines on.
  { mode: "deadline-asc", label: "Deadline, soonest first" },
  // Offered only where it has both: what is due first, and of the things due
  // the same day, the best first.
  { mode: "deadline-rating", label: "Deadline, then rating ★" },
  // Offered only where the organization has created dates on.
  { mode: "created-desc", label: "Created, newest first" },
  { mode: "created-asc", label: "Created, oldest first" },
];

/**
 * Modes worth offering: rating only where the organization rates its items,
 * deadline only where it uses deadlines — deadline-then-rating only where it
 * does both — and created only where it shows them.
 */
export function listSortModes(
  ratingsEnabled: boolean,
  deadlinesEnabled = false,
  createdDatesEnabled = false,
): { mode: ListSortMode; label: string }[] {
  return LIST_SORT_MODES.filter(
    (m) =>
      (ratingsEnabled || m.mode !== "rating-desc") &&
      (deadlinesEnabled || m.mode !== "deadline-asc") &&
      ((deadlinesEnabled && ratingsEnabled) || m.mode !== "deadline-rating") &&
      (createdDatesEnabled || !isCreatedSort(m.mode)),
  );
}

/** The two orders that read an item's created date. */
export function isCreatedSort(mode: ListSortMode): boolean {
  return mode === "created-desc" || mode === "created-asc";
}

export function isListSortMode(value: unknown): value is ListSortMode {
  return LIST_SORT_MODES.some((m) => m.mode === value);
}

export function listSortLabel(mode: ListSortMode): string {
  return LIST_SORT_MODES.find((m) => m.mode === mode)?.label ?? "Rank";
}

/** What the non-rank modes need to know beyond the items themselves. */
export interface ListSortContext {
  /** Team ids per work item. */
  teamsByItem: Record<string, string[]>;
  /** Team name per team id. */
  teamNames: Record<string, string>;
  /**
   * Where an item's status sorts (statusSortPositions), or null when the
   * status is not in its own backlog's status list.
   */
  statusPosition: (item: WorkItem) => number | null;
}

/** What is being worked on first, what is finished last. */
const STATUS_SORT_POSITION: Record<string, number> = {
  in_progress: 0,
  pending: 1,
  blocked: 2,
  // 3 up to 4: a list's own statuses.
  not_started: 4,
  done: 5,
};

/**
 * Where each of a list's statuses comes when sorting by status: In progress,
 * Pending, Blocked, Not started, Done (2026-12-29), whatever the list calls
 * them and in whatever order its board has them. A list's own statuses keep
 * their order among themselves, between Blocked and Not started — or after
 * Done, where the list has them after Done. The numbers compare across lists,
 * so search results from several lists sort by the same rule.
 *
 * `statuses` is in the list's own order.
 */
export function statusSortPositions(statuses: ReadonlyArray<{ key: string }>): Map<string, number> {
  const doneAt = statuses.findIndex((s) => s.key === "done");
  return new Map(
    statuses.map(({ key }, i) => {
      const own = i / statuses.length;
      return [key, STATUS_SORT_POSITION[key] ?? (doneAt >= 0 && i > doneAt ? 6 + own : 3 + own)];
    }),
  );
}

// Natural order, so "Item 2" comes before "Item 10", and case is ignored.
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The alphabetically first team name on an item, or null for none. */
function firstTeamName(item: WorkItem, ctx: ListSortContext): string | null {
  const names = (ctx.teamsByItem[item.id] ?? [])
    .map((id) => ctx.teamNames[id])
    .filter((name): name is string => !!name);
  if (names.length === 0) return null;
  return names.sort(collator.compare)[0];
}

/** Put nulls last, compare the rest with `compare`. */
function nullsLast<T>(a: T | null, b: T | null, compare: (x: T, y: T) => number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compare(a, b);
}

/**
 * `items` with the ones in `atTop` moved to the front, each group keeping its
 * order: a finished closed-ads check puts the closed ones first in whatever
 * order the list is sorted by. Returns a new array.
 */
export function atTopFirst<T extends { id: string }>(items: readonly T[], atTop: ReadonlySet<string>): T[] {
  if (atTop.size === 0) return [...items];
  return [...items.filter((item) => atTop.has(item.id)), ...items.filter((item) => !atTop.has(item.id))];
}

// Soonest first — gone-by ones lead, still to be dealt with — and items with
// no deadline after every one that has one.
const byDeadline = (a: WorkItem, b: WorkItem) =>
  nullsLast(a.deadline ?? null, b.deadline ?? null, (x, y) => (x < y ? -1 : x > y ? 1 : 0));

// Five stars first, unrated last — an unrated item is one nobody has judged,
// not one judged worthless.
const byRating = (a: WorkItem, b: WorkItem) => nullsLast(a.rating ?? null, b.rating ?? null, (x, y) => y - x);

/** The top-level items in the order the mode puts them. Returns a new array. */
export function sortTopLevel(
  items: readonly WorkItem[],
  mode: ListSortMode,
  treeId: string,
  ctx: ListSortContext,
): WorkItem[] {
  const rank = byRank(treeId);
  const primary = ((): ((a: WorkItem, b: WorkItem) => number) => {
    switch (mode) {
      case "name-asc":
        return (a, b) => collator.compare(a.title ?? "", b.title ?? "");
      case "name-desc":
        return (a, b) => collator.compare(b.title ?? "", a.title ?? "");
      case "status": {
        const positions = new Map(items.map((item) => [item.id, ctx.statusPosition(item)]));
        return (a, b) => nullsLast(positions.get(a.id) ?? null, positions.get(b.id) ?? null, (x, y) => x - y);
      }
      case "rating-desc":
        return byRating;
      case "deadline-asc":
        return byDeadline;
      case "deadline-rating":
        // What is due first; among the things due the same day — and among
        // those with no deadline at all — the best rated first.
        return (a, b) => byDeadline(a, b) || byRating(a, b);
      case "created-desc":
        // Newest first. Items whose day was never recorded come last either
        // way: unknown is not "oldest", and not "newest" either.
        return (a, b) => nullsLast(a.createdOn ?? null, b.createdOn ?? null, (x, y) => (x < y ? 1 : x > y ? -1 : 0));
      case "created-asc":
        return (a, b) => nullsLast(a.createdOn ?? null, b.createdOn ?? null, (x, y) => (x < y ? -1 : x > y ? 1 : 0));
      case "team": {
        const names = new Map(items.map((item) => [item.id, firstTeamName(item, ctx)]));
        return (a, b) => nullsLast(names.get(a.id) ?? null, names.get(b.id) ?? null, collator.compare);
      }
      default:
        return () => 0;
    }
  })();
  return [...items].sort((a, b) => primary(a, b) || rank(a, b));
}
