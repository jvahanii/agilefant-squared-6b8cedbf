/**
 * Module-level refs that hold the current visible-item ordering for keyboard
 * navigation.  They are written by the tree panel components and read by the
 * global keyboard handler in AppLayout so that arrow-key navigation always
 * operates on the up-to-date display order without needing reactive wiring.
 */

/** Ordered IDs of every work item currently visible in the work-item panel. */
export const visibleWorkItemIdsRef: { current: string[] } = { current: [] };

/** Ordered IDs of every backlog node currently visible in the backlog panel. */
export const visibleBacklogIdsRef: { current: string[] } = { current: [] };

/**
 * The items picked in the search or filter results, read when a key is
 * pressed; null while no results are shown. The picks are the results' own,
 * not the list's selection, so the status and points shortcuts ask here first.
 */
export const pickedResultItemIdsRef: { current: (() => string[]) | null } = { current: null };

/** Direction for delete-selected: 'up' (Backspace) or 'down' (Delete). */
export const deleteDirectionRef: { current: 'up' | 'down' } = { current: 'up' };
