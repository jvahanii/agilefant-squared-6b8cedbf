-- Copies of public lists are kept up to date by the server, and accounts
-- nobody uses are no longer backed up (2026-12-08).
--
-- The public job list promises that a copy "keeps itself up to date", but a
-- copy only received new ads from its own owner's browser, when they opened
-- Agilefant (hooks/usePublishedListCopies.ts), and then at the bottom of a
-- list of some 1,700 ads, where nobody looks. On 2026-12-08 the seven copies
-- of the job list were missing 85 to 604 open ads each: six of the seven
-- people had not come back since copying it.
--
-- Now:
--
--   * An account is in use when someone opened it, changed anything in it or
--     copied a list into it in the last 7 days, or it is that new
--     (organization_in_use()). The app's hourly check for new ads, which every
--     browser makes when it opens an account, notes the opening; a superuser
--     looking into someone else's account is not a member and does not count.
--   * An hourly job (copy-new-ads) adds new ads to the copies in accounts in
--     use, whether or not anyone has the app open. It runs on the hour, beside
--     db-io-snapshot, so its writes share the hour's WAL segment rather than
--     starting one more (archive_timeout is 120 s: any write costs a 16 MB
--     segment). A copy in an account not in use waits: the app catches it up
--     within seconds when someone opens the account again, as it always has.
--   * New ads go above everything already in the copy, in the list's own
--     order, so they are seen first. The first filling of a new copy still
--     goes in the list's order from the top down.
--   * Nothing already in a copy is ever removed or changed: the owner of the
--     public list moves closed ads away from it, and the people with copies
--     move and mirror the ads into lists of their own. Only additions travel.
--   * The seven copies made before this get their missing ads once, below,
--     whether their accounts are in use or not.
--   * The nightly backup skips accounts not in use: what changes in them
--     changes by itself (imports, Jira, copies), and an account keeps its
--     newest backup however old it is (apply_retention()). Ads arriving in a
--     copy are not by themselves a reason for a backup either: they are still
--     in the public list. A change a person makes, to anything, is backed up
--     as before, and the backup then holds the received ads too.
--
-- Not solved here: the largest account (some 7,000 items, a 14 MB snapshot)
-- has had no backup since 2026-11-23, because the daily-backup function's
-- call is cancelled by PostgREST after 8 s. Building the snapshot in the
-- database without that limit made this 406 MB instance swap for minutes
-- (tried, rolled back, on 2026-12-08), so it needs a backup that builds less
-- at once rather than more time.

-- When the copy's first filling was complete. The seven existing copies are.
ALTER TABLE public.published_list_copies
  ADD COLUMN IF NOT EXISTS filled_at timestamptz;
UPDATE public.published_list_copies SET filled_at = created_at WHERE filled_at IS NULL;

-- Which item each received ad became, and when: what the nightly backup needs
-- to tell an ad as it arrived from one the person has since touched. Rows from
-- before this carry no item and count as the person's own, as they did.
ALTER TABLE public.published_list_copy_items
  ADD COLUMN IF NOT EXISTS work_item_id text,
  ADD COLUMN IF NOT EXISTS received_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS published_list_copy_items_work_item_idx
  ON public.published_list_copy_items (work_item_id)
  WHERE work_item_id IS NOT NULL;

