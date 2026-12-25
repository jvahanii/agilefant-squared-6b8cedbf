/**
 * The "Check for closed ads" button in the backlog header reads this store. What it has
 * to get right is the bookkeeping either side of the request: a work item may
 * carry several links and a link may be on several items, batches must not
 * exceed what the endpoint accepts, and a run that fails half way is still
 * worth what it found — the items already marked are as true as they were.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}));

import { POSTING_BATCH, closedCheckMessage, linkedItemsIn, useClosedPostingsStore } from "@/store/closedPostingsStore";

const state = () => useClosedPostingsStore.getState();

/** Answer as the endpoint does: every URL asked about, closed or not. */
const answer = (closedUrls: string[]) => (_name: string, opts: { body: { urls: string[] } }) => ({
  data: { results: opts.body.urls.map((url) => ({ url, closed: closedUrls.includes(url) })) },
  error: null,
});

/** Answer as a board that refuses us does: reachable, but nothing learnt. */
const refuse = (status: number) => (_name: string, opts: { body: { urls: string[] } }) => ({
  data: { results: opts.body.urls.map((url) => ({ url, closed: false, unreachable: status })) },
  error: null,
});

beforeEach(() => {
  useClosedPostingsStore.setState({
    closed: new Set(),
    checked: new Set(),
    unknown: new Set(),
    atTop: new Set(),
    checking: false,
    progress: null,
  });
  localStorage.clear();
  invoke.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("closedPostingsStore", () => {
  it("marks the items whose posting has closed, and only those", async () => {
    invoke.mockImplementation(answer(["https://b.example/2"]));

    const result = await state().check([
      { id: "i1", title: "i1", urls: ["https://b.example/1"] },
      { id: "i2", title: "i2", urls: ["https://b.example/2"] },
      { id: "i3", title: "i3", urls: ["https://b.example/3"] },
    ]);

    expect([...state().closed]).toEqual(["i2"]);
    expect([...state().checked].sort()).toEqual(["i1", "i2", "i3"]);
    expect(result).toEqual({ closed: 1, checked: 3, unknown: 0, fromTitle: 0, error: undefined });
  });

  it("closes an item when any one of its links has closed", async () => {
    invoke.mockImplementation(answer(["https://b.example/second"]));

    await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/first", "https://b.example/second"] }]);

    expect([...state().closed]).toEqual(["i1"]);
  });

  it("marks every item sharing a closed link, and fetches it once", async () => {
    invoke.mockImplementation(answer(["https://b.example/same"]));

    await state().check([
      { id: "i1", title: "i1", urls: ["https://b.example/same"] },
      { id: "i2", title: "i2", urls: ["https://b.example/same"] },
    ]);

    expect([...state().closed].sort()).toEqual(["i1", "i2"]);
    expect(invoke.mock.calls[0][1].body.urls).toEqual(["https://b.example/same"]);
  });

  it("splits a long list into batches the endpoint will accept", async () => {
    invoke.mockImplementation(answer([]));
    const items = Array.from({ length: POSTING_BATCH + 5 }, (_, i) => ({
      id: `i${i}`,
      title: `i${i}`,
      urls: [`https://b.example/${i}`],
    }));

    await state().check(items);

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[0][1].body.urls).toHaveLength(POSTING_BATCH);
    expect(invoke.mock.calls[1][1].body.urls).toHaveLength(5);
    expect(state().checked.size).toBe(POSTING_BATCH + 5);
  });

  it("keeps what the first batch found when a later one fails", async () => {
    invoke
      .mockImplementationOnce(answer(["https://b.example/0"]))
      .mockResolvedValueOnce({ data: null, error: new Error("network is down") });
    const items = Array.from({ length: POSTING_BATCH + 5 }, (_, i) => ({
      id: `i${i}`,
      title: `i${i}`,
      urls: [`https://b.example/${i}`],
    }));

    const result = await state().check(items);

    expect([...state().closed]).toEqual(["i0"]);
    expect(result.checked).toBe(POSTING_BATCH);
    expect(result.error).toBe("network is down");
    expect(state().checking).toBe(false);
  });

  it("reports an error the endpoint returned in its body", async () => {
    invoke.mockResolvedValue({ data: { error: "forbidden: superuser only" }, error: null });

    const result = await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect(result.error).toBe("forbidden: superuser only");
    expect(state().closed.size).toBe(0);
  });

  /** A non-2xx answer as supabase-js reports it: a generic message, the response on context. */
  const httpError = (status: number, body: unknown) => ({
    data: null,
    error: Object.assign(new Error("Edge Function returned a non-2xx status code"), {
      context: new Response(JSON.stringify(body), { status }),
    }),
  });

  it("asks again once when the sign-in token had expired on the way", async () => {
    // 2026-09-21: a batch held up by a sleeping laptop left with a stale token.
    invoke
      .mockResolvedValueOnce(httpError(401, { error: "unauthorized: JWT expired" }))
      .mockImplementationOnce(answer(["https://b.example/1"]));

    const result = await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.error).toBeUndefined();
    expect([...state().closed]).toEqual(["i1"]);
  });

  it("says to sign in again when the retry is refused too, and asks no more", async () => {
    invoke.mockResolvedValue(httpError(401, { error: "unauthorized: JWT expired" }));

    const result = await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.error).toBe("Your sign-in had expired. Reload the page and run the check again.");
  });

  it("reports the function's own reason for any other refusal, without retrying", async () => {
    invoke.mockResolvedValue(httpError(403, { error: "forbidden: superuser only" }));

    const result = await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(result.error).toBe("forbidden: superuser only");
  });

  it("does nothing, and asks nothing, when no item carries a link", async () => {
    const result = await state().check([{ id: "i1", title: "i1", urls: [] }]);

    expect(invoke).not.toHaveBeenCalled();
    expect(result).toEqual({ closed: 0, checked: 0, unknown: 0, fromTitle: 0 });
  });

  it("replaces a previous run's marks on the items it checks again", async () => {
    useClosedPostingsStore.setState({ closed: new Set(["i1"]), checked: new Set(["i1"]) });
    invoke.mockImplementation(answer([]));

    await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect([...state().closed]).toEqual([]);
    expect([...state().checked]).toEqual(["i1"]);
  });

  /**
   * An import checks two lists at once, and the header button checks the one
   * in view; each must leave the other's marks alone, and count only its own.
   */
  it("keeps the marks on items it was not asked about", async () => {
    useClosedPostingsStore.setState({
      closed: new Set(["elsewhere"]),
      checked: new Set(["elsewhere"]),
      unknown: new Set(["unread-elsewhere"]),
    });
    invoke.mockImplementation(answer([]));

    const result = await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/1"] }]);

    expect([...state().closed]).toEqual(["elsewhere"]);
    expect([...state().checked].sort()).toEqual(["elsewhere", "i1"]);
    expect([...state().unknown]).toEqual(["unread-elsewhere"]);
    expect(result).toEqual({ closed: 0, checked: 1, unknown: 0, fromTitle: 0, error: undefined });
  });

  /**
   * The distinction the whole feature rests on. LinkedIn answers 999 to an
   * address it takes for a robot, and a backlog checked from a datacentre meets
   * that often. Counting those as open would report a list of dead ads as a
   * healthy one — which is exactly what it did, until it said so.
   */
  it("does not count a posting it could not read as open", async () => {
    invoke.mockImplementation(refuse(999));

    const result = await state().check([
      { id: "i1", title: "i1", urls: ["https://b.example/1"] },
      { id: "i2", title: "i2", urls: ["https://b.example/2"] },
    ]);

    expect([...state().unknown].sort()).toEqual(["i1", "i2"]);
    expect(state().closed.size).toBe(0);
    expect(result).toEqual({ closed: 0, checked: 2, unknown: 2, fromTitle: 0, error: undefined });
  });

  it("settles an item from whichever of its links did answer", async () => {
    invoke.mockImplementation((_name: string, opts: { body: { urls: string[] } }) => ({
      data: {
        results: opts.body.urls.map((url) => ({
          url,
          closed: false,
          unreachable: url.endsWith('blocked') ? 999 : null,
        })),
      },
      error: null,
    }));

    await state().check([{ id: "i1", title: "i1", urls: ["https://b.example/blocked", "https://b.example/fine"] }]);

    expect([...state().unknown]).toEqual([]);
    expect([...state().checked]).toEqual(["i1"]);
  });

  /**
   * The cheapest answer there is. The import writes the closing date into the
   * title, so an item whose date has gone by is closed without asking anyone --
   * and a board that refuses the request cannot take that away.
   */
  it("closes an item from its own title without a request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-15T09:00:00.000Z"));
    invoke.mockImplementation(answer([]));

    const result = await state().check([
      { id: "past", title: "0816 OP Senior Product Owner", urls: ["https://b.example/1"] },
      { id: "ahead", title: "0920 Fennia Product owner", urls: ["https://b.example/2"] },
    ]);

    expect([...state().closed]).toEqual(["past"]);
    expect(result.fromTitle).toBe(1);
    // Only the one still ahead of its date was worth a request.
    expect(invoke.mock.calls[0][1].body.urls).toEqual(["https://b.example/2"]);
  });

  it("asks nothing at all when every title has already answered", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-15T09:00:00.000Z"));

    const result = await state().check([
      { id: "a", title: "0816 One", urls: ["https://b.example/1"] },
      { id: "b", title: "0901 Two", urls: ["https://b.example/2"] },
    ]);

    expect(invoke).not.toHaveBeenCalled();
    expect(result).toEqual({ closed: 2, checked: 2, unknown: 0, fromTitle: 2 });
    expect([...state().closed].sort()).toEqual(["a", "b"]);
  });

});

