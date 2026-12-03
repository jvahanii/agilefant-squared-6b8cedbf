import { supabase } from "@/integrations/supabase/client";

/**
 * A second tree for someone who signs up to copy a list of job ads
 * (2026-12-03): the copied list holds the ads, this one the ones they act
 * on, moved along as their applications go. Its lists can be rated, like the
 * copy, so the ads keep their stars when they move here.
 */
export const APPLICATIONS = {
  tree: "Job applications",
  lists: ["Apply to these", "Applied, waiting", "Ongoing processes", "Rejected"],
} as const;

const shortId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);

/**
 * Makes the tree after the organisation's others, unless one of that name is
 * there already. Written in order and waited for, tree before lists, so the
 * lists never reach the database before their tree; the caller loads the
 * organisation afterwards. Returns the new tree's id, or null.
 */
export async function addApplicationsTree(orgId: string): Promise<string | null> {
  const { data: trees, error: readError } = await supabase
    .from("backlog_trees")
    .select("name, rank")
    .eq("organization_id", orgId);
  if (readError) throw new Error(readError.message);
  const rows = (trees ?? []) as { name: string; rank: number | null }[];
  if (rows.some((t) => t.name === APPLICATIONS.tree)) return null;
  const rank = rows.reduce((max, t) => Math.max(max, t.rank ?? 0), -1) + 1;

  const treeId = `${orgId}::bt-${shortId()}`;
  const { error: treeError } = await supabase
    .from("backlog_trees")
    .insert({ id: treeId, name: APPLICATIONS.tree, rank, organization_id: orgId } as never);
  if (treeError) throw new Error(treeError.message);

  const { error: listError } = await supabase.from("backlogs").insert(
    APPLICATIONS.lists.map((name, i) => ({
      id: `${orgId}::bl-${shortId()}`,
      name,
      parent_id: null,
      tree_id: treeId,
      rank: i,
      organization_id: orgId,
      ratings_enabled: true,
    })) as never,
  );
  if (listError) throw new Error(listError.message);
  return treeId;
}
