/**
 * Copies of public lists (2026-11-16): the request carried from the public
 * page to the app, the hourly check for new items, what the app does with
 * the answers, and what the database functions may and may not do.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rpc = vi.fn();
// Rows the organisation has, by table, as the database counts them.
const rowsInDb: Record<string, number> = {};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    from: (table: string) => ({ select: () => ({ eq: async () => ({ count: rowsInDb[table] ?? 0, error: null }) }) }),
  },
}));
const resetOrgData = vi.fn(async () => {});
vi.mock("@/store/supabaseSync", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  resetOrgData: (...args: unknown[]) => resetOrgData(...(args as [])),
}));
const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ toast: (...args: unknown[]) => toast(...args) }));
const addApplicationsTree = vi.fn(async () => "apps");
vi.mock("@/lib/jobApplicationsTree", () => ({ addApplicationsTree: (...args: unknown[]) => addApplicationsTree(...(args as [])) }));

import { claimSync, hasListToCopy, PENDING_COPY_HOURS, PENDING_COPY_KEY, rememberListToCopy, SYNC_EVERY_MS, takeListToCopy, useCopiedListsStore, useListCopyStore } from "@/lib/listCopy";
import { usePublishedListCopies } from "@/hooks/usePublishedListCopies";
import { useAppStore } from "@/store/appStore";
import { useOrgSettingsStore } from "@/store/orgSettingsStore";
import { useListSortStore } from "@/store/listSortStore";
import { starterContent } from "@/store/starterContent";
import { exampleContent } from "@/store/exampleContent";
import { scopeMockDataToOrganization } from "@/store/sync/writes";

const TOKEN = "test-token-000000000000000000000";
const ORG = "org-1";

beforeEach(() => {
  localStorage.clear();
  rpc.mockReset();
  toast.mockReset();
  addApplicationsTree.mockClear();
  resetOrgData.mockClear();
  for (const k of Object.keys(rowsInDb)) delete rowsInDb[k];
});

describe("the request to copy", () => {
  it("is taken once", () => {
    rememberListToCopy(TOKEN);
    expect(takeListToCopy()).toBe(TOKEN);
    expect(takeListToCopy()).toBeNull();
    expect(localStorage.getItem(PENDING_COPY_KEY)).toBeNull();
  });

  it(`is dropped after ${PENDING_COPY_HOURS} hours, and when it is not a link token`, () => {
    const at = new Date("2026-11-16T12:00:00Z");
    rememberListToCopy(TOKEN, at);
    expect(takeListToCopy(new Date(at.getTime() + (PENDING_COPY_HOURS + 1) * 3_600_000))).toBeNull();
    rememberListToCopy("short", at);
    expect(takeListToCopy(at)).toBeNull();
    localStorage.setItem(PENDING_COPY_KEY, "{oops");
    expect(takeListToCopy()).toBeNull();
  });

  it("can be looked for without taking it", () => {
    expect(hasListToCopy()).toBe(false);
    rememberListToCopy(TOKEN);
    expect(hasListToCopy()).toBe(true);
    expect(takeListToCopy()).toBe(TOKEN);
    expect(hasListToCopy()).toBe(false);
  });
});

describe("the check for new items", () => {
  it("is made at most once an hour per organisation in a browser", () => {
    const t = 1_800_000_000_000;
    expect(claimSync(ORG, t)).toBe(true);
    expect(claimSync(ORG, t + 1000)).toBe(false);
    expect(claimSync("org-2", t + 1000)).toBe(true);
    expect(claimSync(ORG, t + SYNC_EVERY_MS)).toBe(true);
  });
});

describe("in the app", () => {
  const reload = vi.fn(async () => {});
  const loadSettings = vi.fn(async () => {});
  beforeEach(() => {
    reload.mockClear();
    loadSettings.mockClear();
    useAppStore.setState({ loadFromSupabase: reload, backlogs: {} } as never);
    useOrgSettingsStore.setState({ loadSettings } as never);
  });

  it("makes the copy asked for, reloads, and says how many ads came", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 12, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith("copy_published_list", { _token: TOKEN, _organization_id: ORG });
    expect(reload).toHaveBeenCalled();
    // Ratings, and deadlines when copied, were switched on: shown without a reload.
    expect(loadSettings).toHaveBeenCalledWith(ORG);
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "The list is in your account" });
    expect(toast.mock.calls[0][0].description).toBe(
      "12 ads copied. New ads are added at the top within an hour of being published, and ads whose deadline passes move to Deadline passed beside it.",
    );
  });

  it("has the note above copied lists ask again once the copy is made", async () => {
    useCopiedListsStore.setState({ orgId: ORG, byList: {}, stale: false });
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 12, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(useCopiedListsStore.getState().stale).toBe(true);
  });

  it("fills a long list in batches, each within the database's limit for one request", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockImplementation((name: string) => {
      if (name === "copy_published_list") return Promise.resolve({ data: { treeId: "t", backlogId: "b", added: 150, existing: false, more: true }, error: null });
      const left = rpc.mock.calls.filter(([n]) => n === "sync_published_list_copies").length;
      return Promise.resolve({ data: left <= 9 ? 150 : left === 10 ? 128 : 0, error: null });
    });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast.mock.calls.some(([t]) => t.title === "The list is in your account")).toBe(true));
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "Copying the list…" });
    const done = toast.mock.calls.find(([t]) => t.title === "The list is in your account")![0];
    expect(done.description).toMatch(/^1628 ads copied/);
  });

  it("opens a long list with its first batch, before the rest are filled", async () => {
    rememberListToCopy(TOKEN);
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    rpc.mockImplementation(async (name: string) => {
      if (name === "copy_published_list") return { data: { treeId: "t", backlogId: "b", added: 150, existing: false, more: true }, error: null };
      await held;
      return { data: 0, error: null };
    });
    const selectBacklog = vi.fn();
    useAppStore.setState({ backlogs: { b: { id: "b" } }, selectBacklog } as never);
    renderHook(() => usePublishedListCopies(ORG, true));
    expect(useListCopyStore.getState().copying).toBe(true);
    await waitFor(() => expect(selectBacklog).toHaveBeenCalledWith("b", "t"));
    expect(useListCopyStore.getState().copying).toBe(false);
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "Copying the list…", description: "The first 150 ads are here; the rest follow in a moment." });
    expect(toast.mock.calls.some(([t]) => t.title === "The list is in your account")).toBe(false);
    release();
    await waitFor(() => expect(toast.mock.calls.some(([t]) => t.title === "The list is in your account")).toBe(true));
  });

  it("shows a new copy by deadline, then rating, and leaves an existing copy's order alone", async () => {
    useListSortStore.setState({ modeByBacklog: {} });
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 3, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(useListSortStore.getState().modeByBacklog).toEqual({ b: "deadline-rating" });

    toast.mockReset();
    useListSortStore.getState().setMode("b2", "name-asc");
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b2", added: 0, existing: true }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(useListSortStore.getState().modeByBacklog.b2).toBe("name-asc");
  });

  it("gives a new account a tree for its applications too, before the reload", async () => {
    rememberListToCopy(TOKEN);
    useAppStore.setState({ workItems: {} } as never);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 3, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(addApplicationsTree).toHaveBeenCalledWith(ORG);
    expect(addApplicationsTree.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0]);
  });

  it("adds no applications tree to an account that has work, or that had the list already", async () => {
    rememberListToCopy(TOKEN);
    useAppStore.setState({ workItems: { i1: { id: "i1", backlogAssignments: {} } } } as never);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 3, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());

    toast.mockReset();
    rememberListToCopy(TOKEN);
    useAppStore.setState({ workItems: {} } as never);
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 0, existing: true }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(addApplicationsTree).not.toHaveBeenCalled();
  });

  it("keeps the copy when the applications tree cannot be made", async () => {
    rememberListToCopy(TOKEN);
    useAppStore.setState({ workItems: {} } as never);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    addApplicationsTree.mockRejectedValueOnce(new Error("no"));
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 3, existing: false }, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "The list is in your account" });
    quiet.mockRestore();
  });

  it("gives an account made without a starter its starter when the copy is refused, and nothing else", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: null, error: { message: "This list is no longer public" } });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(resetOrgData).toHaveBeenCalledWith(ORG, starterContent));
    await waitFor(() => expect(reload).toHaveBeenCalled());

    // An account with anything in it is never cleared to make room for it.
    for (const has of [{ backlog_trees: 1 }, { work_items: 1 }]) {
      resetOrgData.mockClear();
      Object.assign(rowsInDb, { backlog_trees: 0, work_items: 0 }, has);
      toast.mockReset();
      rememberListToCopy(TOKEN);
      renderHook(() => usePublishedListCopies(ORG, true));
      await waitFor(() => expect(toast).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(resetOrgData).not.toHaveBeenCalled();
    }
  });

  it("does not put a starter in when the copy was made but a later step failed", async () => {
    rememberListToCopy(TOKEN);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
    reload.mockRejectedValueOnce(new Error("offline"));
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(resetOrgData).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it("stops waiting when the copy fails", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: null, error: { message: "This list is no longer public" } });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(useListCopyStore.getState().copying).toBe(false);
  });

  describe("in an account with only the empty starter", () => {
    const starter = scopeMockDataToOrganization(ORG, structuredClone(starterContent));
    const STARTER = Object.keys(starter.backlogTrees)[0];
    const NOW = starter.backlogTrees[STARTER].rootBacklogIds[0];
    const deleteBacklogTree = vi.fn();
    const copied = { b: { id: "b", treeId: "t", childrenIds: [] } };
    const copiedItem = { id: "c1", backlogAssignments: { t: "b" } };

    const signUpAndCopy = async (state: Record<string, unknown>, answer: unknown) => {
      rememberListToCopy(TOKEN);
      rpc.mockResolvedValue(answer);
      const undoStack = [{ marker: true }];
      useAppStore.setState({ workItems: {}, ...starter, deleteBacklogTree, undoStack, selectBacklog: vi.fn(), ...state } as never);
      // The reload brings in the copied tree beside the starter.
      reload.mockImplementation(async () => {
        const s = useAppStore.getState();
        useAppStore.setState({ backlogs: { ...s.backlogs, ...copied }, workItems: { ...s.workItems, c1: copiedItem } } as never);
      });
      renderHook(() => usePublishedListCopies(ORG, true));
      await waitFor(() => expect(toast).toHaveBeenCalled());
      return undoStack;
    };
    beforeEach(() => {
      deleteBacklogTree.mockReset();
      reload.mockReset();
    });

    it("removes the starter once the copied list is open, and not as something to undo", async () => {
      const undoStack = await signUpAndCopy({}, { data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
      expect(deleteBacklogTree).toHaveBeenCalledWith(STARTER);
      expect(useAppStore.getState().selectBacklog).toHaveBeenCalledWith("b", "t");
      expect(useAppStore.getState().undoStack).toBe(undoStack);
    });

    it("finishes what follows the copy when the page's loading state flips meanwhile", async () => {
      // 2026-12-17: a new account kept its starter and got no applications
      // tree, since the effect's re-run cut off the copy it had started.
      rememberListToCopy(TOKEN);
      let answer!: (v: unknown) => void;
      rpc.mockImplementation((name: string) =>
        name === "copy_published_list" ? new Promise((r) => (answer = r)) : Promise.resolve({ data: 0, error: null }),
      );
      useAppStore.setState({ workItems: {}, ...starter, deleteBacklogTree, undoStack: [], selectBacklog: vi.fn() } as never);
      reload.mockImplementation(async () => {
        const s = useAppStore.getState();
        useAppStore.setState({ backlogs: { ...s.backlogs, ...copied }, workItems: { ...s.workItems, c1: copiedItem } } as never);
      });
      const page = renderHook(({ loaded }) => usePublishedListCopies(ORG, loaded), { initialProps: { loaded: true } });
      page.rerender({ loaded: false });
      page.rerender({ loaded: true });
      answer({ data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });

      await waitFor(() => expect(toast).toHaveBeenCalled());
      expect(addApplicationsTree).toHaveBeenCalledWith(ORG);
      expect(deleteBacklogTree).toHaveBeenCalledWith(STARTER);
      expect(useAppStore.getState().selectBacklog).toHaveBeenCalledWith("b", "t");
      // The re-run left the new items to the copy rather than asking alongside it.
      expect(rpc.mock.calls.filter(([n]) => n === "sync_published_list_copies")).toEqual([]);
    });

    it("removes the example trees of an account that only holds those, and makes the applications tree", async () => {
      const examples = scopeMockDataToOrganization(ORG, structuredClone(exampleContent));
      const undoStack = await signUpAndCopy(examples, { data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
      expect(deleteBacklogTree.mock.calls.map(([id]) => id)).toEqual(Object.keys(examples.backlogTrees));
      expect(addApplicationsTree).toHaveBeenCalledWith(ORG);
      expect(useAppStore.getState().undoStack).toBe(undoStack);
    });

    it("keeps the example trees once an item there is the person's own", async () => {
      const examples = scopeMockDataToOrganization(ORG, structuredClone(exampleContent));
      const [first] = Object.values(examples.workItems);
      const workItems = { ...examples.workItems, [first.id]: { ...first, title: "Plan our own workshop" } };
      await signUpAndCopy({ ...examples, workItems }, { data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
      expect(deleteBacklogTree).not.toHaveBeenCalled();
      expect(addApplicationsTree).not.toHaveBeenCalled();
    });

    it("keeps the starter when the copy fails", async () => {
      await signUpAndCopy({}, { data: null, error: { message: "This list is no longer public" } });
      expect(deleteBacklogTree).not.toHaveBeenCalled();
    });

    it("keeps a starter that has items, or was renamed", async () => {
      const item = { id: "i1", backlogAssignments: { [STARTER]: NOW } };
      await signUpAndCopy({ workItems: { i1: item } }, { data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
      expect(deleteBacklogTree).not.toHaveBeenCalled();

      toast.mockReset();
      const renamed = { ...starter.backlogTrees, [STARTER]: { ...starter.backlogTrees[STARTER], name: "Home" } };
      await signUpAndCopy({ backlogTrees: renamed }, { data: { treeId: "t", backlogId: "b", added: 1, existing: false }, error: null });
      expect(deleteBacklogTree).not.toHaveBeenCalled();
    });
  });

  it("explains, without alarm, that a list cannot be copied into its own organisation", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: null, error: { message: "This list is already in this organisation" } });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toEqual({
      title: "This list is already in this organisation",
      description: "Its ads are here already: there is nothing to copy.",
    });
  });

  it("waits until the organisation's data has loaded", () => {
    rememberListToCopy(TOKEN);
    renderHook(() => usePublishedListCopies(ORG, false));
    expect(rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem(PENDING_COPY_KEY)).not.toBeNull();
  });

  it("says so when the list is no longer public", async () => {
    rememberListToCopy(TOKEN);
    rpc.mockResolvedValue({ data: null, error: { message: "This list is no longer public" } });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "The list could not be copied", description: "This list is no longer public" });
  });

  it("otherwise brings copies their new items, batch after batch, telling only when some came", async () => {
    rpc.mockResolvedValueOnce({ data: 150, error: null }).mockResolvedValueOnce({ data: 3, error: null }).mockResolvedValue({ data: 0, error: null });
    const first = renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith("sync_published_list_copies", { _organization_id: ORG });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(toast.mock.calls[0][0]).toMatchObject({ title: "153 ads added to your copied lists" });
    first.unmount();

    // Within the hour: not asked again.
    rpc.mockClear();
    renderHook(() => usePublishedListCopies(ORG, true));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("is quiet when no new items came", async () => {
    rpc.mockResolvedValue({ data: 0, error: null });
    renderHook(() => usePublishedListCopies(ORG, true));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(toast).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("the database functions", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261116150000_copy_published_list.sql"), "utf8");
  const code = sql.replace(/--[^\n]*/g, "");

  it("never remove or change an item already in a copy: they only add", () => {
    expect(code).not.toMatch(/DELETE\s+FROM\s+public\.work_items/i);
    expect(code).not.toMatch(/UPDATE\s+public\.work_items/i);
    expect(code).not.toMatch(/ON CONFLICT[^;]*DO UPDATE[^;]*work_items/i);
    expect(code).toMatch(/INSERT INTO public\.work_items/);
  });

  it("switch ratings on for the copied list and its organisation, and never off", () => {
    expect(code).toContain("VALUES (_backlog, _list_name, NULL, _tree, 0, _organization_id, true)");
    expect(code).toMatch(/SET ratings_enabled = true/);
    expect(code).not.toMatch(/ratings_enabled = false|deadlines_enabled = false/);
  });

  it("copy only what the link shows, through get_published_backlog()", () => {
    expect(code.match(/public\.get_published_backlog\(/g)?.length).toBe(2);
    expect(code).not.toMatch(/get_published_backlog_unchecked/);
  });

  it("are for signed-in members only, and the tables for the functions only", () => {
    expect(code).toMatch(/REVOKE EXECUTE ON FUNCTION public\.add_new_published_items\(uuid, jsonb\) FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/REVOKE EXECUTE ON FUNCTION public\.copy_published_list\(text, uuid\) FROM PUBLIC, anon/);
    expect(code).toMatch(/REVOKE EXECUTE ON FUNCTION public\.sync_published_list_copies\(uuid\) FROM PUBLIC, anon/);
    expect(code.match(/is_member_of\(_uid, _organization_id\)/g)?.length).toBe(2);
    expect(code).toMatch(/REVOKE ALL ON public\.published_list_copies FROM PUBLIC, anon, authenticated/);
    expect(code).toMatch(/REVOKE ALL ON public\.published_list_copy_items FROM PUBLIC, anon, authenticated/);
  });
});

