/**
 * Sharing a tree with another organisation (2026-12-19; migration
 * 20261219170000). The dialog used to look the organisation up itself, in
 * organizations, which shows a person only the organisations they belong to:
 * an owner of another organization typed "agilefant" and was told there was no
 * such organisation. The database now finds it by slug and makes the share.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rpc = vi.fn();
const tablesRead: string[] = [];
vi.mock("@/integrations/supabase/client", () => {
  const query: Record<string, unknown> = {};
  for (const step of ["select", "eq", "in", "insert", "maybeSingle"]) query[step] = () => query;
  return {
    supabase: {
      rpc: (...args: unknown[]) => rpc(...args),
      from: (table: string) => {
        tablesRead.push(table);
        return query;
      },
    },
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ toast }));
vi.mock("@/store/orgSettingsStore", () => ({ usePublicLinksEnabled: () => false }));
const leaveTree = vi.hoisted(() => vi.fn());
vi.mock("@/store/appStore", () => ({ useAppStore: { getState: () => ({ leaveTree }) } }));

import { ShareTreeDialog } from "@/components/ShareTreeDialog";

const TREE = "partner-org::bt-f6e09d2d";
// The organisation that owns the tree, and the one it is shared with.
const PARTNER = "partner-org";
const AGILEFANT = "agilefant-org";

function answers(map: Record<string, (args: Record<string, unknown>) => unknown>) {
  rpc.mockImplementation((name: string, args: Record<string, unknown>) =>
    Promise.resolve(name in map ? map[name](args) : { data: null, error: null }),
  );
}

const onOpenChange = vi.fn();

/** The dialog as the owning organisation's page shows it, unless said otherwise. */
function openDialog({ activeOrgId = PARTNER, canRemoveShares = true, askToRemove = false } = {}) {
  render(
    <ShareTreeDialog
      treeId={TREE}
      treeName="jobs to pass on"
      open
      onOpenChange={onOpenChange}
      activeOrgId={activeOrgId}
      canRemoveShares={canRemoveShares}
      askToRemove={askToRemove}
    />,
  );
}

async function share(slug: string) {
  fireEvent.change(await screen.findByLabelText("Organization slug"), { target: { value: slug } });
  fireEvent.click(screen.getByRole("button", { name: /Share/ }));
}

beforeEach(() => {
  rpc.mockReset();
  toast.mockReset();
  leaveTree.mockReset();
  onOpenChange.mockReset();
  tablesRead.length = 0;
});

describe("the share dialog", () => {
  it("shares with an organisation the person does not belong to, through the database", async () => {
    let shared = false;
    answers({
      get_tree_shares: () => ({
        data: shared ? [{ share_id: "s1", org_id: "agilefant-org", org_name: "Agilefant" }] : [],
        error: null,
      }),
      share_tree_with_organization: () => {
        shared = true;
        return { data: [{ share_id: "s1", org_id: "agilefant-org", org_name: "Agilefant" }], error: null };
      },
    });
    openDialog();
    expect(await screen.findByText("Not shared with any organizations yet.")).toBeTruthy();

    await share("  Agilefant ");

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Shared!", description: "Tree shared with Agilefant" }),
    );
    expect(rpc).toHaveBeenCalledWith("share_tree_with_organization", {
      _tree_id: TREE,
      _organization_slug: "agilefant",
    });
    // Listed by the name the database gives, not "Unknown".
    expect(await screen.findByText("Agilefant")).toBeTruthy();
    expect(screen.queryByText("Unknown")).toBeNull();
    // Neither the organisation nor the share is read or written from here:
    // organizations would show only the person's own organisations.
    expect(tablesRead).toEqual([]);
  });

  it("says so when no organisation has that slug", async () => {
    answers({
      get_tree_shares: () => ({ data: [], error: null }),
      share_tree_with_organization: () => ({
        data: null,
        error: { code: "P0002", message: "No organization with that slug" },
      }),
    });
    openDialog();
    await share("agilefant.org");

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Not found",
        description: "No organization with that slug.",
        variant: "destructive",
      }),
    );
  });

  it("passes on the database's refusal to someone who may not share the tree", async () => {
    answers({
      get_tree_shares: () => ({ data: [], error: null }),
      share_tree_with_organization: () => ({
        data: null,
        error: { code: "42501", message: "Only an owner or admin of the organization that owns this tree can share it" },
      }),
    });
    openDialog();
    await share("agilefant");

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        title: "Not allowed",
        description: "Only an owner or admin of the organization that owns this tree can share it.",
        variant: "destructive",
      }),
    );
  });

  it("tells where the slug is found", async () => {
    answers({ get_tree_shares: () => ({ data: [], error: null }) });
    openDialog();
    expect(await screen.findByText(/find its slug in Organization Settings/)).toBeTruthy();
  });
});

