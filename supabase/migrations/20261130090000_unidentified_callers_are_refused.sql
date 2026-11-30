-- A caller the database cannot identify is refused, not trusted.
--
-- 20261112090000 took EXECUTE on these functions away from the anon role, so
-- the public key alone no longer reaches them. Three were still open to any
-- signed-in session that has no profile row, where current_user_id() is NULL:
-- each asked its permission question only "IF _caller IS NOT NULL", and a NULL
-- caller fell straight through to the work.
--
-- That session is not hypothetical. Clerk's token must carry a verified email
-- for link_clerk_identity() to make a profile (AUTH.md); without one the app
-- calls the session unlinkedClerk, and its role is still 'authenticated'. Such
-- a session could:
--
--   * bulk_delete_work_items      -- delete any items by id, in any
--                                    organisation, and everything that
--                                    cascades with them. get_published_backlog
--                                    hands item ids to whoever holds a public
--                                    link.
--   * build_organization_snapshot -- read any organisation whole: items,
--                                    descriptions, hyperlinks, labels, teams.
--   * create_organization_backup  -- store that snapshot as a backup, which
--                                    normally needs owner or admin.
--
-- All three now ask the question of every caller except the server itself, and
-- a caller with no profile is refused by the same test rather than waved past
-- it. restore_organization_backup already did this ("_caller IS NULL OR NOT"),
-- and is left alone.
--
-- The server itself: the service role key, or a database session that did not
-- arrive through the Data API (a migration, cron, the SQL editor). Inlined in
-- each function, as 20261112090000 did, rather than adding one more function to
-- grant:
--
--   auth.role() = 'service_role' OR (auth.jwt() IS NULL AND session_user <> 'authenticator')
--
-- 20261112090000 asked session_user and the role claim. This asks as well that
-- there be no JWT at all, which is what a migration or a cron session looks
-- like: a direct session that sets request.jwt.claims itself is then judged as
-- the caller those claims name, rather than waved through as the server. It
-- also lets the refusal be tested from the SQL editor, where session_user is
-- 'postgres' and only the claims distinguish one caller from another.

BEGIN;