describe("the batch migration (20261117090000)", () => {
  const code = readFileSync(join(process.cwd(), "supabase/migrations/20261117090000_copy_in_batches.sql"), "utf8").replace(/--[^\n]*/g, "");

  it("adds at most a batch per call, in the list's order", () => {
    expect(code).toContain("LIMIT greatest(coalesce(_limit, 150), 1)");
    expect(code).toContain("'more', _added >= _batch");
  });

  it("refuses the list's own organisation and those it is shared with", () => {
    expect(code).toContain("_link.organization_id = _organization_id");
    expect(code).toContain("s.tree_id = _link.tree_id AND s.organization_id = _organization_id");
  });

  it("still never removes or changes an item already in a copy", () => {
    expect(code).not.toMatch(/DELETE\s+FROM\s+public\.work_items/i);
    expect(code).not.toMatch(/UPDATE\s+public\.work_items/i);
  });

  it("keeps the inner function out of reach and the outer ones for signed-in members", () => {
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.add_new_published_items(uuid, jsonb, integer) FROM PUBLIC, anon, authenticated");
    expect(code).toContain("GRANT EXECUTE ON FUNCTION public.sync_published_list_copies(uuid, integer) TO authenticated, service_role");
    expect(code.match(/TO anon/g)).toBeNull();
  });
});

