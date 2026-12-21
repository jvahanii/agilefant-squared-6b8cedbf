/**
 * A tree shared with this organisation leaves the page when its share is
 * removed here, and stays off it (src/store/app/treesThatLeft.ts).
 *
 * Since 2026-12-20 the receiving organisation can remove a share itself, from
 * the Share dialog (migration 20261220090000). The page lets go of the tree at
 * once. But a refresh behind the page may have read the tree before the
 * removal, and it puts on the page what it read: trees new to the page as soon
 * as their lists are read (arrivedStructure.ts), everything else when the items
 * come. Neither may bring the tree back. A fetch begun after the removal reads
 * the shares as they are then, and shows the tree again if it was shared again.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAppStore } from "@/store/appStore";
import { loadFromSupabase as loadDataFromSupabase } from "@/store/supabaseSync";
import {
  forgetTreesThatLeft,
  markTreeLeft,
  removalsSoFar,
  withoutTree,
  withoutTreesThatLeft,
} from "@/store/app/treesThatLeft";
import type { Backlog, BacklogTree, WorkItem } from "@/types/models";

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

const tree = (id: string, rootBacklogIds: string[], name = id): BacklogTree => ({
  id, name, rootBacklogIds, rank: 0, pointsEnabled: null,
});
const list = (id: string, treeId: string, parentId: string | null = null, childrenIds: string[] = []): Backlog => ({
  id, name: id, parentId, childrenIds, treeId, rank: 0, boardHiddenStatusKeys: [], viewMode: "list",
});
const item = (id: string, organizationId: string, places: Record<string, string>, title = id): WorkItem => ({
  id, title, status: "not_started", parentId: null, childrenIds: [],
  backlogAssignments: places,
  ranks: Object.fromEntries(Object.values(places).map((listId) => [listId, 0])),
  boardRanks: Object.fromEntries(Object.values(places).map((listId) => [listId, 0])),
  organizationId,
});
const byId = <T extends { id: string }>(...rows: T[]) => Object.fromEntries(rows.map((r) => [r.id, r]));

beforeEach(() => {
  forgetTreesThatLeft();
});

describe("withoutTree", () => {
  const ORG = "agilefant-org";
  const shared = tree("partner-org::bt-shared", ["partner-org::bl-1"]);
  const top = list("partner-org::bl-1", shared.id, null, ["partner-org::bl-2"]);
  const under = list("partner-org::bl-2", shared.id, top.id);
  const own = tree(`${ORG}::bt-own`, [`${ORG}::bl-own`]);
  const ownList = list(`${ORG}::bl-own`, own.id);
  const theirs = item("partner-org::wi-theirs", "partner-org", { [shared.id]: top.id });
  const theirsAlsoHere = item("partner-org::wi-both", "partner-org", { [shared.id]: under.id, [own.id]: ownList.id });
  const oursOnlyThere = { ...item(`${ORG}::wi-ours`, ORG, { [shared.id]: top.id }), parentIds: { [shared.id]: theirs.id } };
  const oursElsewhere = item(`${ORG}::wi-elsewhere`, ORG, { [own.id]: ownList.id });
  const page = {
    backlogTrees: byId(shared, own),
    backlogs: byId(top, under, ownList),
    workItems: byId(theirs, theirsAlsoHere, oursOnlyThere, oursElsewhere),
    hyperlinks: { [theirs.id]: [], [oursElsewhere.id]: [] },
    selectedTreeId: shared.id,
    selectedBacklogIds: [top.id],
    selectedWorkItemIds: [theirs.id],
  };

  it("takes the tree and its lists off the page, and leaves the page's own as they were", () => {
    const next = withoutTree(page, shared.id, ORG)!;
    expect(Object.keys(next.backlogTrees!)).toEqual([own.id]);
    expect(Object.keys(next.backlogs!)).toEqual([ownList.id]);
    expect(next.backlogTrees![own.id]).toBe(own);
    expect(next.workItems![oursElsewhere.id]).toBe(oursElsewhere);
  });

  it("lets go of another organisation's items that were only there, and the rest lose only their place in it", () => {
    const next = withoutTree(page, shared.id, ORG)!;
    expect(next.workItems![theirs.id]).toBeUndefined();
    expect(next.hyperlinks![theirs.id]).toBeUndefined();
    expect(next.workItems![theirsAlsoHere.id].backlogAssignments).toEqual({ [own.id]: ownList.id });
    expect(next.workItems![theirsAlsoHere.id].ranks).toEqual({ [ownList.id]: 0 });
    expect(next.workItems![theirsAlsoHere.id].boardRanks).toEqual({ [ownList.id]: 0 });
  });

  it("keeps this organisation's own items, out of every tree, as a load keeps them", () => {
    const next = withoutTree(page, shared.id, ORG)!;
    const ours = next.workItems![oursOnlyThere.id];
    expect(ours.backlogAssignments).toEqual({});
    expect(ours.ranks).toEqual({});
    expect(ours.parentIds).toBeUndefined();
  });

  it("lets go of the selection in the tree", () => {
    const next = withoutTree(page, shared.id, ORG)!;
    expect(next.selectedTreeId).toBeNull();
    expect(next.selectedBacklogIds).toEqual([]);
    expect(next.selectedWorkItemIds).toEqual([]);

    const elsewhere = withoutTree(
      { ...page, selectedTreeId: own.id, selectedBacklogIds: [ownList.id], selectedWorkItemIds: [oursElsewhere.id, theirs.id] },
      shared.id,
      ORG,
    )!;
    expect(elsewhere.selectedTreeId).toBe(own.id);
    expect(elsewhere.selectedBacklogIds).toEqual([ownList.id]);
    expect(elsewhere.selectedWorkItemIds).toEqual([oursElsewhere.id]);
  });

  it("changes nothing when the page does not have the tree", () => {
    expect(withoutTree(page, "partner-org::bt-other", ORG)).toBeNull();
  });
});

describe("withoutTreesThatLeft", () => {
  const ORG = "agilefant-org";
  const shared = tree("partner-org::bt-shared", ["partner-org::bl-1"]);
  const sharedList = list("partner-org::bl-1", shared.id);
  const own = tree(`${ORG}::bt-own`, []);
  const fetched = {
    backlogTrees: byId(shared, own),
    backlogs: byId(sharedList),
    workItems: byId(
      item("partner-org::wi-theirs", "partner-org", { [shared.id]: sharedList.id }),
      item(`${ORG}::wi-ours`, ORG, { [shared.id]: sharedList.id }),
    ),
  };

  it("cuts a tree that left after the fetch began, with its lists and another organisation's items there", () => {
    const since = removalsSoFar();
    markTreeLeft(shared.id);
    const cut = withoutTreesThatLeft(fetched, since, ORG);
    expect(Object.keys(cut.backlogTrees)).toEqual([own.id]);
    expect(cut.backlogs).toEqual({});
    // This organisation's own item is kept: sanitizeData drops its place there.
    expect(Object.keys(cut.workItems!)).toEqual([`${ORG}::wi-ours`]);
  });

  it("leaves a fetch begun after the removal as it is: the tree may have been shared again", () => {
    markTreeLeft(shared.id);
    expect(withoutTreesThatLeft(fetched, removalsSoFar(), ORG)).toBe(fetched);
  });
});

describe("a tree whose share is removed here", () => {
  let orgCounter = 0;
  function freshOrg() {
    const org = `left-org-${++orgCounter}`;
    return {
      org,
      tree: `${org}::tree-1`,
      backlog: `${org}::backlog-1`,
      item: `${org}::item-1`,
      // Owned by another organisation and shared with this one.
      sharedTree: `partner-${orgCounter}::bt-shared`,
      sharedList: `partner-${orgCounter}::bl-shared`,
      sharedItem: `partner-${orgCounter}::wi-shared`,
      // The copy the removal made for this organisation, where one was kept.
      copyTree: `${org}::bt-copy`,
      copyList: `${org}::bl-copy`,
    };
  }
  type Ids = ReturnType<typeof freshOrg>;

  const own = (ids: Ids) => ({
    backlogTrees: byId(tree(ids.tree, [ids.backlog])),
    backlogs: byId(list(ids.backlog, ids.tree)),
    workItems: byId(item(ids.item, ids.org, { [ids.tree]: ids.backlog }, "Own item")),
  });
  /** As the database had it before the removal: the tree shared with this organisation. */
  const shared = (ids: Ids) => {
    const o = own(ids);
    return {
      backlogTrees: { ...o.backlogTrees, ...byId(tree(ids.sharedTree, [ids.sharedList], "jobs to pass on")) },
      backlogs: { ...o.backlogs, ...byId(list(ids.sharedList, ids.sharedTree)) },
      workItems: {
        ...o.workItems,
        ...byId(item(ids.sharedItem, ids.sharedTree.split("::")[0], { [ids.sharedTree]: ids.sharedList }, "Shared item")),
      },
    };
  };
  /** As it has it after a removal that kept a copy. */
  const withCopy = (ids: Ids) => {
    const o = own(ids);
    return {
      backlogTrees: { ...o.backlogTrees, ...byId(tree(ids.copyTree, [ids.copyList], "jobs to pass on")) },
      backlogs: { ...o.backlogs, ...byId(list(ids.copyList, ids.copyTree)) },
      workItems: o.workItems,
    };
  };

  /** The copy kept from the last visit, when the tree was shared. */
  function keepCopy(ids: Ids) {
    const data = shared(ids);
    localStorage.setItem(
      `cached_app_data_${ids.org}`,
      JSON.stringify({
        orgId: ids.org,
        ...data,
        hyperlinks: {},
        changeLog: [],
        selectedBacklogIds: [ids.sharedList],
        selectedTreeId: ids.sharedTree,
        selectedWorkItemIds: [],
        timestamp: Date.now() - 5 * 60 * 1000,
      }),
    );
  }

  /**
   * A fetch that hands back `data`, reading the trees and lists when `lists`
   * is let go and having the items when `items` is.
   */
  function heldFetch(data: ReturnType<typeof shared>) {
    let releaseLists!: () => void;
    let releaseItems!: () => void;
    const listsGate = new Promise<void>((resolve) => { releaseLists = resolve; });
    const itemsGate = new Promise<void>((resolve) => { releaseItems = resolve; });
    const progress = { listsRead: false };
    vi.mocked(loadDataFromSupabase).mockImplementation((async (
      _orgId: string,
      onStructureReady?: (s: { backlogs: Record<string, Backlog>; backlogTrees: Record<string, BacklogTree> }) => void,
    ) => {
      await listsGate;
      onStructureReady?.({ backlogs: data.backlogs, backlogTrees: data.backlogTrees });
      progress.listsRead = true;
      await itemsGate;
      return data;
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
  const fetches = () => vi.mocked(loadDataFromSupabase).mock.calls.length;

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

  it("leaves the page at once, and a refresh that read it before does not bring it back", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    const before = heldFetch(shared(ids));
    useAppStore.setState({ organizationId: ids.org });
    void state().loadFromSupabase();
    await until(() => !!state().backlogTrees[ids.sharedTree] && fetches() === 1, "the kept copy, and a refresh under way");

    state().leaveTree(ids.sharedTree);
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    expect(state().backlogs[ids.sharedList]).toBeUndefined();
    expect(state().workItems[ids.sharedItem]).toBeUndefined();
    expect(state().selectedTreeId).toBeNull();
    expect(state().workItems[ids.item].title).toBe("Own item");

    // The fetch that follows reads the database after the removal.
    const after = heldFetch(own(ids));
    // The refresh under way reads the tree: its lists first, shown early for
    // anything the page lacks — but not this tree.
    before.releaseLists();
    await until(() => before.progress.listsRead, "the lists to be read");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    // Then the whole of it.
    before.releaseItems();
    await until(() => fetches() === 2, "the refresh after the removal to begin");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    expect(state().backlogs[ids.sharedList]).toBeUndefined();
    expect(state().workItems[ids.sharedItem]).toBeUndefined();
    expect(state().workItems[ids.item].title).toBe("Own item");

    after.releaseLists();
    after.releaseItems();
    await until(() => after.progress.listsRead && !state().workItemsRefreshing, "the refresh after the removal to finish");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
  });

  it("brings the copy kept for this organisation with a refresh after the one under way", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    const before = heldFetch(shared(ids));
    useAppStore.setState({ organizationId: ids.org });
    void state().loadFromSupabase();
    await until(() => !!state().backlogTrees[ids.sharedTree] && fetches() === 1, "the kept copy, and a refresh under way");

    state().leaveTree(ids.sharedTree);
    const after = heldFetch(withCopy(ids));
    before.releaseLists();
    before.releaseItems();
    await until(() => fetches() === 2, "the refresh after the removal to begin");
    after.releaseLists();
    after.releaseItems();
    await until(() => !!state().backlogTrees[ids.copyTree] && !state().workItemsRefreshing, "the copy to be shown");
    expect(state().backlogTrees[ids.copyTree].rootBacklogIds).toEqual([ids.copyList]);
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
  });

  it("is not brought back by a first load under way either", async () => {
    const ids = freshOrg();
    // Nothing kept from a last visit: the load paints the trees, then the items.
    const before = heldFetch(shared(ids));
    useAppStore.setState({ organizationId: ids.org, isLoading: true });
    void state().loadFromSupabase();
    before.releaseLists();
    await until(() => !!state().backlogTrees[ids.sharedTree], "the trees to be painted");

    state().leaveTree(ids.sharedTree);
    const after = heldFetch(own(ids));
    before.releaseItems();
    await until(() => fetches() === 2, "the refresh after the removal to begin");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    expect(state().backlogs[ids.sharedList]).toBeUndefined();
    expect(state().workItems[ids.sharedItem]).toBeUndefined();
    expect(state().workItems[ids.item].title).toBe("Own item");
    after.releaseLists();
    after.releaseItems();
    await until(() => after.progress.listsRead && !state().workItemsRefreshing, "the refresh after the removal to finish");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
  });

  it("shows the tree again once a fetch begun after the removal finds it shared again", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    vi.mocked(loadDataFromSupabase).mockResolvedValue(shared(ids) as never);
    useAppStore.setState({ organizationId: ids.org });
    void state().loadFromSupabase();
    await until(() => fetches() === 1 && !state().workItemsRefreshing, "the first refresh to finish");

    vi.mocked(loadDataFromSupabase).mockResolvedValue(own(ids) as never);
    state().leaveTree(ids.sharedTree);
    await until(() => fetches() === 2 && !state().workItemsRefreshing, "the refresh after the removal to finish");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();

    // Shared again: unlike a deleted tree, nothing keeps it off for a day.
    vi.mocked(loadDataFromSupabase).mockResolvedValue(shared(ids) as never);
    void state().loadFromSupabase();
    await until(() => !!state().backlogTrees[ids.sharedTree] && !state().workItemsRefreshing, "the tree shared again to be shown");
    expect(state().backlogs[ids.sharedList].treeId).toBe(ids.sharedTree);
  });

  it("is not put back by an undo of an earlier edit", async () => {
    const ids = freshOrg();
    keepCopy(ids);
    vi.mocked(loadDataFromSupabase).mockResolvedValue(shared(ids) as never);
    useAppStore.setState({ organizationId: ids.org });
    void state().loadFromSupabase();
    await until(() => fetches() === 1 && !state().workItemsRefreshing, "the first refresh to finish");
    state().renameWorkItem(ids.item, "Renamed here");

    vi.mocked(loadDataFromSupabase).mockResolvedValue(own(ids) as never);
    state().leaveTree(ids.sharedTree);
    await until(() => fetches() === 2 && !state().workItemsRefreshing, "the refresh after the removal to finish");

    state().undo();
    expect(state().workItems[ids.item].title).toBe("Own item");
    expect(state().backlogTrees[ids.sharedTree]).toBeUndefined();
    expect(state().backlogs[ids.sharedList]).toBeUndefined();
    expect(state().workItems[ids.sharedItem]).toBeUndefined();
  });
});
