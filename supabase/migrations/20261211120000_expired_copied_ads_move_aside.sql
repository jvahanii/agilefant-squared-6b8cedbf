-- Ads whose deadline has passed move out of a copied job list (2026-12-11).
--
-- A copy takes in only open ads, but nothing took them out again once their
-- deadline went by: they stayed in the copy with the date in red, and the
-- list's default order, deadline then rating, put them first. Within days the
-- top of every copy was ads nobody could apply to any more.
--
-- Now, whenever a copy is brought up to date (the app's check when an
-- account is opened, Refresh now, and the hourly copy-new-ads job), ads still
-- in the copied list whose deadline is before today move to a list beside
-- it in the same tree, "Deadline passed":
--
--   * Only what is still in the copied list moves. An ad moved or mirrored
--     to another list (My jobs, say) keeps that place; one mirrored into
--     another tree keeps its place there, as an item has one list per tree.
--   * Ads with no deadline stay. So does anything nested under an item in the
--     list: it goes with its top-level item, as a drag would take it.
--   * Each item moves once. Put it back in the copied list, because the
--     employer still takes applications, and it stays there.
--   * The "Deadline passed" list is made the first time there is something
--     to move, just after the copied list among its siblings. If it is
--     deleted, or moved to another tree, a new one is made when needed.
--   * Moved ads go above what is already in it, the latest deadline first.
--   * No message per row: one organization_resync at the end has every open
--     app read the account again, as a restore does. Most days that is one
--     batch per copy, after midnight UTC.
--
-- Copies made before this have their expired ads moved at their next update.

-- Which items have been moved once, so that one put back is not moved again.
CREATE TABLE IF NOT EXISTS public.published_list_copy_expired (
  copy_id uuid NOT NULL REFERENCES public.published_list_copies(id) ON DELETE CASCADE,
  work_item_id text NOT NULL REFERENCES public.work_items(id) ON DELETE CASCADE,
  moved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (copy_id, work_item_id)
);
CREATE INDEX IF NOT EXISTS published_list_copy_expired_item_idx
  ON public.published_list_copy_expired (work_item_id);
ALTER TABLE public.published_list_copy_expired ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.published_list_copy_expired FROM PUBLIC, anon, authenticated;

-- The copy's "Deadline passed" list, once made.
ALTER TABLE public.published_list_copies
  ADD COLUMN IF NOT EXISTS expired_backlog_id text;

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
    INSERT INTO public.backlogs (id, name, parent_id, tree_id, rank, organization_id, ratings_enabled)
    VALUES (_aside, 'Deadline passed', _list.parent_id, _list.tree_id, _list.rank + 1, _copy.organization_id, true);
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
GRANT EXECUTE ON FUNCTION public.move_expired_copied_ads(uuid) TO service_role;

-- As in 20261208090000, and the copy's expired ads moved aside after its new
-- ads are in. Returns the number of new ads, as before.
CREATE OR REPLACE FUNCTION public.sync_published_list_copies(_organization_id uuid, _limit integer DEFAULT 150)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := public.current_user_id();
  _copy public.published_list_copies%ROWTYPE;
  _payload jsonb;
  _added integer := 0;
BEGIN
  IF _uid IS NULL OR NOT public.is_member_of(_uid, _organization_id) THEN
    RAISE EXCEPTION 'Not a member of this organisation' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.organization_use u
                  WHERE u.organization_id = _organization_id
                    AND u.opened_at > now() - interval '12 hours') THEN
    INSERT INTO public.organization_use (organization_id, opened_at)
    VALUES (_organization_id, now())
    ON CONFLICT (organization_id) DO UPDATE SET opened_at = excluded.opened_at;
  END IF;

  FOR _copy IN
    SELECT * FROM public.published_list_copies WHERE organization_id = _organization_id
  LOOP
    _payload := public.get_published_backlog(_copy.token);
    IF _payload IS NOT NULL THEN
      _added := _added + public.add_new_published_items(_copy.id, _payload, least(greatest(coalesce(_limit, 150), 1), 300));
    END IF;
    PERFORM public.move_expired_copied_ads(_copy.id);
  END LOOP;
  RETURN _added;
END;
$function$;

-- As in 20261208090000, and each copy's expired ads moved aside once its new
-- ads are in (or the hour's budget has run out on it).
CREATE OR REPLACE FUNCTION public.sync_all_published_list_copies(_batch integer DEFAULT 150, _budget interval DEFAULT interval '25 seconds')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _started timestamptz := clock_timestamp();
  _token text;
  _payload jsonb;
  _copy public.published_list_copies%ROWTYPE;
  _got integer;
  _added integer := 0;
BEGIN
  IF NOT (auth.role() = 'service_role'
          OR (auth.jwt() IS NULL AND session_user <> 'authenticator')) THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  <<lists>>
  FOR _token IN
    SELECT DISTINCT c.token
      FROM public.published_list_copies c
     WHERE public.organization_in_use(c.organization_id)
  LOOP
    _payload := public.get_published_backlog(_token);
    CONTINUE WHEN _payload IS NULL;
    FOR _copy IN
      SELECT * FROM public.published_list_copies c
       WHERE c.token = _token AND public.organization_in_use(c.organization_id)
       ORDER BY c.created_at
    LOOP
      LOOP
        EXIT lists WHEN clock_timestamp() - _started > _budget;
        _got := public.add_new_published_items(_copy.id, _payload, _batch);
        _added := _added + _got;
        EXIT WHEN _got < greatest(coalesce(_batch, 150), 1);
      END LOOP;
      PERFORM public.move_expired_copied_ads(_copy.id);
    END LOOP;
  END LOOP;

  RETURN _added;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.sync_all_published_list_copies(integer, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_all_published_list_copies(integer, interval) TO service_role;