-- When someone last opened each account, noted at most every 12 hours by
-- sync_published_list_copies() below. For the functions here only.
CREATE TABLE IF NOT EXISTS public.organization_use (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  opened_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.organization_use ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_use FROM PUBLIC, anon, authenticated;

-- Whether anyone uses the account: made, opened, changed by a person (the
-- change log holds people's own actions only) or copied into in the last 7
-- days.
CREATE OR REPLACE FUNCTION public.organization_in_use(_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.organizations o
                  WHERE o.id = _org_id AND o.created_at > now() - interval '7 days')
      OR EXISTS (SELECT 1 FROM public.organization_use u
                  WHERE u.organization_id = _org_id AND u.opened_at > now() - interval '7 days')
      OR EXISTS (SELECT 1 FROM public.change_log c
                  WHERE c.organization_id = _org_id AND c.user_id IS NOT NULL
                    AND c.created_at > now() - interval '7 days')
      OR EXISTS (SELECT 1 FROM public.published_list_copies p
                  WHERE p.organization_id = _org_id AND p.created_at > now() - interval '7 days')
$function$;

REVOKE EXECUTE ON FUNCTION public.organization_in_use(uuid) FROM PUBLIC, anon, authenticated;

-- As before (20261117090000), at most _limit items per call. The first filling
-- takes the list from its top and adds below; once a copy is complete, new ads
-- go above everything in it, taken from the bottom up, each batch above the
-- one before, so they end in the list's own order either way.
--
-- Since 20261117100000 this is the "_loudly" function, and callers reach it
-- through add_new_published_items(), which keeps its rows from being
-- broadcast one by one: the app reloads once a copy is filled, and nobody
-- waits live on what the hourly job adds.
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
           f.new_rank, 'not_started', _copy.organization_id, f.deadline, current_date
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

-- The app's hourly check, made by every browser that opens an account (as
-- before), which now also notes that the account is in use. At most every 12
-- hours: 7 days need no finer count, each write costs the database a WAL
-- segment, and the app calls this again and again while it catches a long
-- list up.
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
  END LOOP;
  RETURN _added;
END;
$function$;

-- The hourly job: new ads into every copy in an account in use. Each public
-- list is built (or taken from its cache) once, for all its copies. Stops
-- after _budget, so a long catch-up cannot hold the copies' locks for long;
-- the next hour carries on. The rows it adds are not broadcast
-- (add_new_published_items() is quiet): the app's next load reads them like
-- any other change.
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
  -- For the server only: pg_cron, a migration or the service role. See
  -- 20261130090000 for why the test asks for no JWT at all.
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
    END LOOP;
  END LOOP;

  RETURN _added;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.sync_all_published_list_copies(integer, interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_all_published_list_copies(integer, interval) TO service_role;

-- The copied lists in an organisation, for the note the app shows above each
-- one: which list, the public link it comes from, and when its latest new ads
-- arrived after the copy itself was made (null until some do; ads received
-- before 2026-12-08 carry no record of it).
CREATE OR REPLACE FUNCTION public.list_copies_in_organization(_organization_id uuid)
RETURNS TABLE (copied_list_id text, public_token text, last_received_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := public.current_user_id();
BEGIN
  IF _uid IS NULL OR NOT (public.is_member_of(_uid, _organization_id) OR public.is_superuser(_uid)) THEN
    RAISE EXCEPTION 'Not a member of this organisation' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT c.backlog_id,
           c.token,
           (SELECT max(m.received_at)
              FROM public.published_list_copy_items m
             WHERE m.copy_id = c.id AND m.work_item_id IS NOT NULL
               AND m.received_at > c.filled_at)
      FROM public.published_list_copies c
     WHERE c.organization_id = _organization_id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.list_copies_in_organization(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_copies_in_organization(uuid) TO authenticated, service_role;

-- As in 20261117110000, except that items, links and ranks exactly as they
-- arrived from a public list do not count: an ad counts once the person has
-- touched it (its row's changed_at moves on past its arrival). A received ad
-- the person deletes counts through row_deletions, as any deletion does.
CREATE OR REPLACE FUNCTION public.organization_changed_since(_org_id uuid, _since timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.change_log c WHERE c.organization_id = _org_id AND c.created_at > _since)
      OR EXISTS (SELECT 1 FROM public.work_items w
                  WHERE w.organization_id = _org_id AND w.changed_at > _since
                    AND NOT EXISTS (SELECT 1 FROM public.published_list_copy_items m
                                     WHERE m.work_item_id = w.id AND w.changed_at <= m.received_at))
      OR EXISTS (SELECT 1 FROM public.work_item_hyperlinks h
                  WHERE h.organization_id = _org_id AND h.changed_at > _since
                    AND NOT EXISTS (SELECT 1 FROM public.published_list_copy_items m
                                     WHERE m.work_item_id = h.work_item_id AND h.changed_at <= m.received_at))
      OR EXISTS (SELECT 1 FROM public.work_item_backlog_ranks r
                  WHERE r.organization_id = _org_id AND r.changed_at > _since
                    AND NOT EXISTS (SELECT 1 FROM public.published_list_copy_items m
                                     WHERE m.work_item_id = r.work_item_id AND r.changed_at <= m.received_at))
      OR EXISTS (SELECT 1 FROM public.work_item_board_ranks r WHERE r.organization_id = _org_id AND r.changed_at > _since)
      OR EXISTS (SELECT 1 FROM public.row_deletions d WHERE d.organization_id = _org_id AND d.deleted_at > _since)
      OR EXISTS (SELECT 1 FROM public.time_entries t WHERE t.organization_id = _org_id AND t.created_at > _since)
      OR EXISTS (SELECT 1 FROM public.labels l WHERE l.organization_id = _org_id AND l.updated_at > _since)
      OR EXISTS (SELECT 1 FROM public.backlog_statuses s JOIN public.backlogs b ON b.id = s.backlog_id
                  WHERE b.organization_id = _org_id AND s.updated_at > _since)
$function$;

REVOKE EXECUTE ON FUNCTION public.organization_changed_since(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- The nightly backup of one account, as in 20261117110000, except that an
-- account nobody uses gets none: it keeps its newest backup, and is backed up
-- again the night after someone uses it.
CREATE OR REPLACE FUNCTION public.create_organization_backup_if_changed(_org_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _last timestamptz;
BEGIN
  IF NOT public.organization_in_use(_org_id) THEN
    RETURN NULL;
  END IF;
  SELECT max(b.created_at) INTO _last FROM public.organization_backups b WHERE b.organization_id = _org_id;
  -- An hour's margin: a change whose transaction began before the backup's
  -- and committed after it carries a time from before the backup but is not
  -- in it. Such an organisation is simply backed up once more.
  IF _last IS NOT NULL AND NOT public.organization_changed_since(_org_id, _last - interval '1 hour') THEN
    RETURN NULL;
  END IF;
  RETURN public.create_organization_backup(_org_id, 'auto', NULL);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_organization_backup_if_changed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_organization_backup_if_changed(uuid) TO service_role;

-- The seven copies made before this get their missing ads now, once, at the
-- top, whether or not anyone uses their accounts; from here on the hourly job
-- serves the accounts in use.
DO $$
DECLARE
  _id uuid;
  _token text;
  _payload jsonb;
BEGIN
  FOR _id, _token IN SELECT c.id, c.token FROM public.published_list_copies c ORDER BY c.created_at LOOP
    _payload := public.get_published_backlog(_token);
    CONTINUE WHEN _payload IS NULL;
    LOOP
      EXIT WHEN public.add_new_published_items(_id, _payload, 500) < 500;
    END LOOP;
  END LOOP;
END $$;

-- New ads hourly, on the hour.
DO $$
BEGIN
  PERFORM cron.unschedule('copy-new-ads');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule('copy-new-ads', '0 * * * *', 'SELECT public.sync_all_published_list_copies()');

NOTIFY pgrst, 'reload schema';