describe("forget", () => {
  it("clears the marks on the items given, and only those", () => {
    useClosedPostingsStore.setState({
      closed: new Set(["here", "elsewhere"]),
      checked: new Set(["here", "elsewhere"]),
      unknown: new Set(["here-unread"]),
    });
    state().forget(["here", "here-unread"]);
    expect([...state().closed]).toEqual(["elsewhere"]);
    expect([...state().checked]).toEqual(["elsewhere"]);
    expect(state().unknown.size).toBe(0);
  });
});

describe("linkedItemsIn", () => {
  const item = (id: string, backlog: string) =>
    ({ id, title: id, backlogAssignments: { tree: backlog } }) as unknown as import("@/types/models").WorkItem;
  const link = (url: string) => [{ url }] as unknown as import("@/types/models").Hyperlink[];

  it("takes the linked items of these lists, leaving out the ones asked to", () => {
    const workItems = { a: item("a", "dl"), b: item("b", "open"), c: item("c", "other"), d: item("d", "dl"), e: item("e", "dl") };
    const hyperlinks = { a: link("https://x/a"), b: link("https://x/b"), c: link("https://x/c"), e: link("https://x/e") };
    const picked = linkedItemsIn(workItems, hyperlinks, "tree", new Set(["dl", "open"]), new Set(["e"]));
    // c is in another list, d has no link, e was just imported.
    expect(picked).toEqual([
      { id: "a", title: "a", urls: ["https://x/a"] },
      { id: "b", title: "b", urls: ["https://x/b"] },
    ]);
  });
});

