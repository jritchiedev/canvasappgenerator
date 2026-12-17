// Decides what each Figma node becomes in Power Apps. This is the "intelligent" part:
// name/structure heuristics recognise buttons, inputs, toggles, icons and repeated lists.

import type { IRNode } from './ir';
import { readColumnChart, readPieChart } from './charts';
import { builtInIcon } from './icons';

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
  | 'rating'
  | 'icon' // a built-in Power Apps icon (Classic/Icon)
  | 'timer'
  | 'progress'
  | 'spinner'
  | 'listbox'
  | 'richeditor'
  | 'number'
  // media and capture controls (Phase 6, part 2)
  | 'camera'
  | 'barcode'
  | 'pen'
  | 'addpicture'
  | 'attachments'
  | 'audio'
  | 'video'
  | 'microphone'
  | 'pdf'
  | 'map'
  | 'address'
  | 'columnchart'
  | 'piechart';

export interface ClassifyOptions {
  detectComponents: boolean;
  includeHidden: boolean;
  /** Draw icons whose layer name matches a Power Apps icon ("Search", "ic_close") with the built-in
   *  Icon control instead of a picture of the layer. Off by default: the picture is what was designed. */
  builtinIcons?: boolean;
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

/** Prototype actions that make a layer something you press (a variant switch is a component state, not this). */
export const hasClick = (n: IRNode) => (n.reactions ?? []).some((r) => r.kind !== 'changeTo' && r.kind !== 'scrollTo');

/** The layer's own box, or a background layer inside it that covers it, if either is visibly drawn. */
function backgroundOf(n: IRNode): IRNode | null {
  if (hasVisibleBox(n)) return n;
  return descendants(n).find((d) => d.type !== 'TEXT' && d.width >= n.width - 1 && d.height >= n.height - 1 && hasVisibleBox(d)) ?? null;
}

/** Names that say "this shows something", which short boxed text often is: a badge, a tag, a status pill. */
const DISPLAY_WORDS = /badge|\btag\b|chip|pill|status|avatar|label|caption|title|heading|counter|indicator|notification|price|amount|\bbar\b|header|toolbar|footer|banner|\bnav\b|navigation|card|\brow\b|\bcell\b/i;

function looksLikeButton(n: IRNode): boolean {
  const texts = textDescendants(n);
  if (texts.length !== 1) return false;
  if (n.height > 88 || n.height < 16) return false;
  const t = texts[0].text!;
  if (t.characters.includes('\n') || t.characters.trim().length > 40) return false;
  if (matches(n, /\b(button|btn|cta)\b|button/i)) return true;
  // Besides the text, a button holds at most a background and an icon or two.
  const bg = backgroundOf(n);
  const leaves = descendants(n).filter((d) => d.children.length === 0 && d.type !== 'TEXT');
  const iconParts = leaves.filter((d) => d !== bg && !(d.width >= n.width - 1 && d.height >= n.height - 1));
  if (iconParts.some((d) => !VECTORISH.has(d.type) || hasPaint(d, 'image') || Math.max(d.width, d.height) > 40)) return false;
  // A box holding a field (a phone number box inside a form row) is that field, not a button.
  if (descendants(n).some((d) => isContainer(d) && /input|field|text ?box/i.test(d.name))) return false;
  if (hasClick(n)) return true; // a prototype click is the strongest sign
  if (!bg || DISPLAY_WORDS.test(label(n))) return false;
  // Buttons have rounded corners; square boxes with a word in them are bars, cells and headers.
  if (Math.max(...bg.radii) <= 0) return false;
  // Small pills with a word in them and nothing to press are badges and tags.
  if (n.height < 32 && iconParts.length === 0) return false;
  // A sentence in a box (an announcement, a tooltip) is a message; button words are short.
  if (iconParts.length === 0 && t.characters.trim().split(/\s+/).length > 3) return false;
  // Button text sits in the middle; a field's text starts at the left.
  const tx = offsetIn(n, texts[0]);
  // Icons on both sides of the text (minus 1 plus) are a stepper, not one button.
  const sides = new Set(iconParts.map((d) => (offsetIn(n, d).x + d.width / 2 < tx.x + texts[0].width / 2 ? 'L' : 'R')));
  if (sides.size > 1) return false;
  // A wide, fixed, left-aligned text is a field's value.
  if (t.alignH === 'LEFT' && t.autoResize !== 'WIDTH_AND_HEIGHT' && texts[0].width > n.width * 0.5) return false;
  const centered = Math.abs(tx.x + texts[0].width / 2 - n.width / 2) <= n.width * 0.2 || n.layout?.primary === 'CENTER' || t.alignH === 'CENTER';
  return centered && (n.layout != null || bg !== n || iconParts.length > 0);
}

/** Position of a descendant relative to an ancestor. */
function offsetIn(ancestor: IRNode, target: IRNode): { x: number; y: number } {
  const path: IRNode[] = [];
  const find = (n: IRNode): boolean => {
    if (n === target) return true;
    for (const c of n.children) if (find(c)) { path.push(c); return true; }
    return false;
  };
  find(ancestor);
  return path.reduce((acc, n) => ({ x: acc.x + n.x, y: acc.y + n.y }), { x: 0, y: 0 });
}

/** A frame around a single run of plain text: Power Apps draws it as one Label, with the frame's
 *  background, border and padding. A classic Label has no rounded corners or shadow, so rounded
 *  or shadowed boxes stay a container with a label inside. */
export function isTextBox(n: IRNode): boolean {
  if (!isContainer(n)) return false;
  const kids = n.children.filter((c) => c.visible);
  if (kids.length !== 1 || kids[0].type !== 'TEXT') return false;
  const t = kids[0];
  if (t.isMask || Math.abs(t.rotation) > 0.5 || t.opacity < 1 || t.blurred || t.shadow) return false;
  if (/^[\uE000-\uF8FF\s]+$/.test(t.text!.characters)) return false;
  if (new Set(t.text!.segments.map((s) => styleKey(s.style))).size > 1) return false;
  if (n.fills.some((p) => p.kind !== 'solid') || n.shadow || n.blurred || n.innerShadow) return false;
  if (hasVisibleBox(n) && Math.max(...n.radii) > 0.5) return false;
  if ((n.reactions ?? []).some((r) => r.kind === 'changeTo')) return false;
  // A variant with states (tabs, selected menu items) is a component whose look changes, not a label.
  if (Object.keys(n.component?.variant ?? {}).some((k) => /state|select|active|current|checked|toggle|hover|press/i.test(k))) return false;
  // The text must sit inside the frame, or the label would cut it off.
  return t.x >= -0.5 && t.y >= -0.5 && t.x + t.width <= n.width + 0.5 && t.y + t.height <= n.height + 0.5;
}

/** A field with its caption above it ("Email" over the box): the caption stays a label and the box
 *  inside becomes the control, so the wrapper is a container. */
function hasCaption(n: IRNode): boolean {
  const ds = descendants(n);
  const box = ds.find((d) => isContainer(d) && backgroundOf(d) != null && d.width >= n.width * 0.6 && d.height <= n.height - 12);
  if (!box) return false;
  const inBox = new Set(descendants(box));
  const by = offsetIn(n, box).y;
  return ds.some((d) => d.type === 'TEXT' && !inBox.has(d) && offsetIn(n, d).y + d.height <= by + 2);
}

/** A control kind named by a tag in the layer name, like "Sign in [button]": the designer's word wins. */
const TAGS: Record<string, Role> = {
  button: 'button', btn: 'button',
  label: 'label', text: 'label',
  input: 'input', textinput: 'input', field: 'input', textbox: 'input',
  dropdown: 'dropdown', select: 'dropdown',
  combobox: 'combobox', checkbox: 'checkbox', toggle: 'toggle', switch: 'toggle',
  radio: 'radio', slider: 'slider', rating: 'rating', datepicker: 'datepicker', date: 'datepicker',
  image: 'vector', picture: 'vector', svg: 'vector',
  icon: 'icon', timer: 'timer', countdown: 'timer', progress: 'progress', progressbar: 'progress',
  spinner: 'spinner', loader: 'spinner', listbox: 'listbox', list: 'listbox',
  richtext: 'richeditor', richtexteditor: 'richeditor', editor: 'richeditor',
  number: 'number', numberinput: 'number', numeric: 'number',
  camera: 'camera', barcode: 'barcode', barcodereader: 'barcode', scanner: 'barcode', qr: 'barcode',
  pen: 'pen', peninput: 'pen', signature: 'pen', addpicture: 'addpicture', addmedia: 'addpicture', photoupload: 'addpicture',
  attachments: 'attachments', attachment: 'attachments', fileupload: 'attachments',
  audio: 'audio', video: 'video', microphone: 'microphone', mic: 'microphone',
  pdf: 'pdf', pdfviewer: 'pdf', map: 'map', address: 'address', addressinput: 'address',
  chart: 'columnchart', columnchart: 'columnchart', barchart: 'columnchart', piechart: 'piechart', pie: 'piechart', donut: 'piechart',
  container: 'container', group: 'container',
};
/** Controls that replace the whole layer, whatever is drawn inside it. */
export const MEDIA_ROLES = new Set<Role>(['camera', 'barcode', 'pen', 'addpicture', 'attachments', 'audio', 'video', 'microphone', 'pdf', 'map', 'address']);
export const TAG_RE = /\s*\[\s*([a-z ]+?)\s*\]\s*/i;

export function forcedRole(n: IRNode): Role | null {
  const m = TAG_RE.exec(n.name);
  if (!m) return null;
  const role = TAGS[m[1].replace(/\s+/g, '').toLowerCase()];
  if (!role) return null;
  // "[icon]" asks for the built-in icon named by the layer, and a picture when no icon has that name.
  if (role === 'icon') return iconName(n) ? 'icon' : 'vector';
  if (n.type === 'TEXT') return role === 'button' || role === 'vector' ? role : null; // text can be a link-button or a picture
  // A plain box can stand in for a media control: "Map [map]" drawn as a rectangle.
  if (!isContainer(n)) return role === 'vector' || role === 'spinner' ? 'vector' : MEDIA_ROLES.has(role) ? role : null;
  if (role === 'label') return textDescendants(n).length === 1 ? 'label' : null;
  // [chart] means whichever chart the drawing can be read as; nothing when it can't.
  if (role === 'columnchart' || role === 'piechart') return readPieChart(n) ? 'piechart' : readColumnChart(n) ? 'columnchart' : null;
  return role;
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
  // A filled-in example value is darker, but still regular weight and starting at the left.
  const value = lum <= 0.45 && t.style.fontWeight < 600 && offsetIn(n, texts[0]).x < n.width * 0.4;
  // Content centered in the box (auto layout CENTER) reads as a button's label, not a field's text.
  if (n.layout?.primary === 'CENTER' && n.layout.mode === 'HORIZONTAL') return false;
  return stroke && light && t.alignH === 'LEFT' && (placeholder || value) && !t.characters.includes('\n') && !hasClick(n);
}

const CONTROL_WORDS: RegExp[] = [/date ?picker/i, /combo ?box/i, /drop-?down/i, /radio/i, /slider/i, /rating/i, /toggle|switch/i, /check ?box/i, /text ?input|text ?field|textbox|\binput\b/i];

/** A wrapper named after several kinds of control, such as a UI kit's "Toggle, CheckBox, Radio / DataCard":
 *  it is a family of fields holding a label and one of those controls, not a control itself. */
function isControlFamily(n: IRNode): boolean {
  const l = label(n);
  return CONTROL_WORDS.filter((re) => re.test(l)).length >= 2;
}

/** The built-in icon a layer names, ignoring the [tag]. */
export const iconName = (n: IRNode) => builtInIcon(n.name.replace(TAG_RE, ' '), n.componentName);

/** Every visible leaf painted with one solid colour (or none): a built-in icon can only take one Color. */
export function iconColor(n: IRNode): { r: number; g: number; b: number; a: number } | null {
  const leaves = n.children.length ? descendants(n).filter((d) => d.children.length === 0) : [n];
  const paints = leaves.flatMap((l) => [...l.fills, ...(l.strokeWeight > 0 ? l.strokes : [])]);
  if (!paints.length || paints.some((p) => p.kind !== 'solid')) return null;
  const cs = paints.map((p) => (p as Extract<typeof p, { kind: 'solid' }>).color).filter((c) => c.a > 0);
  if (!cs.length) return null;
  const same = cs.every((c) => Math.abs(c.r - cs[0].r) + Math.abs(c.g - cs[0].g) + Math.abs(c.b - cs[0].b) < 6);
  return same ? cs[0] : null;
}

/** A small one-colour drawing named after a Power Apps icon. */
function isBuiltinIcon(n: IRNode): boolean {
  if (n.type === 'TEXT' || Math.max(n.width, n.height) > 96) return false;
  if (!(isIconLike(n) || n.type === 'VECTOR')) return false;
  return iconName(n) != null && iconColor(n) != null;
}

/** "05:00", "1:30:00", "00:45" on a timer: whole seconds, or null. */
export function clockSeconds(s: string): number | null {
  const m = s.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return (Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3]);
}

