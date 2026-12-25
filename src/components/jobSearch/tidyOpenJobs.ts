/**
 * What becomes of the closed ads on the open-jobs list once the job importer
 * has checked it: one that is in no other list goes to the skipped list, and
 * one that is in another list too — the shortlist, the jobs applied for —
 * just leaves the open-jobs list, and stays where else it is.
 *
 * Only that one list, by id, and only where the skipped list is in the data as
 * well: everywhere else a check marks what it found and changes nothing.
 */
import { useAppStore } from "@/store/appStore";
import { useClosedPostingsStore } from "@/store/closedPostingsStore";
import { OPEN_JOBS_BACKLOG_ID, SKIPPED_BACKLOG_ID } from "@/lib/autoPlace";
import type { Backlog, Hyperlink, WorkItem } from "@/types/models";

interface TidyState {
  workItems: Record<string, WorkItem>;
  backlogs: Record<string, Backlog>;
  hyperlinks?: Record<string, Hyperlink[]>;
}

export interface TidyPlan {
  sourceTreeId: string;
  targetTreeId: string;
  /** Closed and in no other list: to the skipped list. */
  move: string[];
  /** Closed and in another list too: off the open-jobs list only. */
  remove: string[];
  /** Closed, but left alone for the sake of the items under them. */
  left: string[];
}

/** Every item under this one, in whichever tree. */
function itemsUnder(workItems: Record<string, WorkItem>, id: string): WorkItem[] {
  const found = new Map<string, WorkItem>();
  const queue = [...(workItems[id]?.childrenIds ?? [])];
  while (queue.length > 0) {
    const next = queue.pop()!;
    const item = workItems[next];
    if (!item || next === id || found.has(next)) continue;
    found.set(next, item);
    queue.push(...item.childrenIds);
  }
  return [...found.values()];
}

/** What to do with these closed items, or null where the two lists are not both here. */
export function planOpenJobsTidy(state: TidyState, checkedListIds: string[], closedIds: string[]): TidyPlan | null {
  if (!checkedListIds.includes(OPEN_JOBS_BACKLOG_ID)) return null;
  const source = state.backlogs?.[OPEN_JOBS_BACKLOG_ID];
  const target = state.backlogs?.[SKIPPED_BACKLOG_ID];
  // An item holds one list per tree, which is what "in another list" goes by.
  if (!source || !target || source.treeId === target.treeId) return null;

  const closed = new Set(closedIds);
  const here = (item: WorkItem) => item.backlogAssignments?.[source.treeId] === source.id;
  const inThisTree = (item: WorkItem) => !!item.backlogAssignments?.[source.treeId];
  const inAnotherTree = (item: WorkItem) => Object.keys(item.backlogAssignments ?? {}).some((treeId) => treeId !== source.treeId);
  // A list that is really there: an item must not be left with nowhere to be found.
  const inAnotherList = (item: WorkItem) =>
    Object.entries(item.backlogAssignments ?? {}).some(([treeId, id]) => treeId !== source.treeId && state.backlogs[id]?.treeId === treeId);
  const openAd = (item: WorkItem) => !closed.has(item.id) && (state.hyperlinks?.[item.id]?.length ?? 0) > 0;

  const plan: TidyPlan = { sourceTreeId: source.treeId, targetTreeId: target.treeId, move: [], remove: [], left: [] };
  for (const id of closed) {
    const item = state.workItems[id];
    // Moved or deleted while the check was going.
    if (!item || !here(item)) continue;
    const under = itemsUnder(state.workItems, id);
    const underHere = under.filter(inThisTree);
    // An ad still open is not taken along with the closed one above it.
    if (underHere.some(openAd)) plan.left.push(id);
    else if (inAnotherList(item)) {
      // Taking an item out of a tree takes what is under it out too, and
      // deletes what is in no other.
      if (underHere.every(inAnotherList)) plan.remove.push(id);
      else plan.left.push(id);
    } else if (under.some(inAnotherTree)) {
      // A move takes along what is under the item, out of the lists it is in.
      plan.left.push(id);
    } else plan.move.push(id);
  }
  return plan;
}

/**
 * Tidy the open-jobs list, if it is one of the lists checked, as one undo
 * step. Returns what was done as a sentence, or null when nothing was.
 */
export function tidyOpenJobs(checkedListIds: string[], checkedItemIds: string[]): string | null {
  const app = useAppStore.getState();
  const store = useClosedPostingsStore.getState();
  const plan = planOpenJobsTidy(app, checkedListIds, checkedItemIds.filter((id) => store.closed.has(id)));
  if (!plan || plan.move.length + plan.remove.length === 0) return null;

  app.runBulk(() => {
    if (plan.remove.length > 0) {
      useAppStore.getState().removeWorkItemsFromTreeBulk(plan.remove.map((workItemId) => ({ workItemId, treeId: plan.sourceTreeId })));
    }
    if (plan.move.length > 0) {
      useAppStore.getState().moveWorkItemsToBacklog(plan.move, SKIPPED_BACKLOG_ID, plan.targetTreeId, "move", plan.sourceTreeId);
    }
  });
  // Skipped is all there is to say of those; the ones still on another list
  // keep their closed mark there.
  store.forget(plan.move);

  const open = app.backlogs[OPEN_JOBS_BACKLOG_ID].name;
  const skipped = app.backlogs[SKIPPED_BACKLOG_ID].name;
  return [
    plan.move.length > 0 ? `${plan.move.length} moved to ${skipped}.` : "",
    plan.remove.length > 0 ? `${plan.remove.length} taken off ${open} and kept in ${plan.remove.length === 1 ? "its" : "their"} other list${plan.remove.length === 1 ? "" : "s"}.` : "",
    plan.left.length > 0 ? `${plan.left.length} left in ${open} because of the items under ${plan.left.length === 1 ? "it" : "them"}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
