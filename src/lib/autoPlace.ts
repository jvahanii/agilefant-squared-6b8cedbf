import type { Backlog, Hyperlink, WorkItem } from "@/types/models";
import { deadlinePassed, titleDeadline } from "../../supabase/functions/_shared/deadlines";

/**
 * Where the job picker imports to, and how the list is left afterwards.
 *
 * Every posting chosen goes into one list. It used to be two — one for the
 * postings with a closing date, one for the rest — from when the date lived in
 * an item's name and a list could only be ordered by it. A deadline is a field
 * of its own now, so one list holds both and is kept in the order that used to
 * take two: the jobs with a deadline first, soonest at the top, then the jobs
 * without one, by name.
 *
 * The list is chosen per saved search and kept by id. Found by name, a rename
 * would make the import quietly stop.
 */

/** The part of a saved search that says where its picker imports to. */
export interface ImportListSettings {
  tree_id: string;
  auto_place_backlog_id?: string | null;
}

/**
 * The list the picker imports into, or null when the search has not chosen
 * one — or the one it chose has been deleted, or moved out of the search's tree.
 */
export function findImportList(
  backlogs: Record<string, Backlog>,
  search: ImportListSettings | null | undefined,
): string | null {
  const id = search?.auto_place_backlog_id;
  if (!search?.tree_id || !backlogs || !id) return null;
  return backlogs[id]?.treeId === search.tree_id ? id : null;
}

/**
 * The order the list is left in: the jobs with a deadline first, soonest at
 * the top, then the jobs without one — each group by name where nothing else
 * decides. `byName` is the list already in name order.
 *
 * Where the organization keeps deadlines as a field, that is a sort by
 * deadline that leaves name order standing among equals. Where it does not,
 * the date is the start of the name — "0930 Fennia - Product owner" — and name
 * order already is that order: digits sort ahead of letters.
 */
export function importListOrder<T extends Pick<WorkItem, "deadline">>(byName: T[], deadlinesAsField: boolean): T[] {
  if (!deadlinesAsField) return byName;
  const dated = byName.filter((item) => item.deadline);
  const undated = byName.filter((item) => !item.deadline);
  // A stable sort: two jobs closing the same day stay in name order.
  return [...dated.sort((a, b) => (a.deadline! < b.deadline! ? -1 : a.deadline! > b.deadline! ? 1 : 0)), ...undated];
}

/**
 * "Hae näitä seuraavaksi" — the shortlist of jobs to apply for next, in the
 * "MWB uuden työn saaminen" tree. The list a saved search mirrors into until it
 * chooses another, which is where the picker mirrored before the list could be
 * chosen.
 *
 * Kept by id for the same reason as the list above: found by name, a rename
 * would make the step quietly stop.
 */
export const DEFAULT_MIRROR_BACKLOG_ID = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-34431983";

/**
 * Where the postings switched on in the picker are mirrored: the list the
 * search chose, or the default when it has chosen none. Null when there is
 * nowhere to — the list is not in this organisation's data, or sits in the
 * tree being imported into. An item holds one list per tree, so it cannot be
 * mirrored within the same tree: filing it there would move it out of its own
 * list.
 */
export function findMirrorTarget(
  backlogs: Record<string, Backlog>,
  importTreeId: string,
  chosenBacklogId?: string | null,
): { backlogId: string; treeId: string } | null {
  const target = backlogs?.[chosenBacklogId || DEFAULT_MIRROR_BACKLOG_ID];
  if (!target || target.treeId === importTreeId) return null;
  return { backlogId: target.id, treeId: target.treeId };
}

/** A list and the tree it is in: an item holds one list per tree. */
export type ListInTree = { backlogId: string; treeId: string };

/**
 * "potentiaaliset", in a tree another organization shares with this one. The
 * second list a saved search mirrors into until it chooses another, or none.
 *
 * By id, like the shortlist: found by name, a rename would quietly stop it.
 */
export const DEFAULT_SECOND_MIRROR_BACKLOG_ID = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-24045a9a";

/**
 * What a search saves when it is to have no second list. Null already means
 * the default, as it does for the first list, so Nowhere needs a value of its
 * own — or a search that chose it would be back at the default next time.
 */
export const NO_SECOND_MIRROR = "none";

/**
 * A second list the postings switched on for it are mirrored to, beside the
 * first: a list in a tree another organization shares with this one, say, for
 * the jobs that are someone else's to apply for too. The list the search chose,
 * or the default until it chooses one; none once it has chosen Nowhere.
 *
 * Null when it has none, when the list is not in this organisation's data, or
 * when it sits in the tree imported into or in the first list's tree. An item
 * holds one list per tree, so a second mirror there would take the item out of
 * the list the first one filed it in.
 */
