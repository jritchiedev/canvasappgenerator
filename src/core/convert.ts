// Converts the IR tree of one Figma frame into a tree of Power Apps controls.

import type { Assets, AutoLayout, IRNode, Paint, RGBA, TextStyle, VarSlot, Constraint } from './ir';
import type { VariableTable } from './variables';
import { classify, findRepeatRun, isContainer, textDescendants, descendants, signature, type ClassifyOptions, type Role } from './classify';
import { parseDataName, stripDataName, fxIdent, fxComment, type DataBinding, type DataRef } from './databind';
import { applyAccessibility, contrastIssues } from './a11y';

export interface ConvertOptions extends ClassifyOptions {
  /** 'screen': a full screen (Screens: map). 'container': one container control to paste on any screen. */
  output: 'screen' | 'container';
  /** Power Apps font Size is in points; Figma is in pixels. 0.75 = 1px -> 0.75pt. */
  fontScale: number;
  detectGalleries: boolean;
  /** Keep Figma auto layout as Power Apps AutoLayout containers. Off = every container uses fixed X/Y. */
  preserveAutoLayout: boolean;
  /** Optional override for the generated screen/container name. */
  name?: string;
  /** 'inline': pictures embedded as data URIs (works straight after paste).
   *  'media': pictures referenced by name; upload the exported files to Media in Studio. */
  imageMode: 'inline' | 'media';
  /** Figma variables; bound properties then reference the App.Formulas names. */
  variables?: VariableTable | null;
  /** Figma frame id -> screen name for every frame converted together (see planScreenNames),
   *  so duplicate frame names get distinct screens and clicks navigate to the right one. */
  screenNames?: Map<string, string>;
  /** How layouts follow the device size.
   *  'smart' (default): Figma constraints and auto layout, plus guesses for layers left at the
   *  default left/top constraint (full-width bars stretch, centered items stay centered,
   *  items at the right or bottom edge stay there, rows of equal cards share the width).
   *  'constraints': only what is set in Figma. 'off': fixed pixel positions and sizes. */
  responsive?: 'smart' | 'constraints' | 'off';
  /** Frames converted together whose names differ only by Mobile/Tablet/Desktop (or a width) and
   *  whose widths differ become one screen that switches layout by width. Default on. */
  mergeBreakpoints?: boolean;
  /** Screen reader labels, keyboard focus (TabIndex, focus rings) and contrast warnings. Default on. */
  accessibility?: boolean;
}

export const defaultOptions: ConvertOptions = {
  output: 'container',
  fontScale: 0.75,
  detectComponents: true,
  detectGalleries: true,
  preserveAutoLayout: true,
  includeHidden: false,
  imageMode: 'inline',
  responsive: 'smart',
  mergeBreakpoints: true,
};

/** Screen name used for a Figma frame, both when converting it and when navigating to it. */
export function screenNameFor(frameName: string): string {
  let n = frameName
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 _/-]/g, '')
    .split(/[\s_/-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')
    .slice(0, 40);
  if (!n) n = 'Untitled';
  if (/^[0-9]/.test(n)) n = 'S' + n;
  return /screen$/i.test(n) ? n : n + 'Screen';
}

/**
 * Unique screen names for frames converted together. A name used twice gets its board's name in
 * front (Light and Dark boards both holding "Home"), then a number.
 * @param taken screen names already in the app, lower case
 */
export function planScreenNames(frames: { id: string; name: string; context?: string | null }[], taken: Set<string> = new Set()): Map<string, string> {
  const out = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const f of frames) {
    const k = screenNameFor(f.name).toLowerCase();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const used = new Set(taken);
  for (const f of frames) {
    let n = screenNameFor(f.name);
    if ((counts.get(n.toLowerCase()) ?? 0) > 1 || used.has(n.toLowerCase())) {
      if (f.context) n = screenNameFor(`${f.context} ${f.name}`);
    }
    let u = n;
    for (let i = 2; used.has(u.toLowerCase()); i++) u = n.replace(/Screen$/, '') + i + 'Screen';
    used.add(u.toLowerCase());
    out.set(f.id, u);
  }
  return out;
}

export interface MediaFile {
  name: string; // Power Apps media name (file name without extension)
  fileName: string;
  dataUri: string;
}

export interface Control {
  name: string;
  control: string;
  variant?: string;
  props: Record<string, string>; // formula without the leading '='
  children: Control[];
}

/** A converter warning tied to the layer it is about, for the design check and its select-layer links. */
export interface Issue {
  /** Same text as the matching entry in ScreenResult.warnings. */
  message: string;
  /** One-line fix the designer can make in Figma. */
  fix?: string;
  /** 'warning': the result looks different from Figma. 'info': close enough, worth a look. */
  severity: 'warning' | 'info';
  nodeId?: string;
  nodeName?: string;
}

export interface ScreenResult {
  kind: 'screen' | 'container';
  name: string;
  width: number;
  height: number;
  screenProps: Record<string, string>;
  controls: Control[];
  warnings: string[];
  /** The warnings again, one per layer, with the layer id and a fix. */
  issues: Issue[];
  stats: Record<string, number>;
  media: MediaFile[];
  /** Controls that show sample values and should read from a data source ({Source.Field} layers and galleries). */
  data?: DataBinding[];
  /** Control name -> id of the Figma layer it came from (used by the fidelity tests). */
  sources?: Record<string, string>;
}

export const CONTROL = {
  container: 'GroupContainer@1.5.0',
  label: 'Label@2.5.1',
  html: 'HtmlViewer@2.1.0',
  button: 'Classic/Button@2.2.0',
  input: 'Classic/TextInput@2.3.2',
  rect: 'Rectangle@2.3.0',
  image: 'Image@2.2.3',
  gallery: 'Gallery@2.15.0',
  dropdown: 'Classic/DropDown@2.3.1',
  toggle: 'Classic/Toggle@2.1.0',
  checkbox: 'Classic/CheckBox@2.1.0',
  datepicker: 'Classic/DatePicker@2.5.0',
};

type Placement =
  | { kind: 'manual'; x: number; y: number; pw?: number; ph?: number }
  | { kind: 'auto'; parent: AutoLayout }
  | { kind: 'root' };

type Bindings = Map<string, string>; // node id -> Power Fx expression (gallery ThisItem fields)

// ---------- formatting helpers ----------

export const num = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

export function rgba(c: RGBA | null | undefined, opacity = 1): string {
  if (!c) return 'RGBA(0, 0, 0, 0)';
  const a = Math.round(c.a * opacity * 1000) / 1000;
  return `RGBA(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
}

export const fxString = (s: string) => {
  const parts = s.split('\n').map((p) => `"${p.replace(/"/g, '""')}"`);
  return parts.join(' & Char(10) & ');
};

const KNOWN_FONTS: Record<string, string> = {
  'open sans': "Font.'Open Sans'",
  'segoe ui': "Font.'Segoe UI'",
  arial: 'Font.Arial',
  georgia: 'Font.Georgia',
  verdana: 'Font.Verdana',
  lato: 'Font.Lato',
  'courier new': "Font.'Courier New'",
  'dancing script': "Font.'Dancing Script'",
  'gill sans mt': "Font.'Gill Sans MT'",
  'lucida console': "Font.'Lucida Console'",
  'lucida sans unicode': "Font.'Lucida Sans Unicode'",
  'trebuchet ms': "Font.'Trebuchet MS'",
  'times new roman': "Font.'Times New Roman'",
};

function fontWeight(w: number): string {
  if (w >= 700) return 'FontWeight.Bold';
  if (w >= 600) return 'FontWeight.Semibold';
  if (w <= 300) return 'FontWeight.Lighter';
  return 'FontWeight.Normal';
}

function applyCase(s: string, c: TextStyle['textCase']) {
  if (c === 'UPPER') return s.toUpperCase();
  if (c === 'LOWER') return s.toLowerCase();
  if (c === 'TITLE') return s.replace(/\b\w/g, (m) => m.toUpperCase());
  return s;
}

const escHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');

const cssColor = (c: RGBA | null, op: number) =>
  c ? `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${Math.round(c.a * op * 1000) / 1000})` : 'inherit';

const GENERIC = /^(frame|group|rectangle|ellipse|vector|line|text|container|component|instance|union|subtract|intersect|exclude|polygon|star|image|auto layout|section)\s*\d*$/i;

// ---------- converter ----------

