-- Share a backlog tree with an organisation you do not belong to.
--
-- The Share dialog found the other organisation itself, reading organizations
-- by slug, and then inserted the share. But organizations shows a signed-in
-- person only the organisations they are a member of (superusers see all), so
-- for everyone else the lookup came back empty and the dialog said "No
-- organization with that slug" -- for every organisation they were not in.
-- Sharing only ever worked for someone in both organisations, or a superuser.
-- On 2026-12-19 the owner of another organisation tried to share a tree with
-- "Agilefant", as "agilefant" and then "agilefant.org"; neither got as far as
-- the insert.
--
-- share_tree_with_organization() finds the organisation by its slug and makes
-- the share, under the rule the insert policy has always had: an owner or admin
-- of the organisation that owns the tree, or a superuser. Who may share is
-- asked before the slug is looked up, so nobody else can use it to learn which
-- slugs exist. The slug is what the dialog has always asked for; owners and
-- admins see their own in Organization Settings.
--
-- get_tree_shares() gives the dialog the organisations a tree is shared with,
-- by name. It read the names from organizations as well, so even a share that
-- worked would have been listed as "Unknown". It returns the share rows the
-- select policy already lets the caller read, now with names, which
-- get_trees_sharing_info() already shows to everyone who can see the tree.

BEGIN;

CREATE OR REPLACE FUNCTION public.share_tree_with_organization(_tree_id text, _organization_slug text)
 RETURNS TABLE(share_id uuid, org_id uuid, org_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _caller uuid := public.current_user_id();
  _owner uuid;
  _target uuid;
  _target_name text;
  _share uuid;
BEGIN
  SELECT bt.organization_id INTO _owner FROM public.backlog_trees bt WHERE bt.id = _tree_id;

  -- A tree that does not exist is refused like one the caller may not share,
  -- so the answer says nothing about other organisations' trees. A caller the
  -- database cannot identify has no role anywhere and is refused too.
  IF _owner IS NULL OR NOT (
    COALESCE(public.is_tree_admin(_caller, _tree_id), false)
    OR COALESCE(public.is_superuser(_caller), false)
  ) THEN
    RAISE EXCEPTION 'Only an owner or admin of the organization that owns this tree can share it'
      USING ERRCODE = '42501';
  END IF;

  SELECT o.id, o.name INTO _target, _target_name
    FROM public.organizations o
   WHERE o.slug = lower(btrim(_organization_slug));

  IF _target IS NULL THEN
    RAISE EXCEPTION 'No organization with that slug' USING ERRCODE = 'P0002';
  END IF;

  IF _target = _owner THEN
    RAISE EXCEPTION 'This organization owns the tree' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.backlog_tree_shares (tree_id, organization_id)
  VALUES (_tree_id, _target)
  ON CONFLICT (tree_id, organization_id) DO NOTHING
  RETURNING id INTO _share;

  IF _share IS NULL THEN
    RAISE EXCEPTION 'The tree is already shared with %', _target_name USING ERRCODE = '23505';
  END IF;

  RETURN QUERY SELECT _share, _target, _target_name;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tree_shares(_tree_id text)
 RETURNS TABLE(share_id uuid, org_id uuid, org_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (SELECT public.current_user_id() AS id)
  SELECT s.id, s.organization_id, o.name
    FROM public.backlog_tree_shares s
    JOIN public.organizations o ON o.id = s.organization_id
    CROSS JOIN me
   WHERE s.tree_id = _tree_id
     -- The select policy on backlog_tree_shares, row by row.
     AND (public.is_tree_owner_member(me.id, s.tree_id)
          OR public.is_member_of(me.id, s.organization_id)
          OR public.is_superuser(me.id))
   ORDER BY o.name, s.created_at
$function$;

-- Signed-in callers only (20261112090000 already keeps new functions from anon).
REVOKE ALL ON FUNCTION public.share_tree_with_organization(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_tree_shares(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_tree_with_organization(text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tree_shares(text) TO authenticated, service_role;

COMMIT;
