/**
 * The flat lists that replace the tree while searching or filtering by label
 * or team: items from every tree, each with where it sits, and lists by name.
 *
 * Results can be picked to act on together (2026-12-18): a result's box, or
 * Ctrl/⌘-click to pick one and Shift-click for a run; "Select all" above the
 * results. A picked result's menu, or "Edit selected…", then acts on every
 * picked item, as a selection in the list does.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDraggable } from "@dnd-kit/core";
import { BellOff, Check, GripVertical, Star } from "lucide-react";
import { formatDeadline, isDeadlinePassed } from "@/lib/deadlineFormat";
import { formatCreatedOn } from "@/lib/workItemCreated";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { useAppStore } from "@/store/appStore";
import { useOrgStore } from "@/store/orgStore";
import { useSnoozeStore } from "@/store/snoozeStore";
import { useBacklogStatusesStore, getEffectiveStatusesForTree } from "@/store/backlogStatusesStore";
import { pickedResultItemIdsRef } from "@/store/navigationRefs";
import { useIsMobile } from "@/hooks/use-mobile";
import { useWorkItemTotalMinutes } from "@/lib/timeTotals";
import { useLeavesOnlyStore } from "@/lib/leavesOnly";
import { nothingFound, type ItemMatch } from "@/lib/itemSearch";
import { IconizedTitle, MarkedTitle } from "@/components/IconizedTitle";
import type { WorkItem } from "@/types/models";
import { formatDuration } from "../TimeLogDialog";
import { ItemMenu, type ItemActions } from "../workItemRow/ItemMenu";
import { ItemDialogs } from "../workItemRow/ItemDialogs";
import { rankToTopOfList, useCommonItemActions, useItemFeatures } from "../workItemRow/itemActions";
import { useRowDialogs } from "../workItemRow/useRowDialogs";
import { DRAG_THRESHOLD_PX_SQUARED, whenRowReady } from "../workItemRow/rowShared";
import type { ItemPlace } from "./itemPlaces";
import type { ItemSearch, SearchResult } from "./useItemSearch";
import type { ListFilters } from "./useListFilters";

/**
 * A result's stars and deadline, before its name as on its row in the list,
 * so results can be weighed without opening each. Only what the item has and
 * its row would show; read-only here, as clicking the result opens the item.
 */
function ResultRatingAndDeadline({ rating, deadline }: { rating?: number; deadline?: string }) {
  if (!rating && !deadline) return null;
  const passed = isDeadlinePassed(deadline);
  return (
    <span className="mr-1.5 inline-flex shrink-0 items-center gap-1.5 align-[-1px]">
      {rating ? (
        <span className="inline-flex items-center" role="img" aria-label={`Rated ${rating} of 5`} title={`Rated ${rating} of 5`}>
          {Array.from({ length: rating }, (_, i) => (
            <Star key={i} className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
          ))}
        </span>
      ) : null}
      {deadline ? (
        <span
          className={`text-xs tabular-nums ${passed ? "text-destructive" : "text-muted-foreground"}`}
          title={`Deadline ${deadline}${passed ? " — passed" : ""}`}
        >
          {formatDeadline(deadline)}
        </span>
      ) : null}
    </span>
  );
}

const MATCHED_IN_LABEL:Record<ItemMatch["elsewhere"][number]["in"], string> = {
  key: "Jira key",
  label: "label",
  description: "description",
  link: "link",
};

/** Picked results, by place: an item in one of its trees. */
export interface ResultPicks {
  /** Is the result at this place picked? */
  has: (key: string) => boolean;
  count: number;
  /** Pick or unpick one, or the run from the last one picked to this. */
  pick: (key: string, how: "one" | "run") => void;
  all: () => void;
  clear: () => void;
  /** The picked items, each once, in the results' order. */
  itemIds: () => string[];
  /** Are all the picked items in one tree? Moving and reparenting are within a tree. */
  oneTree: () => boolean;
  /** The first picked result's place, to open its menu from "Edit selected…". */
  firstKey: () => string | undefined;
}

export const placeKey = (itemId: string, treeId: string) => `${itemId}::${treeId}`;

/**
 * Picks among `places`, in their order. A pick whose result has gone — the
 * search changed, or its status changed out of it — no longer counts.
 */