/** Roles for the less common controls, read from layer names: timers, progress bars, spinners, list
 *  boxes, rich text editors and number fields. Shapes alone are too ambiguous for these. */
function namedControl(n: IRNode, texts: IRNode[]): Role | null {
  return namedSimple(n, texts) ?? namedMedia(n, texts);
}

function namedSimple(n: IRNode, texts: IRNode[]): Role | null {
  const kids = n.children.filter((c) => c.visible);
  const wide = n.width >= n.height * 3;
  if (matches(n, /\b(timer|countdown|stopwatch)\b/i) && texts.length >= 1 && texts.length <= 2 && n.height <= 120 && texts.some((t) => clockSeconds(t.text!.characters) != null)) return 'timer';
  if (matches(n, /progress|percent(age)? ?bar|completion ?bar/i) && texts.length === 0 && wide && n.height <= 32 && kids.length >= 1) return 'progress';
  if (matches(n, /spinner|loader|loading|busy ?indicator|activity ?indicator/i) && texts.length === 0 && Math.abs(n.width - n.height) <= 4 && n.width <= 120) return 'spinner';
  if (matches(n, /list ?box|listbox|select ?list|multi ?select ?list/i) && texts.length >= 2 && n.height > 48) return 'listbox';
  if (matches(n, /rich ?text ?(editor|field|box|input|area)|wysiwyg|text ?editor/i) && n.height >= 60) return 'richeditor';
  if (matches(n, /number ?(input|field|box|picker)|numeric ?(input|field)|quantity|\bqty\b|stepper|spin ?button|counter ?input/i) && n.height <= 72 && texts.length <= 3 && backgroundOf(n) != null) return 'number';
  return null;
}

