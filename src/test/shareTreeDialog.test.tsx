/**
 * Sharing a tree with another organisation (2026-12-19; migration
 * 20261219170000). The dialog used to look the organisation up itself, in
 * organizations, which shows a person only the organisations they belong to:
 * the owner of "Ella Vähäniitty" typed "agilefant" and was told there was no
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

import { ShareTreeDialog } from "@/components/ShareTreeDialog";

const TREE = "ella-org::bt-f6e09d2d";

function answers(map: Record<string, (args: Record<string, unknown>) => unknown>) {
  rpc.mockImplementation((name: string, args: Record<string, unknown>) =>
    Promise.resolve(name in map ? map[name](args) : { data: null, error: null }),
  );
}

function openDialog() {
  render(<ShareTreeDialog treeId={TREE} treeName="ellan duunit" open onOpenChange={() => {}} />);
}

async function share(slug: string) {
  fireEvent.change(await screen.findByLabelText("Organization slug"), { target: { value: slug } });
  fireEvent.click(screen.getByRole("button", { name: /Share/ }));
}

beforeEach(() => {
  rpc.mockReset();
  toast.mockReset();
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
