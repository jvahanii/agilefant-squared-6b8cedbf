/**
 * The tree header's delete button on a tree another organisation shared with
 * this one (2026-12-21).
 *
 * It was offered on every tree, to every role, and on a shared tree it did
 * what it does on the page's own: deleted the tree's lists and items. Checked
 * in production in a transaction that rolled back, with fixture organisations:
 * a plain member or an admin of the receiving organisation deleted the owner's
 * lists (their delete policy admits the organisations a tree is shared with),
 * and the owner's items were either deleted or left in no tree, past any undo.
 * The tree itself stayed, empty: only the owner's members may delete it. Its
 * confirmation called all that a permanent delete of the tree.
 *
 * Now owners and admins of the receiving organisation are offered the Share
 * dialog's removal instead, and plain members are told who may do what.
 * Nothing of the owner's is deleted from here.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Backlog, BacklogTree, WorkItem } from "@/types/models";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => {
  // Every table read answers nothing, however it is asked.
  const query: Record<string, unknown> = {};
  for (const step of ["select", "eq", "neq", "in", "is", "gte", "lte", "order", "range", "limit", "insert", "upsert", "update", "delete", "maybeSingle", "single"]) {
    query[step] = () => query;
  }
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve);
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => undefined };
  return {
    supabase: {
      rpc: (...args: unknown[]) => rpc(...args),
      from: () => query,
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});
const deletes = vi.hoisted(() => ({
  deleteWorkItems: vi.fn(),
  deleteBacklogs: vi.fn(),
  deleteBacklogTree: vi.fn(),
}));
vi.mock("@/store/supabaseSync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/store/supabaseSync")>()),
  ...deletes,
}));
vi.mock("@/store/changeLog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/store/changeLog")>()),
  insertChangeLogEntry: vi.fn().mockResolvedValue(undefined),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-toast")>()),
  toast,
}));

import { BacklogTreePanel } from "@/components/BacklogTreePanel";
import { useAppStore } from "@/store/appStore";
import { useOrgStore } from "@/store/orgStore";
import { useTreeSharesStore } from "@/store/treeSharesStore";
import { forgetTreesThatLeft } from "@/store/app/treesThatLeft";

const ORG = "agilefant-org";
const PARTNER = "partner-org";
const SHARED = `${PARTNER}::bt-shared`;
const SHARED_LIST = `${PARTNER}::bl-1`;
const OWN = `${ORG}::bt-own`;
const OWN_LIST = `${ORG}::bl-own`;
const THEIRS = `${PARTNER}::wi-theirs`;
const OURS_THERE = `${ORG}::wi-ours`;

const tree = (id: string, name: string, rootBacklogIds: string[], organizationId?: string): BacklogTree => ({
  id, name, rootBacklogIds, rank: id === SHARED ? 1 : 0, pointsEnabled: null, organizationId,
});
const list = (id: string, treeId: string): Backlog => ({
  id, name: id, parentId: null, childrenIds: [], treeId, rank: 0, boardHiddenStatusKeys: [], viewMode: "list",
});
const item = (id: string, organizationId: string, places: Record<string, string>): WorkItem => ({
  id, title: id, status: "not_started", parentId: null, childrenIds: [], organizationId,
  backlogAssignments: places,
  ranks: Object.fromEntries(Object.values(places).map((listId) => [listId, 0])),
});

/** The page of the organisation the tree is shared with, as someone with this role sees it. */
function page(role: "owner" | "admin" | "member", sharedTree = tree(SHARED, "jobs to pass on", [SHARED_LIST], PARTNER)) {
  useOrgStore.setState({
    activeOrgId: ORG,
    roleOverride: null,
    memberships: [{ organization_id: ORG, organization_name: "Agilefant", organization_slug: "agilefant", role }],
  });
  useAppStore.setState({
    organizationId: ORG,
    backlogTrees: { [OWN]: tree(OWN, "Own work", [OWN_LIST], ORG), [SHARED]: sharedTree },
    backlogs: { [OWN_LIST]: list(OWN_LIST, OWN), [SHARED_LIST]: list(SHARED_LIST, SHARED) },
    workItems: {
      [THEIRS]: item(THEIRS, PARTNER, { [SHARED]: SHARED_LIST }),
      [OURS_THERE]: item(OURS_THERE, ORG, { [SHARED]: SHARED_LIST }),
    },
    hyperlinks: {},
    selectedTreeId: null,
    selectedBacklogIds: [],
    selectedWorkItemIds: [],
    undoStack: [],
    redoStack: [],
    // The fetch leaveTree asks for after a removal: nothing to fetch here.
    loadFromSupabase: vi.fn().mockResolvedValue(undefined),
  });
  render(
    <DndContext>
      <BacklogTreePanel />
    </DndContext>,
  );
}

