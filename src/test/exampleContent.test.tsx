/**
 * What a new account opens on (2026-12-23): example trees, lists and items,
 * unless it comes with content of its own. The getting-started steps count
 * what the person does, not the examples, which one button clears away.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";

const db = vi.hoisted(() => ({ inserts: [] as Array<{ table: string; rows: Array<Record<string, unknown>> }> }));
vi.mock("@/integrations/supabase/client", () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "range", "limit", "gte", "upsert", "update", "delete", "maybeSingle", "single"]) b[m] = () => b;
    b.insert = (rows: Array<Record<string, unknown>>) => {
      db.inserts.push({ table, rows });
      return b;
    };
    b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return b;
  };
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: (name: string) => Promise.resolve({ data: name === "create_organization_with_owner" ? "org" : null, error: null }),
      channel: () => channel,
      removeChannel: () => {},
      auth: { getSession: async () => ({ data: { session: null }, error: null }) },
    },
  };
});
const user = vi.hoisted(() => ({ id: "5a7e0000-0000-4000-8000-000000000001", email: "anna@example.com", user_metadata: { full_name: "Anna" } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user }) }));

import { WorkItemTreePanel } from "@/components/WorkItemTreePanel";
import Onboarding from "@/pages/Onboarding";
import { gettingStartedSteps } from "@/components/listPanel/startSteps";
import { starterShape } from "@/components/listPanel/startPresets";
import { exampleContent, onlyExamples, removableExamples, untouchedExampleTrees } from "@/store/exampleContent";
import { starterContent } from "@/store/starterContent";
import { scopeMockDataToOrganization } from "@/store/sync/writes";
import { useAppStore } from "@/store/appStore";
import { useOrgStore } from "@/store/orgStore";
import { rememberListToCopy } from "@/lib/listCopy";
import { saveTryList } from "@/lib/tryList";
import { toIsoDate } from "@/lib/deadlineFormat";
import type { WorkItem } from "@/types/models";

const ORG = "org";
const today = toIsoDate(new Date());

/** The examples as they come back from the database: scoped, and made today. */
function loaded() {
  const { workItems, backlogs, backlogTrees } = scopeMockDataToOrganization(ORG, structuredClone(exampleContent));
  const items = Object.fromEntries(Object.values(workItems).map((i) => [i.id, { ...i, organizationId: ORG, createdOn: today } as WorkItem]));
  return { workItems: items, backlogs, backlogTrees };
}
const named = (items: Record<string, WorkItem>, title: string) => Object.values(items).find((i) => i.title === title)!;

function seed(state: Record<string, unknown> = {}) {
  useOrgStore.setState({
    activeOrgId: ORG,
    roleOverride: null,
    memberships: [{ organization_id: ORG, organization_name: "Anna", organization_slug: "anna", role: "owner" }],
  });
  useAppStore.setState({
    organizationId: ORG, ...loaded(), selectedTreeId: null, selectedBacklogIds: [], selectedWorkItemIds: [],
    expandedWorkItems: new Set(), searchQuery: "", isLoading: false, workItemsLoading: false, workItemsRefreshing: false,
    loadingProgress: 100, undoStack: [], redoStack: [], changeLog: [], ...state,
  } as never);
}
const renderPanel = () =>
  render(
    <MemoryRouter>
      <TooltipProvider>
        <WorkItemTreePanel />
      </TooltipProvider>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  db.inserts.length = 0;
});

describe("the examples", () => {
  it("are two trees of two lists, each with something in it", () => {
    const { workItems, backlogs, backlogTrees } = exampleContent;
    const shape = Object.values(backlogTrees).map((t) => [t.name, t.rootBacklogIds.map((id) => backlogs[id].name)]);
    expect(shape).toEqual([
      ["My work", ["Now", "Later"]],
      ["Team", ["Backlog", "This sprint"]],
    ]);
    for (const list of Object.values(backlogs)) {
      expect(Object.values(workItems).some((i) => i.backlogAssignments[list.treeId] === list.id)).toBe(true);
    }
  });

  it("show nesting, the statuses and an item in two trees, each list ranked without ties", () => {
    const items = Object.values(exampleContent.workItems);
    expect(new Set(items.map((i) => i.status))).toEqual(new Set(["not_started", "in_progress", "done"]));
    expect(items.some((i) => i.childrenIds.length > 0)).toBe(true);
    expect(items.filter((i) => Object.keys(i.backlogAssignments).length === 2)).toHaveLength(1);
    const places = items.flatMap((i) => Object.entries(i.ranks).map(([list, rank]) => `${list} ${i.parentId} ${rank}`));
    expect(new Set(places).size).toBe(places.length);
    for (const i of items) expect(Object.keys(i.ranks).sort()).toEqual(Object.values(i.backlogAssignments).sort());
  });
});

describe("signing up", () => {
  const signUp = async () => {
    vi.spyOn(useOrgStore.getState(), "loadMemberships").mockResolvedValue(undefined);
    useOrgStore.setState({ unreachable: false, loadMemberships: vi.fn(async () => {}) });
    render(
      <MemoryRouter initialEntries={["/onboarding"]}>
        <Onboarding />
      </MemoryRouter>,
    );
    await waitFor(() => expect(useOrgStore.getState().loadMemberships).toHaveBeenCalled());
    const titles = (table: string, key: string) => db.inserts.filter((i) => i.table === table).flatMap((i) => i.rows.map((r) => r[key]));
    return { trees: titles("backlog_trees", "name"), items: titles("work_items", "title") };
  };

  it("on one's own gives the examples", async () => {
    const { trees, items } = await signUp();
    expect(trees).toEqual(["My work", "Team"]);
    expect(items).toEqual(Object.values(exampleContent.workItems).map((i) => i.title));
  });

  it("from a public list of job ads gives nothing beside the copy", async () => {
    rememberListToCopy("test-token-000000000000000000000");
    expect(await signUp()).toEqual({ trees: [], items: [] });
  });

  it("with a list from the try-out gives the empty lists it goes into", async () => {
    saveTryList([{ id: "1", title: "Mine", depth: 0, done: false }]);
    expect(await signUp()).toEqual({ trees: ["My work"], items: [] });
  });
});

