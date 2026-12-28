# Architecture rules

- Route build updates and stale-chunk recovery through `src/lib/appVersion.ts` using cache-busting document navigation; ordinary reloads can reuse obsolete HTML. Keep automatic error recovery rate-limited in session storage and allow manual recovery without storage.
- Edit work-item descriptions through the shared description dialog and the app-store mutation; existing work-item persistence and Jira reconciliation carry the field in both directions.
- Jira ADF documents must put `version: 1` at the document root; test the API document shape, since text round trips alone do not establish Jira accepts it.
- Remember deleted lists and trees in `src/store/deletedContainers.ts` and skip them in every list/tree save; queued item saves otherwise write deleted containers back. Only undo may forget them.
- Sync external web links through the shared Jira reconciliation baseline, merging by safe URL; never alter Jira application-owned remote links, and preserve existing links on first adoption.
- The blog at /blog is static pages built from `blog/posts` by `blog/blog.ts` (a plugin in vite.config.ts): a new post is one HTML file there, named date-address, with its pictures in `public/blog/images`. Keep existing post addresses: dragilefant.com links map to them one to one. No scripts or embeds; the site's policy blocks them.