/** The share into Agilefant, and who else has the tree: its owner. */
function shared(removeAnswer: { data: null; error: { code: string; message: string } | null } = { data: null, error: null }) {
  rpc.mockImplementation((name: string) => {
    switch (name) {
      case "get_trees_sharing_info":
        return Promise.resolve({ data: [{ tree_id: SHARED, org_id: PARTNER, org_name: "Partner Org", is_owner: true }], error: null });
      case "get_tree_shares":
        return Promise.resolve({ data: [{ share_id: "s1", org_id: ORG, org_name: "Agilefant" }], error: null });
      case "remove_tree_share":
      case "remove_tree_share_with_copy":
        return Promise.resolve(removeAnswer);
      default:
        return Promise.resolve({ data: null, error: null });
    }
  });
}

const sharesRead = () => waitFor(() => expect(useTreeSharesStore.getState().byTree[SHARED]).toBeDefined());
const rpcNames = () => rpc.mock.calls.map(([name]) => name);
const nothingDeleted = () => {
  expect(deletes.deleteWorkItems).not.toHaveBeenCalled();
  expect(deletes.deleteBacklogs).not.toHaveBeenCalled();
  expect(deletes.deleteBacklogTree).not.toHaveBeenCalled();
  expect(rpcNames()).not.toContain("bulk_delete_work_items");
};