describe("a new account's first screen", () => {
  it("opens the first list with its nested item unfolded", () => {
    seed();
    renderPanel();
    const { selectedBacklogIds, backlogs, expandedWorkItems, workItems } = useAppStore.getState();
    expect(selectedBacklogIds.map((id) => backlogs[id].name)).toEqual(["Now"]);
    expect(expandedWorkItems.has(named(workItems, "Plan the team workshop").id)).toBe(true);
    expect(screen.queryByText("Select a list to view work items")).toBeNull();
    expect(screen.getByText("0 of 3 done")).toBeTruthy();
  });

  it("leaves a list that is open alone, and an account with items of its own", () => {
    const { backlogs, backlogTrees, workItems } = loaded();
    const later = Object.values(backlogs).find((b) => b.name === "Later")!;
    seed({ selectedTreeId: later.treeId, selectedBacklogIds: [later.id] });
    const { unmount } = renderPanel();
    expect(useAppStore.getState().selectedBacklogIds).toEqual([later.id]);
    unmount();

    const own = { ...named(workItems, "Renew my passport"), id: `${ORG}::wi-own`, title: "Mine" };
    seed({ workItems: { ...workItems, [own.id]: own }, backlogs, backlogTrees });
    renderPanel();
    expect(useAppStore.getState().selectedBacklogIds).toEqual([]);
  });

  it("removes the examples at a click, as one undo step, and then asks for a first item", () => {
    seed();
    renderPanel();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "remove the examples" }));
    });
    const { workItems, backlogTrees, undoStack } = useAppStore.getState();
    expect(workItems).toEqual({});
    expect(Object.values(backlogTrees).map((t) => t.name)).toEqual(["My work", "Team"]);
    expect(undoStack).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Add your first item" })).toBeTruthy();
  });
});

describe("what counts as the person's own", () => {
  it("the steps tick off by what is done with the examples, not by their being there", () => {
    const { workItems } = loaded();
    const doneSteps = (items: Record<string, WorkItem>) => gettingStartedSteps(Object.values(items))!.filter((s) => s.done).map((s) => s.key);
    expect(doneSteps(workItems)).toEqual([]);
    const passport = named(workItems, "Renew my passport");
    const workshop = named(workItems, "Plan the team workshop");
    expect(doneSteps({ ...workItems, [passport.id]: { ...passport, status: "done" } })).toEqual(["done"]);
    expect(doneSteps({ ...workItems, [passport.id]: { ...passport, parentId: workshop.id } })).toEqual(["nest"]);
    const own = Object.fromEntries(["a", "b", "c"].map((id) => [id, { ...passport, id: `${ORG}::${id}`, title: id }]));
    expect(doneSteps({ ...workItems, ...own })).toEqual(["more"]);
  });

  it("an example renamed or described, and the parent of anything of one's own, are not removed", () => {
    const { workItems } = loaded();
    const all = Object.keys(workItems).length;
    expect(removableExamples(ORG, workItems)).toHaveLength(all);
    expect(onlyExamples(workItems)).toBe(true);
    const passport = named(workItems, "Renew my passport");
    const renamed = { ...workItems, [passport.id]: { ...passport, title: "Renew the car's papers" } };
    expect(removableExamples(ORG, renamed)).toHaveLength(all - 1);
    expect(onlyExamples(renamed)).toBe(false);
    const described = { ...workItems, [passport.id]: { ...passport, description: "By May" } };
    expect(removableExamples(ORG, described)).toHaveLength(all - 1);
    const workshop = named(workItems, "Plan the team workshop");
    const mine = { ...passport, id: `${ORG}::wi-own`, title: "Mine", parentId: workshop.id };
    const held = { ...workItems, [mine.id]: mine, [workshop.id]: { ...workshop, childrenIds: [...workshop.childrenIds, mine.id] } };
    expect(removableExamples(ORG, held)).not.toContain(workshop.id);
    expect(removableExamples(ORG, held)).toHaveLength(all - 1);
  });

  it("the example trees are known only while none is renamed, added or gone", () => {
    const { backlogs, backlogTrees } = loaded();
    const ids = Object.keys(backlogTrees);
    expect(untouchedExampleTrees(backlogTrees, backlogs)).toEqual(ids);
    expect(untouchedExampleTrees({ ...backlogTrees, [ids[1]]: { ...backlogTrees[ids[1]], name: "Us" } }, backlogs)).toEqual([]);
    expect(untouchedExampleTrees({ [ids[0]]: backlogTrees[ids[0]] }, backlogs)).toEqual([]);
    const bare = scopeMockDataToOrganization(ORG, structuredClone(starterContent));
    expect(untouchedExampleTrees(bare.backlogTrees, bare.backlogs)).toEqual([]);
    expect(starterShape(bare.backlogTrees, bare.backlogs)).not.toBeNull();
  });
});
