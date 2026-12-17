// The kind of app to build: which devices it is for, whether it fills the screen or scales a
// fixed design, and its size and orientation. These are the choices Studio offers under
// Settings > Display (plus App.MinScreenWidth/Height), so a converted app opens set up the way
// it was designed instead of in Studio's 1366 x 768 tablet default.
//
// Every layout is written with Studio's Tablet format and a custom size. Studio's Phone format
// draws on a fixed 640 x 1136 canvas at twice the scale of a Figma frame, so phone designs would
// have to be resized; the Tablet format takes any size from 50 to 3840 x 2160 and keeps Figma's
// pixels as they are. Microsoft recommends the Tablet format for responsive apps, phones included.

import type { IRNode } from './ir';
import { deviceLabel, type FrameRef } from './breakpoints';

export type AppDevice = 'any' | 'phone' | 'tablet' | 'desktop';
export type AppFit = 'responsive' | 'fixed';
export type AppOrientation = 'auto' | 'portrait' | 'landscape';

export interface AppLayout {
  /** 'any': phone, tablet and desktop. Otherwise only that kind of device. */
  device: AppDevice;
  /** 'responsive': screens fill the device and controls follow its size (Scale to fit off).
   *  'fixed': the design keeps its size and the whole app is scaled to fit (Scale to fit on). */
  fit: AppFit;
  /** 'design': the size of the frames. 'custom': width and height below. Otherwise a preset id. */
  size: string;
  width?: number;
  height?: number;
  orientation: AppOrientation;
  /** 'auto': on for phones and fixed apps, off otherwise. */
  lockOrientation: 'auto' | 'on' | 'off';
}

export const defaultAppLayout: AppLayout = { device: 'any', fit: 'responsive', size: 'design', orientation: 'auto', lockOrientation: 'auto' };

export interface SizePreset {
  id: string;
  label: string;
  /** Portrait for phones and tablets, landscape for desktops. */
  width: number;
  height: number;
}

// Sizes in CSS pixels (the same units as a Figma frame).
export const SIZE_PRESETS: Record<Exclude<AppDevice, 'any'>, SizePreset[]> = {
  phone: [
    { id: 'phone-390', label: 'iPhone 12 to 14 (390 × 844)', width: 390, height: 844 },
    { id: 'phone-393', label: 'iPhone 15, 16 and Pixel (393 × 852)', width: 393, height: 852 },
    { id: 'phone-402', label: 'iPhone 16 Pro and 17 (402 × 874)', width: 402, height: 874 },
    { id: 'phone-430', label: 'iPhone Plus and Pro Max (430 × 932)', width: 430, height: 932 },
    { id: 'phone-375', label: 'iPhone SE and mini (375 × 667)', width: 375, height: 667 },
    { id: 'phone-360', label: 'Android, compact (360 × 800)', width: 360, height: 800 },
    { id: 'phone-412', label: 'Android, Galaxy and Pixel XL (412 × 915)', width: 412, height: 915 },
  ],
  tablet: [
    { id: 'tablet-820', label: 'iPad (820 × 1180)', width: 820, height: 1180 },
    { id: 'tablet-744', label: 'iPad mini (744 × 1133)', width: 744, height: 1133 },
    { id: 'tablet-834', label: 'iPad Air and Pro 11" (834 × 1194)', width: 834, height: 1194 },
    { id: 'tablet-1024', label: 'iPad Pro 13" (1024 × 1366)', width: 1024, height: 1366 },
    { id: 'tablet-800', label: 'Android tablet (800 × 1280)', width: 800, height: 1280 },
    { id: 'tablet-768', label: 'Power Apps 16:9 (768 × 1366)', width: 768, height: 1366 },
    { id: 'tablet-911', label: 'Power Apps 3:2 (911 × 1366)', width: 911, height: 1366 },
  ],
  desktop: [
    { id: 'desktop-1366', label: 'Laptop, Power Apps default (1366 × 768)', width: 1366, height: 768 },
    { id: 'desktop-1440', label: 'Laptop (1440 × 900)', width: 1440, height: 900 },
    { id: 'desktop-1536', label: 'Laptop at 125% (1536 × 864)', width: 1536, height: 864 },
    { id: 'desktop-1920', label: 'Full HD (1920 × 1080)', width: 1920, height: 1080 },
    { id: 'desktop-1280', label: 'Small window (1280 × 720)', width: 1280, height: 720 },
  ],
};

/** Smallest screen a responsive app lays out for; a smaller window scrolls. */
const MIN_SIZE: Record<AppDevice, [number, number] | null> = {
  any: null, // Studio's own default
  phone: [320, 568],
  tablet: [600, 600],
  desktop: [1024, 600],
};

