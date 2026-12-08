import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useOrgStore } from "@/store/orgStore";
import { useCopiedListsStore } from "@/lib/listCopy";
import { APPLICATIONS } from "@/lib/jobApplicationsTree";

/**
 * A note above a list copied from a public list (2026-12-08): where the list
 * comes from, that its new ads keep arriving at the top, and that the copy
 * never takes anything away or changes it, so the ads are the person's to
 * move, mirror, edit or delete. People copied the list for a job search, and
 * before this nothing in their account said how the copy behaves.
 *
 * Its × hides it for that list in this browser; the user guide says the same.
 */
export const HIDDEN_NOTES_KEY = "agilefant.copiedListNote.hidden";

function hiddenLists(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(HIDDEN_NOTES_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function rememberHidden(listId: string): void {
  try {
    localStorage.setItem(HIDDEN_NOTES_KEY, JSON.stringify([...new Set([...hiddenLists(), listId])]));
  } catch {
    // Private windows: the note comes back next time, which does no harm.
  }
}

/** "today at 10:07", or "on 8 Dec". */
export function arrivedWhen(iso: string, now = new Date()): string {
  const at = new Date(iso);
  return at.toDateString() === now.toDateString()
    ? `today at ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
    : `on ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export function CopiedListNote({ listId }: { listId: string }) {
  const orgId = useOrgStore((s) => s.activeOrgId);
  const loadedFor = useCopiedListsStore((s) => s.orgId);
  const stale = useCopiedListsStore((s) => s.stale);
  const load = useCopiedListsStore((s) => s.load);
  const copy = useCopiedListsStore((s) => (s.orgId === orgId ? s.byList[listId] : undefined));
  const trees = useAppStore((s) => s.backlogTrees);
  const lists = useAppStore((s) => s.backlogs);
  const selectBacklog = useAppStore((s) => s.selectBacklog);
  const [hidden, setHidden] = useState(hiddenLists);

  useEffect(() => {
    if (orgId && (loadedFor !== orgId || stale)) void load(orgId);
  }, [orgId, loadedFor, stale, load]);

  // The tree for applications a new account gets beside its copy
  // (lib/jobApplicationsTree.ts), opened at its first list.
  const myJobs = useMemo(() => {
    const tree = Object.values(trees).find((t) => t.name === APPLICATIONS.tree);
    const first = tree?.rootBacklogIds
      .map((id) => lists[id])
      .filter((l) => l !== undefined)
      .sort((a, b) => a.rank - b.rank)[0];
    return tree && first ? { treeId: tree.id, listId: first.id } : null;
  }, [trees, lists]);

  if (!copy || hidden.includes(listId)) return null;

  const hide = () => {
    rememberHidden(listId);
    setHidden((h) => [...h, listId]);
  };

  return (
    <aside
      aria-label="About this copied list"
      className="relative mx-1 mt-1 shrink-0 rounded-md border border-primary/30 bg-primary/5 py-2 pl-3 pr-9 text-xs leading-relaxed text-muted-foreground md:mx-2"
    >
      <p>
        Copied from{" "}
        <a
          href={`/p/${copy.token}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline-offset-2 hover:underline"
        >
          the public job list
        </a>
        . New ads are added at the top within an hour of appearing there
        {copy.lastReceivedAt ? `; the latest came ${arrivedWhen(copy.lastReceivedAt)}` : ""}. Nothing here is ever
        removed or changed by the copy, so move, mirror, edit or delete ads freely.{" "}
        {myJobs ? (
          <>
            Move the ones you're into to{" "}
            <button
              type="button"
              onClick={() => selectBacklog(myJobs.listId, myJobs.treeId)}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {APPLICATIONS.tree}
            </button>{" "}
            as your applications go.
          </>
        ) : (
          "Move the ones you're into to lists of your own."
        )}
      </p>
      <button
        type="button"
        onClick={hide}
        aria-label="Hide this note"
        className="absolute right-1.5 top-1.5 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </aside>
  );
}