export function useResultPicks(places: ReadonlyArray<{ itemId: string; treeId: string }>): ResultPicks {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const keys = useMemo(() => places.map((p) => placeKey(p.itemId, p.treeId)), [places]);
  const byKey = useMemo(() => new Map(places.map((p) => [placeKey(p.itemId, p.treeId), p])), [places]);
  const live = useMemo(() => keys.filter((k) => picked.has(k)), [keys, picked]);
  const liveRef = useRef(live);
  liveRef.current = live;
  const byKeyRef = useRef(byKey);
  byKeyRef.current = byKey;
  // The keyboard's status and points shortcuts act on the picks (lib/shortcuts).
  useEffect(() => {
    const read = () => [...new Set(liveRef.current.map((k) => byKeyRef.current.get(k)!.itemId))];
    pickedResultItemIdsRef.current = read;
    return () => {
      if (pickedResultItemIdsRef.current === read) pickedResultItemIdsRef.current = null;
    };
  }, []);
  return {
    has: (key) => picked.has(key) && byKey.has(key),
    count: live.length,
    pick: (key, how) => {
      const from = anchor.current ? keys.indexOf(anchor.current) : -1;
      const to = keys.indexOf(key);
      setPicked((prev) => {
        const next = new Set([...prev].filter((k) => byKey.has(k)));
        if (how === "run" && from >= 0 && to >= 0) {
          for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(keys[i]);
        } else if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      anchor.current = key;
    },
    all: () => setPicked(new Set(keys)),
    clear: () => {
      setPicked(new Set());
      anchor.current = null;
    },
    itemIds: () => [...new Set(liveRef.current.map((k) => byKey.get(k)!.itemId))],
    oneTree: () => new Set(liveRef.current.map((k) => byKey.get(k)!.treeId)).size <= 1,
    firstKey: () => liveRef.current[0],
  };
}

/**
 * Above the results: "Select all", and once some are picked how many, "Edit
 * selected…" — their menu, as right-clicking one of them opens it — and Clear.
 */
function PickBar({ picks, total }: { picks: ResultPicks; total: number }) {
  if (total < 2 && picks.count === 0) return null;
  const openMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const key = picks.firstKey();
    if (!key) return;
    const row = document.querySelector(`[data-pick-key="${CSS.escape(key)}"]`);
    if (!row) return;
    const at = e.currentTarget.getBoundingClientRect();
    row.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.left, clientY: at.bottom, button: 2 }),
    );
  };
  const button = "rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground";
  return (
    <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-border/30 bg-background/95 px-2 py-1 text-xs text-muted-foreground">
      {picks.count > 0 ? (
        <>
          <span className="font-medium text-foreground" role="status">
            {picks.count} selected
          </span>
          <button type="button" className={`${button} font-medium text-primary`} onClick={openMenu}>
            Edit selected…
          </button>
          {picks.count < total && (
            <button type="button" className={button} onClick={picks.all}>
              Select all {total}
            </button>
          )}
          <button type="button" className={button} onClick={picks.clear}>
            Clear
          </button>
        </>
      ) : (
        <>
          <button type="button" className={button} onClick={picks.all}>
            Select all {total}
          </button>
          <span className="hidden truncate sm:inline">or Ctrl-click and Shift-click results, then edit them together</span>
        </>
      )}
    </div>
  );
}

/**
 * A single row in the search-results or label-filter-results list.
 * Supports drag-and-drop (drop onto a backlog in the left panel) and a full
 * right-click context menu that is the one on regular work-item rows.
 */
