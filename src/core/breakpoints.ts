// Phone, tablet and desktop versions of one screen become a single Power Apps screen that shows
// the right layout for the device width.

import type { Assets, IRNode } from './ir';
import { buildContext } from './context';
import { Converter, screenNameFor, planScreenNames, type ConvertOptions, type Control, type MediaFile, type ScreenResult } from './convert';

const DEVICE_WORDS = /\b(mobile|phone|iphone|android|tablet|ipad|desktop|web|laptop|pc|sm|md|lg|xl|xs|small|medium|large|portrait|landscape|breakpoint|bp)\b/gi;
const SIZE_WORDS = /\b\d{3,4}(\s*[x×]\s*\d{3,4})?(px)?\b|\b\d{3,4}w\b/gi;

/** A frame or board name with its device words and sizes taken out: "Home – Mobile 375" -> "home". */
export function baseName(name: string | null | undefined): string {
  return (name ?? '')
    .replace(DEVICE_WORDS, ' ')
    .replace(SIZE_WORDS, ' ')
    .replace(/[()[\]·•|–—_\-/:,.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Device label for a layout: taken from its name when it says, otherwise from its width. */
export function deviceLabel(name: string, width: number): string {
  const m = /\b(mobile|phone|iphone|android|tablet|ipad|desktop|web|laptop)\b/i.exec(name);
  if (m) {
    const w = m[1].toLowerCase();
    if (/mobile|phone|iphone|android/.test(w)) return 'Phone';
    if (/tablet|ipad/.test(w)) return 'Tablet';
    return 'Desktop';
  }
  return width < 600 ? 'Phone' : width < 1024 ? 'Tablet' : 'Desktop';
}

export interface FrameRef {
  id: string;
  name: string;
  width: number;
  /** The board or section that holds the frame. Device words in it are ignored too,
   *  so "Mobile / Home" and "Desktop / Home" pair up. */
  context?: string | null;
}

/**
 * Groups frames that are the same screen at different widths: their names match once device
 * words ("Mobile", "Desktop", "md") and sizes ("375", "1440x900") are left out, and their widths
 * differ by at least 100px. Each group is ordered narrowest first. A frame with no partner is
 * a group of one.
 */
export function groupBreakpoints<T extends FrameRef>(frames: T[]): T[][] {
  const byKey = new Map<string, T[]>();
  const order: string[] = [];
  for (const f of frames) {
    const base = baseName(f.name) || f.name.toLowerCase();
    const k = base + '|' + baseName(f.context);
    if (!byKey.has(k)) {
      byKey.set(k, []);
      order.push(k);
    }
    byKey.get(k)!.push(f);
  }
  const out: T[][] = [];
  for (const k of order) {
    const g = byKey.get(k)!.slice().sort((a, b) => a.width - b.width);
    // Widths must be distinct: two frames of the same width are different screens, not layouts.
    const distinct = g.every((f, i) => i === 0 || f.width - g[i - 1].width >= 100);
    if (g.length > 1 && distinct) out.push(g);
    else for (const f of g) out.push([f]);
  }
  return out;
}

/** Widths where one layout hands over to the next: halfway between neighbouring design widths. */
export function breakpointsFor(widths: number[]): number[] {
  const s = widths.slice().sort((a, b) => a - b);
  return s.slice(1).map((w, i) => Math.round((s[i] + w) / 2));
}

/** Screen name for a group: its shared name without the device words. */
export function groupScreenSource(frames: FrameRef[]): string {
  const n = frames[0].name;
  const cleaned = n.replace(DEVICE_WORDS, ' ').replace(SIZE_WORDS, ' ').replace(/[()[\]·•|–—_\-/:,.]+/g, ' ').trim();
  return cleaned || n;
}

/**
 * Converts the layouts of one screen (narrowest first) into one screen. Each layout sits in a
 * full-size container that is visible only between its breakpoints, so the app shows the phone
 * layout on phones and the desktop layout on wide windows, and every layout still stretches
 * within its range.
 */
export function convertBreakpointScreen(
  roots: IRNode[],
  assets: Assets,
  o: ConvertOptions,
  usedNames: Set<string>,
  mediaPool?: Map<string, MediaFile>,
): ScreenResult {
  const sorted = roots.slice().sort((a, b) => a.width - b.width);
  const cuts = breakpointsFor(sorted.map((r) => r.width));
  const name = o.name ? screenNameFor(o.name) : o.screenNames?.get(sorted[0].id) ?? screenNameFor(groupScreenSource(sorted));
  const screenNames = new Map(o.screenNames ?? []);
  for (const r of sorted) screenNames.set(r.id, name);
  const base = name.replace(/Screen$/, '');

  const controls: Control[] = [];
  const warnings = new Set<string>();
  const issues: ScreenResult['issues'] = [];
  const stats: Record<string, number> = {};
  let media: MediaFile[] = [];
  const data: NonNullable<ScreenResult['data']> = [];
  let screenProps: Record<string, string> = {};
  const labels = new Set<string>();
  const context = o.context ?? buildContext(roots);
  const components = new Map<string, NonNullable<ScreenResult['components']>[number]>();

  sorted.forEach((root, i) => {
    const r = new Converter(assets, { ...o, context, output: 'screen', name: undefined, screenNames, responsive: o.responsive === 'off' ? 'smart' : o.responsive }, usedNames, mediaPool).convertFrame(root);
    if (i === sorted.length - 1 || !Object.keys(screenProps).length) screenProps = r.screenProps;
    r.warnings.forEach((w) => warnings.add(w));
    issues.push(...r.issues);
    for (const [k, v] of Object.entries(r.stats)) stats[k] = (stats[k] ?? 0) + v;
    media = r.media;
    data.push(...(r.data ?? []));
    for (const d of r.components ?? []) components.set(d.name, d);

    let label = deviceLabel(root.name, root.width);
    if (labels.has(label)) label += Math.round(root.width);
    labels.add(label);
    let wrapName = `con${label}${base}`;
    for (let n = 2; usedNames.has(wrapName.toLowerCase()); n++) wrapName = `con${label}${base}${n}`;
    usedNames.add(wrapName.toLowerCase());

    const conds: string[] = [];
    if (i > 0) conds.push(`Parent.Width >= ${cuts[i - 1]}`);
    if (i < sorted.length - 1) conds.push(`Parent.Width < ${cuts[i]}`);
    controls.push({
      name: wrapName,
      control: 'GroupContainer@1.5.0',
      variant: 'ManualLayout',
      props: {
        X: '0',
        Y: '0',
        Width: 'Parent.Width',
        Height: 'Parent.Height',
        Visible: conds.join(' && ') || 'true',
      },
      children: r.controls,
    });
  });

  // A layout's own fill shows behind its controls; the screen takes the widest layout's fill.
  for (let i = 0; i < sorted.length; i++) {
    const fill = new Converter(assets, o).solidFillOf(sorted[i]);
    if (fill) controls[i].props.Fill = fill;
  }

  return {
    kind: 'screen',
    name,
    width: sorted[sorted.length - 1].width,
    height: sorted[sorted.length - 1].height,
    screenProps,
    controls,
    warnings: [
      `${name} holds ${sorted.length} layouts (${sorted.map((r) => Math.round(r.width)).join(', ')} px wide) and switches at ${cuts.join(', ')} px. Set App layout to Responsive (Settings > Display; older Studio: turn off Scale to fit) so the app follows the device width.`,
      ...warnings,
    ],
    issues,
    stats,
    media,
    data,
    components: [...components.values()],
  };
}

/** Screen names for grouped frames: every layout of a group maps to the same screen. */
export function planGroupScreenNames<T extends FrameRef>(groups: T[][], taken?: Set<string>): Map<string, string> {
  const m = planScreenNames(
    groups.map((g) => ({ id: g[0].id, name: g.length > 1 ? groupScreenSource(g) : g[0].name, context: g[0].context ?? null })),
    taken,
  );
  for (const g of groups) for (const f of g) m.set(f.id, m.get(g[0].id)!);
  return m;
}
