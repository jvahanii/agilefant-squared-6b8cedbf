-- Items in a shared tree: the partner organisation could neither load them in
-- time nor save a change to them.
--
-- On 2026-12-19 "Ella Vähäniitty" shared the tree "ellan duunit" with
-- "Agilefant", and twelve job ads of Agilefant's were moved into its lists.
-- In Ella's account the lists stayed empty, and "Failed to save ranking" came
-- up.
--
-- Loading. A load read every item of each partner organisation and kept those
-- in a shared tree: for Ella, all 7,580 of Agilefant's, each one passed
-- through the row policy's functions (has_accessible_tree_assignment and the
-- rest) to find the twelve. That ran past the 8 s statement timeout, the
-- error was dropped, and the shared items were simply not there.
-- shared_work_items() returns just the items of partner organisations that
-- are in this organisation's trees or in trees shared with it -- the ones the
-- select policy lets its members read -- picked by their tree, without
-- checking each of the partner's rows. shared_work_item_ranks() returns
-- their list and board ranks, which are kept under the owning organisation
-- and so were not in the organisation's own rank read either.
--
-- Saving. The app saves items and ranks with an upsert. An upsert is checked
-- against the insert policy even when the row exists and it updates, and the
-- insert policies allowed only members of the row's organisation. So a
-- partner's every change to an item it may edit -- status, name, its place in
-- a list -- was refused ("new row violates row-level security policy"),
-- though the update policies allow it. The insert policies now also allow an
-- item that exists and that the caller may reach (is_work_item_accessible,
-- which reads the stored row: a new item, or someone else's, does not pass),
-- and a rank row for such an item.

BEGIN;

CREATE OR REPLACE FUNCTION public.shared_work_items(_org_id uuid)
 RETURNS SETOF public.work_items
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH caller AS (
    SELECT public.current_user_id() AS uid
  ),
  allowed AS (
    SELECT 1 FROM caller
     WHERE COALESCE(public.is_member_of(caller.uid, _org_id), false)
        OR COALESCE(public.is_superuser(caller.uid), false)
  ),
  -- This organisation's own trees, and the trees shared with it.
  trees AS (
    SELECT bt.id FROM public.backlog_trees bt WHERE bt.organization_id = _org_id
    UNION
    SELECT s.tree_id FROM public.backlog_tree_shares s WHERE s.organization_id = _org_id
  ),
  -- The organisations its trees are shared with, and those sharing theirs with it.
  partners AS (
    SELECT s.organization_id AS org
      FROM public.backlog_tree_shares s
      JOIN public.backlog_trees bt ON bt.id = s.tree_id
     WHERE bt.organization_id = _org_id
    UNION
    SELECT bt.organization_id
      FROM public.backlog_tree_shares s
      JOIN public.backlog_trees bt ON bt.id = s.tree_id
     WHERE s.organization_id = _org_id
  )
  SELECT w.*
    FROM public.work_items w
   WHERE EXISTS (SELECT 1 FROM allowed)
     AND w.organization_id IN (SELECT org FROM partners)
     AND w.organization_id <> _org_id
     AND w.backlog_assignments ?| ARRAY(SELECT id FROM trees)
$function$;

CREATE OR REPLACE FUNCTION public.shared_work_item_ranks(_org_id uuid)
 RETURNS TABLE(board boolean, work_item_id text, backlog_id text, rank double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH items AS (
    SELECT s.id FROM public.shared_work_items(_org_id) s
  )
  SELECT false, r.work_item_id, r.backlog_id, r.rank::double precision
    FROM public.work_item_backlog_ranks r
   WHERE r.work_item_id IN (SELECT id FROM items)
  UNION ALL
  SELECT true, r.work_item_id, r.backlog_id, r.rank
    FROM public.work_item_board_ranks r
   WHERE r.work_item_id IN (SELECT id FROM items)
$function$;

REVOKE ALL ON FUNCTION public.shared_work_items(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.shared_work_item_ranks(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shared_work_items(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.shared_work_item_ranks(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Org members and shared can insert" ON public.work_items;
CREATE POLICY "Org members and shared can insert" ON public.work_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_member_of((SELECT public.current_user_id()), organization_id)
    OR public.is_superuser((SELECT public.current_user_id()))
    OR public.is_work_item_accessible((SELECT public.current_user_id()), id)
  );

DROP POLICY IF EXISTS "Org members can insert ranks" ON public.work_item_backlog_ranks;
CREATE POLICY "Org members can insert ranks" ON public.work_item_backlog_ranks
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_member_of((SELECT public.current_user_id()), organization_id)
    OR public.is_superuser((SELECT public.current_user_id()))
    OR public.is_work_item_accessible((SELECT public.current_user_id()), work_item_id)
  );

DROP POLICY IF EXISTS "Org members can insert board ranks" ON public.work_item_board_ranks;
CREATE POLICY "Org members can insert board ranks" ON public.work_item_board_ranks
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_member_of((SELECT public.current_user_id()), organization_id)
    OR public.is_superuser((SELECT public.current_user_id()))
    OR public.is_work_item_accessible((SELECT public.current_user_id()), work_item_id)
  );

COMMIT;