function SearchResultItem({
  item,
  treeId,
  backlogId,
  idx,
  titleNode,
  workItemAncestors,
  treeName,
  backlogPath,
  isScrambled,
  onNavigate,
  active = false,
  note,
  showCreated = false,
  picks,
}: {
  item: WorkItem;
  treeId: string;
  backlogId: string;
  idx: number;
  titleNode: React.ReactNode;
  workItemAncestors: string[];
  treeName: string;
  backlogPath: string[];
  isScrambled: boolean;
  onNavigate: () => void;
  /** Chosen with the arrow keys in the search box. */
  active?: boolean;
  /** Where the search found it, when not in the name. */
  note?: string;
  /** The results are sorted by created date: show it. */
  showCreated?: boolean;
  /** The results picked to act on together. */
  picks: ResultPicks;
}) {
  const pickKey = placeKey(item.id, treeId);
  const picked = picks.has(pickKey);
  // Read when the menu acts, so it acts on the picks as they are then.
  const picksRef = useRef(picks);
  picksRef.current = picks;
  /** Several picked, this one among them: the menu acts on them all. */
  const asPart = picked && picks.count > 1;
  const rowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  const backlogs = useAppStore((s) => s.backlogs);
  const activeOrgId = useOrgStore((s) => s.activeOrgId);
  const isSnoozed = useSnoozeStore((s) => s.isSnoozed(item.id));
  const isMobile = useIsMobile();
  const features = useItemFeatures(item, treeId);
  const itemTotalMinutesCached = useWorkItemTotalMinutes(item.id);
  const itemTotalMinutes = features.timeLogging ? itemTotalMinutesCached : 0;

  // The lists of this item's tree, for "Move to list".
  const treeBacklogIds = useMemo(() => {
    const ids: string[] = [];
    const collect = (id: string) => {
      ids.push(id);
      backlogs[id]?.childrenIds.forEach(collect);
    };
    Object.values(backlogs)
      .filter((b) => b.treeId === treeId && !b.parentId)
      .forEach((b) => collect(b.id));
    return ids;
  }, [backlogs, treeId]);

  // Search-result cards can span multiple backlogs; use the tree's default
  // status set (root backlog's effective statuses) for display.
  const statusesByBacklog = useBacklogStatusesStore((s) => s.statusesByBacklog);
  const treeStatuses = useMemo(
    () =>
      getEffectiveStatusesForTree(treeId).map((s) => ({ key: s.key, label: s.label, color: s.color, displayLabel: s.label })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [treeId, statusesByBacklog],
  );

  // The item's menu and its dialogs: the same as on its row in the list. A
  // search result is not part of the list's selection, so they act on it alone.
  const dialogs = useRowDialogs();
  const actOn = useCallback(() => {
    const p = picksRef.current;
    return p.has(placeKey(item.id, treeId)) && p.count > 1 ? p.itemIds() : [item.id];
  }, [item.id, treeId]);
  const common = useCommonItemActions({ workItemId: item.id, actOn, dialogs, activeOrgId });
  /** Go to the item in its list, and once its row is there, do `then` on it. */
  const goThen = (then: () => void) => {
    onNavigate();
    whenRowReady(item.id, then);
  };
  const actions: ItemActions = asPart
    ? {
        // Several picked: what goes to one item, or to one place in one
        // tree, is left out; moving and reparenting stay while all are in
        // one tree.
        ...common,
        rankToTop: undefined,
        ...(picks.oneTree() ? {} : { openMoveToList: undefined, openReparent: undefined }),
      }
    : {
        ...common,
        rankToTop: () => rankToTopOfList(item, treeId, backlogId),
        // A result's name is not edited here: go to the item and edit it there.
        startRename: () =>
          goThen(() => window.dispatchEvent(new CustomEvent("shortcut:edit-title", { detail: { workItemId: item.id } }))),
        addChild: () => goThen(() => window.dispatchEvent(new CustomEvent("shortcut:add-child-workitem"))),
      };

  const {
    attributes,
    listeners,
    setNodeRef,
    isDragging,
  } = useDraggable({
    id: `search-workitem-${item.id}`,
    data: {
      type: "workitem",
      workItemId: item.id,
      treeId,
      selectedIds: [item.id],
    },
  });

  const dragStartedRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const { onPointerDown: dndPointerDown, ...restListeners } = !isMobile ? (listeners ?? {}) : {};

  const statusColor = treeStatuses.find((s) => s.key === item.status)?.color ?? "#94a3b8";

  return (
    <>
      <div ref={(node) => { setNodeRef(node); rowRef.current = node; }} style={isDragging ? { opacity: 0.4 } : undefined}>
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              {...attributes}
              {...restListeners}
              role="option"
              aria-selected={active}
              data-pick-key={pickKey}
              className={`flex items-start gap-2 px-3 py-1.5 text-left hover:bg-accent/60 transition-colors border-b border-border/30 last:border-b-0 group select-none${active ? " bg-accent" : picked ? " bg-primary/10" : ""}${!isMobile ? " cursor-grab active:cursor-grabbing" : ""}`}
              title={features.timeLogging && itemTotalMinutes > 0 ? `${formatDuration(itemTotalMinutes)} logged` : undefined}
              onPointerDown={(e) => {
                dndPointerDown?.(e);
                dragStartedRef.current = false;
                pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!pointerDownPosRef.current) return;
                const dx = e.clientX - pointerDownPosRef.current.x;
                const dy = e.clientY - pointerDownPosRef.current.y;
                if (dx * dx + dy * dy >= DRAG_THRESHOLD_PX_SQUARED) {
                  dragStartedRef.current = true;
                }
              }}
              onPointerUp={() => {
                pointerDownPosRef.current = null;
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (dragStartedRef.current) return;
                if (e.ctrlKey || e.metaKey) return picks.pick(pickKey, "one");
                if (e.shiftKey) return picks.pick(pickKey, "run");
                onNavigate();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onNavigate();
                }
              }}
            >
              {/* The box's target is the row's whole left edge — its padding,
                  the box and the number, top to bottom — so a click that just
                  misses the box picks the result instead of going to it and
                  closing the results. */}
              <button
                type="button"
                role="checkbox"
                aria-checked={picked}
                aria-label={`Select ${isScrambled ? "item" : item.title}`}
                className="group/pick -my-1.5 -ml-3 -mr-1 flex shrink-0 cursor-pointer items-start gap-2 self-stretch rounded-l py-1.5 pl-3 pr-1 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  picks.pick(pickKey, e.shiftKey ? "run" : "one");
                }}
              >
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-opacity ${
                    picked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40 bg-background group-hover/pick:border-primary"
                  } ${picked || picks.count > 0 || isMobile ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible/pick:opacity-100"}`}
                  aria-hidden="true"
                >
                  {picked && <Check className="h-3 w-3" />}
                </span>
                <span className="text-[10px] tabular-nums text-muted-foreground w-5 text-right mt-1 select-none" aria-hidden="true">
                  {idx + 1}
                </span>
              </button>
              <span
                className="w-3 h-3 rounded-full shrink-0 mt-1 border border-background/50"
                style={{ backgroundColor: statusColor }}
                title={item.status}
              />
              <div className="min-w-0 flex-1">
                <ResultRatingAndDeadline
                  rating={features.ratingsShown ? item.rating : undefined}
                  deadline={features.deadlines ? item.deadline : undefined}
                />
                <span className="text-sm leading-snug break-words inline-flex items-center gap-1">
                  {isSnoozed && (
                    <BellOff
                      className="w-3 h-3 text-amber-500/80 shrink-0 inline-block"
                      aria-label="Snoozed — hidden in list view; click to reveal"
                    />
                  )}
                  {titleNode}
                </span>
                {note && !isScrambled && (
                  <p className="text-[10px] text-muted-foreground mt-0 truncate italic">{note}</p>
                )}
                {workItemAncestors.length > 0 && (
                  <p className="text-[10px] text-muted-foreground/70 mt-0 truncate">
                    {isScrambled ? "···" : workItemAncestors.join(" › ")}
                  </p>
                )}
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                  {isScrambled ? "···" : [treeName, ...backlogPath].join(" › ")}
                </p>
              </div>
              {showCreated && item.createdOn && (
                <span className="shrink-0 mt-1 text-[10px] tabular-nums text-muted-foreground" title={`Created ${item.createdOn}`}>
                  {formatCreatedOn(item.createdOn)}
                </span>
              )}
              {!isMobile && (
                <div className="shrink-0 mt-0.5 text-muted-foreground/30 opacity-0 group-hover:opacity-100 transition-opacity">
                  <GripVertical className="w-3.5 h-3.5" />
                </div>
              )}
            </div>
          </ContextMenuTrigger>
          <ItemMenu
            item={item}
            treeId={treeId}
            backlogId={backlogId}
            moveTargets={asPart && !picks.oneTree() ? [] : treeBacklogIds}
            statuses={treeStatuses}
            features={features}
            isScrambled={isScrambled}
            actOn={actOn}
            dialogs={dialogs}
            actions={actions}
          />
        </ContextMenu>
      </div>
      <ItemDialogs
        item={item}
        actOn={actOn}
        treeId={treeId}
        backlogId={backlogId}
        activeOrgId={activeOrgId}
        timeLoggingVisible={features.timeLogging}
        dialogs={dialogs}
        actions={actions}
      />
    </>
  );
}