/**
 * Removing a share, from either side (2026-12-20; migration 20261220090000).
 * Only the owning side could: the receiving organisation's dialog showed a
 * remove button that failed with "Permission denied". Since 20261219170000
 * anyone who may share a tree can share it into any organisation whose slug
 * they know, so the receiving side has to be able to get rid of it. Removing
 * can keep a copy for the organisation that loses the tree, or not.
 */
describe("removing a share", () => {
  /** The share into Agilefant, until it is removed. */
  function sharedWithAgilefant(removeAnswer: { data: null; error: { code: string; message: string } | null } = { data: null, error: null }) {
    let shared = true;
    const remove = () => {
      if (!removeAnswer.error) shared = false;
      return removeAnswer;
    };
    answers({
      get_tree_shares: () => ({
        data: shared ? [{ share_id: "s1", org_id: AGILEFANT, org_name: "Agilefant" }] : [],
        error: null,
      }),
      remove_tree_share: remove,
      remove_tree_share_with_copy: remove,
    });
  }
  const removals = () => rpc.mock.calls.filter(([name]) => String(name).startsWith("remove_tree_share"));

  describe("by the organisation the tree is shared with", () => {
    it("takes the tree off its page without a copy, and closes", async () => {
      sharedWithAgilefant();
      openDialog({ activeOrgId: AGILEFANT });
      fireEvent.click(await screen.findByRole("button", { name: "Remove from Agilefant" }));
      expect(screen.getByText('Remove "jobs to pass on" from Agilefant?')).toBeTruthy();
      expect(screen.getByText(/The organization that shared it keeps the tree/)).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(removals()).toEqual([["remove_tree_share", { _share_id: "s1" }]]);
      expect(toast).toHaveBeenCalledWith({ title: "Tree removed", description: '"jobs to pass on" no longer shows in Agilefant.' });
      // Off the page at once, and kept off by a refresh that read it before.
      expect(leaveTree).toHaveBeenCalledWith(TREE);
    });

    it("keeps a copy for itself when asked to", async () => {
      sharedWithAgilefant();
      openDialog({ activeOrgId: AGILEFANT });
      fireEvent.click(await screen.findByRole("button", { name: "Remove from Agilefant" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove, keep a copy" }));

      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(removals()).toEqual([["remove_tree_share_with_copy", { _share_id: "s1" }]]);
      expect(toast).toHaveBeenCalledWith({ title: "Tree removed", description: 'Agilefant now has its own copy of "jobs to pass on".' });
      expect(leaveTree).toHaveBeenCalledWith(TREE);
    });

    it("gives a plain member nothing to remove it with", async () => {
      sharedWithAgilefant();
      openDialog({ activeOrgId: AGILEFANT, canRemoveShares: false });
      expect(await screen.findByText("Agilefant")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Remove|Stop sharing/ })).toBeNull();
    });

    /**
     * The tree header's delete button opens the dialog this way on a tree
     * shared with the page's organisation (2026-12-21): deleting it from there
     * deleted the owner's lists and items. See sharedInTreeDelete.test.tsx.
     */
    describe("opened from the tree's delete button", () => {
      it("asks at once whether to remove it from here", async () => {
        sharedWithAgilefant();
        openDialog({ activeOrgId: AGILEFANT, askToRemove: true });
        expect(await screen.findByText('Remove "jobs to pass on" from Agilefant?')).toBeTruthy();
        // The question is open: the row's own remove button is not shown meanwhile.
        expect(screen.queryByRole("button", { name: "Remove from Agilefant" })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(removals()).toEqual([["remove_tree_share", { _share_id: "s1" }]]);
        expect(leaveTree).toHaveBeenCalledWith(TREE);
      });

      it("lets the question be put away, leaving the share as it is", async () => {
        sharedWithAgilefant();
        openDialog({ activeOrgId: AGILEFANT, askToRemove: true });
        fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

        expect(screen.queryByText('Remove "jobs to pass on" from Agilefant?')).toBeNull();
        expect(screen.getByRole("button", { name: "Remove from Agilefant" })).toBeTruthy();
        expect(removals()).toEqual([]);
        expect(leaveTree).not.toHaveBeenCalled();
      });

      it("asks nothing of a plain member", async () => {
        sharedWithAgilefant();
        openDialog({ activeOrgId: AGILEFANT, canRemoveShares: false, askToRemove: true });
        expect(await screen.findByText("Agilefant")).toBeTruthy();
        expect(screen.queryByText(/Remove "jobs to pass on"/)).toBeNull();
        expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
      });
    });

    it("passes on the database's refusal, and keeps the tree", async () => {
      sharedWithAgilefant({
        data: null,
        error: { code: "42501", message: "Only an owner or admin of either organization can remove this share" },
      });
      openDialog({ activeOrgId: AGILEFANT });
      fireEvent.click(await screen.findByRole("button", { name: "Remove from Agilefant" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith({
          title: "Not allowed",
          description: "Only an owner or admin of either organization can remove this share.",
          variant: "destructive",
        }),
      );
      expect(leaveTree).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(await screen.findByRole("button", { name: "Remove from Agilefant" })).toBeTruthy();
    });
  });

  describe("by the organisation that owns the tree", () => {
    it("stops sharing without a copy, and stays open on the list", async () => {
      sharedWithAgilefant();
      openDialog();
      fireEvent.click(await screen.findByRole("button", { name: "Stop sharing with Agilefant" }));
      expect(screen.getByText("Stop sharing with Agilefant?")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

      expect(await screen.findByText("Not shared with any organizations yet.")).toBeTruthy();
      expect(removals()).toEqual([["remove_tree_share", { _share_id: "s1" }]]);
      expect(toast).toHaveBeenCalledWith({ title: "Share removed", description: "Agilefant no longer sees the tree." });
      // The tree is this organisation's: it stays on the page.
      expect(leaveTree).not.toHaveBeenCalled();
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("lets them keep a copy, as every removal did before", async () => {
      sharedWithAgilefant();
      openDialog();
      fireEvent.click(await screen.findByRole("button", { name: "Stop sharing with Agilefant" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove, they keep a copy" }));

      expect(await screen.findByText("Not shared with any organizations yet.")).toBeTruthy();
      expect(removals()).toEqual([["remove_tree_share_with_copy", { _share_id: "s1" }]]);
      expect(toast).toHaveBeenCalledWith({ title: "Share removed", description: "Agilefant now has its own copy of the tree." });
    });

    it("removes nothing when the question is cancelled", async () => {
      sharedWithAgilefant();
      openDialog();
      fireEvent.click(await screen.findByRole("button", { name: "Stop sharing with Agilefant" }));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(screen.queryByText("Stop sharing with Agilefant?")).toBeNull();
      expect(screen.getByRole("button", { name: "Stop sharing with Agilefant" })).toBeTruthy();
      expect(removals()).toEqual([]);
    });

    it("says so when the other side has removed it already, and shows the list as it is", async () => {
      let shared = true;
      answers({
        get_tree_shares: () => ({
          data: shared ? [{ share_id: "s1", org_id: AGILEFANT, org_name: "Agilefant" }] : [],
          error: null,
        }),
        remove_tree_share: () => {
          shared = false;
          return { data: null, error: { code: "P0002", message: "Share not found" } };
        },
      });
      openDialog();
      fireEvent.click(await screen.findByRole("button", { name: "Stop sharing with Agilefant" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove without a copy" }));

      await waitFor(() =>
        expect(toast).toHaveBeenCalledWith({
          title: "Already removed",
          description: "The tree is no longer shared with that organization.",
          variant: "destructive",
        }),
      );
      expect(await screen.findByText("Not shared with any organizations yet.")).toBeTruthy();
    });
  });
});

describe("the migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261219170000_share_trees_with_any_organization.sql"),
    "utf8",
  ).replace(/--[^\n]*/g, "");
  const share = sql.slice(sql.indexOf("FUNCTION public.share_tree_with_organization("), sql.indexOf("FUNCTION public.get_tree_shares("));

  it("finds the organisation by its slug, which the caller need not be a member of", () => {
    expect(share).toContain("FROM public.organizations o");
    expect(share).toContain("WHERE o.slug = lower(btrim(_organization_slug))");
    expect(share).toMatch(/SECURITY DEFINER\s+SET search_path TO 'public'/);
  });

  it("asks who may share before it looks the slug up, with the insert policy's rule", () => {
    const asked = share.indexOf("public.is_tree_admin(_caller, _tree_id)");
    expect(asked).toBeGreaterThan(0);
    expect(share).toContain("public.is_superuser(_caller)");
    expect(asked).toBeLessThan(share.indexOf("FROM public.organizations o"));
    // A caller the database cannot identify is refused, not waved past.
    expect(share).not.toMatch(/_caller\s+IS NOT NULL\s+AND\s+NOT/);
  });

  it("is for signed-in callers only", () => {
    expect(sql).not.toMatch(/TO anon/);
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.share_tree_with_organization(text, text) FROM PUBLIC, anon;");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.get_tree_shares(text) FROM PUBLIC, anon;");
  });

  it("lists shares by the select policy's rule", () => {
    const list = sql.slice(sql.indexOf("FUNCTION public.get_tree_shares("));
    expect(list).toContain("public.is_tree_owner_member(me.id, s.tree_id)");
    expect(list).toContain("public.is_member_of(me.id, s.organization_id)");
    expect(list).toContain("public.is_superuser(me.id)");
  });
});

/**
 * Removing from either side (20261220090000). Run against production in a
 * transaction that rolled back, 2026-12-20: receiving owners and admins removed
 * a share with and without a copy; plain members of either side, an unrelated
 * organisation's owner, an unknown caller, and a receiving admin trying another
 * receiver's share were refused, by the functions and the delete policy alike.
 */
describe("the removal migration", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/20261220090000_remove_shared_trees_from_either_side.sql"),
    "utf8",
  ).replace(/--[^\n]*/g, "");
  const body = (fn: string) => {
    const start = sql.indexOf(`FUNCTION public.${fn}(`);
    return sql.slice(start, sql.indexOf("$function$;", start));
  };
  const rule = body("can_remove_tree_share");
  const withCopy = body("remove_tree_share_with_copy");
  const withoutCopy = body("remove_tree_share");

  it("lets owners and admins of either organisation remove a share, and superusers", () => {
    expect(rule).toContain("public.is_tree_admin(me.id, _tree_id)");
    expect(rule).toContain("public.has_org_role(me.id, _organization_id, 'owner')");
    expect(rule).toContain("public.has_org_role(me.id, _organization_id, 'admin')");
    expect(rule).toContain("public.is_superuser(me.id)");
    // Only about the caller: nobody can ask it about someone else.
    expect(sql).toContain("FUNCTION public.can_remove_tree_share(_tree_id text, _organization_id uuid)");
    expect(rule).toContain("public.current_user_id()");
  });

  it("asks the same rule in both functions before anything is copied or deleted", () => {
    for (const fn of [withCopy, withoutCopy]) {
      const asked = fn.indexOf("public.can_remove_tree_share(_tree_id, _org_id)");
      expect(asked).toBeGreaterThan(0);
      expect(asked).toBeLessThan(fn.indexOf("DELETE FROM"));
      expect(fn).toMatch(/SECURITY DEFINER\s+SET search_path TO 'public'/);
      // Both sides removing it at once do not both go ahead.
      expect(fn).toMatch(/WHERE (s\.)?id = _share_id\s+FOR UPDATE/);
    }
    expect(withCopy.indexOf("public.can_remove_tree_share(_tree_id, _org_id)")).toBeLessThan(
      withCopy.indexOf("INSERT INTO backlog_trees"),
    );
  });

  it("and the delete policy asks it too, in place of the owner-only one", () => {
    expect(sql).toContain('DROP POLICY IF EXISTS "Owner org admins can delete shares" ON public.backlog_tree_shares;');
    expect(sql).toMatch(
      /FOR DELETE TO authenticated\s+USING \(public\.can_remove_tree_share\(tree_id, organization_id\)\);/,
    );
  });

  it("copies the tree for the organisation that loses it, or copies nothing", () => {
    expect(withCopy).toContain("_new_tree_id := _org_id::text || '::' || gen_random_uuid()::text;");
    expect(withCopy).toContain("INSERT INTO backlog_trees (id, name, organization_id, rank)");
    expect(withoutCopy).not.toContain("INSERT");
    expect(withoutCopy).toContain("DELETE FROM public.backlog_tree_shares WHERE id = _share_id;");
  });

  it("tells a share that is gone from one the caller may not remove", () => {
    for (const fn of [withCopy, withoutCopy]) {
      expect(fn).toContain("RAISE EXCEPTION 'Share not found' USING ERRCODE = 'P0002';");
      expect(fn).toMatch(/RAISE EXCEPTION 'Only an owner or admin of either organization can remove this share'\s+USING ERRCODE = '42501';/);
    }
  });

  it("is for signed-in callers only", () => {
    expect(sql).not.toMatch(/TO anon/);
    for (const signature of ["can_remove_tree_share(text, uuid)", "remove_tree_share(uuid)", "remove_tree_share_with_copy(uuid)"]) {
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon;`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${signature} TO authenticated, service_role;`);
    }
  });
});

describe("the copy keeps deadlines, dates and logged time", () => {
  // Line endings as git checks them out here, comments out.
  const read = (name: string) =>
    readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/--[^\n]*/g, "");
  const copyFunction = (sql: string) => {
    const start = sql.indexOf("FUNCTION public.remove_tree_share_with_copy(");
    return sql.slice(start, sql.indexOf("$function$;", start));
  };
  const sql = read("20261221110000_tree_copy_keeps_dates_and_time.sql");
  const now = copyFunction(sql);
  const before = copyFunction(read("20261220090000_remove_shared_trees_from_either_side.sql"));
  const flat = (text: string) => text.replace(/\s+/g, " ");

  it("keeps each item's deadline and its created, start and end dates", () => {
    expect(flat(now)).toContain("respawn_last_triggered_at, deadline, created_on, started_on, ended_on FROM work_items");
    expect(flat(now)).toContain(
      "respawn_last_triggered_at, deadline, created_on, started_on, ended_on) VALUES",
    );
    expect(flat(now)).toContain("_rec.respawn_last_triggered_at, _rec.deadline, _rec.created_on, _rec.started_on, _rec.ended_on );");
  });

  it("keeps each list's date switches, so the dates show where they showed", () => {
    expect(flat(now)).toContain("SELECT id, name, parent_id, rank, created_dates_enabled, start_end_dates_enabled FROM backlogs");
    expect(flat(now)).toContain(
      "INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id, created_dates_enabled, start_end_dates_enabled)",
    );
    expect(flat(now)).toContain("_org_id, _rec.created_dates_enabled, _rec.start_end_dates_enabled );");
  });

  it("moves the leaving organisation's own time to the copy, and copies nobody's", () => {
    const move = flat(now).match(/UPDATE time_entries te .*? END;/)?.[0] ?? "";
    expect(move).toContain("SET work_item_id = COALESCE((SELECT wm.new_id FROM _wi_id_map wm WHERE wm.old_id = te.work_item_id), te.work_item_id)");
    expect(move).toContain("backlog_id = COALESCE((SELECT bm.new_id FROM _backlog_id_map bm WHERE bm.old_id = te.backlog_id), te.backlog_id)");
    expect(move).toContain("tree_id = CASE WHEN te.tree_id = _tree_id THEN _new_tree_id ELSE te.tree_id END");
    // Its own entries only: others' are readable by their own members alone.
    expect(move).toContain("WHERE te.organization_id = _org_id");
    expect(now).not.toContain("INSERT INTO time_entries");
    // Before the share goes, after the items are copied and mapped.
    expect(now.indexOf("UPDATE time_entries te")).toBeGreaterThan(now.indexOf("INSERT INTO _wi_id_map"));
    expect(now.indexOf("UPDATE time_entries te")).toBeLessThan(now.indexOf("DELETE FROM backlog_tree_shares"));
  });

  it("leaves time on an item that another tree the organisation keeps still shows", () => {
    const move = flat(now).match(/UPDATE time_entries te .*? END;/)?.[0] ?? "";
    expect(move).toContain("FROM work_items w, jsonb_object_keys(w.backlog_assignments) k WHERE w.id = te.work_item_id AND k <> _tree_id");
    expect(move).toContain("EXISTS (SELECT 1 FROM backlog_trees bt WHERE bt.id = k AND bt.organization_id = _org_id)");
    expect(move).toContain("EXISTS (SELECT 1 FROM backlog_tree_shares s WHERE s.tree_id = k AND s.organization_id = _org_id)");
    // Time on a list or on the tree itself, with no item, moves with them.
    expect(move).toContain("ELSE te.backlog_id IN (SELECT old_id FROM _backlog_id_map) OR te.tree_id = _tree_id");
  });

  it("is the previous definition otherwise", () => {
    const undone = [
      ["SELECT id, name, parent_id, rank, created_dates_enabled, start_end_dates_enabled FROM", "SELECT id, name, parent_id, rank FROM"],
      ["organization_id, created_dates_enabled, start_end_dates_enabled)", "organization_id)"],
      ["_org_id, _rec.created_dates_enabled, _rec.start_end_dates_enabled );", "_org_id );"],
      ["respawn_last_triggered_at, deadline, created_on, started_on, ended_on FROM", "respawn_last_triggered_at FROM"],
      ["respawn_last_triggered_at, deadline, created_on, started_on, ended_on)", "respawn_last_triggered_at)"],
      ["_rec.respawn_last_triggered_at, _rec.deadline, _rec.created_on, _rec.started_on, _rec.ended_on );", "_rec.respawn_last_triggered_at );"],
    ].reduce((text, [added, was]) => text.replace(added, was), flat(now)).replace(/ UPDATE time_entries te .*? END; /, " ");
    expect(undone).toBe(flat(before));
    // Asked first, and locked, as before.
    expect(now.indexOf("public.can_remove_tree_share(_tree_id, _org_id)")).toBeLessThan(now.indexOf("INSERT INTO backlog_trees"));
    expect(now).toMatch(/WHERE id = _share_id\s+FOR UPDATE/);
  });

  it("is for signed-in callers only", () => {
    expect(sql).not.toMatch(/TO anon/);
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.remove_tree_share_with_copy(uuid) FROM PUBLIC, anon;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.remove_tree_share_with_copy(uuid) TO authenticated, service_role;");
  });
});

describe("the copy keeps ratings and links", () => {
  const read = (name: string) =>
    readFileSync(join(process.cwd(), "supabase/migrations", name), "utf8")
      .replace(/\r\n/g, "\n")
      .replace(/--[^\n]*/g, "");
  const copyFunction = (sql: string) => {
    const start = sql.indexOf("FUNCTION public.remove_tree_share_with_copy(");
    return sql.slice(start, sql.indexOf("$function$;", start));
  };
  const flat = (text: string) => text.replace(/\s+/g, " ");
  const sql = read("20261221113000_tree_copy_keeps_ratings_and_links.sql");
  const now = flat(copyFunction(sql));
  const before = flat(copyFunction(read("20261221110000_tree_copy_keeps_dates_and_time.sql")));
  const linkCopy =
    "INSERT INTO work_item_hyperlinks (work_item_id, url, alt_text, rank, organization_id, created_at) " +
    "SELECT wm.new_id, h.url, h.alt_text, h.rank, _org_id, h.created_at FROM work_item_hyperlinks h " +
    "JOIN _wi_id_map wm ON wm.old_id = h.work_item_id;";

  it("keeps each item's rating, and each list's ratings switch", () => {
    expect(now).toContain("deadline, created_on, started_on, ended_on, rating FROM work_items");
    expect(now).toContain("deadline, created_on, started_on, ended_on, rating) VALUES");
    expect(now).toContain("_rec.ended_on, _rec.rating );");
    expect(now).toContain("created_dates_enabled, start_end_dates_enabled, ratings_enabled FROM backlogs");
    expect(now).toContain("created_dates_enabled, start_end_dates_enabled, ratings_enabled) VALUES");
    expect(now).toContain("_rec.start_end_dates_enabled, _rec.ratings_enabled );");
  });

  it("copies every link of the copied items to the copy, a Jira issue's as a plain link", () => {
    expect(now).toContain(linkCopy);
    // Not the Jira marker: no Jira space syncs the copy.
    expect(now).not.toMatch(/INSERT INTO work_item_hyperlinks \([^)]*jira_issue_link/);
    expect(now.indexOf(linkCopy)).toBeGreaterThan(now.indexOf("INSERT INTO _wi_id_map"));
  });

  it("sends no message a row while it copies, and is heard again before the share goes", () => {
    const on = now.indexOf("PERFORM set_config('agilefant.quiet', 'on', true);");
    const off = now.indexOf("PERFORM set_config('agilefant.quiet', _was_quiet, true);");
    expect(now).toContain("_was_quiet := coalesce(current_setting('agilefant.quiet', true), '');");
    expect(on).toBeGreaterThan(now.indexOf("public.can_remove_tree_share(_tree_id, _org_id)"));
    expect(on).toBeLessThan(now.indexOf("INSERT INTO backlog_trees"));
    expect(off).toBeGreaterThan(now.indexOf(linkCopy));
    // The moved time and the share's removal are sent: the removal has each side reload.
    expect(off).toBeLessThan(now.indexOf("UPDATE time_entries te"));
    expect(off).toBeLessThan(now.indexOf("DELETE FROM backlog_tree_shares"));
  });

  it("is the previous definition otherwise", () => {
    const undone = [
      ["_rec record; _was_quiet text; BEGIN", "_rec record; BEGIN"],
      [" _was_quiet := coalesce(current_setting('agilefant.quiet', true), ''); PERFORM set_config('agilefant.quiet', 'on', true);", ""],
      ["start_end_dates_enabled, ratings_enabled FROM", "start_end_dates_enabled FROM"],
      ["start_end_dates_enabled, ratings_enabled)", "start_end_dates_enabled)"],
      ["_rec.start_end_dates_enabled, _rec.ratings_enabled );", "_rec.start_end_dates_enabled );"],
      ["ended_on, rating FROM", "ended_on FROM"],
      ["ended_on, rating)", "ended_on)"],
      ["_rec.ended_on, _rec.rating );", "_rec.ended_on );"],
      [` ${linkCopy} PERFORM set_config('agilefant.quiet', _was_quiet, true);`, ""],
    ].reduce((text, [added, was]) => text.replace(added, was), now);
    expect(undone).toBe(before);
  });

  it("is for signed-in callers only", () => {
    expect(sql).not.toMatch(/TO anon/);
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.remove_tree_share_with_copy(uuid) FROM PUBLIC, anon;");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.remove_tree_share_with_copy(uuid) TO authenticated, service_role;");
  });
});