/** Media and capture controls: named for what they do, sized like the control, with at most a
 *  caption or placeholder inside (a "Video card" with a title and description stays a card). */
function namedMedia(n: IRNode, texts: IRNode[]): Role | null {
  // Charts first: a chart often sits in a card ("Revenue chart card") with its title.
  if (matches(n, /\b(chart|graph)s?\b/i)) {
    if (readPieChart(n)) return 'piechart';
    if (readColumnChart(n)) return 'columnchart';
  }
  // A card, list row or thumbnail about a video (or a map, a camera...) is not the control itself.
  if (/\b(card|tile|thumb(nail)?|list|item|row|cell|icon|tab|nav|menu)s?\b/i.test(n.name)) return null;
  const big = n.width >= 120 && n.height >= 80;
  const few = texts.length <= 2;
  if (matches(n, /\b(camera|webcam|viewfinder)\b(?! ?(button|btn))/i) && big && few) return 'camera';
  if (matches(n, /signature|sign here|pen ?input|drawing ?(pad|area|canvas|board)|sketch ?(pad|area)|ink ?(pad|area)/i) && big && few) return 'pen';
  if (matches(n, /(pdf|document) ?(viewer|preview|reader)/i) && big && few) return 'pdf';
  if (matches(n, /\b(map|map ?view|location ?map)\b/i) && !/\bmap ?(pin|marker)\b/i.test(n.name) && big && few) return 'map';
  if (matches(n, /\bvideo ?(player|preview)?\b|youtube|vimeo|media ?player/i) && !/\b(button|btn|call)\b/i.test(n.name) && big && few) return 'video';
  if (matches(n, /\baudio ?(player|clip)?\b|podcast ?player|music ?player|sound ?clip/i) && !/\b(button|btn)\b/i.test(n.name) && n.width >= 120 && n.height <= 120 && few) return 'audio';
  if (matches(n, /(add|upload|choose|select|change) ?(a )?(picture|photo|image)|(picture|photo|image) ?(upload|picker)|add ?media/i) && n.width >= 48 && n.height >= 48 && few) return 'addpicture';
  if (matches(n, /attachments?\b|file ?(upload|drop|picker)|upload ?files?|drop ?(zone|files?)|drag (and|&|n) ?drop/i) && n.width >= 120 && n.height >= 40 && texts.length <= 3) return 'attachments';
  if (matches(n, /bar ?code|qr ?(code)? ?(scan|reader)|scan ?(a )?(bar ?code|qr|code)/i) && n.height <= 72 && few) return 'barcode';
  if (matches(n, /microphone|\bmic\b|record ?(audio|voice|sound)|voice ?(recorder|note|memo)/i) && n.height <= 120 && few) return 'microphone';
  if (matches(n, /address ?(input|field|search|lookup|autocomplete|finder)/i) && n.height <= 72 && few) return 'address';
  return null;
}

