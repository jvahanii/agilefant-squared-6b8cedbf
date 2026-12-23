import type { Backlog, BacklogTree, WorkItem, WorkItemStatus } from "@/types/models";
import type { MockDataSnapshot } from "./sync/writes";

/**
 * What a new account opens on (2026-12-23): a tree of one's own and a team's,
 * with a few items to look at and play with. Between 2026-11-16 and then it
 * was one tree with two empty lists (starterContent.ts), which showed nothing
 * of what the lists are for.
 *
 * The examples use only what every organisation has from the start: lists,
 * nesting, statuses, and one item in two trees at once. A deadline or a board
 * would need its switch turned on first.
 *
 * Not given to an account that comes with content of its own: a copied list
 * of job ads, a list from the try-out, or an invite (pages/Onboarding.tsx).
 */
type Spec = { title: string; status?: WorkItemStatus; children?: Spec[] };
type TreeSpec = { id: string; name: string; lists: Array<{ id: string; name: string; items: Spec[] }> };

const MY_WORK = "bt-5a7e0000";
const TEAM = "bt-5a7e0010";
const SPRINT = "bl-5a7e0012";
const DEMO = "Prepare the customer demo";

const TREES: TreeSpec[] = [
  {
    // The ids and names of starterContent.ts.
    id: MY_WORK,
    name: "My work",
    lists: [
      {
        id: "bl-5a7e0001",
        name: "Now",
        items: [
          {
            title: "Plan the team workshop",
            status: "in_progress",
            children: [
              { title: "Book a room", status: "done" },
              { title: "Draft the agenda" },
              { title: "Send the invitations" },
            ],
          },
          { title: DEMO },
          { title: "Renew my passport" },
        ],
      },
      {
        id: "bl-5a7e0002",
        name: "Later",
        items: [{ title: "Take a course in public speaking" }, { title: "Tidy up the shared folders" }],
      },
    ],
  },
  {
    id: TEAM,
    name: "Team",
    lists: [
      {
        id: "bl-5a7e0011",
        name: "Backlog",
        items: [
          { title: "Ask customers what they miss" },
          {
            title: "Make a checklist for new hires",
            children: [{ title: "Laptop and accounts" }, { title: "A buddy for the first week" }],
          },
        ],
      },
      {
        id: SPRINT,
        name: "This sprint",
        items: [{ title: "Fix the sign-in error", status: "in_progress" }, { title: "Write the release notes" }],
      },
    ],
  },
];

function build(): MockDataSnapshot {
  const workItems: Record<string, WorkItem> = {};
  const backlogs: Record<string, Backlog> = {};
  const backlogTrees: Record<string, BacklogTree> = {};
  let n = 0;
  TREES.forEach((tree, treeRank) => {
    backlogTrees[tree.id] = { id: tree.id, name: tree.name, rank: treeRank, rootBacklogIds: tree.lists.map((l) => l.id) };
    tree.lists.forEach((list, listRank) => {
      backlogs[list.id] = { id: list.id, name: list.name, parentId: null, childrenIds: [], treeId: tree.id, rank: listRank };
      const add = (specs: Spec[], parentId: string | null): string[] =>
        specs.map((spec, rank) => {
          const id = `wi-5a7e${String(++n).padStart(4, "0")}`;
          workItems[id] = {
            id,
            title: spec.title,
            status: spec.status ?? "not_started",
            parentId,
            childrenIds: [],
            backlogAssignments: { [tree.id]: list.id },
            ranks: { [list.id]: rank },
          };
          workItems[id].childrenIds = add(spec.children ?? [], id);
          return id;
        });
      add(list.items, null);
    });
  });
  // One item in both trees: on one's own list and in the team's sprint, last.
  const demo = Object.values(workItems).find((i) => i.title === DEMO)!;
  demo.backlogAssignments[TEAM] = SPRINT;
  demo.ranks[SPRINT] = TREES[1].lists[1].items.length;
  return { workItems, backlogs, backlogTrees };
}

export const exampleContent: MockDataSnapshot = build();

/** Ids are the organisation's id, "::" and the id above (scopeMockDataToOrganization). */
const ownId = (id: string) => id.slice(id.lastIndexOf(":") + 1);

/** The example this item started as, or undefined for any other item. */
export const exampleOf = (itemId: string): WorkItem | undefined => exampleContent.workItems[ownId(itemId)];

/** An example the person has not made their own by naming or describing it. */
function stillExample(item: WorkItem): boolean {
  const example = exampleOf(item.id);
  return !!example && item.title === example.title && !item.description;
}

/**
 * The examples that can be cleared away: those still as named here, without
 * any that has something of the person's own under it, which would go too.
 * Looked up one by one, never through every item.
 */
export function removableExamples(orgId: string, items: Record<string, WorkItem>): string[] {
  const holdsOwn = (item: WorkItem): boolean =>
    !stillExample(item) || item.childrenIds.some((id) => items[id] && holdsOwn(items[id]));
  return Object.keys(exampleContent.workItems)
    .map((id) => `${orgId}::${id}`)
    .filter((id) => items[id] && !holdsOwn(items[id]));
}

/** Whether nothing in the organisation is the person's own yet: no items, or only examples. */
export function onlyExamples(items: Record<string, WorkItem>): boolean {
  for (const id in items) if (!stillExample(items[id])) return false;
  return true;
}

/** The example trees, if the organisation has exactly those with their lists, none renamed; otherwise none. */
export function untouchedExampleTrees(trees: Record<string, BacklogTree>, backlogs: Record<string, Backlog>): string[] {
  const same = <T extends { id: string; name: string }>(have: Record<string, T>, start: Record<string, T>) => {
    const all = Object.values(have);
    return all.length === Object.keys(start).length && all.every((x) => start[ownId(x.id)]?.name === x.name);
  };
  return same(trees, exampleContent.backlogTrees) && same(backlogs, exampleContent.backlogs) ? Object.keys(trees) : [];
}
