import { supabase } from "@/integrations/supabase/client";
import type { ListInTree } from "@/lib/autoPlace";

/** A job to write an application for: the item it is filed as, and its ad. */
export interface JobToApplyFor {
  workItemId: string;
  url: string;
  title: string;
}

/**
 * Queue an application for each of these jobs, just put in `list`. A program
 * on the superuser's own computer takes them from there, the best rated first
 * (claim_application_run); a job moved off the list before its turn is not
 * written. A job queued before, whatever came of it, is left as it is.
 *
 * Returns how many were new to the queue. Throws when they could not be saved.
 */
export async function queueApplications(
  organizationId: string,
  list: ListInTree,
  jobs: JobToApplyFor[],
): Promise<number> {
  if (jobs.length === 0) return 0;
  const { data, error } = await supabase
    .from("application_runs")
    .upsert(
      jobs.map((job) => ({
        organization_id: organizationId,
        work_item_id: job.workItemId,
        tree_id: list.treeId,
        backlog_id: list.backlogId,
        url: job.url,
        title: job.title.slice(0, 500),
      })),
      { onConflict: "organization_id,url", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}

/** What came of queueing, as a sentence for a message. */
export function queuedLine(queued: number, asked: number): string {
  const before = asked - queued;
  const already = before > 0 ? `${before} already queued earlier` : "";
  if (queued === 0) return `No new applications to write: ${already}.`;
  return `${queued} application${queued === 1 ? "" : "s"} queued to be written${already ? `, ${already}` : ""}.`;
}
