/**
 * A tree or list that appears while the page is open — a tree another
 * organisation has just shared with this one, a list added elsewhere — is on
 * the page as soon as a refresh behind it has read the trees and lists, not
 * once every item has come too (src/store/app/arrivedStructure.ts).
 *
 * On 2026-12-19 a tree shared with an organisation took more than a minute and
 * two reloads to appear there. Its lists were read within seconds; the page
 * waited for the items, and the database was stalling.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAppStore } from "@/store/appStore";
import { loadFromSupabase as loadDataFromSupabase } from "@/store/supabaseSync";
import { withArrivedStructure, type Structure } from "@/store/app/arrivedStructure";
import { markContainersDeleted, forgetDeletedContainers } from "@/store/deletedContainers";
import type { Backlog, BacklogTree } from "@/types/models";

vi.mock("@/store/supabaseSync", () => ({
  loadFromSupabase: vi.fn(),
  upsertWorkItem: vi.fn(),
  upsertWorkItems: vi.fn().mockResolvedValue(true),
  upsertWorkItemBacklogRankRows: vi.fn().mockResolvedValue(true),
  upsertWorkItemBacklogRankRowsDetailed: vi.fn().mockResolvedValue({ ok: true, missingWorkItemIds: [] }),
  upsertWorkItemBoardRankRows: vi.fn().mockResolvedValue(true),
  upsertWorkItemBoardRankRowsDetailed: vi.fn().mockResolvedValue({ ok: true, missingWorkItemIds: [] }),
  deleteWorkItemBoardRanks: vi.fn().mockResolvedValue(undefined),
  deleteWorkItems: vi.fn(),
  restoreWorkItems: vi.fn().mockResolvedValue(true),
  deleteWorkItemBacklogRanks: vi.fn(),
  upsertBacklog: vi.fn(),
  updateBacklogViewMode: vi.fn(),
  upsertBacklogs: vi.fn(),
  deleteBacklogs: vi.fn(),
  upsertBacklogTree: vi.fn(),
  deleteBacklogTree: vi.fn(),
  upsertBacklogTrees: vi.fn(),
  resetOrgData: vi.fn(),
  loadHyperlinksForWorkItems: vi.fn().mockResolvedValue({}),
  upsertHyperlink: vi.fn(),
  deleteHyperlink: vi.fn(),
  registerWorkItemRenameCallback: vi.fn(),
}));
vi.mock("@/store/changeLog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/store/changeLog")>()),
  loadChangeLog: vi.fn().mockResolvedValue([]),
  insertChangeLogEntry: vi.fn().mockResolvedValue(undefined),
}));

const tree = (id: string, rootBacklogIds: string[], rank = 0, name = id): BacklogTree => ({
  id, name, rootBacklogIds, rank, pointsEnabled: null,
});
const list = (id: string, treeId: string, parentId: string | null, rank: number, childrenIds: string[] = []): Backlog => ({
  id, name: id, parentId, childrenIds, treeId, rank, boardHiddenStatusKeys: [], viewMode: "list",
});
const structure = (trees: BacklogTree[], lists: Backlog[]): Structure => ({
  backlogTrees: Object.fromEntries(trees.map((t) => [t.id, t])),
  backlogs: Object.fromEntries(lists.map((b) => [b.id, b])),
});

describe("withArrivedStructure", () => {
  const a1 = list("A::a1", "A::tree", null, 0);
  const pageTree = tree("A::tree", [a1.id]);

  it("finds nothing to add when the page has every tree and list", () => {
    const page = structure([pageTree], [a1]);
    expect(withArrivedStructure(page, structure([tree("A::tree", [a1.id])], [list("A::a1", "A::tree", null, 0)]))).toBeNull();
  });

  it("adds a tree shared with the organisation, with its lists, and leaves the page's own trees as they were", () => {
    const page = structure([pageTree], [a1]);
    const s1 = list("P::s1", "P::tree", null, 0, ["P::s2"]);
    const s2 = list("P::s2", "P::tree", "P::s1", 0);
    const fetched = structure([tree("A::tree", [a1.id]), tree("P::tree", [s1.id])], [a1, s1, s2]);

    const next = withArrivedStructure(page, fetched)!;
    expect(next.backlogTrees["P::tree"].rootBacklogIds).toEqual(["P::s1"]);
    expect(next.backlogs["P::s1"].childrenIds).toEqual(["P::s2"]);
    expect(next.backlogs["P::s2"].parentId).toBe("P::s1");
    // The same objects: nothing on the page was rewritten.
    expect(next.backlogTrees["A::tree"]).toBe(pageTree);
    expect(next.backlogs["A::a1"]).toBe(a1);
  });

  it("puts a list added to a tree the page has among that tree's lists, in rank order", () => {
    const first = list("A::first", "A::tree", null, 0);
    const third = list("A::third", "A::tree", null, 2);
    const page = structure([tree("A::tree", [first.id, third.id])], [first, third]);
    const second = list("A::second", "A::tree", null, 1);
    const fetched = structure([tree("A::tree", [first.id, second.id, third.id])], [first, second, third]);

    const next = withArrivedStructure(page, fetched)!;
    expect(next.backlogTrees["A::tree"].rootBacklogIds).toEqual(["A::first", "A::second", "A::third"]);
  });

  it("puts a list added under a list the page has among its children, in rank order", () => {
    const c1 = list("A::c1", "A::tree", "A::a1", 0);
    const c3 = list("A::c3", "A::tree", "A::a1", 2);
    const parent = list("A::a1", "A::tree", null, 0, [c1.id, c3.id]);
    const page = structure([pageTree], [parent, c1, c3]);
    const c2 = list("A::c2", "A::tree", "A::a1", 1);
    const fetched = structure([pageTree], [list("A::a1", "A::tree", null, 0, [c1.id, c2.id, c3.id]), c1, c2, c3]);

    const next = withArrivedStructure(page, fetched)!;
    expect(next.backlogs["A::a1"].childrenIds).toEqual(["A::c1", "A::c2", "A::c3"]);
  });

  it("changes and takes away nothing the page has: that is the whole refresh's to do", () => {
    const other = tree("A::other", []);
    const page = structure([tree("A::tree", [a1.id], 0, "Old name"), other], [a1]);
    const fetched = structure([tree("A::tree", [a1.id], 0, "New name"), tree("P::tree", [])], [a1]);

    const next = withArrivedStructure(page, fetched)!;
    expect(next.backlogTrees["A::tree"].name).toBe("Old name");
    expect(next.backlogTrees["A::other"]).toBe(other);
    expect(next.backlogTrees["P::tree"]).toBeDefined();
  });

  it("does not draw a list twice when the fetch has it under a new list", () => {
    const moved = list("A::moved", "A::tree", null, 1);
    const page = structure([tree("A::tree", [a1.id, moved.id])], [a1, moved]);
    // Moved under a list made elsewhere: the page still has it at the top.
    const made = list("A::made", "A::tree", null, 2, [moved.id]);
    const fetched = structure(
      [tree("A::tree", [a1.id, made.id])],
      [a1, made, list("A::moved", "A::tree", "A::made", 0)],
    );

    const next = withArrivedStructure(page, fetched)!;
    expect(next.backlogs["A::made"].childrenIds).toEqual([]);
    expect(next.backlogTrees["A::tree"].rootBacklogIds).toEqual(["A::a1", "A::moved", "A::made"]);
  });

  it("does not bring back a tree or list this page has just deleted", () => {
    const page = structure([pageTree], [a1]);
    const s1 = list("P::s1", "P::tree", null, 0);
    const gone = list("A::gone", "A::tree", null, 1);
    const fetched = structure([pageTree, tree("P::tree", [s1.id])], [a1, s1, gone]);
    const deletedHere = (id: string) => id === "P::tree" || id === "A::gone";

    expect(withArrivedStructure(page, fetched, deletedHere)).toBeNull();
  });
});

describe("a refresh behind the page", () => {
  let orgCounter = 0;
  function freshOrg() {
    const org = `arrived-org-${++orgCounter}`;
    return {
      org,
      tree: `${org}::tree-1`,
      backlog: `${org}::backlog-1`,
      item: `${org}::item-1`,
      // Owned by another organisation and shared with this one.
      sharedTree: `partner-${orgCounter}::bt-shared`,
      sharedList: `partner-${orgCounter}::bl-shared`,
      sharedItem: `partner-${orgCounter}::wi-shared`,
    };
  }
  type Ids = ReturnType<typeof freshOrg>;

  const ownStructure = (ids: Ids) => structure([tree(ids.tree, [ids.backlog])], [list(ids.backlog, ids.tree, null, 0)]);
  const withShared = (ids: Ids): Structure => {
    const own = ownStructure(ids);
    return {
      backlogTrees: { ...own.backlogTrees, [ids.sharedTree]: tree(ids.sharedTree, [ids.sharedList], 0, "jobs to pass on") },
      backlogs: { ...own.backlogs, [ids.sharedList]: list(ids.sharedList, ids.sharedTree, null, 0) },
    };
  };
  const item = (id: string, org: string, treeId: string, backlogId: string, title: string) => ({
    id, title, status: "not_started" as const, parentId: null, childrenIds: [],
    backlogAssignments: { [treeId]: backlogId }, ranks: { [backlogId]: 0 }, boardRanks: {}, organizationId: org,
  });
  const ownItems = (ids: Ids, title = "Own item") => ({ [ids.item]: item(ids.item, ids.org, ids.tree, ids.backlog, title) });

  /** The copy kept from the last visit, before the tree was shared. */
  function keepCopy(ids: Ids) {
    localStorage.setItem(
      `cached_app_data_${ids.org}`,
      JSON.stringify({
        orgId: ids.org,
        ...ownStructure(ids),
        workItems: ownItems(ids),
        hyperlinks: {},
        changeLog: [],
        selectedBacklogIds: [ids.backlog],
        selectedTreeId: ids.tree,
        selectedWorkItemIds: [],
        timestamp: Date.now() - 5 * 60 * 1000,
      }),
    );
  }

  /**
   * A fetch that reads the trees and lists when `lists` is let go and has the
   * items when `items` is — the second the slow part, as it was that day.
   */
  function heldFetch(ids: Ids) {
    let releaseLists!: () => void;
    let releaseItems!: () => void;
    const listsGate = new Promise<void>((resolve) => { releaseLists = resolve; });
    const itemsGate = new Promise<void>((resolve) => { releaseItems = resolve; });
    const progress = { listsRead: false };
    vi.mocked(loadDataFromSupabase).mockImplementation((async (_orgId: string, onStructureReady?: (s: Structure) => void) => {
      await listsGate;
      onStructureReady?.(withShared(ids));
      progress.listsRead = true;
      await itemsGate;
      return {
        ...withShared(ids),
        workItems: {
          ...ownItems(ids),
          [ids.sharedItem]: item(ids.sharedItem, ids.sharedTree.split("::")[0], ids.sharedTree, ids.sharedList, "Shared item"),
        },
      };
    }) as never);
    return { releaseLists, releaseItems, progress };
  }

  async function until(predicate: () => boolean, label: string) {
    for (let i = 0; i < 400; i++) {
      if (predicate()) return;
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error(`timed out waiting for: ${label}`);
  }

  const state = () => useAppStore.getState();

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(loadDataFromSupabase).mockReset();
    useAppStore.setState({
      workItems: {}, backlogs: {}, backlogTrees: {}, hyperlinks: {},
      selectedBacklogIds: [], selectedTreeId: null, selectedWorkItemIds: [],
      changeLog: [], expandedWorkItems: new Set(), expandedBacklogs: new Set(),
      undoStack: [], redoStack: [],
      isLoading: false, workItemsLoading: false, workItemsRefreshing: false, catchingUp: false,
      loadingProgress: 0, organizationId: null,
    });
  });

  it("shows a tree shared with the organisation while the items are still on their way", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    const fetch = heldFetch(ids);
    useAppStore.setState({ organizationId: ids.org });

    void state().loadFromSupabase();
    await until(() => !!state().workItems[ids.item], "the kept copy to be shown");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();

    fetch.releaseLists();
    await until(() => !!state().backlogTrees[ids.sharedTree], "the shared tree to be shown");
    expect(state().workItemsRefreshing).toBe(true);
    expect(state().backlogTrees[ids.sharedTree].name).toBe("jobs to pass on");
    expect(state().backlogTrees[ids.sharedTree].rootBacklogIds).toEqual([ids.sharedList]);
    expect(state().backlogs[ids.sharedList].treeId).toBe(ids.sharedTree);
    expect(state().workItems[ids.item].title).toBe("Own item");

    fetch.releaseItems();
    await until(() => !!state().workItems[ids.sharedItem], "the shared tree's items to land");
    expect(state().backlogTrees[ids.sharedTree].rootBacklogIds).toEqual([ids.sharedList]);
    expect(state().workItemsRefreshing).toBe(false);
  });

  it("adds nothing early once the reader has edited, as the refresh then applies nothing", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    const fetch = heldFetch(ids);
    useAppStore.setState({ organizationId: ids.org });

    void state().loadFromSupabase();
    await until(() => !!state().workItems[ids.item], "the kept copy to be shown");
    state().renameWorkItem(ids.item, "Renamed here");

    fetch.releaseLists();
    await until(() => fetch.progress.listsRead, "the lists to be read");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    expect(state().workItems[ids.item].title).toBe("Renamed here");
    fetch.releaseItems();
    await until(() => !state().workItemsRefreshing, "the refresh to finish");
  });

  it("does not bring back a tree this page has just deleted", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    const fetch = heldFetch(ids);
    useAppStore.setState({ organizationId: ids.org });
    markContainersDeleted([ids.sharedTree]);
    try {
      void state().loadFromSupabase();
      await until(() => !!state().workItems[ids.item], "the kept copy to be shown");

      fetch.releaseLists();
      await until(() => fetch.progress.listsRead, "the lists to be read");
      expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
      fetch.releaseItems();
      await until(() => !state().workItemsRefreshing, "the refresh to finish");
    } finally {
      forgetDeletedContainers([ids.sharedTree]);
    }
  });

  it("keeps the shared tree on the page when an earlier edit is undone", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    useAppStore.setState({ organizationId: ids.org });
    // A first refresh with nothing new in it, then an edit.
    vi.mocked(loadDataFromSupabase).mockResolvedValue({ ...ownStructure(ids), workItems: ownItems(ids) } as never);
    void state().loadFromSupabase();
    await until(() => !!state().workItems[ids.item] && !state().workItemsRefreshing, "the first refresh to finish");
    state().renameWorkItem(ids.item, "Renamed here");

    // The next refresh brings the tree shared meanwhile.
    const fetch = heldFetch(ids);
    void state().loadFromSupabase();
    fetch.releaseLists();
    await until(() => !!state().backlogTrees[ids.sharedTree], "the shared tree to be shown");

    state().undo();
    expect(state().workItems[ids.item].title).toBe("Own item");
    expect(state().backlogTrees[ids.sharedTree]).toBeDefined();
    expect(state().backlogs[ids.sharedList]).toBeDefined();
    fetch.releaseItems();
    await until(() => !state().workItemsRefreshing, "the refresh to finish");
  });
});
