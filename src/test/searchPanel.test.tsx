/**
 * The search box over the items: ranked results, the arrow keys and Enter,
 * the commands offered while one is typed, and fifty results at a time.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SEARCH_COMMANDS } from "@/lib/itemSearch";

vi.mock("@/integrations/supabase/client", () => {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "order", "range", "limit", "gte", "upsert", "insert", "update", "delete", "maybeSingle", "single"]) {
    builder[m] = () => builder;
  }
  builder.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  return {
    supabase: {
      from: () => builder,
      rpc: () => Promise.resolve({ data: null, error: null }),
      channel: () => channel,
      removeChannel: () => {},
      auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    },
  };
});

// jsdom has no DOMRect, which a right-click menu uses to place itself.
if (typeof globalThis.DOMRect === "undefined") {
  class RectForTests {
    constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
    get top() { return this.y; }
    get left() { return this.x; }
    get right() { return this.x + this.width; }
    get bottom() { return this.y + this.height; }
    toJSON() { return { x: this.x, y: this.y, width: this.width, height: this.height }; }
    static fromRect(r: { x?: number; y?: number; width?: number; height?: number } = {}) {
      return new RectForTests(r.x, r.y, r.width, r.height);
    }
  }
  (globalThis as unknown as { DOMRect: unknown }).DOMRect = RectForTests;
}

import { WorkItemTreePanel } from "@/components/WorkItemTreePanel";
import { useAppStore } from "@/store/appStore";
import { useBacklogStatusesStore } from "@/store/backlogStatusesStore";
import { useOrgStore } from "@/store/orgStore";
import { useOrgSettingsStore } from "@/store/orgSettingsStore";
import { useSearchSortStore } from "@/lib/searchSort";
import { useTeamStore } from "@/store/teamStore";
import { handleShortcut } from "@/lib/shortcuts";
import type { WorkItem } from "@/types/models";

const ORG = "org";
const TREE = "org::tree-1";
const LIST = "org::bl-1";

const item = (id: string, title: string, extra: Partial<WorkItem> = {}): WorkItem =>
  ({
    id,
    title,
    status: "not_started",
    parentId: null,
    childrenIds: [],
    backlogAssignments: { [TREE]: LIST },
    ranks: { [LIST]: 0 },
    boardRanks: {},
    organizationId: ORG,
    ...extra,
  }) as WorkItem;

function seed(items: WorkItem[]) {
  useOrgStore.setState({ activeOrgId: ORG });
  useAppStore.setState({
    organizationId: ORG,
    workItems: Object.fromEntries(items.map((i) => [i.id, i])),
    backlogs: { [LIST]: { id: LIST, name: "Inbox", parentId: null, childrenIds: [], treeId: TREE, rank: 0 } as never },
    backlogTrees: { [TREE]: { id: TREE, name: "Work", rootBacklogIds: [LIST], rank: 0 } as never },
    selectedTreeId: TREE,
    selectedBacklogIds: [LIST],
    searchQuery: "",
    isLoading: false,
    loadingProgress: 100,
  } as never);
}

function renderPanel() {
  render(
    <TooltipProvider>
      <WorkItemTreePanel />
    </TooltipProvider>,
  );
  return screen.getByPlaceholderText(/Search items/);
}

/** The titles of the results, in order. */
function resultTitles() {
  const list = screen.getByRole("listbox", { name: "Search results" });
  return within(list)
    .getAllByRole("option")
    .map((row) => row.querySelector(".text-sm")?.textContent?.replace("(list)", "").trim());
}

async function type(input: HTMLElement, text: string) {
  await act(async () => {
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: text } });
  });
}

beforeEach(() => {
  useAppStore.getState().setSearchQuery("");
});

