/**
 * Where the job picker imports to — one list, chosen on the saved search and
 * kept by id — and the order the list is left in.
 */
import { describe, it, expect } from "vitest";
import {
  DEFAULT_MIRROR_BACKLOG_ID,
  DEFAULT_SECOND_MIRROR_BACKLOG_ID,
  NO_SECOND_MIRROR,
  countOpenAds,
  findImportList,
  findMirrorTarget,
  findSecondMirrorTarget,
  hasClosingDate,
  APPLIED_BACKLOG_ID,
  SKIPPED_BACKLOG_ID,
  importListOrder,
  listsShownInPicker,
  postingUrlsIn,
} from "@/lib/autoPlace";
import type { Backlog } from "@/types/models";

const backlog = (id: string, name: string, treeId: string): Backlog => ({
  id, name, parentId: null, childrenIds: [], treeId, rank: 0,
});

const TREE = "org::bt-1";
const OTHER = "org::bt-2";

const search = (list: string | null, tree_id = TREE) => ({ tree_id, auto_place_backlog_id: list });

describe("findImportList", () => {
  it("is the list the saved search names, by id", () => {
    const backlogs = { a: backlog("a", "Open jobs", TREE), c: backlog("c", "Inbox", TREE) };
    expect(findImportList(backlogs, search("a"))).toBe("a");
  });

  it("does not care what the list is called", () => {
    expect(findImportList({ a: backlog("a", "Renamed again", TREE) }, search("a"))).toBe("a");
  });

  it("is nothing when none is chosen, or the list is gone or in another tree", () => {
    const backlogs = { a: backlog("a", "x", TREE), b: backlog("b", "y", OTHER) };
    expect(findImportList(backlogs, search(null))).toBeNull();
    expect(findImportList(backlogs, search("deleted"))).toBeNull();
    expect(findImportList(backlogs, search("b"))).toBeNull();
    expect(findImportList(backlogs, { tree_id: TREE })).toBeNull();
    expect(findImportList(backlogs, null)).toBeNull();
  });
});

describe("the order the list is left in", () => {
  const job = (title: string, deadline?: string) => ({ title, deadline });
  // Already by name, as the picker hands it over.
  const byName = [
    job("Alma Media - AI", "2026-10-11"),
    job("Basware - Portfolio Architect"),
    job("Fennia - Product owner", "2026-09-30"),
    job("Kesko - Manager", "2026-10-11"),
    job("Nordea - AI Platform Engineer"),
  ];

  it("puts the jobs with a deadline first, soonest at the top, then the rest by name", () => {
    expect(importListOrder(byName, true).map((j) => j.title)).toEqual([
      "Fennia - Product owner",
      // Closing the same day: by name.
      "Alma Media - AI",
      "Kesko - Manager",
      // No deadline: after every one that has, by name.
      "Basware - Portfolio Architect",
      "Nordea - AI Platform Engineer",
    ]);
  });

  it("leaves name order alone where the date is the start of the name", () => {
    // "0930 …" sorts ahead of "1011 …", and both ahead of any letter.
    const named = [job("0930 Fennia - Product owner"), job("1011 Alma Media - AI"), job("Nordea - AI Platform Engineer")];
    expect(importListOrder(named, false)).toEqual(named);
  });

  it("does not change the list it is given", () => {
    const before = [...byName];
    importListOrder(byName, true);
    expect(byName).toEqual(before);
  });
});

describe("hasClosingDate", () => {
  it("counts a deadline, or the date a name starts with", () => {
    const now = new Date("2026-09-21T12:00:00Z");
    expect(hasClosingDate({ title: "Fennia - Product owner", deadline: "2026-09-30" }, now)).toBe(true);
    expect(hasClosingDate({ title: "0930 Fennia - Product owner" }, now)).toBe(true);
    expect(hasClosingDate({ title: "Nordea - AI Platform Engineer" }, now)).toBe(false);
  });
});

describe("findMirrorTarget", () => {
  const NEXT_TREE = "org::bt-next";

  it("uses the list the search chose, found by id", () => {
    const backlogs = { chosen: backlog("chosen", "Applied", NEXT_TREE) };
    expect(findMirrorTarget(backlogs, TREE, "chosen")).toEqual({ backlogId: "chosen", treeId: NEXT_TREE });
  });

  it("falls back to the shortlist it used before, until the search chooses", () => {
    const backlogs = { [DEFAULT_MIRROR_BACKLOG_ID]: backlog(DEFAULT_MIRROR_BACKLOG_ID, "Renamed shortlist", NEXT_TREE) };
    expect(findMirrorTarget(backlogs, TREE, null)).toEqual({ backlogId: DEFAULT_MIRROR_BACKLOG_ID, treeId: NEXT_TREE });
    expect(findMirrorTarget(backlogs, TREE)).toEqual({ backlogId: DEFAULT_MIRROR_BACKLOG_ID, treeId: NEXT_TREE });
  });

  it("does not fall back to a list that only has the default's name", () => {
    const backlogs = { other: backlog("other", "Hae näitä seuraavaksi", NEXT_TREE) };
    expect(findMirrorTarget(backlogs, TREE, null)).toBeNull();
  });

  it("gives nothing for a chosen list that has since been deleted", () => {
    expect(findMirrorTarget({}, TREE, "gone")).toBeNull();
  });

  it("gives nothing for a list in the tree being imported into", () => {
    // An item holds one list per tree: "mirroring" there would move it.
    const backlogs = { same: backlog("same", "Inbox", TREE) };
    expect(findMirrorTarget(backlogs, TREE, "same")).toBeNull();
  });
});

