import { useState } from "react";
import { Plus } from "lucide-react";
import { useAppStore } from "@/store/appStore";
import { useListSortStore } from "@/store/listSortStore";
import { firstList } from "./listPanel/firstList";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";

export function MobileAddWorkItemButton() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const backlogs = useAppStore((s) => s.backlogs);
  const trees = useAppStore((s) => s.backlogTrees);
  const selectedIds = useAppStore((s) => s.selectedBacklogIds);
  const selected = backlogs[selectedIds[0]];
  const place = selected
    ? { backlogId: selected.id, treeId: selected.treeId }
    : firstList(trees, backlogs);

  const add = () => {
    if (!place || !title.trim()) return;
    const state = useAppStore.getState();
    if (!state.backlogs[place.backlogId] || !state.organizationId) return;
    state.selectBacklog(place.backlogId, place.treeId);
    state.setSearchQuery("");
    useListSortStore.getState().setMode(place.backlogId, "rank");
    state.setBacklogViewMode(place.backlogId, "list");
    // Omitted rank inserts before every sibling, including negative ranks.
    state.addWorkItem(title.trim(), null, place.backlogId, place.treeId);
    const id = useAppStore.getState().selectedWorkItemIds[0];
    setOpen(false);
    setTitle("");
    window.dispatchEvent(new CustomEvent("mobile:item-created", { detail: { id } }));
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        aria-label="Add work item"
        title="Add work item at the top of the list"
        className="w-9 h-8 shrink-0 flex items-center justify-center rounded-md bg-primary/10 text-primary disabled:opacity-40"
        disabled={!place}
        onClick={() => { setTitle(""); setOpen(true); }}
      >
        <Plus className="w-5 h-5" aria-hidden="true" />
      </button>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-lg">
        <form onSubmit={(e) => { e.preventDefault(); add(); }} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Add work item</DialogTitle>
            <DialogDescription>At the top of {place ? backlogs[place.backlogId]?.name : "your list"}.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Work item title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!place || !title.trim()}>Add item</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}