describe("copies kept up to date by the server (20261208090000)", () => {
  const code = readFileSync(join(process.cwd(), "supabase/migrations/20261208090000_copies_kept_up_to_date.sql"), "utf8").replace(/--[^\n]*/g, "");

  it("still never removes or changes an item already in a copy", () => {
    expect(code).not.toMatch(/DELETE\s+FROM\s+public\.work_items/i);
    expect(code).not.toMatch(/UPDATE\s+public\.work_items/i);
    expect(code).not.toMatch(/DELETE\s+FROM\s+public\.published_list_copy_items/i);
    expect(code).toMatch(/INSERT INTO public\.work_items/);
  });

  it("adds new ads every hour, on the hour, above everything in a complete copy", () => {
    expect(code).toContain("cron.schedule('copy-new-ads', '0 * * * *', 'SELECT public.sync_all_published_list_copies()')");
    expect(code).toContain("_at_top := _copy.filled_at IS NOT NULL");
    expect(code).toContain("THEN _edge - count(*) OVER () - 1 + row_number() OVER (ORDER BY c.pos)");
  });

  it("serves only accounts in use: made, opened, changed by a person or copied into in the last 7 days", () => {
    expect(code.match(/public\.organization_in_use\(c\.organization_id\)/g)?.length).toBe(2);
    const inUse = code.slice(code.indexOf("FUNCTION public.organization_in_use"), code.indexOf("REVOKE EXECUTE ON FUNCTION public.organization_in_use"));
    expect(inUse.match(/> now\(\) - interval '7 days'/g)?.length).toBe(4);
    expect(inUse).toContain("c.user_id IS NOT NULL");
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.organization_in_use(uuid) FROM PUBLIC, anon, authenticated");
  });

  it("notes an account as opened when a member's app checks for new ads, at most every 12 hours", () => {
    const sync = code.slice(code.indexOf("FUNCTION public.sync_published_list_copies"), code.indexOf("FUNCTION public.sync_all_published_list_copies"));
    expect(sync).toContain("_uid IS NULL OR NOT public.is_member_of(_uid, _organization_id)");
    expect(sync).toContain("u.opened_at > now() - interval '12 hours'");
    expect(sync).toContain("INSERT INTO public.organization_use");
    expect(code).toContain("ALTER TABLE public.organization_use ENABLE ROW LEVEL SECURITY");
    expect(code).toContain("REVOKE ALL ON public.organization_use FROM PUBLIC, anon, authenticated");
  });

  it("backs up no account that is not in use", () => {
    const backup = code.slice(code.indexOf("FUNCTION public.create_organization_backup_if_changed"));
    expect(backup).toMatch(/BEGIN\s+IF NOT public\.organization_in_use\(_org_id\) THEN\s+RETURN NULL;/);
    expect(code).toContain("GRANT EXECUTE ON FUNCTION public.create_organization_backup_if_changed(uuid) TO service_role");
  });

  it("fills the copies made before it once, in use or not", () => {
    expect(code).toMatch(/FOR _id, _token IN SELECT c\.id, c\.token FROM public\.published_list_copies c ORDER BY c\.created_at LOOP/);
    expect(code).toContain("EXIT WHEN public.add_new_published_items(_id, _payload, 500) < 500;");
  });

  it("runs the hourly job for the server only, and shows the note's facts to members", () => {
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.sync_all_published_list_copies(integer, interval) FROM PUBLIC, anon, authenticated");
    expect(code).toContain("auth.role() = 'service_role'");
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.list_copies_in_organization(uuid) FROM PUBLIC, anon");
    expect(code).toContain("GRANT EXECUTE ON FUNCTION public.list_copies_in_organization(uuid) TO authenticated, service_role");
    expect(code.match(/TO anon/g)).toBeNull();
  });

  it("does not count ads as they arrived as a change worth a backup", () => {
    expect(code).toContain("w.changed_at <= m.received_at");
    expect(code).toContain("h.changed_at <= m.received_at");
    expect(code).toContain("r.changed_at <= m.received_at");
  });
});

