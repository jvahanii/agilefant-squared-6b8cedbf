/**
 * What the picker does with the rows chosen: import them, mark the mail they
 * came from read, and — for a job search — put the list in order, mirror the
 * rows switched on, and check the ads already there for closed ones.
 *
 * Each flow reports by toast and returns whether it finished, so the picker
 * can close; none of them throws.
 */
import { useAppStore } from "@/store/appStore";
import { useOrgSettingsStore } from "@/store/orgSettingsStore";
import { currentListSortContext } from "@/store/listSortStore";
import { closedCheckMessage, linkedItemsIn, useClosedPostingsStore } from "@/store/closedPostingsStore";
import { toast } from "@/hooks/use-toast";
import { declinedSummary, distinctJobs, isCareerPageRow, rowKey, type PreviewLink } from "@/lib/gmailPreview";
import { explainGmailError } from "@/lib/gmailOAuth";
import { callGmail, type ImportMode, type RunnableSearch } from "@/lib/gmailConnector";
import { AUTO_PLACE_TOAST_MS, countOpenAds, hasClosingDate, importListOrder, type ListInTree } from "@/lib/autoPlace";
import { sortTopLevel } from "@/lib/listSort";
import { topLevelItems } from "@/lib/workItemRows";
import { listNameUpdates, treeNameUpdates } from "@/lib/treeNameCount";
import { waitForItems } from "@/lib/waitForItems";
import { queueApplications, queuedLine } from "@/lib/applicationQueue";
import { tidyOpenJobs } from "./tidyOpenJobs";

/** The search being imported from, and by whom. */
export interface ImportContext {
  search: RunnableSearch;
  mode: ImportMode;
  organizationId: string;
  /** The closed-ads check after an import is a superuser's tool. */
  canCheckClosed: boolean;
}

function importInto(ctx: ImportContext, backlogId: string, links: PreviewLink[]) {
  return callGmail<{
    created: number;
    skipped: number;
    collapsed: number;
    createdIds?: string[];
    /** The item made from each posting, by URL; absent from an older server. */
    createdByUrl?: Record<string, string>;
  }>({
    action: "import",
    mode: ctx.mode,
    organizationId: ctx.organizationId,
    treeId: ctx.search.tree_id,
    backlogId,
    queryId: ctx.search.id,
    links,
  });
}

type ClosedCheckResult = Awaited<ReturnType<ReturnType<typeof useClosedPostingsStore.getState>["check"]>> & {
  /** What was done with the closed ads, as a sentence; nothing on most lists. */
  tidied?: string | null;
};

/**
 * Check the job ads in these lists for closed ones, leaving out `exclude`.
 * Same check as the backlog header's "Check for closed ads", so a superuser's
 * only: it spends a burst of server requests. Closed ads are marked on their
 * rows, and those of the open-jobs list are cleared away (tidyOpenJobs);
 * nothing else is changed. Null when there is nothing to check, or when a
 * check is already going.
 */
async function checkClosed(ctx: ImportContext, backlogIds: string[], exclude: string[]): Promise<ClosedCheckResult | null> {
  if (!ctx.canCheckClosed) return null;
  const closedStore = useClosedPostingsStore.getState();
  if (closedStore.checking) return null;
  const app = useAppStore.getState();
  const items = linkedItemsIn(app.workItems, app.hyperlinks, ctx.search.tree_id, new Set(backlogIds), new Set(exclude));
  if (items.length === 0) return null;
  const result = await closedStore.check(items);
  return { ...result, tidied: tidyOpenJobs(backlogIds, items.map((item) => item.id)) };
}

/**
 * The closed-ads check of a job search's import list, started with the
 * search rather than after the import: the ads already in the list are
 * checked while the mail is read and the rows gone through, so by the time
 * of the import its answer is usually in. The import takes it up
 * (importJobs) when it went to this list.
 */
export interface ClosedCheckWhileSearching {
  treeId: string;
  backlogId: string;
  /** Null when there was nothing to check, or another check was going. */
  result: Promise<ClosedCheckResult | null>;
  /** The result once it is in; undefined until then. */
  settled?: ClosedCheckResult | null;
  /** An import has taken the check up, and reports what came of it. */
  takenUp?: boolean;
}

/**
 * Start checking the ads already in `backlogId`. A list chosen while the
 * previous one's check is still going is checked once that one is done: the
 * check runs one at a time.
 */
export function startClosedCheck(
  ctx: ImportContext,
  backlogId: string,
  previous: ClosedCheckWhileSearching | null,
): ClosedCheckWhileSearching | null {
  if (!ctx.canCheckClosed) return null;
  const before = previous?.result ?? Promise.resolve(null);
  const check: ClosedCheckWhileSearching = {
    treeId: ctx.search.tree_id,
    backlogId,
    result: before.then(() => checkClosed(ctx, [backlogId], [])),
  };
  void check.result.then((result) => {
    check.settled = result;
    // Items leaving the list are worth saying at once, import or no import.
    if (result?.tidied && !check.takenUp) {
      toast({ title: "Closed job ads cleared away", description: `${result.tidied} Undo takes it back.`, duration: AUTO_PLACE_TOAST_MS });
    }
  });
  return check;
}