CREATE OR REPLACE FUNCTION public.build_organization_snapshot(_org_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _caller uuid;
BEGIN
  _caller := public.current_user_id();
  -- Used to read "_caller IS NOT NULL AND NOT (...)", so a caller the database
  -- could not identify skipped the check and got every organisation's data.
  IF NOT (auth.role() = 'service_role'
          OR (auth.jwt() IS NULL AND session_user <> 'authenticator')) AND NOT (
    COALESCE(is_member_of(_caller, _org_id), false) OR COALESCE(is_superuser(_caller), false)
  ) THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'version', 3,
    'generated_at', now(),
    'organization_id', _org_id,
    'backlog_trees', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM backlog_trees t WHERE t.organization_id = _org_id), '[]'::jsonb),
    'backlogs', COALESCE((SELECT jsonb_agg(to_jsonb(b)) FROM backlogs b WHERE b.organization_id = _org_id), '[]'::jsonb),
    'work_items', COALESCE((SELECT jsonb_agg(to_jsonb(w)) FROM work_items w WHERE w.organization_id = _org_id), '[]'::jsonb),
    'work_item_backlog_ranks', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM work_item_backlog_ranks r WHERE r.organization_id = _org_id), '[]'::jsonb),
    'work_item_board_ranks', COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM work_item_board_ranks r WHERE r.organization_id = _org_id), '[]'::jsonb),
    'work_item_hyperlinks', COALESCE((SELECT jsonb_agg(to_jsonb(h)) FROM work_item_hyperlinks h WHERE h.organization_id = _org_id), '[]'::jsonb),
    'work_item_team_assignments', COALESCE((SELECT jsonb_agg(to_jsonb(a)) FROM work_item_team_assignments a WHERE a.organization_id = _org_id), '[]'::jsonb),
    'labels', COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM labels l WHERE l.organization_id = _org_id), '[]'::jsonb),
    'label_assignments', COALESCE((SELECT jsonb_agg(to_jsonb(la)) FROM label_assignments la WHERE la.organization_id = _org_id), '[]'::jsonb),
    'backlog_statuses', COALESCE((
      SELECT jsonb_agg(to_jsonb(bs))
      FROM backlog_statuses bs
      JOIN backlogs b ON b.id = bs.backlog_id
      WHERE b.organization_id = _org_id
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_organization_backup(_org_id uuid, _kind text DEFAULT 'auto'::text, _note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _snap jsonb;
  _id uuid;
  _caller uuid;
BEGIN
  _caller := public.current_user_id();

  -- The server itself may back up any organisation. Everyone else must be its
  -- owner or admin: this used to ask only when the caller had a profile, so a
  -- session without one could back up any organisation at all.
  IF NOT (auth.role() = 'service_role'
          OR (auth.jwt() IS NULL AND session_user <> 'authenticator')) AND NOT (
    COALESCE(has_org_role(_caller, _org_id, 'owner'::app_role), false)
    OR COALESCE(has_org_role(_caller, _org_id, 'admin'::app_role), false)
    OR COALESCE(is_superuser(_caller), false)
  ) THEN
    RAISE EXCEPTION 'Permission denied' USING ERRCODE = '42501';
  END IF;

  _snap := build_organization_snapshot(_org_id);

  INSERT INTO public.organization_backups (organization_id, created_by, kind, note, size_bytes, snapshot)
  VALUES (_org_id, _caller, COALESCE(_kind, 'auto'), _note, octet_length(_snap::text), _snap)
  RETURNING id INTO _id;

  RETURN _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.bulk_delete_work_items(_ids text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _caller uuid;
  _deleted integer;
BEGIN
  _caller := public.current_user_id();
  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  -- Used to read "_caller IS NOT NULL AND NOT is_superuser(_caller)", so a
  -- caller without a profile deleted whatever ids it was given -- and a public
  -- link hands those ids out.
  IF NOT (auth.role() = 'service_role'
          OR (auth.jwt() IS NULL AND session_user <> 'authenticator'))
     AND NOT COALESCE(is_superuser(_caller), false) THEN
    IF _caller IS NULL THEN
      RAISE EXCEPTION 'Permission denied: sign in first' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
      SELECT 1 FROM work_items wi
      WHERE wi.id = ANY(_ids)
        AND NOT is_member_of(_caller, wi.organization_id)
    ) THEN
      RAISE EXCEPTION 'Permission denied: not a member of one or more item organizations'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM deleted_work_items WHERE deleted_at < now() - interval '7 days';

  INSERT INTO deleted_work_items (work_item_id, organization_id, deleted_by, item, children)
  SELECT w.id, w.organization_id, _caller, to_jsonb(w), jsonb_build_object(
    'work_item_backlog_ranks',    COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_backlog_ranks x    WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_board_ranks',      COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_board_ranks x      WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_hyperlinks',       COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_hyperlinks x       WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_team_assignments', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_team_assignments x WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_financials',       COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_financials x       WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_snoozes',          COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_snoozes x          WHERE x.work_item_id = w.id), '[]'::jsonb),
    'work_item_scrambles',        COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM work_item_scrambles x        WHERE x.work_item_id = w.id), '[]'::jsonb)
  )
  FROM work_items w
  WHERE w.id = ANY(_ids);

  PERFORM set_config('burnups.skip_history', 'on', true);
  DELETE FROM work_items WHERE id = ANY(_ids);
  GET DIAGNOSTICS _deleted = ROW_COUNT;
  RETURN _deleted;
END;
$function$;

-- Nothing outside the database calls build_organization_snapshot: the app asks
-- create_organization_backup, and the daily job asks
-- create_organization_backup_if_changed (service role). Both are SECURITY
-- DEFINER owned by postgres, so their inner call does not need the caller's
-- grant. So no signed-in session needs this one at all.
REVOKE EXECUTE ON FUNCTION public.build_organization_snapshot(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_organization_snapshot(uuid) TO service_role;

COMMIT;
