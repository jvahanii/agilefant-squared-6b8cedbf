import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { MobileAddWorkItemButton } from "@/components/MobileAddWorkItemButton";
import { useAppStore } from "@/store/appStore";
import { useListSortStore } from "@/store/listSortStore";

vi.mock("@/integrations/supabase/client", () => {
  const query = (): unknown => new Proxy({}, { get: (_target, key) => key === "then"
    ? (resolve: (v: unknown) => void) => Promise.resolve({ data: [], error: null }).then(resolve)
    : () => query() });
  return { supabase: { from: query, rpc: query, auth: { getSession: async () => ({ data: { session: null } }) } } };
});

const TREE = "org::tree";
const TOP = "org::top";
const OTHER = "org::other";
beforeEach(() => {
  cleanup();
  localStorage.clear();
  useAppStore.setState({
    organizationId: "org", selectedBacklogIds: [], selectedTreeId: null, selectedWorkItemIds: [],
    searchQuery: "old filter", undoStack: [], redoStack: [], changeLog: [], hyperlinks: {},
    expandedWorkItems: new Set(), expandedBacklogs: new Set(),
    backlogTrees: { [TREE]: { id: TREE, name: "Tree", rank: 0, rootBacklogIds: [TOP, OTHER] } },
    backlogs: {
      [TOP]: { id: TOP, name: "Top list", treeId: TREE, rank: 0, parentId: null, childrenIds: [] },
      [OTHER]: { id: OTHER, name: "Selected list", treeId: TREE, rank: 1, parentId: null, childrenIds: [] },
    },
    workItems: {
      "org::old": { id: "org::old", title: "Old item", parentId: null, childrenIds: [], status: "not_started",
        backlogAssignments: { [TREE]: OTHER }, ranks: { [OTHER]: -10 } },
    },
  });
});

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Add work item" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Work item title" }), { target: { value: "New item" } });
  fireEvent.click(screen.getByRole("button", { name: "Add item" }));
  const state = useAppStore.getState();
  return state.workItems[state.selectedWorkItemIds[0]];
}

describe("mobile header add item", () => {
  it("adds a selected root item before existing items in the selected list, not beneath the selected item", () => {
    useAppStore.setState({ selectedBacklogIds: [OTHER], selectedTreeId: TREE, selectedWorkItemIds: ["org::old"] });
    useListSortStore.getState().setMode(OTHER, "name-asc");
    const revealed = vi.fn();
    window.addEventListener("mobile:item-created", revealed);
    render(<MobileAddWorkItemButton />);
    const item = submit();
    expect(item.title).toBe("New item");
    expect(item.parentId).toBeNull();
    expect(item.backlogAssignments[TREE]).toBe(OTHER);
    expect(item.ranks[OTHER]).toBeLessThan(useAppStore.getState().workItems["org::old"].ranks[OTHER]);
    expect(useAppStore.getState().selectedWorkItemIds).toEqual([item.id]);
    expect(useAppStore.getState().searchQuery).toBe("");
    expect(useListSortStore.getState().modeByBacklog[OTHER]).toBeUndefined();
    expect(revealed.mock.calls[0][0].detail.id).toBe(item.id);
    window.removeEventListener("mobile:item-created", revealed);
  });

  it("uses and selects the topmost list when no list is selected", () => {
    render(<MobileAddWorkItemButton />);
    const item = submit();
    expect(item.backlogAssignments).toEqual({ [TREE]: TOP });
    expect(useAppStore.getState().selectedBacklogIds).toEqual([TOP]);
    expect(useAppStore.getState().selectedTreeId).toBe(TREE);
  });

  it("does not add an item when cancelled", () => {
    render(<MobileAddWorkItemButton />);
    fireEvent.click(screen.getByRole("button", { name: "Add work item" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(Object.keys(useAppStore.getState().workItems)).toEqual(["org::old"]);
  });

  it("is disabled when there is no destination list", () => {
    useAppStore.setState({ backlogs: {}, backlogTrees: {} });
    render(<MobileAddWorkItemButton />);
    expect(screen.getByRole("button", { name: "Add work item" })).toBeDisabled();
  });
});