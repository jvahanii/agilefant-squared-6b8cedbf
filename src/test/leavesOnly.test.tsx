/**
 * "Leaf items only" on search results and on the label and team filter
 * results (2026-12-22): lib/leavesOnly.ts, the button in ResultsHeader.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));

import { ResultsHeader } from "@/components/listPanel/ListHeader";
import { useItemSearch, type SearchResult } from "@/components/listPanel/useItemSearch";
import { useListFilters } from "@/components/listPanel/useListFilters";
import { useLeavesOnlyStore } from "@/lib/leavesOnly";
import { useAppStore } from "@/store/appStore";
import { useLabelsStore } from "@/store/labelsStore";

const item = (id: string, title: string, parentId: string | null, childrenIds: string[], trees: string[], parentIds?: Record<string, string | null>) => ({
  id, title, description: "", status: "not_started", parentId, childrenIds, parentIds, rank: 0,
  backlogAssignments: Object.fromEntries(trees.map((t) => [t, `${t}-list`])),
});
const tree = (id: string) => ({ id, name: `Tree ${id}`, rank: 0, rootBacklogIds: [`${id}-list`] });
const list = (treeId: string, name: string) => ({ id: `${treeId}-list`, name, parentId: null, childrenIds: [], treeId, rank: 0 });

beforeEach(() => {
  useLeavesOnlyStore.setState({ on: false });
  useAppStore.setState({
    searchQuery: "",
    backlogTrees: { A: tree("A"), B: tree("B") },
    backlogs: { "A-list": list("A", "Budget list"), "B-list": list("B", "Other") },
    workItems: {
      epic: item("epic", "Budget epic", null, ["story"], ["A"]),
      story: item("story", "Budget story", "epic", ["task"], ["A"]),
      task: item("task", "Budget task", "story", [], ["A"]),
      // Has "part" under it in tree A only; in B, "part" stands on its own.
      both: item("both", "Budget both", null, ["part"], ["A", "B"]),
      part: item("part", "Budget part", "both", [], ["A", "B"], { B: null }),
    },
  } as never);
});

const names = (results: SearchResult[] | null) =>
  (results ?? []).map((r) => (r.kind === "workitem" ? `${r.item.id}@${r.treeId}` : `list ${r.backlogName}`)).sort();

describe("leaf items only", () => {
  it("leaves out items with children in the result's own tree, and lists found by name", () => {
    useAppStore.setState({ searchQuery: "budget" } as never);
    const { result } = renderHook(() => useItemSearch());
    expect(names(result.current.results)).toEqual([
      "both@A", "both@B", "epic@A", "list Budget list", "part@A", "part@B", "story@A", "task@A",
    ]);
    act(() => useLeavesOnlyStore.getState().toggle());
    expect(names(result.current.results)).toEqual(["both@B", "part@A", "part@B", "task@A"]);
    act(() => useLeavesOnlyStore.getState().toggle());
    expect(result.current.results).toHaveLength(8);
  });

  it("works with commands", () => {
    useAppStore.setState({ searchQuery: "/open epic" } as never);
    useLeavesOnlyStore.setState({ on: true });
    const { result } = renderHook(() => useItemSearch());
    expect(result.current.results).toEqual([]);
  });

  it("filters the label results the same, and not the tree's own rows", () => {
    useLabelsStore.setState({ byEntity: { "work_item:epic": ["l1"], "work_item:task": ["l1"] } } as never);
    useLeavesOnlyStore.setState({ on: true });
    const { result } = renderHook(() => useListFilters("A-list"));
    act(() => result.current.toggleLabel("l1"));
    expect(result.current.results?.map((r) => r.item.id)).toEqual(["task"]);
    expect(result.current.visible?.has("epic")).toBe(true);
  });

  it("is switched on and off beside the results, also when nothing is found", () => {
    render(<ResultsHeader title="Search results" count={0} sortable />);
    const button = screen.getByRole("button", { name: "Leaf items only" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(useLeavesOnlyStore.getState().on).toBe(true);
    fireEvent.click(button);
    expect(useLeavesOnlyStore.getState().on).toBe(false);
  });
});
