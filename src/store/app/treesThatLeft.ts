/**
 * Trees that left this page because a share was removed here: a tree another
 * organisation shared with this one, removed from it in the Share dialog
 * (ShareTreeDialog), with or without a copy.
 *
 * The page lets go of the tree at once (leaveTree in appStore.ts). But a fetch
 * begun before the removal has read it all the same — a refresh behind the
 * page, or the first load — and would put it back as it lands: in the early
 * show of new trees (arrivedStructure.ts), or with the whole result. So what a
 * fetch has read is cut back by the trees that left after that fetch began.
 *
 * This is not the guard for deleted lists and trees (deletedContainers.ts).
 * That one also keeps this browser from saving a tree's lists for a day, so a
 * tree shared again within the day would lose every list edit made in it. Here
 * the order counts, not the time: a fetch begun after the removal reads the
 * shares as they are then, and shows the tree again if it has been shared again.
 */
import type { Backlog, BacklogTree, Hyperlink, WorkItem } from "@/types/models";
import { ensureCleanId } from "./hierarchy";

let removals = 0;
const leftAt = new Map<string, number>();

/** Where the removals stand. A fetch takes this as it begins. */
export function removalsSoFar(): number {
  return removals;
}

/** The tree has left this page. */
export function markTreeLeft(treeId: string): void {
  leftAt.set(treeId, ++removals);
}

/** Whether the tree left this page after a fetch that began at `since`. */
export function leftSince(treeId: string, since: number): boolean {
  const at = leftAt.get(treeId);
  return at !== undefined && at > since;
}

/** Whose an item is: the organisation on its row, or else its id's prefix. */
const ownerOf = (item: WorkItem) => item.organizationId ?? item.id.split("::")[0];

/**
 * What a fetch begun at `since` read, less the trees that have left since: no
 * tree, none of its lists, and none of another organisation's items that were
 * only there — as a fetch begun after the removal reads it. Before
 * sanitizeData, which then drops the remaining items' places in those trees as
 * it does for any tree a fetch did not bring.
 */
export function withoutTreesThatLeft<
  T extends { backlogs: Record<string, Backlog>; backlogTrees: Record<string, BacklogTree>; workItems?: Record<string, WorkItem> },
>(fetched: T, since: number, orgId: string): T {
  if (removals <= since) return fetched;
  const gone = (treeId: string) => leftSince(ensureCleanId(treeId, orgId), since);
  const trees = Object.entries(fetched.backlogTrees);
  const lists = Object.entries(fetched.backlogs);
  if (!trees.some(([id]) => gone(id)) && !lists.some(([, b]) => gone(b.treeId))) return fetched;
  const cut = {
    ...fetched,
    backlogTrees: Object.fromEntries(trees.filter(([id]) => !gone(id))),
    backlogs: Object.fromEntries(lists.filter(([, b]) => !gone(b.treeId))),
  } as T;
  if (fetched.workItems) {
    cut.workItems = Object.fromEntries(
      Object.entries(fetched.workItems).filter(([, item]) => {
        const places = Object.keys(item.backlogAssignments ?? {});
        return ownerOf(item) === orgId || places.length === 0 || !places.every(gone);
      }),
    );
  }
  return cut;
}

interface PageData {
  workItems: Record<string, WorkItem>;
  backlogs: Record<string, Backlog>;
  backlogTrees: Record<string, BacklogTree>;
  hyperlinks: Record<string, Hyperlink[]>;
  selectedTreeId: string | null;
  selectedBacklogIds: string[];
  selectedWorkItemIds: string[];
}

/**
 * The page without a tree it no longer has, as the next load will have it: no
 * tree, none of its lists, and no place in them for any item. Another
 * organisation's items that were only there are gone; this organisation's own
 * stay, as a load keeps them. Whatever was selected in the tree is let go.
 * Null when the page does not have the tree.
 */
export function withoutTree(page: PageData, treeId: string, orgId: string): Partial<PageData> | null {
  if (!page.backlogTrees[treeId]) return null;
  const lists = new Set(Object.values(page.backlogs).filter((b) => b.treeId === treeId).map((b) => b.id));
  // A rank map (list id → rank) without the tree's lists.
  const without = (ranks: Record<string, number>) =>
    Object.fromEntries(Object.entries(ranks).filter(([listId]) => !lists.has(listId)));

  const workItems = { ...page.workItems };
  const hyperlinks = { ...page.hyperlinks };
  const dropped = new Set<string>();
  for (const item of Object.values(page.workItems)) {
    const placed = !!item.backlogAssignments[treeId];
    const overridden = !!item.parentIds && treeId in item.parentIds;
    if (!placed && !overridden) continue;
    const backlogAssignments = { ...item.backlogAssignments };
    delete backlogAssignments[treeId];
    if (ownerOf(item) !== orgId && Object.keys(backlogAssignments).length === 0) {
      dropped.add(item.id);
      delete workItems[item.id];
      delete hyperlinks[item.id];
      continue;
    }
    const parentIds = item.parentIds && { ...item.parentIds };
    if (parentIds) delete parentIds[treeId];
    workItems[item.id] = {
      ...item,
      backlogAssignments,
      ranks: without(item.ranks),
      boardRanks: item.boardRanks && without(item.boardRanks),
      parentIds: parentIds && Object.keys(parentIds).length > 0 ? parentIds : undefined,
    };
  }

  const backlogs = { ...page.backlogs };
  for (const id of lists) delete backlogs[id];
  const backlogTrees = { ...page.backlogTrees };
  delete backlogTrees[treeId];

  const wasSelected = page.selectedTreeId === treeId;
  return {
    workItems,
    backlogs,
    backlogTrees,
    hyperlinks,
    selectedTreeId: wasSelected ? null : page.selectedTreeId,
    selectedBacklogIds: wasSelected ? [] : page.selectedBacklogIds.filter((id) => !lists.has(id)),
    selectedWorkItemIds: wasSelected ? [] : page.selectedWorkItemIds.filter((id) => !dropped.has(id)),
  };
}

/** Forget every removal (between tests). */
export function forgetTreesThatLeft(): void {
  removals = 0;
  leftAt.clear();
}
