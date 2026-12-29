import { useAppStore } from "@/store/appStore";
import { visibleWorkItemIdsRef } from "@/store/navigationRefs";

/** Ask the list showing this work item to scroll it into view (WorkItemTreePanel listens). */
export function revealWorkItem(id: string) {
  window.dispatchEvent(new CustomEvent("shortcut:reveal-work-item", { detail: { id } }));
}

/**
 * Do `change` to the items `ids`, and if that moves the selected item to
 * another place in the list, bring it into view there: in a list sorted by
 * status, a new status sends the item to its new group, maybe far away.
 *
 * The item stays selected (2026-12-29). From 2026-09-17 a status key selected
 * the row below the old place instead; people expect to stay on the item they
 * changed.
 *
 * Only for changes made here, by this person: a colleague's change must not
 * scroll the list. Nor does a change to some other item, which only shifts the
 * selected one by a row.
 */
export function followSelection(ids: readonly string[], change: () => void): void {
  const followed = useAppStore.getState().selectedWorkItemIds[0];
  if (!followed || !ids.includes(followed)) return change();
  const before = visibleWorkItemIdsRef.current.indexOf(followed);
  change();
  // The list has published its new order by the next frame.
  requestAnimationFrame(() => {
    const after = visibleWorkItemIdsRef.current.indexOf(followed);
    if (before === -1 || after === -1 || after === before) return;
    if (useAppStore.getState().selectedWorkItemIds.includes(followed)) revealWorkItem(followed);
  });
}