export class Converter {
  private names: Set<string>;
  private sources: Record<string, string> = {};
  private warnings = new Set<string>();
  private issues = new Map<string, Issue>();
  private stats: Record<string, number> = {};
  private media = new Map<string, MediaFile>(); // data URI -> media file
  /** Control name -> the layer it was made from, for accessibility labels. */
  private nodeOf = new Map<string, IRNode>();
  private data: DataBinding[] = [];

  constructor(private assets: Assets, private o: ConvertOptions, usedNames?: Set<string>, private mediaPool?: Map<string, MediaFile>) {
    this.names = usedNames ?? new Set();
    if (mediaPool) this.media = mediaPool;
  }

  /** Name of the App.Formulas entry bound to a node property, if any. */
  private v(n: IRNode, slot: VarSlot): string | undefined {
    const id = n.vars?.[slot];
    if (!id) return undefined;
    return this.o.variables?.byId.get(id)?.name;
  }

  /** Power Fx for a picture: a data URI string, or a media name when exporting files for Media. */
  private img(src: string, label: string): string {
    if (this.o.imageMode !== 'media') return `"${src}"`;
    let m = this.media.get(src);
    if (!m) {
      const name = this.makeName('asset', null, label);
      const ext = src.startsWith('data:image/svg') ? 'svg' : src.startsWith('data:image/jpeg') ? 'jpg' : src.startsWith('data:image/gif') ? 'gif' : 'png';
      m = { name, fileName: `${name}.${ext}`, dataUri: src };
      this.media.set(src, m);
    }
    return m.name;
  }

  private onSelect(n: IRNode): string | null {
    const parts: string[] = [];
    for (const r of n.reactions ?? []) {
      if (r.kind === 'back') parts.push('Back()');
      else if (r.kind === 'url') parts.push(`Launch(${fxString(r.url)})`);
      else if (r.kind === 'navigate') {
        if (!r.targetName && !this.o.screenNames?.has(r.targetId)) {
          this.warn(`"${n.name}": its prototype link points at a frame that was not found; the click does nothing.`, n, 'Link it to a frame in this file, or remove the interaction.');
          continue;
        }
        const target = this.o.screenNames?.get(r.targetId) ?? screenNameFor(r.targetName ?? '');
        parts.push(`Navigate(${target}, ScreenTransition.None)`);
        this.navTargets.add(target);
      } else this.warn(`"${n.name}": prototype overlays are not converted; add the popup logic in Power Apps.`, n, 'Build the popup as a frame on the screen; show it with a variable in Power Apps.');
    }
    return parts.length ? parts.join('; ') : null;
  }

  navTargets = new Set<string>();

  /** A {Source.Field} layer outside a list: keep the sample value, note the field it should show. */
  private loneData(c: Control, ref: DataRef) {
    const target = c.control === CONTROL.container && c.name.startsWith('grp') && c.children[0] ? c.children[0] : c;
    const prop = (
      {
        [CONTROL.label]: 'Text',
        [CONTROL.button]: 'Text',
        [CONTROL.input]: 'Default',
        [CONTROL.dropdown]: 'Items',
        [CONTROL.image]: 'Image',
        [CONTROL.toggle]: 'Default',
        [CONTROL.checkbox]: 'Default',
        [CONTROL.datepicker]: 'DefaultDate',
        [CONTROL.html]: 'HtmlText',
      } as Record<string, string>
    )[target.control];
    if (!prop) return;
    const path = ref.field ? `${ref.source}.${ref.field}` : ref.source;
    if (target.props[prop] != null) target.props[prop] = `${target.props[prop]} ${fxComment(`Data: ${path}`)}`;
    this.data.push({
      control: target.name,
      property: prop,
      source: ref.source,
      field: ref.field,
      todo: `Show the ${ref.field} field of the ${ref.source} record this screen is about, for example Gallery.Selected.${fxIdent(ref.field ?? '')}.`,
    });
  }

  private warn(msg: string, n?: IRNode, fix?: string, severity: Issue['severity'] = 'warning') {
    this.warnings.add(msg);
    const key = msg + '\u0000' + (n?.id ?? '');
    if (!this.issues.has(key)) this.issues.set(key, { message: msg, fix, severity, nodeId: n?.id, nodeName: n?.name });
  }

  /** Effects and blending that Power Apps cannot draw. */
  private effectWarnings(n: IRNode, role: Role) {
    if (n.innerShadow) this.warn(`"${n.name}": inner shadows are not supported and were dropped.`, n, 'Remove the inner shadow, or use a border instead.');
    if (n.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(n.blendMode))
      this.warn(`"${n.name}": blend mode ${n.blendMode.toLowerCase().replace(/_/g, ' ')} is not supported; the layer shows with normal blending.`, n, 'Set the blend mode to Normal, or flatten the layer into an image.');
    if (n.blurred) {
      if (role === 'vector') this.warn(`"${n.name}": the blur is kept by exporting the layer as a picture, so its contents cannot be edited in Power Apps.`, n, 'Remove the blur to get editable controls.', 'info');
      else this.warn(`"${n.name}": blur effects are not supported and were dropped.`, n, 'Remove the blur, or flatten the layer into an image.');
    }
  }

  private count(kind: string) {
    this.stats[kind] = (this.stats[kind] ?? 0) + 1;
  }

  makeName(prefix: string, n: IRNode | null, fallback = ''): string {
    const ref = n ? parseDataName(n.name) : null;
    const src = n && ref ? { ...n, name: stripDataName(n.name) || ref.field || ref.source } : n;
    const name = controlName(prefix, src, fallback);
    let out = name;
    for (let i = 2; this.names.has(out.toLowerCase()); i++) out = `${name}${i}`;
    this.names.add(out.toLowerCase());
    if (n) this.nodeOf.set(out, n);
    if (n) this.sources[out] = n.id;
    return out;
  }

  // ----- entry point -----

  convertFrame(root: IRNode): ScreenResult {
    const kind = this.o.output;
    const op = root.opacity;
    let name: string;
    let controls: Control[];
    const screenProps: Record<string, string> = {};

    if (kind === 'screen') {
      name = this.o.name ? screenNameFor(this.o.name) : this.o.screenNames?.get(root.id) ?? screenNameFor(root.name);
      this.names.add(name.toLowerCase());
      const fill = this.solidFill(root, op);
      screenProps.Fill = fill ?? 'RGBA(255, 255, 255, 1)';
      if (root.layout && this.o.preserveAutoLayout) {
        // Screens cannot auto-lay-out, so keep one full-size AutoLayout container on them.
        const c = this.container(root, { kind: 'root' }, op, new Map());
        c.props.Width = 'Parent.Width';
        c.props.Height = 'Parent.Height';
        controls = [c];
      } else {
        controls = this.children(root, null, op, new Map());
        const bg = this.backgroundImage(root, op);
        if (bg) controls.unshift(bg);
      }
    } else {
      const c = this.container(root, { kind: 'root' }, op, new Map(), this.o.name);
      name = c.name;
      controls = [c];
    }
    if (this.o.accessibility !== false) {
      applyAccessibility(controls, this.nodeOf);
      for (const i of contrastIssues(root, (n) => n !== root && classify(n, this.o) === 'input')) // hint text is meant to be faint
        this.warn(`Accessibility: "${i.node.name}" text has ${i.ratio}:1 contrast with its background; WCAG AA needs ${i.needed}:1.`, i.node, 'Darken the text or lighten its background (or the reverse) until the contrast passes.');
    }
    const missing = [...this.navTargets]
      .filter((t) => t !== name && ![...(this.o.screenNames?.values() ?? [])].includes(t))
      .map((t) => `Clicks navigate to ${t}; convert and paste that frame too (or rename an existing screen to ${t}).`);
    return {
      kind,
      name,
      width: root.width,
      height: root.height,
      screenProps,
      controls,
      warnings: [...this.warnings, ...missing],
      issues: [...this.issues.values(), ...missing.map((m): Issue => ({ message: m, fix: 'Select that frame too and convert them together.', severity: 'warning' }))],
      stats: this.stats,
      media: [...this.media.values()],
      data: this.data,
      sources: this.sources,
    };
  }

  // ----- generic node dispatch -----

