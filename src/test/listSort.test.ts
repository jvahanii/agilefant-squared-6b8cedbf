/**
 * The orders a backlog's top level can be shown in. Each mode has one job, and
 * every tie falls back on rank, so items that sort equal keep the order they
 * already had and the list does not shuffle between renders.
 */
import { describe, it, expect } from "vitest";
import type { WorkItem } from "@/types/models";
import { atTopFirst, isListSortMode, sortTopLevel, statusSortPositions, type ListSortContext } from "@/lib/listSort";

const T = "tree";
const BL = "backlog";

const item = (id: string, title: string, rank: number, status = "not_started"): WorkItem =>
  ({
    id,
    title,
    status,
    parentId: null,
    childrenIds: [],
    backlogAssignments: { [T]: BL },
    ranks: { [BL]: rank },
  }) as WorkItem;

const STATUSES = ["not_started", "in_progress", "pending", "blocked", "done"].map((key) => ({ key }));

const ctx = (over: Partial<ListSortContext> = {}): ListSortContext => ({
  teamsByItem: {},
  teamNames: {},
  statusPosition: (wi) => statusSortPositions(STATUSES).get(wi.status) ?? null,
  ...over,
});

const ids = (items: WorkItem[]) => items.map((i) => i.id);

describe("sortTopLevel", () => {
  const items = [item("c", "Charlie", 0), item("a", "alpha", 1), item("b", "Bravo", 2)];

  it("leaves rank order alone in rank mode", () => {
    expect(ids(sortTopLevel(items, "rank", T, ctx()))).toEqual(["c", "a", "b"]);
  });

  it("sorts by name, ignoring case", () => {
    expect(ids(sortTopLevel(items, "name-asc", T, ctx()))).toEqual(["a", "b", "c"]);
    expect(ids(sortTopLevel(items, "name-desc", T, ctx()))).toEqual(["c", "b", "a"]);
  });

  it("sorts names naturally, so a number reads as a number", () => {
    const numbered = [item("10", "Item 10", 0), item("2", "Item 2", 1), item("1", "Item 1", 2)];
    expect(ids(sortTopLevel(numbered, "name-asc", T, ctx()))).toEqual(["1", "2", "10"]);
  });

  it("keeps rank order among items with the same name", () => {
    const twins = [item("second", "Same", 5), item("first", "Same", 1)];
    expect(ids(sortTopLevel(twins, "name-asc", T, ctx()))).toEqual(["first", "second"]);
    // Z→A reverses the name only, not the tie-break.
    expect(ids(sortTopLevel(twins, "name-desc", T, ctx()))).toEqual(["first", "second"]);
  });

  it("sorts by status: in progress, pending, blocked, not started, done, with an unknown status last", () => {
    const mixed = [
      item("done", "D", 0, "done"),
      item("odd", "O", 1, "custom_retired"),
      item("new", "N", 2, "not_started"),
      item("stuck", "S", 3, "blocked"),
      item("waiting", "P", 4, "pending"),
      item("wip", "W", 5, "in_progress"),
    ];
    expect(ids(sortTopLevel(mixed, "status", T, ctx()))).toEqual(["wip", "waiting", "stuck", "new", "done", "odd"]);
  });

  it("sorts by team name, by the first team alphabetically, with no team last", () => {
    const teamed = [item("none", "N", 0), item("zeta", "Z", 1), item("both", "B", 2), item("alpha", "A", 3)];
    const context = ctx({
      teamsByItem: { zeta: ["t-z"], both: ["t-z", "t-a"], alpha: ["t-a"] },
      teamNames: { "t-z": "Zulu", "t-a": "Apollo" },
    });
    // "both" belongs to Zulu and Apollo, so it sorts as Apollo; the tie with
    // "alpha" is settled by rank.
    expect(ids(sortTopLevel(teamed, "team", T, context))).toEqual(["both", "alpha", "zeta", "none"]);
  });

  it("does not change the array it was given", () => {
    const copy = [...items];
    sortTopLevel(items, "name-asc", T, ctx());
    expect(items).toEqual(copy);
  });
});

describe("statusSortPositions", () => {
  const sorted = (...keys: string[]) =>
    [...statusSortPositions(keys.map((key) => ({ key })))].sort((a, b) => a[1] - b[1]).map(([key]) => key);

  it("is the same whatever order the list's board has its statuses in", () => {
    const order = ["in_progress", "pending", "blocked", "not_started", "done"];
    expect(sorted("not_started", "in_progress", "pending", "blocked", "done")).toEqual(order);
    expect(sorted("done", "blocked", "not_started", "pending", "in_progress")).toEqual(order);
  });

  it("puts a list's own statuses between blocked and not started, or after done where the list has them there", () => {
    expect(sorted("not_started", "review", "in_progress", "qa", "blocked", "done", "no_go", "dropped")).toEqual([
      "in_progress", "blocked", "review", "qa", "not_started", "done", "no_go", "dropped",
    ]);
  });

  it("compares across lists with different statuses", () => {
    const short = statusSortPositions([{ key: "not_started" }, { key: "in_progress" }, { key: "done" }]);
    const full = statusSortPositions(STATUSES);
    expect(short.get("done")).toBe(full.get("done"));
    expect(short.get("in_progress")!).toBeLessThan(full.get("pending")!);
    expect(short.get("not_started")!).toBeGreaterThan(full.get("blocked")!);
  });
});