/** A check's answer, as a sentence for the import's summary. */
function existingAdsLine(result: ClosedCheckResult): string {
  const message = closedCheckMessage(result, result.tidied);
  return `Existing ads: ${message.title.charAt(0).toLowerCase()}${message.title.slice(1)}. ${message.description}`;
}

/**
 * After an import, check the job ads that were already in the lists it filled
 * — the new ones were read moments ago — and report it. Runs on after the
 * picker has closed, and skips if a check is already going.
 */
async function checkExistingForClosed(
  ctx: ImportContext,
  backlogIds: string[],
  createdIds: string[],
  /**
   * The import into the chosen list only. Only one toast shows at a time, so
   * the check's report waits until `notBefore` rather than cutting the import
   * summary short, and then restates the open-ad totals with whatever the
   * check found closed.
   */
  after?: { notBefore: number; totals: () => string },
  /** A check of these lists started with the search and still going: its answer, rather than a new check. */
  running?: Promise<ClosedCheckResult | null>,
) {
  const result = (running ? await running : null) ?? (await checkClosed(ctx, backlogIds, createdIds));
  if (!result) return;
  const message = closedCheckMessage(result, result.tidied);
  const wait = after ? after.notBefore - Date.now() : 0;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  toast({
    ...message,
    title: `Existing ads: ${message.title.charAt(0).toLowerCase()}${message.title.slice(1)}`,
    ...(after ? { description: [message.description, after.totals()].filter(Boolean).join(" ") } : {}),
  });
}

/**
 * Mark the emails these rows came from as read, and return how many were.
 * Best-effort: a failure is reported, not thrown — and a connection made
 * before the app asked for permission to change labels cannot do this until
 * it is made again. -1 on a failure.
 */
async function markRead(ctx: ImportContext, links: PreviewLink[]): Promise<number> {
  // A career page's rows carry the page where an email's carry the email;
  // there is no message there to mark.
  const messageIds = [...new Set(links.filter((l) => !isCareerPageRow(l)).map((l) => l.messageId).filter(Boolean))];
  if (messageIds.length === 0) return 0;
  try {
    const marked = await callGmail<{ marked: number }>({ action: "mark_read", organizationId: ctx.organizationId, messageIds });
    return marked.marked ?? 0;
  } catch (e) {
    const message = (e as Error).message;
    toast({
      title: "Could not mark the emails as read",
      description: message.includes("gmail_permission_missing")
        ? "Agilefant may now mark job alerts as read, which needs Gmail permission you have not given yet. Connect Gmail again under Bells & Whistles → Your Gmail account."
        : explainGmailError(message),
      variant: "destructive",
    });
    return -1;
  }
}

/**
 * What marking read is to an email, for the jobs among these rows that came
 * from a career page: remember them on the search, so the next run does not
 * offer them again. A page lists the same positions every day, and has no
 * "read" of its own to mark. Returns how many, or -1 on a failure it has
 * already reported.
 */
async function markSeen(ctx: ImportContext, links: PreviewLink[]): Promise<number> {
  const urls = [...new Set(links.filter(isCareerPageRow).map((l) => l.url))];
  if (urls.length === 0) return 0;
  try {
    const res = await callGmail<{ marked: number }>({
      action: "mark_pages_seen",
      organizationId: ctx.organizationId,
      queryId: ctx.search.id,
      urls,
    });
    return res.marked ?? 0;
  } catch (e) {
    toast({
      title: "Could not remember the career page jobs",
      description: `${(e as Error).message} They will be offered again next time.`,
      variant: "destructive",
    });
    return -1;
  }
}

/**
 * Nothing worth importing, but the alerts are still unread: mark every email
 * the search listed as read, so an "only unread" search stops offering them —
 * and skip every career page job listed, for the same reason. True when done.
 */
export async function declineAll(ctx: ImportContext, preview: PreviewLink[]): Promise<boolean> {
  const marked = await markRead(ctx, preview);
  if (marked < 0) return false;
  const skipped = await markSeen(ctx, preview);
  if (skipped < 0) return false;
  toast({ title: declinedSummary(marked, skipped), description: "Nothing was imported." });
  return true;
}

