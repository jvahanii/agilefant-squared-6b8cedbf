-- Items deleted in a shared tree go through bulk_delete_work_items, which keeps
-- a copy to restore them from.
--
-- bulk_delete_work_items refused the whole batch when one item in it belonged
-- to an organisation the caller is not a member of. A tree shared between two
-- organisations holds items of both, so a delete there -- of the tree, of a
-- list, of a selection -- met that refusal, on either side. The app then
-- deleted the same rows directly, and the work_items delete policy ("Org
-- members and shared can delete") let it, for any item in a tree shared with
-- the caller's organisation. That delete kept no copy in deleted_work_items:
-- an undo could not bring back the items' links, financials, snoozes or
-- scrambled names. And the function's own check stopped nothing.
--
-- Now the function deletes, item by item, what that policy lets the caller
-- delete, keeps a copy of each, and leaves the rest where they are, as the
-- direct delete did. The app no longer deletes directly
-- (src/store/sync/writes.ts). restore_deleted_work_items puts back, item by
-- item, what the caller may: its organisation's own items, as before, and
-- items it deleted itself from a tree it can still reach -- which is how a
-- member of the organisation a tree is shared with undoes deleting one of the
-- owner's items. Of a mixed batch it used to restore nothing.
--
-- Who may delete an item in a shared tree is the policy's question, and stays
-- as it is. What changes elsewhere is the tree header: on a tree another
-- organisation shared with this one it no longer deletes the owner's lists
-- and items, and offers to remove the share instead (BacklogTreePanel,
-- src/store/app/treeOwner.ts).
--
-- Checked in production in a transaction that rolled back, 2026-12-21, with
-- fixture organisations: a receiving member or admin deleting the shared tree
-- deleted the owner's lists, and left the owner's items in no tree or deleted
-- them, with no copy; the owner deleting its own shared tree with a
-- collaborator's item in it was refused by the function too, and the direct
-- delete kept no copy either.

BEGIN;

CREATE OR REPLACE FUNCTION public.bulk_delete_work_items(_ids text[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _caller uuid;
  _server boolean;
  _superuser boolean;
  _deletable text[];
  _deleted integer;
BEGIN
  _caller := public.current_user_id();
  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  -- The server itself: the service role key, or a session that did not arrive
  -- through the Data API (20261130090000). Anyone else must be someone the
  -- database knows: a public link hands item ids out.
  _server := auth.role() = 'service_role'
             OR (auth.jwt() IS NULL AND session_user <> 'authenticator');
  IF NOT _server AND _caller IS NULL THEN
    RAISE EXCEPTION 'Permission denied: sign in first' USING ERRCODE = '42501';
  END IF;
  _superuser := COALESCE(is_superuser(_caller), false);

  -- The items the caller may delete, by the work_items delete policy's rule:
  -- its organisation's own, and those in a tree it can reach. Locked, so that
  -- none moves out of reach before it is deleted. The rest are left alone.
  SELECT COALESCE(array_agg(allowed.id), '{}') INTO _deletable
    FROM (
      SELECT wi.id
        FROM work_items wi
       WHERE wi.id = ANY(_ids)
         AND (_server
              OR _superuser
              OR is_member_of(_caller, wi.organization_id)
              OR has_accessible_tree_assignment(_caller, wi.backlog_assignments))
         FOR UPDATE OF wi
    ) allowed;

  IF array_length(_deletable, 1) IS NULL THEN
    RETURN 0;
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
  WHERE w.id = ANY(_deletable);

  PERFORM set_config('burnups.skip_history', 'on', true);
  DELETE FROM work_items WHERE id = ANY(_deletable);
  GET DIAGNOSTICS _deleted = ROW_COUNT;
  RETURN _deleted;
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_deleted_work_items(_ids text[])
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _caller uuid;
  _unasked boolean;
  _row deleted_work_items%ROWTYPE;
  _restored text[] := '{}';
BEGIN
  _caller := public.current_user_id();
  IF _ids IS NULL OR array_length(_ids, 1) IS NULL THEN
    RETURN _restored;
  END IF;

  -- Only a database session with no JWT at all (a migration, the SQL editor)
  -- restores without being asked who it is, and superusers restore anything.
  -- A request carrying a JWT with no matching profile is refused.
  _unasked := (_caller IS NULL AND auth.jwt() IS NULL) OR COALESCE(is_superuser(_caller), false);
  IF NOT _unasked AND _caller IS NULL THEN
    RAISE EXCEPTION 'Permission denied: sign in first' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('burnups.skip_history', 'on', true);

  FOR _row IN
    SELECT DISTINCT ON (d.work_item_id) d.*
    FROM deleted_work_items d
    WHERE d.work_item_id = ANY(_ids)
    ORDER BY d.work_item_id, d.deleted_at DESC, d.id DESC
  LOOP
    -- Its organisation's own items, and an item the caller deleted itself from
    -- a tree it can still reach. The rest stay deleted: the app writes what
    -- the page holds for them instead, as the row policies allow. A NULL --
    -- deleted_by is NULL for the server's deletes -- counts as no.
    CONTINUE WHEN NOT COALESCE(
      _unasked
      OR is_member_of(_caller, _row.organization_id)
      OR (_row.deleted_by = _caller
          AND has_accessible_tree_assignment(_caller, COALESCE(_row.item -> 'backlog_assignments', '{}'::jsonb))),
      false);

    INSERT INTO work_items
    SELECT (jsonb_populate_record(NULL::work_items, _row.item)).*
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO work_item_backlog_ranks
    SELECT (jsonb_populate_record(NULL::work_item_backlog_ranks, c)).*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_backlog_ranks', '[]'::jsonb)) c
    ON CONFLICT DO NOTHING;

    INSERT INTO work_item_board_ranks
    SELECT (jsonb_populate_record(NULL::work_item_board_ranks, c)).*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_board_ranks', '[]'::jsonb)) c
    ON CONFLICT DO NOTHING;

    INSERT INTO work_item_hyperlinks
    SELECT (jsonb_populate_record(NULL::work_item_hyperlinks, c)).*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_hyperlinks', '[]'::jsonb)) c
    ON CONFLICT DO NOTHING;

    -- A team deleted since would fail the foreign key and the whole restore;
    -- the assignment has nothing to point at, so it is dropped.
    INSERT INTO work_item_team_assignments
    SELECT r.*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_team_assignments', '[]'::jsonb)) c,
         LATERAL jsonb_populate_record(NULL::work_item_team_assignments, c) r
    WHERE EXISTS (SELECT 1 FROM teams t WHERE t.id = r.team_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO work_item_financials
    SELECT (jsonb_populate_record(NULL::work_item_financials, c)).*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_financials', '[]'::jsonb)) c
    ON CONFLICT DO NOTHING;

    INSERT INTO work_item_snoozes
    SELECT (jsonb_populate_record(NULL::work_item_snoozes, c)).*
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_snoozes', '[]'::jsonb)) c
    ON CONFLICT DO NOTHING;

    -- The stored title is the scramble, so the scramble row has to come back
    -- with it or the real title is lost for good. Its author may be gone.
    INSERT INTO work_item_scrambles
    SELECT r.work_item_id, r.organization_id,
           CASE WHEN EXISTS (SELECT 1 FROM profiles p WHERE p.id = r.scrambled_by) THEN r.scrambled_by END,
           r.original_title, r.created_at
    FROM jsonb_array_elements(COALESCE(_row.children->'work_item_scrambles', '[]'::jsonb)) c,
         LATERAL jsonb_populate_record(NULL::work_item_scrambles, c) r
    ON CONFLICT DO NOTHING;

    _restored := _restored || _row.work_item_id;
  END LOOP;

  DELETE FROM deleted_work_items WHERE work_item_id = ANY(_restored);
  RETURN _restored;
END;
$function$;

-- Signed-in callers and the server only, as before.
REVOKE ALL ON FUNCTION public.bulk_delete_work_items(text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_deleted_work_items(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulk_delete_work_items(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_deleted_work_items(text[]) TO authenticated, service_role;

COMMIT;