describe("the search box", () => {
  it("puts the best matches first and finds words in any order, without accents", async () => {
    seed([
      item("a", "A plan for the budget"),
      item("b", "Budget plan"),
      item("c", "Budget plan for next year"),
      item("d", "Uusi työpaikka"),
    ]);
    const input = renderPanel();
    await type(input, "plan budget");
    expect(resultTitles()).toEqual(["Budget plan", "Budget plan for next year", "A plan for the budget"]);
    await type(input, "tyopaikka");
    expect(resultTitles()).toEqual(["Uusi työpaikka"]);
  });

  it("says where an item matched when it was not its name", async () => {
    seed([item("a", "Weekly sync", { description: "Agree on the roadmap" })]);
    const input = renderPanel();
    await type(input, "roadmap");
    expect(screen.getByText("In description: Agree on the roadmap")).toBeInTheDocument();
  });

  it("goes through the results with the arrow keys and opens the chosen one with Enter", async () => {
    seed([item("a", "Report one"), item("b", "Report two")]);
    const input = renderPanel();
    await type(input, "report");
    expect(resultTitles()).toEqual(["Report one", "Report two"]);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const options = within(screen.getByRole("listbox", { name: "Search results" })).getAllByRole("option");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(useAppStore.getState().searchQuery).toBe("");
    expect(useAppStore.getState().selectedWorkItemIds).toEqual(["b"]);
  });

  it("gives way to the list when it is opened, also when it was the selected one", async () => {
    seed([item("a", "Budget plan"), item("b", "Uusi työpaikka")]);
    const input = renderPanel();
    await type(input, "budget");
    expect(screen.getByText("Search results")).toBeInTheDocument();
    act(() => useAppStore.getState().selectBacklog(LIST, TREE));
    expect(screen.queryByText("Search results")).toBeNull();
    expect(input).toHaveValue("");
    expect(useAppStore.getState().selectedBacklogIds).toEqual([LIST]);
  });

  it("drops the team filter too when the selected list is opened again", async () => {
    seed([item("a", "Budget plan")]);
    useTeamStore.setState({ teams: [{ id: "t1", name: "Red team" }], workItemTeams: { a: ["t1"] } } as never);
    const input = renderPanel();
    await act(async () => { fireEvent.focus(input); });
    fireEvent.click(screen.getByRole("button", { name: "Red team" }));
    expect(screen.getByText("Team filter results")).toBeInTheDocument();
    act(() => useAppStore.getState().selectBacklog(LIST, TREE));
    expect(screen.queryByText("Team filter results")).toBeNull();
    useTeamStore.setState({ teams: [], workItemTeams: {} } as never);
  });

  it("lists every command on one press of /, until something is typed", async () => {
    seed([item("a", "Beta")]);
    const input = renderPanel();
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(input);
    const list = () => screen.queryByRole("listbox", { name: "Search commands" });
    expect(within(list()!).getAllByRole("option")).toHaveLength(SEARCH_COMMANDS.length);

    await type(input, "beta");
    expect(list()).toBeNull();
    await type(input, "");
    expect(list()).toBeNull();

    act(() => input.blur());
    fireEvent.keyDown(window, { key: "/" });
    fireEvent.click(within(list()!).getByText("/open"));
    expect(useAppStore.getState().searchQuery).toBe("/open");
    expect(list()).toBeNull();
  });

  it("offers the commands while one is typed, and Tab completes the first", async () => {
    seed([item("a", "Late", { deadline: "2000-01-01" })]);
    const input = renderPanel();
    await type(input, "/ov");
    const commands = screen.getByRole("listbox", { name: "Search commands" });
    expect(within(commands).getByText("/overdue")).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(input, { key: "Tab" });
    });
    expect(useAppStore.getState().searchQuery).toBe("/overdue");
    expect(resultTitles()).toEqual(["Late"]);
  });

  it("shows fifty results at a time", async () => {
    seed(Array.from({ length: 120 }, (_, i) => item(`i${i}`, `Task ${String(i).padStart(3, "0")}`)));
    const input = renderPanel();
    await type(input, "task");
    expect(resultTitles()).toHaveLength(50);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Show more \(70 left\)/ }));
    });
    expect(resultTitles()).toHaveLength(100);
  });

  it("shows a result's stars and deadline where the organization and its list use them", async () => {
    seed([
      item("a", "Apply to Acme", { rating: 4, deadline: "2000-01-01" }),
      item("b", "Apply to Beta"),
    ]);
    useAppStore.setState((s) => ({ backlogs: { ...s.backlogs, [LIST]: { ...s.backlogs[LIST], ratingsEnabled: true } } }) as never);
    useOrgSettingsStore.setState({ settings: { [ORG]: { ratingsEnabled: true, deadlinesEnabled: true } } } as never);
    const input = renderPanel();
    await type(input, "apply");
    const [acme, beta] = within(screen.getByRole("listbox", { name: "Search results" })).getAllByRole("option");
    expect(within(acme).getByRole("img", { name: "Rated 4 of 5" })).toBeInTheDocument();
    expect(within(acme).getByTitle("Deadline 2000-01-01 — passed")).toHaveClass("text-destructive");
    // Nothing to show is shown as nothing, not as empty stars.
    expect(within(beta).queryByRole("img", { name: /Rated/ })).toBeNull();
    expect(within(beta).queryByTitle(/Deadline/)).toBeNull();
    expect(resultTitles()).toEqual(["Apply to Acme", "Apply to Beta"]);
  });

  it("does not show stars or deadlines the organization has switched off", async () => {
    seed([item("a", "Apply to Acme", { rating: 4, deadline: "2000-01-01" })]);
    useAppStore.setState((s) => ({ backlogs: { ...s.backlogs, [LIST]: { ...s.backlogs[LIST], ratingsEnabled: true } } }) as never);
    useOrgSettingsStore.setState({ settings: { [ORG]: { ratingsEnabled: false, deadlinesEnabled: false } } } as never);
    const input = renderPanel();
    await type(input, "apply");
    const [acme] = within(screen.getByRole("listbox", { name: "Search results" })).getAllByRole("option");
    expect(within(acme).queryByRole("img", { name: /Rated/ })).toBeNull();
    expect(within(acme).queryByTitle(/Deadline/)).toBeNull();
  });

  it("says why nothing was found for a command", async () => {
    seed([item("a", "Fine")]);
    const input = renderPanel();
    await type(input, "/overdue");
    expect(screen.getByText("No items are overdue")).toBeInTheDocument();
  });
});

