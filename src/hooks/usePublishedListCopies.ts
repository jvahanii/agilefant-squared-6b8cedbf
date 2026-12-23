import { useEffect } from "react";
import { toast } from "@/hooks/use-toast";
import { ALREADY_HERE, claimSync, copyPublishedList, fillCopies, takeListToCopy, useCopiedListsStore, useListCopyStore } from "@/lib/listCopy";
import { useAppStore } from "@/store/appStore";
import { useOrgSettingsStore } from "@/store/orgSettingsStore";
import { useListSortStore } from "@/store/listSortStore";
import { starterShape } from "@/components/listPanel/startPresets";
import { addApplicationsTree } from "@/lib/jobApplicationsTree";
import { starterContent } from "@/store/starterContent";
import { onlyExamples, untouchedExampleTrees } from "@/store/exampleContent";
import { resetOrgData } from "@/store/supabaseSync";
import { supabase } from "@/integrations/supabase/client";

/**
 * The starting trees of an account that has nothing else: the empty one
 * (startPresets.ts) or the examples (exampleContent.ts), under the names they
 * were given. Someone who signed up to copy a list came for that list, and an
 * empty "My work" beside it only asks what it is for (2026-11-24).
 */
function untouchedStart(): string[] {
  const { workItems, backlogTrees, backlogs } = useAppStore.getState();
  if (!onlyExamples(workItems)) return [];
  const starter = starterShape(backlogTrees, backlogs);
  return starter ? [starter.treeId] : untouchedExampleTrees(backlogTrees, backlogs);
}

/**
 * Removes those trees once the copy is open, if they still hold nothing but
 * examples: taken off the undo stack too, since nobody removed them by hand.
 */
function dropStart(treeIds: string[]) {
  if (treeIds.length === 0) return;
  const { undoStack, workItems } = useAppStore.getState();
  for (const treeId of treeIds) {
    if (!useAppStore.getState().backlogTrees[treeId]) continue;
    const inTree = Object.entries(workItems).filter(([, wi]) => wi.backlogAssignments[treeId]);
    if (!onlyExamples(Object.fromEntries(inTree))) continue;
    useAppStore.getState().deleteBacklogTree(treeId);
  }
  useAppStore.setState({ undoStack });
}

/**
 * An account made to copy a list starts without the starter (Onboarding.tsx).
 * When the copy is refused it would have nothing at all, so it gets the
 * starter then, as every other account does. Asked of the database, not the
 * store, since resetOrgData clears the organisation before it writes: only
 * one with no trees and no items is given it.
 */
async function starterIfBare(orgId: string) {
  const count = async (table: "backlog_trees" | "work_items") => {
    const { count: n, error } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("organization_id", orgId);
    if (error) throw new Error(error.message);
    return n ?? 0;
  };
  const [trees, items] = await Promise.all([count("backlog_trees"), count("work_items")]);
  if (trees > 0 || items > 0) return;
  await resetOrgData(orgId, structuredClone(starterContent));
  await useAppStore.getState().loadFromSupabase();
}

/** Opens a list once the reload has brought it in, then does what follows. */
function openWhenLoaded(backlogId: string, treeId: string, then?: () => void) {
  // Once only: what it does changes the store, which calls it again.
  let opened = false;
  const open = () => {
    if (opened) return true;
    const state = useAppStore.getState();
    if (!state.backlogs[backlogId]) return false;
    opened = true;
    state.selectBacklog(backlogId, treeId);
    then?.();
    return true;
  };
  if (open()) return;
  const stop = useAppStore.subscribe(() => {
    if (open()) stop();
  });
  setTimeout(stop, 60_000);
}

const ads = (n: number) => `${n} ${n === 1 ? "ad" : "ads"}`;

/**
 * Copies of public lists, in the signed-in app (see lib/listCopy.ts): makes
 * the copy a visitor asked for on a public page, and once an hour asks for the
 * organisation's copies' new items. The server adds those by itself too, so
 * here that mostly tells it the account is in use (which also decides whether
 * it gets a nightly backup), and catches up a copy the server had paused
 * because nobody had opened or changed the account for 7 days.
 */