describe("findSecondMirrorTarget", () => {
  const NEXT_TREE = "org::bt-next";
  const SHARED_TREE = "other-org::bt-shared";
  const first = { backlogId: "shortlist", treeId: NEXT_TREE };
  const backlogs = {
    shortlist: backlog("shortlist", "Hae näitä seuraavaksi", NEXT_TREE),
    applied: backlog("applied", "Haettu", NEXT_TREE),
    potential: backlog("potential", "potentiaaliset", SHARED_TREE),
    inbox: backlog("inbox", "Inbox", TREE),
  };
  /** The same lists with the default among them, in the tree given. */
  const withDefault = (treeId = SHARED_TREE) => ({
    ...backlogs,
    [DEFAULT_SECOND_MIRROR_BACKLOG_ID]: backlog(DEFAULT_SECOND_MIRROR_BACKLOG_ID, "Renamed", treeId),
  });

  it("uses the list the search chose, found by id — in a tree shared with the organisation too", () => {
    expect(findSecondMirrorTarget(backlogs, TREE, first, "potential")).toEqual({ backlogId: "potential", treeId: SHARED_TREE });
    expect(findSecondMirrorTarget(withDefault(), TREE, first, "potential")).toEqual({
      backlogId: "potential",
      treeId: SHARED_TREE,
    });
  });

  it("falls back to the default list until the search chooses one", () => {
    const theDefault = { backlogId: DEFAULT_SECOND_MIRROR_BACKLOG_ID, treeId: SHARED_TREE };
    expect(findSecondMirrorTarget(withDefault(), TREE, first, null)).toEqual(theDefault);
    expect(findSecondMirrorTarget(withDefault(), TREE, first, undefined)).toEqual(theDefault);
    expect(findSecondMirrorTarget(withDefault(), TREE, first, "")).toEqual(theDefault);
  });

  it("has none where the default is not in the organisation's data — a list of the same name does not count", () => {
    expect(findSecondMirrorTarget(backlogs, TREE, first, null)).toBeNull();
  });

  it("has none once the search has chosen Nowhere, though the default is there", () => {
    // Saved on searches: another value would put those back on the default.
    expect(NO_SECOND_MIRROR).toBe("none");
    expect(findSecondMirrorTarget(withDefault(), TREE, first, NO_SECOND_MIRROR)).toBeNull();
  });

  it("gives nothing for a chosen list that has since been deleted — not the default either", () => {
    expect(findSecondMirrorTarget(backlogs, TREE, first, "gone")).toBeNull();
    expect(findSecondMirrorTarget(withDefault(), TREE, first, "gone")).toBeNull();
  });

  it("gives nothing for a list in the tree imported into, or in the first list's tree — the default included", () => {
    // An item holds one list per tree: a second mirror there would take it
    // out of the list the import or the first mirror filed it in.
    expect(findSecondMirrorTarget(backlogs, TREE, first, "inbox")).toBeNull();
    expect(findSecondMirrorTarget(backlogs, TREE, first, "applied")).toBeNull();
    expect(findSecondMirrorTarget(withDefault(TREE), TREE, first, null)).toBeNull();
    expect(findSecondMirrorTarget(withDefault(NEXT_TREE), TREE, first, null)).toBeNull();
  });

  it("stands alone when there is no first list", () => {
    expect(findSecondMirrorTarget(backlogs, TREE, null, "applied")).toEqual({ backlogId: "applied", treeId: NEXT_TREE });
  });
});

describe("countOpenAds", () => {
  const NOW = "2026-09-21T12:00:00Z";
  const ad = (id: string, title: string) => ({ id, title });

  it("leaves out an ad whose closing date has gone by", () => {
    const ads = [ad("a", "0915 Fennia — Product owner"), ad("b", "0930 Metsä Group — Business AI")];
    expect(countOpenAds(ads, new Set(), NOW)).toBe(1);
  });

  it("counts an ad that closes today as open", () => {
    expect(countOpenAds([ad("a", "0921 Elisa — AI lead")], new Set(), NOW)).toBe(1);
  });

  it("leaves out an ad a posting check marked closed, dated or not", () => {
    const ads = [ad("a", "1011 Alma Media — AI"), ad("b", "Nordea — AI Platform Engineer"), ad("c", "Wärtsilä — Agile Coach")];
    expect(countOpenAds(ads, new Set(["a", "b"]), NOW)).toBe(1);
  });

  it("counts an ad with no date in its title as open unless marked closed", () => {
    expect(countOpenAds([ad("a", "Nordea — AI Platform Engineer")], new Set(), NOW)).toBe(1);
  });
});

