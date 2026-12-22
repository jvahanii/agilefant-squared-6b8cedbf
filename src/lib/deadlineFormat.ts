import type { WorkItem } from "@/types/models";

/*
 * How a deadline reads and compares, with no store in sight: the public page
 * uses these too, and is kept free of the app's stores to stay small.
 */

/** A yyyy-mm-dd as a local calendar date, or null for anything else. */
function asDate(iso: string): Date | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The time zones of a language's country: "fi" and "fi-FI" both mean Finland. */
function zonesOf(language: string): string[] {
  try {
    const { region } = new Intl.Locale(language).maximize();
    const country = new Intl.Locale("und", { region }) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };
    return country.getTimeZones?.() ?? country.timeZones ?? [];
  } catch {
    return [];
  }
}

/**
 * Whose date format to use, from the browser's preferred languages: the first
 * whose country keeps the browser's time zone, else the first of them all.
 *
 * Intl's own default is no guide: in Chrome it is the language of the menus,
 * so with English menus dates came as 12/31 whatever languages were preferred
 * (2026-12-22). Nor is the first preferred language alone, since Chrome puts
 * its menu language there: "en-US, fi-FI" in Helsinki means a reader in
 * Finland. Region settings of the system are not shown to web pages.
 */
export function dateLocale(languages: readonly string[], timeZone: string): string | undefined {
  return languages.find((language) => zonesOf(language).includes(timeZone)) ?? languages[0];
}

/** This reader's, worked out once: every row with a date asks for it. */
let readerLocale: { value: string | undefined } | null = null;
function readersDateLocale(): string | undefined {
  if (!readerLocale) {
    const languages = typeof navigator === "undefined" ? [] : (navigator.languages ?? []);
    readerLocale = { value: dateLocale(languages, Intl.DateTimeFormat().resolvedOptions().timeZone) };
  }
  return readerLocale.value;
}

/**
 * A deadline as a row shows it: day and month in the reader's own format
 * ("30.9." in Finland), with the year only when it is not this one.
 */
export function formatDeadline(iso: string, now: Date = new Date(), locale: string | undefined = readersDateLocale()): string {
  const d = asDate(iso);
  if (!d) return iso;
  const sameYear = d.getFullYear() === now.getFullYear();
  return dateFormat(locale, sameYear).format(d);
}

/**
 * The formats, made once each: toLocaleDateString made one on every call,
 * which with a deadline on every row was most of the time a row took to draw.
 */
const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(locale: string | undefined, dayAndMonthOnly: boolean): Intl.DateTimeFormat {
  const key = `${locale ?? ""}|${dayAndMonthOnly}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, dayAndMonthOnly ? { day: "numeric", month: "numeric" } : undefined);
    dateFormats.set(key, format);
  }
  return format;
}

/**
 * Has the deadline gone by, on the reader's own calendar? The day itself still
 * counts as open.
 *
 * Local, not UTC: in Finland a deadline of the 24th has passed at one in the
 * morning on the 25th, while UTC still calls it the 24th until three. The job-ad
 * closed check compares in UTC (it shares the importer's rule, which runs on a
 * server), so the two can disagree for those few hours around midnight — the
 * row, which a person reads, follows their calendar.
 */
export function isDeadlinePassed(iso: string | undefined, now: Date | number = Date.now()): boolean {
  if (!iso || !asDate(iso)) return false;
  const today = new Date(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  return iso < todayIso;
}

/** Soonest first; items without a deadline after every item with one. */
export function compareDeadlines(a: Pick<WorkItem, "deadline">, b: Pick<WorkItem, "deadline">): number {
  if (a.deadline && b.deadline) return a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0;
  if (a.deadline) return -1;
  if (b.deadline) return 1;
  return 0;
}

/** Only a real calendar date as yyyy-mm-dd, for anything typed or pasted. */
export function wellFormedDeadline(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const d = asDate(value);
  if (!d) return undefined;
  // new Date(2026, 1, 31) rolls over to 3 March; that is not the date typed.
  const [y, m, day] = value.split("-").map(Number);
  return d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === day ? value : undefined;
}

/**
 * A deadline as someone types it, as yyyy-mm-dd — or undefined when it is not
 * a real date yet. The field shows and asks for YYYY-MM-DD, the same in every
 * country; the browser's own date input would show the reader's locale
 * (12/31/2027) and cannot be told otherwise. Quick forms are taken too:
 * "2026-9-30", "2026.9.30" and "20260930" all mean 2026-09-30, dots may also
 * come Finnish style — "30.9.2026" — and the year can be left out, in which
 * case the ongoing year is used ("30.9." during 2026 means 2026-09-30).
 */
export function parseDeadlineInput(text: string): string | undefined {
  const t = text.trim();
  const year = new Date().getFullYear();
  let y: string, m: string, d: string;
  const yearFirst = t.match(/^(\d{4})[-.](\d{1,2})[-.](\d{1,2})$/) ?? t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (yearFirst) {
    [y, m, d] = [yearFirst[1], yearFirst[2], yearFirst[3]];
  } else {
    // Finnish dots put the day first, and the trailing dot of "30.9." is part
    // of the habit, not the date. The year, when it is missing, is this one.
    const dayFirst = t.match(/^(\d{1,2})[-.](\d{1,2})[-.]?(\d{4})?$/);
    if (!dayFirst) return undefined;
    [d, m, y] = [dayFirst[1], dayFirst[2], dayFirst[3] ?? String(year)];
  }
  return wellFormedDeadline(`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
}

/** A local calendar date as yyyy-mm-dd, for what a date picker hands back. */
export function toIsoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A yyyy-mm-dd as a local calendar date, for handing to a date picker. */
export function fromIsoDate(iso: string): Date | undefined {
  return asDate(iso) ?? undefined;
}
