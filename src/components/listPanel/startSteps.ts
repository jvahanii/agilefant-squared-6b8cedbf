import { toIsoDate } from "@/lib/deadlineFormat";
import type { Backlog, BacklogTree, WorkItem } from "@/types/models";
import { APPLICATIONS } from "@/lib/jobApplicationsTree";
import { exampleOf } from "@/store/exampleContent";

/** How long after its first item an organisation still counts as new. */
export const NEW_ORG_DAYS = 14;

/** The steps of a new organisation of one's own. */
export type GeneralStepKey = "more" | "nest" | "done";
/** The steps of an account made to copy the job ads: find, rate, pick, move along. */
export type JobStepKey = "find" | "rate" | "pick" | "advance";
export type StepKey = GeneralStepKey | JobStepKey;
export interface Step {
  key: StepKey;
  done: boolean;
}

/**
 * The tree for applications that an account made from the public job list
 * gets beside its copy (lib/jobApplicationsTree.ts), and its lists in order:
 * the first takes the ads picked out, the rest follow an application along.
 * Found by its name, as the note above the copied list finds it. Null in an
 * organisation without it.
 */
export interface JobsTree {
  treeId: string;
  /** Its top-level lists, first to last. */
  lists: Backlog[];
}

export function findJobsTree(trees: Record<string, BacklogTree>, backlogs: Record<string, Backlog>): JobsTree | null {
  const tree = Object.values(trees).find((t) => t.name === APPLICATIONS.tree);
  if (!tree) return null;
  const lists = tree.rootBacklogIds
    .map((id) => backlogs[id])
    .filter((l): l is Backlog => l !== undefined)
    .sort((a, b) => a.rank - b.rank);
  return lists.length > 0 ? { treeId: tree.id, lists } : null;
}

/** An item found old enough to say the organisation is not new. */
let settledBy: string | null = null;

/**
 * The getting-started steps and whether each is done, read from the items
 * themselves so they tick off wherever the person does them. Null for an
 * organisation with no items (the first-item prompt is showing) or one that
 * is not new: an item older than NEW_ORG_DAYS, or of unknown age, means it
 * has been in use for a while.
 *
 * With a jobs tree (an account made from the public job list) the steps are
 * a job search's instead: find ads worth a look, rate them, move the best to
 * the tree's first list, and on through its others as applications go
 * (2026-12-11). Finding is seen in what follows it, a rating or a move.
 *
 * The examples a new account opens on (exampleContent.ts) tick nothing off by
 * being there, only by what the person does with them.
 *
 * Asked at every change to any item. For an organisation in use one old item
 * settles it, so the one found last time is looked up first: going through
 * thousands of items took a few milliseconds of every key press.
 */
export function gettingStartedSteps(
  items: WorkItem[] | Record<string, WorkItem>,
  today: Date = new Date(),
  jobs: JobsTree | null = null,
): Step[] | null {
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - NEW_ORG_DAYS);
  const oldest = toIsoDate(cutoff);
  const isOld = (i: WorkItem) => !i.createdOn || i.createdOn < oldest;
  if (!Array.isArray(items) && settledBy !== null) {
    const known = items[settledBy];
    if (known && isOld(known)) return null;
  }
  const all = Array.isArray(items) ? items : Object.values(items);
  let own = 0;
  let nested = false;
  let done = false;
  let rated = false;
  let picked = false;
  let advanced = false;
  const firstJobList = jobs?.lists[0].id;
  for (const i of all) {
    if (isOld(i)) {
      settledBy = i.id;
      return null;
    }
    const example = exampleOf(i.id);
    if (!example || i.title !== example.title) own++;
    nested ||= !!i.parentId && !(example?.parentId && i.parentId.endsWith(`::${example.parentId}`));
    done ||= i.status === "done" && example?.status !== "done";
    if (jobs) {
      rated ||= (i.rating ?? 0) > 0;
      const list = i.backlogAssignments[jobs.treeId];
      picked ||= list !== undefined;
      advanced ||= list !== undefined && list !== firstJobList;
    }
  }
  if (all.length === 0) return null;
  if (jobs) {
    return [
      { key: "find", done: rated || picked },
      { key: "rate", done: rated },
      { key: "pick", done: picked },
      // Only where there is a list to move on to.
      ...(jobs.lists.length > 1 ? [{ key: "advance" as const, done: advanced }] : []),
    ];
  }
  return [
    { key: "more", done: own >= 3 },
    { key: "nest", done: nested },
    { key: "done", done },
  ];
}

const closedKey = (orgId: string) => `agilefant.gettingStarted.closed.${orgId}`;

/** Whether this browser closed the steps for this organisation. */
export function stepsClosed(orgId: string): boolean {
  try {
    return localStorage.getItem(closedKey(orgId)) === "1";
  } catch {
    return false;
  }
}

export function closeSteps(orgId: string): void {
  try {
    localStorage.setItem(closedKey(orgId), "1");
  } catch {
    // Private windows can refuse storage; the steps then close for this visit only.
  }
}
