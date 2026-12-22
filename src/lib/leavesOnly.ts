import { create } from "zustand";
import { childrenInTree } from "@/lib/backlogPoints";
import type { WorkItem } from "@/types/models";

/**
 * Whether a result has no items under it. Asked per tree, as results are
 * shown: an item can have children in one of its trees and not in another.
 */
export const isLeafResult = (workItems: Record<string, WorkItem>, place: { item: WorkItem; treeId: string }) =>
  childrenInTree(workItems, place.item.id, place.treeId).length === 0;

/**
 * Search, label and team results with only their leaf items: the work itself,
 * without the items that gather it (2026-12-22). Lists found by name are left
 * out too. One choice for every search until the page is reloaded; not kept
 * longer, unlike the results' order, since a search that leaves things out
 * should not go on doing so days after anyone asked it to.
 */
export const useLeavesOnlyStore = create<{ on: boolean; toggle: () => void }>((set) => ({
  on: false,
  toggle: () => set((s) => ({ on: !s.on })),
}));