describe("finding by status and sorting the results", () => {
  beforeEach(() => {
    localStorage.clear();
    useSearchSortStore.setState({ mode: "match" });
  });

  it("finds items by their status's name, of one word or several", async () => {
    seed([
      item("a", "Offer to Acme", { status: "in_progress" }),
      item("b", "Offer to Beta", { status: "blocked" }),
      item("c", "Offer to Cee"),
    ]);
    const input = renderPanel();
    await type(input, "/status in progress");
    expect(resultTitles()).toEqual(["Offer to Acme"]);
    await type(input, "/status blocked offer");
    expect(resultTitles()).toEqual(["Offer to Beta"]);
  });

  it("orders the results by status, deadline or created date when chosen, and shows the created date", async () => {
    seed([
      item("a", "Apply to Acme", { status: "done", deadline: "2026-12-30", createdOn: "2026-12-01" }),
      item("b", "Apply to Beta", { status: "in_progress", deadline: "2026-12-20", createdOn: "2026-12-15" }),
      item("c", "Apply to Cee", { deadline: "2026-12-25", createdOn: "2026-11-02" }),
    ]);
    useOrgSettingsStore.setState({ settings: { [ORG]: { deadlinesEnabled: true, createdDatesEnabled: true } } } as never);
    const input = renderPanel();
    await type(input, "apply");
    // Best match: the open ones before the done one.
    expect(resultTitles()).toHaveLength(3);
    expect(resultTitles()[2]).toBe("Apply to Acme");
    expect(screen.queryByTitle("Created 2026-12-15")).toBeNull();
    expect(screen.getByRole("button", { name: "Sort search results" })).toBeInTheDocument();

    act(() => useSearchSortStore.getState().setMode("status"));
    expect(resultTitles()).toEqual(["Apply to Beta", "Apply to Cee", "Apply to Acme"]);
    expect(screen.getByRole("button", { name: "Search results sorted by Status" })).toBeInTheDocument();

    act(() => useSearchSortStore.getState().setMode("deadline"));
    expect(resultTitles()).toEqual(["Apply to Beta", "Apply to Cee", "Apply to Acme"]);

    act(() => useSearchSortStore.getState().setMode("created-desc"));
    expect(resultTitles()).toEqual(["Apply to Beta", "Apply to Acme", "Apply to Cee"]);
    expect(screen.getByTitle("Created 2026-12-15")).toBeInTheDocument();
  });

  it("falls back to best match where the organization does not use deadlines", async () => {
    seed([item("a", "Apply to Acme", { deadline: "2026-12-30" }), item("b", "Apply to Beta", { deadline: "2026-12-20" })]);
    useOrgSettingsStore.setState({ settings: { [ORG]: { deadlinesEnabled: false } } } as never);
    useSearchSortStore.setState({ mode: "deadline" });
    const input = renderPanel();
    await type(input, "apply");
    expect(resultTitles()).toEqual(["Apply to Acme", "Apply to Beta"]);
    expect(screen.getByRole("button", { name: "Sort search results" })).toBeInTheDocument();
  });
});

