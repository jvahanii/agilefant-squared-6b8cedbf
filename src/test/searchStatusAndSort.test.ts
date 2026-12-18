/**
 * Finding items by status, and sorting search results by status, deadline or
 * created date (2026-12-18): lib/itemSearch.ts and lib/searchSort.ts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { matchItem, nothingFound, parseQuery, suggestCommands, type SearchContext } from "@/lib/itemSearch";
import {
  effectiveSearchSort,
  searchSortModes,
  sortSearchResults,
  useSearchSortStore,
} from "@/lib/searchSort";
import type { WorkItem, WorkItemStatus } from "@/types/models";

const NOW = new Date(2026, 11, 18, 12);
const STATUSES = ["Not Started", "In Progress", "Pending", "Blocked", "Done", "Waiting for reply"];

let n = 0;
const item = (title: string, extra: Partial<WorkItem> = {}) =>
  ({
    id: `wi-${++n}`,
    title,
    status: "not_started" as WorkItemStatus,
    backlogAssignments: {},
    ...extra,
  }) as WorkItem;

/** Each status key's name in the list, as the lists' statuses give it. */
const ctx: SearchContext = {
  statusNames: (i) => {
    const label: Record<string, string> = {
      not_started: "Not Started",
      in_progress: "In Progress",
      blocked: "Blocked",
      done: "Done",
      waiting: "Waiting for reply",
    };
    return [i.status.replace(/_/g, " "), label[i.status] ?? ""].filter(Boolean);
  },
};

const finds = (query: string, it: WorkItem) => matchItem(it, parseQuery(query, NOW, STATUSES), ctx) !== null;

describe("/status", () => {
  it("finds items by the start of their status's name, a name of several words included", () => {
    const started = item("Write the offer", { status: "in_progress" as WorkItemStatus });
    expect(finds("/status in progress", started)).toBe(true);
    expect(finds("/status in", started)).toBe(true);
    expect(finds("/status blocked", started)).toBe(false);
    expect(finds("/status waiting for", item("Call back", { status: "waiting" as WorkItemStatus }))).toBe(true);
  });

  it("reads the words after a status as words to look for", () => {
    const parsed = parseQuery("/status in progress offer", NOW, STATUSES);
    expect(parsed.commands.map((c) => c.text)).toEqual(["/status in progress"]);
    expect(parsed.words).toEqual(["offer"]);
    expect(finds("/status blocked offer", item("The offer", { status: "blocked" as WorkItemStatus }))).toBe(true);
    expect(finds("/status blocked offer", item("The budget", { status: "blocked" as WorkItemStatus }))).toBe(false);
  });

  it("falls back to the status's key when the lists' names are not known", () => {
    expect(matchItem(item("X", { status: "in_progress" as WorkItemStatus }), parseQuery("/status in", NOW))).not.toBeNull();
    expect(matchItem(item("X", { status: "blocked" as WorkItemStatus }), parseQuery("/status in", NOW))).toBeNull();
  });

  it("says so when nothing has that status, and is offered among the commands", () => {
    expect(nothingFound(parseQuery("/status archived", NOW, STATUSES), "/status archived")).toBe(
      "No items have a status called “archived”",
    );
    expect(suggestCommands("/st").map((c) => c.usage)).toEqual(["/status name"]);
    expect(parseQuery("/status", NOW, STATUSES).unknown).toEqual(["/status"]);
  });
});

describe("sorting search results", () => {
  const POSITION: Record<string, number> = { not_started: 0, in_progress: 1, blocked: 3, done: 4 };
  const statusPosition = (i: WorkItem) => POSITION[i.status] ?? null;
  const result = (title: string, extra: Partial<WorkItem> = {}) =>
    ({ kind: "workitem" as const, item: item(title, extra), backlogId: "bl" });
  const list = { kind: "backlog" as const, backlogName: "A list" };
  const titles = (rs: ReadonlyArray<{ kind: string; item?: WorkItem }>) => rs.map((r) => (r.kind === "workitem" ? r.item!.title : "(list)"));

  // In best-match order, as the search gives them.
  const results = [
    result("best", { status: "done" as WorkItemStatus, deadline: "2026-12-30", createdOn: "2026-12-01" }),
    list,
    result("second", { status: "in_progress" as WorkItemStatus, createdOn: "2026-12-15" }),
    result("third", { status: "not_started" as WorkItemStatus, deadline: "2026-12-20" }),
    result("fourth", { status: "in_progress" as WorkItemStatus, deadline: "2026-12-19", createdOn: "2026-11-02" }),
    result("odd status", { status: "archived" as WorkItemStatus }),
  ];

  it("keeps the best match first when asked to", () => {
    expect(titles(sortSearchResults(results, "match", statusPosition, NOW))).toEqual(titles(results));
  });

  it("by status: in the order of the list's statuses, best match first among equals, unknown statuses and lists last", () => {
    expect(titles(sortSearchResults(results, "status", statusPosition, NOW))).toEqual([
      "third", "second", "fourth", "best", "odd status", "(list)",
    ]);
  });

  it("by deadline: soonest first, those without one after", () => {
    expect(titles(sortSearchResults(results, "deadline", statusPosition, NOW))).toEqual([
      "fourth", "third", "best", "second", "odd status", "(list)",
    ]);
  });

  it("by created date, either way, with unknown dates last", () => {
    expect(titles(sortSearchResults(results, "created-desc", statusPosition, NOW))).toEqual([
      "second", "best", "fourth", "third", "odd status", "(list)",
    ]);
    expect(titles(sortSearchResults(results, "created-asc", statusPosition, NOW))).toEqual([
      "fourth", "best", "second", "third", "odd status", "(list)",
    ]);
  });

  it("offers deadline and created only where the organisation uses them, and falls back to best match", () => {
    expect(searchSortModes(false, false).map((m) => m.mode)).toEqual(["match", "status"]);
    expect(searchSortModes(true, true).map((m) => m.mode)).toEqual(["match", "status", "deadline", "created-desc", "created-asc"]);
    expect(effectiveSearchSort("deadline", false, true)).toBe("match");
    expect(effectiveSearchSort("created-asc", true, true)).toBe("created-asc");
  });

  describe("the choice", () => {
    beforeEach(() => {
      localStorage.clear();
      useSearchSortStore.setState({ mode: "match" });
    });

    it("is kept in this browser, and best match as no choice at all", () => {
      useSearchSortStore.getState().setMode("status");
      expect(localStorage.getItem("search-sort-v1")).toBe("status");
      useSearchSortStore.getState().setMode("match");
      expect(localStorage.getItem("search-sort-v1")).toBeNull();
    });
  });
});