beforeEach(() => {
  rpc.mockReset();
  toast.mockReset();
  for (const fn of Object.values(deletes)) fn.mockReset();
  forgetTreesThatLeft();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("the delete button of a tree shared with this organisation", () => {
  it("says what it does: removes the tree from here, where on the page's own tree it deletes", async () => {
    shared();
    page("admin");
    // One for phones, one for wider screens.
    expect(screen.getAllByRole("button", { name: "Remove from Agilefant" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Delete tree" })).toHaveLength(2);
  });

  it("asks an admin, in the Share dialog, whether to remove it from here, and deletes nothing of the owner's", async () => {
    shared();
    page("admin");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove from Agilefant" })[0]);

    expect(await screen.findByText('Remove "jobs to pass on" from Agilefant?')).toBeTruthy();
    expect(screen.getByText(/The organization that shared it keeps the tree/)).toBeTruthy();
    expect(screen.queryByText("Delete tree?")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

    await waitFor(() => expect(useAppStore.getState().backlogTrees[SHARED]).toBeUndefined());
    expect(rpc).toHaveBeenCalledWith("remove_tree_share", { _share_id: "s1" });
    expect(toast).toHaveBeenCalledWith({ title: "Tree removed", description: '"jobs to pass on" no longer shows in Agilefant.' });
    // Off this page: the owner's items with it, and this organisation's own
    // items lose only their place in it. In the database, nothing is deleted.
    const state = useAppStore.getState();
    expect(state.backlogs[SHARED_LIST]).toBeUndefined();
    expect(state.workItems[THEIRS]).toBeUndefined();
    expect(state.workItems[OURS_THERE].backlogAssignments).toEqual({});
    expect(state.backlogTrees[OWN]).toBeDefined();
    nothingDeleted();
  });

  it("lets an owner keep a copy", async () => {
    shared();
    page("owner");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove from Agilefant" })[1]);
    fireEvent.click(await screen.findByRole("button", { name: "Remove, keep a copy" }));

    await waitFor(() => expect(useAppStore.getState().backlogTrees[SHARED]).toBeUndefined());
    expect(rpc).toHaveBeenCalledWith("remove_tree_share_with_copy", { _share_id: "s1" });
    nothingDeleted();
  });

  it("keeps the tree when the database refuses the removal", async () => {
    shared({ data: null, error: { code: "42501", message: "Only an owner or admin of either organization can remove this share" } });
    page("admin");
    fireEvent.click(screen.getAllByRole("button", { name: "Remove from Agilefant" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Remove without a copy" }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Not allowed",
        description: "Only an owner or admin of either organization can remove this share.",
        variant: "destructive",
      }),
    );
    expect(useAppStore.getState().backlogTrees[SHARED]).toBeDefined();
    nothingDeleted();
  });

  it("tells a plain member whose the tree is and who can remove it, and does nothing", async () => {
    shared();
    page("member");
    await sharesRead();
    fireEvent.click(screen.getAllByRole("button", { name: "Remove from Agilefant" })[0]);

    expect(await screen.findByText('Can\'t delete "jobs to pass on"')).toBeTruthy();
    expect(
      screen.getByText(/It belongs to Partner Org, which shared it with Agilefant: deleting it\s+is up to them\. An owner or admin of Agilefant can remove it from Agilefant\./),
    ).toBeTruthy();
    expect(screen.queryByText("Delete tree?")).toBeNull();
    expect(screen.queryByText(/Remove "jobs to pass on" from Agilefant\?/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByText('Can\'t delete "jobs to pass on"')).toBeNull());
    expect(useAppStore.getState().backlogTrees[SHARED]).toBeDefined();
    expect(rpcNames().filter((name) => String(name).startsWith("remove_tree_share"))).toEqual([]);
    nothingDeleted();
  });

  it("knows the tree by its id when the page was started from a copy kept before trees carried their organisation", async () => {
    shared();
    page("member", tree(SHARED, "jobs to pass on", [SHARED_LIST]));
    expect(screen.getAllByRole("button", { name: "Remove from Agilefant" })).toHaveLength(2);
  });
});

describe("the delete button of the page's own tree", () => {
  it("still asks to delete the tree, and deletes it", async () => {
    shared();
    page("member");
    fireEvent.click(screen.getAllByRole("button", { name: "Delete tree" })[0]);
    expect(await screen.findByText("Delete tree?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deletes.deleteBacklogTree).toHaveBeenCalledWith(OWN));
    expect(deletes.deleteBacklogs).toHaveBeenCalledWith([OWN_LIST]);
    expect(useAppStore.getState().backlogTrees[OWN]).toBeUndefined();
    expect(useAppStore.getState().backlogTrees[SHARED]).toBeDefined();
  });
});

describe("deleteBacklogTree in the store", () => {
  /** The store alone, without the panel. */
  function store(sharedTree: BacklogTree) {
    useAppStore.setState({
      organizationId: ORG,
      backlogTrees: { [SHARED]: sharedTree },
      backlogs: { [SHARED_LIST]: list(SHARED_LIST, sharedTree.id) },
      workItems: { [THEIRS]: item(THEIRS, PARTNER, { [sharedTree.id]: SHARED_LIST }) },
      selectedTreeId: null,
      undoStack: [],
      redoStack: [],
    });
  }

  it("deletes nothing of a tree another organisation shared with this one, whoever asks", () => {
    store(tree(SHARED, "jobs to pass on", [SHARED_LIST], PARTNER));
    useAppStore.getState().deleteBacklogTree(SHARED);
    expect(useAppStore.getState().backlogTrees[SHARED]).toBeDefined();
    expect(useAppStore.getState().workItems[THEIRS]).toBeDefined();
    nothingDeleted();
  });

  it("goes by the tree's row, not its id, when the two disagree", () => {
    // A tree handed to this organisation keeps its old id (TeamSettings, when
    // an organisation is deleted): it is this organisation's to delete.
    store(tree(SHARED, "handed over", [SHARED_LIST], ORG));
    useAppStore.getState().deleteBacklogTree(SHARED);
    expect(useAppStore.getState().backlogTrees[SHARED]).toBeUndefined();
    expect(deletes.deleteBacklogTree).toHaveBeenCalledWith(SHARED);
  });
});

/**
 * Deleting items in a shared tree (20261221120000). bulk_delete_work_items
 * refused any batch holding another organisation's item — on either side of a
 * shared tree — and the app then deleted the rows directly, which the delete
 * policy let it do, keeping no copy to restore them from. Run against
 * production in a transaction that rolled back, 2026-12-21: the owner deleting
 * its shared tree kept a copy of all three items and its undo restored them; a
 * receiving member deleting one of the owner's items kept a copy which only it
 * could restore; nothing of a tree not shared with the caller, and nothing for
 * an unrelated organisation, was deleted; an unidentified caller was refused.
 */
describe("the migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261221120000_shared_tree_deletes_keep_a_copy.sql"),
    "utf8",
  ).replace(/--[^\n]*/g, "");
  const body = (fn: string) => {
    const start = sql.indexOf(`FUNCTION public.${fn}(`);
    return sql.slice(start, sql.indexOf("$function$;", start));
  };
  const remove = body("bulk_delete_work_items");
  const restore = body("restore_deleted_work_items");

  it("deletes, item by item, what the work_items delete policy allows the caller", () => {
    for (const term of [
      "is_member_of(_caller, wi.organization_id)",
      "has_accessible_tree_assignment(_caller, wi.backlog_assignments)",
      "_superuser",
      "FOR UPDATE OF wi",
    ]) {
      expect(remove).toContain(term);
    }
    // The rest are left alone, rather than the whole batch refused.
    expect(remove).not.toContain("not a member of one or more item organizations");
  });

  it("keeps a copy of exactly what it deletes", () => {
    expect(remove).toContain("INSERT INTO deleted_work_items");
    expect(remove).toContain("WHERE w.id = ANY(_deletable);");
    expect(remove).toContain("DELETE FROM work_items WHERE id = ANY(_deletable);");
    expect(remove).not.toMatch(/DELETE FROM work_items WHERE id = ANY\(_ids\)/);
  });

  it("refuses a caller the database cannot identify, in both functions", () => {
    for (const fn of [remove, restore]) {
      expect(fn).toContain("RAISE EXCEPTION 'Permission denied: sign in first' USING ERRCODE = '42501';");
      expect(fn).not.toMatch(/_caller\s+IS NOT NULL\s+AND\s+NOT/);
      expect(fn).toMatch(/SECURITY DEFINER\s+SET search_path TO 'public'/);
    }
    expect(remove).toContain("auth.role() = 'service_role'");
  });

  it("restores the organisation's own items, and what the caller deleted from a tree it can still reach", () => {
    expect(restore).toContain("CONTINUE WHEN NOT COALESCE(");
    expect(restore).toContain("is_member_of(_caller, _row.organization_id)");
    expect(restore).toMatch(/_row\.deleted_by = _caller\s+AND has_accessible_tree_assignment\(_caller, COALESCE\(_row\.item -> 'backlog_assignments'/);
    expect(restore).not.toContain("not a member of one or more item organizations");
  });

  it("is for signed-in callers and the server only", () => {
    expect(sql).not.toMatch(/TO anon/);
    for (const signature of ["bulk_delete_work_items(text[])", "restore_deleted_work_items(text[])"]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${signature} TO authenticated, service_role;`);
    }
  });
});
