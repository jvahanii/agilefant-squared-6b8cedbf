/**
 * Trees and lists that have appeared since the page was drawn — a tree another
 * organisation has just shared with this one, a list someone added elsewhere —
 * put on the page as soon as a refresh has read them.
 *
 * A start from the copy kept in the browser shows that copy and fetches again
 * behind it, and the fetch used to change nothing on the screen until every
 * item had arrived too. The items are the slow part. On 2026-12-19 a tree
 * another organisation shared with "Agilefant" took more than a minute and two
 * reloads to appear there, though its lists had been read within seconds: the
 * database was stalling (5 to 28 seconds a request, statement timeouts), the
 * organisation's own items took two tries to read, and on the second start a
 * queued rank save held the refresh back for half a minute. The person told
 * the tree was now shared saw nothing there, and said so.
 *
 * Only what the page lacks is added; nothing on it is changed or taken away.
 * That is the whole refresh's to do once it has everything, and it may not do
 * it at all — when the reader has edited meanwhile — so what is shown early
 * must be right whatever the rest turns out to be. A tree or list that exists
 * is right to show.
 */
import type { Backlog, BacklogTree } from "@/types/models";

export interface Structure {
  backlogs: Record<string, Backlog>;
  backlogTrees: Record<string, BacklogTree>;
}

/**
 * The page's trees and lists with those of `fetched` it lacks added, each new
 * list under its parent or tree in rank order; null when there are none.
 * `fetched` is a cleaned structure as a load builds it (sanitizeData), each
 * list already among its parent's children or its tree's top-level lists.
 *
 * `deletedHere` names what this page deleted a moment ago: missing from it
 * for that reason, and read back only because the database had not yet seen
 * the delete. Those, and the lists of such a tree, are not brought back.
 */
export function withArrivedStructure(
  current: Structure,
  fetched: Structure,
  deletedHere: (id: string) => boolean = () => false,
): Structure | null {
  const newTreeIds = new Set(
    Object.keys(fetched.backlogTrees).filter((id) => !current.backlogTrees[id] && !deletedHere(id)),
  );
  const newBacklogIds = new Set(
    Object.keys(fetched.backlogs).filter((id) => {
      if (current.backlogs[id] || deletedHere(id)) return false;
      const { treeId, parentId } = fetched.backlogs[id];
      if (deletedHere(treeId) || (parentId && deletedHere(parentId))) return false;
      return !!current.backlogTrees[treeId] || newTreeIds.has(treeId);
    }),
  );
  if (newTreeIds.size === 0 && newBacklogIds.size === 0) return null;

  const backlogs = { ...current.backlogs };
  const backlogTrees = { ...current.backlogTrees };
  const byRank = (ids: string[]) => [...ids].sort((a, b) => (backlogs[a]?.rank ?? 0) - (backlogs[b]?.rank ?? 0));

  // A new list's children and a new tree's lists, as fetched — but only the
  // new ones. A list the page has already sits under its parent here; were it
  // listed under a new one as well, it would be drawn twice.
  for (const id of newBacklogIds) {
    const backlog = fetched.backlogs[id];
    backlogs[id] = { ...backlog, childrenIds: backlog.childrenIds.filter((c) => newBacklogIds.has(c)) };
  }
  for (const id of newTreeIds) {
    const tree = fetched.backlogTrees[id];
    backlogTrees[id] = { ...tree, rootBacklogIds: tree.rootBacklogIds.filter((b) => newBacklogIds.has(b)) };
  }

  // A new list under a parent, or in a tree, that the page already has.
  for (const id of newBacklogIds) {
    const { parentId, treeId } = backlogs[id];
    if (parentId) {
      const parent = backlogs[parentId];
      if (newBacklogIds.has(parentId) || !parent || parent.childrenIds.includes(id)) continue;
      backlogs[parentId] = { ...parent, childrenIds: byRank([...parent.childrenIds, id]) };
      continue;
    }
    const tree = backlogTrees[treeId];
    if (newTreeIds.has(treeId) || !tree || tree.rootBacklogIds.includes(id)) continue;
    backlogTrees[treeId] = { ...tree, rootBacklogIds: byRank([...tree.rootBacklogIds, id]) };
  }

  return { backlogs, backlogTrees };
}
