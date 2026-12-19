// Draws a Bill as a paper receipt in SVG. A monospace font keeps the layout
// simple: every line is a fixed number of characters wide.

import { hash, localDateLabel, type Bill } from "./build.js";

const WIDTH = 480;
const PAD_X = 28;
const CHAR_RATIO = 0.6; // Courier Prime advance width per em
const PAPER = "#fbf7ee";
const INK = "#2b2a28";
const FAINT = "#8a8578";
const RED = "#b3261e";
export const FONT_FAMILY = "Courier Prime";

type Align = "left" | "center";
type Line =
  | { kind: "text"; text: string; size: number; bold?: boolean; align?: Align; fill?: string }
  | { kind: "rule"; style: "dash" | "double" }
  | { kind: "space"; h: number }
  | { kind: "stamps"; filled: number }
  | { kind: "barcode"; seed: string };

function cols(size: number): number {
  return Math.floor((WIDTH - PAD_X * 2) / (size * CHAR_RATIO));
}

export function wrap(text: string, width: number): string[] {
  const words = text.split(/[ \t\n\r]+/).filter(Boolean); // keep non-breaking spaces
  const lines: string[] = [];
  let cur = "";
  for (let w of words) {
    while (w.length > width) {
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

/** "Dish name ............ 2,880 kg", wrapping the left side if needed. */
export function leader(left: string, right: string, width: number, fill = "."): string[] {
  const room = width - right.length - 2;
  const leftLines = wrap(left, Math.max(8, room));
  const last = leftLines.pop() ?? "";
  const dots = Math.max(1, width - last.length - right.length - 2);
  return [...leftLines, `${last} ${fill.repeat(dots)} ${right}`];
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function billLines(bill: Bill): Line[] {
  const L: Line[] = [];
  const body = 15, small = 13;
  const cb = cols(body), cs = cols(small);
  const text = (t: string, size = body, extra: Partial<Extract<Line, { kind: "text" }>> = {}) =>
    L.push({ kind: "text", text: t, size, ...extra });
  const rule = (style: "dash" | "double" = "dash") => L.push({ kind: "rule", style });
  const space = (h = 8) => L.push({ kind: "space", h });

  // Header
  space(18);
  for (const line of wrap(bill.restaurant.name, cols(24))) text(line, 24, { bold: true, align: "center" });
  text(bill.restaurant.tagline, small, { align: "center", fill: FAINT });
  space(6);
  rule();

  const when = localDateLabel(bill.seatedAt, bill.timeZone);
  const left = localDateLabel(bill.leftAt, bill.timeZone);
  const pair = (a: string, b: string) => {
    const gap = Math.max(1, cs - a.length - b.length);
    text(a + " ".repeat(gap) + b, small);
  };
  pair(bill.table ? `TABLE ${bill.table}` : "TABLE FOR ONE", `SERVER: ${bill.server.toUpperCase()}`);
  if (when) pair(`DATE ${when.date}`, `SEATED ${when.time}`);
  if (left || bill.durationMin !== null) {
    pair(left ? `LEFT ${left.time}` : "", bill.durationMin !== null ? `STAY ${bill.durationMin} MIN` : "");
  }
  for (const line of wrap(`ORDER: "${bill.title}"`, cs)) text(line, small);
  rule();

  // Items
  space(2);
  if (bill.items.length === 0) text("Nothing ordered. Just looked at the menu.", small, { align: "center" });
  for (const item of bill.items) {
    const qty = item.workingSets > 0 ? `${item.workingSets} ` : "";
    for (const line of leader(`${qty}${item.dish}`, item.price, cb)) text(line, body, { bold: true });
    const sub = item.detail ? `${item.exercise}: ${item.detail}` : item.exercise;
    for (const line of wrap(sub, cs - 2)) text("  " + line, small, { fill: FAINT });
    for (const extra of item.extras) {
      const isStar = extra.startsWith("*");
      for (const line of wrap(extra, cs - 2)) text("  " + line, small, { fill: isStar ? RED : INK, bold: isStar });
    }
    space(5);
  }
  rule();

  // Totals
  const t = bill.totals;
  for (const line of leader(`SUBTOTAL (${t.sets} sets, ${t.reps} reps)`, bill.volumeLabel, cs)) text(line, small);
  if (t.warmups > 0) for (const line of leader(`WARM-UPS (${t.warmups})`, "free", cs)) text(line, small);
  for (const line of leader("SERVICE CHARGE", "you did the reps", cs)) text(line, small);
  for (const line of leader("TIP", t.records > 0 ? `${t.records} new record${t.records > 1 ? "s" : ""}` : "maybe next time", cs)) text(line, small);
  rule("double");
  for (const line of leader("TOTAL LIFTED", bill.volumeLabel, cols(18), " ")) text(line, 18, { bold: true });
  if (bill.equivalent) space(8);
  if (bill.equivalent) text(`That's ${bill.equivalent}.`, small, { align: "center", fill: FAINT });
  rule();

  // Chef's notes
  text("CHEF'S NOTES", small, { bold: true, align: "center" });
  for (const note of bill.chefNotes) {
    const lines = wrap(note, cs - 2);
    lines.forEach((line, i) => text((i === 0 ? "- " : "  ") + line, small));
  }
  if (bill.specialRequest) {
    space(4);
    for (const line of wrap(`SPECIAL REQUEST: "${bill.specialRequest}"`, cs)) text(line, small, { fill: FAINT });
  }
  rule();

  // Loyalty card
  if (bill.loyalty) {
    text("LOYALTY CARD", small, { bold: true, align: "center" });
    L.push({ kind: "stamps", filled: bill.loyalty.stamps });
    text(
      bill.loyalty.earnedRestDay
        ? "Card full! Your next rest day is on the house."
        : `${bill.loyalty.stamps} of 10. Visit 10 earns a free rest day.`,
      small, { align: "center" },
    );
    rule();
  }

  // Footer
  for (const line of wrap(bill.footer, cs)) text(line, small, { align: "center" });
  text("NO REFUNDS ON DOMS", small, { bold: true, align: "center" });
  space(4);
  L.push({ kind: "barcode", seed: bill.workoutId });
  text("Check, Please! - workout logged with Hevy", 11, { align: "center", fill: FAINT });
  text("Independent app, not made by Hevy", 11, { align: "center", fill: FAINT });
  space(22);
  return L;
}

function lineHeight(line: Line): number {
  switch (line.kind) {
    case "text": return Math.round(line.size * 1.42);
    case "rule": return line.style === "double" ? 16 : 14;
    case "space": return line.h;
    case "stamps": return 40;
    case "barcode": return 52;
  }
}

/** Renders the bill. `fontCss` lets the web page embed the font. */
export function renderBillSvg(bill: Bill, opts: { fontCss?: string } = {}): string {
  const lines = billLines(bill);
  const height = lines.reduce((h, l) => h + lineHeight(l), 0);
  const tooth = 8;
  const out: string[] = [];
  const W = WIDTH;
  const H = height + tooth * 2;

  // Paper with torn (zig-zag) top and bottom edges.
  const pts: string[] = [];
  for (let x = 0; x <= W; x += tooth * 2) pts.push(`${x},${tooth}`, `${Math.min(W, x + tooth)},0`);
  pts.push(`${W},${tooth}`);
  for (let x = W; x >= 0; x -= tooth * 2) pts.push(`${x},${H - tooth}`, `${Math.max(0, x - tooth)},${H}`);
  pts.push(`0,${H - tooth}`);

  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Restaurant bill for ${bill.title}`)}">`);
  if (opts.fontCss) out.push(`<style>${opts.fontCss}</style>`);
  out.push(`<polygon points="${pts.join(" ")}" fill="${PAPER}"/>`);

  let y = tooth;
  let stampY: number | null = null;
  for (const line of lines) {
    const h = lineHeight(line);
    if (line.kind === "text") {
      const x = line.align === "center" ? W / 2 : PAD_X;
      const anchor = line.align === "center" ? ` text-anchor="middle"` : "";
      const baseline = y + Math.round(line.size * 1.05);
      if (line.text.startsWith("TOTAL LIFTED")) stampY = y;
      out.push(
        `<text x="${x}" y="${baseline}"${anchor} xml:space="preserve" font-family="${FONT_FAMILY}" font-size="${line.size}"` +
        `${line.bold ? ` font-weight="700"` : ""} fill="${line.fill ?? INK}">${esc(line.text)}</text>`,
      );
    } else if (line.kind === "rule") {
      const mid = y + h / 2;
      if (line.style === "double") {
        out.push(`<line x1="${PAD_X}" x2="${W - PAD_X}" y1="${mid - 2}" y2="${mid - 2}" stroke="${INK}" stroke-width="1"/>`);
        out.push(`<line x1="${PAD_X}" x2="${W - PAD_X}" y1="${mid + 2}" y2="${mid + 2}" stroke="${INK}" stroke-width="1"/>`);
      } else {
        out.push(`<line x1="${PAD_X}" x2="${W - PAD_X}" y1="${mid}" y2="${mid}" stroke="${INK}" stroke-width="1" stroke-dasharray="4 4"/>`);
      }
    } else if (line.kind === "stamps") {
      const r = 13, gap = 8, total = 10 * (r * 2) + 9 * gap;
      let cx = (W - total) / 2 + r;
      for (let i = 0; i < 10; i++) {
        const filled = i < line.filled;
        out.push(`<circle cx="${cx}" cy="${y + 20}" r="${r}" fill="${filled ? RED : "none"}" fill-opacity="${filled ? 0.85 : 0}" stroke="${filled ? RED : FAINT}" stroke-width="1.5"/>`);
        if (filled) out.push(`<text x="${cx}" y="${y + 25}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="13" font-weight="700" fill="${PAPER}">${i === 9 ? "Zz" : "KG"}</text>`);
        else if (i === 9) out.push(`<text x="${cx}" y="${y + 25}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="13" fill="${FAINT}">Zz</text>`);
        cx += r * 2 + gap;
      }
    } else if (line.kind === "barcode") {
      let seed = hash(line.seed);
      let x = PAD_X + 40;
      const end = W - PAD_X - 40;
      while (x < end) {
        seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0;
        const bw = 1 + (seed % 3);
        if (seed % 5 !== 0) out.push(`<rect x="${x}" y="${y + 6}" width="${bw}" height="38" fill="${INK}"/>`);
        x += bw + 1 + ((seed >>> 8) % 2);
      }
    }
    y += h;
  }

  // Rubber stamp beside the total.
  if (stampY !== null) {
    const label = bill.totals.records > 0 ? "CHEF'S SPECIAL" : "PAID IN SWEAT";
    const sw = label.length * 16 * CHAR_RATIO + 24;
    // Sits in the empty middle of the TOTAL row.
    const cx = W / 2 + 18, cy = stampY + 6;
    out.push(
      `<g transform="rotate(-7 ${cx} ${cy})" opacity="0.8">` +
      `<rect x="${cx - sw / 2}" y="${cy - 17}" width="${sw}" height="34" rx="5" fill="none" stroke="${RED}" stroke-width="2.5"/>` +
      `<text x="${cx}" y="${cy + 6}" text-anchor="middle" font-family="${FONT_FAMILY}" font-size="16" font-weight="700" fill="${RED}">${esc(label)}</text>` +
      `</g>`,
    );
  }

  out.push(`</svg>`);
  return out.join("\n");
}
