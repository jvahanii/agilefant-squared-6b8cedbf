/**
 * Whose a tree is.
 *
 * A tree another organisation shared with this one is on the page as fully as
 * the page's own, and its members may change what is in it. It is not theirs
 * to delete: deleting it from here deleted the owner's lists — the delete
 * policy on backlogs admits any organisation the tree is shared with — and
 * left the owner's items in no tree, or deleted them past any undo, while the
 * tree itself stayed, empty, as only the owner's members may delete it
 * (checked in production in a transaction that rolled back, 2026-12-21). It
 * leaves this organisation by its share being removed instead: the Share
 * dialog's remove_tree_share / remove_tree_share_with_copy, and leaveTree.
 */
import type { BacklogTree } from "@/types/models";
import { ownerOrgOf } from "../sync/common";

type TreeRef = Pick<BacklogTree, "id" | "organizationId">;

/**
 * The organisation that owns the tree: as its row says, or else by its id's
 * prefix, which every tree id carries (a page started from a copy kept before
 * trees carried their organisation).
 */
export function treeOwnerOf(tree: TreeRef, pageOrgId: string): string {
  return tree.organizationId ?? ownerOrgOf(tree.id, pageOrgId);
}

/** Whether the tree is another organisation's, shared with the page's. */
export function isSharedInTree(tree: TreeRef, pageOrgId: string | null | undefined): boolean {
  return !!pageOrgId && treeOwnerOf(tree, pageOrgId) !== pageOrgId;
}
