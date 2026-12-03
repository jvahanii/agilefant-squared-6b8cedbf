/**
 * The applications tree a new account gets beside its copy of a list of job
 * ads (2026-12-03): written tree first, its four lists rated.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const written: { table: string; rows: unknown }[] = [];
let trees: { name: string; rank: number | null }[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ eq: async () => ({ data: trees, error: null }) }),
      insert: async (rows: unknown) => {
        written.push({ table, rows });
        return { error: null };
      },
    }),
  },
}));

import { addApplicationsTree, APPLICATIONS } from "@/lib/jobApplicationsTree";

const ORG = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  written.length = 0;
  trees = [];
});

describe("the applications tree", () => {
  it("comes after the other trees, with its four lists in order, all rated", async () => {
    trees = [{ name: "My work", rank: 0 }, { name: "Job ads", rank: 1 }];
    const treeId = await addApplicationsTree(ORG);
    expect(treeId).toMatch(new RegExp(`^${ORG}::bt-[0-9a-f]{8}$`));
    expect(written.map((w) => w.table)).toEqual(["backlog_trees", "backlogs"]);
    expect(written[0].rows).toEqual({ id: treeId, name: "Job applications", rank: 2, organization_id: ORG });
    const lists = written[1].rows as { name: string; rank: number; tree_id: string; ratings_enabled: boolean; parent_id: null; id: string }[];
    expect(lists.map((l) => l.name)).toEqual(["Apply to these", "Applied, waiting", "Ongoing processes", "Rejected"]);
    expect(lists.map((l) => l.rank)).toEqual([0, 1, 2, 3]);
    expect(lists.every((l) => l.tree_id === treeId && l.ratings_enabled && l.parent_id === null)).toBe(true);
    expect(new Set(lists.map((l) => l.id)).size).toBe(4);
    expect(APPLICATIONS.lists).toHaveLength(4);
  });

  it("is not made twice", async () => {
    trees = [{ name: "Job applications", rank: 0 }];
    expect(await addApplicationsTree(ORG)).toBeNull();
    expect(written).toEqual([]);
  });
});