  node(n: IRNode, place: Placement, op: number, bind: Bindings): Control | null {
    const c = this.nodeInner(n, place, op, bind);
    if (!c) return c;
    const ref = parseDataName(n.name);
    if (ref?.field && bind.size === 0) this.loneData(c, ref);
    const vis = this.v(n, 'visible');
    if (vis) c.props.Visible = vis;
    const action = this.onSelect(n);
    if (!action) return c;
    const SELECTABLE = [CONTROL.button, CONTROL.label, CONTROL.image, CONTROL.rect];
    if (SELECTABLE.includes(c.control)) {
      c.props.OnSelect = action;
      return c;
    }
    const last = c.children[c.children.length - 1];
    if (c.control === CONTROL.container && last?.control === CONTROL.button && last.props.Text === '""') {
      last.props.OnSelect = action;
      return c;
    }
    if (c.control !== CONTROL.input) {
      // Containers, HTML text and form controls get a transparent clickable layer.
      const overlay = this.overlayButton(n, c);
      overlay.props.OnSelect = action;
      const vis2 = c.props.Visible;
      const w = this.wrap(n, place, [this.reposition(c), overlay]);
      if (vis2) w.props.Visible = vis2;
      return w;
    }
    this.warn(`"${n.name}": a click action on this kind of control was not added.`, n, 'Put the interaction on the frame around this layer instead.');
    return c;
  }

  private nodeInner(n: IRNode, place: Placement, op: number, bind: Bindings): Control | null {
    const role: Role = classify(n, this.o);
    if (role !== 'skip') this.effectWarnings(n, role);
    const eff = op * n.opacity;
    switch (role) {
      case 'skip':
        return null;
      case 'label':
        return this.label(n, place, eff, bind);
      case 'richtext':
        return this.richText(n, place, eff, bind);
      case 'shape':
        return this.shape(n, place, eff, bind);
      case 'line':
        return this.line(n, place, eff);
      case 'image':
        return this.imageFill(n, place, eff, bind);
      case 'vector':
        return this.vector(n, place, eff, bind);
      case 'button':
        return this.button(n, place, eff, bind);
      case 'input':
        return this.input(n, place, eff, bind);
      case 'dropdown':
      case 'toggle':
      case 'checkbox':
      case 'datepicker':
        return this.formControl(role, n, place, eff, bind);
      default:
        return this.container(n, place, eff, bind);
    }
  }

  private children(n: IRNode, layout: AutoLayout | null, op: number, bind: Bindings): Control[] {
    const kids = n.children.filter((c) => this.o.includeHidden || c.visible);
    const out: Control[] = [];
    const listRef = parseDataName(n.name);
    const named = !!listRef && !listRef.field && bind.size === 0;
    let run = layout && (this.o.detectGalleries || named) && bind.size === 0 ? findRepeatRun(n, this.o) : null;
    // A layer named {Orders} is a list even when the design draws only one or two rows.
    if (!run && named && layout && !layout.wrap && !kids.some((k) => k.child.absolute)) run = dataRun(kids);
    if (named && !run) this.warn(`"${n.name}": a {Source} list needs auto layout and at least one row frame to become a gallery.`, n, 'Turn on auto layout for the list and keep each row as its own frame.');
    for (let i = 0; i < kids.length; i++) {
      if (run && i === run.start) {
        out.push(this.gallery(n, kids.slice(run.start, run.end), op));
        i = run.end - 1;
        continue;
      }
      const k = slackForHugText(kids, i, layout);
      const k2 = layout ? this.smartAutoChild(n, kids, k, layout) : k;
      const place: Placement = layout ? { kind: 'auto', parent: layout } : { kind: 'manual', x: k.x, y: k.y, pw: n.width, ph: n.height };
      const c = this.node(k2, place, op, bind);
      if (c) out.push(c);
    }
    return out;
  }

  // ----- placement and shared styling -----

  private place(p: Record<string, string>, n: IRNode, place: Placement) {
    p.Width = num(n.width);
    p.Height = num(n.height);
    if (place.kind === 'manual') {
      [p.X, p.Width] = this.axis(n, 'h', place.x, n.width, place.pw);
      [p.Y, p.Height] = this.axis(n, 'v', place.y, n.height, place.ph);
    } else if (place.kind === 'root') {
      p.X = '0';
      p.Y = '0';
      if (this.responsive && isScreenLike(n)) {
        p.Width = 'Parent.Width';
        p.Height = 'Parent.Height';
      }
    } else {
      p.LayoutMinWidth = '0';
      p.LayoutMinHeight = '0';
      p.FillPortions = n.child.grow > 0 ? num(n.child.grow) : '0';
      p.AlignInContainer = n.child.stretch ? 'AlignInContainer.Stretch' : 'AlignInContainer.SetByContainer';
    }
  }

  private get responsive(): boolean {
    return (this.o.responsive ?? 'smart') !== 'off';
  }

  /** Position and size along one axis as Power Fx, following the layer's constraint. */
  private axis(n: IRNode, dir: 'h' | 'v', pos: number, size: number, parent?: number): [string, string] {
    if (!this.responsive || parent == null) return [num(pos), num(size)];
    let c = dir === 'h' ? n.constraints?.h ?? 'MIN' : n.constraints?.v ?? 'MIN';
    if (c === 'MIN' && (this.o.responsive ?? 'smart') === 'smart') c = guessConstraint(dir, pos, size, parent);
    const P = dir === 'h' ? 'Parent.Width' : 'Parent.Height';
    const minus = (v: number) => (Math.abs(v) < 0.5 ? P : v < 0 ? `${P} + ${num(-v)}` : `${P} - ${num(v)}`);
    switch (c) {
      case 'MAX':
        return [minus(parent - pos), num(size)];
      case 'CENTER': {
        const d = pos - (parent - size) / 2;
        const off = Math.abs(d) < 0.5 ? '' : d < 0 ? ` - ${num(-d)}` : ` + ${num(d)}`;
        return [`(${P} - ${num(size)}) / 2${off}`, num(size)];
      }
      case 'STRETCH':
        return [num(pos), minus(parent - size)];
      case 'SCALE': {
        const r = (v: number) => String(Math.round((v / parent) * 10000) / 10000);
        return [pos ? `${P} * ${r(pos)}` : '0', `${P} * ${r(size)}`];
      }
      default:
        return [num(pos), num(size)];
    }
  }

  /** In 'smart' mode, makes auto layout children that fill the parent's width in the design fill it on any device. */
  private smartAutoChild(parent: IRNode, kids: IRNode[], k: IRNode, layout: AutoLayout): IRNode {
    if ((this.o.responsive ?? 'smart') !== 'smart' || k.child.absolute) return k;
    const pad = layout.padding;
    const innerW = parent.width - pad.left - pad.right;
    const innerH = parent.height - pad.top - pad.bottom;
    const hug = !!k.text && k.text.autoResize === 'WIDTH_AND_HEIGHT';
    let child = k.child;
    if (layout.mode === 'VERTICAL' && !child.stretch && !hug && Math.abs(k.width - innerW) <= 1) child = { ...child, stretch: true };
    if (layout.mode === 'HORIZONTAL' && !layout.wrap && child.grow === 0 && layout.primary !== 'SPACE_BETWEEN') {
      // a row of equal boxes that exactly fills the row: share the width
      const flow = kids.filter((c) => !c.child.absolute);
      const total = flow.reduce((s, c) => s + c.width, 0) + layout.gap * (flow.length - 1);
      const equal = flow.length > 1 && flow.every((c) => Math.abs(c.width - flow[0].width) <= 1 && !c.text && c.child.grow === 0);
      if (equal && Math.abs(total - innerW) <= 2) child = { ...child, grow: 1 };
    }
    return child === k.child ? k : { ...k, child };
  }

  /** The frame's solid fill as Power Fx, if it has one. */
  solidFillOf(n: IRNode): string | null {
    return this.solidFill(n, n.opacity);
  }

  private solidFill(n: IRNode, op: number): string | null {
    const bound = this.v(n, 'fill');
    if (bound) return bound;
    const fills = n.fills;
    if (fills.length === 0) return null;
    if (fills.length > 1) this.warn(`"${n.name}": several fills are stacked; only the top one was kept.`, n, 'Merge the fills into one color, or move the extra fill onto its own layer.');
    const top = fills[fills.length - 1];
    if (top.kind === 'solid') return rgba(top.color, op);
    if (top.kind === 'gradient') {
      this.warn(`"${n.name}": gradient fill on a container was approximated with its first color.`, n, 'Use a solid fill, or put the gradient on a rectangle inside the frame (it is exported as a picture).');
      return rgba(top.stops[0]?.color, op);
    }
    return null;
  }

