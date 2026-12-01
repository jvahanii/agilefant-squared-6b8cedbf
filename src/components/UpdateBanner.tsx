/**
 * A slim bar at the bottom of the screen when the site has a newer build than
 * the one you are looking at.
 *
 * It never reloads anything by itself: the reload is a button, so nobody loses
 * a half-finished edit to a deployment. Dismissing it holds the bar back for
 * that build alone — a later build raises it again.
 *
 * `z-40` puts it above the page but below the dialogs, sheets and confirmations,
 * which are `z-50`, so it can never cover something you are mid-way through.
 */
import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppVersion } from "@/hooks/useAppVersion";
import { APP_BUILD, browserNavigator, reloadIntoNewBuild, type BuildInfo, type BuildNavigator } from "@/lib/appVersion";

/**
 * Which build was dismissed, in this browser. One key, holding one `builtAt`
 * and overwritten by the next dismissal, so nothing accumulates and nothing
 * needs expiring: any build other than the one named raises the bar again.
 *
 * It has to outlive the page. Dismissal used to be component state alone, and a
 * phone browser that evicts a background tab remounts the component on return
 * with that state gone — so a bar you had already waved away came back, over and
 * over, which is exactly where this was noticed.
 */
const DISMISSED_KEY = "agilefant.updateBanner.dismissed";

function dismissedBefore(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

function rememberDismissed(builtAt: string): void {
  try {
    localStorage.setItem(DISMISSED_KEY, builtAt);
  } catch {
    // Private windows: the bar comes back, which is no worse than before.
  }
}

interface UpdateBannerProps {
  navigator?: BuildNavigator;
  current?: BuildInfo;
}

export function UpdateBanner({ navigator = browserNavigator, current = APP_BUILD }: UpdateBannerProps = {}) {
  const live = useAppVersion(current);
  const [dismissedFor, setDismissedFor] = useState<string | null>(dismissedBefore);

  if (!live || dismissedFor === live.builtAt) return null;

  const dismiss = () => {
    setDismissedFor(live.builtAt);
    rememberDismissed(live.builtAt);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] text-foreground shadow-lg"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <span className="min-w-0 flex-1 text-sm">A new version is here</span>
        <Button size="sm" onClick={() => reloadIntoNewBuild(live, navigator)}>
          Reload
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Dismiss"
          className="h-9 w-9 shrink-0"
          onClick={dismiss}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
