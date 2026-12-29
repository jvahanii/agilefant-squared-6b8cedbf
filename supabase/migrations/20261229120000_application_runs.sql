-- Applications written for the jobs a search puts on the shortlist.
--
-- The job ads dialog has a switch, off to begin with: "Write applications".
-- With it on, each job the dialog puts in its first Mirror to list is queued
-- here, and a program on the superuser's own computer takes them one by one,
-- the best rated first, and writes the application. It sends nothing to an
-- employer.
--
-- That program has no sign-in. It holds a key that can do two things, take the
-- next job in its owner's queue and say how a job it took went; only the key's
-- hash is kept here.

ALTER TABLE public.gmail_import_queries
  ADD COLUMN IF NOT EXISTS write_applications boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.gmail_import_queries.write_applications IS
  'Queue an application (application_runs) for each job the picker puts in the first Mirror to list. A superuser''s switch.';

CREATE TABLE public.application_runs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL DEFAULT public.current_user_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- No foreign key: the item may be saved a moment after it is queued.
  work_item_id text NOT NULL,
  tree_id text NOT NULL,
  backlog_id text NOT NULL,
  url text NOT NULL CHECK (url ~ '^https?://[^[:space:]]+$' AND length(url) <= 2000),
  title text NOT NULL CHECK (length(title) <= 500),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed', 'skipped')),
  attempts smallint NOT NULL DEFAULT 0,
  note text CHECK (length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  -- A job is applied for once, however often it is switched on.
  UNIQUE (organization_id, url)
);
CREATE INDEX application_runs_waiting ON public.application_runs (requested_by, status);
CREATE INDEX application_runs_requested_by ON public.application_runs (requested_by);

ALTER TABLE public.application_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.application_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.application_runs TO authenticated;
-- Status, attempts and times are the runner's to set, not the queuer's.
GRANT INSERT (organization_id, work_item_id, tree_id, backlog_id, url, title) ON public.application_runs TO authenticated;
GRANT ALL ON public.application_runs TO service_role;

CREATE POLICY "Superusers see their own application runs"
  ON public.application_runs FOR SELECT TO authenticated
  USING (requested_by = (SELECT public.current_user_id()) AND public.is_superuser((SELECT public.current_user_id())));

CREATE POLICY "Superusers queue applications in their organizations"
  ON public.application_runs FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = (SELECT public.current_user_id())
    AND public.is_superuser((SELECT public.current_user_id()))
    AND public.is_member_of((SELECT public.current_user_id()), organization_id)
  );

CREATE POLICY "Superusers take their own applications out of the queue"
  ON public.application_runs FOR DELETE TO authenticated
  USING (requested_by = (SELECT public.current_user_id()) AND public.is_superuser((SELECT public.current_user_id())));

-- Keys are made by hand; nothing in the app reads or writes them. Setting
-- revoked_at stops one.
CREATE TABLE public.application_runner_keys (
  key_hash text NOT NULL PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX application_runner_keys_user ON public.application_runner_keys (user_id);
ALTER TABLE public.application_runner_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.application_runner_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.application_runner_keys TO service_role;

-- The user a key belongs to, or an error. A key stops with its owner's
-- superuser rights. Called only by the two functions below.
CREATE OR REPLACE FUNCTION public.application_runner_user(_key text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _user uuid;
BEGIN
  SELECT k.user_id INTO _user
  FROM public.application_runner_keys k
  WHERE k.key_hash = encode(sha256(convert_to(coalesce(_key, ''), 'UTF8')), 'hex')
    AND k.revoked_at IS NULL
    AND public.is_superuser(k.user_id);
  IF _user IS NULL THEN
    RAISE EXCEPTION 'Permission denied: unknown key' USING ERRCODE = '42501';
  END IF;
  RETURN _user;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.application_runner_user(text) FROM PUBLIC, anon, authenticated, service_role;

-- Take the next job: the best rated first, going by the item's stars now
-- rather than when it was queued, then the one closing soonest, then the one
-- queued first. Only a job still on the list it was queued for: one moved on
-- since, to the jobs applied for or skipped, waits and is not written.
--
-- One left running for six hours was cut off, by a computer put to sleep say,
-- and is given one more try.
--
-- Null when there is nothing to do; otherwise the job, with how many more wait.
CREATE OR REPLACE FUNCTION public.claim_application_run(_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _user uuid := public.application_runner_user(_key);
  _run public.application_runs;
  _rating smallint;
  _waiting integer;
BEGIN
  SELECT r.* INTO _run
  FROM public.application_runs r
  JOIN public.work_items w ON w.id = r.work_item_id AND w.organization_id = r.organization_id
  WHERE r.requested_by = _user
    AND w.backlog_assignments ->> r.tree_id = r.backlog_id
    AND (r.status = 'queued'
      OR (r.status = 'running' AND r.attempts < 2 AND r.started_at < now() - interval '6 hours'))
  ORDER BY w.rating DESC NULLS LAST, w.deadline ASC NULLS LAST, r.created_at, r.id
  LIMIT 1
  FOR UPDATE OF r SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.application_runs
  SET status = 'running', attempts = attempts + 1, started_at = now(), finished_at = NULL, note = NULL
  WHERE id = _run.id;

  SELECT w.rating INTO _rating FROM public.work_items w WHERE w.id = _run.work_item_id;
  SELECT count(*) INTO _waiting
  FROM public.application_runs r
  JOIN public.work_items w ON w.id = r.work_item_id AND w.organization_id = r.organization_id
  WHERE r.requested_by = _user AND r.status = 'queued' AND w.backlog_assignments ->> r.tree_id = r.backlog_id;

  RETURN jsonb_build_object(
    'id', _run.id, 'url', _run.url, 'title', _run.title, 'rating', _rating,
    'attempt', _run.attempts + 1, 'waiting', _waiting
  );
END;
$function$;

-- Say how a job that was taken went. 'queued' puts it back for another run.
CREATE OR REPLACE FUNCTION public.finish_application_run(_key text, _id uuid, _status text, _note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _user uuid := public.application_runner_user(_key);
BEGIN
  IF _status NOT IN ('ready', 'failed', 'skipped', 'queued') THEN
    RAISE EXCEPTION 'Unknown status: %', _status USING ERRCODE = '22023';
  END IF;
  UPDATE public.application_runs
  SET status = _status, note = left(_note, 2000), finished_at = CASE WHEN _status = 'queued' THEN NULL ELSE now() END
  WHERE id = _id AND requested_by = _user AND status = 'running';
  RETURN FOUND;
END;
$function$;

-- Anyone holding the public key can call these two; without a runner's key
-- they do nothing.
REVOKE EXECUTE ON FUNCTION public.claim_application_run(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.finish_application_run(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_application_run(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finish_application_run(text, uuid, text, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
