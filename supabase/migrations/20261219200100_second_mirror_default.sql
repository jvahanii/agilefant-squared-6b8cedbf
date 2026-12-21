-- The second list a saved job search mirrors into now has a default.
--
-- 20261219183000 added the column with null meaning none. Asked for, the
-- second list now starts at a default list, as the first one does
-- (DEFAULT_SECOND_MIRROR_BACKLOG_ID in src/lib/autoPlace.ts); each row's
-- switch for it still starts off. Null now means that default, so a search
-- that chooses Nowhere saves 'none' instead (NO_SECOND_MIRROR).
--
-- Only the column's description changes. Rows left null pick up the default;
-- when this was written the one saved search had chosen its second list
-- itself, so it keeps that one.

COMMENT ON COLUMN public.gmail_import_queries.auto_place_second_mirror_backlog_id IS
  'A second backlog the picker mirrors postings into, each row switched on for it separately. Null = the default list (DEFAULT_SECOND_MIRROR_BACKLOG_ID in src/lib/autoPlace.ts), where the organization has it; ''none'' = none.';
