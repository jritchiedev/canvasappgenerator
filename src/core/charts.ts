// Reading chart data back out of a chart drawing: the bars of a column chart, or the legend of a
// pie chart. Only what the drawing shows is used; when the values can't be read the chart stays a
// drawing (the classifier only asks for a chart when one of these readers succeeds).
import type { IRNode, Paint, RGBA } from './ir';

const all = (n: IRNode): IRNode[] => n.children.filter((c) => c.visible).flatMap((c) => [c, ...all(c)]);
const solid = (n: IRNode): RGBA | null => {
  const f = [...n.fills].reverse().find((p): p is Extract<Paint, { kind: 'solid' }> => p.kind === 'solid');
  return f && f.color.a > 0 ? f.color : null;
};
const cx = (n: IRNode) => n.x + n.width / 2;
const cy = (n: IRNode) => n.y + n.height / 2;

/** A number shown as text: "42", "1,200", "$3.5k", "62%", "-4". Null for anything else. */
export function chartNumber(s: string): number | null {
  const m = s.trim().match(/^[^\d-]{0,3}(-?\d[\d,]*(?:\.\d+)?)\s*([kKmMbB])?\s*%?$/);
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ''));
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? '').toLowerCase()] ?? 1;
  return Number.isFinite(v) ? v * mult : null;
}

export interface ColumnChart {
  title: IRNode | null;
  /** Bars left to right, with the category under each and its value. */
  bars: { node: IRNode; label: string; value: number; color: RGBA }[];
  colors: RGBA[];
  /** A category label, for the axis font and colour. */
  axisText: IRNode | null;
  /** Numbers shown on or over the bars. */
  valueLabels: boolean;
  gridLines: boolean;
}

/** Bars standing on one baseline, at least three of them, each with a category under it. */
export function readColumnChart(n: IRNode): ColumnChart | null {
  const nodes = all(n);
  const texts = nodes.filter((d) => d.type === 'TEXT' && d.text?.characters.trim());
  const boxes = nodes.filter((d) => d.type !== 'TEXT' && d.children.length === 0 && solid(d) && d.width >= 4 && d.width < n.width * 0.4 && d.height >= 2);
  // Group the boxes by their bottom edge and keep the biggest group as the bars.
  const bottom = (b: IRNode) => b.y + b.height;
  const groups: IRNode[][] = [];
  for (const b of [...boxes].sort((a, z) => bottom(a) - bottom(z))) {
    const g = groups[groups.length - 1];
    if (g && bottom(b) - bottom(g[g.length - 1]) <= 2) g.push(b);
    else groups.push([b]);
  }
  const best = groups.sort((a, b) => b.length - a.length)[0] ?? [];
  const bars = best.filter((b) => b.height < n.height * 0.95).sort((a, b) => a.x - b.x);
  if (bars.length < 3) return null;
  const widths = bars.map((b) => b.width);
  if (Math.max(...widths) > Math.min(...widths) * 1.6) return null; // not one family of bars
  const heights = new Set(bars.map((b) => Math.round(b.height)));
  if (heights.size < 2) return null; // same height everywhere: a row of tiles, not a chart
  const base = Math.max(...bars.map((b) => b.y + b.height));
  const top = Math.min(...bars.map((b) => b.y));
  // Category labels sit under the bars, centred on them.
  const under = texts.filter((t) => t.y >= base - 2 && t.y <= base + 48);
  const label = (b: IRNode) => under.filter((t) => Math.abs(cx(t) - cx(b)) <= Math.max(b.width, 24)).sort((a, z) => Math.abs(cx(a) - cx(b)) - Math.abs(cx(z) - cx(b)))[0];
  const cats = bars.map(label);
  if (cats.filter(Boolean).length < bars.length) return null;
  // Values: a number over each bar, else the y axis ticks, else the bar heights.
  const over = (b: IRNode) => texts.find((t) => chartNumber(t.text!.characters) != null && Math.abs(cx(t) - cx(b)) <= b.width && t.y + t.height <= b.y + 4 && t.y + t.height >= b.y - 32);
  const overs = bars.map(over);
  let values: number[];
  const valueLabels = overs.every(Boolean);
  if (valueLabels) values = overs.map((t) => chartNumber(t!.text!.characters)!);
  else {
    const left = Math.min(...bars.map((b) => b.x));
    const ticks = texts.filter((t) => t.x + t.width <= left + 2 && chartNumber(t.text!.characters) != null && cy(t) >= top - 24 && cy(t) <= base + 12);
    const fit = ticks.length >= 2 ? ticks.map((t) => [cy(t), chartNumber(t.text!.characters)!] as const) : null;
    if (fit) {
      const [y1, v1] = fit.reduce((a, b) => (b[0] > a[0] ? b : a));
      const [y2, v2] = fit.reduce((a, b) => (b[0] < a[0] ? b : a));
      const per = y1 !== y2 ? (v2 - v1) / (y1 - y2) : 0;
      values = per > 0 ? bars.map((b) => Math.round((v1 + (y1 - b.y) * per) * 100) / 100) : bars.map((b) => Math.round(b.height));
    } else values = bars.map((b) => Math.round(b.height));
  }
  const used = new Set([...cats, ...overs].filter(Boolean));
  const title = texts.filter((t) => !used.has(t) && t.y + t.height <= top && chartNumber(t.text!.characters) == null).sort((a, b) => a.y - b.y || a.x - b.x)[0] ?? null;
  const colors: RGBA[] = [];
  for (const b of bars) {
    const c = solid(b)!;
    if (!colors.some((k) => k.r === c.r && k.g === c.g && k.b === c.b)) colors.push(c);
  }
  const lines = nodes.filter((d) => d.type !== 'TEXT' && d.height <= 2 && d.width >= (bars[bars.length - 1].x + bars[bars.length - 1].width - bars[0].x) * 0.8);
  return {
    title,
    bars: bars.map((node, i) => ({ node, label: cats[i]!.text!.characters.trim(), value: values[i], color: solid(node)! })),
    colors,
    axisText: cats[0] ?? null,
    valueLabels,
    gridLines: lines.length >= 2,
  };
}