export const DEVICE_LABELS: Record<AppDevice, string> = {
  any: 'Phone, tablet and desktop',
  phone: 'Phone only',
  tablet: 'Tablet only',
  desktop: 'Desktop and web only',
};

export interface ResolvedLayout {
  device: AppDevice;
  fit: AppFit;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
  scaleToFit: boolean;
  lockAspect: boolean;
  lockOrientation: boolean;
  /** App.MinScreenWidth/Height, when set. */
  minWidth: number | null;
  minHeight: number | null;
}

export function presetById(id: string): SizePreset | undefined {
  for (const list of Object.values(SIZE_PRESETS)) {
    const p = list.find((x) => x.id === id);
    if (p) return p;
  }
  return undefined;
}

/** Whether a frame is drawn for the device, by its name ("Home – Mobile") or else its width. */
export function frameFitsDevice(device: AppDevice, name: string, width: number): boolean {
  if (device === 'any') return true;
  const d = deviceLabel(name, width);
  return device === 'phone' ? d === 'Phone' : device === 'tablet' ? d === 'Tablet' : d === 'Desktop';
}

/** Fills in a layout from partial settings (stored settings, CLI flags), dropping bad values. */
export function normalizeLayout(l: Partial<AppLayout> | null | undefined): AppLayout {
  const v = { ...defaultAppLayout, ...(l ?? {}) };
  if (!['any', 'phone', 'tablet', 'desktop'].includes(v.device)) v.device = 'any';
  if (v.fit !== 'fixed') v.fit = 'responsive';
  if (!['auto', 'portrait', 'landscape'].includes(v.orientation)) v.orientation = 'auto';
  if (!['auto', 'on', 'off'].includes(v.lockOrientation)) v.lockOrientation = 'auto';
  if (v.size !== 'design' && v.size !== 'custom' && !presetById(v.size)) v.size = 'design';
  return v;
}

/**
 * The app's size and settings. `frames` are the frames being converted (after pickLayouts); the
 * 'design' size is the first one drawn for the device, else the first one.
 */
export function resolveLayout(layout: Partial<AppLayout> | null | undefined, frames: { name: string; width: number; height: number }[]): ResolvedLayout {
  const l = normalizeLayout(layout);
  let w: number;
  let h: number;
  const preset = presetById(l.size);
  if (l.size === 'custom' && l.width && l.height) [w, h] = [l.width, l.height];
  else if (preset) [w, h] = [preset.width, preset.height];
  else {
    const f = frames.find((x) => frameFitsDevice(l.device, x.name, x.width)) ?? frames[0];
    if (f) [w, h] = [f.width, f.height];
    else {
      const p = l.device === 'any' ? SIZE_PRESETS.desktop[0] : SIZE_PRESETS[l.device][0];
      [w, h] = [p.width, p.height];
    }
  }
  if ((l.orientation === 'portrait' && w > h) || (l.orientation === 'landscape' && h > w)) [w, h] = [h, w];
  w = Math.min(3840, Math.max(50, Math.round(w)));
  h = Math.min(3840, Math.max(50, Math.round(h)));
  const fixed = l.fit === 'fixed';
  const min = fixed ? null : MIN_SIZE[l.device];
  return {
    device: l.device,
    fit: l.fit,
    width: w,
    height: h,
    orientation: w > h ? 'landscape' : 'portrait',
    scaleToFit: fixed,
    lockAspect: fixed,
    lockOrientation: l.lockOrientation === 'on' || (l.lockOrientation === 'auto' && (fixed || l.device === 'phone')),
    minWidth: min ? Math.min(min[0], w) : null,
    minHeight: min ? Math.min(min[1], h) : null,
  };
}

/**
 * Keeps only the layouts drawn for the device in each group of breakpoint layouts (see
 * groupBreakpoints), so a phone-only app does not carry the desktop layout. A group with no
 * layout for the device keeps its narrowest (phone, tablet) or widest (desktop) one.
 */
export function pickLayouts<T extends FrameRef>(groups: T[][], device: AppDevice): { groups: T[][]; dropped: T[] } {
  if (device === 'any') return { groups, dropped: [] };
  const dropped: T[] = [];
  const out = groups.map((g) => {
    if (g.length < 2) return g;
    let keep = g.filter((f) => frameFitsDevice(device, f.name, f.width));
    if (!keep.length) keep = [device === 'desktop' ? g[g.length - 1] : g[0]];
    // One layout per screen: the app is for one kind of device.
    if (keep.length > 1) keep = [device === 'desktop' ? keep[keep.length - 1] : keep[0]];
    dropped.push(...g.filter((f) => !keep.includes(f)));
    return keep;
  });
  return { groups: out, dropped };
}

/** Options for the converter that follow from the layout. */
export function layoutConvertOptions(r: ResolvedLayout, sizing: 'smart' | 'constraints' | 'off' = 'smart'): { responsive: 'smart' | 'constraints' | 'off' } {
  return { responsive: r.fit === 'fixed' ? 'off' : sizing === 'off' ? 'smart' : sizing };
}