  private border(p: Record<string, string>, n: IRNode, op: number) {
    const s = n.strokes.find((x): x is Extract<Paint, { kind: 'solid' }> => x.kind === 'solid');
    if (s && n.strokeWeight > 0) {
      p.BorderColor = this.v(n, 'stroke') ?? rgba(s.color, op);
      p.BorderThickness = this.v(n, 'strokeWeight') ?? num(n.strokeWeight);
      p.BorderStyle = n.strokeDashed ? 'BorderStyle.Dashed' : 'BorderStyle.Solid';
    } else {
      p.BorderThickness = '0';
      p.BorderStyle = 'BorderStyle.None';
    }
  }

  private radius(p: Record<string, string>, n: IRNode) {
    const max = Math.min(n.width, n.height) / 2;
    const [tl, tr, br, bl] = n.radii.map((r) => Math.min(r, max));
    p.RadiusTopLeft = this.v(n, 'radiusTL') ?? num(tl);
    p.RadiusTopRight = this.v(n, 'radiusTR') ?? num(tr);
    p.RadiusBottomRight = this.v(n, 'radiusBR') ?? num(br);
    p.RadiusBottomLeft = this.v(n, 'radiusBL') ?? num(bl);
  }

  private shadow(p: Record<string, string>, n: IRNode) {
    if (!n.shadow) {
      p.DropShadow = 'DropShadow.None';
      return;
    }
    p.DropShadow = shadowPreset(n.shadow.radius, n.shadow.color.a);
    this.warn(`"${n.name}": drop shadows map to the nearest of Power Apps' fixed shadow presets.`, n, 'Nothing to do; check the shadow strength in Studio.', 'info');
  }

  private textProps(p: Record<string, string>, s: TextStyle, op: number, n?: IRNode) {
    const fam = s.fontFamily.toLowerCase();
    const famVar = n && this.v(n, 'fontFamily');
    if (famVar) p.Font = famVar;
    else if (KNOWN_FONTS[fam]) p.Font = KNOWN_FONTS[fam];
    else {
      p.Font = fxString(s.fontFamily);
      this.warn(`Font "${s.fontFamily}" is not built into Power Apps; it shows only where the font is installed.`, n, 'Use a built-in font such as Segoe UI, Open Sans, Lato or Arial.');
    }
    p.FontWeight = fontWeight(s.fontWeight);
    const sizeVar = n && this.v(n, 'fontSize');
    p.Size = sizeVar ? `${sizeVar} * ${this.o.fontScale}` : num(s.fontSize * this.o.fontScale);
    p.Color = (n && this.v(n, 'textColor')) ?? rgba(s.color, op);
    if (s.italic) p.Italic = 'true';
    if (s.underline) p.Underline = 'true';
    if (s.strike) p.Strikethrough = 'true';
    if (s.letterSpacing && Math.abs(s.letterSpacing) > 0.2) this.warn('Letter spacing is not supported in Power Apps and was dropped.', n, 'Set letter spacing to 0 to see the real look.');
  }

  private zeroPadding(p: Record<string, string>) {
    p.PaddingTop = '0';
    p.PaddingBottom = '0';
    p.PaddingLeft = '0';
    p.PaddingRight = '0';
  }

  // ----- controls -----

  private label(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count('label');
    const t = n.text!;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Text = bind.get(n.id) ?? this.v(n, 'characters') ?? fxString(applyCase(t.characters, t.style.textCase));
    this.textProps(p, t.style, op, n);
    p.Align = { LEFT: 'Align.Left', CENTER: 'Align.Center', RIGHT: 'Align.Right', JUSTIFIED: 'Align.Justify' }[t.alignH];
    p.VerticalAlign = { TOP: 'VerticalAlign.Top', CENTER: 'VerticalAlign.Middle', BOTTOM: 'VerticalAlign.Bottom' }[t.alignV];
    if (t.style.lineHeightPx) p.LineHeight = num(t.style.lineHeightPx / t.style.fontSize);
    if (t.autoResize === 'WIDTH_AND_HEIGHT' || t.autoResize === 'TRUNCATE') p.Wrap = 'false';
    // One line in the design: when the layout narrows, cut it short rather than wrap into a box
    // too short for a second line.
    const line = t.style.lineHeightPx || t.style.fontSize * 1.25;
    if (this.o.responsive !== 'off' && n.height < line * 1.6 && !t.characters.includes('\n')) p.Wrap = 'false';
    this.zeroPadding(p);
    return { name: this.makeName('lbl', n, 'Text'), control: CONTROL.label, props: p, children: [] };
  }

  private richText(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count('richtext');
    const t = n.text!;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const lh = t.style.lineHeightPx ? `line-height:${num(t.style.lineHeightPx)}px;` : '';
    const spans = t.segments
      .map((s) => {
        const st = s.style;
        const deco = [st.underline && 'underline', st.strike && 'line-through'].filter(Boolean).join(' ');
        const css =
          `font-family:${cssFontStack(st.fontFamily)};font-size:${num(st.fontSize)}px;font-weight:${st.fontWeight};` +
          `color:${cssColor(st.color, op)};` +
          (st.italic ? 'font-style:italic;' : '') +
          (deco ? `text-decoration:${deco};` : '') +
          (st.lineHeightPx ? `line-height:${num(st.lineHeightPx)}px;` : '');
        return `<span style='${css}'>${escHtml(applyCase(s.characters, st.textCase)).replace(/\n/g, '<br>')}</span>`;
      })
      .join('');
    const align = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[t.alignH];
    const html = `<div style='margin:0 0 -8px 0;height:${num(n.height)}px;overflow:hidden;text-align:${align};${lh}'>${spans}</div>`;
    p.HtmlText = bind.get(n.id) ?? `"${html.replace(/"/g, '""')}"`;
    this.zeroPadding(p);
    if (t.alignV !== 'TOP') this.warn(`"${n.name}": mixed-style text is top aligned in an HTML text control.`, n, 'Nothing to do, or split it into one text layer per style to keep the alignment.', 'info');
    return { name: this.makeName('htm', n, 'RichText'), control: CONTROL.html, props: p, children: [] };
  }

  private shape(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    const fill = bind.get(n.id + '#fill') ?? this.solidFill(n, op) ?? 'RGBA(0, 0, 0, 0)';
    const rounded = n.type === 'ELLIPSE' || n.radii.some((r) => r > 0);
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Fill = fill;
    this.border(p, n, op);
    if (!rounded && !n.shadow) {
      this.count('rectangle');
      return { name: this.makeName('rec', n, 'Shape'), control: CONTROL.rect, props: p, children: [] };
    }
    // Rectangle cannot round its corners, an empty container can.
    this.count('shape');
    if (n.type === 'ELLIPSE') n = { ...n, radii: [n.width, n.width, n.width, n.width] };
    this.radius(p, n);
    this.shadow(p, n);
    return { name: this.makeName(n.type === 'ELLIPSE' ? 'cir' : 'shp', n, 'Shape'), control: CONTROL.container, variant: 'ManualLayout', props: p, children: [] };
  }

  private line(n: IRNode, place: Placement, op: number): Control {
    this.count('line');
    const s = n.strokes.find((x) => x.kind === 'solid') as Extract<Paint, { kind: 'solid' }> | undefined;
    const w = Math.max(n.strokeWeight, 1);
    const vertical = Math.abs(Math.abs(n.rotation) - 90) < 0.5 || (n.width < 0.5 && n.height > 0);
    const ln: IRNode = vertical ? { ...n, width: w, height: Math.max(n.height, n.width) } : { ...n, width: Math.max(n.width, n.height), height: w };
    const p: Record<string, string> = {};
    this.place(p, ln, place);
    p.Fill = rgba(s?.color ?? null, op);
    p.BorderThickness = '0';
    return { name: this.makeName('lin', n, 'Divider'), control: CONTROL.rect, props: p, children: [] };
  }

  private imageProps(p: Record<string, string>, n: IRNode, src: string | undefined, position: string) {
    if (src) p.Image = this.img(src, n.name);
    else {
      p.Image = 'SampleImage';
      this.warn(`"${n.name}": the image could not be exported, so a sample image stands in.`, n, 'Check that the image shows in Figma, then convert again.');
    }
    p.ImagePosition = position;
    p.Fill = 'RGBA(0, 0, 0, 0)';
  }

