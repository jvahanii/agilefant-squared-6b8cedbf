/**
 * Dragging items onto another tree's list and answering "move" (2026-12-11):
 * one save that holds the new list only. It was two saves, the new list
 * added and then the old one taken away; the live update of the first put
 * the item back where it had been, and a second save that did not get
 * through left it in both lists.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAppStore, resetRankEchoSuppression } from "@/store/appStore";
import * as sync from "@/store/supabaseSync";
import { answerCrossTree, type PendingCrossTreeDrop } from "@/components/dragAndDrop/drops";
import type { Backlog, BacklogTree, WorkItem } from "@/types/models";

vi.mock("@/store/supabaseSync", () => ({
  loadFromSupabase: vi.fn().mockResolvedValue({ workItems: {}, backlogs: {}, backlogTrees: {} }),
  upsertWorkItem: vi.fn().mockResolvedValue(true),
  upsertWorkItems: vi.fn().mockResolvedValue(true),
  upsertWorkItemBacklogRankRows: vi.fn().mockResolvedValue(true),
  upsertWorkItemBacklogRankRowsDetailed: vi.fn().mockResolvedValue({ ok: true, missingWorkItemIds: [] }),
  upsertWorkItemBoardRankRows: vi.fn().mockResolvedValue(true),
  upsertWorkItemBoardRankRowsDetailed: vi.fn().mockResolvedValue({ ok: true, missingWorkItemIds: [] }),
  deleteWorkItemBoardRanks: vi.fn().mockResolvedValue(undefined),
  deleteWorkItems: vi.fn().mockResolvedValue(undefined),
  restoreWorkItems: vi.fn().mockResolvedValue(true),
  deleteWorkItemBacklogRanks: vi.fn().mockResolvedValue(undefined),
  upsertBacklog: vi.fn().mockResolvedValue(undefined),
  upsertBacklogs: vi.fn().mockResolvedValue(undefined),
  deleteBacklogs: vi.fn().mockResolvedValue(undefined),
  upsertBacklogTree: vi.fn().mockResolvedValue(undefined),
  deleteBacklogTree: vi.fn().mockResolvedValue(undefined),
  upsertBacklogTrees: vi.fn().mockResolvedValue(undefined),
  resetOrgData: vi.fn(),
  loadHyperlinksForWorkItems: vi.fn().mockResolvedValue({}),
  upsertHyperlink: vi.fn().mockResolvedValue(undefined),
  deleteHyperlink: vi.fn().mockResolvedValue(undefined),
  registerWorkItemRenameCallback: vi.fn(),
  updateBacklogRatingsEnabled: vi.fn(),
  updateBacklogCreatedDatesEnabled: vi.fn(),
  updateBacklogStartEndDatesEnabled: vi.fn(),
  updateBacklogPoints: vi.fn(),
  updateBacklogViewMode: vi.fn(),
}));

const ORG = "drop-org";
const id = (x: string) => `${ORG}::${x}`;
const ADS = id("t-ads");
const JOBS = id("t-jobs");
const OPEN = id("b-open");
const APPLY = id("b-apply");

function item(n: number, over: Partial<WorkItem> = {}): WorkItem {
  return {
    id: id(`w${n}`), title: `Ad ${n}`, status: "not_started", parentId: null, childrenIds: [],
    backlogAssignments: { [ADS]: OPEN }, ranks: { [OPEN]: n }, boardRanks: {}, organizationId: ORG,
    ...over,
  } as WorkItem;
}

beforeEach(() => {
  resetRankEchoSuppression();
  vi.clearAllMocks();
  useAppStore.setState({
    workItems: {
      [id("w1")]: item(1, { childrenIds: [id("w2")] }),
      [id("w2")]: item(2, { parentId: id("w1") }),
      [id("w3")]: item(3),
    },
    backlogs: {
      [OPEN]: { id: OPEN, name: "Open jobs", parentId: null, childrenIds: [], treeId: ADS, rank: 0 } as Backlog,
      [APPLY]: { id: APPLY, name: "Apply to these", parentId: null, childrenIds: [], treeId: JOBS, rank: 0 } as Backlog,
    },
    backlogTrees: {
      [ADS]: { id: ADS, name: "Jobs", rank: 0, rootBacklogIds: [OPEN] } as BacklogTree,
      [JOBS]: { id: JOBS, name: "My jobs", rank: 1, rootBacklogIds: [APPLY] } as BacklogTree,
    },
    hyperlinks: {},
    organizationId: ORG, userId: null, userEmail: null,
    selectedTreeId: ADS, selectedBacklogIds: [OPEN], selectedWorkItemIds: [],
    expandedWorkItems: new Set(), expandedBacklogs: new Set(),
    undoStack: [], redoStack: [], changeLog: [], isLoading: false,
  } as never);
});

const question = (ids: string[]): PendingCrossTreeDrop => ({
  workItemIds: ids,
  totalCount: ids.length,
  targetBacklogId: APPLY,
  targetTreeId: JOBS,
  sourceTreeId: ADS,
  itemTitles: ids,
  sourceTreeName: "Jobs",
  targetTreeName: "My jobs",
});

/** Every item saved, by id, with the lists it was saved in, in the order saved. */
function saves() {
  const upserts = vi.mocked(sync.upsertWorkItems).mock.calls;
  return upserts.map(([items]) => (items as WorkItem[]).map((w) => [w.id, w.backlogAssignments]));
}

describe("answering move to a drop onto another tree's list", () => {
  it("saves each item once, in the new list only", () => {
    answerCrossTree(question([id("w3")]), "move");
    expect(saves()).toEqual([[[id("w3"), { [JOBS]: APPLY }]]]);
    expect(useAppStore.getState().workItems[id("w3")].backlogAssignments).toEqual({ [JOBS]: APPLY });
  });

  it("takes the items under it along, in the same save", () => {
    answerCrossTree(question([id("w1")]), "move");
    expect(saves()).toEqual([[
      [id("w1"), { [JOBS]: APPLY }],
      [id("w2"), { [JOBS]: APPLY }],
    ]]);
  });

  it("is one undo step that puts the items back in the list they left", () => {
    answerCrossTree(question([id("w3")]), "move");
    expect(useAppStore.getState().undoStack).toHaveLength(1);
    useAppStore.getState().undo();
    expect(useAppStore.getState().workItems[id("w3")].backlogAssignments).toEqual({ [ADS]: OPEN });
  });

  it("keeps the items in both lists when the answer is mirror", () => {
    answerCrossTree(question([id("w3")]), "mirror");
    expect(saves()).toEqual([[[id("w3"), { [ADS]: OPEN, [JOBS]: APPLY }]]]);
  });
});