describe("closed ads shown first", () => {
  it("lifts nothing while the check runs, then every closed ad it found once it is over", async () => {
    let atTopMidRun: string[] | null = null;
    invoke.mockImplementation((name: string, opts: { body: { urls: string[] } }) => {
      // The second batch: the first batch's closed ad is marked but not yet lifted.
      if (opts.body.urls.includes("https://x/last")) atTopMidRun = [...state().atTop];
      return answer(["https://x/0", "https://x/last"])(name, opts);
    });
    const items = Array.from({ length: POSTING_BATCH }, (_, i) => ({ id: `i${i}`, title: "", urls: [`https://x/${i}`] }));
    items.push({ id: "last", title: "", urls: ["https://x/last"] });

    await state().check(items);

    expect(atTopMidRun).toEqual([]);
    expect([...state().atTop].sort()).toEqual(["i0", "last"]);
  });

  it("is remembered in this browser, and read back when the app starts", async () => {
    invoke.mockImplementation(answer(["https://x/1"]));
    await state().check([
      { id: "i1", title: "", urls: ["https://x/1"] },
      { id: "i2", title: "", urls: ["https://x/2"] },
    ]);
    expect(JSON.parse(localStorage.getItem("closed-postings-v1")!)).toEqual({ closed: ["i1"], atTop: ["i1"] });

    vi.resetModules();
    const fresh = (await import("@/store/closedPostingsStore")).useClosedPostingsStore.getState();
    expect([...fresh.atTop]).toEqual(["i1"]);
    expect([...fresh.closed]).toEqual(["i1"]);
  });

  it("drops an ad a later check finds open again, and keeps other lists' ones", async () => {
    useClosedPostingsStore.setState({ closed: new Set(["i1", "other"]), atTop: new Set(["i1", "other"]) });
    invoke.mockImplementation(answer([]));
    await state().check([{ id: "i1", title: "", urls: ["https://x/1"] }]);
    expect([...state().atTop]).toEqual(["other"]);
  });

  it("is let go by Clear marks", async () => {
    invoke.mockImplementation(answer(["https://x/1"]));
    await state().check([{ id: "i1", title: "", urls: ["https://x/1"] }]);
    state().forget(["i1"]);
    expect(state().atTop.size).toBe(0);
    expect(localStorage.getItem("closed-postings-v1")).toBeNull();
  });
});

describe("closedCheckMessage", () => {
  it("reports the three outcomes apart", () => {
    expect(closedCheckMessage({ closed: 2, checked: 10, unknown: 3, fromTitle: 1 })).toEqual({
      title: "2 closed ads",
      description: "5 still open, 3 could not be reached, 1 from a closing date already on the item. Of 10 checked; nothing was changed — the closed ones are shown first, on this device only.",
    });
  });

  it("says what was done with the closed ones, where something was", () => {
    expect(closedCheckMessage({ closed: 2, checked: 10, unknown: 0, fromTitle: 0 }, "2 moved to Skipped.").description).toBe(
      "8 still open. Of 10 checked. 2 moved to Skipped.",
    );
  });

  it("warns when most could not be reached, and when the run stopped", () => {
    expect(closedCheckMessage({ closed: 0, checked: 4, unknown: 3, fromTitle: 0 }).variant).toBe("destructive");
    expect(closedCheckMessage({ closed: 0, checked: 0, unknown: 0, fromTitle: 0, error: "boom" })).toEqual({
      title: "Could not check the ads",
      description: "boom",
      variant: "destructive",
    });
  });
});
