/**
 * The open-jobs list after a check for closed ads: a closed one in no other
 * list goes to the skipped list, one in another list too only leaves the
 * open-jobs list, and nothing else is touched — an open ad, another
 * organization's lists, or an item that would take others along with it.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { useAppStore, resetRankEchoSuppression } from "@/store/appStore";
import * as sync from "@/store/supabaseSync";
import { useClosedPostingsStore } from "@/store/closedPostingsStore";
import { tidyOpenJobs } from "@/components/jobSearch/tidyOpenJobs";
import { DEFAULT_MIRROR_BACKLOG_ID as NEXT, OPEN_JOBS_BACKLOG_ID as OPEN, SKIPPED_BACKLOG_ID as SKIPPED } from "@/lib/autoPlace";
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

const ORG = OPEN.split("::")[0];
const ADS = `${ORG}::t-ads`;
const JOBS = `${ORG}::t-jobs`;

const list = (id: string, name: string, treeId: string) => ({ id, name, treeId, parentId: null, childrenIds: [], rank: 0 }) as Backlog;
const inOpen = { [ADS]: OPEN };
const inBoth = { [ADS]: OPEN, [JOBS]: NEXT };

function item(id: string, backlogAssignments: Record<string, string>, over: Partial<WorkItem> = {}): WorkItem {
  return {
    id, title: id, status: "not_started", parentId: null, childrenIds: [], backlogAssignments,
    ranks: Object.fromEntries(Object.values(backlogAssignments).map((b) => [b, 1])), boardRanks: {}, organizationId: ORG,
    ...over,
  } as WorkItem;
}

function setUp(items: WorkItem[], closed: string[], linked = items.map((i) => i.id)) {
  useAppStore.setState({
    workItems: Object.fromEntries(items.map((i) => [i.id, i])),
    hyperlinks: Object.fromEntries(linked.map((id) => [id, [{ id: `l-${id}`, workItemId: id, url: `https://x/${id}`, rank: 0 }]])),
    backlogs: { [OPEN]: list(OPEN, "Open jobs", ADS), [NEXT]: list(NEXT, "Next", JOBS), [SKIPPED]: list(SKIPPED, "Skipped", JOBS) },
    backlogTrees: {
      [ADS]: { id: ADS, name: "Ads", rank: 0, rootBacklogIds: [OPEN] } as BacklogTree,
      [JOBS]: { id: JOBS, name: "Jobs", rank: 1, rootBacklogIds: [NEXT, SKIPPED] } as BacklogTree,
    },
    organizationId: ORG, selectedTreeId: ADS, selectedBacklogId: OPEN, selectedWorkItemIds: [], undoStack: [], redoStack: [],
  } as never);
  useClosedPostingsStore.setState({ closed: new Set(closed), atTop: new Set(closed) });
}

const where = () => Object.fromEntries(Object.values(useAppStore.getState().workItems).map((i) => [i.id, i.backlogAssignments]));
const tidy = (listId = OPEN) => tidyOpenJobs([listId], Object.keys(useAppStore.getState().workItems));

beforeEach(() => {
  resetRankEchoSuppression();
  vi.clearAllMocks();
});

describe("tidying the open-jobs list after a check", () => {
  it("moves a closed ad to the skipped list, takes a mirrored one off this list only, and leaves open ones", () => {
    setUp([item("closed", inOpen), item("closedNext", inBoth), item("open", inOpen), item("openNext", inBoth)], ["closed", "closedNext"]);
    expect(tidy()).toBe("1 moved to Skipped. 1 taken off Open jobs and kept in its other list.");
    expect(where()).toEqual({ closed: { [JOBS]: SKIPPED }, closedNext: { [JOBS]: NEXT }, open: inOpen, openNext: inBoth });
    expect(sync.deleteWorkItems).not.toHaveBeenCalled();
    // The one still on another list keeps its mark there.
    expect([...useClosedPostingsStore.getState().closed]).toEqual(["closedNext"]);
  });

  it("is one undo step", () => {
    setUp([item("closed", inOpen), item("closedNext", inBoth)], ["closed", "closedNext"]);
    tidy();
    expect(useAppStore.getState().undoStack).toHaveLength(1);
    useAppStore.getState().undo();
    expect(where()).toEqual({ closed: inOpen, closedNext: inBoth });
  });

  it("does nothing on another list, without the skipped list, or with nothing closed", () => {
    setUp([item("closed", inOpen)], ["closed"]);
    expect(tidy(NEXT)).toBeNull();
    useAppStore.setState((s) => ({ backlogs: { [OPEN]: s.backlogs[OPEN] } }) as never);
    expect(tidy()).toBeNull();
    setUp([item("open", inOpen)], []);
    expect(tidy()).toBeNull();
    expect(where()).toEqual({ open: inOpen });
    expect(sync.upsertWorkItems).not.toHaveBeenCalled();
  });

  it("leaves an item whose move or removal would take others with it", () => {
    setUp(
      [
        // Its child is on another list, and would be moved off it.
        item("a", inOpen, { childrenIds: ["a1"] }), item("a1", { [JOBS]: NEXT }, { parentId: "a" }),
        // Its child is nowhere else, and would be deleted.
        item("b", inBoth, { childrenIds: ["b1"] }), item("b1", inOpen, { parentId: "b" }),
        // Its child is an ad still open.
        item("c", inOpen, { childrenIds: ["c1"] }), item("c1", inOpen, { parentId: "c" }),
        item("plain", inOpen),
      ],
      ["a", "b", "c", "plain"],
      ["a", "b", "c", "c1", "plain"],
    );
    const before = where();
    expect(tidy()).toBe("1 moved to Skipped. 3 left in Open jobs because of the items under them.");
    expect(where()).toEqual({ ...before, plain: { [JOBS]: SKIPPED } });
    expect(sync.deleteWorkItems).not.toHaveBeenCalled();
  });

  it("takes a note under a closed ad along with it, and a closed child once", () => {
    setUp(
      [
        item("a", inOpen, { childrenIds: ["note", "closedChild"] }),
        item("note", inOpen, { parentId: "a" }),
        item("closedChild", inOpen, { parentId: "a" }),
      ],
      ["a", "closedChild"],
      ["a", "closedChild"],
    );
    tidy();
    expect(where()).toEqual({ a: { [JOBS]: SKIPPED }, note: { [JOBS]: SKIPPED }, closedChild: { [JOBS]: SKIPPED } });
    expect(useAppStore.getState().workItems.note.parentId).toBe("a");
  });
});
