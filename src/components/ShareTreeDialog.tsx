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

export function ShareTreeDialog({
  treeId,
  treeName,
  open,
  onOpenChange,
}: {
  treeId: string;
  treeName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [shares, setShares] = useState<Share[]>([]);
  const publicLinksEnabled = usePublicLinksEnabled();
  const [slug, setSlug] = useState('');
  const [loading, setLoading] = useState(false);

  // The database finds and names the other organisation (migration
  // 20261219170000). This dialog used to read organizations itself, which
  // shows a person only the organisations they belong to: sharing with any
  // other said "No organization with that slug", and a share's name came
  // back "Unknown".
  const loadShares = async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc('get_tree_shares', { _tree_id: treeId });
    if (error) { console.error(error); return; }
    setShares(
      ((data ?? []) as ShareRow[]).map((s) => ({ id: s.share_id, organization_id: s.org_id, org_name: s.org_name })),
    );
  };

  useEffect(() => {
    if (open) loadShares();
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

  const handleRemove = async (shareId: string) => {
    setLoading(true);
    // Use the RPC function so that the leaving org gets a copy of the tree
    // before the share is deleted (no data is lost).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc('remove_tree_share_with_copy', { _share_id: shareId });
    if (error) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } else {
      toast({ title: 'Share removed', description: 'The organization now has its own independent copy of the tree.' });
      await loadShares();
    }
    setLoading(false);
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
            {shares.map(share => (
              <div key={share.id} className="flex items-center justify-between py-1.5 px-2 rounded-md bg-muted/50">
                <div className="flex items-center gap-2">
                  <span className="text-sm">{share.org_name}</span>
                  <Badge variant="outline" className="text-xs">{share.organization_id.slice(0, 8)}</Badge>
                </div>
                <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive" disabled={loading} onClick={() => handleRemove(share.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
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