describe("the postings a list already holds", () => {
  const item = (id: string, assignments: Record<string, string>) => ({ id, backlogAssignments: assignments });
  const items = {
    a: item("a", { jobs: "open", next: "shortlist" }),
    b: item("b", { jobs: "open" }),
    c: item("c", { next: "skipped" }),
    d: item("d", { other: "shortlist" }),
  };
  const links = {
    a: [{ url: "https://x/a" }, { url: "https://x/a-second" }],
    b: [{ url: "https://x/b" }],
    c: [{ url: "https://x/c" }],
    d: [{ url: "https://x/d" }],
  };

  it("are the links of the items filed in it — every link of each", () => {
    expect([...postingUrlsIn(items, links, { backlogId: "shortlist", treeId: "next" })].sort()).toEqual([
      "https://x/a",
      "https://x/a-second",
    ]);
  });

  it("go by the list an item holds for that tree, not by the id turning up anywhere", () => {
    // "d" names "shortlist" for another tree altogether.
    expect(postingUrlsIn(items, links, { backlogId: "shortlist", treeId: "next" }).has("https://x/d")).toBe(false);
  });

  it("are none where there is no list, or nothing is loaded", () => {
    expect(postingUrlsIn(items, links, null).size).toBe(0);
    expect(postingUrlsIn(undefined, links, { backlogId: "shortlist", treeId: "next" }).size).toBe(0);
    expect(postingUrlsIn(items, undefined, { backlogId: "shortlist", treeId: "next" }).size).toBe(0);
  });
});

describe("the lists the picker says a posting is already in", () => {
  const NEXT = "org::bt-next";
  const mirror = { backlogId: "shortlist", treeId: NEXT };
  const lists = (over: Record<string, Backlog> = {}) => ({
    shortlist: backlog("shortlist", "Hae näitä seuraavaksi", NEXT),
    [APPLIED_BACKLOG_ID]: backlog(APPLIED_BACKLOG_ID, "Lanka vetämässä", NEXT),
    ...over,
  });

  it("are the list mirrored to, then the list of jobs applied for — each by its id", () => {
    expect(listsShownInPicker(lists(), TREE, [mirror])).toEqual([mirror, { backlogId: APPLIED_BACKLOG_ID, treeId: NEXT }]);
    // Renamed, it is still the same list.
    // The skipped list too, or a closed job moved there would come back as new.
    const skipped = lists({ [SKIPPED_BACKLOG_ID]: backlog(SKIPPED_BACKLOG_ID, "Skipped", NEXT) });
    expect(listsShownInPicker(skipped, TREE, [mirror])[2]).toEqual({ backlogId: SKIPPED_BACKLOG_ID, treeId: NEXT });
    const renamed = lists({ [APPLIED_BACKLOG_ID]: backlog(APPLIED_BACKLOG_ID, "Waiting to hear", NEXT) });
    expect(listsShownInPicker(renamed, TREE, [mirror])[1]).toEqual({ backlogId: APPLIED_BACKLOG_ID, treeId: NEXT });
  });

  it("leave out the applied-for list where the organisation has no such list", () => {
    expect(listsShownInPicker({ shortlist: backlog("shortlist", "Shortlist", NEXT) }, TREE, [mirror])).toEqual([mirror]);
  });

  it("leave it out when it sits in the tree imported into, where the search already says", () => {
    const inImportTree = lists({ [APPLIED_BACKLOG_ID]: backlog(APPLIED_BACKLOG_ID, "Lanka vetämässä", TREE) });
    expect(listsShownInPicker(inImportTree, TREE, [mirror])).toEqual([mirror]);
  });

  it("name it once when it is itself the list mirrored to, and alone when nothing is mirrored", () => {
    const itself = { backlogId: APPLIED_BACKLOG_ID, treeId: NEXT };
    expect(listsShownInPicker(lists(), TREE, [itself])).toEqual([itself]);
    expect(listsShownInPicker(lists(), TREE, [null, null])).toEqual([itself]);
  });

  it("are both lists mirrored to, the first first, then the list of jobs applied for", () => {
    const shared = { backlogId: "potential", treeId: "other-org::bt-shared" };
    expect(listsShownInPicker(lists(), TREE, [mirror, shared])).toEqual([
      mirror,
      shared,
      { backlogId: APPLIED_BACKLOG_ID, treeId: NEXT },
    ]);
    // With no first list, the second still counts.
    expect(listsShownInPicker(lists(), TREE, [null, shared])[0]).toEqual(shared);
  });
});
