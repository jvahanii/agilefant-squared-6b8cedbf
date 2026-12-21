-- The copy a share's removal leaves keeps ratings and links too.
--
-- remove_tree_share_with_copy() kept each item's deadline, dates and the
-- leaving organisation's logged time (20261221110000), but not its rating or
-- its links. Now:
--
-- * Each copied item keeps its rating, and each copied list its
--   ratings_enabled switch, so the ratings show on the lists they showed on.
--   Whether they show at all is still the organisation's own setting.
-- * Each copied item keeps its links: every link on the original, whichever
--   organisation added it, as the leaving organisation could read them all
--   while the tree was shared (is_work_item_accessible). The originals keep
--   theirs. A Jira issue's link is copied as a plain link, without its
--   jira_issue_link: no Jira space syncs the copy, and a later one would take
--   a marked link for its own.
--
-- Links can number in the thousands, so the copy now sends no realtime
-- message a row (agilefant.quiet, as a public list copied in does,
-- 20261117100000). Removing the share still sends its message, after the
-- copy, and that has the app on each side reload: the copy arrives with it.
-- The leaving organisation's moved time entries still send theirs.
--
-- The rest is the live definition (pg_get_functiondef, 2026-12-21), unchanged.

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
  _was_quiet text;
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

  -- The copy sends no message a row: removing the share, below, has the app
  -- on each side reload, which brings the copy (20261117100000).
  _was_quiet := coalesce(current_setting('agilefant.quiet', true), '');
  PERFORM set_config('agilefant.quiet', 'on', true);

  _new_tree_id := _org_id::text || '::' || gen_random_uuid()::text;

  INSERT INTO backlog_trees (id, name, organization_id, rank)
  SELECT _new_tree_id, name, _org_id, rank
  FROM backlog_trees
  WHERE id = _tree_id;

  CREATE TEMP TABLE _backlog_id_map (old_id text, new_id text) ON COMMIT DROP;

  FOR _rec IN
    SELECT id, name, parent_id, rank, created_dates_enabled, start_end_dates_enabled, ratings_enabled
    FROM backlogs
    WHERE tree_id = _tree_id
    ORDER BY rank
  LOOP
    _new_backlog_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _backlog_id_map (old_id, new_id) VALUES (_rec.id, _new_backlog_id);

    INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id,
                          created_dates_enabled, start_end_dates_enabled, ratings_enabled)
    VALUES (
      _new_backlog_id,
      _rec.name,
      _new_tree_id,
      NULL,
      _rec.rank,
      _org_id,
      _rec.created_dates_enabled,
      _rec.start_end_dates_enabled,
      _rec.ratings_enabled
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
           deadline, created_on, started_on, ended_on, rating
    FROM work_items
    WHERE backlog_assignments ? _tree_id
    ORDER BY rank
  LOOP
    _new_wi_id := _org_id::text || '::' || gen_random_uuid()::text;
    INSERT INTO _wi_id_map (old_id, new_id) VALUES (_rec.id, _new_wi_id);

    INSERT INTO work_items (id, title, description, points, status, parent_id,
                            backlog_assignments, rank, organization_id,
                            respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at,
                            deadline, created_on, started_on, ended_on, rating)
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
      _rec.ended_on,
      _rec.rating
    );
  END LOOP;

  UPDATE work_items wi
  SET parent_id = wm.new_id
  FROM _wi_id_map wm_child
  JOIN work_items orig ON orig.id = wm_child.old_id
  JOIN _wi_id_map wm ON wm.old_id = orig.parent_id
  WHERE wi.id = wm_child.new_id
    AND orig.parent_id IS NOT NULL;

  -- Every link on the copied items, whoever added it: the leaving organisation
  -- could read them all (is_work_item_accessible). A Jira issue's link becomes
  -- a plain link, as no Jira space syncs the copy.
  INSERT INTO work_item_hyperlinks (work_item_id, url, alt_text, rank, organization_id, created_at)
  SELECT wm.new_id, h.url, h.alt_text, h.rank, _org_id, h.created_at
  FROM work_item_hyperlinks h
  JOIN _wi_id_map wm ON wm.old_id = h.work_item_id;

  PERFORM set_config('agilefant.quiet', _was_quiet, true);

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
