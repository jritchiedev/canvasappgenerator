// Decides what each Figma node becomes in Power Apps. This is the "intelligent" part:
// name/structure heuristics recognise buttons, inputs, toggles, icons and repeated lists.

import type { IRNode } from './ir';

export type Role =
  | 'skip'
  | 'container'
  | 'label'
  | 'richtext'
  | 'shape' // rectangle or circle drawn natively
  | 'line'
  | 'image' // image fill rendered with an Image control
  | 'vector' // exported as SVG and shown in an Image control
  | 'button'
  | 'input'
  | 'checkbox'
  | 'toggle'
  | 'dropdown'
  | 'datepicker'
  | 'combobox'
  | 'radio'
  | 'slider'
  | 'rating';

export interface ClassifyOptions {
  detectComponents: boolean;
  includeHidden: boolean;
}

const CONTAINER_TYPES = new Set(['FRAME', 'GROUP', 'COMPONENT', 'INSTANCE', 'SECTION']);
const VECTORISH = new Set(['VECTOR', 'ELLIPSE', 'LINE', 'RECTANGLE', 'OTHER']);

export const isContainer = (n: IRNode) => CONTAINER_TYPES.has(n.type);

const label = (n: IRNode) => `${n.name} ${n.componentName ?? ''}`.toLowerCase();
const visibleChildren = (n: IRNode, o: ClassifyOptions) => n.children.filter((c) => o.includeHidden || c.visible);

export function descendants(n: IRNode): IRNode[] {
  const out: IRNode[] = [];
  const walk = (x: IRNode) => x.children.forEach((c) => { if (c.visible) { out.push(c); walk(c); } });
  walk(n);
  return out;
}

export const textDescendants = (n: IRNode) => descendants(n).filter((d) => d.type === 'TEXT');

const hasPaint = (n: IRNode, kind: string) => n.fills.some((p) => p.kind === kind);
const hasVisibleBox = (n: IRNode) =>
  n.fills.some((p) => p.kind !== 'solid' || p.color.a > 0) || (n.strokes.length > 0 && n.strokeWeight > 0);

/** A node with no text whose leaves are all simple drawing primitives, small or named like an icon. */
export function isIconLike(n: IRNode): boolean {
  if (!isContainer(n)) return false;
  const ds = descendants(n);
  if (ds.length === 0) return false;
  if (ds.some((d) => d.type === 'TEXT')) return false;
  const leaves = ds.filter((d) => d.children.length === 0);
  if (!leaves.every((l) => VECTORISH.has(l.type) && !hasPaint(l, 'image'))) return false;
  const named = /(^|[\s/_-])(icon|ic|logo|glyph|symbol|avatar-placeholder)([\s/_-]|$)|icon/i.test(label(n));
  const hasVector = leaves.some((l) => l.type === 'VECTOR');
  return named || (hasVector && Math.max(n.width, n.height) <= 64);
}

function matches(n: IRNode, re: RegExp) {
  return re.test(n.name) || (n.componentName != null && re.test(n.componentName));
}

function looksLikeButton(n: IRNode): boolean {
  const texts = textDescendants(n);
  if (texts.length !== 1) return false;
  if (n.height > 88 || n.height < 16) return false;
  if (matches(n, /\b(button|btn|cta)\b|button/i)) return true;
  // Unnamed: an auto-layout box with a fill/stroke, rounded, holding just one short text.
  const onlyText = visibleChildren(n, { detectComponents: true, includeHidden: false }).every((c) => c.type === 'TEXT');
  return (
    onlyText &&
    n.layout != null &&
    hasVisibleBox(n) &&
    Math.max(...n.radii) > 0 &&
    texts[0].text!.characters.length <= 30 &&
    !texts[0].text!.characters.includes('\n')
  );
}

/** Unnamed text field: an outlined, light box wider than tall with one left-aligned gray
 *  (placeholder-colored) text. Buttons have centered or strong text, so they don't match. */