describe("the copied lists the note is shown for", () => {
  beforeEach(() => useCopiedListsStore.setState({ orgId: null, byList: {}, stale: false }));

  it("are asked for by organisation and kept by list", async () => {
    rpc.mockResolvedValue({ data: [{ copied_list_id: "b", public_token: TOKEN, last_received_at: null }], error: null });
    await useCopiedListsStore.getState().load(ORG);
    expect(rpc).toHaveBeenCalledWith("list_copies_in_organization", { _organization_id: ORG });
    expect(useCopiedListsStore.getState().byList).toEqual({ b: { listId: "b", token: TOKEN, lastReceivedAt: null } });
  });

  it("are none when the question fails, and an answer for another organisation is dropped", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "Not a member of this organisation" } });
    await useCopiedListsStore.getState().load(ORG);
    expect(useCopiedListsStore.getState()).toMatchObject({ orgId: ORG, byList: {} });

    let answer!: (v: unknown) => void;
    rpc.mockReturnValue(new Promise((r) => (answer = r)));
    const late = useCopiedListsStore.getState().load("org-2");
    useCopiedListsStore.setState({ orgId: ORG });
    answer({ data: [{ copied_list_id: "x", public_token: TOKEN, last_received_at: null }], error: null });
    await late;
    expect(useCopiedListsStore.getState().byList).toEqual({});
  });
});

