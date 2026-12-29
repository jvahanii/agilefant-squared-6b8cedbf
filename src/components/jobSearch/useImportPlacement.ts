/**
 * Where a job search's picked postings go: the one list they are imported
 * into, and the lists in other trees the rows switched on are mirrored to — a
 * first, and a second unless the search has chosen none. Each mirror has a
 * default until the search chooses another. All are saved on the search, by
 * backlog id, as soon as they are chosen.
 */
import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "@/store/appStore";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { NO_SECOND_MIRROR, findImportList, findMirrorTarget, findSecondMirrorTarget } from "@/lib/autoPlace";
import type { ImportMode, RunnableSearch } from "@/lib/gmailConnector";
import type { Backlog, BacklogTree } from "@/types/models";

export function useImportPlacement(search: RunnableSearch, mode: ImportMode) {
  const backlogs = useAppStore((s) => s.backlogs);
  const backlogTrees = useAppStore((s) => s.backlogTrees);
  // The list the picker imports into and the two it mirrors to, by backlog id,
  // as saved on the search. Read here rather than taken from the caller, whose
  // copy of the search may predate a change made in an earlier run of this
  // picker.
  const [placeInto, setPlaceInto] = useState<PlaceInto>({ list: null, mirror: null, secondMirror: null });
  /**
   * Whether the saved choice has been read, so that `importList` is the list
   * the import will go to and not only the search's own list for now — what
   * the closed-ads check started with the search goes by.
   */
  const [placementKnown, setPlacementKnown] = useState(false);
  /** Whether an application is queued for each job put in the first mirror list, as saved on the search. */
  const [writeApplications, setWriteApplications] = useState(false);
  useEffect(() => {
    if (mode !== "jobs") return;
    let cancelled = false;
    void supabase
      .from("gmail_import_queries")
      .select("auto_place_backlog_id, auto_place_mirror_backlog_id, auto_place_second_mirror_backlog_id, write_applications")
      .eq("id", search.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (data) {
          setPlaceInto({
            list: data.auto_place_backlog_id ?? null,
            mirror: data.auto_place_mirror_backlog_id ?? null,
            secondMirror: data.auto_place_second_mirror_backlog_id ?? null,
          });
          setWriteApplications(data.write_applications ?? false);
        }
        setPlacementKnown(true);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, search.id]);

  /**
   * The one list every chosen posting goes into: the list chosen in this
   * picker, and until one is — or once that one is gone — the list the search
   * was saved with. A job search imports into one list and nowhere else; null
   * only for a link import, which has its own button.
   */
  const importList = useMemo(
    () =>
      mode === "jobs"
        ? (findImportList(backlogs, { tree_id: search.tree_id, auto_place_backlog_id: placeInto.list }) ??
          search.backlog_id)
        : null,
    [backlogs, mode, search.tree_id, search.backlog_id, placeInto.list],
  );
  /** The lists a posting can be imported into: this search's tree, by name. */
  const treeBacklogs = useMemo(
    () =>
      Object.values(backlogs ?? {})
        .filter((b) => b.treeId === search.tree_id)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [backlogs, search.tree_id],
  );
  /**
   * Where the rows switched on are mirrored: the list this search chose, or
   * the default until it chooses one. Null when there is nowhere to.
   */
  const mirrorTarget = useMemo(
    () => (mode === "jobs" ? findMirrorTarget(backlogs, search.tree_id, placeInto.mirror) : null),
    [backlogs, mode, search.tree_id, placeInto.mirror],
  );
  /**
   * The second list the rows switched on for it are mirrored to, beside the
   * first: the list this search chose, or the default until it chooses one.
   * Null when it has chosen none, or its list cannot be used.
   */
  const secondMirrorTarget = useMemo(
    () =>
      mode === "jobs" ? findSecondMirrorTarget(backlogs, search.tree_id, mirrorTarget, placeInto.secondMirror) : null,
    [backlogs, mode, search.tree_id, mirrorTarget, placeInto.secondMirror],
  );
  /** The lists each mirror can be pointed at: neither in the other one's tree. */
  const mirrorBacklogs = useMemo(
    () => mirrorChoices(backlogs, backlogTrees, search.tree_id, secondMirrorTarget?.treeId),
    [backlogs, backlogTrees, search.tree_id, secondMirrorTarget?.treeId],
  );
  const secondMirrorBacklogs = useMemo(
    () => mirrorChoices(backlogs, backlogTrees, search.tree_id, mirrorTarget?.treeId),
    [backlogs, backlogTrees, search.tree_id, mirrorTarget?.treeId],
  );

  /**
   * Choosing a list saves it on the search straight away; a failure puts it
   * back. Null for the second list is Nowhere, saved as such: left null, the
   * search would be back at the default the next time it is opened.
   */
  const choosePlaceInto = async (which: keyof PlaceInto, chosen: string | null) => {
    const id = which === "secondMirror" ? (chosen ?? NO_SECOND_MIRROR) : chosen;
    const before = placeInto;
    setPlaceInto({ ...before, [which]: id });
    // The list chosen here becomes the search's own list as well, so there is
    // one answer to "where does this search import to" — here, under the saved
    // search in Bells & Whistles, and for a scheduled run.
    const change =
      which === "mirror"
        ? { auto_place_mirror_backlog_id: id }
        : which === "secondMirror"
          ? { auto_place_second_mirror_backlog_id: id }
          : { auto_place_backlog_id: id, ...(id ? { backlog_id: id } : {}) };
    const { error } = await supabase.from("gmail_import_queries").update(change).eq("id", search.id);
    if (error) {
      setPlaceInto(before);
      toast({ title: "Could not save the list", description: error.message, variant: "destructive" });
    }
  };

  /** Saved on the search straight away, like the lists; a failure puts it back. */
  const chooseWriteApplications = async (on: boolean) => {
    setWriteApplications(on);
    const { error } = await supabase.from("gmail_import_queries").update({ write_applications: on }).eq("id", search.id);
    if (error) {
      setWriteApplications(!on);
      toast({ title: "Could not save the setting", description: error.message, variant: "destructive" });
    }
  };

  const backlogName = (id: string) => backlogs?.[id]?.name ?? "?";

  return {
    importList,
    placementKnown,
    treeBacklogs,
    mirrorTarget,
    mirrorBacklogs,
    secondMirrorTarget,
    secondMirrorBacklogs,
    choosePlaceInto,
    writeApplications,
    chooseWriteApplications,
    backlogName,
  };
}

/**
 * The lists a posting can be mirrored into: any outside this search's tree,
 * since an item holds one list per tree — and outside the tree of the other
 * mirror list, for the same reason. Named with their tree, which is what tells
 * two same-named lists apart.
 */
function mirrorChoices(
  backlogs: Record<string, Backlog> | undefined,
  backlogTrees: Record<string, BacklogTree> | undefined,
  importTreeId: string,
  otherMirrorTreeId: string | undefined,
): { id: string; label: string }[] {
  return Object.values(backlogs ?? {})
    .filter((b) => b.treeId !== importTreeId && b.treeId !== otherMirrorTreeId)
    .map((b) => ({ id: b.id, label: `${backlogTrees?.[b.treeId]?.name ?? "?"} › ${b.name}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The lists saved on the search, by backlog id: null where it has chosen none,
 * which for a mirror means its default. A second list chosen to be none is
 * NO_SECOND_MIRROR.
 */
interface PlaceInto {
  list: string | null;
  mirror: string | null;
  secondMirror: string | null;
}
