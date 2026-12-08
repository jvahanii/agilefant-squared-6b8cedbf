-- Restoring a whole large organisation (2026-12-08).
--
-- Restore wrote every row with its own statement and checked each one against
-- arrays of up to 7,000 ids, scanning the whole array every time. So the cost
-- grew with the square of the organisation's size, and every statement-level
-- trigger fired once per row. Restoring the largest organisation (6,953 items)
-- in full took 32 s in copy mode and about a minute in overwrite mode, while
-- PostgREST cancels a call after 8 s. The load also made the instance's other
-- services briefly unhealthy.
--
-- Now the backup's rows are first read into keyed temporary tables (dropped at
-- commit), and each table is restored by one statement that joins them. What
-- is restored, in which mode and scope, is unchanged; so are the permission
-- check and the counts returned. The id arrays remain for the overwrite
-- deletes and the counts.
--
-- Most of the remaining time went to live updates: every row written sent its
-- own realtime message. The restore now runs with agilefant.quiet on and sends
-- one organization_restored message at the end, to this organisation and those
-- its trees are shared with; the app reloads on it. Measured on a 1,807-item
-- organisation: copy 10 s -> 2.1 s, merge 9 s -> 1.0 s, overwrite 17 s -> 4.0 s.
--
-- A merge also leaves alone the rows that already hold the backup's values:
-- rewriting all 6,954 items and 7,893 ranks of the largest organisation, most
-- of them unchanged, took 30 s; skipping them, 4 s. Copy there takes 6 s.
--
-- The function also carries its own statement_timeout. PostgREST applies a
-- function's own setting instead of the role's 8 s (checked 2026-12-08 with a
-- 10 s call), so a large restore is not cut off half way through its work.

