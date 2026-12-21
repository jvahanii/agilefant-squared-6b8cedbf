import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { Trash2, Plus } from 'lucide-react';
import { PublicLinkControls } from './PublicLinkControls';
import { usePublicLinksEnabled } from '@/store/orgSettingsStore';
import { useAppStore } from '@/store/appStore';

interface Share {
  id: string;
  organization_id: string;
  org_name: string;
}

/** A row of get_tree_shares() and of share_tree_with_organization(). */
interface ShareRow {
  share_id: string;
  org_id: string;
  org_name: string;
}

/**
 * What to tell the person when the database turns a share down, by the
 * SQLSTATE share_tree_with_organization() raises.
 */
function refusal(error: { code?: string; message: string }): { title: string; description: string } {
  switch (error.code) {
    case 'P0002':
      return { title: 'Not found', description: 'No organization with that slug.' };
    case '22023':
      return { title: 'Already owner', description: 'This is the owning organization.' };
    case '23505':
      return { title: 'Already shared', description: `${error.message}.` };
    case '42501':
      return { title: 'Not allowed', description: `${error.message}.` };
    default:
      return { title: 'Error', description: error.message };
  }
}

/** The same for removing a share: remove_tree_share() and remove_tree_share_with_copy(). */
function removalRefusal(error: { code?: string; message: string }): { title: string; description: string } {
  switch (error.code) {
    case 'P0002':
      return { title: 'Already removed', description: 'The tree is no longer shared with that organization.' };
    case '42501':
      return { title: 'Not allowed', description: `${error.message}.` };
    default:
      return { title: 'Error', description: error.message };
  }
}

/** What the toast says once a share is gone. */
function removed(orgName: string, incoming: boolean, keepCopy: boolean, treeName: string): { title: string; description: string } {
  if (incoming) {
    return keepCopy
      ? { title: 'Tree removed', description: `${orgName} now has its own copy of "${treeName}".` }
      : { title: 'Tree removed', description: `"${treeName}" no longer shows in ${orgName}.` };
  }
  return keepCopy
    ? { title: 'Share removed', description: `${orgName} now has its own copy of the tree.` }
    : { title: 'Share removed', description: `${orgName} no longer sees the tree.` };
}

