import { useEffect } from "react";
import { useAppStore } from "@/store/appStore";
import { onlyExamples } from "@/store/exampleContent";
import { firstList } from "./firstList";
import { noItems } from "./useOrgIsEmpty";

/**
 * Opens the first list of an account that holds only the examples it started
 * with, its nested item unfolded. With nothing selected the panel says "Select
 * a list to view work items", which many newcomers never got past. Looked at
 * when a load has finished, not at every change.
 */
export function useOpenOnExamples(): void {
  const loaded = useAppStore((s) => !s.isLoading && !s.workItemsLoading && !s.workItemsRefreshing);
  const orgId = useAppStore((s) => s.organizationId);
  useEffect(() => {
    if (!loaded || !orgId) return;
    const { selectedBacklogIds, workItems, backlogTrees, backlogs, expandedWorkItems, selectBacklog } = useAppStore.getState();
    if (selectedBacklogIds.length > 0 || noItems(workItems) || !onlyExamples(workItems)) return;
    const place = firstList(backlogTrees, backlogs);
    if (!place) return;
    selectBacklog(place.backlogId, place.treeId);
    const nested = Object.values(workItems)
      .filter((i) => i.childrenIds.length > 0 && i.backlogAssignments[place.treeId] === place.backlogId)
      .map((i) => i.id);
    useAppStore.setState({ expandedWorkItems: new Set([...expandedWorkItems, ...nested]) });
  }, [loaded, orgId]);
}