describe("isListSortMode", () => {
  it("accepts only the known modes", () => {
    expect(isListSortMode("team")).toBe(true);
    expect(isListSortMode("priority")).toBe(false);
    expect(isListSortMode(undefined)).toBe(false);
  });
});

describe("rating ★ best first", () => {
  const rated = (id: string, rank: number, rating?: number): WorkItem =>
    ({ ...item(id, id, rank), rating }) as WorkItem;

  it("puts the highest rating first and the unrated last", () => {
    const items = [rated("three", 0, 3), rated("unrated", 1), rated("five", 2, 5), rated("one", 3, 1)];
    expect(sortTopLevel(items, "rating-desc", T, ctx()).map((i) => i.id)).toEqual([
      "five",
      "three",
      "one",
      "unrated",
    ]);
  });

  it("keeps the rank order among items rated the same, and among the unrated", () => {
    const items = [rated("b", 1, 4), rated("a", 0, 4), rated("d", 3), rated("c", 2)];
    expect(sortTopLevel(items, "rating-desc", T, ctx()).map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("treats a rating as a rating, not a number to be defaulted", () => {
    // An unrated item is one nobody has judged; it must not sort as a zero
    // would, above nothing, nor below a one as if it were worse.
    const items = [rated("unrated", 0), rated("one-star", 1, 1)];
    expect(sortTopLevel(items, "rating-desc", T, ctx()).map((i) => i.id)).toEqual(["one-star", "unrated"]);
  });

  it("is a mode the picker knows", () => {
    expect(isListSortMode("rating-desc")).toBe(true);
  });
});

describe("deadline, then rating ★", () => {
  const due = (id: string, rank: number, deadline?: string, rating?: number): WorkItem =>
    ({ ...item(id, id, rank), deadline, rating }) as WorkItem;
  const order = (items: WorkItem[]) => sortTopLevel(items, "deadline-rating", T, ctx()).map((i) => i.id);

  it("puts what is due first, first — whatever its stars", () => {
    expect(order([due("later-5", 1, "2026-10-20", 5), due("sooner-1", 2, "2026-10-12", 1)])).toEqual(["sooner-1", "later-5"]);
  });

  it("orders the things due the same day by rating, best first and unrated last", () => {
    expect(
      order([
        due("same-2", 1, "2026-10-12", 2),
        due("same-unrated", 2, "2026-10-12"),
        due("same-5", 3, "2026-10-12", 5),
        due("earlier-1", 4, "2026-10-11", 1),
      ]),
    ).toEqual(["earlier-1", "same-5", "same-2", "same-unrated"]);
  });

  it("puts items with no deadline after every one that has one, and those by rating too", () => {
    expect(
      order([due("none-3", 1, undefined, 3), due("none-5", 2, undefined, 5), due("none", 3), due("due-1", 4, "2027-01-01", 1)]),
    ).toEqual(["due-1", "none-5", "none-3", "none"]);
  });

  it("keeps rank order where deadline and rating are both the same", () => {
    expect(order([due("b", 2, "2026-10-12", 4), due("a", 1, "2026-10-12", 4)])).toEqual(["a", "b"]);
  });

  it("is offered only where the organization has both deadlines and ratings", async () => {
    const { listSortModes, listSortLabel } = await import("@/lib/listSort");
    const offered = (ratings: boolean, deadlines: boolean) => listSortModes(ratings, deadlines).map((m) => m.mode);
    expect(offered(true, true)).toContain("deadline-rating");
    expect(offered(true, false)).not.toContain("deadline-rating");
    expect(offered(false, true)).not.toContain("deadline-rating");
    expect(isListSortMode("deadline-rating")).toBe(true);
    expect(listSortLabel("deadline-rating")).toBe("Deadline, then rating ★");
  });
});

describe("offering the rating mode", () => {
  it("is offered only where the organization rates its items", async () => {
    const { listSortModes } = await import("@/lib/listSort");
    expect(listSortModes(false).map((m) => m.mode)).not.toContain("rating-desc");
    expect(listSortModes(true).map((m) => m.mode)).toContain("rating-desc");
    // The other modes are the same either way.
    expect(listSortModes(false).map((m) => m.mode)).toEqual(["rank", "name-asc", "name-desc", "status", "team"]);
  });
});

describe("atTopFirst", () => {
  it("moves the lifted items to the front, each group keeping its order", () => {
    const rows = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(atTopFirst(rows, new Set(["d", "b"])).map((r) => r.id)).toEqual(["b", "d", "a", "c"]);
    expect(atTopFirst(rows, new Set()).map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
  });
});
