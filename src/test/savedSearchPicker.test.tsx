/**
 * The job-search picker, now one component shared by Bells & Whistles and the
 * header's Run job search dialog, and the header button that opens it.
 *
 * For the picker what matters is that moving it changed nothing it does: it
 * searches on its own, starts already-seen and closed postings unticked, imports
 * what is ticked, and closes when there is nothing to show. For the button, that
 * it appears only for a superuser, and only where there is a search to run.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

// An import here runs the whole flow -- search, read, import, reload, wait for
// the new items, rank -- and waitForItems polls in 250ms steps. A test that
// clicks Import is therefore seconds long, and the default 5s left no room:
// these tests began failing in CI as the file grew, each one leaving its own
// polling behind. The work itself is unchanged; only the allowance is.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 20_000 });

const callGmail = vi.fn();
/** The picker reads postings batch by batch; by default they state nothing. */
const postingFacts = vi.fn();
/** The career pages a job search reads after the mail; by default it names none. */
const careerPages = vi.fn();
vi.mock("@/lib/gmailConnector", () => ({
  callGmail: (body: { action: string }) =>
    body.action === "posting_facts"
      ? postingFacts(body)
      : body.action === "career_pages"
        ? careerPages(body)
        : callGmail(body),
}));
const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ toast: (...args: unknown[]) => toast(...args) }));

const loadFromSupabase = vi.fn().mockResolvedValue(undefined);
const applySiblingOrder = vi.fn();
const runBulk = vi.fn((fn: () => void) => fn());
const moveWorkItemsToBacklog = vi.fn();
const removeWorkItemsFromTreeBulk = vi.fn();
const setWorkItemRating = vi.fn();
const setWorkItemDeadline = vi.fn();
/** The slice of the store the picker reads; backlogs decide auto-placing. */
let storeState: Record<string, unknown> = {};
const appStoreState = () => ({ loadFromSupabase, applySiblingOrder, runBulk, moveWorkItemsToBacklog, removeWorkItemsFromTreeBulk, setWorkItemRating, setWorkItemDeadline, workItems: {}, backlogs: {}, ...storeState });
vi.mock("@/store/appStore", () => ({
  useAppStore: Object.assign(
    (select: (s: ReturnType<typeof appStoreState>) => unknown) => select(appStoreState()),
    { getState: () => appStoreState() },
  ),
}));

let superuser = true;
vi.mock("@/contexts/ScrambleContext", () => ({ useScramble: () => ({ isSuperuser: superuser }) }));
let savedSearches: unknown[] = [];
/** The saved search's import-list and mirror columns, as the picker reads them. */
let autoPlaceRow: Record<string, string | boolean | null> | null = null;
const updates: Record<string, unknown>[] = [];
/** The applications queued, and what the database answers. */
const queueRows = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => Promise.resolve({ data: savedSearches, error: null }),
        maybeSingle: () => Promise.resolve({ data: autoPlaceRow, error: null }),
        update: (values: Record<string, unknown>) => {
          updates.push(values);
          return chain;
        },
        upsert: (rows: Record<string, unknown>[], options: unknown) => ({ select: () => Promise.resolve(queueRows(rows, options)) }),
      };
      return chain;
    },
  },
}));
/** The closed-ads check an import runs on the lists it filled. */
const checkClosed = vi.fn().mockResolvedValue({ closed: 1, checked: 2, unknown: 0, fromTitle: 0 });
/** Work item ids a posting check has marked closed. */
let closedIds = new Set<string>();
/** Whether another closed-ads check (the list header button) is going. */
let checkingNow = false;
vi.mock("@/store/closedPostingsStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/store/closedPostingsStore")>()),
  useClosedPostingsStore: { getState: () => ({ checking: checkingNow, check: checkClosed, closed: closedIds, forget: vi.fn() }) },
}));
let readerInstalled = false;
const readPostingFacts = vi.fn();
vi.mock("@/lib/postingReader", () => ({
  postingReaderAvailable: async () => readerInstalled,
  readableInBrowser: (url: string) => url.includes("jobly.fi"),
  readPostingFacts: (...args: unknown[]) => readPostingFacts(...args),
}));
/**
 * Waiting for the imported items to arrive polls the store every 250ms for up
 * to 20s, and that polling outlives the test that started it: with every test
 * that clicks Import leaving one behind, later tests in this file grew slow
 * enough to fail on timing. Stubbed by default, and only the test about the
 * waiting itself uses the real one.
 */
let realWaitForItems = false;
vi.mock("@/lib/waitForItems", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/waitForItems")>();
  return {
    waitForItems: (...args: Parameters<typeof actual.waitForItems>) =>
      realWaitForItems ? actual.waitForItems(...args) : Promise.resolve(true),
  };
});
vi.mock("@/store/orgStore", () => ({
  useOrgStore: (select: (s: { activeOrgId: string; roleOverride: null }) => unknown) =>
    select({ activeOrgId: "org-1", roleOverride: null }),
}));

import { SavedSearchPicker } from "@/components/SavedSearchPicker";
import { OPEN_JOBS_BACKLOG_ID, SKIPPED_BACKLOG_ID } from "@/lib/autoPlace";
import { useOrgSettingsStore } from "@/store/orgSettingsStore";
import { JobSearchRunButton } from "@/components/JobSearchRunButton";

const SEARCH = { id: "q-1", query: "is:unread", tree_id: "tree-1", backlog_id: "bl-1" };

const link = (over: Record<string, unknown>) => ({
  url: "https://www.linkedin.com/jobs/view/1",
  title: "Fortum — Product owner",
  messageId: "m-1",
  subject: "New jobs",
  from: "LinkedIn <jobalerts-noreply@linkedin.com>",
  date: "2026-09-16T10:00:00Z",
  alreadyImported: false,
  ...over,
});

// The postings in these tests close in late September and in October 2026.
// Read against the real calendar, each of them is a closed posting from the day
// after its date — unticked, without its rating and mirror controls — and
// every test that imports one starts failing that morning, as seven did on 12
// October. So the whole file reads one fixed day, before any of them closes.
// Only Date is faked: the timers the picker waits on still run. A test that
// needs another day sets it itself.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-21T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

beforeEach(() => {
  callGmail.mockReset();
  postingFacts.mockReset();
  postingFacts.mockResolvedValue({ facts: [] });
  careerPages.mockReset();
  careerPages.mockResolvedValue({ pages: [], links: [] });
  toast.mockReset();
  loadFromSupabase.mockClear();
  superuser = true;
  savedSearches = [];
  autoPlaceRow = null;
  updates.length = 0;
  queueRows.mockReset();
  queueRows.mockImplementation((rows: unknown[]) => ({ data: rows.map((_, i) => ({ id: String(i) })), error: null }));
  readerInstalled = false;
  readPostingFacts.mockReset();
  applySiblingOrder.mockReset();
  runBulk.mockClear();
  moveWorkItemsToBacklog.mockReset();
  setWorkItemRating.mockReset();
  setWorkItemDeadline.mockReset();
  useOrgSettingsStore.setState({ settings: {} });
  storeState = {};
  checkClosed.mockClear();
  closedIds = new Set();
  checkingNow = false;
  realWaitForItems = false;
});

