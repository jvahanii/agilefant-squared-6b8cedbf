-- Created dates in accounts made from a public job list (2026-12-19).
--
-- The public list of job ads shows the day each ad came and sorts by it,
-- newest or oldest first. A copy of it in someone's own account did neither:
-- copying switched on ratings and deadlines but not created dates, and every
-- ad copied was dated the day it was copied, so a fresh copy's ads all shared
-- one day and sorting by it would have told nothing apart.
--
-- Now a copy shows created dates wherever the public page shows them: in its
-- organisation (never switched off here), in the copied list, and in the
-- Deadline passed list beside it. Its ads carry the day the public page shows
-- for each, at the copy and in every hourly batch after; an ad the page shows
-- no day for has none in the copy either, as listSort.ts puts those last
-- either way. The sort button above the list then offers "Created, newest
-- first" and "Created, oldest first" (listSort.ts), as it does wherever a
-- list has created dates on.
--
-- The three functions are the definitions live in the database, extended --
-- not the repository's copies, which can drift from what is deployed.

-- ── A copy made from now on ──────────────────────────────────────────────────
-- Its list and organisation get created dates where the public page shows
-- them, as they get ratings and deadlines.
CREATE OR REPLACE FUNCTION public.copy_published_list(_token text, _organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := public.current_user_id();
  _payload jsonb;
  _link public.published_links%ROWTYPE;
  _copy public.published_list_copies%ROWTYPE;
  _tree_name text;
  _list_name text;
  _tree text;
  _backlog text;
  _added integer;
  _batch constant integer := 150;
  _created_shown boolean;
BEGIN
  IF _uid IS NULL OR NOT public.is_member_of(_uid, _organization_id) THEN
    RAISE EXCEPTION 'Not a member of this organisation' USING ERRCODE = '42501';
  END IF;

  _payload := public.get_published_backlog(_token);
  IF _payload IS NULL THEN
    RAISE EXCEPTION 'This list is no longer public' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO _link FROM public.published_links WHERE token = _token;
  IF _link.organization_id = _organization_id
     OR EXISTS (SELECT 1 FROM public.backlog_tree_shares s
                 WHERE s.tree_id = _link.tree_id AND s.organization_id = _organization_id) THEN
    RAISE EXCEPTION 'This list is already in this organisation' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO _copy FROM public.published_list_copies
   WHERE organization_id = _organization_id AND token = _token;
  IF FOUND THEN
    _added := public.add_new_published_items(_copy.id, _payload, _batch);
    SELECT b.tree_id INTO _tree FROM public.backlogs b WHERE b.id = _copy.backlog_id;
    RETURN jsonb_build_object('treeId', _tree, 'backlogId', _copy.backlog_id, 'added', _added,
                              'existing', true, 'more', _added >= _batch);
  END IF;

  _tree_name := left(coalesce(nullif(_payload -> 'tree' ->> 'name', ''), 'Copied list'), 200);
  _list_name := left(coalesce(
    (SELECT b ->> 'name' FROM jsonb_array_elements(_payload -> 'backlogs') b
      WHERE b ->> 'id' = _payload ->> 'rootBacklogId'),
    _tree_name), 200);
  _tree := _organization_id::text || '::bt-' || substr(md5(random()::text || clock_timestamp()::text), 1, 8);
  _backlog := _organization_id::text || '::bl-' || substr(md5(random()::text || clock_timestamp()::text || 'list'), 1, 8);

  INSERT INTO public.backlog_trees (id, name, rank, organization_id)
  VALUES (_tree, _tree_name,
          coalesce((SELECT max(t.rank) + 1 FROM public.backlog_trees t WHERE t.organization_id = _organization_id), 0),
          _organization_id);
  -- The list can be rated: stars are how a job seeker sorts the ads worth
  -- applying for from the rest. It shows the day each ad came, where the
  -- public page does: what tells the new ads from the ones already read.
  _created_shown := coalesce((_payload ->> 'createdDatesVisible')::boolean, false);
  INSERT INTO public.backlogs (id, name, parent_id, tree_id, rank, organization_id, ratings_enabled, created_dates_enabled)
  VALUES (_backlog, _list_name, NULL, _tree, 0, _organization_id, true, _created_shown);

  INSERT INTO public.published_list_copies (token, organization_id, backlog_id, created_by)
  VALUES (_token, _organization_id, _backlog, _uid)
  RETURNING * INTO _copy;

  -- Ratings on, so the list's stars show; and deadlines and created dates
  -- copied are shown, as the public page shows them: a job ad's deadline is
  -- half its point, and the day it came says how new it is. A new
  -- organisation has all three off. None is ever turned off here.
  INSERT INTO public.organization_settings (organization_id, ratings_enabled, deadlines_enabled, created_dates_enabled)
  VALUES (_organization_id, true, coalesce((_payload ->> 'deadlinesVisible')::boolean, false), _created_shown)
  ON CONFLICT (organization_id) DO UPDATE
    SET ratings_enabled = true,
        deadlines_enabled = public.organization_settings.deadlines_enabled OR EXCLUDED.deadlines_enabled,
        created_dates_enabled = public.organization_settings.created_dates_enabled OR EXCLUDED.created_dates_enabled;

  _added := public.add_new_published_items(_copy.id, _payload, _batch);
  RETURN jsonb_build_object('treeId', _tree, 'backlogId', _backlog, 'added', _added,
                            'existing', false, 'more', _added >= _batch);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.copy_published_list(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.copy_published_list(text, uuid) TO authenticated, service_role;

-- Its ads, at the copy and every hour after, are dated as the public page
-- dates them. They were dated the day they were copied, so a whole first
-- copy, or a week of ads caught up at once, shared one day.
CREATE OR REPLACE FUNCTION public.add_new_published_items_loudly(_copy_id uuid, _payload jsonb, _limit integer DEFAULT 150)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _copy public.published_list_copies%ROWTYPE;
  _tree text;
  _at_top boolean;
  _edge integer;
  _n integer := greatest(coalesce(_limit, 150), 1);
  _added integer;
BEGIN
  -- Two members opening the app at once, or the app and the hourly job,
  -- would otherwise both add the same items.
  PERFORM pg_advisory_xact_lock(hashtext(_copy_id::text));

  SELECT * INTO _copy FROM public.published_list_copies WHERE id = _copy_id;
  IF NOT FOUND OR _payload IS NULL THEN
    RETURN 0;
  END IF;
  -- The list's tree now: the copier may have moved the list to another tree.
  SELECT b.tree_id INTO _tree FROM public.backlogs b WHERE b.id = _copy.backlog_id;
  IF _tree IS NULL THEN
    RETURN 0;
  END IF;

  _at_top := _copy.filled_at IS NOT NULL;
  IF _at_top THEN
    SELECT coalesce(min(r.rank), 0) INTO _edge
      FROM public.work_item_backlog_ranks r
     WHERE r.backlog_id = _copy.backlog_id;
  ELSE
    SELECT coalesce(max(r.rank), -1) INTO _edge
      FROM public.work_item_backlog_ranks r
     WHERE r.backlog_id = _copy.backlog_id;
  END IF;

  WITH src AS (
    SELECT e.i, e.ord
      FROM jsonb_array_elements(coalesce(_payload -> 'items', '[]'::jsonb)) WITH ORDINALITY AS e(i, ord)
  ),
  open_ads AS (
    SELECT s.i, row_number() OVER (ORDER BY (s.i ->> 'rank')::numeric NULLS LAST, s.ord) AS pos
      FROM src s
     WHERE s.i ->> 'id' IS NOT NULL
       AND coalesce(s.i ->> 'title', '') <> ''
       AND coalesce(s.i ->> 'status', '') <> 'done'
       AND (s.i ->> 'deadline' IS NULL OR (s.i ->> 'deadline')::date >= current_date)
       AND NOT EXISTS (
         SELECT 1 FROM public.published_list_copy_items m
          WHERE m.copy_id = _copy.id AND m.source_item_id = s.i ->> 'id')
  ),
  candidates AS (
    SELECT o.i, o.pos
      FROM open_ads o
     ORDER BY CASE WHEN _at_top THEN -o.pos ELSE o.pos END
     LIMIT _n
  ),
  fresh AS (
    SELECT c.i ->> 'id' AS source_id,
           c.i ->> 'title' AS title,
           c.i ->> 'description' AS description,
           (c.i ->> 'deadline')::date AS deadline,
           -- The day the ad came to the public list, as its page shows it, an
           -- ad with none recorded included; the day of copying only where the
           -- page shows no created dates at all.
           CASE WHEN c.i -> 'createdOn' IS NULL THEN current_date
                ELSE (c.i ->> 'createdOn')::date END AS created_on,
           coalesce(c.i -> 'links', '[]'::jsonb) AS links,
           _copy.organization_id::text || '::wi-'
             || substr(md5(random()::text || clock_timestamp()::text || (c.i ->> 'id')), 1, 8) AS new_id,
           (CASE WHEN _at_top
                 THEN _edge - count(*) OVER () - 1 + row_number() OVER (ORDER BY c.pos)
                 ELSE _edge + row_number() OVER (ORDER BY c.pos)
            END)::integer AS new_rank
      FROM candidates c
  ),
  items AS (
    INSERT INTO public.work_items
      (id, title, description, parent_id, backlog_assignments, rank, status, organization_id, deadline, created_on)
    SELECT f.new_id, f.title, f.description, NULL, jsonb_build_object(_tree, _copy.backlog_id),
           f.new_rank, 'not_started', _copy.organization_id, f.deadline, f.created_on
      FROM fresh f
    RETURNING id
  ),
  ranks AS (
    INSERT INTO public.work_item_backlog_ranks (work_item_id, backlog_id, rank, organization_id)
    SELECT f.new_id, _copy.backlog_id, f.new_rank, _copy.organization_id
      FROM fresh f
      JOIN items i ON i.id = f.new_id
  ),
  links AS (
    INSERT INTO public.work_item_hyperlinks (work_item_id, url, alt_text, rank, organization_id)
    SELECT f.new_id, l.link ->> 'url', l.link ->> 'altText', (l.n - 1)::integer, _copy.organization_id
      FROM fresh f
      JOIN items i ON i.id = f.new_id
     CROSS JOIN LATERAL jsonb_array_elements(f.links) WITH ORDINALITY AS l(link, n)
     WHERE coalesce(l.link ->> 'url', '') <> ''
  ),
  received AS (
    INSERT INTO public.published_list_copy_items (copy_id, source_item_id, work_item_id)
    SELECT _copy.id, f.source_id, f.new_id FROM fresh f
  )
  SELECT count(*) INTO _added FROM fresh;

  -- The first filling is complete once a call finds less than it may add.
  IF NOT _at_top AND _added < _n THEN
    UPDATE public.published_list_copies SET filled_at = now() WHERE id = _copy.id;
  END IF;

  RETURN _added;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.add_new_published_items_loudly(uuid, jsonb, integer) FROM PUBLIC, anon, authenticated;

-- The Deadline passed list beside a copy shows created dates if the copy does.
CREATE OR REPLACE FUNCTION public.move_expired_copied_ads(_copy_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _copy public.published_list_copies%ROWTYPE;
  _list public.backlogs%ROWTYPE;
  _aside text;
  _top integer;
  _moved integer;
  _was text := coalesce(current_setting('agilefant.quiet', true), '');
  _o uuid;
BEGIN
  -- The same lock as add_new_published_items_loudly(): one update of a copy at a time.
  PERFORM pg_advisory_xact_lock(hashtext(_copy_id::text));

  SELECT * INTO _copy FROM public.published_list_copies WHERE id = _copy_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  SELECT * INTO _list FROM public.backlogs WHERE id = _copy.backlog_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _expired_ads (id text PRIMARY KEY, deadline date, old_rank integer) ON COMMIT DROP;
  TRUNCATE _expired_ads;
  INSERT INTO _expired_ads (id, deadline, old_rank)
  SELECT w.id, w.deadline, r.rank
    FROM public.work_items w
    LEFT JOIN public.work_item_backlog_ranks r
      ON r.work_item_id = w.id AND r.backlog_id = _list.id
   WHERE w.organization_id = _copy.organization_id
     AND w.backlog_assignments ->> _list.tree_id = _list.id
     AND w.parent_id IS NULL
     AND w.deadline IS NOT NULL
     AND w.deadline < current_date
     AND NOT EXISTS (SELECT 1 FROM public.published_list_copy_expired e
                      WHERE e.copy_id = _copy.id AND e.work_item_id = w.id);
  IF NOT EXISTS (SELECT 1 FROM _expired_ads) THEN
    RETURN 0;
  END IF;

  PERFORM set_config('agilefant.quiet', 'on', true);

  -- The list beside the copy, made if it is missing or no longer in the tree.
  SELECT b.id INTO _aside FROM public.backlogs b
   WHERE b.id = _copy.expired_backlog_id AND b.tree_id = _list.tree_id;
  IF _aside IS NULL THEN
    _aside := _copy.organization_id::text || '::bl-' || substr(md5(random()::text || clock_timestamp()::text || 'expired'), 1, 8);
    UPDATE public.backlogs SET rank = rank + 1
     WHERE tree_id = _list.tree_id AND parent_id IS NOT DISTINCT FROM _list.parent_id AND rank > _list.rank;
    INSERT INTO public.backlogs (id, name, parent_id, tree_id, rank, organization_id, ratings_enabled, created_dates_enabled)
    VALUES (_aside, 'Deadline passed', _list.parent_id, _list.tree_id, _list.rank + 1, _copy.organization_id, true,
            _list.created_dates_enabled);
    UPDATE public.published_list_copies SET expired_backlog_id = _aside WHERE id = _copy.id;
  END IF;

  -- With what is nested under them, still in the copied list.
  WITH RECURSIVE under AS (
    SELECT w.id FROM public.work_items w WHERE w.parent_id IN (SELECT id FROM _expired_ads)
    UNION
    SELECT w.id FROM public.work_items w JOIN under u ON w.parent_id = u.id
  )
  UPDATE public.work_items w
     SET backlog_assignments = jsonb_set(w.backlog_assignments, ARRAY[_list.tree_id], to_jsonb(_aside))
   WHERE w.backlog_assignments ->> _list.tree_id = _list.id
     AND (w.id IN (SELECT id FROM _expired_ads) OR w.id IN (SELECT id FROM under));

  -- Above what the list holds already, the latest deadline first. Nested
  -- items keep their ranks: theirs order them among their siblings.
  SELECT coalesce(min(r.rank), 0) INTO _top FROM public.work_item_backlog_ranks r WHERE r.backlog_id = _aside;
  WITH placed AS (
    SELECT e.id,
           (_top - count(*) OVER () - 1 + row_number() OVER (ORDER BY e.deadline DESC, e.old_rank NULLS LAST, e.id))::integer AS new_rank
      FROM _expired_ads e
  ),
  moved_ranks AS (
    UPDATE public.work_item_backlog_ranks r
       SET backlog_id = _aside, rank = p.new_rank
      FROM placed p
     WHERE r.work_item_id = p.id AND r.backlog_id = _list.id
    RETURNING r.work_item_id
  )
  INSERT INTO public.work_item_backlog_ranks (work_item_id, backlog_id, rank, organization_id)
  SELECT p.id, _aside, p.new_rank, _copy.organization_id
    FROM placed p
   WHERE p.id NOT IN (SELECT work_item_id FROM moved_ranks)
  ON CONFLICT DO NOTHING;
  UPDATE public.work_item_backlog_ranks r
     SET backlog_id = _aside
   WHERE r.backlog_id = _list.id
     AND r.work_item_id IN (SELECT w.id FROM public.work_items w
                             WHERE w.backlog_assignments ->> _list.tree_id = _aside);

  INSERT INTO public.published_list_copy_expired (copy_id, work_item_id)
  SELECT _copy.id, e.id FROM _expired_ads e
  ON CONFLICT DO NOTHING;
  SELECT count(*) INTO _moved FROM _expired_ads;

  PERFORM set_config('agilefant.quiet', _was, true);
  FOREACH _o IN ARRAY public.realtime_tree_orgs(ARRAY[_list.tree_id]) LOOP
    PERFORM realtime.send(
      jsonb_build_object('table', 'organization_resync', 'op', 'UPDATE',
                         'row', jsonb_build_object('organization_id', _copy.organization_id)),
      'change', 'org:' || _o::text, true);
  END LOOP;

  RETURN _moved;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.move_expired_copied_ads(uuid) FROM PUBLIC, anon, authenticated;

-- ── The copies made before this ──────────────────────────────────────────────
-- Each gets what a copy made today gets: created dates on in its
-- organisation, its list and its Deadline passed list, and its ads dated as
-- the public page dates them, where the page shows created dates at all.
--
-- The days changed here are the ones the copy itself wrote, the day each ad
-- was copied. Nobody could have changed one by hand: created dates were off
-- in every one of these organisations, and that hides the field.
--
-- An ad received since 2026-12-08 is known by the item it became
-- (published_list_copy_items.work_item_id). One received before is found by
-- its title and first link, and only where exactly one item of the account
-- and exactly one ad of the list share both. An ad no longer on the public
-- list keeps the day it was copied. work_item_id stays empty for the older
-- ones: its received_at is when the note above the list says new ads came.
--
-- The items are written quietly; then each account's open apps are told to
-- read it again, once, as for expired ads moved aside.
DO $backfill$
DECLARE
  _token text;
  _payload jsonb;
  _copy public.published_list_copies%ROWTYPE;
  _orgs uuid[] := '{}';
  _o uuid;
  _was text := coalesce(current_setting('agilefant.quiet', true), '');
BEGIN
  CREATE TEMP TABLE _ad_days (source_id text PRIMARY KEY, title text, url text, created_on date) ON COMMIT DROP;
  CREATE TEMP TABLE _new_days (work_item_id text PRIMARY KEY, created_on date) ON COMMIT DROP;

  FOR _token IN SELECT DISTINCT c.token FROM public.published_list_copies c LOOP
    _payload := public.get_published_backlog(_token);
    CONTINUE WHEN _payload IS NULL OR NOT coalesce((_payload ->> 'createdDatesVisible')::boolean, false);

    TRUNCATE _ad_days;
    INSERT INTO _ad_days (source_id, title, url, created_on)
    SELECT e.i ->> 'id', e.i ->> 'title', e.i -> 'links' -> 0 ->> 'url', (e.i ->> 'createdOn')::date
      FROM jsonb_array_elements(coalesce(_payload -> 'items', '[]'::jsonb)) AS e(i)
     WHERE e.i ->> 'id' IS NOT NULL
       AND e.i -> 'createdOn' IS NOT NULL
    ON CONFLICT DO NOTHING;

    FOR _copy IN
      SELECT * FROM public.published_list_copies c WHERE c.token = _token ORDER BY c.created_at
    LOOP
      INSERT INTO public.organization_settings (organization_id, created_dates_enabled)
      VALUES (_copy.organization_id, true)
      ON CONFLICT (organization_id) DO UPDATE
        SET created_dates_enabled = true, updated_at = now()
        WHERE NOT public.organization_settings.created_dates_enabled;

      UPDATE public.backlogs b
         SET created_dates_enabled = true
       WHERE b.id IN (_copy.backlog_id, _copy.expired_backlog_id)
         AND NOT b.created_dates_enabled;

      -- Known by the item each became.
      INSERT INTO _new_days (work_item_id, created_on)
      SELECT m.work_item_id, d.created_on
        FROM public.published_list_copy_items m
        JOIN _ad_days d ON d.source_id = m.source_item_id
       WHERE m.copy_id = _copy.id
         AND m.work_item_id IS NOT NULL
      ON CONFLICT DO NOTHING;

      -- Found by title and first link, one to one.
      INSERT INTO _new_days (work_item_id, created_on)
      SELECT p.work_item_id, p.created_on
        FROM (
          SELECT w.id AS work_item_id, d.created_on,
                 count(*) OVER (PARTITION BY d.source_id) AS items_per_ad,
                 count(*) OVER (PARTITION BY w.id) AS ads_per_item
            FROM public.published_list_copy_items m
            JOIN _ad_days d ON d.source_id = m.source_item_id
            JOIN public.work_items w
              ON w.organization_id = _copy.organization_id
             AND w.title = d.title
            JOIN LATERAL (
              SELECT h.url FROM public.work_item_hyperlinks h
               WHERE h.work_item_id = w.id
               ORDER BY h.rank, h.id
               LIMIT 1
            ) first_link ON first_link.url = d.url
           WHERE m.copy_id = _copy.id
             AND m.work_item_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM public.published_list_copy_items k WHERE k.work_item_id = w.id)
        ) p
       WHERE p.items_per_ad = 1
         AND p.ads_per_item = 1
      ON CONFLICT DO NOTHING;

      _orgs := _orgs || _copy.organization_id
        || public.realtime_tree_orgs(ARRAY(SELECT b.tree_id FROM public.backlogs b WHERE b.id = _copy.backlog_id));
    END LOOP;
  END LOOP;

  PERFORM set_config('agilefant.quiet', 'on', true);
  UPDATE public.work_items w
     SET created_on = n.created_on
    FROM _new_days n
   WHERE w.id = n.work_item_id
     AND w.created_on IS DISTINCT FROM n.created_on;
  PERFORM set_config('agilefant.quiet', _was, true);

  FOR _o IN SELECT DISTINCT x FROM unnest(_orgs) AS x LOOP
    PERFORM realtime.send(
      jsonb_build_object('table', 'organization_resync', 'op', 'UPDATE',
                         'row', jsonb_build_object('organization_id', _o)),
      'change', 'org:' || _o::text, true);
  END LOOP;
END
$backfill$;
