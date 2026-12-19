-- A second list a saved job search can mirror postings into.
--
-- The picker mirrors the rows switched on into one list, chosen per search
-- (auto_place_mirror_backlog_id, 20260922090000). A posting can matter to more
-- than one person: one for the shortlist in your own tree may also be one to
-- pass on, into a list in a tree another organization shares with yours. Each
-- row now has a switch for each of the two lists, and the second list is chosen
-- per search like the first.
--
-- Text and kept by id, like the columns beside it. Null means none: unlike the
-- first, the second list has no default.

ALTER TABLE public.gmail_import_queries
  ADD COLUMN IF NOT EXISTS auto_place_second_mirror_backlog_id text;

COMMENT ON COLUMN public.gmail_import_queries.auto_place_second_mirror_backlog_id IS
  'A second backlog the picker mirrors postings into, each row switched on for it separately. Null = none.';
