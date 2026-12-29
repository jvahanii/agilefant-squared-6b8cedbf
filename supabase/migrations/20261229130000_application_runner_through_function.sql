-- The application runner goes through a server function.
--
-- 20261229120000 let signed-out callers call the two queue functions, which
-- did nothing without a runner's key. Only what a public page needs is callable
-- signed out here (scripts/check-db-access.sql), and this is not that: the
-- application-runner edge function takes the runner's key instead, and calls
-- these as the server. The key is still checked in the functions themselves.

REVOKE EXECUTE ON FUNCTION public.claim_application_run(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.finish_application_run(text, uuid, text, text) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