/** A link import: the picked rows into the search's own list. */
export async function importLinks(
  ctx: ImportContext,
  links: PreviewLink[],
  { onDone }: { onDone: () => void },
): Promise<void> {
  try {
    const res = await importInto(ctx, ctx.search.backlog_id, links);
    toast({
      title: `Imported ${res.created} work item${res.created === 1 ? "" : "s"}`,
      description: res.skipped
        ? `${res.skipped} already imported`
        : res.collapsed
          ? `${res.collapsed} duplicate${res.collapsed === 1 ? "" : "s"} in this import merged`
          : undefined,
    });
    onDone();
    await useAppStore.getState().loadFromSupabase();
    void checkExistingForClosed(ctx, [ctx.search.backlog_id], res.createdIds ?? []);
  } catch (e) {
    toast({ title: "Import failed", description: (e as Error).message, variant: "destructive" });
  }
}

/**
 * Import every chosen posting into the one list the search names, then leave
 * that list in its order — the jobs with a deadline first, soonest at the
 * top, then the jobs without one by name — and keep that order as its rank.
 */
export async function importJobs(
  ctx: ImportContext,
  {
    links,
    importList,
    preview,
    visiblePreview,
    mirrors,
    applyFrom,
    backlogName,
    closedCheck,
    onDone,
  }: {
    /** The rows picked, with their ratings. */
    links: PreviewLink[];
    importList: string;
    /** Every row listed, and those a keyword filter leaves in view. */
    preview: PreviewLink[];
    visiblePreview: PreviewLink[];
    /**
     * The lists mirrored to, each with the rows — picked, and switched on for
     * that list — whose items are filed there too.
     */
    mirrors: { target: ListInTree; keys: Set<string> }[];
    /** The mirror list whose new jobs get an application queued; none when that is switched off. */
    applyFrom?: ListInTree | null;
    backlogName: (id: string) => string;
    /** The closed-ads check started with the search, if there was one. */
    closedCheck?: ClosedCheckWhileSearching | null;
    /** Called once the import has gone through, before the list is put in order. */
    onDone: () => void;
  },
): Promise<void> {
  const { search, organizationId } = ctx;
  const reloadData = () => useAppStore.getState().loadFromSupabase();
  try {
    // The import reads the closing dates the picker does not know yet, so the
    // new items arrive with them and the ordering below can use them.
    const res = await importInto(ctx, importList, links);
    const created = res.created ?? 0;
    const createdIds = res.createdIds ?? [];

    // Every alert listed is done with: marking them read takes them out of an
    // "only unread" search, so the next run offers what has arrived since.
    //
    // Every one listed, not only the ones something was taken from. An alert
    // whose jobs are all in the lists already has nothing ticked, so nothing
    // was ever taken from it — and marked by that rule it stayed unread and
    // came back in every search, with nothing new in it, for good. Importing is
    // the end of going through what was listed: what was not ticked was left
    // out on purpose, by the picker or by the reader. What a keyword filter is
    // hiding has not been gone through, and stays — unless something ticked in
    // it was imported all the same.
    //
    // Best-effort — the import itself has already succeeded, and a connection
    // made before the app asked for permission to change labels cannot do
    // this until it is made again.
    const markedRead = await markRead(ctx, [...links, ...visiblePreview]);
    // A career page jobs were chosen from is done with in the same way: what
    // was left on it was left on purpose, so none of its rows comes back. A
    // page nothing was taken from stays: it is no alert to be rid of, and
    // lists the same jobs tomorrow.
    const pagesChosenFrom = new Set(links.filter(isCareerPageRow).map((l) => l.messageId));
    const onThosePages = preview.filter((l) => pagesChosenFrom.has(l.messageId));
    const leftOnPages = distinctJobs(onThosePages) - distinctJobs(links.filter(isCareerPageRow));
    const pagesRemembered = (await markSeen(ctx, onThosePages)) >= 0;

    onDone();
    // The new items have to be in the store before the list is ranked, or the
    // ranking covers only what was there before and the new ones land at the
    // end. A reload does not guarantee that: with cached data on screen it
    // returns at once and fetches in the background. So wait until the
    // imported items are actually here.
    await reloadData();
    const arrived = await waitForItems(createdIds, reloadData);

    // Ranking covers what was already in the list as well as what has just
    // arrived.
    const app = useAppStore.getState();
    // The rows switched on for each list, turned into the items the import
    // made of them. By URL, which is what the import reports each new item
    // under: the switch is about a posting, and only an item can be mirrored.
    const toMirror = mirrors.map(({ target, keys }) => ({
      target,
      ids: [
        ...new Set(
          preview
            .filter((l) => keys.has(rowKey(l)))
            .map((l) => res.createdByUrl?.[l.url])
            .filter((id): id is string => !!id),
        ),
      ],
    }));
    /**
     * Job ads still open in the list, read at the moment of asking: the toast
     * asks once the list is filled, the closed check again once it knows
     * more. Closed = closing date passed, or marked closed by a check.
     */
    const openTotals = () => {
      const { workItems } = useAppStore.getState();
      const { closed } = useClosedPostingsStore.getState();
      const items = topLevelItems(workItems, search.tree_id, new Set([importList]));
      const open = (dated: boolean) => countOpenAds(items.filter((item) => hasClosingDate(item) === dated), closed);
      return (
        `Open ads now: ${open(true) + open(false)} in total — ${open(true)} with a deadline, ` +
        `${open(false)} without (closed ones not counted).`
      );
    };
    app.runBulk(() => {
      // The list's order: the jobs with a deadline first, soonest at the top,
      // then the jobs without one, by name.
      const deadlinesAsField = useOrgSettingsStore.getState().settings[organizationId]?.deadlinesEnabled ?? false;
      const byName = sortTopLevel(
        topLevelItems(useAppStore.getState().workItems, search.tree_id, new Set([importList])),
        "name-asc",
        search.tree_id,
        currentListSortContext(search.tree_id),
      );
      const ordered = importListOrder(byName, deadlinesAsField);
      if (ordered.length > 0) {
        app.applySiblingOrder(
          null,
          search.tree_id,
          [importList],
          ordered.map((item) => item.id),
          `Job import: ${ordered.length} items, deadlines first then by name`,
        );
      }

      // The rows switched on are mirrored into the chosen lists as well — one
      // item, filed in each list's tree. Whatever rating a row was given plays
      // no part. Same bulk as the ranking: one undo takes back all of it.
      for (const { target, ids } of toMirror) {
        if (ids.length > 0) app.moveWorkItemsToBacklog(ids, target.backlogId, target.treeId, "mirror", search.tree_id);
      }
    });

    // The jobs just put on the shortlist, queued for their applications.
    // Best-effort: the import has gone through whatever comes of this.
    let applications = "";
    const shortlisted = applyFrom ? mirrors.find(({ target }) => target.backlogId === applyFrom.backlogId) : undefined;
    if (shortlisted) {
      const jobs = new Map(
        preview
          .filter((l) => shortlisted.keys.has(rowKey(l)))
          .flatMap((l) => {
            const workItemId = res.createdByUrl?.[l.url];
            return workItemId ? [[workItemId, { workItemId, url: l.url, title: l.title }] as const] : [];
          }),
      );
      if (jobs.size > 0) {
        try {
          const queued = await queueApplications(organizationId, shortlisted.target, [...jobs.values()]);
          applications = ` ${queuedLine(queued, jobs.size)}`;
        } catch (e) {
          applications = ` The applications could not be queued: ${(e as Error).message}.`;
        }
      }
    }

    // A tree that carries a count of its lists in its name (lib/treeNameCount),
    // and its lists that carry their own, get them brought up to date, the import being when those lists change.
    // Its own undo step, apart from the ranking's.
    {
      const latest = useAppStore.getState();
      for (const { backlogId, name } of listNameUpdates(latest)) latest.renameBacklog(backlogId, name);
      for (const { treeId, name } of treeNameUpdates(latest)) latest.renameBacklogTree(treeId, name);
    }

    // The check started with the search, if it was of this list. Done by now,
    // its answer goes into this summary — the closed ones already left out of
    // the totals; still going, it reports when done, as a check started now
    // would.
    const early = closedCheck?.treeId === search.tree_id && closedCheck.backlogId === importList ? closedCheck : null;
    const checkedAlready = early?.settled ?? null;
    if (early) early.takenUp = true;
    toast({
      title: `Imported ${created} work item${created === 1 ? "" : "s"} into ${backlogName(importList)}`,
      description:
        (arrived
          ? `The list is in order — jobs with a deadline first, soonest at the top, then the rest by name — and that order is saved as its rank.`
          : `The new items took too long to load, so the list may not be fully in order.`) +
        toMirror
          .filter(({ ids }) => ids.length > 0)
          .map(({ target, ids }) => ` ${ids.length} also mirrored to ${backlogName(target.backlogId)}.`)
          .join("") +
        applications +
        (markedRead > 0 ? ` ${markedRead} email${markedRead === 1 ? "" : "s"} marked as read.` : "") +
        (pagesRemembered && leftOnPages > 0
          ? ` ${leftOnPages} career page job${leftOnPages === 1 ? "" : "s"} left out will not be offered again.`
          : "") +
        (checkedAlready ? ` ${existingAdsLine(checkedAlready)}` : "") +
        ` ${openTotals()}`,
      duration: AUTO_PLACE_TOAST_MS,
    });
    if (!checkedAlready) {
      void checkExistingForClosed(
        ctx,
        [importList],
        createdIds,
        { notBefore: Date.now() + AUTO_PLACE_TOAST_MS, totals: openTotals },
        early && early.settled === undefined ? early.result : undefined,
      );
    }
  } catch (e) {
    toast({ title: "Import failed", description: (e as Error).message, variant: "destructive" });
  }
}
