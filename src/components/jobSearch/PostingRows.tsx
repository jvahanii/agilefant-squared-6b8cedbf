/**
 * How the picker lists what a search found: a heading for each email or
 * career page, and under it a row for each posting, with its tick, labels,
 * cities and — for one about to be imported or already in the tree — stars
 * and a switch for each list it can be mirrored to. Its closing date can be
 * changed on the row.
 */
import { useState } from "react";
import { Globe, LinkIcon, Mail, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { fromIsoDate, parseDeadlineInput, toIsoDate } from "@/lib/deadlineFormat";
import { StarRating } from "@/components/StarRating";
import {
  careerPageLine,
  cityLine,
  deadlineLabel,
  gmailMessageUrl,
  isCareerPageRow,
  senderAddress,
  senderName,
  alsoInLabel,
  type CareerPageNote,
  type PreviewLink,
  type groupBySourceEmail,
} from "@/lib/gmailPreview";
import type { WorkItem } from "@/types/models";

type Group = ReturnType<typeof groupBySourceEmail>[number];

/**
 * The source email (or career page), above the jobs it produced. It reads as a
 * heading rather than a first row: solid bar, an envelope, and the subject in
 * its own weight — the postings beneath sit in from its edge. The subject
 * wraps rather than truncates, since a digest subject is long and what
 * identifies it sits at the end.
 */
export function GroupHeading({
  group,
  page,
  allChecked,
  alreadyIn,
  onTickAll,
}: {
  group: Group;
  /** Set when the rows came from a career page rather than an email. */
  page: CareerPageNote | undefined;
  allChecked: boolean;
  alreadyIn: string | null;
  onTickAll: (on: boolean) => void;
}) {
  const fromPage = isCareerPageRow(group);
  return (
    // On a phone the link out goes below the text, which needs the width.
    <div className="flex flex-wrap items-start gap-2 border-b bg-muted px-2 py-2 sm:flex-nowrap">
      <Checkbox
        checked={allChecked}
        onCheckedChange={(c) => onTickAll(!!c)}
        className="mt-0.5"
        aria-label={`Select all ${group.links.length} from ${group.subject}`}
      />
      {fromPage ? (
        <Globe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : (
        <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-semibold leading-snug break-words">{group.subject}</p>
        {fromPage ? (
          <p className="text-xs text-muted-foreground break-all">Career page · {page?.url ?? group.from}</p>
        ) : (
          <p className="text-xs text-muted-foreground break-words">
            {senderName(group.from)}
            {senderAddress(group.from) && <span className="break-all"> &lt;{senderAddress(group.from)}&gt;</span>}
            {group.date && ` · ${new Date(group.date).toLocaleString()}`}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {fromPage
            ? `${group.links.length} new job${group.links.length === 1 ? "" : "s"} from this page${
                page ? ` · ${careerPageLine(page)}` : ""
              }`
            : `${group.links.length} job${group.links.length === 1 ? "" : "s"} in this email${alreadyIn ? ` · ${alreadyIn}` : ""}`}
        </p>
      </div>
      {fromPage ? (
        page && (
          <a
            href={page.url}
            target="_blank"
            rel="noreferrer"
            className="text-xs underline shrink-0 text-muted-foreground hover:text-foreground max-sm:w-full max-sm:pl-12"
            title="Open this career page"
          >
            Open page
          </a>
        )
      ) : (
        <a
          href={gmailMessageUrl(group.messageId)}
          target="_blank"
          rel="noreferrer"
          className="text-xs underline shrink-0 text-muted-foreground hover:text-foreground max-sm:w-full max-sm:pl-12"
          title="Open this email in Gmail"
        >
          Open in Gmail
        </a>
      )}
    </div>
  );
}

/** Stars and the mirror switches: for the item the import will make, or the one already in the tree. */
export interface RowExtras {
  /** For an unticked row whose posting is already imported: that item. */
  existing: WorkItem | undefined;
  /** The rating chosen for the item the import will make. */
  rating: number | undefined;
  onRate: (rating: number | undefined) => void;
  /** A switch for each list the rows switched on are mirrored to; none when nowhere. */
  mirrors: MirrorSwitch[];
  importing: boolean;
  /** The row's closing date, and how it is changed; absent where it cannot be. */
  deadline?: DeadlineEdit;
}

/**
 * A row's closing date as the reader may change it: for a posting to be
 * imported, the date the import will give its item — the mail or the posting
 * misread one now and then, or stated none; for one already in the tree, that
 * item's own deadline.
 */
export interface DeadlineEdit {
  /** yyyy-mm-dd: what the row shows, and the editor starts from. */
  value: string | undefined;
  onChange: (deadline: string | undefined) => void;
  /** The button that takes the date away, or back to the one found; none when there is nothing to undo. */
  clearLabel: string | null;
}

/** Whether a row's posting is mirrored to one list. */
export interface MirrorSwitch {
  /** The list's backlog id. */
  id: string;
  label: string;
  /** Switched on — or, for an existing item, already mirrored there. */
  on: boolean;
  /** An existing item already mirrored: a mirror once made is not taken back here. */
  locked: boolean;
  onChange: (on: boolean) => void;
}

export function PostingRow({
  link,
  ticked,
  reasonUnticked,
  folded,
  onTick,
  extras,
}: {
  link: PreviewLink;
  ticked: boolean;
  /** Why the row is not going to be imported, when it is unticked for a reason. */
  reasonUnticked: string | null;
  /** The other emails that carried this posting, folded into this row. */
  folded: { count: number; subjects: string[] } | undefined;
  onTick: (on: boolean) => void;
  extras: RowExtras;
}) {
  const l = link;
  const label = deadlineLabel(extras.deadline ? { ...l, deadline: extras.deadline.value } : l);
  const labelClass = `align-middle text-[10px] font-normal uppercase tracking-wide border rounded px-1 py-0.5 ${
    l.applicationsClosed ? "border-destructive/40 text-destructive" : (extras.deadline?.value ?? l.deadline) ? "" : "text-muted-foreground"
  }`;
  return (
    // Not a <label>: a click anywhere on one toggled the row, so reading a
    // cut-off line of cities unticked the posting it belonged to. The tick
    // follows the checkbox and the title line only.
    <div className="flex items-start gap-2 text-sm">
      <Checkbox checked={ticked} onCheckedChange={(c) => onTick(!!c)} className="mt-0.5" aria-label={l.title || l.url} />
      <span className="min-w-0 flex-1">
        {/* The whole employer and job name, never cut: it is what the decision
            to import rests on. The labels keep their place and the line wraps
            instead. */}
        <span className="flex cursor-pointer flex-wrap items-baseline gap-2 font-medium text-sm" onClick={() => onTick(!ticked)}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            // Opening the posting is not choosing it.
            onClick={(e) => e.stopPropagation()}
            className="min-w-0 [overflow-wrap:anywhere] underline decoration-muted-foreground/50 hover:text-primary hover:decoration-primary"
          >
            {l.title}
          </a>
          {/* Together on a line of their own when the name leaves no room; on a
              phone one label can be wider than the row, and wraps too. */}
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            {extras.deadline ? (
              <DeadlineEditor
                title={l.title || l.url}
                label={label}
                className={labelClass}
                edit={extras.deadline}
                disabled={extras.importing}
              />
            ) : (
              <span className={labelClass}>{label}</span>
            )}
            {l.alreadyImported && (
              // Its own colour: which list a posting is already in is the
              // thing worth spotting while scanning, and it read as one more
              // grey label.
              <span className="min-w-0 [overflow-wrap:anywhere] align-middle text-[10px] font-normal uppercase tracking-wide rounded px-1 py-0.5 border border-primary/40 bg-primary/10 text-primary">
                {l.alreadyIn ? `already in ${l.alreadyIn}` : "already imported"}
              </span>
            )}
            {l.alsoIn && (
              // A colour of its own again: on the shortlist, or applied for,
              // is not the same news as filed somewhere in the tree.
              <span className="min-w-0 [overflow-wrap:anywhere] align-middle text-[10px] font-normal uppercase tracking-wide rounded px-1 py-0.5 border border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                {l.alreadyImported ? "also in" : "already in"} {l.alsoIn}
              </span>
            )}
          </span>
        </span>
        {/* Why this row is not going to be imported. A row the reader unticked
            says so too, rather than leaving the line out and looking unticked
            for no reason. */}
        {!ticked && reasonUnticked && (
          <span className="block text-xs text-muted-foreground">Not selected: {reasonUnticked}. Tick it to import anyway.</span>
        )}
        {/* Two cities and a count, like the item's name; all of them on hover. */}
        {!!l.cities?.length && (
          <span className="block truncate text-xs text-foreground/80" title={l.cities.join(", ")}>
            <MapPin className="w-3 h-3 inline mr-1 text-muted-foreground" aria-hidden="true" />
            {cityLine(l.cities)}
          </span>
        )}
        <span className="block truncate text-xs text-muted-foreground">
          <LinkIcon className="w-3 h-3 inline mr-1" />
          {l.url}
        </span>
        {/* The emails folded into this row. Said plainly rather than shown as
            rows of their own: the same posting listed three times read as
            three jobs, and the import merges them into one item anyway. */}
        {folded && (
          <span className="block truncate text-xs text-muted-foreground" title={folded.subjects.join("\n")}>
            <Mail className="w-3 h-3 inline mr-1" aria-hidden="true" />
            {alsoInLabel(folded.count)}
          </span>
        )}
        {(ticked || extras.existing) && <RateAndMirror title={l.title || l.url} extras={extras} />}
      </span>
    </div>
  );
}

/**
 * A ticked row rates and mirrors the item the import will create. An unticked
 * row whose posting is already in the tree acts on that existing item instead
 * — no second item is made of it.
 */
function RateAndMirror({ title, extras }: { title: string; extras: RowExtras }) {
  const { existing, mirrors, importing } = extras;
  return (
    // Wraps: with two lists to mirror to, the switches can outgrow a narrow dialog.
    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
      <StarRating rating={existing ? existing.rating : extras.rating} onRate={extras.onRate} disabled={importing} label={title} />
      {/* Whether the import into the chosen list also mirrors this one, list
          by list. Independent of the rating, which travels with the item the
          import creates. For an existing item a switch mirrors it directly; a
          mirror once made is not taken back here. */}
      {mirrors.map((mirror) => (
        <span key={mirror.id} className="ml-2 flex min-w-0 items-center gap-1.5">
          <Switch
            checked={mirror.on}
            onCheckedChange={mirror.onChange}
            disabled={importing || mirror.locked}
            aria-label={`Mirror ${title} to ${mirror.label}`}
          />
          <span className="truncate">Mirror to {mirror.label}</span>
        </span>
      ))}
    </span>
  );
}

/**
 * The closing date on a row, as a button: it opens a field to write the date
 * in, as YYYY-MM-DD or the Finnish 30.9., with a calendar beside it — as the
 * item's own deadline dialog does.
 */
function DeadlineEditor({
  title,
  label,
  className,
  edit,
  disabled,
}: {
  title: string;
  label: string;
  className: string;
  edit: DeadlineEdit;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const due = parseDeadlineInput(value);
  const invalid = value.trim() !== "" && !due;
  const apply = (deadline: string | undefined) => {
    edit.onChange(deadline);
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setValue(edit.value ?? "");
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          // Changing the date is not choosing the posting.
          onClick={(e) => e.stopPropagation()}
          className={`${className} cursor-pointer hover:border-primary hover:text-primary disabled:cursor-default`}
          aria-label={`Change the closing date of ${title}: ${label}`}
          title="Change the closing date"
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2" align="start" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs font-medium">Closing date</p>
        <div className="flex gap-2">
          <Input
            value={value}
            placeholder="YYYY-MM-DD"
            inputMode="numeric"
            autoComplete="off"
            aria-label={`Closing date of ${title}`}
            aria-invalid={invalid}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => due && setValue(due)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && due) apply(due);
            }}
            className="h-8 font-mono tabular-nums"
            autoFocus
          />
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-8">
                Calendar
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="single"
                weekStartsOn={1}
                selected={due ? fromIsoDate(due) : undefined}
                defaultMonth={due ? fromIsoDate(due) : undefined}
                onSelect={(d) => {
                  if (d) setValue(toIsoDate(d));
                  setCalendarOpen(false);
                }}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>
        {invalid && <p className="text-xs text-destructive">Write it as YYYY-MM-DD, or 30.9.2026.</p>}
        <div className="flex items-center justify-between gap-2">
          {edit.clearLabel ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => apply(undefined)}>
              {edit.clearLabel}
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" size="sm" disabled={!due} onClick={() => apply(due)}>
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