describe("SavedSearchPicker", () => {
  it("searches by itself, and starts already-seen and closed postings unticked", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/new", title: "New one" }),
        link({ url: "https://x/seen", title: "Seen one", alreadyImported: true, alreadyIn: "Applied" }),
        link({ url: "https://x/closed", title: "Closed one", applicationsClosed: true }),
      ],
    });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Searching Gmail");

    await screen.findByText("New one");
    expect(callGmail).toHaveBeenCalledWith(
      expect.objectContaining({ action: "preview", query: "is:unread", treeId: "tree-1", backlogId: "bl-1" }),
    );
    const boxes = screen.getAllByRole("checkbox");
    // [select-all for the email, New, Seen, Closed]
    expect(boxes.slice(1).map((b) => b.getAttribute("data-state"))).toEqual(["checked", "unchecked", "unchecked"]);
    expect(screen.getByText("already in Applied")).toBeInTheDocument();
  });

  it("says what it is doing while it reads the postings, then uses what they say", async () => {
    callGmail.mockResolvedValueOnce({
      links: Array.from({ length: 8 }, (_, i) =>
        link({ url: `https://x/${i}`, title: `Job ${i}`, messageId: i < 4 ? "m-1" : "m-2" }),
      ),
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    postingFacts
      .mockImplementationOnce(async ({ links }: { links: { url: string }[] }) => {
        await gate;
        return {
          facts: links.map((l) => ({
            url: l.url,
            deadline: l.url === "https://x/0" ? "2026-10-11" : null,
            applicationsClosed: l.url === "https://x/1",
          })),
        };
      })
      .mockResolvedValueOnce({ facts: [] });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Found 8 jobs in 2 emails. Reading job postings for deadlines and cities… 0/8",
      ),
    );
    // Asked for without the postings, which it reads itself, six at a time.
    expect(callGmail.mock.calls[0][0]).toMatchObject({ action: "preview", readPostings: false });
    expect(postingFacts.mock.calls[0][0].links).toHaveLength(6);
    release();

    await screen.findByText("Job 0");
    await waitFor(() => expect(postingFacts).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(postingFacts.mock.calls[1][0].links.map((l: { url: string }) => l.url)).toEqual(["https://x/6", "https://x/7"]);
    // What the postings said is on the rows, and the closed one starts unticked.
    expect(screen.getAllByText(/^closes /)).toHaveLength(1);
    expect(screen.getByText("Not selected: no longer accepting applications. Tick it to import anyway.")).toBeInTheDocument();
  });

  it("reads every undated posting, not only the first forty", async () => {
    callGmail.mockResolvedValueOnce({
      links: Array.from({ length: 50 }, (_, i) => link({ url: `https://x/${i}`, title: `Job ${i}` })),
    });
    postingFacts.mockImplementation(async ({ links }: { links: { url: string }[] }) => ({
      facts: links.map((l) => ({ url: l.url, deadline: l.url === "https://x/49" ? "2026-12-09" : null, applicationsClosed: false })),
    }));

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Job 49");
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    const read = postingFacts.mock.calls.flatMap(([body]) => body.links.map((l: { url: string }) => l.url));
    expect(read).toHaveLength(50);
    expect(screen.getAllByText(/^closes /)).toHaveLength(1);
  });

  it("lists the jobs as soon as the mail has been read, and shows how far the rest has got", async () => {
    // The list used to wait for every posting to be read — most of the wait,
    // and none of it needed to start reading the list.
    autoPlaceRow = { auto_place_backlog_id: "dl" };
    storeState = {
      backlogs: { dl: { id: "dl", name: "Open jobs", parentId: null, childrenIds: [], treeId: "tree-1", rank: 0 } },
      workItems: {},
    };
    callGmail.mockResolvedValueOnce({
      links: Array.from({ length: 8 }, (_, i) => link({ url: `https://x/${i}`, title: `Job ${i}`, messageId: "m-1" })),
    });
    const gates: Array<() => void> = [];
    postingFacts.mockImplementation(
      ({ links }: { links: { url: string }[] }) =>
        new Promise((resolve) =>
          gates.push(() =>
            resolve({ facts: links.map((l) => ({ url: l.url, deadline: null, applicationsClosed: l.url === "https://x/1" })) }),
          ),
        ),
    );

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);

    // Rows are there while the first batch of postings is still out …
    await screen.findByText("Job 0");
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(screen.getByRole("status")).toHaveTextContent("Reading job postings for deadlines and cities… 0/8");
    const bar = screen.getByRole("progressbar", { name: "How far the search has got" });
    const startedAt = Number(bar.getAttribute("aria-valuenow") ?? bar.getAttribute("data-value") ?? 0);
    // … and nothing can be imported, or declined, from a list still being filled in.
    expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Do not import anything/ })).toBeDisabled();

    // A row ticked off by hand meanwhile keeps what the reader chose.
    const rowTicks = () => screen.getAllByRole("checkbox").slice(1).map((box) => box.getAttribute("data-state"));
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(rowTicks()[0]).toBe("unchecked");

    gates[0]();
    await waitFor(() => expect(gates).toHaveLength(2));
    // What the first six said is on their rows already: the closed one is unticked.
    await waitFor(() => expect(rowTicks().slice(0, 3)).toEqual(["unchecked", "unchecked", "checked"]));
    expect(screen.getByRole("status")).toHaveTextContent("6/8");
    expect(Number(screen.getByRole("progressbar").getAttribute("aria-valuenow") ?? 100)).toBeGreaterThanOrEqual(startedAt);

    gates[1]();
    // Done: the bar goes, and the list can be imported.
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled();
    expect(rowTicks()[0]).toBe("unchecked");
    postingFacts.mockReset();
  });

  it("reads a posting the mail dated for its cities, shows them, and imports them", async () => {
    callGmail
      .mockResolvedValueOnce({
        links: [link({ url: "https://www.linkedin.com/jobs/view/7", title: "Nokia — Standardization Lead", deadline: "2026-10-11" })],
      })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 });
    postingFacts.mockResolvedValueOnce({
      facts: [{ url: "https://www.linkedin.com/jobs/view/7", deadline: null, applicationsClosed: false, cities: ["Espoo", "Dallas", "Bangalore"] }],
    });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    // Two and a count on the row, like the item's name; every one on hover.
    const cities = await screen.findByText("Espoo, Dallas +1 more");
    expect(cities).toHaveAttribute("title", "Espoo, Dallas, Bangalore");
    expect(postingFacts.mock.calls[0][0].links.map((l: { url: string }) => l.url)).toEqual(["https://www.linkedin.com/jobs/view/7"]);

    fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));
    await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(callGmail.mock.calls[1][0].links[0]).toMatchObject({ deadline: "2026-10-11", cities: ["Espoo", "Dallas", "Bangalore"] });
  });

  it("shows cities the mail itself gave, without reading the posting", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({
          url: "https://tyomarkkinatori.fi/henkiloasiakkaat/avoimet-tyopaikat/1f93da93-4577-45e3-9edb-73c024fed812",
          title: "Joppl Oy — servicenow ITSM expert",
          deadline: "2026-09-30",
          cities: ["Espoo", "Helsinki"],
        }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    expect(await screen.findByText("Espoo, Helsinki")).toBeInTheDocument();
    expect(postingFacts).not.toHaveBeenCalled();
  });

  it("shows no location line for a posting known to name no city", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ url: "https://x/remote", title: "Remote one", deadline: "2026-10-01", cities: [] })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Remote one");
    expect(document.querySelector("svg.lucide-map-pin")).toBeNull();
    expect(postingFacts).not.toHaveBeenCalled();
  });

  it("still shows the list when the postings cannot be read", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ url: "https://x/a", title: "Unread posting" })] });
    postingFacts.mockRejectedValueOnce(new Error("unknown action"));
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Unread posting");
    expect(screen.getByText("deadline unknown")).toBeInTheDocument();
  });

  it("says why each unticked row is unticked, and nothing for the ticked ones", async () => {
    // A posting whose closing date has gone by is unticked as well, with its
    // own reason — it used to stay ticked with a date already in the past.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-17T09:00:00Z"));
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/new", title: "Open one", deadline: "2026-09-30" }),
        link({ url: "https://x/seen", title: "Seen one", alreadyImported: true, alreadyIn: "Applied" }),
        link({ url: "https://x/closed", title: "Closed one", applicationsClosed: true }),
        link({ url: "https://x/late", title: "Late one", deadline: "2026-09-10" }),
      ],
    });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Open one");

    expect(screen.getAllByRole("checkbox").slice(1).map((b) => b.getAttribute("data-state"))).toEqual([
      "checked",
      "unchecked",
      "unchecked",
      "unchecked",
    ]);
    const reasons = screen.getAllByText(/^Not selected:/).map((e) => e.textContent);
    expect(reasons).toEqual([
      "Not selected: already in Applied. Tick it to import anyway.",
      "Not selected: no longer accepting applications. Tick it to import anyway.",
      "Not selected: the closing date has passed. Tick it to import anyway.",
    ]);
    vi.useRealTimers();
  });

  it("lists a posting once however many emails carried it, and says how many", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/a", title: "Role A", messageId: "m-new", subject: "Newest alert", date: "2026-09-18T10:00:00Z" }),
        link({ url: "https://x/b", title: "Role B", messageId: "m-new", subject: "Newest alert", date: "2026-09-18T10:00:00Z" }),
        link({ url: "https://x/a", title: "Role A again", messageId: "m-old", subject: "Older digest", date: "2026-09-17T10:00:00Z" }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Role A");

    // The older digest's copy is folded into the kept row rather than listed,
    // so its card is gone too — it carried nothing else.
    expect(screen.queryByText("Role A again")).not.toBeInTheDocument();
    expect(screen.queryByText("Older digest")).not.toBeInTheDocument();
    expect(screen.getByText("also in 1 other email")).toBeInTheDocument();

    // [select-all for Newest alert, Role A, Role B] — nothing left unticked for
    // being a repeat, because no repeat is on screen.
    expect(screen.getAllByRole("checkbox").map((b) => b.getAttribute("data-state"))).toEqual([
      "checked",
      "checked",
      "checked",
    ]);
    // Still two emails: the folded copy came from one, and "mark read" covers it.
    expect(screen.getByText(/^2 jobs, out of which 2 seem new, found in 2 emails/)).toBeInTheDocument();
  });

  it("keeps an email's card when it carried something of its own", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/a", title: "Role A", messageId: "m-new", subject: "Newest alert", date: "2026-09-18T10:00:00Z" }),
        link({ url: "https://x/a", title: "Role A again", messageId: "m-old", subject: "Older digest", date: "2026-09-17T10:00:00Z" }),
        link({ url: "https://x/c", title: "Role C", messageId: "m-old", subject: "Older digest", date: "2026-09-17T10:00:00Z" }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Role C");

    expect(screen.getByText("Older digest")).toBeInTheDocument();
    expect(screen.queryByText("Role A again")).not.toBeInTheDocument();
    // Each card counts what it still shows, not what it arrived with: the older
    // digest brought two postings and now lists one, like the newest alert.
    expect(screen.getAllByText(/^1 job in this email/)).toHaveLength(2);
  });

  it("never lets a keyword filter fold a matching posting out of sight", async () => {
    // Folded over everything, the newest alert's copy would be the one kept; a
    // filter naming the older digest hides that copy and would fold away the
    // one it matched — so the job disappears from a search that found it.
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/a", title: "Role A", messageId: "m-new", subject: "Newest alert", date: "2026-09-18T10:00:00Z" }),
        link({ url: "https://x/a", title: "Role A again", messageId: "m-old", subject: "Older digest", date: "2026-09-17T10:00:00Z" }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Role A");

    fireEvent.change(screen.getByPlaceholderText("Filter by keyword…"), { target: { value: "Older digest" } });
    expect(await screen.findByText("Role A again")).toBeInTheDocument();
    expect(screen.queryByText("Role A")).not.toBeInTheDocument();
  });

  it("hides the unticked ads with Only ticked, and shows them again when it is turned off", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://x/new", title: "Open one" }),
        link({ url: "https://x/other", title: "Other one" }),
        link({ url: "https://x/seen", title: "Seen one", alreadyImported: true, alreadyIn: "Applied" }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Open one");

    const onlyTicked = screen.getByRole("switch", { name: "Show only ticked ads" });
    fireEvent.click(onlyTicked);
    expect(screen.getByText("Open one")).toBeInTheDocument();
    expect(screen.queryByText("Seen one")).not.toBeInTheDocument();
    expect(screen.getByText(/^2 jobs.*(filtered from 3)/)).toBeInTheDocument();

    // Unticking one while the list shows only ticked ads takes it out of the list.
    fireEvent.click(screen.getByRole("checkbox", { name: /Other one/ }));
    expect(screen.queryByText("Other one")).not.toBeInTheDocument();

    fireEvent.click(onlyTicked);
    expect(screen.getByText("Seen one")).toBeInTheDocument();
    expect(screen.getByText("Other one")).toBeInTheDocument();
  });

  it("says so when Only ticked leaves nothing to show", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ url: "https://x/seen", title: "Seen one", alreadyImported: true })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Seen one");
    fireEvent.click(screen.getByRole("switch", { name: "Show only ticked ads" }));
    expect(screen.getByText(/No ads are ticked/)).toBeInTheDocument();
  });

  it("imports only what is ticked, into the search's own list until another is chosen, then closes and reloads", async () => {
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: "https://x/a", title: "A" }), link({ url: "https://x/b", title: "B", alreadyImported: true })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 });
    const onClose = vi.fn();

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await screen.findByText("A");
    fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const importCall = callGmail.mock.calls[1][0];
    expect(importCall).toMatchObject({ action: "import", mode: "jobs", treeId: "tree-1", backlogId: "bl-1", queryId: "q-1" });
    expect(importCall.links.map((l: { url: string }) => l.url)).toEqual(["https://x/a"]);
    await waitFor(() => expect(loadFromSupabase).toHaveBeenCalled());
  });

  it("sends the rating given on a row, and nothing for rows left unrated", async () => {
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: "https://x/a", title: "A" }), link({ url: "https://x/b", title: "B", messageId: "m-2" })] })
      .mockResolvedValueOnce({ created: 2, skipped: 0, collapsed: 0 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("A");
    // Both rows start ticked and unrated.
    const starsA = screen.getByRole("group", { name: "Rating for A: unrated" });
    fireEvent.click(within(starsA).getByRole("button", { name: "3 stars" }));
    fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

    await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
    const links = callGmail.mock.calls[1][0].links;
    expect(links.find((l: { url: string }) => l.url === "https://x/a")).toMatchObject({ rating: 3 });
    expect(links.find((l: { url: string }) => l.url === "https://x/b")).not.toHaveProperty("rating");
  });

  describe("changing a closing date on a row", () => {
    /** Opens the row's date editor, writes the date in and saves it. */
    const setDate = (title: string, text: string) => {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Change the closing date of ${title}:`) }));
      fireEvent.change(screen.getByRole("textbox", { name: `Closing date of ${title}` }), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    };

    it("imports the posting with the date written in, and leaves the others as found", async () => {
      callGmail
        .mockResolvedValueOnce({
          links: [
            link({ url: "https://x/a", title: "A", deadline: "2026-09-30" }),
            link({ url: "https://x/b", title: "B", messageId: "m-2", deadline: "2026-10-05" }),
          ],
        })
        .mockResolvedValueOnce({ created: 2, skipped: 0, collapsed: 0 });

      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("A");
      setDate("A", "15.10.2026");
      // The row says the new date, and choosing it did not untick the row.
      expect(screen.getByRole("button", { name: /^Change the closing date of A:/ })).toHaveTextContent(
        `closes ${new Date("2026-10-15").toLocaleDateString()}`,
      );
      expect(screen.getByRole("checkbox", { name: "A" })).toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

      await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
      const links = callGmail.mock.calls[1][0].links;
      expect(links.find((l: { url: string }) => l.url === "https://x/a")).toMatchObject({ deadline: "2026-10-15" });
      expect(links.find((l: { url: string }) => l.url === "https://x/b")).toMatchObject({ deadline: "2026-10-05" });
    });

    it("goes back to the date found", async () => {
      callGmail
        .mockResolvedValueOnce({ links: [link({ url: "https://x/a", title: "A", deadline: "2026-09-30" })] })
        .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 });

      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("A");
      setDate("A", "2026-10-15");
      fireEvent.click(screen.getByRole("button", { name: /^Change the closing date of A:/ }));
      fireEvent.click(screen.getByRole("button", { name: "Use the date found" }));
      fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

      await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
      expect(callGmail.mock.calls[1][0].links[0]).toMatchObject({ deadline: "2026-09-30" });
    });

    it("changes the deadline of an item already in the tree, where the organization keeps deadlines", async () => {
      useOrgSettingsStore.setState({ settings: { "org-1": { deadlinesEnabled: true } as never } });
      storeState = {
        workItems: {
          "alma-old": {
            id: "alma-old", title: "Alma Media — AI", status: "not_started", parentId: null, childrenIds: [],
            deadline: "2026-10-11", backlogAssignments: { "tree-1": "bl-1" }, ranks: {},
          },
        },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", alreadyImported: true, alreadyIn: "Open jobs" })],
      });

      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Alma");
      setDate("Alma", "2026-10-20");
      expect(setWorkItemDeadline).toHaveBeenCalledWith("alma-old", "2026-10-20");
    });

    it("leaves an item already in the tree alone where its date is part of its name", async () => {
      storeState = {
        workItems: {
          "alma-old": {
            id: "alma-old", title: "1011 Alma Media — AI", status: "not_started", parentId: null, childrenIds: [],
            backlogAssignments: { "tree-1": "bl-1" }, ranks: {},
          },
        },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", alreadyImported: true, alreadyIn: "Open jobs" })],
      });

      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Alma");
      expect(screen.queryByRole("button", { name: /^Change the closing date of Alma:/ })).not.toBeInTheDocument();
    });
  });

  describe("checking the ads already in the list for closed ones", () => {
    const existing = (id: string, backlogId: string) => ({
      id, title: id, status: "not_started", parentId: null, childrenIds: [],
      backlogAssignments: { "tree-1": backlogId }, ranks: { [backlogId]: 0 },
    });
    /** "bl-1" holds one linked ad and one without a link; "bl-other" one more. */
    const lists = () => {
      storeState = {
        backlogs: {
          "bl-1": { id: "bl-1", name: "ICT jobs inbox", parentId: null, childrenIds: [], treeId: "tree-1", rank: 0 },
          "bl-other": { id: "bl-other", name: "Open jobs", parentId: null, childrenIds: [], treeId: "tree-1", rank: 1 },
        },
        workItems: {
          old: existing("old", "bl-1"),
          unlinked: existing("unlinked", "bl-1"),
          elsewhere: existing("elsewhere", "bl-other"),
        },
        hyperlinks: { old: [{ url: "https://x/old" }], elsewhere: [{ url: "https://x/elsewhere" }] },
      };
      callGmail
        .mockResolvedValueOnce({ links: [link({ url: "https://x/a", title: "A" })] })
        .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0, createdIds: ["fresh"] })
        .mockResolvedValueOnce({ marked: 1 });
    };
    const show = async () => {
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("A");
    };
    const importNow = async () => {
      await waitFor(() => expect(screen.getByRole("button", { name: /^Import selected into / })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));
      await waitFor(() => expect(toast.mock.calls.some((c) => String(c[0].title).startsWith("Imported"))).toBe(true));
    };
    const summary = () => toast.mock.calls.find((c) => String(c[0].title).startsWith("Imported"))![0];
    const existingAdsToast = () => toast.mock.calls.find((c) => String(c[0].title).startsWith("Existing ads"));

    it("starts while the search runs, on what is in the list imported into, with a link", async () => {
      lists();
      await show();
      // Before anything is imported: nothing waits for it afterwards.
      await waitFor(() => expect(checkClosed).toHaveBeenCalledTimes(1));
      expect(checkClosed.mock.calls[0][0]).toEqual([{ id: "old", title: "old", urls: ["https://x/old"] }]);
    });

    it("clears the open-jobs list of closed ads once checked, without an import, and says so", async () => {
      lists();
      const list = (id: string, name: string, treeId: string) => ({ id, name, parentId: null, childrenIds: [], treeId, rank: 0 });
      storeState = {
        backlogs: {
          [OPEN_JOBS_BACKLOG_ID]: list(OPEN_JOBS_BACKLOG_ID, "Open jobs", "tree-1"),
          [SKIPPED_BACKLOG_ID]: list(SKIPPED_BACKLOG_ID, "Skipped", "tree-2"),
          "bl-next": list("bl-next", "Next", "tree-2"),
        },
        workItems: {
          gone: existing("gone", OPEN_JOBS_BACKLOG_ID),
          open: existing("open", OPEN_JOBS_BACKLOG_ID),
          goneNext: { ...existing("goneNext", OPEN_JOBS_BACKLOG_ID), backlogAssignments: { "tree-1": OPEN_JOBS_BACKLOG_ID, "tree-2": "bl-next" } },
        },
        hyperlinks: { gone: [{ url: "https://x/1" }], open: [{ url: "https://x/2" }], goneNext: [{ url: "https://x/3" }] },
      };
      autoPlaceRow = { auto_place_backlog_id: OPEN_JOBS_BACKLOG_ID };
      closedIds = new Set(["gone", "goneNext"]);
      await show();
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: "Closed job ads cleared away",
            description: "1 moved to Skipped. 1 taken off Open jobs and kept in its other list. Undo takes it back.",
          }),
        ),
      );
      expect(moveWorkItemsToBacklog.mock.calls).toEqual([[["gone"], SKIPPED_BACKLOG_ID, "tree-2", "move", "tree-1"]]);
      expect(removeWorkItemsFromTreeBulk.mock.calls).toEqual([[[{ workItemId: "goneNext", treeId: "tree-1" }]]]);
    });

    it("puts an answer that is in by the import into the import's summary, with no report of its own", async () => {
      lists();
      await show();
      await waitFor(() => expect(checkClosed).toHaveBeenCalled());
      await importNow();
      expect(summary().description).toContain(
        "Existing ads: 1 closed ad. 1 still open. Of 2 checked; nothing was changed — the closed ones are shown first, on this device only.",
      );
      // Not checked a second time after the import, nor reported twice.
      await new Promise((r) => setTimeout(r, 300));
      expect(checkClosed).toHaveBeenCalledTimes(1);
      expect(existingAdsToast()).toBeUndefined();
    });

    it("reports a check still going at the import once it is done, after the summary", async () => {
      let finish: () => void = () => {};
      checkClosed.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ closed: 1, checked: 2, unknown: 0, fromTitle: 0 });
          }),
      );
      lists();
      await show();
      await waitFor(() => expect(checkClosed).toHaveBeenCalled());
      await importNow();
      expect(summary().description).not.toContain("Existing ads");
      // The answer comes after the summary's ten seconds, on a clock only this test moves.
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        vi.setSystemTime(Date.now() + 11_000);
        finish();
        await waitFor(() => expect(existingAdsToast()?.[0].title).toBe("Existing ads: 1 closed ad"));
        expect(checkClosed).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("checks the list chosen in the picker too, and the import takes that answer", async () => {
      checkClosed
        .mockResolvedValueOnce({ closed: 0, checked: 1, unknown: 0, fromTitle: 0 })
        .mockResolvedValueOnce({ closed: 1, checked: 1, unknown: 0, fromTitle: 0 });
      lists();
      await show();
      await waitFor(() => expect(checkClosed).toHaveBeenCalledTimes(1));
      fireEvent.change(screen.getByRole("combobox", { name: "Import into" }), { target: { value: "bl-other" } });
      await waitFor(() => expect(checkClosed).toHaveBeenCalledTimes(2));
      expect(checkClosed.mock.calls[1][0]).toEqual([{ id: "elsewhere", title: "elsewhere", urls: ["https://x/elsewhere"] }]);
      await importNow();
      expect(summary().title).toBe("Imported 1 work item into Open jobs");
      expect(summary().description).toContain("Existing ads: 1 closed ad.");
    });

    it("checks after the import, as before, when another check was going while it searched", async () => {
      checkingNow = true; // the list header's own check
      lists();
      await show();
      await new Promise((r) => setTimeout(r, 300));
      expect(checkClosed).not.toHaveBeenCalled();
      checkingNow = false;
      vi.useFakeTimers({ toFake: ["Date"] });
      checkClosed.mockImplementationOnce(async () => {
        vi.setSystemTime(Date.now() + 11_000);
        return { closed: 1, checked: 2, unknown: 0, fromTitle: 0 };
      });
      try {
        await importNow();
        await waitFor(() => expect(existingAdsToast()?.[0].title).toBe("Existing ads: 1 closed ad"));
        // Only what was there before: the new item is left out.
        expect(checkClosed.mock.calls[0][0]).toEqual([{ id: "old", title: "old", urls: ["https://x/old"] }]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("is not run for someone who is not a superuser", async () => {
      superuser = false;
      lists();
      await show();
      await importNow();
      await new Promise((r) => setTimeout(r, 300));
      expect(checkClosed).not.toHaveBeenCalled();
    });
  });

  it("marks every listed email read without importing, when nothing is worth it", async () => {
    callGmail
      .mockResolvedValueOnce({
        links: [
          link({ url: "https://x/a", title: "Seen A", messageId: "m-1", alreadyImported: true, alreadyIn: "Jobs" }),
          link({ url: "https://x/b", title: "Seen B", messageId: "m-1", alreadyImported: true, alreadyIn: "Jobs" }),
          link({ url: "https://x/c", title: "Seen C", messageId: "m-2", alreadyImported: true, alreadyIn: "Jobs" }),
        ],
      })
      .mockResolvedValueOnce({ marked: 2 });
    const onClose = vi.fn();

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await screen.findByText("Seen A");
    fireEvent.click(screen.getByRole("button", { name: "Do not import anything, mark 2 emails read" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callGmail).toHaveBeenLastCalledWith({ action: "mark_read", organizationId: "org-1", messageIds: ["m-1", "m-2"] });
    expect(callGmail.mock.calls.some((c) => c[0].action === "import")).toBe(false);
    expect(toast.mock.calls.map((c) => c[0].title)).toContain("2 emails marked as read");
  });

  it("stays open when Gmail will not mark the emails read", async () => {
    callGmail
      .mockResolvedValueOnce({ links: [link({ title: "Seen", alreadyImported: true })] })
      .mockRejectedValueOnce(new Error('{"error":"gmail_permission_missing"}'));
    const onClose = vi.fn();

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await screen.findByText("Seen");
    fireEvent.click(screen.getByRole("button", { name: "Do not import anything, mark 1 email read" }));

    await waitFor(() =>
      expect(toast.mock.calls.map((c) => c[0].title)).toContain("Could not mark the emails as read"),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says it is all caught up, and stays open, when every alert has been read", async () => {
    callGmail.mockResolvedValueOnce({ links: [] });
    const onClose = vi.fn();
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await screen.findByText("All caught up.");
    expect(screen.getByRole("status")).toHaveTextContent("no unread emails with job ads");
    expect(onClose).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says nothing matched, for a search that is not about unread mail", async () => {
    callGmail.mockResolvedValueOnce({ links: [] });
    render(
      <SavedSearchPicker search={{ ...SEARCH, query: "from:jobs newer_than:7d" }} mode="jobs" organizationId="org-1" onClose={vi.fn()} />,
    );
    await screen.findByText("No job ads found.");
  });

  it("closes, saying why, when Gmail is not connected", async () => {
    callGmail.mockRejectedValueOnce(new Error('{"error":"gmail_not_connected"}'));
    const onClose = vi.fn();
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Connect Gmail again" }));
  });
});

describe("choosing rows", () => {
  const twoJobs = async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({
          url: "https://x/a",
          title: "Verohallinto — ICT-asiantuntija (Tiedonhallinnan asiantuntija), useita paikkakuntia",
          cities: ["Helsinki", "Joensuu", "Oulu"],
        }),
        link({ url: "https://x/b", title: "Toinen" }),
      ],
    });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText(/^Verohallinto/);
  };
  const rowBoxes = () => screen.getAllByRole("checkbox").slice(1);

  it("says so when a row is unticked by hand, which used to leave no reason at all", async () => {
    await twoJobs();
    fireEvent.click(rowBoxes()[0]);
    expect(await screen.findByText("Not selected: you unticked it. Tick it to import anyway.")).toBeInTheDocument();
    // Ticking it again takes the line away.
    fireEvent.click(rowBoxes()[0]);
    await waitFor(() => expect(screen.queryByText(/you unticked it/)).not.toBeInTheDocument());
  });

  it("says so for rows unticked through the select-all of their email too", async () => {
    await twoJobs();
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    await waitFor(() =>
      expect(screen.getAllByText("Not selected: you unticked it. Tick it to import anyway.")).toHaveLength(2),
    );
  });

  it("toggles from the title line, but not from the cities or the link", async () => {
    await twoJobs();
    expect(rowBoxes()[0]).toHaveAttribute("data-state", "checked");

    // The cities line: this is what unticked a row by accident.
    fireEvent.click(screen.getByText("Helsinki, Joensuu +1 more"));
    expect(rowBoxes()[0]).toHaveAttribute("data-state", "checked");
    fireEvent.click(screen.getByText("https://x/a"));
    expect(rowBoxes()[0]).toHaveAttribute("data-state", "checked");

    // Nor does its closing date, which opens the date to be changed.
    // Both rows carry this label; the first row is the one under test.
    fireEvent.click(screen.getAllByText("deadline unknown")[0]);
    expect(rowBoxes()[0]).toHaveAttribute("data-state", "checked");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    // The title line does toggle it: the line itself, beside the link.
    fireEvent.click(screen.getByText(/^Verohallinto/).parentElement!);
    await waitFor(() => expect(rowBoxes()[0]).toHaveAttribute("data-state", "unchecked"));
  });

  it("opens the posting without choosing it when the title link itself is clicked", async () => {
    await twoJobs();
    fireEvent.click(screen.getByText(/^Verohallinto/));
    expect(rowBoxes()[0]).toHaveAttribute("data-state", "checked");
  });

  it("never cuts the employer and job name short", async () => {
    await twoJobs();
    const title = screen.getByText(/^Verohallinto/);
    expect(title).toHaveTextContent(
      "Verohallinto — ICT-asiantuntija (Tiedonhallinnan asiantuntija), useita paikkakuntia",
    );
    expect(title.className).not.toContain("truncate");
  });
});

describe("Import into the chosen list", () => {
  const backlog = (id: string, name: string, treeId = "tree-1") => ({
    id, name, parentId: null, childrenIds: [], treeId, rank: 0,
  });
  const item = (id: string, title: string, backlogId: string) => ({
    id, title, status: "not_started", parentId: null, childrenIds: [],
    backlogAssignments: { "tree-1": backlogId }, ranks: { [backlogId]: 0 },
  });

  /** The search has chosen "Open jobs", which already holds three ads. */
  const withTheList = () => {
    autoPlaceRow = { auto_place_backlog_id: "dl" };
    storeState = {
      backlogs: {
        dl: backlog("dl", "Open jobs"),
        other: backlog("other", "ICT jobs inbox"),
      },
      workItems: {
        a: item("a", "1011 Alma Media — AI", "dl"),
        b: item("b", "0930 Fennia — Product owner", "dl"),
        c: item("c", "Nordea — AI Platform Engineer", "dl"),
      },
    };
  };

  it("puts every chosen posting in the one list, dated or not, then leaves the list in order", async () => {
    withTheList();
    callGmail
      .mockResolvedValueOnce({
        links: [
          link({ url: "https://x/dated", title: "Dated", deadline: "2026-10-11" }),
          link({ url: "https://x/open", title: "Open-ended", deadlineOpen: true }),
          link({ url: "https://x/none", title: "No date" }),
        ],
      })
      .mockResolvedValueOnce({ created: 3, skipped: 0, collapsed: 0 })
      .mockResolvedValueOnce({ marked: 1 });
    const onClose = vi.fn();

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);
    await screen.findByText("Dated");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(applySiblingOrder).toHaveBeenCalledTimes(1), { timeout: 8000 });
    // One import, into the list the search names by id — and no splitting.
    const imported = callGmail.mock.calls[1][0];
    expect(imported).toMatchObject({ action: "import", backlogId: "dl", treeId: "tree-1" });
    expect(imported.autoPlace).toBeUndefined();
    expect(imported.links.map((l: { url: string }) => l.url)).toEqual([
      "https://x/dated",
      "https://x/open",
      "https://x/none",
    ]);

    // The jobs with a deadline first, soonest at the top, then the one without.
    expect(applySiblingOrder.mock.calls[0].slice(0, 4)).toEqual([null, "tree-1", ["dl"], ["b", "a", "c"]]);
    expect(runBulk).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
    expect(loadFromSupabase).toHaveBeenCalled();

    // The alerts are done with, so they are marked read — once per email.
    expect(callGmail).toHaveBeenLastCalledWith({ action: "mark_read", organizationId: "org-1", messageIds: ["m-1"] });
  });

  it("marks every email listed as read, also the ones nothing was taken from", async () => {
    // Two alerts. Everything in the second is in the lists already, so nothing
    // in it is ticked — and marked only when something was taken from it, it
    // stayed unread and came back in every "only unread" search.
    withTheList();
    callGmail
      .mockResolvedValueOnce({
        links: [
          link({ url: "https://x/new", title: "New job", messageId: "m-new" }),
          link({ url: "https://x/old-1", title: "Seen before", messageId: "m-old", alreadyImported: true, alreadyIn: "Open jobs" }),
          link({ url: "https://x/old-2", title: "Seen before too", messageId: "m-old", alreadyImported: true, alreadyIn: "Open jobs" }),
        ],
      })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 })
      .mockResolvedValueOnce({ marked: 2 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("New job");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(callGmail.mock.calls.some((c) => c[0].action === "mark_read")).toBe(true), { timeout: 8000 });
    // Only the new job is imported …
    expect(callGmail.mock.calls[1][0].links.map((l: { url: string }) => l.url)).toEqual(["https://x/new"]);
    // … and both emails are marked read.
    const marked = callGmail.mock.calls.find((c) => c[0].action === "mark_read")![0];
    expect([...marked.messageIds].sort()).toEqual(["m-new", "m-old"]);
  });

  it("leaves an email a keyword filter is hiding unread: it has not been gone through", async () => {
    withTheList();
    callGmail
      .mockResolvedValueOnce({
        links: [
          link({ url: "https://x/shown", title: "Fortum analyst", messageId: "m-shown", subject: "Fortum" }),
          link({ url: "https://x/hidden", title: "Seen before", messageId: "m-hidden", subject: "Other", alreadyImported: true, alreadyIn: "Open jobs" }),
        ],
      })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 })
      .mockResolvedValueOnce({ marked: 1 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Fortum analyst");
    fireEvent.change(screen.getByPlaceholderText("Filter by keyword…"), { target: { value: "fortum" } });
    await waitFor(() => expect(screen.queryByText("Seen before")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(callGmail.mock.calls.some((c) => c[0].action === "mark_read")).toBe(true), { timeout: 8000 });
    const marked = callGmail.mock.calls.find((c) => c[0].action === "mark_read")![0];
    expect(marked.messageIds).toEqual(["m-shown"]);
  });

  it("ranks the new items too, once they have loaded — not only what was there before", async () => {
    withTheList();
    // This one is about the waiting, so it does it for real.
    realWaitForItems = true;
    const existing = storeState.workItems as Record<string, unknown>;
    // The reload returns before the new item is in the store, as a background
    // refresh does; it arrives a moment later.
    loadFromSupabase.mockImplementation(async () => {
      setTimeout(() => {
        storeState = {
          ...storeState,
          workItems: { ...existing, n: item("n", "0922 TELUS Digital AI — Transcriber", "dl") },
        };
      }, 30);
    });
    callGmail
      .mockResolvedValueOnce({ links: [// Far future on purpose: a row whose closing date has passed starts
      // unticked, so a date near the day this was written made the test
      // import nothing once that day went by.
      link({ url: "https://x/dated", title: "Dated", deadline: "2036-09-22" })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0, createdIds: ["n"] })
      .mockResolvedValueOnce({ marked: 1 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Dated");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(applySiblingOrder).toHaveBeenCalled(), { timeout: 8000 });
    // 0922 sorts between nothing and 0930 — not after the undated one.
    expect(applySiblingOrder.mock.calls[0].slice(0, 4)).toEqual([null, "tree-1", ["dl"], ["n", "b", "a", "c"]]);
    loadFromSupabase.mockReset();
    loadFromSupabase.mockResolvedValue(undefined);
  });

  it("still reports the import when Gmail will not mark the emails read", async () => {
    withTheList();
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: "https://x/dated", title: "Dated", deadline: "2026-10-11" })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 })
      .mockRejectedValueOnce(new Error('{"error":"gmail_permission_missing"}'));

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Dated");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(applySiblingOrder).toHaveBeenCalled(), { timeout: 8000 });
    const titles = toast.mock.calls.map((c) => c[0].title);
    expect(titles).toContain("Could not mark the emails as read");
    expect(titles.some((t: string) => t.startsWith("Imported 1 work item"))).toBe(true);
  });

  it("names the list by what it is called now — it is kept by id", async () => {
    withTheList();
    (storeState.backlogs as Record<string, { name: string }>).dl.name = "Avoimet työpaikat";
    callGmail.mockResolvedValueOnce({ links: [link({ title: "Only one" })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Only one");
    const importInto = screen.getByRole("combobox", { name: "Import into" }) as HTMLSelectElement;
    await waitFor(() => expect(importInto.value).toBe("dl"));
    expect(importInto.selectedOptions[0].textContent).toBe("Avoimet työpaikat");
    expect(screen.getByRole("button", { name: "Import selected into Avoimet työpaikat" })).toBeEnabled();
  });

  it("imports into the search's own list until another is chosen, and saves the choice by id", async () => {
    storeState = {
      backlogs: {
        dl: backlog("dl", "Open jobs"),
        "bl-1": backlog("bl-1", "ICT jobs inbox"),
        elsewhere: backlog("elsewhere", "Another tree's list", "tree-2"),
      },
    };
    callGmail.mockResolvedValueOnce({ links: [link({ title: "Only one" })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Only one");
    // The search was saved with "bl-1", and has chosen nothing else yet.
    expect(screen.getByRole("button", { name: "Import selected into ICT jobs inbox" })).toBeEnabled();

    const importInto = screen.getByRole("combobox", { name: "Import into" }) as HTMLSelectElement;
    expect(importInto.value).toBe("bl-1");
    // Only this search's tree is on offer.
    expect([...importInto.options].map((o) => o.textContent)).toEqual(["ICT jobs inbox", "Open jobs"]);
    fireEvent.change(importInto, { target: { value: "dl" } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Import selected into Open jobs" })).toBeEnabled());
    // The choice becomes the search's own list too: one place a search imports to.
    expect(updates).toEqual([{ auto_place_backlog_id: "dl", backlog_id: "dl" }]);
  });

  it("falls back on the search's own list when the one chosen has been deleted", async () => {
    autoPlaceRow = { auto_place_backlog_id: "gone" };
    storeState = { backlogs: { dl: backlog("dl", "Open jobs"), "bl-1": backlog("bl-1", "ICT jobs inbox") } };
    callGmail.mockResolvedValueOnce({ links: [link({ title: "Only one" })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Only one");
    expect(screen.getByRole("button", { name: "Import selected into ICT jobs inbox" })).toBeEnabled();
    expect(screen.getByRole("combobox", { name: "Import into" })).toHaveValue("bl-1");
  });

  it("has one import button for jobs — there is no second list for a job to end up in", async () => {
    withTheList();
    callGmail.mockResolvedValueOnce({ links: [link({ title: "Only one" })] });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Only one");
    await waitFor(() => expect(screen.getByRole("button", { name: "Import selected into Open jobs" })).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /^Import selected$/ })).not.toBeInTheDocument();
  });

  it("is not offered for a link import, which has no job list to fill", async () => {
    withTheList();
    callGmail.mockResolvedValueOnce({ links: [link({ title: "A link" })] });
    render(<SavedSearchPicker search={SEARCH} mode="links" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("A link");
    expect(screen.queryByRole("button", { name: /Import selected into/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import selected" })).toBeInTheDocument();
    // Stars on the row instead of the old status dropdown — no combobox left,
    // and no list to choose either.
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

describe("SavedSearchPicker reading Jobly through the browser", () => {
  const JOBLY_OPEN = "https://www.jobly.fi/tyopaikka/senior-ai-solutions-engineer-2760006";
  const JOBLY_CLOSED = "https://www.jobly.fi/tyopaikka/closed-one-1";
  const JOBLY_TOUCHED = "https://www.jobly.fi/tyopaikka/touched-2";

  it("fills in deadlines and unticks a closed posting, but not one ticked by hand", async () => {
    readerInstalled = true;
    let releaseTouched: (v: unknown) => void = () => {};
    readPostingFacts.mockImplementation((url: string) => {
      if (url === JOBLY_OPEN) return Promise.resolve({ deadline: "2026-10-11", closed: false });
      if (url === JOBLY_CLOSED) return Promise.resolve({ closed: true });
      // Held back until the user has clicked this row.
      return new Promise((resolve) => (releaseTouched = () => resolve({ closed: true })));
    });
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: JOBLY_OPEN, title: "Alma Media — Senior AI Solutions Engineer" }),
        link({ url: JOBLY_CLOSED, title: "Closed on Jobly" }),
        link({ url: JOBLY_TOUCHED, title: "Touched on Jobly" }),
        link({ url: "https://www.linkedin.com/jobs/view/9", title: "LinkedIn one" }),
      ],
    });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Alma Media — Senior AI Solutions Engineer");

    // The row still waiting for its answer is unticked and ticked again by hand.
    await waitFor(() => expect(readPostingFacts).toHaveBeenCalledTimes(3));
    const touchedBox = () => screen.getAllByRole("checkbox")[3];
    fireEvent.click(touchedBox());
    fireEvent.click(touchedBox());
    releaseTouched(undefined);

    await waitFor(() => expect(screen.queryByText(/Reading Jobly postings/)).not.toBeInTheDocument());
    expect(screen.getByText("Closes 10/11/2026", { exact: false })).toBeInTheDocument();
    // [select-all, Alma, Closed, Touched, LinkedIn]
    expect(screen.getAllByRole("checkbox").slice(1).map((b) => b.getAttribute("data-state"))).toEqual([
      "checked",
      "unchecked",
      "checked",
      "checked",
    ]);
    // LinkedIn stays with the server.
    expect(readPostingFacts.mock.calls.map((c) => c[0])).not.toContain("https://www.linkedin.com/jobs/view/9");
  });

  it("imports the deadline the browser found", async () => {
    readerInstalled = true;
    readPostingFacts.mockResolvedValue({ deadline: "2026-10-11", closed: false });
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: JOBLY_OPEN, title: "Alma" })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText(/Reading Jobly postings/)).not.toBeInTheDocument());
    await waitFor(() => expect(readPostingFacts).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

    await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(callGmail.mock.calls[1][0].links[0]).toMatchObject({ url: JOBLY_OPEN, deadline: "2026-10-11" });
  });

  it("reads a posting whose mail gave a date, for its cities, and imports them", async () => {
    // The server cannot read Jobly at import, so the picker is the only place
    // the city can come from — date or no date.
    readerInstalled = true;
    readPostingFacts.mockResolvedValue({ deadline: "2026-12-01", closed: false, cities: ["Helsinki", "Tampere"] });
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: JOBLY_OPEN, title: "Alma", deadline: "2026-10-11" })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await waitFor(() => expect(readPostingFacts).toHaveBeenCalledWith(JOBLY_OPEN, expect.anything()));
    await waitFor(() => expect(screen.queryByText(/Reading Jobly postings/)).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /^Import selected into / }));

    await waitFor(() => expect(callGmail.mock.calls.length).toBeGreaterThanOrEqual(2));
    // The mail's date stands; the page adds where.
    expect(callGmail.mock.calls[1][0].links[0]).toMatchObject({
      url: JOBLY_OPEN,
      deadline: "2026-10-11",
      cities: ["Helsinki", "Tampere"],
    });
  });

  it("does not read a posting again once its city is known", async () => {
    readerInstalled = true;
    callGmail.mockResolvedValueOnce({
      links: [link({ url: JOBLY_OPEN, title: "Alma", deadline: "2026-10-11", cities: ["Espoo"] })],
    });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Alma");
    await new Promise((r) => setTimeout(r, 200));
    expect(readPostingFacts).not.toHaveBeenCalled();
  });

  it("leaves the picker as it was without the extension, or for someone who is not a superuser", async () => {
    for (const [installed, isSuper] of [
      [false, true],
      [true, false],
    ]) {
      readerInstalled = installed;
      superuser = isSuper;
      callGmail.mockResolvedValueOnce({ links: [link({ url: JOBLY_OPEN, title: `Alma ${installed}` })] });
      const { unmount } = render(
        <SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />,
      );
      await screen.findByText(`Alma ${installed}`);
      await new Promise((r) => setTimeout(r, 10));
      unmount();
    }
    expect(readPostingFacts).not.toHaveBeenCalled();
  });
});

describe("JobSearchRunButton", () => {
  it("is not there for anyone who is not a superuser", async () => {
    superuser = false;
    savedSearches = [{ ...SEARCH, name: "Only unread" }];
    const { container } = render(<JobSearchRunButton />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("is not there when the organization has no job search to run", async () => {
    const { container } = render(<JobSearchRunButton />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the picker in a dialog for the one saved search", async () => {
    savedSearches = [{ ...SEARCH, name: "Only unread" }];
    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the header" })] });

    render(<JobSearchRunButton />);
    fireEvent.click(await screen.findByTitle('Run "Only unread"'));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(await screen.findByText("From the header")).toBeInTheDocument();
  });
  it("wakes the search up when the button is pointed at, once", async () => {
    // The function behind the search sleeps when unused, and its first answer
    // after that takes some ten seconds longer than its second.
    savedSearches = [{ ...SEARCH, name: "Only unread" }];
    callGmail.mockResolvedValue({ connected: true });
    render(<JobSearchRunButton />);
    const button = await screen.findByTitle('Run "Only unread"');
    expect(callGmail).not.toHaveBeenCalled();

    fireEvent.pointerEnter(button);
    fireEvent.pointerEnter(button);
    fireEvent.focus(button);
    expect(callGmail.mock.calls.filter((c) => c[0].action === "status")).toHaveLength(1);
    expect(callGmail.mock.calls[0][0]).toMatchObject({ action: "status" });
    callGmail.mockReset();
  });

  it("scrolls its list of job ads with the up and down arrows, wherever focus is", async () => {
    // Focus sits on a checkbox or the filter, never on the list, which is its
    // own scrolling box: the arrows went nowhere.
    savedSearches = [{ ...SEARCH, name: "Only unread" }];
    callGmail.mockResolvedValueOnce({ links: [link({ title: "A" }), link({ url: "https://x/b", title: "B" })] });
    const scrollBy = vi.fn();
    const original = Element.prototype.scrollBy;
    Element.prototype.scrollBy = scrollBy as never;
    try {
      render(<JobSearchRunButton />);
      fireEvent.click(await screen.findByTitle('Run "Only unread"'));
      await screen.findByText("A");
      const aRow = screen.getAllByRole("checkbox")[1];
      fireEvent.keyDown(aRow, { key: "ArrowDown" });
      fireEvent.keyDown(screen.getByPlaceholderText("Filter by keyword…"), { key: "ArrowUp" });
      expect(scrollBy.mock.calls).toEqual([[{ top: 48 }], [{ top: -48 }]]);
      const list = document.querySelector("[data-scroll-with-arrows]");
      expect(scrollBy.mock.contexts?.[0] ?? list).toBe(list);
    } finally {
      Element.prototype.scrollBy = original;
    }
  });
});

describe("Import into the chosen list: mirroring the rows switched on", () => {
  // The postings below close on 30 September and 11 October 2026. Read against
  // the real calendar, the first one counts as closed from 1 October on, loses
  // its rating and mirror controls, and every test here that touches them
  // fails — as they did, on that day. The clock is pinned to when both were
  // open. Only Date is faked, so the timers the picker waits on still run.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-21T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  const SHORTLIST = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-34431983";
  const NEXT_TREE = "tree-next";
  /** A tree another organization shares with this one, with a list to pass jobs on in. */
  const SHARED_TREE = "other-org::bt-shared";
  const TREE_NAMES = {
    [NEXT_TREE]: { id: NEXT_TREE, name: "MWB uuden työn saaminen" },
    [SHARED_TREE]: { id: SHARED_TREE, name: "jobs to pass on" },
  };
  const backlog = (id: string, name: string, treeId = "tree-1") => ({
    id, name, parentId: null, childrenIds: [], treeId, rank: 0,
  });
  const item = (id: string, title: string) => ({
    id, title, status: "not_started", parentId: null, childrenIds: [],
    backlogAssignments: { "tree-1": "dl" }, ranks: { dl: 0 },
  });

  /** Two postings, imported as items "metsa-item" and "alma-item". */
  const openPicker = async (
    mirrorColumn: string | null,
    lists: Record<string, unknown>,
    secondMirrorColumn: string | null = null,
  ) => {
    autoPlaceRow = {
      auto_place_backlog_id: "dl",
      auto_place_mirror_backlog_id: mirrorColumn,
      auto_place_second_mirror_backlog_id: secondMirrorColumn,
    };
    storeState = {
      backlogs: { dl: backlog("dl", "Open jobs"), ...lists },
      backlogTrees: TREE_NAMES,
      workItems: {
        "metsa-item": item("metsa-item", "0930 Metsä Group — Senior Manager, Business AI"),
        "alma-item": item("alma-item", "1011 Alma Media — AI"),
      },
    };
    callGmail
      .mockResolvedValueOnce({
        links: [
          link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30", cities: [] }),
          link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", cities: [] }),
        ],
      })
      .mockResolvedValueOnce({
        created: 2, skipped: 0, collapsed: 0, dated: 2, undated: 0,
        createdIds: ["metsa-item", "alma-item"],
        createdByUrl: { "https://x/metsa": "metsa-item", "https://x/alma": "alma-item" },
      })
      .mockResolvedValueOnce({ marked: 1 });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Metsä");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
  };
  const importAndAutoPlace = async () => {
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));
    await waitFor(() => expect(applySiblingOrder).toHaveBeenCalled(), { timeout: 8000 });
  };

  it("mirrors the rows switched on — not the ones given a rating — in the same undo step", async () => {
    await openPicker(null, { [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE) });
    // Metsä gets three stars but its mirror switch stays off; Alma is switched on.
    fireEvent.click(
      within(screen.getByRole("group", { name: "Rating for Metsä: unrated" })).getByRole("button", { name: "3 stars" }),
    );
    fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" }));
    await importAndAutoPlace();

    // The rating still reaches the import: it travels with the created item.
    const sent = callGmail.mock.calls[1][0].links as Array<{ url: string; rating?: number }>;
    expect(sent.find((l) => l.url === "https://x/metsa")?.rating).toBe(3);
    // Only the switched-on row is mirrored, found through the import's own record of it.
    expect(moveWorkItemsToBacklog).toHaveBeenCalledTimes(1);
    expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["alma-item"], SHORTLIST, NEXT_TREE, "mirror", "tree-1");
    expect(runBulk).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining("1 also mirrored to Hae näitä seuraavaksi.") }),
    );
  });

  describe("writing applications", () => {
    const APPLY = "Write applications for mirrored";
    const withShortlist = { [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE) };

    it("is off until switched on, and is saved on the search", async () => {
      await openPicker(null, withShortlist);
      const sw = screen.getByRole("switch", { name: APPLY });
      expect(sw).not.toBeChecked();
      fireEvent.click(sw);
      expect(sw).toBeChecked();
      expect(updates).toContainEqual({ write_applications: true });
    });

    it("queues only the jobs put in the first mirror list", async () => {
      await openPicker(null, withShortlist);
      fireEvent.click(screen.getByRole("switch", { name: APPLY }));
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" }));
      await importAndAutoPlace();
      await waitFor(() => expect(queueRows).toHaveBeenCalledTimes(1));
      expect(queueRows.mock.calls[0][0]).toEqual([
        expect.objectContaining({
          organization_id: "org-1", work_item_id: "alma-item", tree_id: NEXT_TREE, backlog_id: SHORTLIST, url: "https://x/alma",
        }),
      ]);
      expect(queueRows.mock.calls[0][1]).toEqual({ onConflict: "organization_id,url", ignoreDuplicates: true });
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({ description: expect.stringContaining("1 application queued to be written.") }),
        ),
      );
    });

    it("queues nothing while it is off", async () => {
      await openPicker(null, withShortlist);
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" }));
      await importAndAutoPlace();
      await waitFor(() => expect(toast).toHaveBeenCalled());
      expect(queueRows).not.toHaveBeenCalled();
    });

    it("says so when the queue cannot be saved, the import standing", async () => {
      queueRows.mockReturnValue({ data: null, error: { message: "no connection" } });
      await openPicker(null, withShortlist);
      fireEvent.click(screen.getByRole("switch", { name: APPLY }));
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" }));
      await importAndAutoPlace();
      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: expect.stringContaining("Imported"),
            description: expect.stringContaining("The applications could not be queued: no connection."),
          }),
        ),
      );
    });

    it("is not offered to anyone but a superuser", async () => {
      superuser = false;
      await openPicker(null, withShortlist);
      expect(screen.queryByRole("switch", { name: APPLY })).not.toBeInTheDocument();
    });
  });

  describe("a posting already in the list mirrored to", () => {
    const onShortlist = (treeOneList: string | null) => ({
      id: "alma-old", title: "Alma Media — AI", status: "not_started", parentId: null, childrenIds: [],
      backlogAssignments: { ...(treeOneList ? { "tree-1": treeOneList } : {}), [NEXT_TREE]: SHORTLIST },
      ranks: {},
    });
    /** Two postings found; Alma's is already an item, on the shortlist. */
    const open = async (opts: { inTreeToo: boolean; mirrorColumn?: string | null; lists?: Record<string, unknown> }) => {
      autoPlaceRow = { auto_place_backlog_id: "dl", auto_place_mirror_backlog_id: opts.mirrorColumn ?? null };
      storeState = {
        backlogs: { dl: backlog("dl", "Open jobs"), ...(opts.lists ?? { [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE) }) },
        backlogTrees: { [NEXT_TREE]: { id: NEXT_TREE, name: "MWB uuden työn saaminen" } },
        workItems: { "alma-old": onShortlist(opts.inTreeToo ? "dl" : null) },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [
          link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30", cities: [] }),
          link({
            url: "https://x/alma", title: "Alma", deadline: "2026-10-11", cities: [],
            ...(opts.inTreeToo ? { alreadyImported: true, alreadyIn: "Open jobs" } : {}),
          }),
        ],
      });
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Metsä");
    };
    // The first tick box is the email's own; the rows' follow, in the order listed.
    const rowTicks = () => screen.getAllByRole("checkbox").slice(1).map((box) => box.getAttribute("data-state"));

    it("says so on its row, beside where it is in this tree", async () => {
      await open({ inTreeToo: true });
      await screen.findByText("also in Hae näitä seuraavaksi");
      expect(screen.getByText("already in Open jobs")).toBeInTheDocument();
      // The other posting is on no list, and says nothing of the kind.
      expect(screen.getAllByText(/in Hae näitä seuraavaksi/)).toHaveLength(1);
    });

    it("starts unticked when the shortlist is the only place it is, and says why", async () => {
      await open({ inTreeToo: false });
      await screen.findByText("already in Hae näitä seuraavaksi", { selector: "span.uppercase" });
      // Metsä, new, stays ticked; Alma, already chosen, does not.
      await waitFor(() => expect(rowTicks()).toEqual(["checked", "unchecked"]));
      expect(screen.getByText(/Not selected: already in Hae näitä seuraavaksi\./)).toBeInTheDocument();
    });

    it("says so too for a job already applied for, in the list beside the shortlist", async () => {
      const APPLIED = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-68b369f2";
      autoPlaceRow = { auto_place_backlog_id: "dl", auto_place_mirror_backlog_id: null };
      storeState = {
        backlogs: {
          dl: backlog("dl", "Open jobs"),
          [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
          [APPLIED]: backlog(APPLIED, "Lanka vetämässä", NEXT_TREE),
        },
        backlogTrees: { [NEXT_TREE]: { id: NEXT_TREE, name: "MWB uuden työn saaminen" } },
        workItems: {
          // Applied for, and still in the job tree; and one applied for that has left it.
          "alma-old": { ...onShortlist("dl"), backlogAssignments: { "tree-1": "dl", [NEXT_TREE]: APPLIED } },
          "metsa-old": { ...onShortlist(null), id: "metsa-old", backlogAssignments: { [NEXT_TREE]: APPLIED } },
        },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }], "metsa-old": [{ url: "https://x/metsa" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [
          link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30", cities: [] }),
          link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", cities: [], alreadyImported: true, alreadyIn: "Open jobs" }),
        ],
      });
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Metsä");

      await screen.findByText("also in Lanka vetämässä");
      await screen.findByText("already in Lanka vetämässä", { selector: "span.uppercase" });
      // The one that is only there starts unticked, like one only on the shortlist.
      await waitFor(() => expect(rowTicks()).toEqual(["unchecked", "unchecked"]));
      expect(screen.queryByText(/in Hae näitä seuraavaksi/)).not.toBeInTheDocument();
    });

    it("goes by the list's id: renamed, the row carries the new name", async () => {
      await open({ inTreeToo: true, lists: { [SHORTLIST]: backlog(SHORTLIST, "Apply to these next", NEXT_TREE) } });
      await screen.findByText("also in Apply to these next");
    });

    it("follows the list chosen under Mirror to, and says nothing of a list the item is not in", async () => {
      await open({
        inTreeToo: true,
        mirrorColumn: "applied",
        lists: {
          [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
          applied: backlog("applied", "Haettu", NEXT_TREE),
        },
      });
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Mirror to" })).toHaveValue("applied"));
      // The item is on the shortlist, not in Haettu.
      expect(screen.queryByText(/also in/)).not.toBeInTheDocument();
    });
  });

  describe("an unticked row whose posting is already imported", () => {
    /** Alma's posting is already an item in "Open jobs"; the row is unticked. */
    const open = async (opts: { rating?: number; mirrored?: boolean; second?: boolean } = {}) => {
      autoPlaceRow = {
        auto_place_backlog_id: "dl",
        auto_place_mirror_backlog_id: null,
        auto_place_second_mirror_backlog_id: opts.second ? "potential" : null,
      };
      storeState = {
        backlogs: {
          dl: backlog("dl", "Open jobs"),
          [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
          potential: backlog("potential", "potentiaaliset", SHARED_TREE),
        },
        backlogTrees: TREE_NAMES,
        workItems: {
          "alma-old": {
            id: "alma-old", title: "Alma Media — AI", status: "not_started", parentId: null, childrenIds: [],
            rating: opts.rating,
            backlogAssignments: { "tree-1": "dl", ...(opts.mirrored ? { [NEXT_TREE]: SHORTLIST } : {}) },
            ranks: {},
          },
        },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [
          link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30", cities: [] }),
          link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", cities: [], alreadyImported: true, alreadyIn: "Open jobs" }),
        ],
      });
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Alma");
    };
    const almaStars = () => screen.getByRole("group", { name: /Rating for Alma/ });

    it("shows the existing item's rating, and rates that item rather than importing", async () => {
      await open({ rating: 3 });
      expect(almaStars()).toHaveAccessibleName("Rating for Alma: 3 of 5");
      fireEvent.click(within(almaStars()).getByRole("button", { name: "5 stars" }));
      expect(setWorkItemRating).toHaveBeenCalledWith("alma-old", 5);
    });

    it("mirrors the existing item when its switch is turned on", async () => {
      await open();
      const sw = screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" });
      expect(sw).toHaveAttribute("aria-checked", "false");
      fireEvent.click(sw);
      expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["alma-old"], SHORTLIST, NEXT_TREE, "mirror", "tree-1");
    });

    it("mirrors the existing item into the second list from that list's own switch", async () => {
      await open({ mirrored: true, second: true });
      const sw = await screen.findByRole("switch", { name: "Mirror Alma to potentiaaliset" });
      expect(sw).toHaveAttribute("aria-checked", "false");
      fireEvent.click(sw);
      expect(moveWorkItemsToBacklog).toHaveBeenCalledTimes(1);
      expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["alma-old"], "potential", SHARED_TREE, "mirror", "tree-1");
      // On the shortlist already: that switch stays on, and is left alone.
      expect(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" })).toBeDisabled();
    });

    it("shows an already-mirrored item as switched on, and does not take the mirror back", async () => {
      await open({ mirrored: true });
      const sw = screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" });
      expect(sw).toHaveAttribute("aria-checked", "true");
      expect(sw).toBeDisabled();
    });

    it("offers neither stars nor a switch on a row unticked by hand", async () => {
      callGmail.mockResolvedValueOnce({ links: [link({ url: "https://x/new", title: "Brand new", deadline: "2026-10-11" })] });
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("Brand new");
      fireEvent.click(screen.getByRole("checkbox", { name: "Brand new" }));
      await screen.findByText(/you unticked it/);
      expect(screen.queryByRole("group", { name: /Rating for Brand new/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("switch", { name: /Mirror Brand new/ })).not.toBeInTheDocument();
    });
  });

  it("starts every row switched off, and mirrors nothing then", async () => {
    await openPicker(null, { [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE) });
    expect(screen.getAllByRole("switch", { name: /^Mirror / }).map((s) => s.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    await importAndAutoPlace();
    expect(moveWorkItemsToBacklog).not.toHaveBeenCalled();
  });

  it("offers the shortlist by default, and mirrors into the list the search chose instead", async () => {
    await openPicker("applied", {
      [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
      applied: backlog("applied", "Haettu", NEXT_TREE),
    });
    expect(screen.getByRole("combobox", { name: "Mirror to" })).toHaveValue("applied");
    fireEvent.click(screen.getByRole("switch", { name: "Mirror Metsä to Haettu" }));
    await importAndAutoPlace();
    expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["metsa-item"], "applied", NEXT_TREE, "mirror", "tree-1");
  });

  it("shows the default as chosen until the search picks another, and saves a choice on the search", async () => {
    await openPicker(null, {
      [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
      applied: backlog("applied", "Haettu", NEXT_TREE),
    });
    const mirrorTo = screen.getByRole("combobox", { name: "Mirror to" });
    expect(mirrorTo).toHaveValue(SHORTLIST);
    // Only lists in other trees, named with their tree.
    expect([...mirrorTo.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "MWB uuden työn saaminen › Hae näitä seuraavaksi",
      "MWB uuden työn saaminen › Haettu",
    ]);
    fireEvent.change(mirrorTo, { target: { value: "applied" } });
    await waitFor(() => expect(updates).toContainEqual({ auto_place_mirror_backlog_id: "applied" }));
    expect(screen.getByRole("switch", { name: "Mirror Metsä to Haettu" })).toBeInTheDocument();
  });

  it("offers no switch when there is nowhere to mirror", async () => {
    await openPicker(null, {});
    expect(screen.queryByRole("switch", { name: /^Mirror / })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Also mirror to" })).not.toBeInTheDocument();
  });

  describe("a second list to mirror to", () => {
    const lists = {
      [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
      applied: backlog("applied", "Haettu", NEXT_TREE),
      potential: backlog("potential", "potentiaaliset", SHARED_TREE),
    };

    it("mirrors each row into the lists it is switched on for, each list by its own switches", async () => {
      await openPicker(null, lists, "potential");
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Also mirror to" })).toHaveValue("potential"));
      // Alma goes to both lists; Metsä only to the second.
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to Hae näitä seuraavaksi" }));
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Metsä to potentiaaliset" }));
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to potentiaaliset" }));
      await importAndAutoPlace();

      expect(moveWorkItemsToBacklog).toHaveBeenCalledTimes(2);
      expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["alma-item"], SHORTLIST, NEXT_TREE, "mirror", "tree-1");
      expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(
        ["metsa-item", "alma-item"],
        "potential",
        SHARED_TREE,
        "mirror",
        "tree-1",
      );
      // One undo step for the ranking and both mirrors.
      expect(runBulk).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining("1 also mirrored to Hae näitä seuraavaksi. 2 also mirrored to potentiaaliset."),
        }),
      );
    });

    it("mirrors nothing into the second list from rows switched on only for the first", async () => {
      await openPicker(null, lists, "potential");
      await screen.findByRole("switch", { name: "Mirror Metsä to potentiaaliset" });
      fireEvent.click(screen.getByRole("switch", { name: "Mirror Metsä to Hae näitä seuraavaksi" }));
      await importAndAutoPlace();
      expect(moveWorkItemsToBacklog).toHaveBeenCalledTimes(1);
      expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["metsa-item"], SHORTLIST, NEXT_TREE, "mirror", "tree-1");
    });

    it("is none where the default list is not in the data, offers only lists outside both trees, and saves a choice — Nowhere too", async () => {
      await openPicker(null, lists);
      const alsoTo = screen.getByRole("combobox", { name: "Also mirror to" });
      expect(alsoTo).toHaveValue("");
      // Not the lists of the tree imported into, nor those of the first list's tree.
      expect([...alsoTo.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
        "Nowhere",
        "jobs to pass on › potentiaaliset",
      ]);
      expect(screen.queryByRole("switch", { name: /to potentiaaliset$/ })).not.toBeInTheDocument();

      fireEvent.change(alsoTo, { target: { value: "potential" } });
      await waitFor(() => expect(updates).toContainEqual({ auto_place_second_mirror_backlog_id: "potential" }));
      expect(await screen.findByRole("switch", { name: "Mirror Metsä to potentiaaliset" })).toHaveAttribute(
        "aria-checked",
        "false",
      );
      // The first list can no longer be pointed into the second list's tree.
      expect(
        [...screen.getByRole("combobox", { name: "Mirror to" }).querySelectorAll("option")].map((o) => o.textContent),
      ).toEqual(["MWB uuden työn saaminen › Hae näitä seuraavaksi", "MWB uuden työn saaminen › Haettu"]);

      // Nowhere is saved as a choice of its own: null would be the default again.
      fireEvent.change(alsoTo, { target: { value: "" } });
      await waitFor(() => expect(updates).toContainEqual({ auto_place_second_mirror_backlog_id: "none" }));
      expect(screen.queryByRole("switch", { name: /to potentiaaliset$/ })).not.toBeInTheDocument();
    });

    describe("where the organisation has the default list", () => {
      /** "potentiaaliset": the list the second mirror starts at until the search chooses another. */
      const POTENTIAL = "227ff1d1-36df-4f46-b97e-483ada92ccfb::bl-24045a9a";
      const withDefault = {
        [SHORTLIST]: backlog(SHORTLIST, "Hae näitä seuraavaksi", NEXT_TREE),
        [POTENTIAL]: backlog(POTENTIAL, "potentiaaliset", SHARED_TREE),
      };

      it("starts there, with every row's switch for it off, and mirrors only the rows switched on", async () => {
        await openPicker(null, withDefault);
        expect(screen.getByRole("combobox", { name: "Also mirror to" })).toHaveValue(POTENTIAL);
        for (const title of ["Metsä", "Alma"]) {
          expect(screen.getByRole("switch", { name: `Mirror ${title} to potentiaaliset` })).toHaveAttribute(
            "aria-checked",
            "false",
          );
        }
        fireEvent.click(screen.getByRole("switch", { name: "Mirror Alma to potentiaaliset" }));
        await importAndAutoPlace();

        expect(moveWorkItemsToBacklog).toHaveBeenCalledTimes(1);
        expect(moveWorkItemsToBacklog).toHaveBeenCalledWith(["alma-item"], POTENTIAL, SHARED_TREE, "mirror", "tree-1");
        // Nothing was chosen, so nothing was saved: the search stays on the default.
        expect(updates.some((u) => "auto_place_second_mirror_backlog_id" in u)).toBe(false);
      });

      it("stays at Nowhere once the search has chosen it", async () => {
        await openPicker(null, withDefault, "none");
        await waitFor(() => expect(screen.getByRole("combobox", { name: "Also mirror to" })).toHaveValue(""));
        expect(screen.queryByRole("switch", { name: /to potentiaaliset$/ })).not.toBeInTheDocument();
      });
    });

    it("says on its row when a posting is already in the second list", async () => {
      autoPlaceRow = {
        auto_place_backlog_id: "dl",
        auto_place_mirror_backlog_id: null,
        auto_place_second_mirror_backlog_id: "potential",
      };
      storeState = {
        backlogs: { dl: backlog("dl", "Open jobs"), ...lists },
        backlogTrees: TREE_NAMES,
        workItems: {
          "alma-old": {
            id: "alma-old", title: "Alma Media — AI", status: "not_started", parentId: null, childrenIds: [],
            backlogAssignments: { "tree-1": "dl", [SHARED_TREE]: "potential" },
            ranks: {},
          },
        },
        hyperlinks: { "alma-old": [{ url: "https://x/alma" }] },
      };
      callGmail.mockResolvedValueOnce({
        links: [
          link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30", cities: [] }),
          link({ url: "https://x/alma", title: "Alma", deadline: "2026-10-11", cities: [], alreadyImported: true, alreadyIn: "Open jobs" }),
        ],
      });
      render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
      await screen.findByText("also in potentiaaliset");
      // And its switch for that list is on, and stays so.
      const sw = screen.getByRole("switch", { name: "Mirror Alma to potentiaaliset" });
      expect(sw).toHaveAttribute("aria-checked", "true");
      expect(sw).toBeDisabled();
    });
  });
});

describe("Import into the chosen list: the summary", () => {
  const backlog = (id: string, name: string) => ({ id, name, parentId: null, childrenIds: [], treeId: "tree-1", rank: 0 });
  const item = (id: string, title: string, backlogId: string) => ({
    id, title, status: "not_started", parentId: null, childrenIds: [],
    backlogAssignments: { "tree-1": backlogId }, ranks: { [backlogId]: 0 },
  });

  beforeEach(() => {
    // Only Date: the component's own timers and waitFor keep running for real.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-21T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("totals the open ads in the list, leaving out closed ones, and stays up ten seconds", async () => {
    autoPlaceRow = { auto_place_backlog_id: "dl" };
    storeState = {
      backlogs: { dl: backlog("dl", "Open jobs") },
      workItems: {
        gone: item("gone", "0915 Fennia — Product owner", "dl"), // closing date passed
        soon: item("soon", "0930 Metsä Group — Business AI", "dl"),
        later: item("later", "1011 Alma Media — AI", "dl"),
        nordea: item("nordea", "Nordea — AI Platform Engineer", "dl"), // a check said closed
        wartsila: item("wartsila", "Wärtsilä — Agile Coach", "dl"),
        sub: { ...item("sub", "0101 Cover letter", "dl"), parentId: "soon" }, // a task under an ad, not an ad
      },
    };
    closedIds = new Set(["nordea"]);
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: "https://x/metsa", title: "Metsä", deadline: "2026-09-30" })] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0, dated: 1, undated: 0, createdIds: ["soon"] })
      .mockResolvedValueOnce({ marked: 1 });

    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("Metsä");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(toast.mock.calls.some((c) => String(c[0].title).startsWith("Imported"))).toBe(true));
    const summary = toast.mock.calls.find((c) => String(c[0].title).startsWith("Imported"))![0];
    expect(summary.title).toBe("Imported 1 work item into Open jobs");
    expect(summary.description).toContain("jobs with a deadline first, soonest at the top, then the rest by name");
    expect(summary.description).toContain("Open ads now: 3 in total — 2 with a deadline, 1 without (closed ones not counted).");
    expect(summary.duration).toBe(10_000);
  });

  /** An import into a list that holds one linked ad, so the closed check has work to do. */
  const autoPlaceWithCheck = async () => {
    readerInstalled = true;
    autoPlaceRow = { auto_place_backlog_id: "dl" };
    storeState = {
      backlogs: { dl: backlog("dl", "Open jobs") },
      workItems: { old: item("old", "0930 Metsä Group — Business AI", "dl") },
      hyperlinks: { old: [{ url: "https://x/old" }] },
    };
    callGmail
      .mockResolvedValueOnce({ links: [link({ url: "https://x/new", title: "New" })] })
      .mockResolvedValueOnce({ created: 0, skipped: 1, collapsed: 0, dated: 0, undated: 0, createdIds: [] })
      .mockResolvedValueOnce({ marked: 1 });
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("New");
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));
    await waitFor(() => expect(checkClosed).toHaveBeenCalled());
  };
  const existingAdsToast = () => toast.mock.calls.find((c) => String(c[0].title).startsWith("Existing ads"));

  /** A check that is still going at the import, until `finish` is called. */
  const slowCheck = () => {
    const control = { finish: () => {} };
    checkClosed.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          control.finish = () => {
            closedIds = new Set(["old"]); // the check found it closed...
            vi.setSystemTime(new Date("2026-09-21T12:00:11Z")); // ...after the summary's ten seconds
            resolve({ closed: 1, checked: 1, unknown: 0, fromTitle: 0 });
          };
        }),
    );
    return control;
  };

  it("holds the report of a check still going back while the summary is up", async () => {
    // Only one toast shows at a time: reporting now would cut the summary short.
    const check = slowCheck();
    await autoPlaceWithCheck();
    await new Promise((r) => setTimeout(r, 300));
    expect(existingAdsToast()).toBeUndefined();
    check.finish();
    readerInstalled = false;
  });

  it("restates the open totals once a check still going knows what is closed", async () => {
    const check = slowCheck();
    await autoPlaceWithCheck();
    await waitFor(() => expect(toast.mock.calls.some((c) => String(c[0].title).startsWith("Imported"))).toBe(true));
    check.finish();
    await waitFor(() => expect(existingAdsToast()).toBeDefined());
    expect(existingAdsToast()![0].description).toContain("Open ads now: 0 in total — 0 with a deadline, 0 without");
    readerInstalled = false;
  });

  it("leaves what a check done before the import found closed out of the summary's totals", async () => {
    checkClosed.mockImplementationOnce(async () => {
      closedIds = new Set(["old"]);
      return { closed: 1, checked: 1, unknown: 0, fromTitle: 0 };
    });
    await autoPlaceWithCheck();
    await waitFor(() => expect(toast.mock.calls.some((c) => String(c[0].title).startsWith("Imported"))).toBe(true));
    const summary = toast.mock.calls.find((c) => String(c[0].title).startsWith("Imported"))![0];
    expect(summary.description).toContain("Existing ads: 1 closed ad.");
    expect(summary.description).toContain("Open ads now: 0 in total — 0 with a deadline, 0 without");
    readerInstalled = false;
  });
});

describe("career pages beside the mail", () => {
  const PAGE = "https://www.reaktor.com/careers/all-open-positions";
  const pageNote = (over: Record<string, unknown> = {}) => ({
    url: PAGE,
    messageId: `page:${PAGE}`,
    name: "Reaktor",
    total: 19,
    inLists: 15,
    skipped: 2,
    error: null,
    ...over,
  });
  const pageJob = (slug: string, title: string) =>
    link({
      url: `https://www.reaktor.com/careers/${slug}`,
      title: `Reaktor - ${title}`,
      messageId: `page:${PAGE}`,
      subject: "Reaktor: open positions",
      from: "Reaktor career page",
      cities: ["Helsinki"],
    });
  const twoPageJobs = () =>
    careerPages.mockResolvedValue({
      pages: [pageNote()],
      links: [pageJob("ai-developer", "AI Developer"), pageJob("lead-developer", "Lead Developer")],
    });
  const show = (onClose = vi.fn()) =>
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={onClose} />);

  it("asks for the pages of this search, and lists what is new on them under the page", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the mail" })] });
    twoPageJobs();
    show();

    await screen.findByText("Reaktor - AI Developer");
    expect(careerPages).toHaveBeenCalledWith({
      action: "career_pages",
      organizationId: "org-1",
      queryId: "q-1",
      treeId: "tree-1",
    });
    expect(screen.getByText("From the mail")).toBeInTheDocument();
    expect(screen.getByText(/^3 jobs, out of which 3 seem new, found in 1 email and on 1 career page/)).toBeInTheDocument();
    // The page has a heading of its own, saying what else it holds.
    expect(screen.getByText("Reaktor: open positions")).toBeInTheDocument();
    expect(
      screen.getByText("2 new jobs from this page · 19 open positions on the page · 15 already in your lists · 2 skipped earlier"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open page" })).toHaveAttribute("href", PAGE);
    // And its jobs start ticked, like any new posting.
    expect(screen.getByRole("checkbox", { name: "Reaktor - AI Developer" })).toBeChecked();
  });

  it("does not ask for pages on a link import", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ title: "A link" })] });
    render(<SavedSearchPicker search={SEARCH} mode="links" organizationId="org-1" onClose={vi.fn()} />);
    await screen.findByText("A link");
    expect(careerPages).not.toHaveBeenCalled();
  });

  it("declines both at once: the emails marked read, the page jobs remembered as skipped", async () => {
    callGmail
      .mockResolvedValueOnce({ links: [link({ title: "From the mail" })] })
      .mockResolvedValueOnce({ marked: 1 })
      .mockResolvedValueOnce({ marked: 2 });
    twoPageJobs();
    const onClose = vi.fn();
    show(onClose);

    await screen.findByText("Reaktor - AI Developer");
    fireEvent.click(
      screen.getByRole("button", { name: "Do not import anything, mark 1 email read, skip 2 career page jobs" }),
    );

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // The page is no email: only the real message is marked read.
    expect(callGmail.mock.calls[1][0]).toEqual({ action: "mark_read", organizationId: "org-1", messageIds: ["m-1"] });
    expect(callGmail.mock.calls[2][0]).toEqual({
      action: "mark_pages_seen",
      organizationId: "org-1",
      queryId: "q-1",
      urls: ["https://www.reaktor.com/careers/ai-developer", "https://www.reaktor.com/careers/lead-developer"],
    });
    expect(toast.mock.calls.map((c) => c[0].title)).toContain("1 email marked as read, 2 career page jobs skipped");
  });

  it("lists a page's jobs when there is no mail at all, and only skips them when declined", async () => {
    callGmail.mockResolvedValueOnce({ links: [] }).mockResolvedValueOnce({ marked: 2 });
    twoPageJobs();
    const onClose = vi.fn();
    show(onClose);

    await screen.findByText("Reaktor - Lead Developer");
    expect(screen.getByText(/^2 jobs, out of which 2 seem new, found on 1 career page/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Do not import anything, skip 2 career page jobs" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callGmail.mock.calls.some((c) => c[0].action === "mark_read")).toBe(false);
    expect(callGmail.mock.calls[1][0]).toMatchObject({ action: "mark_pages_seen" });
    expect(toast.mock.calls.map((c) => c[0].title)).toContain("2 career page jobs skipped");
  });

  it("stays open when the page jobs cannot be remembered", async () => {
    callGmail.mockResolvedValueOnce({ links: [] }).mockRejectedValueOnce(new Error("boom."));
    twoPageJobs();
    const onClose = vi.fn();
    show(onClose);

    await screen.findByText("Reaktor - Lead Developer");
    fireEvent.click(screen.getByRole("button", { name: "Do not import anything, skip 2 career page jobs" }));
    await waitFor(() =>
      expect(toast.mock.calls.map((c) => c[0].title)).toContain("Could not remember the career page jobs"),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says a page was checked when it had nothing new, with or without mail", async () => {
    callGmail.mockResolvedValueOnce({ links: [] });
    careerPages.mockResolvedValue({ pages: [pageNote({ inLists: 17 })], links: [] });
    const first = show();
    await screen.findByText("All caught up.");
    expect(screen.getByText(/Nothing new on the career page it reads either \(Reaktor\)/)).toBeInTheDocument();
    first.unmount();

    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the mail" })] });
    show();
    await screen.findByText("From the mail");
    expect(
      screen.getByText(/nothing new · 19 open positions on the page · 17 already in your lists · 2 skipped earlier/),
    ).toBeInTheDocument();
    expect(screen.getByText(/found in 1 email — pick/)).toBeInTheDocument();
  });

  it("says why when a page could not be read, and lists the mail as usual", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the mail" })] });
    careerPages.mockResolvedValue({
      pages: [pageNote({ total: 0, inLists: 0, skipped: 0, error: "The page answered 403." })],
      links: [],
    });
    show();
    await screen.findByText("From the mail");
    expect(screen.getByText(/The page answered 403\./)).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("lists the mail when the pages cannot be asked about at all, and says so", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the mail" })] });
    careerPages.mockRejectedValue(new Error("boom."));
    show();
    await screen.findByText("From the mail");
    expect(toast.mock.calls.map((c) => c[0].title)).toContain("The career pages could not be read");
  });

  it("says nothing when the server is too old to know about pages", async () => {
    callGmail.mockResolvedValueOnce({ links: [link({ title: "From the mail" })] });
    careerPages.mockRejectedValue(new Error('{"error":"unknown action: career_pages"}'));
    show();
    await screen.findByText("From the mail");
    expect(toast).not.toHaveBeenCalled();
  });

  it("keeps the city the page gave when the posting itself names none", async () => {
    callGmail.mockResolvedValueOnce({ links: [] });
    twoPageJobs();
    postingFacts.mockResolvedValue({
      facts: [{ url: "https://www.reaktor.com/careers/ai-developer", deadline: null, applicationsClosed: false, cities: [] }],
    });
    show();
    const row = (await screen.findByText("Reaktor - AI Developer")).closest("div")!;
    expect(within(row).getByText("Helsinki")).toBeInTheDocument();
  });

  it("import: a page chosen from is done with, so what was left on it is not offered again", async () => {
    autoPlaceRow = { auto_place_backlog_id: "dl" };
    const backlog = (id: string, name: string) => ({ id, name, parentId: null, childrenIds: [], treeId: "tree-1", rank: 0 });
    storeState = { backlogs: { dl: backlog("dl", "Open jobs") } };
    callGmail
      .mockResolvedValueOnce({ links: [] })
      .mockResolvedValueOnce({ created: 1, skipped: 0, collapsed: 0, dated: 0, undated: 1 })
      .mockResolvedValueOnce({ marked: 2 });
    twoPageJobs();
    const onClose = vi.fn();
    show(onClose);

    await screen.findByText("Reaktor - AI Developer");
    fireEvent.click(screen.getByRole("checkbox", { name: "Reaktor - Lead Developer" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Import selected into Open jobs/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Import selected into Open jobs/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 8000 });
    const imported = callGmail.mock.calls[1][0];
    expect(imported.links.map((l: { url: string }) => l.url)).toEqual(["https://www.reaktor.com/careers/ai-developer"]);
    // Both of the page's jobs are remembered: the one taken and the one left.
    expect(callGmail.mock.calls[2][0]).toEqual({
      action: "mark_pages_seen",
      organizationId: "org-1",
      queryId: "q-1",
      urls: ["https://www.reaktor.com/careers/ai-developer", "https://www.reaktor.com/careers/lead-developer"],
    });
    expect(callGmail.mock.calls.some((c) => c[0].action === "mark_read")).toBe(false);
    await waitFor(() =>
      expect(toast.mock.calls.map((c) => String(c[0].description))).toEqual(
        expect.arrayContaining([expect.stringContaining("1 career page job left out will not be offered again.")]),
      ),
    );
  });
});

describe("the same job under another link", () => {
  const show = () =>
    render(<SavedSearchPicker search={SEARCH} mode="jobs" organizationId="org-1" onClose={vi.fn()} />);

  it("starts a posting unticked when it looks like an item already in the tree, and says which", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({
          url: "https://www.jobly.fi/tyopaikka/manager-1",
          title: "Kesko - Manager",
          lookalikes: [{ title: "Kesko - Manager (Helsinki)", list: "Jobs with deadline" }],
        }),
        link({ url: "https://x/new", title: "Something new" }),
      ],
    });
    show();

    await screen.findByText("Kesko - Manager");
    expect(screen.getByRole("checkbox", { name: "Kesko - Manager" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Something new" })).toBeChecked();
    expect(
      screen.getByText("Not selected: looks like “Kesko - Manager (Helsinki)”, already in Jobs with deadline. Tick it to import anyway."),
    ).toBeInTheDocument();
    // It does not count as new.
    expect(screen.getByText(/^2 jobs, out of which 1 seems new,/)).toBeInTheDocument();
  });

  it("ticks it after all when the posting turns out to be in another city", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({
          url: "https://www.linkedin.com/jobs/view/77",
          title: "Basware - Portfolio Architect",
          lookalikes: [{ title: "Basware - Portfolio Architect (Espoo)", list: "Jobs with no deadline" }],
        }),
      ],
    });
    postingFacts.mockResolvedValue({
      facts: [{ url: "https://www.linkedin.com/jobs/view/77", deadline: null, applicationsClosed: false, cities: ["Pori"] }],
    });
    show();

    await screen.findByText("Basware - Portfolio Architect");
    expect(screen.getByRole("checkbox", { name: "Basware - Portfolio Architect" })).toBeChecked();
  });

  it("ticks one copy of a job that two boards list in the same run, and says so on the other", async () => {
    callGmail.mockResolvedValueOnce({
      links: [
        link({ url: "https://thehub.io/jobs/1", title: "ICEYE - Staff Mechanical Design Engineer", messageId: "m-1", subject: "The Hub" }),
        link({
          url: "https://duunitori.fi/tyopaikat/tyo/staff-1",
          title: "Iceye - Staff Mechanical Design Engineer",
          messageId: "m-2",
          subject: "Duunitori",
          deadline: "2026-11-30",
        }),
      ],
    });
    show();

    await screen.findByText("Iceye - Staff Mechanical Design Engineer");
    // The copy that states a closing date is the one kept.
    expect(screen.getByRole("checkbox", { name: "Iceye - Staff Mechanical Design Engineer" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "ICEYE - Staff Mechanical Design Engineer" })).not.toBeChecked();
    expect(
      screen.getByText(
        "Not selected: same job as “Iceye - Staff Mechanical Design Engineer” from duunitori.fi, listed here too. Tick it to import anyway.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^2 jobs, out of which 1 seems new,/)).toBeInTheDocument();
  });
});