export function findSecondMirrorTarget(
  backlogs: Record<string, Backlog>,
  importTreeId: string,
  first: ListInTree | null,
  chosenBacklogId: string | null | undefined,
): ListInTree | null {
  if (chosenBacklogId === NO_SECOND_MIRROR) return null;
  const target = backlogs?.[chosenBacklogId || DEFAULT_SECOND_MIRROR_BACKLOG_ID];
  if (!target || target.treeId === importTreeId || target.treeId === first?.treeId) return null;
  return { backlogId: target.id, treeId: target.treeId };
}

/**
 * "Lanka vetämässä" — the jobs applied for and waiting on an answer, in the
 * same tree as the shortlist. The picker says when a posting it has found is
 * already there, as it does for the shortlist: a job applied for is as much
 * one not to import again as a job about to be.
 *
 * By id, like the shortlist: found by name, a rename would quietly stop it.
 */
export const APPLIED_BACKLOG_ID = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-68b369f2";

/** The list of open job ads the importer fills and, once checked, clears of closed ones (jobSearch/tidyOpenJobs.ts). */
export const OPEN_JOBS_BACKLOG_ID = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-eb2c6f3f";

/**
 * "Skipattu" — the jobs not applied for, in the same tree as the shortlist.
 * Where the closed ads of the open-jobs list go. By id, like the others.
 */
export const SKIPPED_BACKLOG_ID = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-40dd3b84";

/**
 * The lists outside the import tree that the picker says a posting is already
 * in: the ones it mirrors to, in order, then the applied-for list and the
 * skipped one — or a closed job moved there would come back as new. Each only if
 * it is in this organisation's data and not in the tree being imported into —
 * where a posting is in that tree, the search itself says. An item holds one
 * list per tree, so where two of these share a tree a posting is in at most one.
 */
export function listsShownInPicker(
  backlogs: Record<string, Backlog>,
  importTreeId: string,
  mirrors: (ListInTree | null)[],
): ListInTree[] {
  const lists = mirrors.filter((m): m is ListInTree => !!m);
  for (const id of [APPLIED_BACKLOG_ID, SKIPPED_BACKLOG_ID]) {
    const list = backlogs?.[id];
    if (list && list.treeId !== importTreeId && !lists.some((l) => l.backlogId === list.id)) {
      lists.push({ backlogId: list.id, treeId: list.treeId });
    }
  }
  return lists;
}

/**
 * The addresses of the postings already in a list: the links of every item
 * filed there. A job ad is known by its link, which is what the picker's rows
 * carry too — so this says which of the rows are already in that list.
 *
 * The list is named by id and by the tree it is in, as findMirrorTarget hands
 * it over: an item holds one list per tree, and it is in this one when that is
 * the list it holds for this tree.
 */
export function postingUrlsIn(
  workItems: Record<string, Pick<WorkItem, "id" | "backlogAssignments">> | undefined,
  hyperlinks: Record<string, Pick<Hyperlink, "url">[]> | undefined,
  list: { backlogId: string; treeId: string } | null,
): Set<string> {
  const urls = new Set<string>();
  if (!list || !workItems || !hyperlinks) return urls;
  for (const item of Object.values(workItems)) {
    if (item.backlogAssignments?.[list.treeId] !== list.backlogId) continue;
    for (const link of hyperlinks[item.id] ?? []) urls.add(link.url);
  }
  return urls;
}

/** How long the import's summary stays on screen. */
export const AUTO_PLACE_TOAST_MS = 10_000;

/**
 * How many of these job ads are still open. An ad counts as closed when its
 * deadline — or, without deadlines, the date its title starts with — has gone by, or when a posting check has
 * marked it closed — the same two sources the list's own closed marks use.
 * The title date is the one that always holds: it needs no request, so it
 * covers the boards that will not answer one.
 */
/**
 * Whether a job ad has a closing date at all: its deadline, or — where the
 * organization keeps none — the date its name starts with.
 */
export function hasClosingDate(
  item: Pick<WorkItem, "title" | "deadline">,
  now: Date | string | number = Date.now(),
): boolean {
  return !!(item.deadline ?? titleDeadline(item.title, now));
}

export function countOpenAds(
  items: Pick<WorkItem, "id" | "title" | "deadline">[],
  closedIds: ReadonlySet<string>,
  now: Date | string | number = Date.now(),
): number {
  return items.filter((item) => !closedIds.has(item.id) && !deadlinePassed(item.deadline ?? titleDeadline(item.title, now), now)).length;
}
