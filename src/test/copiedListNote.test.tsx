/**
 * The note above a list copied from a public list (2026-12-08): shown only on
 * a copy, says where it comes from and that the copy only ever adds, opens
 * My jobs where the account has it, and stays hidden once its × is pressed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, act } from "@testing-library/react";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import { CopiedListNote, HIDDEN_NOTES_KEY, REFRESH_PAUSE_MS, arrivedWhen } from "@/components/listPanel/CopiedListNote";
import { useCopiedListsStore } from "@/lib/listCopy";
import { useAppStore } from "@/store/appStore";
import { useOrgStore } from "@/store/orgStore";

const ORG = "org-1";
const TOKEN = "test-token-000000000000000000000";
const selectBacklog = vi.fn();

function withMyJobs(yes: boolean) {
  useAppStore.setState({
    backlogTrees: yes
      ? { ads: { id: "ads", name: "Job ads", rootBacklogIds: ["copy"], rank: 0 }, jobs: { id: "jobs", name: "My jobs", rootBacklogIds: ["waiting", "apply"], rank: 1 } }
      : { ads: { id: "ads", name: "Job ads", rootBacklogIds: ["copy"], rank: 0 } },
    backlogs: {
      copy: { id: "copy", name: "Job ads", parentId: null, childrenIds: [], treeId: "ads", rank: 0 },
      apply: { id: "apply", name: "Apply to these", parentId: null, childrenIds: [], treeId: "jobs", rank: 0 },
      waiting: { id: "waiting", name: "Applied, waiting", parentId: null, childrenIds: [], treeId: "jobs", rank: 1 },
    },
    selectBacklog,
  } as never);
}

beforeEach(() => {
  localStorage.clear();
  rpc.mockReset();
  selectBacklog.mockReset();
  rpc.mockResolvedValue({ data: [{ copied_list_id: "copy", public_token: TOKEN, last_received_at: null }], error: null });
  useCopiedListsStore.setState({ orgId: null, byList: {}, stale: false });
  useOrgStore.setState({ activeOrgId: ORG });
  withMyJobs(true);
});
afterEach(cleanup);

describe("CopiedListNote", () => {
  it("tells, above a copied list, where it comes from and that the copy only adds", async () => {
    render(<CopiedListNote listId="copy" />);
    const note = await screen.findByRole("complementary", { name: "About this copied list" });
    expect(rpc).toHaveBeenCalledWith("list_copies_in_organization", { _organization_id: ORG });
    expect(screen.getByRole("link", { name: "the public job list" })).toHaveAttribute("href", `/p/${TOKEN}`);
    expect(note).toHaveTextContent("New ads are added at the top within an hour of appearing there.");
    expect(note).toHaveTextContent("Ads whose deadline has passed move to Deadline passed beside it; nothing else here is changed by the copy, so move, mirror, edit or delete ads freely.");
  });

  it("is not shown on a list of the account's own", async () => {
    render(<CopiedListNote listId="apply" />);
    await waitFor(() => expect(useCopiedListsStore.getState().byList.copy).toBeDefined());
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("opens My jobs at its first list", async () => {
    render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "My jobs" }));
    expect(selectBacklog).toHaveBeenCalledWith("apply", "jobs");
  });

  it("points to lists of the person's own where there is no My jobs", async () => {
    withMyJobs(false);
    render(<CopiedListNote listId="copy" />);
    const note = await screen.findByRole("complementary");
    expect(note).toHaveTextContent("Move the ones you're into to lists of your own.");
    expect(screen.queryByRole("button", { name: "My jobs" })).toBeNull();
  });

  it("says when the latest new ads came", async () => {
    const at = new Date(2026, 11, 3, 9, 5);
    rpc.mockResolvedValue({ data: [{ copied_list_id: "copy", public_token: TOKEN, last_received_at: at.toISOString() }], error: null });
    render(<CopiedListNote listId="copy" />);
    expect(await screen.findByRole("complementary")).toHaveTextContent("appearing there; the latest came on 3 Dec.");
  });

  it("stays hidden for that list once hidden", async () => {
    const first = render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "Hide this note" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(JSON.parse(localStorage.getItem(HIDDEN_NOTES_KEY)!)).toEqual(["copy"]);
    first.unmount();

    render(<CopiedListNote listId="copy" />);
    await waitFor(() => expect(useCopiedListsStore.getState().byList.copy).toBeDefined());
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("asks again after a copy is made or new ads come", async () => {
    render(<CopiedListNote listId="copy" />);
    await screen.findByRole("complementary");
    expect(rpc).toHaveBeenCalledTimes(1);
    useCopiedListsStore.getState().invalidate();
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
  });
});

describe("Refresh now", () => {
  /** Answers each call by its name; the sync gives `batches` in turn, then nothing. */
  function answer(batches: number[] | Error) {
    rpc.mockImplementation(async (name: string) => {
      if (name === "list_copies_in_organization") {
        return { data: [{ copied_list_id: "copy", public_token: TOKEN, last_received_at: null }], error: null };
      }
      if (batches instanceof Error) return { data: null, error: { message: batches.message } };
      return { data: batches.shift() ?? 0, error: null };
    });
  }
  const load = vi.fn().mockResolvedValue(undefined);
  const syncCalls = () => rpc.mock.calls.filter(([name]) => name === "sync_published_list_copies");

  beforeEach(() => {
    load.mockClear();
    useAppStore.setState({ loadFromSupabase: load } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("brings the new ads in at once, batch after batch, and reloads the items", async () => {
    answer([150, 12]);
    render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh now" }));
    expect(await screen.findByRole("status")).toHaveTextContent("162 new ads added at the top.");
    expect(syncCalls()).toEqual([
      ["sync_published_list_copies", { _organization_id: ORG }],
      ["sync_published_list_copies", { _organization_id: ORG }],
      ["sync_published_list_copies", { _organization_id: ORG }],
    ]);
    expect(load).toHaveBeenCalledTimes(1);
    // And the note asks again when the latest ads came.
    await waitFor(() => expect(rpc.mock.calls.filter(([name]) => name === "list_copies_in_organization")).toHaveLength(2));
  });

  it("says so when there is nothing new, without reloading", async () => {
    answer([]);
    render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh now" }));
    expect(await screen.findByRole("status")).toHaveTextContent("No new ads yet.");
    expect(load).not.toHaveBeenCalled();
  });

  it("is offered again only after a pause", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    answer([]);
    render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh now" }));
    await screen.findByRole("status");
    expect(screen.queryByRole("button", { name: "Refresh now" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(REFRESH_PAUSE_MS);
    });
    expect(screen.getByRole("button", { name: "Refresh now" })).toBeTruthy();
    expect(syncCalls()).toHaveLength(1);
  });

  it("says when it could not check", async () => {
    answer(new Error("canceling statement due to statement timeout"));
    render(<CopiedListNote listId="copy" />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh now" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Could not check just now.");
    expect(load).not.toHaveBeenCalled();
  });
});

describe("arrivedWhen", () => {
  const now = new Date(2026, 11, 8, 15, 30);
  it("gives the time for today, and the day otherwise", () => {
    expect(arrivedWhen(new Date(2026, 11, 8, 10, 7).toISOString(), now)).toBe("today at 10:07");
    expect(arrivedWhen(new Date(2026, 11, 7, 23, 59).toISOString(), now)).toBe("on 7 Dec");
  });
});
