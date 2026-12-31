-- Lists whose jobs are queued on their own, also for another applicant.
--
-- Until now a job came to the queue only from the job ads dialog, and every
-- application was the superuser's own. A list named here is read each time the
-- runner asks for a job: a job on it that is not started and has a link gets
-- an application, however it got there. The application is written for
-- `applicant`, a short name the runner knows; null is the superuser.
--
-- Rows are made by hand, as with the runner's keys; nothing in the app reads
-- or writes them.

CREATE TABLE public.application_lists (
  tree_id text NOT NULL,
  backlog_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- The runner looks up a file by this name, so nothing but a plain word.
  applicant text CHECK (applicant ~ '^[a-z][a-z0-9-]{0,30}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tree_id, backlog_id)
);
CREATE INDEX application_lists_user ON public.application_lists (user_id);
ALTER TABLE public.application_lists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.application_lists FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.application_lists TO service_role;

-- Not granted to authenticated for insert: jobs from the dialog are the
-- superuser's own.
ALTER TABLE public.application_runs
  ADD COLUMN IF NOT EXISTS applicant text CHECK (applicant ~ '^[a-z][a-z0-9-]{0,30}$');

COMMENT ON COLUMN public.application_runs.applicant IS
  'Who the application is for, from application_lists. Null: the superuser who asked for it.';

-- Queue what is new on the user's lists. A job queued before, whatever came of
-- it, is left as it is. Only lists the user can open; an unusable link is
-- passed over, so that it can't stop the queue. Called only by the claim below.
CREATE OR REPLACE FUNCTION public.queue_application_lists(_user uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  INSERT INTO public.application_runs
    (organization_id, requested_by, work_item_id, tree_id, backlog_id, url, title, applicant)
  SELECT w.organization_id, _user, w.id, l.tree_id, l.backlog_id, link.url, left(w.title, 500), l.applicant
  FROM public.application_lists l
  JOIN public.work_items w ON w.backlog_assignments ->> l.tree_id = l.backlog_id AND w.status = 'not_started'
  CROSS JOIN LATERAL (
    SELECT btrim(h.url) AS url
    FROM public.work_item_hyperlinks h
    WHERE h.work_item_id = w.id
      AND btrim(h.url) ~ '^https?://[^[:space:]]+$'
      AND length(btrim(h.url)) <= 2000
    ORDER BY h.rank, h.created_at, h.id
    LIMIT 1
  ) AS link
  WHERE l.user_id = _user
    AND public.is_tree_accessible(_user, l.tree_id)
    AND NOT EXISTS (SELECT 1 FROM public.application_runs r WHERE r.work_item_id = w.id AND r.organization_id = w.organization_id)
  ON CONFLICT (organization_id, url) DO NOTHING;
$function$;
REVOKE EXECUTE ON FUNCTION public.queue_application_lists(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- As in 20261229140000, but the lists are read first and the job says who it
-- is for.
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
  PERFORM public.queue_application_lists(_user);

  SELECT r.* INTO _run
  FROM public.application_runs r
  JOIN public.work_items w ON w.id = r.work_item_id AND w.organization_id = r.organization_id
  WHERE r.requested_by = _user
    AND w.backlog_assignments ->> r.tree_id = r.backlog_id AND w.status NOT IN ('in_progress', 'blocked', 'done')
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
  WHERE r.requested_by = _user AND r.status = 'queued' AND w.backlog_assignments ->> r.tree_id = r.backlog_id AND w.status NOT IN ('in_progress', 'blocked', 'done');

  RETURN jsonb_build_object(
    'id', _run.id, 'url', _run.url, 'title', _run.title, 'rating', _rating,
    'attempt', _run.attempts + 1, 'waiting', _waiting, 'applicant', _run.applicant
  );
END;
$function$;

NOTIFY pgrst, 'reload schema';
