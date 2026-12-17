// Accessibility: screen reader labels, keyboard focus and contrast checks, so the converted app
// passes Studio's Accessibility checker (App checker > Accessibility).
//
// Tab order: Power Apps retired custom tab indexes (values above 0 count as 0). Keyboard and
// screen reader order follow the controls' X/Y, top to bottom then left to right, grouped by
// container. The converter keeps Figma's frames as containers, so that order already follows the
// design; here every interactive control gets TabIndex 0 and everything else stays out of it.

import type { IRNode, RGBA } from './ir';
import type { Control } from './convert';
import { stripDataName, parseDataName } from './databind';

/** Visible focus ring for keyboard users (Fluent blue). */
export const FOCUS_COLOR = 'RGBA(0, 120, 212, 1)';

const GENERIC = /^(frame|group|rectangle|ellipse|vector|line|text|container|component|instance|union|subtract|intersect|exclude|polygon|star|image|auto layout|section|layer|shape|icon|ic|button|btn|mask)\s*\d*$/i;

const fxStr = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** A readable label from a layer name: "Icon/Arrow-left" -> "Arrow left". Empty for default names. */
export function humanize(name: string | null | undefined): string {
  if (!name) return '';
  const parts = stripDataName(name.replace(/\s*\[\s*[a-z ]+?\s*\]\s*/gi, ' ').trim())
    .split('/')
    .map((p) => p.replace(/\b\w+\s*=\s*[^,]+,?/g, '').trim()) // variant props: State=Default
    .map((p) => p.replace(/^(ic|icon|img|image|btn|button)[\s_-]+/i, '').replace(/[_-]+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s+/g, ' '))
    .filter((p) => p && !GENERIC.test(p));
  const last = parts[parts.length - 1] ?? '';
  if (!last) return '';
  const s = last.replace(/([a-z])([A-Z])/g, '$1 $2');
  return s[0].toUpperCase() + s.slice(1).toLowerCase();
}

function firstText(n: IRNode): string {
  const walk = (x: IRNode): string => {
    if (!x.visible) return '';
    if (x.type === 'TEXT') return x.text?.characters.replace(/\s+/g, ' ').trim() ?? '';
    for (const c of x.children) {
      const t = walk(c);
      if (t) return t;
    }
    return '';
  };
  return walk(n).slice(0, 80);
}

/** Words a screen reader should say for a layer: its component description, text, or name. */
export function labelFor(n: IRNode | undefined, prefer: 'text' | 'name' = 'name'): string {
  if (!n) return '';
  if (n.description?.trim()) return n.description.trim().split('\n')[0].slice(0, 120);
  const ref = parseDataName(n.name);
  const text = firstText(n);
  const name = humanize(n.name) || (ref ? humanize(ref.field ?? ref.source) : '') || humanize(n.componentName);
  return prefer === 'text' ? text || name : name || text;
}

const isType = (c: Control, t: string) => c.control.startsWith(t + '@');
const num = (s: string | undefined) => (s != null && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null);

function focusRing(p: Record<string, string>) {
  const t = p.FocusedBorderThickness;
  const n = num(t);
  if (t == null || n != null) p.FocusedBorderThickness = String(Math.max(2, n ?? 0));
  else p.FocusedBorderThickness = `Max(2, ${t})`;
  p.FocusedBorderColor = FOCUS_COLOR;
}

/**
 * Sets AccessibleLabel, TabIndex and focus rings on converted controls.
 * @param nodeOf control name -> the Figma layer it came from
 */