  private imageFill(n: IRNode, place: Placement, op: number, bind?: Bindings): Control {
    this.count('image');
    const f = n.fills.find((x): x is Extract<Paint, { kind: 'image' }> => x.kind === 'image')!;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const pos = { FILL: 'ImagePosition.Fill', CROP: 'ImagePosition.Fill', FIT: 'ImagePosition.Fit', TILE: 'ImagePosition.Tile', STRETCH: 'ImagePosition.Stretch' }[f.scaleMode];
    this.imageProps(p, n, this.assets.imageFills.get(f.ref), pos);
    const bound = bind?.get(n.id);
    if (bound) p.Image = bound;
    if (f.scaleMode === 'CROP') this.warn(`"${n.name}": cropped image fills are shown as Fill; adjust the crop in Power Apps if needed.`, n, 'Set the image fill to Fill or Fit, or export the cropped picture as its own image.');
    this.border(p, n, op);
    this.radius(p, n);
    if (op < 0.99) this.warn(`"${n.name}": image opacity is not supported and was ignored.`, n, 'Set the layer to 100% opacity, or bake the fade into the picture.');
    return { name: this.makeName('img', n, 'Image'), control: CONTROL.image, props: p, children: [] };
  }

  private vector(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count('vector');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const bound = bind.get(n.id);
    if (bound) {
      p.Image = bound;
      p.ImagePosition = 'ImagePosition.Fit';
      p.Fill = 'RGBA(0, 0, 0, 0)';
    } else this.imageProps(p, n, this.assets.nodes.get(n.id), 'ImagePosition.Fit');
    p.BorderThickness = '0';
    this.zeroPadding(p);
    return { name: this.makeName(isContainer(n) ? 'ico' : 'vec', n, 'Graphic'), control: CONTROL.image, props: p, children: [] };
  }

  private backgroundImage(n: IRNode, op: number): Control | null {
    const f = n.fills.find((x): x is Extract<Paint, { kind: 'image' }> => x.kind === 'image');
    if (!f) return null;
    return this.imageFill({ ...n, name: n.name + ' background', x: 0, y: 0, strokes: [], fills: [f], radii: n.radii }, { kind: 'manual', x: 0, y: 0 }, op);
  }

  private container(n: IRNode, place: Placement, op: number, bind: Bindings, forcedName?: string): Control {
    this.count('container');
    const kids = n.children.filter((c) => this.o.includeHidden || c.visible);
    const hasAbsolute = kids.some((k) => k.child.absolute);
    const auto = this.o.preserveAutoLayout && n.layout != null && !hasAbsolute ? n.layout : null;
    if (n.layout && hasAbsolute && this.o.preserveAutoLayout)
      this.warn(`"${n.name}": auto layout with absolutely positioned children was converted to fixed positions.`, n, 'Fine if intended; otherwise turn off Absolute position on those children.', 'info');
    if (n.layout?.counter === 'BASELINE') this.warn(`"${n.name}": baseline alignment is not available; items are top aligned.`, n, 'Align the items to Top or Center.');

    const p: Record<string, string> = {};
    this.place(p, n, place);
    const fill = this.solidFill(n, op);
    p.Fill = bind.get(n.id + '#fill') ?? fill ?? 'RGBA(0, 0, 0, 0)';
    this.border(p, n, op);
    this.radius(p, n);
    this.shadow(p, n);
    if (!n.clips && n.type !== 'GROUP' && kids.some((k) => k.x < 0 || k.y < 0 || k.x + k.width > n.width + 0.5 || k.y + k.height > n.height + 0.5))
      this.warn(`"${n.name}": content overflows its frame; Power Apps containers always clip.`, n, 'Turn on Clip content to preview the Power Apps result, or make the frame big enough.');

    let variant = 'ManualLayout';
    if (auto) {
      variant = 'AutoLayout';
      p.LayoutDirection = auto.mode === 'HORIZONTAL' ? 'LayoutDirection.Horizontal' : 'LayoutDirection.Vertical';
      p.LayoutGap = auto.primary === 'SPACE_BETWEEN' ? '0' : this.v(n, 'gap') ?? num(auto.gap);
      p.PaddingTop = this.v(n, 'paddingTop') ?? num(auto.padding.top);
      p.PaddingRight = this.v(n, 'paddingRight') ?? num(auto.padding.right);
      p.PaddingBottom = this.v(n, 'paddingBottom') ?? num(auto.padding.bottom);
      p.PaddingLeft = this.v(n, 'paddingLeft') ?? num(auto.padding.left);
      p.LayoutJustifyContent = {
        MIN: 'LayoutJustifyContent.Start',
        CENTER: 'LayoutJustifyContent.Center',
        MAX: 'LayoutJustifyContent.End',
        SPACE_BETWEEN: 'LayoutJustifyContent.SpaceBetween',
      }[auto.primary];
      p.LayoutAlignItems = {
        MIN: 'LayoutAlignItems.Start',
        CENTER: 'LayoutAlignItems.Center',
        MAX: 'LayoutAlignItems.End',
        BASELINE: 'LayoutAlignItems.Start',
      }[auto.counter];
      if (auto.wrap) p.LayoutWrap = 'true';
      // A screen-sized column scrolls when the device is shorter than the design.
      if (place.kind === 'root' && auto.mode === 'VERTICAL' && this.responsive && isScreenLike(n)) p.LayoutOverflowY = 'LayoutOverflow.Scroll';
    }

    const children = this.children(n, auto, op, bind);
    const self: Control = {
      name: forcedName ? this.makeName('', null, forcedName) : this.makeName('con', n, 'Container'),
      control: CONTROL.container,
      variant,
      props: p,
      children,
    };

    const bgFill = n.fills.find((x) => x.kind === 'image');
    if (bgFill && !auto) self.children.unshift(this.backgroundImage(n, op)!);
    if (bgFill && auto) {
      // An AutoLayout container cannot hold a background picture; stack it in a fixed wrapper.
      return this.wrap(n, place, [this.backgroundImage(n, op)!, this.reposition(self)]);
    }
    return self;
  }

  /** A ManualLayout container with the node's box that stacks several full-size layers. */
  private wrap(n: IRNode, place: Placement, layers: Control[]): Control {
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Fill = 'RGBA(0, 0, 0, 0)';
    p.BorderThickness = '0';
    p.BorderStyle = 'BorderStyle.None';
    p.DropShadow = 'DropShadow.None';
    p.RadiusTopLeft = p.RadiusTopRight = p.RadiusBottomLeft = p.RadiusBottomRight = '0';
    return { name: this.makeName('grp', n, 'Group'), control: CONTROL.container, variant: 'ManualLayout', props: p, children: layers };
  }

  /** Moves a control to 0,0 of a wrapper, dropping auto layout child properties. */
  private reposition(c: Control): Control {
    for (const k of ['LayoutMinWidth', 'LayoutMinHeight', 'FillPortions', 'AlignInContainer']) delete c.props[k];
    c.props.X = '0';
    c.props.Y = '0';
    c.props.Width = 'Parent.Width';
    c.props.Height = 'Parent.Height';
    return c;
  }

  private overlayButton(n: IRNode, radiusFrom: Control): Control {
    const p: Record<string, string> = {
      X: '0',
      Y: '0',
      Width: 'Parent.Width',
      Height: 'Parent.Height',
      Text: '""',
      Fill: 'RGBA(0, 0, 0, 0)',
      HoverFill: 'RGBA(0, 0, 0, 0.04)',
      PressedFill: 'RGBA(0, 0, 0, 0.08)',
      BorderStyle: 'BorderStyle.None',
      BorderThickness: '0',
      FocusedBorderThickness: '0',
    };
    for (const k of ['RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomLeft', 'RadiusBottomRight'])
      if (radiusFrom.props[k]) p[k] = radiusFrom.props[k];
    return { name: this.makeName('btn', n, 'Button'), control: CONTROL.button, props: p, children: [] };
  }

