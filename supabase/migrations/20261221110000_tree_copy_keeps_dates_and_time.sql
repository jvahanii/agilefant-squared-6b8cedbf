-- The copy a share's removal leaves keeps deadlines, dates and logged time.
--
-- remove_tree_share_with_copy() (20261220090000) gives the organisation that
-- loses a shared tree a copy of it. The copy left out each item's deadline and
-- its created, start and end dates, so every copied item had no deadline and
-- was dated the day of the copy. And the time the organisation had logged on
-- the tree stayed on the original's items, lists and tree, which it no longer
-- sees.
--
-- Now:
--
-- * Each copied item keeps its deadline, created_on, started_on and ended_on,
--   empty where the original's is.
-- * Each copied list keeps its two date switches, created_dates_enabled and
--   start_end_dates_enabled, so the dates show on the lists they showed on.
--   Whether they show at all is still the organisation's own setting.
-- * The leaving organisation's own time entries on the tree's items, on its
--   lists and on the tree itself move to the copy: moved, not copied, so no
--   time is counted twice. Other organisations' entries stay as they are and
--   are not copied: only members of the organisation that logged an entry can
--   read it, so the leaving organisation never saw them. Time on an item that
--   another tree the organisation keeps still shows stays on that item.
--
-- The rest is the live definition (pg_get_functiondef, 2026-12-21), unchanged.
-- remove_tree_share(), which keeps no copy, is unchanged.

BEGIN;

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
    SELECT id, name, parent_id, rank, created_dates_enabled, start_end_dates_enabled
    FROM backlogs
    WHERE tree_id = _tree_id
    ORDER BY rank
  LOOP
    _new_backlog_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _backlog_id_map (old_id, new_id) VALUES (_rec.id, _new_backlog_id);

    INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id,
                          created_dates_enabled, start_end_dates_enabled)
    VALUES (
      _new_backlog_id,
      _rec.name,
      _new_tree_id,
      NULL,
      _rec.rank,
      _org_id,
      _rec.created_dates_enabled,
      _rec.start_end_dates_enabled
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
           respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at,
           deadline, created_on, started_on, ended_on
    FROM work_items
    WHERE backlog_assignments ? _tree_id
    ORDER BY rank
  LOOP
    _new_wi_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _wi_id_map (old_id, new_id) VALUES (_rec.id, _new_wi_id);

    INSERT INTO work_items (id, title, description, points, status, parent_id,
                            backlog_assignments, rank, organization_id,
                            respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at,
                            deadline, created_on, started_on, ended_on)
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
      _rec.respawn_last_triggered_at,
      _rec.deadline,
      _rec.created_on,
      _rec.started_on,
      _rec.ended_on
    );
  END LOOP;

  UPDATE work_items wi
  SET parent_id = wm.new_id
  FROM _wi_id_map wm_child
  JOIN work_items orig ON orig.id = wm_child.old_id
  JOIN _wi_id_map wm ON wm.old_id = orig.parent_id
  WHERE wi.id = wm_child.new_id
    AND orig.parent_id IS NOT NULL;

  -- The leaving organisation's own logged time on the tree moves to its copy:
  -- time on an item, on a list, or on the tree itself. Only its own: other
  -- organisations' entries are readable by their members alone, so they stay
  -- where they are, and nothing is copied. Time on an item that another tree
  -- the organisation keeps still shows stays on that item.
  UPDATE time_entries te
  SET work_item_id = COALESCE((SELECT wm.new_id FROM _wi_id_map wm WHERE wm.old_id = te.work_item_id), te.work_item_id),
      backlog_id = COALESCE((SELECT bm.new_id FROM _backlog_id_map bm WHERE bm.old_id = te.backlog_id), te.backlog_id),
      tree_id = CASE WHEN te.tree_id = _tree_id THEN _new_tree_id ELSE te.tree_id END
  WHERE te.organization_id = _org_id
    AND CASE
          WHEN te.work_item_id IS NOT NULL THEN
            te.work_item_id IN (SELECT old_id FROM _wi_id_map)
            AND NOT EXISTS (
              SELECT 1
              FROM work_items w, jsonb_object_keys(w.backlog_assignments) k
              WHERE w.id = te.work_item_id
                AND k <> _tree_id
                AND (EXISTS (SELECT 1 FROM backlog_trees bt WHERE bt.id = k AND bt.organization_id = _org_id)
                     OR EXISTS (SELECT 1 FROM backlog_tree_shares s WHERE s.tree_id = k AND s.organization_id = _org_id)))
          ELSE te.backlog_id IN (SELECT old_id FROM _backlog_id_map) OR te.tree_id = _tree_id
        END;

  DELETE FROM backlog_tree_shares WHERE id = _share_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_tree_share_with_copy(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_tree_share_with_copy(uuid) TO authenticated, service_role;

COMMIT;