/**
 * Makes a frame fit a fixed-size app: a frame drawn at another width is scaled so its width
 * matches the app's (a 375 px design in a 390 px app grows by 4%). Responsive apps need no
 * scaling: controls follow the screen size. Returns a note for the user, or null.
 */
export function fitFrameToLayout(root: IRNode, r: ResolvedLayout): string | null {
  const notes: string[] = [];
  if (r.fit === 'fixed' && root.width > 0 && Math.abs(root.width - r.width) >= 1) {
    const k = r.width / root.width;
    scaleTree(root, k);
    root.x = 0;
    root.y = 0;
    notes.push(`"${root.name}" was drawn ${Math.round(root.width / k)} px wide and is scaled by ${Math.round(k * 100)}% to fill the ${r.width} px app.`);
  }
  if (r.fit === 'fixed' && root.height > r.height + 1) {
    notes.push(`"${root.name}" is ${Math.round(root.height)} px tall but the app is ${r.height} px; content below ${r.height} px is cut off. Put long content in a scrolling container, or choose a taller size.`);
  }
  if (r.fit === 'responsive' && r.device !== 'any' && !frameFitsDevice(r.device, root.name, root.width)) {
    const what = r.device === 'phone' ? 'a phone' : r.device === 'tablet' ? 'a tablet' : 'a desktop';
    notes.push(`"${root.name}" is ${Math.round(root.width)} px wide, which is not ${what} layout. It is resized to fit, but a frame drawn for ${what} will look better.`);
  }
  return notes.length ? notes.join(' ') : null;
}

/** Scales a layer tree in place: positions, sizes, corners, strokes, shadows, spacing and text. */
export function scaleTree(n: IRNode, k: number): void {
  const s = (v: number) => Math.round(v * k * 100) / 100;
  n.x = s(n.x);
  n.y = s(n.y);
  n.width = s(n.width);
  n.height = s(n.height);
  n.strokeWeight = s(n.strokeWeight);
  n.radii = n.radii.map(s) as IRNode['radii'];
  if (n.shadow) n.shadow = { ...n.shadow, radius: s(n.shadow.radius), offsetX: s(n.shadow.offsetX), offsetY: s(n.shadow.offsetY) };
  if (n.layout) {
    const p = n.layout.padding;
    n.layout = { ...n.layout, gap: s(n.layout.gap), padding: { top: s(p.top), right: s(p.right), bottom: s(p.bottom), left: s(p.left) } };
  }
  if (n.text) {
    const st = (t: typeof n.text.style) => ({ ...t, fontSize: s(t.fontSize), lineHeightPx: t.lineHeightPx == null ? null : s(t.lineHeightPx), letterSpacing: s(t.letterSpacing) });
    n.text = { ...n.text, style: st(n.text.style), segments: n.text.segments.map((g) => ({ ...g, style: st(g.style) })) };
  }
  for (const c of n.children) scaleTree(c, k);
}

/** Studio's names for the settings, for people pasting into an app they already have. */
export function layoutSteps(r: ResolvedLayout): string[] {
  const size = `Size: Custom, ${r.width} × ${r.height}`;
  const lock = `Lock orientation ${r.lockOrientation ? 'on' : 'off'}`;
  const steps = [
    r.fit === 'fixed'
      ? `In Settings > Display, choose Orientation: ${cap(r.orientation)}, ${size}, App layout: Scale to fit (older Studio: Scale to fit on, Lock aspect ratio on), ${lock}.`
      : `In Settings > Display, choose Orientation: ${cap(r.orientation)}, ${size}, App layout: Responsive (older Studio: Scale to fit off), ${lock}.`,
  ];
  if (r.minWidth != null) steps.push(`Select App in the Tree view and set MinScreenWidth to ${r.minWidth} and MinScreenHeight to ${r.minHeight}, so smaller windows scroll instead of squeezing the layout.`);
  return steps;
}

/** One line describing the layout, for reports. */
export function layoutSummary(r: ResolvedLayout): string {
  return `${DEVICE_LABELS[r.device]}, ${r.fit === 'fixed' ? 'scaled to fit' : 'responsive'}, ${r.width} × ${r.height} ${r.orientation}${r.lockOrientation ? ', orientation locked' : ''}.`;
}

/** App properties (Src/App.pa.yaml) for the layout. */
export function layoutAppProps(r: ResolvedLayout): Record<string, string> {
  const p: Record<string, string> = {};
  if (r.minWidth != null) p.MinScreenWidth = `=${r.minWidth}`;
  if (r.minHeight != null) p.MinScreenHeight = `=${r.minHeight}`;
  return p;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
