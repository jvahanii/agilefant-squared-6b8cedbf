import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useOrgStore } from "@/store/orgStore";
import { useJiraIssuesStore } from "@/store/jiraIssuesStore";
import { syncJiraNow } from "@/lib/jiraSyncNow";
import { TRexIcon } from "@/components/TRexIcon";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/** The Jira spaces the active organization keeps in step, and syncing them now; null where there are none. */
function useJiraSync() {
  const activeOrgId = useOrgStore((s) => s.activeOrgId);
  // Every space the organization keeps in step, joined: a string, so the button re-renders only when it changes.
  const project = useJiraIssuesStore((s) =>
    [...s.byList.values()]
      .filter((list) => list.organizationId === activeOrgId)
      .map((list) => list.projectKey)
      .sort()
      .join(", "),
  );
  const [busy, setBusy] = useState(false);
  if (!activeOrgId || !project) return null;
  const sync = async () => {
    setBusy(true);
    await syncJiraNow(activeOrgId);
    setBusy(false);
  };
  return { project, busy, sync };
}

/** The same in the ⋮ menu, on a phone, where the header has no room for the button. */
export function JiraSyncMenuItem() {
  const jira = useJiraSync();
  if (!jira) return null;
  return (
    <DropdownMenuItem onClick={jira.sync} disabled={jira.busy}>
      <TRexIcon className="w-4 h-4 mr-2 text-blue-600 dark:text-blue-400" />
      Sync Jira
    </DropdownMenuItem>
  );
}

/**
 * "Sync now" in the app header, for the workshop: the same as the button on
 * the Jira card in Settings, without going there. Shown while the active
 * organization has a Jira connection switched on. Temporary — to be taken
 * out of the header again once the workshop is done.
 */
export function JiraSyncHeaderButton() {
  const jira = useJiraSync();
  if (!jira) return null;
  const { project, busy, sync } = jira;

  return (
    <button
      className="hidden md:flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border bg-background hover:bg-accent transition-colors disabled:opacity-60"
      onClick={sync}
      disabled={busy}
      title={`Sync now with Jira ${project.includes(",") ? "projects" : "project"} ${project}`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
      ) : (
        <TRexIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
      )}
      <span>Sync Jira</span>
    </button>
  );
}
