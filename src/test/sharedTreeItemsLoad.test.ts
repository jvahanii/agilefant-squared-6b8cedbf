/**
 * Items another organisation owns in this organisation's trees — a tree it
 * shared — come from shared_work_items(), with their ranks, which are kept
 * under the organisation that owns them.
 *
 * On 2026-12-19 another organisation shared a tree with "Agilefant", and
 * Agilefant's job ads were moved into it. The sharing organisation's lists
 * stayed empty: the load read all 7,580 of Agilefant's items to keep the
 * twelve in its tree, and that ran past the statement timeout.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const reads: string[] = [];

vi.mock("@/integrations/supabase/client", () => {
  const rows = (name: string, filters: string[]): unknown[] => {
    if (name === "backlog_tree_shares") {
      // Shared with us: none. Ours, shared with a partner: one.
      return filters.includes("in") ? [{ organization_id: "P", tree_id: "A::tree" }] : [];
    }
    if (name === "backlog_trees") return [{ id: "A::tree", name: "Jobs", rank: 0, organization_id: "A" }];
    if (name === "backlogs") return [{ id: "A::applied", name: "Applied", parent_id: null, tree_id: "A::tree", rank: 0 }];
    if (name === "shared_work_items") {
      return [
        {
          id: "P::wi-1", title: "An ad of the partner's", status: "pending", parent_id: null,
          backlog_assignments: { "A::tree": "A::applied" }, organization_id: "P", rank: 0,
        },
      ];
    }
    if (name === "shared_work_item_ranks") {
      return [
        { board: false, work_item_id: "P::wi-1", backlog_id: "A::applied", rank: 5 },
        { board: true, work_item_id: "P::wi-1", backlog_id: "A::applied", rank: 2.5 },
      ];
    }
    return [];
  };
  const builder = (name: string) => {
    const filters: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {};
    for (const m of ["select", "eq", "in", "order", "range", "limit", "gte"]) {
      b[m] = () => {
        filters.push(m);
        return b;
      };
    }
    b.then = (ok: (v: unknown) => unknown) => {
      reads.push(name);
      return Promise.resolve({ data: rows(name, filters), error: null }).then(ok);
    };
    return b;
  };
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: (name: string) => builder(name),
    },
  };
});

vi.mock("@/store/rowMirror", () => ({
  loadOrgRows: vi.fn().mockResolvedValue({ items: [], ranks: { backlog: {}, board: {} }, hyperlinks: [] }),
}));

import { loadFromSupabase, forgetOutgoingShares } from "@/store/supabaseSync";

beforeEach(() => {
  reads.length = 0;
  forgetOutgoingShares();
});

describe("a partner's items in a shared tree", () => {
  it("come from the database picked by tree, with their list and board ranks", async () => {
    const data = await loadFromSupabase("A");
    const item = data.workItems["P::wi-1"];
    expect(item).toBeDefined();
    expect(item.organizationId).toBe("P");
    expect(item.backlogAssignments).toEqual({ "A::tree": "A::applied" });
    expect(item.ranks).toEqual({ "A::applied": 5 });
    expect(item.boardRanks).toEqual({ "A::applied": 2.5 });
    expect(reads).toContain("shared_work_items");
    // Not all of the partner's items, to keep a few.
    expect(reads).not.toContain("work_items");
  });
});