CREATE OR REPLACE FUNCTION public.restore_organization_backup(_backup_id uuid, _scope jsonb DEFAULT '{"type": "all"}'::jsonb, _mode text DEFAULT 'merge'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '90s'
AS $function$
DECLARE
  _org_id uuid;
  _caller uuid;
  _scope_type text;
  _scope_ids text[];
  _tree_ids text[];
  _backlog_ids text[];
  _work_item_ids text[];
  _counts jsonb := '{}'::jsonb;
  _suffix text;
  _has_statuses boolean;
  _was_quiet text;
  _notify uuid[];
  _o uuid;
BEGIN
  PERFORM set_config('burnups.skip_history', 'on', true);
  _caller := public.current_user_id();

  SELECT organization_id INTO _org_id
  FROM public.organization_backups
  WHERE id = _backup_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Backup not found';
  END IF;

  IF _caller IS NULL OR NOT (
    has_org_role(_caller, _org_id, 'owner'::app_role)
    OR has_org_role(_caller, _org_id, 'admin'::app_role)
    OR is_superuser(_caller)
  ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  IF _mode NOT IN ('overwrite','merge','copy') THEN
    RAISE EXCEPTION 'Invalid mode: %', _mode;
  END IF;

  -- No live update per row: one organization_restored message at the end has
  -- every open app reload instead.
  _was_quiet := coalesce(current_setting('agilefant.quiet', true), '');
  PERFORM set_config('agilefant.quiet', 'on', true);

  _scope_type := COALESCE(_scope->>'type', 'all');
  IF _scope_type NOT IN ('all','trees','backlogs') THEN
    RAISE EXCEPTION 'Invalid scope type: %', _scope_type;
  END IF;

  IF _scope_type IN ('trees','backlogs') THEN
    SELECT array_agg(x) INTO _scope_ids FROM jsonb_array_elements_text(COALESCE(_scope->'ids','[]'::jsonb)) x;
    IF _scope_ids IS NULL OR array_length(_scope_ids,1) = 0 THEN
      RAISE EXCEPTION 'Scope ids required for scope type %', _scope_type;
    END IF;
  END IF;

  -- The backup's rows, read once each into keyed tables. A backup holds each
  -- id once; DISTINCT ON keeps one statement from meeting a row twice anyway.
  DROP TABLE IF EXISTS pg_temp._rb_trees, pg_temp._rb_backlogs, pg_temp._rb_statuses, pg_temp._rb_items,
    pg_temp._rb_ranks, pg_temp._rb_links, pg_temp._rb_teams, pg_temp._rb_labels, pg_temp._rb_label_assignments,
    pg_temp._rs_trees, pg_temp._rs_backlogs, pg_temp._rs_items,
    pg_temp._rm_trees, pg_temp._rm_backlogs, pg_temp._rm_items;

  CREATE TEMP TABLE _rb_trees ON COMMIT DROP AS
    SELECT DISTINCT ON (t->>'id') t->>'id' AS id, t AS j
      FROM public.organization_backup_rows(_backup_id, 'backlog_trees') t WHERE t->>'id' IS NOT NULL;
  CREATE TEMP TABLE _rb_backlogs ON COMMIT DROP AS
    SELECT DISTINCT ON (b->>'id') b->>'id' AS id, b->>'tree_id' AS tree_id, b AS j
      FROM public.organization_backup_rows(_backup_id, 'backlogs') b WHERE b->>'id' IS NOT NULL;
  CREATE TEMP TABLE _rb_items ON COMMIT DROP AS
    SELECT DISTINCT ON (w->>'id') w->>'id' AS id, w AS j
      FROM public.organization_backup_rows(_backup_id, 'work_items') w WHERE w->>'id' IS NOT NULL;
  ALTER TABLE _rb_trees ADD PRIMARY KEY (id);
  ALTER TABLE _rb_backlogs ADD PRIMARY KEY (id);
  ALTER TABLE _rb_items ADD PRIMARY KEY (id);
  ANALYZE _rb_trees;
  ANALYZE _rb_backlogs;
  ANALYZE _rb_items;

  IF _scope_type = 'all' THEN
    SELECT array_agg(id) INTO _tree_ids FROM _rb_trees;
    SELECT array_agg(id) INTO _backlog_ids FROM _rb_backlogs;
    SELECT array_agg(id) INTO _work_item_ids FROM _rb_items;
  ELSIF _scope_type = 'trees' THEN
    _tree_ids := _scope_ids;
    SELECT array_agg(b.id) INTO _backlog_ids
    FROM _rb_backlogs b
    WHERE b.tree_id = ANY(_tree_ids);
    SELECT array_agg(w.id) INTO _work_item_ids
    FROM _rb_items w
    WHERE EXISTS (SELECT 1 FROM unnest(_tree_ids) tid WHERE (w.j->'backlog_assignments') ? tid);
  ELSE
    _backlog_ids := _scope_ids;
    SELECT array_agg(DISTINCT b.tree_id) INTO _tree_ids
    FROM _rb_backlogs b
    WHERE b.id = ANY(_backlog_ids);
    SELECT array_agg(w.id) INTO _work_item_ids
    FROM _rb_items w
    WHERE EXISTS (
      SELECT 1 FROM jsonb_each_text(w.j->'backlog_assignments') kv
      WHERE kv.value = ANY(_backlog_ids)
    );
  END IF;

  _tree_ids := COALESCE(_tree_ids, ARRAY[]::text[]);
  _backlog_ids := COALESCE(_backlog_ids, ARRAY[]::text[]);
  _work_item_ids := COALESCE(_work_item_ids, ARRAY[]::text[]);

  -- Who to tell when done: this organisation and those its trees are shared
  -- with, read before an overwrite deletes anything.
  _notify := ARRAY[_org_id] || public.realtime_tree_orgs(_tree_ids);

  -- The ids in scope, keyed, so that every statement below joins instead of
  -- scanning an array for each row.
  CREATE TEMP TABLE _rs_trees (id text PRIMARY KEY) ON COMMIT DROP;
  CREATE TEMP TABLE _rs_backlogs (id text PRIMARY KEY) ON COMMIT DROP;
  CREATE TEMP TABLE _rs_items (id text PRIMARY KEY) ON COMMIT DROP;
  INSERT INTO _rs_trees SELECT DISTINCT x FROM unnest(_tree_ids) x WHERE x IS NOT NULL;
  INSERT INTO _rs_backlogs SELECT DISTINCT x FROM unnest(_backlog_ids) x WHERE x IS NOT NULL;
  INSERT INTO _rs_items SELECT DISTINCT x FROM unnest(_work_item_ids) x WHERE x IS NOT NULL;
  ANALYZE _rs_trees;
  ANALYZE _rs_backlogs;
  ANALYZE _rs_items;

  _has_statuses := public.organization_backup_has(_backup_id, 'backlog_statuses');
  CREATE TEMP TABLE _rb_statuses ON COMMIT DROP AS
    SELECT bs->>'backlog_id' AS backlog_id, bs->>'key' AS key, bs AS j
      FROM public.organization_backup_rows(_backup_id, 'backlog_statuses') bs;
  CREATE TEMP TABLE _rb_ranks ON COMMIT DROP AS
    SELECT DISTINCT ON (r->>'id') r->>'work_item_id' AS work_item_id, r->>'backlog_id' AS backlog_id, r AS j
      FROM public.organization_backup_rows(_backup_id, 'work_item_backlog_ranks') r;
  CREATE TEMP TABLE _rb_links ON COMMIT DROP AS
    SELECT DISTINCT ON (h->>'id') h->>'work_item_id' AS work_item_id, h AS j
      FROM public.organization_backup_rows(_backup_id, 'work_item_hyperlinks') h;
  CREATE TEMP TABLE _rb_teams ON COMMIT DROP AS
    SELECT DISTINCT ON (a->>'id') a->>'work_item_id' AS work_item_id, a AS j
      FROM public.organization_backup_rows(_backup_id, 'work_item_team_assignments') a;
  CREATE TEMP TABLE _rb_labels ON COMMIT DROP AS
    SELECT DISTINCT ON (l->>'id') l AS j
      FROM public.organization_backup_rows(_backup_id, 'labels') l;
  CREATE TEMP TABLE _rb_label_assignments ON COMMIT DROP AS
    SELECT DISTINCT ON (la->>'id') la->>'entity_type' AS entity_type, la->>'entity_id' AS entity_id, la AS j
      FROM public.organization_backup_rows(_backup_id, 'label_assignments') la;
  ANALYZE _rb_statuses;
  ANALYZE _rb_ranks;
  ANALYZE _rb_links;
  ANALYZE _rb_teams;
  ANALYZE _rb_labels;
  ANALYZE _rb_label_assignments;

  IF _mode = 'overwrite' THEN
    IF array_length(_work_item_ids,1) > 0 THEN
      DELETE FROM label_assignments WHERE organization_id = _org_id AND entity_type = 'work_item' AND entity_id = ANY(_work_item_ids);
      DELETE FROM work_item_hyperlinks WHERE organization_id = _org_id AND work_item_id = ANY(_work_item_ids);
      DELETE FROM work_item_team_assignments WHERE organization_id = _org_id AND work_item_id = ANY(_work_item_ids);
      DELETE FROM work_item_backlog_ranks WHERE organization_id = _org_id AND work_item_id = ANY(_work_item_ids);
      DELETE FROM work_items WHERE organization_id = _org_id AND id = ANY(_work_item_ids);
    END IF;
    IF array_length(_backlog_ids,1) > 0 THEN
      DELETE FROM work_item_backlog_ranks WHERE organization_id = _org_id AND backlog_id = ANY(_backlog_ids);
      DELETE FROM label_assignments WHERE organization_id = _org_id AND entity_type = 'backlog' AND entity_id = ANY(_backlog_ids);
      DELETE FROM backlog_statuses WHERE backlog_id = ANY(_backlog_ids);
      DELETE FROM backlogs WHERE organization_id = _org_id AND id = ANY(_backlog_ids);
    END IF;
    IF _scope_type IN ('all','trees') AND array_length(_tree_ids,1) > 0 THEN
      DELETE FROM backlog_tree_shares WHERE tree_id = ANY(_tree_ids);
      DELETE FROM backlog_trees WHERE organization_id = _org_id AND id = ANY(_tree_ids);
    END IF;
  END IF;

  IF _mode IN ('overwrite','merge') THEN
    IF _scope_type IN ('all','trees') THEN
      INSERT INTO backlog_trees (id, name, organization_id, rank)
      SELECT t.id, t.j->>'name', _org_id, COALESCE((t.j->>'rank')::int, 0)
        FROM _rb_trees t JOIN _rs_trees s ON s.id = t.id
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        rank = EXCLUDED.rank
      WHERE (backlog_trees.name, backlog_trees.rank) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.rank);
    END IF;

    INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id)
    SELECT b.id, b.j->>'name', b.tree_id, NULL, COALESCE((b.j->>'rank')::int, 0), _org_id
      FROM _rb_backlogs b JOIN _rs_backlogs s ON s.id = b.id
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      tree_id = EXCLUDED.tree_id,
      rank = EXCLUDED.rank
    WHERE (backlogs.name, backlogs.tree_id, backlogs.rank) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.tree_id, EXCLUDED.rank);
    UPDATE backlogs x SET parent_id = b.j->>'parent_id'
      FROM _rb_backlogs b JOIN _rs_backlogs s ON s.id = b.id
     WHERE x.id = b.id AND (b.j->>'parent_id') IS NOT NULL
       AND x.parent_id IS DISTINCT FROM (b.j->>'parent_id');

    IF _has_statuses THEN
      INSERT INTO backlog_statuses (id, backlog_id, key, label, color, rank)
      SELECT DISTINCT ON (bs.backlog_id, bs.key)
             (bs.j->>'id')::uuid, bs.backlog_id, bs.key, bs.j->>'label', bs.j->>'color', COALESCE((bs.j->>'rank')::int, 0)
        FROM _rb_statuses bs JOIN _rs_backlogs s ON s.id = bs.backlog_id
      ON CONFLICT (backlog_id, key) DO UPDATE SET
        label = EXCLUDED.label,
        color = EXCLUDED.color,
        rank = EXCLUDED.rank
      WHERE (backlog_statuses.label, backlog_statuses.color, backlog_statuses.rank)
            IS DISTINCT FROM (EXCLUDED.label, EXCLUDED.color, EXCLUDED.rank);
    END IF;

    INSERT INTO work_items (id, title, description, points, status, parent_id, backlog_assignments, rank, organization_id,
                            respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at)
    SELECT
      w.id,
      w.j->>'title',
      w.j->>'description',
      NULLIF(w.j->>'points','')::int,
      COALESCE(w.j->>'status','not_started'),
      NULL,
      COALESCE(w.j->'backlog_assignments','{}'::jsonb),
      COALESCE((w.j->>'rank')::int, 0),
      _org_id,
      COALESCE((w.j->>'respawn_enabled')::boolean, false),
      NULLIF(w.j->>'respawn_interval_days','')::int,
      NULLIF(w.j->>'respawn_hour','')::int,
      NULLIF(w.j->>'respawn_minute','')::int,
      NULLIF(w.j->>'respawn_last_triggered_at','')::timestamptz
    FROM _rb_items w JOIN _rs_items s ON s.id = w.id
    ON CONFLICT (id) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      points = EXCLUDED.points,
      status = EXCLUDED.status,
      backlog_assignments = EXCLUDED.backlog_assignments,
      rank = EXCLUDED.rank,
      respawn_enabled = EXCLUDED.respawn_enabled,
      respawn_interval_days = EXCLUDED.respawn_interval_days,
      respawn_hour = EXCLUDED.respawn_hour,
      respawn_minute = EXCLUDED.respawn_minute,
      respawn_last_triggered_at = EXCLUDED.respawn_last_triggered_at
    WHERE (work_items.title, work_items.description, work_items.points, work_items.status,
           work_items.backlog_assignments, work_items.rank, work_items.respawn_enabled,
           work_items.respawn_interval_days, work_items.respawn_hour, work_items.respawn_minute,
           work_items.respawn_last_triggered_at)
          IS DISTINCT FROM
          (EXCLUDED.title, EXCLUDED.description, EXCLUDED.points, EXCLUDED.status,
           EXCLUDED.backlog_assignments, EXCLUDED.rank, EXCLUDED.respawn_enabled,
           EXCLUDED.respawn_interval_days, EXCLUDED.respawn_hour, EXCLUDED.respawn_minute,
           EXCLUDED.respawn_last_triggered_at);
    UPDATE work_items x SET parent_id = w.j->>'parent_id'
      FROM _rb_items w JOIN _rs_items s ON s.id = w.id
     WHERE x.id = w.id AND (w.j->>'parent_id') IS NOT NULL
       AND x.parent_id IS DISTINCT FROM (w.j->>'parent_id');

    INSERT INTO work_item_backlog_ranks (id, work_item_id, backlog_id, rank, organization_id)
    SELECT (r.j->>'id')::uuid, r.work_item_id, r.backlog_id, COALESCE((r.j->>'rank')::int, 0), _org_id
      FROM _rb_ranks r
      JOIN _rs_items si ON si.id = r.work_item_id
      JOIN _rs_backlogs sb ON sb.id = r.backlog_id
    ON CONFLICT (id) DO UPDATE SET rank = EXCLUDED.rank
    WHERE work_item_backlog_ranks.rank IS DISTINCT FROM EXCLUDED.rank;

    INSERT INTO work_item_hyperlinks (id, work_item_id, url, alt_text, rank, organization_id)
    SELECT (h.j->>'id')::uuid, h.work_item_id, h.j->>'url',
           COALESCE(h.j->>'alt_text',''), COALESCE((h.j->>'rank')::int,0), _org_id
      FROM _rb_links h JOIN _rs_items si ON si.id = h.work_item_id
    ON CONFLICT (id) DO UPDATE SET url = EXCLUDED.url, alt_text = EXCLUDED.alt_text, rank = EXCLUDED.rank
    WHERE (work_item_hyperlinks.url, work_item_hyperlinks.alt_text, work_item_hyperlinks.rank)
          IS DISTINCT FROM (EXCLUDED.url, EXCLUDED.alt_text, EXCLUDED.rank);

    INSERT INTO work_item_team_assignments (id, work_item_id, team_id, organization_id)
    SELECT (a.j->>'id')::uuid, a.work_item_id, (a.j->>'team_id')::uuid, _org_id
      FROM _rb_teams a JOIN _rs_items si ON si.id = a.work_item_id
    ON CONFLICT (id) DO NOTHING;

    IF _scope_type = 'all' THEN
      INSERT INTO labels (id, name, color, organization_id)
      SELECT (l.j->>'id')::uuid, l.j->>'name', COALESCE(l.j->>'color','#94a3b8'), _org_id
        FROM _rb_labels l
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, color = EXCLUDED.color
      WHERE (labels.name, labels.color) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.color);
    END IF;

    INSERT INTO label_assignments (id, label_id, entity_type, entity_id, organization_id)
    SELECT (la.j->>'id')::uuid, (la.j->>'label_id')::uuid, la.entity_type, la.entity_id, _org_id
      FROM _rb_label_assignments la
     WHERE (la.entity_type = 'work_item' AND EXISTS (SELECT 1 FROM _rs_items s WHERE s.id = la.entity_id))
        OR (la.entity_type = 'backlog'   AND EXISTS (SELECT 1 FROM _rs_backlogs s WHERE s.id = la.entity_id))
    ON CONFLICT (id) DO NOTHING;

  ELSE
    -- Copy: everything gets a new id, and references follow the new ids.
    _suffix := ' (restored ' || to_char(now(),'YYYY-MM-DD HH24:MI') || ')';
    CREATE TEMP TABLE _rm_trees (old text PRIMARY KEY, new text NOT NULL) ON COMMIT DROP;
    CREATE TEMP TABLE _rm_backlogs (old text PRIMARY KEY, new text NOT NULL) ON COMMIT DROP;
    CREATE TEMP TABLE _rm_items (old text PRIMARY KEY, new text NOT NULL) ON COMMIT DROP;

    IF _scope_type IN ('all','trees') THEN
      INSERT INTO _rm_trees (old, new)
      SELECT t.id, _org_id::text || '::' || gen_random_uuid()::text
        FROM _rb_trees t JOIN _rs_trees s ON s.id = t.id;
      INSERT INTO backlog_trees (id, name, organization_id, rank)
      SELECT m.new, (t.j->>'name') || _suffix, _org_id, COALESCE((t.j->>'rank')::int, 0)
        FROM _rb_trees t JOIN _rm_trees m ON m.old = t.id;
    END IF;
    ANALYZE _rm_trees;

    INSERT INTO _rm_backlogs (old, new)
    SELECT b.id, _org_id::text || '::' || gen_random_uuid()::text
      FROM _rb_backlogs b JOIN _rs_backlogs s ON s.id = b.id;
    ANALYZE _rm_backlogs;
    INSERT INTO backlogs (id, name, tree_id, parent_id, rank, organization_id)
    SELECT m.new,
           (b.j->>'name') || (CASE WHEN _scope_type = 'backlogs' THEN _suffix ELSE '' END),
           COALESCE(mt.new, b.tree_id),
           NULL,
           COALESCE((b.j->>'rank')::int, 0),
           _org_id
      FROM _rb_backlogs b
      JOIN _rm_backlogs m ON m.old = b.id
      LEFT JOIN _rm_trees mt ON mt.old = b.tree_id;
    UPDATE backlogs x SET parent_id = COALESCE(mp.new, b.j->>'parent_id')
      FROM _rb_backlogs b
      JOIN _rm_backlogs m ON m.old = b.id
      LEFT JOIN _rm_backlogs mp ON mp.old = b.j->>'parent_id'
     WHERE x.id = m.new AND (b.j->>'parent_id') IS NOT NULL;

    IF _has_statuses THEN
      INSERT INTO backlog_statuses (backlog_id, key, label, color, rank)
      SELECT DISTINCT ON (m.new, bs.key)
             m.new, bs.key, bs.j->>'label', bs.j->>'color', COALESCE((bs.j->>'rank')::int, 0)
        FROM _rb_statuses bs JOIN _rm_backlogs m ON m.old = bs.backlog_id
      ON CONFLICT (backlog_id, key) DO UPDATE SET
        label = EXCLUDED.label,
        color = EXCLUDED.color,
        rank = EXCLUDED.rank
      WHERE (backlog_statuses.label, backlog_statuses.color, backlog_statuses.rank)
            IS DISTINCT FROM (EXCLUDED.label, EXCLUDED.color, EXCLUDED.rank);
    END IF;

    INSERT INTO _rm_items (old, new)
    SELECT w.id, _org_id::text || '::' || gen_random_uuid()::text
      FROM _rb_items w JOIN _rs_items s ON s.id = w.id;
    ANALYZE _rm_items;

    INSERT INTO work_items (id, title, description, points, status, parent_id, backlog_assignments, rank, organization_id,
                            respawn_enabled, respawn_interval_days, respawn_hour, respawn_minute, respawn_last_triggered_at)
    SELECT
      m.new,
      w.j->>'title',
      w.j->>'description',
      NULLIF(w.j->>'points','')::int,
      COALESCE(w.j->>'status','not_started'),
      NULL,
      COALESCE((
        SELECT jsonb_object_agg(COALESCE(mt.new, kv.key), COALESCE(mb.new, kv.value))
          FROM jsonb_each_text(w.j->'backlog_assignments') kv
          LEFT JOIN _rm_trees mt ON mt.old = kv.key
          LEFT JOIN _rm_backlogs mb ON mb.old = kv.value
      ), '{}'::jsonb),
      COALESCE((w.j->>'rank')::int, 0),
      _org_id,
      COALESCE((w.j->>'respawn_enabled')::boolean, false),
      NULLIF(w.j->>'respawn_interval_days','')::int,
      NULLIF(w.j->>'respawn_hour','')::int,
      NULLIF(w.j->>'respawn_minute','')::int,
      NULLIF(w.j->>'respawn_last_triggered_at','')::timestamptz
    FROM _rb_items w JOIN _rm_items m ON m.old = w.id;
    UPDATE work_items x SET parent_id = COALESCE(mp.new, w.j->>'parent_id')
      FROM _rb_items w
      JOIN _rm_items m ON m.old = w.id
      LEFT JOIN _rm_items mp ON mp.old = w.j->>'parent_id'
     WHERE x.id = m.new AND (w.j->>'parent_id') IS NOT NULL;

    INSERT INTO work_item_backlog_ranks (work_item_id, backlog_id, rank, organization_id)
    SELECT mi.new, COALESCE(mb.new, r.backlog_id), COALESCE((r.j->>'rank')::int, 0), _org_id
      FROM _rb_ranks r
      JOIN _rm_items mi ON mi.old = r.work_item_id
      JOIN _rs_backlogs sb ON sb.id = r.backlog_id
      LEFT JOIN _rm_backlogs mb ON mb.old = r.backlog_id;

    INSERT INTO work_item_hyperlinks (work_item_id, url, alt_text, rank, organization_id)
    SELECT mi.new, h.j->>'url', COALESCE(h.j->>'alt_text',''), COALESCE((h.j->>'rank')::int,0), _org_id
      FROM _rb_links h JOIN _rm_items mi ON mi.old = h.work_item_id;

    INSERT INTO work_item_team_assignments (work_item_id, team_id, organization_id)
    SELECT mi.new, (a.j->>'team_id')::uuid, _org_id
      FROM _rb_teams a JOIN _rm_items mi ON mi.old = a.work_item_id;

    INSERT INTO label_assignments (label_id, entity_type, entity_id, organization_id)
    SELECT (la.j->>'label_id')::uuid,
           la.entity_type,
           CASE la.entity_type
             WHEN 'work_item' THEN mi.new
             WHEN 'backlog'   THEN COALESCE(mb.new, la.entity_id)
           END,
           _org_id
      FROM _rb_label_assignments la
      LEFT JOIN _rm_items mi ON la.entity_type = 'work_item' AND mi.old = la.entity_id
      LEFT JOIN _rm_backlogs mb ON la.entity_type = 'backlog' AND mb.old = la.entity_id
     WHERE EXISTS (SELECT 1 FROM labels l WHERE l.id = (la.j->>'label_id')::uuid AND l.organization_id = _org_id)
       AND (
            (la.entity_type = 'work_item' AND EXISTS (SELECT 1 FROM _rs_items s WHERE s.id = la.entity_id))
         OR (la.entity_type = 'backlog'   AND EXISTS (SELECT 1 FROM _rs_backlogs s WHERE s.id = la.entity_id))
       );
  END IF;

  _counts := jsonb_build_object(
    'trees', array_length(_tree_ids,1),
    'backlogs', array_length(_backlog_ids,1),
    'work_items', array_length(_work_item_ids,1),
    'mode', _mode,
    'scope', _scope_type
  );

  PERFORM set_config('agilefant.quiet', _was_quiet, true);
  FOR _o IN SELECT DISTINCT x FROM unnest(_notify) x WHERE x IS NOT NULL LOOP
    PERFORM realtime.send(
      jsonb_build_object('table', 'organization_restored', 'op', 'UPDATE',
                         'row', jsonb_build_object('organization_id', _org_id)),
      'change', 'org:' || _o::text, true);
  END LOOP;

  RETURN _counts;
END;
$function$;

NOTIFY pgrst, 'reload schema';