export interface PieChart {
  title: IRNode | null;
  /** The drawn pie (or donut) the chart control takes the place of. */
  pie: IRNode;
  slices: { label: string; value: number; color: RGBA }[];
  legendText: IRNode;
}

/** A pie or donut drawn as arcs, with a legend that gives each slice a colour, a name and a number. */
export function readPieChart(n: IRNode): PieChart | null {
  const nodes = all(n);
  const arcs = nodes.filter((d) => d.type === 'ELLIPSE' && d.width >= 48 && Math.abs(d.width - d.height) <= 2);
  if (arcs.length < 2) return null;
  const ref = arcs[0];
  const same = arcs.filter((a) => Math.abs(a.x - ref.x) <= 2 && Math.abs(a.y - ref.y) <= 2 && Math.abs(a.width - ref.width) <= 2);
  if (same.length < 2) return null;
  // The pie is the smallest layer holding all the arcs (a group named Pie, or the arcs' frame).
  const holds = (p: IRNode) => same.every((a) => a === p || all(p).includes(a));
  const pie = [n, ...nodes].filter((p) => p !== n && p.type !== 'ELLIPSE' && holds(p)).sort((a, b) => a.width * a.height - b.width * b.height)[0] ?? null;
  if (!pie || pie.width > ref.width + 8 || pie.height > ref.height + 8) return null;
  // Legend rows: a small swatch, a name and a number on one line.
  const inPie = new Set([pie, ...all(pie)]);
  const texts = nodes.filter((d) => d.type === 'TEXT' && !inPie.has(d) && d.text?.characters.trim());
  const swatches = nodes.filter((d) => !inPie.has(d) && d.type !== 'TEXT' && d.children.length === 0 && solid(d) && d.width <= 24 && d.height <= 24);
  const rows: PieChart['slices'] = [];
  let legendText: IRNode | null = null;
  for (const s of swatches.sort((a, b) => a.y - b.y)) {
    const line = texts.filter((t) => Math.abs(cy(t) - cy(s)) <= 8 && t.x >= s.x + s.width - 1).sort((a, b) => a.x - b.x);
    const name = line.find((t) => chartNumber(t.text!.characters) == null);
    const num = line.find((t) => chartNumber(t.text!.characters) != null);
    if (!name || !num) continue;
    legendText ??= name;
    rows.push({ label: name.text!.characters.trim(), value: chartNumber(num.text!.characters)!, color: solid(s)! });
  }
  if (rows.length < 2 || !legendText) return null;
  const top = pie.y;
  const usedTexts = new Set(texts.filter((t) => rows.some((r) => t.text!.characters.trim() === r.label)));
  const title = texts.filter((t) => !usedTexts.has(t) && t.y + t.height <= top && chartNumber(t.text!.characters) == null).sort((a, b) => a.y - b.y)[0] ?? null;
  return { title, pie, slices: rows, legendText };
}