export function usePublishedListCopies(orgId: string | null, loaded: boolean): void {
  useEffect(() => {
    if (!orgId || !loaded) return;
    let cancelled = false;

    const token = takeListToCopy();
    if (token) {
      useListCopyStore.setState({ copying: true });
      const opened = () => useListCopyStore.setState({ copying: false });
      // Looked at before the copy arrives, which makes a second tree.
      const start = untouchedStart();
      // A new account: nothing of its own yet, so it came for the ads.
      const fresh = onlyExamples(useAppStore.getState().workItems);
      // What follows the copy runs to the end even if this effect has re-run
      // or the page has gone meanwhile. The request is taken, so nothing
      // would do it again: a new account's loading state flips while a long
      // list is copied, and on 2026-12-17 one was left with its empty starter
      // and no applications tree. Every step acts on this organisation's own
      // ids, so with another organisation on screen opening the list and
      // removing the starter find nothing to act on.
      let copied = false;
      copyPublishedList(token, orgId)
        .then(async (res) => {
          copied = true;
          // The note above a copied list (listPanel/CopiedListNote.tsx) asks again.
          useCopiedListsStore.getState().invalidate();
          let added = res.added;
          // A new copy opens soonest deadline first, best rated first within
          // a day (2026-12-11): the order a job search reads it in. Rank is
          // the public list's order, newest ads on top. A view sort, kept in
          // this browser, and changed back from the sort button like any.
          if (!res.existing) useListSortStore.getState().setMode(res.backlogId, "deadline-rating");
          // Beside the ads, a tree for the applications (lib/jobApplicationsTree.ts).
          // Without it the copy still stands, so a failure is only logged.
          if (fresh && !res.existing) {
            await addApplicationsTree(orgId).catch((e: Error) => console.error("addApplicationsTree:", e.message));
          }
          // The list opens with its first batch; the rest follow behind it,
          // so a new account lands in the list rather than in an empty one.
          // The copy switches ratings on, and deadlines and created dates where
          // the public page shows them (migration 20261219180000), so the
          // settings are read again with the items.
          await Promise.all([useAppStore.getState().loadFromSupabase(), useOrgSettingsStore.getState().loadSettings(orgId)]);
          openWhenLoaded(res.backlogId, res.treeId, res.existing ? undefined : () => dropStart(start.filter((id) => id !== res.treeId)));
          opened();
          if (res.more) {
            toast({ title: "Copying the list…", description: `The first ${ads(added)} are here; the rest follow in a moment.` });
            const rest = await fillCopies(orgId);
            added += rest;
            if (rest > 0) await useAppStore.getState().loadFromSupabase();
          }
          toast({
            title: res.existing ? "You already have this list" : "The list is in your account",
            description: res.existing
              ? added > 0
                ? `${ads(added)} added since you copied it.`
                : "New ads are added at the top within an hour of being published."
              : `${ads(added)} copied. New ads are added at the top within an hour of being published, and ads whose deadline passes move to Deadline passed beside it.`,
          });
        })
        .catch((e: Error) => {
          opened();
          if (!copied) void starterIfBare(orgId).catch((err: Error) => console.error("starterIfBare:", err.message));
          toast(
            e.message === ALREADY_HERE
              ? { title: ALREADY_HERE, description: "Its ads are here already: there is nothing to copy." }
              : { title: "The list could not be copied", description: e.message, variant: "destructive" },
          );
        });
    } else if (!useListCopyStore.getState().copying && claimSync(orgId)) {
      // Not while a copy is being made: it fetches its own new items.
      fillCopies(orgId)
        .then(async (added) => {
          if (cancelled || added === 0) return;
          useCopiedListsStore.getState().invalidate();
          await useAppStore.getState().loadFromSupabase();
          toast({ title: `${ads(added)} added to your copied lists` });
        })
        .catch(() => {
          // Asked again within the hour by the next load; nothing to tell.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [orgId, loaded]);
}
