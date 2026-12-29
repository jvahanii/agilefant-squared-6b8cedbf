-- A job someone has started on by hand is not taken from the queue.
--
-- An item in progress, blocked or done on the shortlist is one whose
-- application is being written, or is waiting to be sent, or has gone. The
-- queue leaves it until its status says otherwise. The rest of
-- claim_application_run is as in 20261229120000.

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
    'attempt', _run.attempts + 1, 'waiting', _waiting
  );
END;
$function$;
