import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useOrgStore } from "@/store/orgStore";
import { useScramble } from "@/contexts/ScrambleContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { scrollListWithArrows } from "@/lib/scrollListWithArrows";
import { jobAdCount as jobAdCountOf } from "@/lib/jobAdsTree";
import { useAppStore } from "@/store/appStore";
import { callGmail, type RunnableSearch } from "@/lib/gmailConnector";

// Fetched when a search is run, not at start-up: the picker is the largest
// thing behind this button, and most starts never press it.
const SavedSearchPicker = lazy(() =>
  import("@/components/SavedSearchPicker").then((m) => ({ default: m.SavedSearchPicker })),
);

type JobSearch = RunnableSearch & { name: string | null };

/**
 * Run a saved job-ad search from the app header, without leaving the backlog.
 *
 * The same picker as Bells & Whistles, in a dialog, so imported items appear in
 * the list behind it. Shown only to a superuser — a shortcut for developing the
 * import, not a feature for everyone yet — and only in an organization that has
 * a saved job search to run.
 */
export function JobSearchRunButton() {
  const { isSuperuser } = useScramble();
  const roleOverride = useOrgStore((s) => s.roleOverride);
  const activeOrgId = useOrgStore((s) => s.activeOrgId);
  const jobAdCount = useAppStore((s) => jobAdCountOf(s.workItems));
  const [searches, setSearches] = useState<JobSearch[]>([]);
  const [running, setRunning] = useState<JobSearch | null>(null);
  const [runToken, setRunToken] = useState(0);
  const warmed = useRef(false);

  // While previewing another role, a superuser sees what that role sees.
  const allowed = isSuperuser && !roleOverride;

  useEffect(() => {
    if (!allowed || !activeOrgId) {
      setSearches([]);
      return;
    }
    let cancelled = false;
    supabase
      .from("gmail_import_queries")
      .select("id, name, query, tree_id, backlog_id")
      .eq("organization_id", activeOrgId)
      .eq("import_mode", "jobs")
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error("job searches for header failed", error.message);
          return;
        }
        setSearches((data ?? []) as JobSearch[]);
      });
    return () => {
      cancelled = true;
    };
  }, [allowed, activeOrgId]);

  if (!allowed || !activeOrgId || searches.length === 0) return null;

  const run = (search: JobSearch) => {
    setRunning(search);
    setRunToken((n) => n + 1);
  };

  // The function that searches Gmail goes to sleep when nobody has used it for
  // a while, and its first answer after that takes some ten seconds longer
  // than its second. Pointing at the button is as good a sign as any that it
  // is about to be needed: a small question is put to it then, once, so that
  // it is awake — and the picker's own code fetched — by the time of the click.
  const warm = () => {
    if (warmed.current || !activeOrgId) return;
    warmed.current = true;
    void callGmail({ action: "status", organizationId: activeOrgId }).catch(() => undefined);
    void import("@/components/SavedSearchPicker").catch(() => undefined);
  };

  const buttonClass =
    "flex shrink-0 items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border bg-background hover:bg-accent transition-colors";
  const label = (
    <>
      <BriefcaseBusiness className="w-3.5 h-3.5 text-primary" />
      <span className="hidden md:inline">Run job search</span>
      {/* How many job ads the hunt holds, kept up to date by the store: an
          import, a deletion or a move in or out of the tree changes it at once.
          Shown even where the words are not, since on a phone the count is the
          part worth the width. */}
      {jobAdCount > 0 && <span className="tabular-nums">({jobAdCount})</span>}
    </>
  );

  return (
    <>
      {searches.length === 1 ? (
        <button
          className={buttonClass}
          onClick={() => run(searches[0])}
          onPointerEnter={warm}
          onFocus={warm}
          title={`Run "${searches[0].name ?? "job search"}"`}
        >
          {label}
        </button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className={buttonClass} title="Run a saved job search" onPointerEnter={warm} onFocus={warm}>
              {label}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {searches.map((search) => (
              <DropdownMenuItem key={search.id} className="text-xs" onSelect={() => run(search)}>
                {search.name ?? search.query}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Dialog open={!!running} onOpenChange={(open) => !open && setRunning(null)}>
        {/* Wide: a job ad's employer and title are what the decision rests on,
            and they are never cut short, so the rows need the room. */}
        {/* Never taller than the screen: the list of job ads gives up the height
            (SavedSearchPicker), so the title and the way out stay in view. */}
        {/* Up and down scroll the list of job ads, wherever focus is in the dialog. */}
        <DialogContent className="flex max-h-dvh max-w-4xl flex-col overflow-y-auto p-4 sm:p-6" onKeyDown={scrollListWithArrows}>
          <DialogHeader>
            <DialogTitle>{running?.name ?? "Job search"}</DialogTitle>
            {/* Not on a phone, where the list needs the height more. */}
            <DialogDescription className="break-all text-xs max-sm:sr-only">{running?.query}</DialogDescription>
          </DialogHeader>
          {running && (
            <Suspense fallback={<p className="py-6 text-sm text-muted-foreground">Loading…</p>}>
              <SavedSearchPicker
                key={runToken}
                search={running}
                mode="jobs"
                organizationId={activeOrgId}
                onClose={() => setRunning(null)}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
