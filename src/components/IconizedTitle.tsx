import type { ReactNode } from "react";
import { parseIcons } from "@/lib/iconMap";

/**
 * Renders a title string with :shortcode: tokens replaced by emoji.
 * Pure presentational — no tooltip, no interaction.
 *
 * `renderText` lets a caller draw the plain stretches itself — the public
 * page marks the parts a visitor's filter matched. It is told where in the
 * title each stretch starts. Without it they are text.
 */
export function IconizedTitle({
  title,
  renderText,
}: {
  title: string;
  renderText?: (text: string, at: number) => ReactNode;
}) {
  const segments = parseIcons(title);
  let at = 0;
  return (
    <span className="inline-flex items-baseline gap-0">
      {segments.map((seg, i) => {
        const start = at;
        // A shortcode is lower-cased, so ":Star:" is as long as ":star:".
        at += seg.kind === "icon" ? seg.shortcode.length + 2 : seg.value.length;
        return seg.kind === "icon" ? (
          <span key={i} className="inline-block mx-[1px]" title={`:${seg.shortcode}:`}>
            {seg.emoji}
          </span>
        ) : (
          <span key={i}>{renderText ? renderText(seg.value, start) : seg.value}</span>
        );
      })}
    </span>
  );
}

/**
 * A title with the places a search found its words marked. The marks sit
 * inside the one title, so the text around them runs on as before: split into
 * pieces, a row's gap fell between each piece and the next — "Työterveys
 * psykologi" — and each piece wrapped on its own.
 */
export function MarkedTitle({ title, ranges }: { title: string; ranges: Array<[number, number]> }) {
  const merged: Array<[number, number]> = [];
  for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  if (merged.length === 0) return <IconizedTitle title={title} />;
  const renderText = (text: string, start: number) => {
    const end = start + text.length;
    const parts: ReactNode[] = [];
    let at = start;
    for (const [from, to] of merged) {
      const a = Math.max(from, at);
      const b = Math.min(to, end);
      if (a >= b) continue;
      if (a > at) parts.push(text.slice(at - start, a - start));
      parts.push(
        <mark key={a} className="bg-primary/20 text-foreground rounded-sm px-0 not-italic">
          {text.slice(a - start, b - start)}
        </mark>,
      );
      at = b;
    }
    if (at < end) parts.push(text.slice(at - start));
    return parts;
  };
  return <IconizedTitle title={title} renderText={renderText} />;
}
