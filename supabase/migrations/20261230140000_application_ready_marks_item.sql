-- An application that is ready to send moves its item to in progress, once.
--
-- When the letter and its files are final, the program that writes applications
-- says so with the ad's link, and the job's item goes from not started to in
-- progress. It happens once per application: ready_to_send_at remembers it, so
-- a letter corrected later doesn't move an item the user has moved since. An
-- item with any other status has been moved by hand already and is left alone.
--
-- A job applied for without the queue has no run yet. Its item is found by the
-- "Link:" line the job ads dialog writes in the description, and a run is made
-- for it, already ready, so that it too is marked once and never queued again.

ALTER TABLE public.application_runs
  ADD COLUMN IF NOT EXISTS ready_to_send_at timestamptz;

COMMENT ON COLUMN public.application_runs.ready_to_send_at IS
  'When the finished application marked its item in progress (mark_application_ready_to_send). Set once.';

-- 'marked'   the item is now in progress
-- 'already'  this application had been marked before; nothing changed
-- 'left'     the item had another status than not started, and keeps it
-- 'unknown'  no item has this link, or more than one does
CREATE OR REPLACE FUNCTION public.mark_application_ready_to_send(_key text, _url text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _user uuid := public.application_runner_user(_key);
  _link text := rtrim(btrim(coalesce(_url, '')), '/');
  _run public.application_runs;
  _items text[];
BEGIN
  IF _link !~ '^https?://[^[:space:]]+$' OR length(_link) > 2000 THEN
    RAISE EXCEPTION 'Not a link' USING ERRCODE = '22023';
  END IF;

  SELECT r.* INTO _run
  FROM public.application_runs r
  WHERE r.requested_by = _user AND rtrim(r.url, '/') = _link
  ORDER BY r.created_at
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    SELECT array_agg(w.id) INTO _items
    FROM public.work_items w
    WHERE public.is_member_of(_user, w.organization_id)
      AND strpos(w.description, 'Link: ' || _link) > 0
      AND EXISTS (
        SELECT 1 FROM regexp_split_to_table(w.description, E'\r?\n') AS line
        WHERE rtrim(btrim(line), '/') = 'Link: ' || _link
      );
    IF coalesce(array_length(_items, 1), 0) <> 1 THEN
      RETURN 'unknown';
    END IF;
    INSERT INTO public.application_runs
      (organization_id, requested_by, work_item_id, tree_id, backlog_id, url, title, status, finished_at)
    SELECT w.organization_id, _user, w.id, a.key, a.value, _link, left(w.title, 500), 'ready', now()
    FROM public.work_items w, jsonb_each_text(w.backlog_assignments) AS a
    WHERE w.id = _items[1]
    ORDER BY a.key
    LIMIT 1
    ON CONFLICT (organization_id, url) DO NOTHING
    RETURNING * INTO _run;
    IF _run.id IS NULL THEN
      RETURN 'unknown';
    END IF;
  END IF;

  IF _run.ready_to_send_at IS NOT NULL THEN
    RETURN 'already';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.work_items w
    WHERE w.id = _run.work_item_id AND w.organization_id = _run.organization_id
  ) THEN
    RETURN 'unknown';
  END IF;

  UPDATE public.application_runs SET ready_to_send_at = now() WHERE id = _run.id;
  UPDATE public.work_items
  SET status = 'in_progress'
  WHERE id = _run.work_item_id AND organization_id = _run.organization_id AND status = 'not_started';
  RETURN CASE WHEN FOUND THEN 'marked' ELSE 'left' END;
END;
$function$;

-- Called by the application-runner edge function only, as the other two are.
REVOKE EXECUTE ON FUNCTION public.mark_application_ready_to_send(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_application_ready_to_send(text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
