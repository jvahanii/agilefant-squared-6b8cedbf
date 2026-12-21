-- Deleting your own account in steps (2026-12-21).
--
-- delete_my_account() deleted the account's organisations in one statement,
-- and every item fires per-row triggers on itself and on its ranks and links.
-- An account made from a public job list holds the whole copied list: 1845
-- items took 4.8 to 8 seconds to delete, and a signed-in request is stopped
-- at 8 ("canceling statement due to statement timeout"). A longer list could
-- never be deleted at all, and a time limit set inside the function does not
-- apply to the statement already running.
--
-- So the app first calls empty_my_account() until it answers 0, each call
-- deleting up to 250 of the items in the organisations that go with the
-- account, and then delete_my_account() as before, with little left to do.
-- Both refuse for the same reasons before deleting anything: the checks are
-- one function, account_deletion_organizations().

CREATE OR REPLACE FUNCTION public.account_deletion_organizations(_me uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _blocking text;
  _orgs uuid[];
BEGIN
  IF _me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF coalesce((SELECT p.is_superuser FROM public.profiles p WHERE p.id = _me), false) THEN
    RAISE EXCEPTION 'A superuser account is not deleted from here. Ask another superuser to remove the superuser right first.';
  END IF;

  SELECT o.name INTO _blocking
    FROM memberships m
    JOIN organizations o ON o.id = m.organization_id
   WHERE m.user_id = _me
     AND m.role = 'owner'
     AND EXISTS (SELECT 1 FROM memberships x WHERE x.organization_id = m.organization_id AND x.user_id <> _me)
     AND NOT EXISTS (SELECT 1 FROM memberships x WHERE x.organization_id = m.organization_id AND x.user_id <> _me AND x.role = 'owner')
   ORDER BY o.name
   LIMIT 1;
  IF _blocking IS NOT NULL THEN
    RAISE EXCEPTION 'You are the only owner of "%". Make another member an owner first.', _blocking;
  END IF;

  SELECT coalesce(array_agg(m.organization_id), '{}') INTO _orgs
    FROM memberships m
   WHERE m.user_id = _me
     AND NOT EXISTS (SELECT 1 FROM memberships x WHERE x.organization_id = m.organization_id AND x.user_id <> _me);

  SELECT o.name INTO _blocking
    FROM organizations o
    JOIN backlog_trees t ON t.organization_id = o.id
    JOIN backlog_tree_shares s ON s.tree_id = t.id
   WHERE o.id = ANY(_orgs) AND s.organization_id <> o.id
   ORDER BY o.name
   LIMIT 1;
  IF _blocking IS NOT NULL THEN
    RAISE EXCEPTION '"%" shares a tree with another organization. Stop sharing it first, or ask for the organization to be deleted.', _blocking;
  END IF;

  RETURN _orgs;
END;
$function$;

-- Called only by the two functions below, which pass the caller's own id.
REVOKE EXECUTE ON FUNCTION public.account_deletion_organizations(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.empty_my_account(_batch integer DEFAULT 250)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _orgs uuid[] := public.account_deletion_organizations(public.current_user_id());
  _left integer;
BEGIN
  PERFORM set_config('burnups.skip_history', 'on', true);
  DELETE FROM work_items
   WHERE id IN (SELECT w.id FROM work_items w
                 WHERE w.organization_id = ANY(_orgs)
                 LIMIT greatest(1, least(coalesce(_batch, 250), 1000)));
  SELECT count(*) INTO _left FROM work_items WHERE organization_id = ANY(_orgs);
  RETURN _left;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.empty_my_account(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.empty_my_account(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _me uuid := public.current_user_id();
  _orgs uuid[] := public.account_deletion_organizations(_me);
  _org uuid;
BEGIN
  PERFORM set_config('burnups.skip_history', 'on', true);
  FOREACH _org IN ARRAY _orgs LOOP
    DELETE FROM organizations WHERE id = _org;
    PERFORM public.delete_organization_leftovers(_org);
  END LOOP;

  UPDATE change_log SET user_email = NULL WHERE user_id = _me AND user_email IS NOT NULL;
  DELETE FROM work_item_snoozes WHERE user_id = _me;
  UPDATE jira_connections SET created_by = NULL WHERE created_by = _me;
  UPDATE deleted_work_items SET deleted_by = NULL WHERE deleted_by = _me;
  UPDATE organization_backups SET created_by = NULL WHERE created_by = _me;
  -- Memberships, team places, Gmail connections and the rest go with it.
  DELETE FROM profiles WHERE id = _me;

  RETURN jsonb_build_object('deleted_organizations', to_jsonb(_orgs));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