describe("picking results to edit together", () => {
  beforeEach(() => {
    useBacklogStatusesStore.setState({ statusesByBacklog: {} });
    localStorage.clear();
    useSearchSortStore.setState({ mode: "match" });
  });

  const boxes = () => screen.getAllByRole("checkbox", { name: /^Select / });
  const picked = () => boxes().filter((b) => b.getAttribute("aria-checked") === "true").map((b) => b.getAttribute("aria-label"));

  it("picks one with its box or Ctrl-click, a run with Shift-click, and all at once", async () => {
    seed([item("a", "Apply to Acme"), item("b", "Apply to Beta"), item("c", "Apply to Cee"), item("d", "Apply to Dee")]);
    const input = renderPanel();
    await type(input, "apply");
    const titles = resultTitles();
    fireEvent.click(screen.getByRole("checkbox", { name: `Select ${titles[0]}` }));
    expect(screen.getByRole("status")).toHaveTextContent("1 selected");
    const options = within(screen.getByRole("listbox", { name: "Search results" })).getAllByRole("option");
    fireEvent.click(options[2], { shiftKey: true });
    expect(picked()).toEqual(titles.slice(0, 3).map((t) => `Select ${t}`));
    fireEvent.click(options[1], { ctrlKey: true });
    expect(picked()).toEqual([titles[0], titles[2]].map((t) => `Select ${t}`));
    // A plain click still opens the item, and picks nothing.
    fireEvent.click(screen.getByRole("button", { name: "Select all 4" }));
    expect(picked()).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(picked()).toHaveLength(0);
  });

  it("edits every picked item from one menu, and only them", async () => {
    seed([item("a", "Apply to Acme"), item("b", "Apply to Beta"), item("c", "Apply to Cee")]);
    const input = renderPanel();
    await type(input, "apply");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Apply to Acme" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Apply to Cee" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit selected…" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("2 items selected")).toBeInTheDocument();
    // What goes to one item, or one place in a list, is not offered for several.
    expect(within(menu).queryByText("Rank to top")).toBeNull();
    expect(within(menu).queryByText("Rename")).toBeNull();
    expect(within(menu).queryByText("Hyperlinks")).toBeNull();
    expect(within(menu).queryByText("Respawn settings")).toBeNull();
    fireEvent.pointerMove(within(menu).getByText("Status"));
    fireEvent.click(within(menu).getByText("Status"));
    fireEvent.keyDown(within(menu).getByText("Status"), { key: "ArrowRight" });
    const done = (await screen.findAllByRole("menuitemradio")).find((m) => m.textContent?.includes("Done"))!;
    fireEvent.click(done);
    const status = (id: string) => useAppStore.getState().workItems[id].status;
    expect([status("a"), status("b"), status("c")]).toEqual(["done", "not_started", "done"]);
  });

  it("sets the status of every picked item with the status keys, not of the list's selection", async () => {
    seed([item("a", "Apply to Acme"), item("b", "Apply to Beta"), item("c", "Apply to Cee"), item("x", "Elsewhere")]);
    // An item selected in the list before searching: hidden now, it must not change.
    useAppStore.setState({ selectedWorkItemIds: ["x"] });
    const input = renderPanel();
    await type(input, "apply");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Apply to Acme" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Apply to Cee" }));
    const press = (key: string) =>
      act(() => handleShortcut(new KeyboardEvent("keydown", { key }), { dialogWasOpen: false, toggleShortcutsOverlay: () => {}, openTimesheet: () => {} }));
    press("d");
    const status = (id: string) => useAppStore.getState().workItems[id].status;
    expect([status("a"), status("b"), status("c"), status("x")]).toEqual(["done", "not_started", "done", "not_started"]);
    // One undo step puts both back.
    act(() => useAppStore.getState().undo());
    expect([status("a"), status("c")]).toEqual(["not_started", "not_started"]);
    // Every status key, not only D.
    for (const [key, value] of [["p", "pending"], ["i", "in_progress"], ["b", "blocked"], ["n", "not_started"], ["d", "done"]]) {
      press(key);
      expect([status("a"), status("b"), status("c"), status("x")]).toEqual([value, "not_started", value, "not_started"]);
    }
  });

  it("leaves out moving and reparenting when the picks are in different trees", async () => {
    const OTHER_TREE = "org::tree-2";
    const OTHER_LIST = "org::bl-2";
    seed([
      item("a", "Apply to Acme"),
      item("b", "Apply to Beta", { backlogAssignments: { [OTHER_TREE]: OTHER_LIST }, ranks: { [OTHER_LIST]: 0 } }),
    ]);
    useAppStore.setState((s) => ({
      backlogs: { ...s.backlogs, [OTHER_LIST]: { id: OTHER_LIST, name: "Elsewhere", parentId: null, childrenIds: [], treeId: OTHER_TREE, rank: 0 } },
      backlogTrees: { ...s.backlogTrees, [OTHER_TREE]: { id: OTHER_TREE, name: "Home", rootBacklogIds: [OTHER_LIST], rank: 1 } },
    }) as never);
    const input = renderPanel();
    await type(input, "apply");
    fireEvent.click(screen.getByRole("button", { name: "Select all 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit selected…" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByText("Move…")).toBeNull();
    expect(within(menu).queryByText("Reparent…")).toBeNull();
    expect(within(menu).getByText("Delete")).toBeInTheDocument();
  });

  it("offers for several only the statuses all their lists have", async () => {
    const OTHER_TREE = "org::tree-2";
    const OTHER_LIST = "org::bl-2";
    seed([
      item("a", "Apply to Acme"),
      item("b", "Apply to Beta", { backlogAssignments: { [OTHER_TREE]: OTHER_LIST }, ranks: { [OTHER_LIST]: 0 } }),
    ]);
    useAppStore.setState((s) => ({
      backlogs: { ...s.backlogs, [OTHER_LIST]: { id: OTHER_LIST, name: "Elsewhere", parentId: null, childrenIds: [], treeId: OTHER_TREE, rank: 0 } },
      backlogTrees: { ...s.backlogTrees, [OTHER_TREE]: { id: OTHER_TREE, name: "Home", rootBacklogIds: [OTHER_LIST], rank: 1 } },
    }) as never);
    // The other tree's list has statuses of its own: no Pending or Blocked, and one of its own.
    const own = (key: string, label: string, rank: number) => ({ id: `s-${key}`, backlogId: OTHER_LIST, key, label, color: "#000000", rank });
    useBacklogStatusesStore.setState({
      statusesByBacklog: { [OTHER_LIST]: [own("not_started", "To do", 0), own("in_progress", "Doing", 1), own("review", "Review", 2), own("done", "Done", 3)] },
    });
    const input = renderPanel();
    await type(input, "apply");
    const statusChoices = async () => {
      const menu = await screen.findByRole("menu");
      fireEvent.pointerMove(within(menu).getByText("Status"));
      fireEvent.click(within(menu).getByText("Status"));
      fireEvent.keyDown(within(menu).getByText("Status"), { key: "ArrowRight" });
      return (await screen.findAllByRole("menuitemradio")).map((m) => m.textContent);
    };
    // One alone: its own list's statuses.
    fireEvent.contextMenu(within(screen.getByRole("listbox", { name: "Search results" })).getAllByRole("option").find((o) => o.textContent?.includes("Acme"))!);
    expect(await statusChoices()).toEqual(["Not Started", "In Progress", "Pending", "Blocked", "Done"]);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Select all 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit selected…" }));
    expect(await statusChoices()).toEqual(["Not Started", "In Progress", "Done"]);
  });
});
