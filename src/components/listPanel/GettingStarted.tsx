import { useMemo, useState } from "react";
import { CheckCircle2, Circle, Smartphone, X } from "lucide-react";
import type { WorkItem } from "@/types/models";
import { useAppStore } from "@/store/appStore";
import {
  closeSteps,
  findJobsTree,
  gettingStartedSteps,
  stepsClosed,
  type GeneralStepKey,
  type JobStepKey,
  type JobsTree,
  type StepKey,
} from "./startSteps";
import { OrgNameLine } from "./OrgNameLine";
import { useInstallWay } from "@/lib/installPrompt";
import { removableExamples } from "@/store/exampleContent";
import { toast } from "@/hooks/use-toast";

interface StepText {
  title: string;
  how: string;
}

const TEXT: Record<GeneralStepKey, StepText> = {
  more: {
    title: "Add a few items of your own",
    how: "Use + at the top of the list. The clipboard button next to it adds one item per copied line.",
  },
  nest: {
    title: "Put an item under another",
    how: "Select it and press Tab (Shift+Tab takes it back out), or drag it onto the other item.",
  },
  done: {
    title: "Mark an item done",
    how: "Double-click it, or click its coloured dot and pick Done.",
  },
};

/** “Applied, waiting”: list names carry commas, so each is quoted. */
const quoted = (name: string) => `“${name}”`;

/** "a", "a or b", "a, b or c". */
function either(names: string[]): string {
  const q = names.map(quoted);
  return q.length < 2 ? (q[0] ?? "") : `${q.slice(0, -1).join(", ")} or ${q[q.length - 1]}`;
}

/**
 * A job search's steps, in the names the person's lists have now: the first
 * list of the jobs tree takes the ads picked out, the others follow an
 * application along.
 */
function jobText(key: JobStepKey, jobs: JobsTree): StepText {
  const [first, ...rest] = jobs.lists.map((l) => l.name);
  switch (key) {
    case "find":
      return {
        title: "Find jobs that interest you",
        how: "Scroll the ads, or press / and type a word to filter them: a town, a skill, an employer. New ads arrive at the top.",
      };
    case "rate":
      return {
        title: "Rate them with stars",
        how: "Click the stars on a job's row, five for the best fits. The sort button above the list puts the best rated first.",
      };
    case "pick":
      return {
        title: `Move the best ones to ${quoted(first)}`,
        how: `Drag a job onto ${quoted(first)} in the lists on the left and choose Move. Or select it, press M and pick the list.`,
      };
    case "advance":
      return {
        title: "Move each one along as you apply",
        how: `Drag it on to ${either(rest)} as the application goes. Its stars go with it.`,
      };
  }
}

function stepText(key: StepKey, jobs: JobsTree | null): StepText {
  return key in TEXT ? TEXT[key as GeneralStepKey] : jobText(key as JobStepKey, jobs!);
}

/**
 * What to do after the first item, at the foot of the list in a new
 * organisation. The first-item prompt used to be the only help: once it was
 * answered the person was on their own, and of 34 people who signed up from
 * August to mid-November 2026 only 4 came back after their first day. The
 * steps tick off as they are done and the panel stays until closed.
 *
 * It also carries the organisation's name, which otherwise lives under the
 * first-item box: someone arriving from the try-out brings items along, so
 * that box is never shown to them (2026-11-16).
 *
 * An account made from the public job list starts with hundreds of ads and a
 * "My jobs" tree, where adding items and marking them done mean little: its
 * steps are a job search's, finding, rating and moving ads through the lists
 * of that tree (2026-12-11).
 */
export function GettingStarted({
  orgId,
  workItems,
  org,
}: {
  orgId: string;
  workItems: Record<string, WorkItem>;
  /** The organisation's name, for those who may rename it. */
  org?: { name: string; onRename: (name: string) => Promise<void> };
}) {
  const [closed, setClosed] = useState(() => stepsClosed(orgId));
  const trees = useAppStore((s) => s.backlogTrees);
  const lists = useAppStore((s) => s.backlogs);
  const jobs = useMemo(() => (closed ? null : findJobsTree(trees, lists)), [trees, lists, closed]);
  // Worked out at every change to any item, so not at all once closed.
  const steps = useMemo(
    () => (closed ? null : gettingStartedSteps(workItems, new Date(), jobs)),
    [workItems, closed, jobs],
  );
  const install = useInstallWay();
  const examples = useMemo(() => (closed ? [] : removableExamples(orgId, workItems)), [orgId, workItems, closed]);
  if (!steps || closed) return null;

  // Closing used to ask "what were you hoping Agilefant would do?" first
  // (2026-11-16). It met the people who had learnt the basics, not those
  // who left, and stood in the way of closing (2026-11-24): closing closes.
  const close = () => {
    closeSteps(orgId);
    setClosed(true);
  };

  const removeExamples = () => {
    useAppStore.getState().deleteWorkItemsBulk(examples);
    toast({ title: "The examples are gone", description: "The lists stay, ready for your own items. Undo brings the examples back." });
  };

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  return (
    <section
      aria-labelledby="getting-started-heading"
      className="max-h-[50%] shrink-0 overflow-y-auto border-t bg-muted/40 px-3 py-2.5"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2">
        <h2 id="getting-started-heading" className="text-sm font-semibold">
          {allDone ? "That's the basics" : jobs ? "Your job search" : "Getting started"}
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {doneCount} of {steps.length} done
        </span>
        <button
          type="button"
          className="ml-auto -mr-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Close getting started"
          onClick={close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {/* First: a one-time choice, worth making before the lists fill up. */}
      {org && (
        <div className="mt-2 space-y-2 border-b pb-2.5">
          <OrgNameLine name={org.name} onRename={org.onRename} />
        </div>
      )}
      {examples.length > 0 && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          The items here are examples: try things on them, or{" "}
          <button
            type="button"
            className="text-primary underline underline-offset-2 hover:no-underline"
            onClick={removeExamples}
          >
            remove the examples
          </button>{" "}
          and start with your own.
        </p>
      )}
      <ol className="mt-1.5 space-y-1.5">
        {steps.map((s) => {
          const text = stepText(s.key, jobs);
          return (
            <li key={s.key} className="flex items-start gap-2 text-sm">
              {s.done ? (
                <CheckCircle2 aria-hidden className="w-4 h-4 mt-0.5 shrink-0 text-primary" />
              ) : (
                <Circle aria-hidden className="w-4 h-4 mt-0.5 shrink-0 text-muted-foreground/60" />
              )}
              <div className="min-w-0">
                <span className={s.done ? "text-muted-foreground line-through" : ""}>{text.title}</span>
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
                {!s.done && <span className="block text-xs text-muted-foreground">{text.how}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {/* An icon on the home screen brings people back; offered where the
          browser can install the app, and explained on an iPhone. */}
      {install && (
        <div className="mt-2 flex items-start gap-2 border-t pt-2 text-sm">
          <Smartphone aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          {install.kind === "prompt" ? (
            <button
              type="button"
              className="text-left text-primary underline underline-offset-2 hover:no-underline"
              onClick={() => void install.install()}
            >
              Put Agilefant on your home screen
            </button>
          ) : (
            <span className="text-muted-foreground">
              To put Agilefant on your home screen, tap Share, then Add to Home Screen.
            </span>
          )}
        </div>
      )}
      {allDone && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          {jobs
            ? "From here: new ads keep arriving at the top within an hour of being published, and you can rename or add lists to suit your search."
            : "From here: rename your lists, add more trees, and switch on extras such as story points in your organisation's settings."}
        </p>
      )}
    </section>
  );
}