export function applyAccessibility(controls: Control[], nodeOf: Map<string, IRNode>): void {
  const visit = (c: Control, inGallery: boolean) => {
    const n = nodeOf.get(c.name);
    const p = c.props;
    const clickable = p.OnSelect != null;
    if (isType(c, 'Classic/Button')) {
      // Classic buttons have no AccessibleLabel: screen readers read Text. A transparent click
      // layer gets the words as invisible text.
      if (p.Text === '""') {
        const words = labelFor(n, 'text') || 'Button';
        p.Text = fxStr(words);
        p.Color = p.HoverColor = p.PressedColor = p.DisabledColor = 'RGBA(0, 0, 0, 0)';
        p.Size = '1';
      }
      focusRing(p);
      p.TabIndex = '0';
    } else if (isType(c, 'Classic/TextInput')) {
      const words = labelFor(n);
      p.AccessibleLabel = words ? fxStr(words) : p.HintText ? 'Self.HintText' : '"Text input"';
      focusRing(p);
    } else if (isType(c, 'Classic/DropDown') || isType(c, 'Classic/DatePicker') || isType(c, 'Classic/Toggle')) {
      p.AccessibleLabel = fxStr(labelFor(n, 'text') || (isType(c, 'Classic/Toggle') ? 'Switch' : isType(c, 'Classic/DatePicker') ? 'Date' : 'Choose an option'));
      p.TabIndex = '0';
      p.FocusedBorderThickness ??= '2';
    } else if (isType(c, 'Classic/CheckBox')) {
      if (p.Text === '""') p.Text = fxStr(labelFor(n, 'text') || 'Check box');
      p.TabIndex = '0';
    } else if (isType(c, 'ListBox') || isType(c, 'RichTextEditor')) {
      // Studio's app checker flags both without a label.
      p.AccessibleLabel = fxStr(labelFor(n) || (isType(c, 'ListBox') ? 'List' : 'Text editor'));
      p.TabIndex ??= '0';
    } else if (['Camera', 'PenInput', 'Audio', 'Video', 'Microphone'].some((t) => isType(c, t))) {
      const fallback = { Camera: 'Camera', PenInput: 'Signature', Audio: 'Audio', Video: 'Video', Microphone: 'Microphone' }[c.control.split('@')[0]]!;
      p.AccessibleLabel = fxStr(labelFor(n) || fallback);
    } else if (isType(c, 'Classic/Icon')) {
      const words = labelFor(n);
      if (clickable) {
        p.AccessibleLabel = fxStr(words || 'Icon button');
        p.TabIndex = '0';
        focusRing(p);
      } else p.AccessibleLabel = '""'; // decorative
    } else if (isType(c, 'Gallery')) {
      const ref = parseDataName(n?.name);
      p.AccessibleLabel = fxStr(labelFor(n) || (ref ? humanize(ref.source) : '') || 'List');
    } else if (isType(c, 'Image')) {
      // Pictures in a gallery row repeat per item; their label follows the layer, not the data.
      const words = labelFor(n);
      if (clickable) {
        p.AccessibleLabel = fxStr(words || 'Image button');
        p.TabIndex = '0';
        focusRing(p);
      } else p.AccessibleLabel = words && !inGallery ? fxStr(words) : '""'; // decorative: hidden from screen readers
    } else if (isType(c, 'Label') || isType(c, 'Rectangle')) {
      if (clickable) {
        p.TabIndex = '0';
        focusRing(p);
        if (isType(c, 'Rectangle')) p.AccessibleLabel = fxStr(labelFor(n) || 'Button');
      }
    }
    const g = inGallery || isType(c, 'Gallery');
    c.children.forEach((k) => visit(k, g));
  };
  controls.forEach((c) => visit(c, false));
}

// ---------- contrast ----------

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (c: RGBA) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);

/** WCAG contrast ratio of two opaque colors (1 to 21). */
export function contrastRatio(a: RGBA, b: RGBA): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const over = (c: RGBA, alpha: number, bg: RGBA): RGBA => ({
  r: c.r * alpha + bg.r * (1 - alpha),
  g: c.g * alpha + bg.g * (1 - alpha),
  b: c.b * alpha + bg.b * (1 - alpha),
  a: 1,
});

/** The layer's own background over what is behind it; null when it is a picture or gradient. */
function paint(n: IRNode, behind: RGBA | null, op: number): RGBA | null | 'same' {
  const top = n.fills[n.fills.length - 1];
  if (!top) return 'same';
  if (top.kind !== 'solid') return null;
  if (!behind) return top.color.a * op >= 0.99 ? { ...top.color, a: 1 } : null;
  return over(top.color, top.color.a * op, behind);
}

export interface ContrastIssue {
  node: IRNode;
  ratio: number;
  needed: number;
}

/**
 * Text layers whose color is too close to the solid color behind them (WCAG AA: 4.5:1, or 3:1
 * for large text). Text over pictures and gradients is not checked.
 */
export function contrastIssues(root: IRNode, skip?: (n: IRNode) => boolean): ContrastIssue[] {
  const out: ContrastIssue[] = [];
  const white: RGBA = { r: 255, g: 255, b: 255, a: 1 };
  const walk = (n: IRNode, behind: RGBA | null, op: number) => {
    if (!n.visible || skip?.(n)) return;
    const o = op * n.opacity;
    if (n.type === 'TEXT' && n.text) {
      const st = n.text.style;
      const col = st.color;
      if (!behind || !col || col.a * o < 0.05) return;
      const fg = over(col, col.a * o, behind);
      const large = st.fontSize >= 24 || (st.fontSize >= 18.66 && st.fontWeight >= 700);
      const needed = large ? 3 : 4.5;
      const ratio = contrastRatio(fg, behind);
      if (ratio < needed - 0.01) out.push({ node: n, ratio: Math.round(ratio * 100) / 100, needed });
      return;
    }
    const p = paint(n, behind, o);
    const mine = p === 'same' ? behind : p;
    const kids = n.children;
    kids.forEach((k, i) => {
      // Earlier siblings that cover this layer completely are behind it too.
      let bg = mine;
      for (let j = 0; j < i; j++) {
        const s = kids[j];
        if (!s.visible || s.type === 'TEXT') continue;
        if (n.layout && !s.child.absolute) continue; // auto layout siblings sit side by side
        const covers = s.x <= k.x + 0.5 && s.y <= k.y + 0.5 && s.x + s.width >= k.x + k.width - 0.5 && s.y + s.height >= k.y + k.height - 0.5;
        if (!covers) continue;
        const sp = paint(s, bg, o * s.opacity);
        if (sp !== 'same') bg = sp;
      }
      walk(k, bg, o);
    });
  };
  walk(root, white, 1);
  return out;
}