describe("expired ads moved aside (20261211120000)", () => {
  const code = readFileSync(join(process.cwd(), "supabase/migrations/20261211120000_expired_copied_ads_move_aside.sql"), "utf8").replace(/--[^\n]*/g, "");
  const move = code.slice(code.indexOf("FUNCTION public.move_expired_copied_ads"), code.indexOf("REVOKE EXECUTE ON FUNCTION public.move_expired_copied_ads"));

  it("moves only top-level items still in the copied list whose deadline is before today, each once", () => {
    expect(move).toContain("w.backlog_assignments ->> _list.tree_id = _list.id");
    expect(move).toContain("w.parent_id IS NULL");
    expect(move).toContain("w.deadline < current_date");
    expect(move).toMatch(/NOT EXISTS \(SELECT 1 FROM public\.published_list_copy_expired e/);
    expect(move).toContain("INSERT INTO public.published_list_copy_expired");
    expect(move).not.toMatch(/DELETE\s+FROM\s+public\.work_items/i);
  });

  it("moves them within the tree, into a Deadline passed list made beside the copy when needed", () => {
    expect(move).toContain("jsonb_set(w.backlog_assignments, ARRAY[_list.tree_id], to_jsonb(_aside))");
    expect(move).toContain("'Deadline passed', _list.parent_id, _list.tree_id, _list.rank + 1");
    expect(move).toContain("b.id = _copy.expired_backlog_id AND b.tree_id = _list.tree_id");
  });

  it("writes quietly and has the open apps read the account again, once", () => {
    expect(move).toContain("set_config('agilefant.quiet', 'on', true)");
    expect(move).toMatch(/realtime\.send\([\s\S]*'organization_resync'[\s\S]*'org:' \|\| _o::text, true\)/);
  });

  it("runs with every update of a copy, by the app and by the hourly job", () => {
    expect(code.match(/PERFORM public\.move_expired_copied_ads\(_copy\.id\)/g)?.length).toBe(2);
  });

  it("keeps the function and its table for the server only", () => {
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.move_expired_copied_ads(uuid) FROM PUBLIC, anon, authenticated");
    expect(code).toContain("ALTER TABLE public.published_list_copy_expired ENABLE ROW LEVEL SECURITY");
    expect(code).toContain("REVOKE ALL ON public.published_list_copy_expired FROM PUBLIC, anon, authenticated");
    expect(code.match(/TO anon|TO authenticated/g)).toBeNull();
  });
});

describe("created dates in copies (20261219180000)", () => {
  const code = readFileSync(join(process.cwd(), "supabase/migrations/20261219180000_copies_show_created_dates.sql"), "utf8").replace(/--[^\n]*/g, "");
  const between = (from: string, to: string) => code.slice(code.indexOf(from), code.indexOf(to));
  const copy = between("FUNCTION public.copy_published_list", "REVOKE EXECUTE ON FUNCTION public.copy_published_list");
  const add = between("FUNCTION public.add_new_published_items_loudly", "REVOKE EXECUTE ON FUNCTION public.add_new_published_items_loudly");
  const move = between("FUNCTION public.move_expired_copied_ads", "REVOKE EXECUTE ON FUNCTION public.move_expired_copied_ads");
  const backfill = code.slice(code.indexOf("DO $backfill$"));

  it("switches them on for a new copy where the public page shows them, and never off", () => {
    expect(copy).toContain("_created_shown := coalesce((_payload ->> 'createdDatesVisible')::boolean, false)");
    expect(copy).toContain("VALUES (_backlog, _list_name, NULL, _tree, 0, _organization_id, true, _created_shown)");
    expect(copy).toContain(
      "created_dates_enabled = public.organization_settings.created_dates_enabled OR EXCLUDED.created_dates_enabled",
    );
    // Ratings and deadlines as before.
    expect(copy).toContain("SET ratings_enabled = true");
    expect(copy).toContain("deadlines_enabled = public.organization_settings.deadlines_enabled OR EXCLUDED.deadlines_enabled");
    expect(code).not.toMatch(/(ratings|deadlines|created_dates)_enabled = false/);
  });

  it("dates each copied ad as the public page does: none where it shows none, the day of copying where it shows no dates", () => {
    expect(add).toContain("CASE WHEN c.i -> 'createdOn' IS NULL THEN current_date");
    expect(add).toContain("ELSE (c.i ->> 'createdOn')::date END AS created_on");
    expect(add).toContain("f.new_rank, 'not_started', _copy.organization_id, f.deadline, f.created_on");
    expect(add).not.toMatch(/f\.deadline, current_date/);
  });

  it("gives the Deadline passed list the copied list's switch", () => {
    expect(move).toContain("'Deadline passed', _list.parent_id, _list.tree_id, _list.rank + 1, _copy.organization_id, true,");
    expect(move).toContain("_list.created_dates_enabled);");
  });

  it("brings the copies made before up to date, where their public page shows created dates", () => {
    expect(backfill).toContain("CONTINUE WHEN _payload IS NULL OR NOT coalesce((_payload ->> 'createdDatesVisible')::boolean, false)");
    expect(backfill).toContain("SET created_dates_enabled = true, updated_at = now()");
    expect(backfill).toContain("WHERE b.id IN (_copy.backlog_id, _copy.expired_backlog_id)");
    // Ads by the item each became, and older ones by title and first link, one to one.
    expect(backfill).toContain("AND m.work_item_id IS NOT NULL");
    expect(backfill).toContain("WHERE p.items_per_ad = 1");
    expect(backfill).toContain("AND p.ads_per_item = 1");
  });

  it("changes nothing in a copy but the days it wrote itself, quietly, then has the open apps read it again", () => {
    // The other one is the move aside, as in 20261211120000.
    expect(code.match(/UPDATE\s+public\.work_items/gi)?.length).toBe(2);
    expect(move).toMatch(/UPDATE public\.work_items w\s+SET backlog_assignments = jsonb_set/);
    expect(copy + add).not.toMatch(/UPDATE\s+public\.work_items/i);
    expect(backfill.match(/UPDATE\s+public\.work_items/gi)?.length).toBe(1);
    expect(backfill).toMatch(/UPDATE public\.work_items w\s+SET created_on = n\.created_on\s+FROM _new_days n/);
    expect(code).not.toMatch(/DELETE\s+FROM\s+public\.(work_items|published_list_copy_items)/i);
    expect(code).not.toMatch(/UPDATE\s+public\.published_list_copy_items/i);
    expect(backfill.indexOf("set_config('agilefant.quiet', 'on', true)")).toBeLessThan(backfill.indexOf("UPDATE public.work_items"));
    expect(backfill).toContain("PERFORM set_config('agilefant.quiet', _was, true)");
    expect(backfill).toMatch(/realtime\.send\([\s\S]*'organization_resync'[\s\S]*'org:' \|\| _o::text, true\)/);
  });

  it("keeps the functions' grants: copying for signed-in members, the rest for the server", () => {
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.copy_published_list(text, uuid) FROM PUBLIC, anon;");
    expect(code).toContain("GRANT EXECUTE ON FUNCTION public.copy_published_list(text, uuid) TO authenticated, service_role;");
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.add_new_published_items_loudly(uuid, jsonb, integer) FROM PUBLIC, anon, authenticated;");
    expect(code).toContain("REVOKE EXECUTE ON FUNCTION public.move_expired_copied_ads(uuid) FROM PUBLIC, anon, authenticated;");
    expect(code.match(/TO anon/g)).toBeNull();
    expect(copy).toContain("_uid IS NULL OR NOT public.is_member_of(_uid, _organization_id)");
  });
});
