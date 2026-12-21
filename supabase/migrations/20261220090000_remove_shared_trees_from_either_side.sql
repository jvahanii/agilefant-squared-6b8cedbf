-- Remove a shared tree from either side, with or without a copy.
--
-- Since 20261219170000 anyone who may share a tree can share it into any
-- organisation whose slug they know, and that organisation is not asked. But
-- only the owning side could remove a share: remove_tree_share_with_copy() and
-- the delete policy on backlog_tree_shares allowed owners and admins of the
-- organisation that owns the tree, and superusers. The receiving organisation's
-- Share dialog showed a remove button all the same, and it failed with
-- "Permission denied". 20260402133720 had allowed the receiving side
-- ("Participants can delete shares"), but the function was rewritten for the
-- owning side only that same day (20260402163321), and the live policy is the
-- owner-only one again (20260910123000 recreated it from the live catalog).
--
-- Now owners and admins of either organisation can remove a share, and
-- superusers as before. can_remove_tree_share() is that rule, and the two
-- functions and the delete policy all ask it, so they cannot drift apart again.
-- Plain members of either side still cannot.
--
-- Removing can keep a copy for the organisation that loses the tree, or not:
--
-- * remove_tree_share_with_copy() keeps one, as every removal did until now.
--   It is the live definition (pg_get_functiondef, 2026-12-20) with three
--   changes: the rule above; SQLSTATEs the dialog can tell apart (P0002 for a
--   share that is gone, 42501 for one the caller may not remove); and the share
--   row locked, so the two sides removing it at once make one copy, not two.
-- * remove_tree_share() is new and keeps none: the share goes, and nothing is
--   copied. It suits a share that was never wanted. On the owning side it
--   undoes a mistake: a tree shared into the wrong organisation, through a
--   mistyped slug, used to stay with that organisation as a copy when the share
--   was removed again.

BEGIN;

-- Whether the caller may remove a share of _tree_id with _organization_id:
-- an owner or admin of the organisation that owns the tree, or of the one it is
-- shared with, or a superuser. False for a caller the database cannot identify.
CREATE OR REPLACE FUNCTION public.can_remove_tree_share(_tree_id text, _organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT public.current_user_id() AS id)
  SELECT public.is_tree_admin(me.id, _tree_id)
      OR public.has_org_role(me.id, _organization_id, 'owner')
      OR public.has_org_role(me.id, _organization_id, 'admin')
      OR public.is_superuser(me.id)
    FROM me
$function$;

CREATE OR REPLACE FUNCTION public.remove_tree_share_with_copy(_share_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _tree_id text;
  _org_id uuid;
  _new_tree_id text;
  _new_backlog_id text;
  _new_wi_id text;
  _rec record;
BEGIN
  PERFORM set_config('burnups.skip_history', 'on', true);

  -- Locked, so that the two sides removing it at once make one copy, not two.
  SELECT tree_id, organization_id INTO _tree_id, _org_id
  FROM backlog_tree_shares
  WHERE id = _share_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Share not found' USING ERRCODE = 'P0002';
  END IF;

  -- Either side: the organisation that owns the tree, or the one it is shared with.
  IF NOT public.can_remove_tree_share(_tree_id, _org_id) THEN
    RAISE EXCEPTION 'Only an owner or admin of either organization can remove this share'
      USING ERRCODE = '42501';
  END IF;

  _new_tree_id := _org_id::text || '::' || gen_random_uuid()::text;

  INSERT INTO backlog_trees (id, name, organization_id, rank)
  SELECT _new_tree_id, name, _org_id, rank
  FROM backlog_trees
  WHERE id = _tree_id;

  CREATE TEMP TABLE _backlog_id_map (old_id text, new_id text) ON COMMIT DROP;

  FOR _rec IN
    SELECT id, name, parent_id, rank
    FROM backlogs
    WHERE tree_id = _tree_id
    ORDER BY rank
  LOOP
    _new_backlog_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _backlog_id_map (old_id, new_id) VALUES (_rec.id, _new_backlog_id);

    INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id)
    VALUES (
      _new_backlog_id,
      _rec.name,
      _new_tree_id,
      NULL,
      _rec.rank,
      _org_id
    );
  END LOOP;

  UPDATE backlogs b
  SET parent_id = pm.new_id
  FROM _backlog_id_map bm
  JOIN backlogs orig ON orig.id = bm.old_id
  JOIN _backlog_id_map pm ON pm.old_id = orig.parent_id
  WHERE b.id = bm.new_id
    AND orig.parent_id IS NOT NULL;

  CREATE TEMP TABLE _wi_id_map (old_id text, new_id text) ON COMMIT DROP;

  FOR _rec IN
    SELECT id, title, description, points, status, parent_id, backlog_assignments, rank,
           respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at
    FROM work_items
    WHERE backlog_assignments ? _tree_id
    ORDER BY rank
  LOOP
    _new_wi_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _wi_id_map (old_id, new_id) VALUES (_rec.id, _new_wi_id);

    INSERT INTO work_items (id, title, description, points, status, parent_id,
                            backlog_assignments, rank, organization_id,
                            respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at)
    VALUES (
      _new_wi_id,
      _rec.title,
      _rec.description,
      _rec.points,
      _rec.status,
      NULL,
      jsonb_build_object(
        _new_tree_id,
        COALESCE(
          (SELECT new_id FROM _backlog_id_map WHERE old_id = (_rec.backlog_assignments ->> _tree_id)),
          _rec.backlog_assignments ->> _tree_id
        )
      ),
      _rec.rank,
      _org_id,
      _rec.respawn_enabled,
      _rec.respawn_interval_days,
      _rec.respawn_hour,
      _rec.respawn_minute,
      _rec.respawn_last_triggered_at
    );
  END LOOP;

  UPDATE work_items wi
  SET parent_id = wm.new_id
  FROM _wi_id_map wm_child
  JOIN work_items orig ON orig.id = wm_child.old_id
  JOIN _wi_id_map wm ON wm.old_id = orig.parent_id
  WHERE wi.id = wm_child.new_id
    AND orig.parent_id IS NOT NULL;

  DELETE FROM backlog_tree_shares WHERE id = _share_id;
END;
$function$;

-- The same, keeping no copy: the share goes, and nothing else changes.
CREATE OR REPLACE FUNCTION public.remove_tree_share(_share_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _tree_id text;
  _org_id uuid;
BEGIN
  SELECT s.tree_id, s.organization_id INTO _tree_id, _org_id
    FROM public.backlog_tree_shares s
   WHERE s.id = _share_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Share not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_remove_tree_share(_tree_id, _org_id) THEN
    RAISE EXCEPTION 'Only an owner or admin of either organization can remove this share'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.backlog_tree_shares WHERE id = _share_id;
END;
$function$;

-- A share deleted directly, rather than through the functions, by the same rule.
DROP POLICY IF EXISTS "Owner org admins can delete shares" ON public.backlog_tree_shares;
DROP POLICY IF EXISTS "Owners and admins of either organization can delete shares" ON public.backlog_tree_shares;
CREATE POLICY "Owners and admins of either organization can delete shares" ON public.backlog_tree_shares
  FOR DELETE TO authenticated
  USING (public.can_remove_tree_share(tree_id, organization_id));

-- Signed-in callers only (20261112090000 already keeps new functions from anon).
REVOKE ALL ON FUNCTION public.can_remove_tree_share(text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_tree_share(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_tree_share_with_copy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_remove_tree_share(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_tree_share(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_tree_share_with_copy(uuid) TO authenticated, service_role;

COMMIT;