  private button(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    const t = textDescendants(n)[0];
    const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && d.type !== 'TEXT' && classify(d, this.o) !== 'skip');
    const hasExtras = others.some((d) => !(d.type === 'RECTANGLE' && d.width >= n.width - 1 && d.height >= n.height - 1));
    if (hasExtras) {
      // Icon + text buttons: draw the design exactly, then lay a transparent button on top.
      this.count('button');
      const visual = this.container(n, { kind: 'manual', x: 0, y: 0 }, op, bind);
      this.reposition(visual);
      return this.wrap(n, place, [visual, this.overlayButton(n, visual)]);
    }
    this.count('button');
    const s = t.text!.style;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Text = bind.get(t.id) ?? this.v(t, 'characters') ?? fxString(applyCase(t.text!.characters, s.textCase));
    this.textProps(p, s, op, t);
    // Background may live on the frame itself or on a full-size rectangle inside it.
    const bgRect = descendants(n).find((d) => d.type === 'RECTANGLE' && d.width >= n.width - 1 && d.height >= n.height - 1);
    const bgNode = n.fills.length || !bgRect ? n : { ...n, fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii };
    p.Fill = this.solidFill(bgNode, op) ?? 'RGBA(0, 0, 0, 0)';
    this.border(p, bgNode, op);
    this.radius(p, bgNode);
    const tx = this.offsetIn(n, t);
    const textCenter = tx.x + t.width / 2;
    const centered = Math.abs(textCenter - n.width / 2) <= 3 || t.text!.alignH === 'CENTER' && Math.abs(t.width - n.width) < 2;
    if (centered) {
      p.Align = 'Align.Center';
      p.PaddingLeft = '0';
      p.PaddingRight = '0';
    } else if (tx.x + t.width / 2 < n.width / 2) {
      p.Align = 'Align.Left';
      p.PaddingLeft = num(tx.x);
      p.PaddingRight = '0';
    } else {
      p.Align = 'Align.Right';
      p.PaddingLeft = '0';
      p.PaddingRight = num(n.width - tx.x - t.width);
    }
    p.PaddingTop = '0';
    p.PaddingBottom = '0';
    p.VerticalAlign = 'VerticalAlign.Middle';
    p.HoverFill = 'ColorFade(Self.Fill, -10%)';
    p.PressedFill = 'ColorFade(Self.Fill, -20%)';
    p.HoverColor = 'Self.Color';
    p.PressedColor = 'Self.Color';
    p.HoverBorderColor = 'Self.BorderColor';
    p.PressedBorderColor = 'Self.BorderColor';
    p.FocusedBorderThickness = p.BorderThickness;
    if (n.shadow) this.warn(`"${n.name}": buttons cannot have drop shadows in Power Apps; the shadow was dropped.`, n, 'Remove the shadow, or put the button in a frame that has the shadow.');
    return { name: this.makeName('btn', n, 'Button'), control: CONTROL.button, props: p, children: [] };
  }

  /** Position of a descendant relative to an ancestor. */
  private offsetIn(ancestor: IRNode, target: IRNode): { x: number; y: number } {
    const path: IRNode[] = [];
    const find = (n: IRNode): boolean => {
      if (n === target) return true;
      for (const c of n.children) if (find(c)) { path.push(c); return true; }
      return false;
    };
    find(ancestor);
    return path.reduce((acc, n) => ({ x: acc.x + n.x, y: acc.y + n.y }), { x: 0, y: 0 });
  }

  private input(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count('input');
    const texts = textDescendants(n);
    const t = texts[0];
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const bgRect = descendants(n).find((d) => d.type === 'RECTANGLE' && d.width >= n.width - 1 && d.height >= n.height - 1);
    const bgNode = n.fills.length || n.strokes.length || !bgRect ? n : { ...n, fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii };
    p.Fill = this.solidFill(bgNode, op) ?? 'RGBA(255, 255, 255, 1)';
    this.border(p, bgNode, op);
    this.radius(p, bgNode);
    p.FocusedBorderColor = 'Self.BorderColor';
    p.FocusedBorderThickness = 'Self.BorderThickness';
    p.HoverBorderColor = 'Self.BorderColor';
    p.Default = '""';
    if (t) {
      p.HintText = bind.get(t.id) ?? this.v(t, 'characters') ?? fxString(t.text!.characters);
      this.textProps(p, t.text!.style, op, t);
      // The design shows placeholder text; typed text should read darker than the hint.
      p.Color = `ColorFade(${rgba(t.text!.style.color, op)}, -55%)`;
      p.PaddingLeft = num(this.offsetIn(n, t).x);
    } else p.PaddingLeft = '12';
    p.PaddingRight = '8';
    p.PaddingTop = '0';
    p.PaddingBottom = '0';
    if (/password/i.test(n.name)) p.Mode = 'TextMode.Password';
    const input: Control = { name: this.makeName('txt', n, 'Input'), control: CONTROL.input, props: p, children: [] };

    // Icons inside the field (search glass, eye, chevron) are drawn over the input.
    const icons = descendants(n).filter((d) => classify(d, this.o) === 'vector' && !descendants(n).some((a) => a !== d && classify(a, this.o) === 'vector' && descendants(a).includes(d)));
    if (icons.length === 0) return input;
    const layers: Control[] = [this.reposition(input)];
    for (const ic of icons) {
      const off = this.offsetIn(n, ic);
      layers.push(this.vector(ic, { kind: 'manual', x: off.x, y: off.y }, op * ic.opacity, bind));
    }
    return this.wrap(n, place, layers);
  }

  private formControl(role: Role, n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count(role);
    const t = textDescendants(n)[0];
    const p: Record<string, string> = {};
    this.place(p, n, place);
    if (t && role !== 'toggle') this.textProps(p, t.text!.style, op, t);
    const fill = this.solidFill(n, op);
    if (role === 'dropdown') {
      const txt = t ? t.text!.characters : 'Option 1';
      p.Items = `[${fxString(txt)}]`;
      if (fill) p.Fill = fill;
      this.border(p, n, op);
      return { name: this.makeName('drp', n, 'Dropdown'), control: CONTROL.dropdown, props: p, children: [] };
    }
    if (role === 'datepicker') {
      if (fill) p.Fill = fill;
      this.border(p, n, op);
      return { name: this.makeName('dte', n, 'DatePicker'), control: CONTROL.datepicker, props: p, children: [] };
    }
    if (role === 'checkbox') {
      p.Text = t ? bind.get(t.id) ?? fxString(t.text!.characters) : '""';
      this.zeroPadding(p);
      return { name: this.makeName('chk', n, 'Checkbox'), control: CONTROL.checkbox, props: p, children: [] };
    }
    // toggle
    const track = [n, ...descendants(n)].find((d) => d.fills.some((f) => f.kind === 'solid') && d.radii.some((r) => r >= d.height / 2 - 1));
    if (track) p.TrueFill = this.solidFill(track, op) ?? 'RGBA(0, 120, 212, 1)';
    p.ShowLabel = 'false';
    if (toggleIsOn(n)) p.Default = 'true';
    const theme = this.o.variables?.theme;
    if (theme && /theme|dark|light|appearance/i.test(`${stripDataName(n.name)} ${n.componentName ?? ''}`)) {
      // A "Dark mode" switch flips every themed color while the app runs.
      const on = theme.dark ?? theme.modes.find((m) => m !== theme.initial) ?? theme.initial;
      const off = on === theme.initial ? theme.modes.find((m) => m !== on) ?? on : theme.initial;
      p.Default = `${theme.variable} = ${fxString(on)}`;
      p.OnChange = `Set(${theme.variable}, If(Self.Value, ${fxString(on)}, ${fxString(off)}))`;
      this.count('themeToggle');
    }
    return { name: this.makeName('tgl', n, 'Toggle'), control: CONTROL.toggle, props: p, children: [] };
  }

  // ----- galleries -----

  /** Per-row colors: point the control drawn for each varying layer (or, when the layer was
   *  folded into a parent control such as a button's label, that parent) at its Items column. */
  private bindRowStyles(item: Control, template: IRNode, fields: { name: string; kind: string; id: string }[]) {
    if (!fields.length) return;
    const controlOf = new Map<string, Control>();
    const walkC = (c: Control) => {
      const id = this.sources[c.name];
      if (id && !controlOf.has(id)) controlOf.set(id, c);
      c.children.forEach(walkC);
    };
    walkC(item);
    const parentOf = new Map<string, IRNode>();
    const walkN = (n: IRNode) => n.children.forEach((k) => { parentOf.set(k.id, n); walkN(k); });
    walkN(template);
    for (const f of fields) {
      let id: string | undefined = f.id;
      while (id && !controlOf.has(id)) id = parentOf.get(id)?.id;
      const c = id ? controlOf.get(id) : undefined;
      if (!c) continue;
      const prop = f.kind === 'color' ? 'Color' : 'Fill';
      if (f.kind === 'fill' && id !== f.id) continue; // a child's fill is not the parent's
      if (prop in c.props && !c.props[prop].startsWith('ThisItem.')) c.props[prop] = `ThisItem.${f.name}`;
    }
  }

  private gallery(parent: IRNode, items: IRNode[], op: number): Control {
    this.count('gallery');
    const layout = parent.layout!;
    const vertical = layout.mode === 'VERTICAL';
    const template = items[0];

    // Collect the leaves that differ between items; they become Items columns.
    const flat = (n: IRNode): IRNode[] => [n, ...descendants(n)];
    const per = items.map(flat);
    const tFlat = per[0];
    const fields: { name: string; kind: 'text' | 'image' | 'imagefill' | 'fill' | 'color'; idx: number }[] = [];
    const used = new Set<string>();
    // {Orders} on the list or its row, {Orders.Title} on the layers inside.
    const listRef = parseDataName(parent.name) ?? parseDataName(template.name);
    const sources = new Set<string>();
    const named = new Set<number>();
    tFlat.forEach((node, idx) => {
      const ref = parseDataName(node.name);
      if (!ref?.field || idx === 0) return;
      // Layers inside a picture or icon are drawn as part of it.
      if (tFlat.some((a, j) => named.has(j) && descendants(a).includes(node))) return;
      const role = classify(node, this.o);
      const kind = node.type === 'TEXT' ? 'text' : role === 'vector' ? 'image' : role === 'image' ? 'imagefill' : 'fill';
      let name = ref.field;
      for (let i = 2; used.has(name.toLowerCase()); i++) name = ref.field + i;
      used.add(name.toLowerCase());
      fields.push({ name, kind, idx });
      named.add(idx);
      sources.add(ref.source);
    });
    const source = listRef?.source ?? [...sources][0] ?? null;
    if (sources.size > 1 || (listRef && sources.size && !sources.has(listRef.source)))
      this.warn(`"${parent.name}": its rows name fields of several sources (${[...new Set([listRef?.source, ...sources].filter(Boolean))].join(', ')}); the gallery lists ${source}, so look the others up (LookUp) in Power Apps.`, parent, 'Name every field in a row after the same source.');
    const fieldName = (n: IRNode, fb: string) => {
      let b = (GENERIC.test(n.name) ? fb : n.name).replace(/[^A-Za-z0-9]/g, '') || fb;
      if (/^[0-9]/.test(b)) b = 'F' + b;
      let name = b;
      let i = 2;
      while (used.has(name.toLowerCase())) name = b + i++;
      used.add(name.toLowerCase());
      return name;
    };
    tFlat.forEach((node, idx) => {
      const own = named.has(idx) ? fields.find((f) => f.idx === idx) : undefined;
      if ((own && node.type !== 'TEXT') || tFlat.some((a, j) => named.has(j) && a !== node && descendants(a).includes(node))) return;
      if (node.type === 'TEXT') {
        let base: string | null = own?.name ?? null;
        const once = () => (base ??= fieldName(node, 'Text'));
        const vals = per.map((f) => f[idx]?.text?.characters ?? '');
        if (!own && new Set(vals).size > 1) fields.push({ name: once(), kind: 'text', idx });
        // Text color that changes per row (status pills, red/green deltas)
        const colors = per.map((f) => rgba(f[idx]?.text?.style.color, op));
        if (new Set(colors).size > 1) fields.push({ name: once() + 'Color', kind: 'color', idx });
      } else if (classify(node, this.o) !== 'vector') {
        const vals = per.map((f) => (f[idx] ? this.solidFill(f[idx], op) ?? 'RGBA(0, 0, 0, 0)' : ''));
        if (new Set(vals).size > 1) fields.push({ name: fieldName(node, 'Item') + 'Fill', kind: 'fill', idx });
      }
      if (classify(node, this.o) === 'vector') {
        const vals = per.map((f) => this.assets.nodes.get(f[idx]?.id) ?? '');
        if (new Set(vals).size > 1) fields.push({ name: fieldName(node, 'Icon'), kind: 'image', idx });
      }
    });

    const bind: Bindings = new Map();
    for (const f of fields) if (f.kind !== 'color') bind.set(tFlat[f.idx].id + (f.kind === 'fill' ? '#fill' : ''), `ThisItem.${fxIdent(f.name)}`);
    if (bind.size === 0) bind.set('__gallery__', 'true'); // prevents nested gallery detection

    const rows = per.map((f) => {
      const cols = fields.map((fd) => {
        const node = f[fd.idx];
        const imgRef = (node?.fills.find((x) => x.kind === 'image') as Extract<Paint, { kind: 'image' }> | undefined)?.ref;
        const v = !node
          ? '""'
          : fd.kind === 'text'
            ? fxString(applyCase(node.text!.characters, node.text!.style.textCase))
            : fd.kind === 'fill'
              ? this.solidFill(node, op) ?? 'RGBA(0, 0, 0, 0)'
              : fd.kind === 'color'
                ? rgba(node.text!.style.color, op)
              : fd.kind === 'imagefill'
                ? this.img((imgRef && this.assets.imageFills.get(imgRef)) ?? '', node.name)
                : this.img(this.assets.nodes.get(node.id) ?? '', node.name);
        return `${fxIdent(fd.name)}: ${v}`;
      });
      return `{${cols.length ? ' ' + cols.join(', ') + ' ' : ' Index: 0 '}}`;
    });
    let itemsFx = `Table(\n${rows.map((r) => '  ' + r).join(',\n')}\n)`;
    if (source) itemsFx = `${fxComment(`Sample rows from Figma. For live data replace this with ${fxIdent(source)}`)}\n${itemsFx}`;

    const span = vertical
      ? items.reduce((s, i) => s + i.height, 0) + layout.gap * (items.length - 1)
      : items.reduce((s, i) => s + i.width, 0) + layout.gap * (items.length - 1);
    const cross = Math.max(...items.map((i) => (vertical ? i.width : i.height)));
    const box: IRNode = { ...template, width: vertical ? cross : span, height: vertical ? span : cross, child: { ...template.child, grow: 0 } };

    const p: Record<string, string> = {};
    this.place(p, box, { kind: 'auto', parent: layout });
    p.Items = itemsFx;
    p.TemplateSize = num((vertical ? template.height : template.width) + layout.gap);
    p.TemplatePadding = '0';
    p.ShowScrollbar = 'false';
    p.ShowNavigation = 'false';
    p.Fill = 'RGBA(0, 0, 0, 0)';
    p.BorderThickness = '0';

    const item = this.node(template, { kind: 'manual', x: 0, y: 0 }, op, bind);
    if (item) this.bindRowStyles(item, template, fields.filter((f) => f.kind === 'color' || f.kind === 'fill').map((f) => ({ ...f, id: tFlat[f.idx].id })));
    if (item && template.child.stretch) {
      if (vertical) item.props.Width = 'Parent.TemplateWidth';
      else item.props.Height = 'Parent.TemplateHeight';
    }
    if (this.o.responsive !== 'off' && item) {
      const pad = layout.padding;
      const innerW = parent.width - pad.left - pad.right;
      if (vertical && cross >= innerW - 1) {
        // A full-width list: the gallery and its rows follow the container's width.
        p.AlignInContainer = 'AlignInContainer.Stretch';
        item.props.Width = 'Parent.TemplateWidth';
      } else if (!vertical && span >= innerW - 1 && items.length > 1) {
        // A row of cards that fills its container: the cards share whatever width there is.
        p.FillPortions = '1';
        p.LayoutMinWidth = '0';
        p.TemplateSize = `(Self.Width + ${num(layout.gap)}) / ${items.length}`;
        item.props.Width = `Parent.TemplateWidth - ${num(layout.gap)}`;
      }
    }
    const galName = this.makeName('gal', parent, 'List');
    const cols = fields.map((f) => f.name).join(', ');
    this.data.push({
      control: galName,
      property: 'Items',
      source,
      field: null,
      todo: source
        ? `Set Items to ${fxIdent(source)}${cols ? ` (the rows show ${cols})` : ''}.`
        : `Set Items to your data source${cols ? ` and rename the columns ${cols} in the row controls to its fields` : ''}. Name the list {Source} in Figma to skip this.`,
    });
    if (source) this.warn(`Data: ${galName} shows sample rows; set its Items to ${fxIdent(source)} for live data.`, parent, undefined, 'info');
    return {
      name: galName,
      control: CONTROL.gallery,
      variant: vertical ? 'Vertical' : 'Horizontal',
      props: p,
      children: item ? [item] : [],
    };
  }
}