/** With nothing found while only leaf items are shown: that may be why. */
function LeavesOnlyNote() {
  const on = useLeavesOnlyStore((s) => s.on);
  const toggle = useLeavesOnlyStore((s) => s.toggle);
  if (!on) return null;
  return (
    <span className="text-xs">
      Only leaf items are shown.{" "}
      <button type="button" className="underline hover:text-foreground" onClick={toggle}>
        Show all
      </button>
    </span>
  );
}

/** The search's results, best first, fifty at a time; one may be chosen with the arrow keys. */
export function SearchResultsList({
  search,
  isScrambled,
  onOpen,
}: {
  search: ItemSearch;
  isScrambled: boolean;
  onOpen: (result: SearchResult) => void;
}) {
  const { results, shown, activeIndex } = search;
  const places = useMemo(
    () => (results ?? []).flatMap((r) => (r.kind === "workitem" ? [{ itemId: r.item.id, treeId: r.treeId }] : [])),
    [results],
  );
  const picks = useResultPicks(places);
  return (
    <div className="flex-1 overflow-y-auto p-0 md:p-0.5" onClick={(e) => e.stopPropagation()}>
      {results && results.length > 0 && <PickBar picks={picks} total={places.length} />}
      {results && results.length > 0 ? (
        <div className="flex flex-col" role="listbox" aria-label="Search results" aria-multiselectable="true">
          {shown.map((result, idx) => {
            const active = idx === activeIndex;
            if (result.kind === "backlog") {
              const { backlogId, treeName, backlogName, backlogPath, ranges } = result;
              return (
                <div
                  key={`backlog-${backlogId}`}
                  ref={(node) => { if (active) node?.scrollIntoView?.({ block: "nearest" }); }}
                  role="option"
                  aria-selected={active}
                  className={`flex items-start gap-2 px-3 py-1.5 text-left hover:bg-accent/60 transition-colors border-b border-border/30 last:border-b-0 cursor-pointer select-none${active ? " bg-accent" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(result);
                  }}
                >
                  <span
                    className="text-[10px] tabular-nums text-muted-foreground shrink-0 w-5 text-right mt-1 select-none"
                    aria-hidden="true"
                  >
                    {idx + 1}
                  </span>
                  <span className="w-3 h-3 rounded-full shrink-0 mt-1 border border-background/50 bg-muted-foreground/40" />
                  <div className="min-w-0 flex-1">
                    <span className="text-sm leading-snug break-words">
                      <MarkedTitle title={backlogName} ranges={ranges} />
                      <span className="text-[10px] text-muted-foreground ml-1">(list)</span>
                    </span>
                    <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                      {isScrambled ? "···" : [treeName, ...backlogPath].join(" › ")}
                    </p>
                  </div>
                </div>
              );
            }
            const { item, treeId, backlogId, treeName, backlogPath, workItemAncestors, ranges, elsewhere } = result;
            const note = elsewhere.length > 0
              ? elsewhere.map((e) => (e.in === "key" ? `Jira key ${e.snippet}` : `In ${MATCHED_IN_LABEL[e.in]}: ${e.snippet}`)).join(" · ")
              : undefined;
            return (
              <SearchResultItem
                key={`${item.id}::${treeId}`}
                item={item}
                treeId={treeId}
                backlogId={backlogId}
                idx={idx}
                titleNode={<MarkedTitle title={item.title} ranges={ranges} />}
                workItemAncestors={workItemAncestors}
                treeName={treeName}
                backlogPath={backlogPath}
                isScrambled={isScrambled}
                active={active}
                note={note}
                showCreated={search.sortMode === "created-desc" || search.sortMode === "created-asc"}
                picks={picks}
                onNavigate={() => onOpen(result)}
              />
            );
          })}
          {results.length > shown.length && (
            <button
              type="button"
              className="m-2 self-center rounded-md border px-3 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                search.showMore();
              }}
            >
              Show more ({results.length - shown.length} left)
            </button>
          )}
        </div>
      ) : results ? (
        <div className="flex flex-col items-center justify-center gap-1 h-32 text-sm text-muted-foreground px-4 text-center">
          {nothingFound(search.parsed, search.deferredQuery)}
          <LeavesOnlyNote />
        </div>
      ) : null}
    </div>
  );
}

/** The items the chosen labels and teams match, from every tree, by name. */
export function FilterResultsList({
  filters,
  isScrambled,
  onOpen,
}: {
  filters: ListFilters;
  isScrambled: boolean;
  onOpen: (place: ItemPlace) => void;
}) {
  const { results } = filters;
  const places = useMemo(() => (results ?? []).map((p) => ({ itemId: p.item.id, treeId: p.treeId })), [results]);
  const picks = useResultPicks(places);
  return (
    <div className="flex-1 overflow-y-auto p-0 md:p-0.5" onClick={(e) => e.stopPropagation()}>
      {results && results.length > 0 && <PickBar picks={picks} total={places.length} />}
      {results && results.length > 0 ? (
        <div className="flex flex-col">
          {results.map((place, idx) => (
            <SearchResultItem
              key={`${place.item.id}::${place.treeId}`}
              item={place.item}
              treeId={place.treeId}
              backlogId={place.backlogId}
              idx={idx}
              titleNode={<IconizedTitle title={place.item.title} />}
              workItemAncestors={place.workItemAncestors}
              treeName={place.treeName}
              backlogPath={place.backlogPath}
              isScrambled={isScrambled}
              onNavigate={() => onOpen(place)}
              showCreated={filters.sortMode === "created-desc" || filters.sortMode === "created-asc"}
              picks={picks}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 h-32 text-sm text-muted-foreground px-4 text-center">
          No items match the selected filter{filters.labelIds.size + filters.teamIds.size !== 1 ? "s" : ""}
          <LeavesOnlyNote />
        </div>
      )}
    </div>
  );
}