export function ShareTreeDialog({
  treeId,
  treeName,
  open,
  onOpenChange,
  activeOrgId,
  canRemoveShares,
  askToRemove = false,
}: {
  treeId: string;
  treeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The organisation the page is for: a share into it is one another organisation made. */
  activeOrgId: string | null;
  /** Owners and admins, and superusers not simulating a role. The database asks again. */
  canRemoveShares: boolean;
  /**
   * Opened from the delete button of a tree another organisation shared with
   * this one: the question of removing it from here is asked at once. Deleting
   * it is up to the organisation that owns it (store/app/treeOwner.ts).
   */
  askToRemove?: boolean;
}) {
  const [shares, setShares] = useState<Share[]>([]);
  const publicLinksEnabled = usePublicLinksEnabled();
  const [slug, setSlug] = useState('');
  const [loading, setLoading] = useState(false);
  // The share whose removal is being asked about: with a copy, or without.
  const [confirming, setConfirming] = useState<string | null>(null);

  // The database finds and names the other organisation (migration
  // 20261219170000). This dialog used to read organizations itself, which
  // shows a person only the organisations they belong to: sharing with any
  // other said "No organization with that slug", and a share's name came
  // back "Unknown".
  const loadShares = async (askAboutIncoming = false) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc('get_tree_shares', { _tree_id: treeId });
    if (error) { console.error(error); return; }
    const rows = ((data ?? []) as ShareRow[]).map((s) => ({ id: s.share_id, organization_id: s.org_id, org_name: s.org_name }));
    setShares(rows);
    const incoming = rows.find((s) => s.organization_id === activeOrgId);
    if (askAboutIncoming && canRemoveShares && incoming) setConfirming(incoming.id);
  };

  useEffect(() => {
    if (open) loadShares(askToRemove);
  }, [open, treeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const wanted = slug.trim().toLowerCase();
    if (!wanted) return;
    setLoading(true);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc('share_tree_with_organization', {
      _tree_id: treeId,
      _organization_slug: wanted,
    });

    if (error) {
      toast({ ...refusal(error), variant: 'destructive' });
    } else {
      const shared = ((data ?? []) as ShareRow[])[0];
      toast({ title: 'Shared!', description: `Tree shared with ${shared?.org_name ?? wanted}` });
      setSlug('');
      await loadShares();
    }
    setLoading(false);
  };

  // Either side may remove a share: owners and admins of the organisation that
  // owns the tree, or of the one it is shared with (migration 20261220090000).
  // The organisation that loses the tree keeps a copy of it, or does not: a
  // copy suits a tree it worked in, none a share it never wanted, or a share
  // made into the wrong organisation.
  const handleRemove = async (share: Share, keepCopy: boolean) => {
    // A share into the page's own organisation: the tree leaves this page.
    const incoming = share.organization_id === activeOrgId;
    setLoading(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc(keepCopy ? 'remove_tree_share_with_copy' : 'remove_tree_share', {
      _share_id: share.id,
    });
    setConfirming(null);
    if (error) {
      toast({ ...removalRefusal(error), variant: 'destructive' });
      await loadShares();
      setLoading(false);
      return;
    }
    toast(removed(share.org_name, incoming, keepCopy, treeName));
    setLoading(false);
    if (incoming) {
      useAppStore.getState().leaveTree(treeId);
      onOpenChange(false);
      return;
    }
    await loadShares();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-base">Share "{treeName}"</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleAdd} className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="share-tree-org-slug" className="text-xs">Organization slug</Label>
            <Input
              id="share-tree-org-slug"
              value={slug}
              onChange={e => setSlug(e.target.value)}
              placeholder="acme-inc"
              className="h-8 text-sm"
              required
            />
          </div>
          <Button type="submit" size="sm" disabled={loading} className="h-8">
            <Plus className="w-3.5 h-3.5 mr-1" /> Share
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">
          Owners and admins of the other organization find its slug in Organization Settings, under its name.
        </p>

        {shares.length > 0 && (
          <div className="space-y-2 mt-2">
            <Label className="text-xs text-muted-foreground">Shared with</Label>
            {shares.map(share => {
              const incoming = share.organization_id === activeOrgId;
              return (
                <div key={share.id} className="rounded-md bg-muted/50">
                  <div className="flex items-center justify-between py-1.5 px-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">{share.org_name}</span>
                      <Badge variant="outline" className="text-xs">{share.organization_id.slice(0, 8)}</Badge>
                    </div>
                    {/* Plain members see who has the tree, and nothing to remove it with. */}
                    {canRemoveShares && confirming !== share.id && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-destructive"
                        disabled={loading}
                        onClick={() => setConfirming(share.id)}
                        aria-label={incoming ? `Remove from ${share.org_name}` : `Stop sharing with ${share.org_name}`}
                        title={incoming ? `Remove from ${share.org_name}` : `Stop sharing with ${share.org_name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                  {confirming === share.id && (
                    <div className="space-y-2 px-2 pb-2">
                      <p className="text-xs">
                        <span className="font-medium">
                          {incoming ? `Remove "${treeName}" from ${share.org_name}?` : `Stop sharing with ${share.org_name}?`}
                        </span>{' '}
                        <span className="text-muted-foreground">
                          {incoming
                            ? `The organization that shared it keeps the tree. ${share.org_name} can keep a copy of its lists and items.`
                            : `${share.org_name} can keep a copy of the tree's lists and items.`}
                        </span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Button size="sm" variant="outline" className="h-7 text-xs" disabled={loading} onClick={() => handleRemove(share, true)}>
                          {incoming ? 'Remove, keep a copy' : 'Remove, they keep a copy'}
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-xs" disabled={loading} onClick={() => handleRemove(share, false)}>
                          Remove without a copy
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={loading} onClick={() => setConfirming(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {shares.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-2">Not shared with any organizations yet.</p>
        )}

        {/* Absent rather than disabled when the organization does not share
            publicly: there is nothing a member could do with the control. */}
        {publicLinksEnabled && (
          <div className="mt-2 space-y-2 border-t pt-4">
            <Label className="text-xs">Public link</Label>
            <PublicLinkControls treeId={treeId} backlogId={null} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
