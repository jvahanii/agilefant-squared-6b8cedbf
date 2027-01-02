/**
 * Which build this app is running, and which build the site is now serving.
 *
 * The bundle carries its own identity (`__APP_BUILD__`, injected at build time)
 * and the deployed site publishes the same shape as `version.json`. Comparing
 * the two is the only way to notice a new deployment: the app has no service
 * worker, so nothing tells it the files underneath have changed.
 */

export type BuildInfo = { commit: string; builtAt: string };

/**
 * The build this copy of the app was made from. Empty when the constant was not
 * injected — the test runner and any hand-rolled bundle — which reads as
 * "nothing matches", so no bar is raised.
 */
export const APP_BUILD: BuildInfo =
  typeof __APP_BUILD__ !== "undefined" && __APP_BUILD__
    ? __APP_BUILD__
    : { commit: "unknown", builtAt: "" };

/**
 * Navigation goes through this object rather than straight to `window.location`,
 * so a test can watch what the bar would do instead of actually leaving the
 * page.
 */
export interface BuildNavigator {
  reload(): void;
  replace(url: string): void;
}

export const browserNavigator: BuildNavigator = {
  reload: () => window.location.reload(),
  replace: (url) => window.location.replace(url),
};

/**
 * Asks the site which build it is serving.
 *
 * Resolves to `null` whenever the answer is not usable, which is most of the
 * time in development: the SPA fallback answers an unknown path with
 * `index.html` and status 200, so a missing `version.json` looks exactly like a
 * successful request. Only a JSON body naming a build counts.
 */
export async function fetchLiveBuild(): Promise<BuildInfo | null> {
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (!res.ok) return null;
    if (!(res.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await res.json()) as Partial<BuildInfo> | null;
    if (!body || typeof body.builtAt !== "string" || !body.builtAt) return null;
    return { commit: typeof body.commit === "string" ? body.commit : "unknown", builtAt: body.builtAt };
  } catch {
    return null;
  }
}

/**
 * Whether a commit is one we can compare at all. The constant is not injected
 * under the test runner, and `version.json` from an older deploy may not name
 * one, so both ends can be a placeholder rather than a revision.
 */
function namesACommit(commit: string): boolean {
  return commit !== "" && commit !== "unknown";
}

/**
 * Whether the live build is not the one on screen.
 *
 * Deliberately "different" rather than "later": a rollback that leaves your open
 * tab running something the site no longer serves is just as much a dead end,
 * and the bar is the only way back onto what everyone else is seeing. A rollback
 * lands on another commit, so the commit comparison below still catches it.
 *
 * The timestamp alone is not enough to go on. `builtAt` is minted fresh at every
 * build (vite.config.ts), so a rebuild of the very same commit — a failed deploy
 * retried, a cache purge, a Lovable republish — produced a new timestamp and
 * raised the bar over code that had not changed by one byte. The asset names are
 * content-hashed, so there was nothing for the reload to fetch either. When both
 * ends name a commit and it is the same commit, the site is serving what the tab
 * is already running, whatever the timestamps say.
 */
export function isNewerBuild(live: BuildInfo, current: BuildInfo = APP_BUILD): boolean {
  if (live.builtAt === current.builtAt) return false;
  if (namesACommit(live.commit) && namesACommit(current.commit)) return live.commit !== current.commit;
  return true;
}

/**
 * Address marker that forces the browser to fetch a fresh copy of the page
 * instead of handing back the one it kept. Stripped once the new build is up,
 * so nobody ends up sharing a link with it in.
 */
export const BUILD_MARKER = "v";

export function buildMarkerUrl(build: BuildInfo): string {
  const params = new URLSearchParams(window.location.search);
  params.set(BUILD_MARKER, build.builtAt);
  const query = params.toString();
  return `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
}

/**
 * Leaves the current page for the live build.
 *
 * Go straight to a different document cache key: a normal reload can return
 * the same obsolete HTML. The marker check prevents repeated navigation to a
 * build the host still cannot serve.
 */
export function reloadIntoNewBuild(live: BuildInfo, nav: BuildNavigator = browserNavigator): void {
  const params = new URLSearchParams(window.location.search);
  if (params.get(BUILD_MARKER) === live.builtAt) return;
  nav.replace(buildMarkerUrl(live));
}

/** Recover even when version.json is missing or the current build is unknown. */
export function reloadFreshPage(nav: BuildNavigator = browserNavigator): void {
  nav.replace(buildMarkerUrl({ commit: "recovery", builtAt: `recovery-${Date.now()}` }));
}

/**
 * Removes a build marker left in the address by a forced reload.
 */
export function stripBuildMarker(): void {
  try {
    // Checked before deleting: `delete` reports nothing useful here, so asking
    // afterwards would never tell us the address actually changed.
    const url = new URL(window.location.href);
    if (url.searchParams.has(BUILD_MARKER)) {
      url.searchParams.delete(BUILD_MARKER);
      window.history.replaceState(null, "", url.toString());
    }
  } catch {
    // An address we cannot rewrite is not worth failing over.
  }
}

/** The script this page was started from; null where the app was not built (development). */
function ownScript(): string | null {
  return document.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute("src") ?? null;
}

/**
 * Replaces the browser's saved copy of this address when it is from another build.
 *
 * A browser that reopens a tab it had thrown out, or all its tabs when it
 * starts, shows the saved copy without asking the site. The reload button
 * fetches the new page under a marked address, so the copy saved under the
 * plain one stayed old: every reopening brought the old build back, and the bar
 * with it, though nothing had been deployed since (2027-01-02).
 *
 * Call only when the app on screen is up to date. Reads the cache alone, and
 * asks the site only when what is there is another build's. Never throws.
 */
export async function refreshSavedPage(): Promise<void> {
  const script = ownScript();
  if (!script) return;
  const address = window.location.pathname + window.location.search;
  try {
    const saved = await fetch(address, { cache: "only-if-cached", mode: "same-origin" });
    if (saved.ok && (await saved.text()).includes(script)) return;
    const fresh = await fetch(address, { cache: "reload" });
    await fresh.text();
  } catch {
    // Nothing saved (only-if-cached fails then), or no network: a reopened tab
    // asks the site itself, or the next check tries again.
  }
}