/** Rows of a list named {Source}: the longest run of same-structure row frames, even a single one. */
function dataRun(kids: IRNode[]): { start: number; end: number } | null {
  let best: { start: number; end: number } | null = null;
  let i = 0;
  while (i < kids.length) {
    const sig = signature(kids[i]);
    let j = i + 1;
    while (j < kids.length && signature(kids[j]) === sig) j++;
    if (isContainer(kids[i]) && (!best || j - i > best.end - best.start)) best = { start: i, end: j };
    i = j;
  }
  return best;
}

/** CSS font stack with a Segoe UI fallback, since Studio may not have the design font. */
function cssFontStack(family: string): string {
  const f = family.replace(/['"]/g, '').trim();
  return /^segoe ui$/i.test(f) ? 'Segoe UI,sans-serif' : `${f},Segoe UI,sans-serif`;
}

/** Whether a toggle is drawn in its "on" state: variant name first, then knob position. */
/** Power Apps shadow presets with the blur and opacity they draw (Fluent depth values; the
 *  fidelity tests' preview uses the same numbers). Figma shadows map to the one that looks the
 *  most alike, judged by blur times opacity, since a large faint shadow reads as a light one. */
export const SHADOW_PRESETS: [string, number, number][] = [
  ['Light', 3.6, 0.13],
  ['Semilight', 7.2, 0.13],
  ['Regular', 14.4, 0.13],
  ['Semibold', 28.8, 0.18],
  ['Bold', 57.6, 0.22],
  ['ExtraBold', 80, 0.25],
];

export function shadowPreset(radius: number, alpha: number): string {
  const strength = Math.max(radius, 0.5) * Math.max(alpha, 0.01);
  let best = SHADOW_PRESETS[0];
  for (const pr of SHADOW_PRESETS) if (Math.abs(Math.log(pr[1] * pr[2] / strength)) < Math.abs(Math.log(best[1] * best[2] / strength))) best = pr;
  return 'DropShadow.' + best[0];
}

export function toggleIsOn(n: IRNode): boolean {
  const names = `${n.componentName ?? ''} ${n.name}`;
  const m = names.match(/\b(?:state|value|checked|on|selected|toggle|status)\s*=\s*(\w+)/i);
  if (m) {
    if (/^(on|true|yes|checked|selected|active|enabled)$/i.test(m[1])) return true;
    if (/^(off|false|no|unchecked|unselected|inactive|disabled|default)$/i.test(m[1])) return false;
  }
  // knob: the smallest round shape inside, narrower than the track
  let best: { cx: number; area: number } | null = null;
  const walk = (k: IRNode, ox: number, oy: number) => {
    for (const c of k.children) {
      const x = ox + c.x;
      const round = c.type === 'ELLIPSE' || c.radii.some((r) => r >= Math.min(c.width, c.height) / 2 - 1);
      if (round && c.width <= n.width * 0.65 && Math.abs(c.width - c.height) <= 2) {
        const area = c.width * c.height;
        if (!best || area < best.area) best = { cx: x + c.width / 2, area };
      }
      walk(c, x, oy + c.y);
    }
  };
  walk(n, 0, 0);
  return best !== null && (best as { cx: number }).cx > n.width / 2;
}

/**
 * Text that hugs its width in a space-between row is sized to Figma's font metrics, so any
 * font difference in Power Apps truncates it. Let it fill the free space instead; the last
 * child keeps its right edge by aligning right.
 */
function slackForHugText(kids: IRNode[], i: number, layout: AutoLayout | null): IRNode {
  const k = kids[i];
  if (!layout || layout.mode !== 'HORIZONTAL' || layout.primary !== 'SPACE_BETWEEN') return k;
  if (!k.text || k.text.autoResize !== 'WIDTH_AND_HEIGHT' || k.child.grow > 0 || k.child.absolute) return k;
  const flow = kids.filter((c) => !c.child.absolute);
  if (flow.some((c) => c.child.grow > 0)) return k;
  const pos = flow.indexOf(k);
  if (pos > 0 && pos < flow.length - 1) return k; // a middle child would move
  const alignH = pos === flow.length - 1 && flow.length > 1 ? 'RIGHT' : k.text.alignH;
  return { ...k, child: { ...k.child, grow: 1 }, text: { ...k.text, alignH } };
}

/** A frame big enough to be a screen (not a card or a button), so it should fill the device. */
export function isScreenLike(n: { width: number; height: number }): boolean {
  return n.width >= 320 && n.height >= 480;
}

/** For layers left at Figma's default left/top constraint, guesses how they should follow the device. */
export function guessConstraint(dir: 'h' | 'v', pos: number, size: number, parent: number): Constraint {
  const start = pos;
  const end = parent - pos - size;
  if (size >= parent - 1 && Math.abs(pos) < 1) return 'STRETCH';
  if (dir === 'h') {
    if (Math.abs(start - end) <= 2) return size >= parent * 0.5 ? 'STRETCH' : 'CENTER';
    // Wide content (a card row beside a sidebar) grows with the window, whatever its margins.
    if (size >= parent * 0.5 && end <= parent * 0.15) return 'STRETCH';
    if (end < start && end <= parent * 0.15) return 'MAX';
    return 'MIN';
  }
  if (end <= parent * 0.12 && start >= parent * 0.5 && size <= parent * 0.3) return 'MAX';
  return 'MIN';
}

// ---------- control names ----------

/** Words a layer name may repeat that the role prefix already says (btnPrimaryButton -> btnPrimary). */
const ROLE_WORDS: Record<string, string[]> = {
  btn: ['button', 'btn', 'cta'],
  txt: ['input', 'textinput', 'textfield', 'textbox', 'field', 'txt'],
  lbl: ['label', 'text', 'lbl'],
  htm: ['text', 'richtext', 'htm'],
  gal: ['list', 'gallery', 'gal'],
  con: ['container', 'frame', 'wrapper', 'con'],
  grp: ['group', 'grp'],
  img: ['image', 'img', 'photo', 'picture'],
  ico: ['icon', 'ico'],
  vec: ['vector', 'vec'],
  drp: ['dropdown', 'select', 'combobox', 'drp'],
  chk: ['checkbox', 'check', 'chk'],
  tgl: ['toggle', 'switch', 'tgl'],
  dte: ['datepicker', 'date', 'picker', 'dte'],
  rec: ['rectangle', 'rect', 'rec'],
  shp: ['shape', 'shp'],
  cir: ['circle', 'ellipse', 'cir'],
  lin: ['line', 'divider', 'separator', 'lin'],
};

/** Prefixes of controls people wire up; a generic layer name falls back to the control's own text. */
const TEXT_NAMED = new Set(['btn', 'txt', 'drp', 'chk', 'tgl', 'dte']);

/** Whether a layer name says nothing about the layer (Frame 12, Rectangle 3, Group). */
export const isGenericName = (name: string) => name.trim() === '' || GENERIC.test(name.trim());

function words(s: string): string[] {
  return s
    .normalize('NFKD')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase -> camel Case
    .replace(/\b\w+\s*=\s*/g, ' ') // variant syntax: "State=Default, Size=Large" -> "Default Large"
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
}

/** First words of the first text inside a layer: what a reader calls the control ("Sign in"). */
function textHint(n: IRNode): string {
  const t = n.type === 'TEXT' ? n : textDescendants(n)[0];
  return t?.text ? t.text.characters.split(/\s+/).slice(0, 3).join(' ') : '';
}

/**
 * Predictable control name: role prefix + PascalCase layer name, without the role words the
 * prefix already says. Generic layer names fall back to the control's text, then to `fallback`.
 * Not unique on its own: Converter.makeName adds a number when a name is taken.
 */
export function controlName(prefix: string, n: IRNode | null, fallback = ''): string {
  const drop = new Set(ROLE_WORDS[prefix] ?? []);
  const strip = (x: string) => words(x).filter((w) => !drop.has(w.toLowerCase()));
  let ws: string[] = [];
  if (n && !isGenericName(n.name)) ws = strip(n.name);
  else if (!n) ws = words(fallback);
  if (!ws.length && n && (n.type === 'TEXT' || TEXT_NAMED.has(prefix))) ws = strip(textHint(n));
  if (!ws.length) ws = words(fallback);
  // SHOUTED names read as words (SIGN IN -> SignIn); a short capital word in a normal name stays (OK, ID).
  const shouted = ws.join('') === ws.join('').toUpperCase();
  let pascal = ws
    .map((w) => ((shouted || w.length > 3) && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w))
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')
    .slice(0, 32);
  if (/^[0-9]/.test(pascal)) pascal = '_' + pascal;
  return prefix + (pascal || 'Item');
}