function looksLikeInput(n: IRNode): boolean {
  const texts = textDescendants(n);
  if (texts.length !== 1 || n.height < 28 || n.height > 64 || n.width < 3 * n.height) return false;
  const stroke = n.strokes.some((p) => p.kind === 'solid' && p.color.a > 0) && n.strokeWeight > 0;
  const fill = n.fills.find((p) => p.kind === 'solid');
  const light = !fill || (fill.kind === 'solid' && (fill.color.r + fill.color.g + fill.color.b) / 3 > 230);
  const t = texts[0].text!;
  const c = t.style.color;
  const lum = c ? (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255 : 0;
  const placeholder = lum > 0.45 && lum < 0.85;
  return stroke && light && t.alignH === 'LEFT' && placeholder && !t.characters.includes('\n');
}

const CONTROL_WORDS: RegExp[] = [/date ?picker/i, /combo ?box/i, /drop-?down/i, /radio/i, /slider/i, /rating/i, /toggle|switch/i, /check ?box/i, /text ?input|text ?field|textbox|\binput\b/i];

/** A wrapper named after several kinds of control, such as a UI kit's "Toggle, CheckBox, Radio / DataCard":
 *  it is a family of fields holding a label and one of those controls, not a control itself. */
function isControlFamily(n: IRNode): boolean {
  const l = label(n);
  return CONTROL_WORDS.filter((re) => re.test(l)).length >= 2;
}

export function classify(n: IRNode, o: ClassifyOptions): Role {
  if (!o.includeHidden && !n.visible) return 'skip';
  if (n.width <= 0 && n.height <= 0) return 'skip';

  if (n.type === 'TEXT') {
    const t = n.text!;
    // Icon fonts (Font Awesome, Line Awesome...) put glyphs in the Unicode private use area; Power Apps
    // doesn't have the font, so the glyph is exported as a picture like any other icon.
    if (/^[\uE000-\uF8FF\s]+$/.test(t.characters) && t.characters.trim()) return 'vector';
    const distinct = new Set(t.segments.map((s) => styleKey(s.style)));
    return distinct.size > 1 ? 'richtext' : 'label';
  }

  const rotated = Math.abs(n.rotation) > 0.5 && Math.abs(Math.abs(n.rotation) - 180) > 0.5;

  if (n.type === 'VECTOR' || n.type === 'OTHER') return 'vector';
  if (n.type === 'LINE') return rotated && Math.abs(Math.abs(n.rotation) - 90) > 0.5 ? 'vector' : 'line';
  if (n.type === 'ELLIPSE') {
    const circle = Math.abs(n.width - n.height) < 0.5;
    const plain = n.fills.every((p) => p.kind === 'solid');
    return circle && plain && !n.strokeDashed ? 'shape' : 'vector';
  }
  if (n.type === 'RECTANGLE') {
    if (rotated) return 'vector';
    if (hasPaint(n, 'image')) return 'image';
    if (hasPaint(n, 'gradient')) return 'vector';
    return 'shape';
  }

  // Containers
  if (rotated || n.blurred || n.children.some((c) => c.isMask)) return 'vector';
  if (isIconLike(n)) return 'vector';
  if (o.detectComponents && !isControlFamily(n)) {
    const texts = textDescendants(n);
    if (matches(n, /date ?picker|datepicker|calendar input/i) && n.height <= 72) return 'datepicker';
    if (matches(n, /combo ?box|multi[ -]?select|auto-?complete|people ?picker|tag ?(input|picker)/i) && n.height <= 72 && texts.length <= 3) return 'combobox';
    if (matches(n, /dropdown|drop-down|select(or)?\b/i) && n.height <= 72 && texts.length <= 2) return 'dropdown';
    if (matches(n, /\bradio\b|radio ?(group|button|list)|option ?group|choice ?group|radio/i) && texts.length >= 1 && n.height <= 400) return 'radio';
    if (matches(n, /\bslider\b|\brange\b|slider/i) && Math.min(n.width, n.height) <= 56 && texts.length === 0) return 'slider';
    if (matches(n, /\brating\b|\bstars?\b|rating/i) && n.height <= 64 && texts.length === 0 && n.children.filter((c) => c.visible).length >= 3) return 'rating';
    if (matches(n, /toggle|switch/i) && n.height <= 48 && n.width <= 300) return 'toggle';
    if (matches(n, /check ?box/i) && n.height <= 48) return 'checkbox';
    if (matches(n, /input|text ?field|textbox|text box|^search$|search ?(bar|box|field|input)|email field|password/i) && n.height <= 72 && texts.length <= 2)
      return 'input';
    if (looksLikeInput(n)) return 'input';
    if (looksLikeButton(n)) return 'button';
  }
  if (hasPaint(n, 'image') && n.children.length === 0) return 'image';
  return 'container';
}

export function styleKey(s: { fontFamily: string; fontWeight: number; fontSize: number; italic: boolean; underline: boolean; strike: boolean; color: unknown }) {
  return JSON.stringify([s.fontFamily, s.fontWeight, s.fontSize, s.italic, s.underline, s.strike, s.color]);
}

// ---------- repeated item detection (galleries) ----------

export function signature(n: IRNode): string {
  const kids = n.children.filter((c) => c.visible).map(signature).join(',');
  return `${n.type}:${n.componentName ?? ''}:${Math.round(n.width)}x${Math.round(n.height)}[${kids}]`;
}

/** Finds the longest run (>= 3) of identical-structure siblings inside an auto layout frame. */
export function findRepeatRun(n: IRNode, o: ClassifyOptions): { start: number; end: number } | null {
  if (!n.layout || n.layout.wrap) return null;
  const kids = visibleChildren(n, o);
  if (kids.length < 3 || kids.some((k) => k.child.absolute)) return null;
  let best: { start: number; end: number } | null = null;
  let i = 0;
  while (i < kids.length) {
    const sig = signature(kids[i]);
    let j = i + 1;
    while (j < kids.length && signature(kids[j]) === sig) j++;
    const len = j - i;
    const interesting = isContainer(kids[i]) && textDescendants(kids[i]).length > 0;
    if (len >= 3 && interesting && (!best || len > best.end - best.start)) best = { start: i, end: j };
    i = j;
  }
  return best;
}