export function classify(n: IRNode, o: ClassifyOptions): Role {
  if (!o.includeHidden && !n.visible) return 'skip';
  if (n.width <= 0 && n.height <= 0) return 'skip';

  const forced = forcedRole(n);
  if (forced) return forced;

  if (n.type === 'TEXT') {
    const t = n.text!;
    // Icon fonts (Font Awesome, Line Awesome...) put glyphs in the Unicode private use area; Power Apps
    // doesn't have the font, so the glyph is exported as a picture like any other icon.
    if (/^[\uE000-\uF8FF\s]+$/.test(t.characters) && t.characters.trim()) return 'vector';
    const distinct = new Set(t.segments.map((s) => styleKey(s.style)));
    if (distinct.size > 1) return 'richtext';
    // A short line of text you can press (a nav link) is a button drawn like the text.
    if (o.detectComponents && hasClick(n) && !t.characters.includes('\n') && t.characters.trim().length <= 40) return 'button';
    return 'label';
  }

  const rotated = Math.abs(n.rotation) > 0.5 && Math.abs(Math.abs(n.rotation) - 180) > 0.5;

  if (o.detectComponents && n.type === 'VECTOR' && namedControl(n, []) === 'spinner') return 'spinner';
  if (o.builtinIcons && n.type === 'VECTOR' && isBuiltinIcon(n)) return 'icon';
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
  if (o.detectComponents) {
    const named = namedControl(n, textDescendants(n));
    if (named) return named;
  }
  if (o.builtinIcons && isBuiltinIcon(n)) return 'icon';
  if (isIconLike(n)) return 'vector';
  if (o.detectComponents && !isControlFamily(n)) {
    const texts = textDescendants(n);
    const field = backgroundOf(n) != null;
    const captioned = hasCaption(n);
    if (matches(n, /date ?picker|datepicker|calendar input/i) && n.height <= 72 && field && !captioned) return 'datepicker';
    if (matches(n, /combo ?box|multi[ -]?select|auto-?complete|people ?picker|tag ?(input|picker)/i) && n.height <= 72 && texts.length <= 3 && field && !captioned) return 'combobox';
    if (matches(n, /dropdown|drop-down|select(or)?\b/i) && n.height <= 72 && texts.length <= 2 && field && !captioned) return 'dropdown';
    if (matches(n, /\bradio\b|radio ?(group|button|list)|option ?group|choice ?group|radio/i) && texts.length >= 1 && n.height <= 400) return 'radio';
    if (matches(n, /\bslider\b|\brange\b|slider/i) && Math.min(n.width, n.height) <= 56 && texts.length === 0) return 'slider';
    if (matches(n, /\brating\b|\bstars?\b|rating/i) && n.height <= 64 && texts.length === 0 && n.children.filter((c) => c.visible).length >= 3) return 'rating';
    if (matches(n, /toggle|switch/i) && n.height <= 56 && n.width <= 300) return 'toggle';
    if (matches(n, /check ?box/i) && (n.height <= 56 || (n.height <= 100 && texts.length <= 1))) return 'checkbox';
    if (matches(n, /input|text ?field|textbox|text box|^search$|search ?(bar|box|field|input)|email field|password/i) && n.height <= 72 && texts.length <= 2 && !captioned)
      return 'input';
    if (looksLikeInput(n)) return 'input';
    if (looksLikeButton(n)) return 'button';
    if (isTextBox(n)) return 'label';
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
