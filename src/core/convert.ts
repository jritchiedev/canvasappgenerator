// Converts the IR tree of one Figma frame into a tree of Power Apps controls.

import { modernize } from './modern';
import type { Assets, AutoLayout, IRNode, Paint, RGBA, TextStyle, VarSlot, Constraint } from './ir';
import type { VariableTable } from './variables';
import { flowRunFx, type FlowUse, type FlowInputType } from './flows';
import { liftLogicTags, notifyFx, roleCondition, fieldValidFx, formatFx, SUBMIT_WORDS, type InputKind } from './logic';
import { classify, TAG_RE, findRepeatRun, isContainer, textDescendants, descendants, signature, iconName, iconColor, clockSeconds, type ClassifyOptions, type Role } from './classify';
import { buildContext, type DesignContext } from './context';
import { findSelectionGroups, stateLooksOf, lookOf, tintBetween, variantLabel, selectedRow, sid, pascal, type Look, type SelectionGroup } from './components';
import { findLink, listIdent, listName, propertyFx, searchColumn, displayFx, fieldColumn, pickFilterFx, canSort, type SpLinks, type SpLink } from './sharepoint';
import { readTable, type TableData } from './tables';
import { itemVar, fieldValueFx, fieldDefaultFx, patchColumn, saveFx, deleteFx, passItem, SAVE_RE, DELETE_RE, CANCEL_RE, NEW_RE, type FieldControl, formKind, dataCard, cardGrid, internalName, formSuccessFx, FORM_FAILURE_FX, FORM_CONTROL, FORM_VIEWER, type FormMode } from './forms';
import { parseDataName, stripDataName, fxIdent, fxComment, type DataBinding, type DataRef } from './databind';
import { applyAccessibility, contrastIssues } from './a11y';
import { dataUri } from './assets';
import { readColumnChart, readPieChart, type PieChart as PieChartData } from './charts';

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
  /** Frames, overlays and component variants converted together (see context.ts). Without it each
   *  frame is converted on its own: components only count instances in that frame, and prototype
   *  overlays become warnings. */
  context?: DesignContext | null;
  /** 'auto' (default): a Figma component used two or more times (or as tabs, or with clicks that
   *  switch its variant) becomes one Power Apps canvas component. Screen output only.
   *  'off': every instance is drawn with plain controls. */
  components?: 'auto' | 'off';
  /** 'classic' (default): Classic/* input controls. 'modern': Fluent (modern) controls where one exists. */
  controlSet?: 'classic' | 'modern';
  /** Icons named like a Power Apps icon ("Search", "ic_close") become the built-in Icon control, which
   *  can be recoloured and pressed, instead of a picture of the layer. Default off. */
  builtinIcons?: boolean;
  /** {Source} names linked to SharePoint lists: galleries read the list and {Source.Field} layers
   *  show its columns (see sharepoint.ts). */
  sharePoint?: SpLinks;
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
  /** For canvas component instances (control 'CanvasComponent'): the definition name. */
  componentName?: string;
  variant?: string;
  props: Record<string, string>; // formula without the leading '='
  children: Control[];
  /** What the control stands for when the classic one is only an approximation (a spinner drawn as a
   *  picture, a progress bar drawn as two boxes), so the modern pass can swap in the real control.
   *  Never written to YAML. */
  hint?: 'spinner' | 'progress' | 'attachments';
  /** With hint 'attachments': the design's words, for the empty attachments box. */
  hintText?: string;
  /** Written as IsLocked: true (Data Grid columns, form data cards). */
  locked?: boolean;
  /** Written as Layout: (Vertical for Edit and Display forms). */
  layout?: string;
  /** Written as MetadataKey: (the parts of a form's data card: FieldName, FieldValue...). */
  metadataKey?: string;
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
  /** Canvas component definitions the screen uses (shared definitions appear in each screen that uses them). */
  components?: ComponentDef[];
  /** Microsoft 365 groups that [role: …] layers are shown to (see logic.ts). */
  roles?: string[];
  /** Power Automate flows the screen's [flow] tags run. */
  flows?: FlowUse[];
}

export interface ComponentProp {
  name: string;
  dataType: 'Text' | 'Boolean' | 'Image' | 'Color' | 'Number';
  default: string;
  description?: string;
}

export interface ComponentDef {
  name: string;
  description: string;
  width: number;
  height: number;
  customProps: ComponentProp[];
  props: Record<string, string>;
  children: Control[];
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
  datepicker: 'Classic/DatePicker@2.6.0',
  combobox: 'Classic/ComboBox@2.4.0',
  radio: 'Classic/Radio@2.3.0',
  slider: 'Classic/Slider@2.1.0',
  rating: 'Rating@2.1.0',
  icon: 'Classic/Icon@2.5.0',
  timer: 'Timer@2.1.1',
  listbox: 'ListBox@2.2.0',
  richeditor: 'RichTextEditor@2.7.1',
  camera: 'Camera@2.4.0',
  barcode: 'BarcodeReader@1.0.25',
  pen: 'PenInput@2.3.0',
  addmedia: 'AddMedia@2.2.1',
  audio: 'Audio@2.3.1',
  video: 'Video@2.4.2',
  microphone: 'Microphone@2.2.0',
  pdf: 'PDFViewer@2.5.0',
  map: 'Map@1.8.27',
  address: 'AddressInput@1.3.21',
  columnchart: 'BarChart@2.4.0',
  piechart: 'PieChart@2.3.0',
  dataGrid: 'ModernDataGrid@1.8.0',
  gridColumn: 'ModernDataGridColumn@1.2.0',
};

export const CANVAS_COMPONENT = 'CanvasComponent';

const allNodes = (n: IRNode): IRNode[] => n.children.flatMap((c) => [c, ...allNodes(c)]);
/** Solid fill of a layer as Power Fx, or null when it has none. */
const lookFill = (n: IRNode): string | null => {
  const f = [...n.fills].reverse().find((p) => p.kind === 'solid') as Extract<Paint, { kind: 'solid' }> | undefined;
  return f ? rgba(f.color, n.opacity) : null;
};

/** Screen context variable naming the open overlay ("" when none). */
export const OVERLAY_VAR = 'locOverlay';

interface DefField {
  name: string;
  kind: 'text' | 'bool' | 'image' | 'fill' | 'color' | 'number';
  default: string;
  /** Instance id -> value as Power Fx. */
  values: Map<string, string>;
}

interface DefEntry {
  def: ComponentDef;
  fields: DefField[];
  /** Variant label -> design size, when there are several variants. */
  variants: Map<string, { width: number; height: number }>;
  defaultLabel: string;
  /** Variant label -> label a click switches to. */
  transitions: Map<string, string>;
}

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

/** A Figma gradient fill as an SVG picture of the layer's size (stretched to the control). */
export function gradientPicture(g: Extract<Paint, { kind: 'gradient' }>, w: number, h: number, op = 1): string {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const [a, b, c] = g.handles && g.handles.length >= 2 ? g.handles : [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 0 }];
  const stops = g.stops
    .map((s) => `<stop offset="${r(s.position)}" stop-color="rgb(${Math.round(s.color.r)},${Math.round(s.color.g)},${Math.round(s.color.b)})" stop-opacity="${r(s.color.a * op)}"/>`)
    .join('');
  const type = g.type ?? 'LINEAR';
  let def: string;
  if (type === 'LINEAR') {
    def = `<linearGradient id="g" gradientUnits="objectBoundingBox" x1="${r(a.x)}" y1="${r(a.y)}" x2="${r(b.x)}" y2="${r(b.y)}">${stops}</linearGradient>`;
  } else {
    // Radial, and the closest look for angular and diamond: an ellipse from the center handle
    // out to the other two handles.
    const c2 = c ?? { x: a.x - (b.y - a.y), y: a.y + (b.x - a.x) };
    const m = [b.x - a.x, b.y - a.y, c2.x - a.x, c2.y - a.y, a.x, a.y].map(r).join(' ');
    def = `<radialGradient id="g" gradientUnits="objectBoundingBox" cx="0" cy="0" r="1" gradientTransform="matrix(${m})">${stops}</radialGradient>`;
  }
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>${def}</defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`;
  const bytes = new Uint8Array(svg.length);
  for (let i = 0; i < svg.length; i++) bytes[i] = svg.charCodeAt(i);
  return dataUri(bytes, 'image/svg+xml');
}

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
  /** Roles decided from a layer's siblings rather than the layer alone (see sameKindAsSiblings). */
  private roleOverride = new Map<string, Role>();
  /** Drawn pies (by layer id) that become a pie chart control, with the data read from their legend. */
  private pieCharts = new Map<string, PieChartData>();
  private data: DataBinding[] = [];
  private linkedGalleries: { gallery: string; link: SpLink; fields: string[] }[] = [];
  /** Studio Edit and Display forms on this screen ("Order form {Orders}" frames). */
  private dataForms: { name: string; link: SpLink; mode: FormMode }[] = [];
  private ctx: DesignContext;
  /** > 0 while drawing a component definition: no nested components, overlays or screen variables there. */
  private inDef = 0;
  /** Actions that run before a layer's own prototype actions (select a tab, switch a variant). */
  private extraActions = new Map<string, string[]>();
  /** Layers whose "change to" click was turned into a variant switch. */
  private changeHandled = new Set<string>();
  private selection = new Map<string, SelectionGroup>();
  /** Overlay frame id -> name of its layer on the screen. */
  private overlayNames = new Map<string, string>();
  private usedDefs = new Set<string>();

  constructor(private assets: Assets, private o: ConvertOptions, usedNames?: Set<string>, private mediaPool?: Map<string, MediaFile>) {
    this.names = usedNames ?? new Set();
    if (mediaPool) this.media = mediaPool;
    this.ctx = o.context ?? buildContext([]);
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
    const parts: string[] = [...(this.extraActions.get(n.id) ?? [])];
    for (const r of n.reactions ?? []) {
      if (r.kind === 'back') parts.push('Back()');
      else if (r.kind === 'overlay') {
        const ov = this.ctx.overlays.get(r.targetId);
        if (!ov || this.inDef) {
          this.warn(`"${n.name}": its prototype opens an overlay${r.targetName ? ` ("${r.targetName}")` : ''} that was not found; add the popup in Power Apps.`, n, 'Include the overlay frame in the file (or the selection) you convert.');
          continue;
        }
        parts.push(`UpdateContext({${OVERLAY_VAR}: ${fxString(this.overlayName(r.targetId))}})`);
      } else if (r.kind === 'close') {
        if (this.inDef) continue;
        parts.push(`UpdateContext({${OVERLAY_VAR}: ""})`);
      } else if (r.kind === 'changeTo') {
        if (!this.changeHandled.has(n.id) && !this.selection.has(n.id))
          this.warn(`"${n.name}": its click switches the component to another variant; that only converts when the variant is in the converted frames or its component set.`, n, 'Convert the whole file, or include the component set.');
      } else if (r.kind === 'scrollTo') this.warn(`"${n.name}": "scroll to" prototype links are not converted.`, n, 'Use a gallery or a container with scrolling in Power Apps.', 'info');
      else if (r.kind === 'url') parts.push(`Launch(${fxString(r.url)})`);
      else if (r.kind === 'navigate') {
        if (!r.targetName && !this.o.screenNames?.has(r.targetId)) {
          this.warn(`"${n.name}": its prototype link points at a frame that was not found; the click does nothing.`, n, 'Link it to a frame in this file, or remove the interaction.');
          continue;
        }
        const target = this.o.screenNames?.get(r.targetId) ?? screenNameFor(r.targetName ?? '');
        parts.push(`Navigate(${target}, ScreenTransition.None)`);
        this.navTargets.add(target);
      }
    }
    return this.logicActions(n, parts);
  }

  // ----- app logic from layer-name tags (logic.ts) -----

  private dialogs: { name: string; message: string; actions: string; confirmText: string; fill: string; color: string }[] = [];
  private dialogFor = new Map<string, string>();
  private roles = new Set<string>();
  private flowCalls: { name: string; args: string[]; node: IRNode }[] = [];
  private flows: FlowUse[] = [];

  /** The click's actions with the layer's [notify] messages after them; behind a dialog when it has [confirm]. */
  private logicActions(n: IRNode, parts: string[]): string | null {
    const lg = n.logic;
    if (lg) {
      if (lg.flow && this.inDef) this.warn(`"${n.name}": [flow] inside a component is not converted; the click does not run the flow.`, n, 'Put the tag on the component instance on the screen instead.');
      else if (lg.flow) {
        parts.push(`__FLOW_${this.flowCalls.length}__`);
        this.flowCalls.push({ name: lg.flow.name, args: lg.flow.args ?? [], node: n });
        this.count('flow');
      }
      parts.push(...lg.notify.map(notifyFx));
      if (lg.confirm && this.inDef) this.warn(`"${n.name}": [confirm] inside a component is not converted; the click runs without asking.`, n, 'Put the tag on the component instance on the screen instead.', 'info');
      else if (lg.confirm) {
        if (!parts.length) {
          this.warn(`"${n.name}": [confirm] asks before a click that does nothing yet; the dialog's button only closes it.`, n, 'Add a prototype link or another tag ([notify], [flow]) for the dialog to run.', 'info');
        }
        let name = this.dialogFor.get(n.id);
        if (!name) {
          name = this.makeName('dlg', null, 'Confirm ' + n.name);
          this.dialogFor.set(n.id, name);
          const text = textDescendants(n)[0]?.text?.characters?.trim() ?? (n.type === 'TEXT' ? n.text?.characters?.trim() : '');
          const fill = lookFill(n);
          const solid = fill && !/, 0\)$/.test(fill) && !/RGBA\(25[0-5], 25[0-5], 25[0-5]/.test(fill) ? fill : 'RGBA(0, 120, 212, 1)';
          const color = n.type !== 'TEXT' && textDescendants(n)[0]?.text?.style.color && solid !== 'RGBA(0, 120, 212, 1)'
            ? rgba(textDescendants(n)[0].text!.style.color!, 1)
            : 'RGBA(255, 255, 255, 1)';
          this.dialogs.push({
            name,
            message: lg.confirm,
            actions: [`UpdateContext({${OVERLAY_VAR}: ""})`, ...parts].join('; '),
            confirmText: text && text.length <= 24 && !text.includes('\n') ? text : 'Confirm',
            fill: solid,
            color,
          });
        }
        this.count('confirm');
        return `UpdateContext({${OVERLAY_VAR}: ${fxString(name)}})`;
      }
    }
    return parts.length ? parts.join('; ') : null;
  }

  /** One full-screen layer per [confirm] dialog: a dimmed backdrop and a card with the question,
   *  Cancel and the confirm button (which closes the dialog, then runs the click). */
  private dialogLayers(): Control[] {
    const out: Control[] = [];
    const radius = (r: string) => ({ RadiusTopLeft: r, RadiusTopRight: r, RadiusBottomLeft: r, RadiusBottomRight: r });
    for (const d of this.dialogs) {
      const close = `UpdateContext({${OVERLAY_VAR}: ""})`;
      const lines = Math.max(1, Math.ceil(d.message.length / 44));
      const msgH = lines * 22 + 8;
      const cardH = 24 + msgH + 20 + 40 + 24;
      const backdrop: Control = {
        name: this.makeName('btn', null, d.name.replace(/^dlg/, '') + 'Backdrop'),
        control: CONTROL.button,
        props: {
          X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height', Text: '""',
          Fill: 'RGBA(0, 0, 0, 0.4)', HoverFill: 'Self.Fill', PressedFill: 'Self.Fill',
          BorderStyle: 'BorderStyle.None', BorderThickness: '0', FocusedBorderThickness: '0', TabIndex: '-1',
          ...radius('0'),
          OnSelect: close,
        },
        children: [],
      };
      const message: Control = {
        name: this.makeName('lbl', null, d.name.replace(/^dlg/, '') + 'Message'),
        control: CONTROL.label,
        props: {
          X: '24', Y: '24', Width: 'Parent.Width - 48', Height: String(msgH),
          Text: fxString(d.message), Size: '12', Color: 'RGBA(36, 36, 36, 1)', VerticalAlign: 'VerticalAlign.Top',
        },
        children: [],
      };
      const btn = (suffix: string, text: string, x: string, fill: string, color: string, border: string, onSelect: string): Control => ({
        name: this.makeName('btn', null, d.name.replace(/^dlg/, '') + suffix),
        control: CONTROL.button,
        props: {
          X: x, Y: 'Parent.Height - 64', Width: '120', Height: '40', Text: fxString(text), Size: '11',
          Fill: fill, Color: color, HoverFill: 'ColorFade(Self.Fill, -10%)', PressedFill: 'ColorFade(Self.Fill, -20%)',
          HoverColor: 'Self.Color', PressedColor: 'Self.Color',
          BorderColor: border, BorderThickness: '1', BorderStyle: 'BorderStyle.Solid', ...radius('4'),
          OnSelect: onSelect,
        },
        children: [],
      });
      const card: Control = {
        name: this.makeName('con', null, d.name.replace(/^dlg/, '') + 'Card'),
        control: CONTROL.container,
        variant: 'ManualLayout',
        props: {
          X: '(Parent.Width - Self.Width) / 2', Y: '(Parent.Height - Self.Height) / 2',
          Width: 'Min(400, Parent.Width - 32)', Height: String(cardH),
          Fill: 'RGBA(255, 255, 255, 1)', BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.Regular',
          ...radius('8'),
        },
        children: [
          message,
          btn('Cancel', 'Cancel', 'Parent.Width - 280', 'RGBA(255, 255, 255, 1)', 'RGBA(36, 36, 36, 1)', 'RGBA(209, 209, 209, 1)', close),
          btn('Confirm', d.confirmText, 'Parent.Width - 144', d.fill, d.color, d.fill, d.actions),
        ],
      };
      out.push({
        name: d.name,
        control: CONTROL.container,
        variant: 'ManualLayout',
        props: {
          X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height',
          Visible: `${OVERLAY_VAR} = ${fxString(d.name)}`,
          Fill: 'RGBA(0, 0, 0, 0)', BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.None',
          ...radius('0'),
        },
        children: [backdrop, card],
      });
    }
    return out;
  }

  /** [role: Group]: the layer shows only for members of the group. */
  private applyRoles(n: IRNode, c: Control) {
    const groups = n.logic?.roles ?? [];
    if (!groups.length) return;
    if (this.inDef) {
      this.warn(`"${n.name}": [role] inside a component is not converted; the layer shows to everyone.`, n, 'Put the tag on the component instance on the screen instead.');
      return;
    }
    groups.forEach((g) => this.roles.add(g));
    const cond = roleCondition(groups);
    c.props.Visible = c.props.Visible ? `(${c.props.Visible}) && (${cond})` : cond;
    this.count('role');
  }

  /** [required], [email], [number], [phone] fields: the screen's submit buttons stay disabled until
   *  they check out, and a field with a format gets a red border while its text does not fit. */
  /** [flow: Name (A, B)]: put `'Name'.Run(...)` in place of each click's marker, passing the values
   *  of the inputs named A and B (found by layer name anywhere on the screen). */
  private applyFlows(controls: Control[]) {
    if (!this.flowCalls.length) return;
    const modern = this.o.controlSet === 'modern';
    const KIND: Record<string, InputKind> = {
      [CONTROL.input]: 'input', [CONTROL.dropdown]: 'dropdown', [CONTROL.combobox]: 'combobox', [CONTROL.checkbox]: 'checkbox',
      [CONTROL.toggle]: 'toggle', [CONTROL.datepicker]: 'datepicker', [CONTROL.radio]: 'radio',
    };
    const all: Control[] = [];
    const walk = (cs: Control[]) => cs.forEach((c) => (all.push(c), c.control === CONTROL.gallery ? null : walk(c.children)));
    walk(controls);
    const firstInput = (c: Control): Control | null => (KIND[c.control] ? c : c.children.reduce<Control | null>((f, k) => f ?? firstInput(k), null));
    const byName = new Map<string, Control>();
    for (const c of all) {
      const n = this.nodeOf.get(c.name);
      if (!n) continue;
      const key = n.name.trim().toLowerCase();
      const input = firstInput(c);
      if (input && !byName.has(key)) byName.set(key, input);
      if (!byName.has(c.name.toLowerCase()) && KIND[c.control]) byName.set(c.name.toLowerCase(), c);
    }
    const value = (c: Control, number: boolean): { fx: string; type: FlowInputType } => {
      const x = c.name;
      switch (KIND[c.control]) {
        case 'input': return number ? { fx: `Value(${x}.Text)`, type: 'number' } : { fx: `${x}.Text`, type: 'string' };
        case 'checkbox': case 'toggle': return { fx: `${x}.${modern ? 'Checked' : 'Value'}`, type: 'boolean' };
        case 'dropdown': case 'radio': return { fx: `${x}.Selected.Value`, type: 'string' };
        case 'combobox': return { fx: `Concat(${x}.SelectedItems, Value, ", ")`, type: 'string' };
        case 'datepicker': return { fx: `Text(${x}.SelectedDate, "yyyy-mm-dd")`, type: 'string' };
      }
    };
    const runs = this.flowCalls.map((call) => {
      const args: string[] = [];
      const inputs: { title: string; type: FlowInputType }[] = [];
      for (const a of call.args) {
        const c = byName.get(a.toLowerCase());
        if (!c) {
          this.warn(`"${call.node.name}": [flow: ${call.name}] passes "${a}", but no input on the screen has that layer name; it is left out.`, call.node, 'Name the input layer exactly as in the tag.');
          continue;
        }
        const v = value(c, this.nodeOf.get(c.name)?.logic?.format === 'number');
        args.push(v.fx);
        inputs.push({ title: a, type: v.type });
      }
      const known = this.flows.find((f) => f.name.toLowerCase() === call.name.toLowerCase());
      if (!known) this.flows.push({ name: call.name, inputs });
      else if (known.inputs.map((i) => i.type).join() !== inputs.map((i) => i.type).join())
        this.warn(`"${call.node.name}": [flow: ${call.name}] passes different inputs than another use of the same flow.`, call.node, 'Pass the same inputs, in the same order, everywhere the flow runs.');
      return flowRunFx(call.name, args);
    });
    const fill = (s: string) => s.replace(/__FLOW_(\d+)__/g, (_, i) => runs[+i]);
    const deep = (cs: Control[]): void => cs.forEach((c) => {
      for (const k of Object.keys(c.props)) if (c.props[k].includes('__FLOW_')) c.props[k] = fill(c.props[k]);
      deep(c.children);
    });
    deep(controls);
  }

  private applyValidation(controls: Control[]) {
    const modern = this.o.controlSet === 'modern';
    const KIND: Record<string, InputKind> = {
      [CONTROL.input]: 'input', [CONTROL.dropdown]: 'dropdown', [CONTROL.combobox]: 'combobox', [CONTROL.checkbox]: 'checkbox',
      [CONTROL.toggle]: 'toggle', [CONTROL.datepicker]: 'datepicker', [CONTROL.radio]: 'radio',
    };
    const checks: string[] = [];
    const marked: Control[] = [];
    const auto: Control[] = [];
    const seen = new Set<string>();
    const firstInput = (c: Control): Control | null => (KIND[c.control] ? c : c.children.reduce<Control | null>((f, k) => f ?? firstInput(k), null));
    const clickOf = (c: Control): Control | null =>
      c.control === CONTROL.button ? c : c.children.reduce<Control | null>((f, k) => f ?? clickOf(k), null);
    const visit = (c: Control) => {
      if (c.control === CONTROL.gallery) return; // rows repeat; checks per row are left to the maker
      const n = this.nodeOf.get(c.name);
      const lg = n?.logic;
      if (n && lg && (lg.required || lg.format) && !seen.has(n.id + '#v')) {
        const input = firstInput(c);
        if (!input) this.warn(`"${n.name}": [${lg.required ? 'required' : lg.format}] is on a layer that is not an input; nothing is checked.`, n, 'Put the tag on the text field, dropdown or check box itself.');
        else {
          seen.add(n.id + '#v');
          const fx = fieldValidFx(input.name, KIND[input.control], modern, lg.required, lg.format);
          if (fx) checks.push(fx);
          if (lg.format && KIND[input.control] === 'input') {
            const text = 'Self.Text';
            const bad = `!IsBlank(${text}) && !${formatFx(text, lg.format)}`;
            input.props.BorderColor = `If(${bad}, RGBA(209, 52, 56, 1), ${input.props.BorderColor ?? 'RGBA(166, 166, 166, 1)'})`;
          }
          this.count('validated');
        }
      }
      if (n && lg?.submit && !seen.has(n.id + '#s')) {
        seen.add(n.id + '#s');
        const b = clickOf(c);
        if (b) marked.push(b);
      } else if (c.control === CONTROL.button && !n?.logic?.submit) {
        const words = c.props.Text && c.props.Text !== '""' ? c.props.Text.replace(/^"|"$/g, '') : n ? textDescendants(n)[0]?.text?.characters ?? (n.text?.characters ?? '') : '';
        if (SUBMIT_WORDS.test(words) && c.props.OnSelect !== `UpdateContext({${OVERLAY_VAR}: ""})`) auto.push(c);
      }
      c.children.forEach(visit);
    };
    controls.forEach(visit);
    if (!checks.length) return;
    const buttons = marked.length ? marked : auto;
    if (!buttons.length) {
      this.warn(`The screen checks ${checks.length} field${checks.length === 1 ? '' : 's'}, but no button submits them, so nothing waits for them.`, undefined, 'Add [submit] to the layer name of the button that saves or sends the screen.');
      return;
    }
    const ok = checks.join(' && ');
    for (const b of buttons) {
      b.props.DisplayMode = b.props.DisplayMode ? `If(${ok}, ${b.props.DisplayMode}, DisplayMode.Disabled)` : `If(${ok}, DisplayMode.Edit, DisplayMode.Disabled)`;
    }
  }

  navTargets = new Set<string>();

  /** A {Source.Field} layer outside a list: keep the sample value, note the field it should show. */
  /** Galleries that read a SharePoint list: a search box on the screen filters them (StartsWith on
   *  a text column, which SharePoint runs on the server for any number of items), and a message
   *  shows when nothing matches. */
  private wireLinkedGalleries(controls: Control[]) {
    if (!this.linkedGalleries.length) return;
    const all: Control[] = [];
    const walk = (cs: Control[]) => cs.forEach((c) => (all.push(c), walk(c.children)));
    walk(controls);
    const search = all.filter((c) => c.control === CONTROL.input && (/search|find|filter/i.test(c.name) || /search|find/i.test(c.props.HintText ?? '')));
    for (const g of this.linkedGalleries) {
      const gal = all.find((c) => c.name === g.gallery);
      if (!gal) continue;
      const list = listIdent(g.link);
      const conds: string[] = [];
      const notes: string[] = [];
      const col = searchColumn(g.link, g.fields);
      if (search.length === 1 && col) {
        conds.push(`StartsWith(${fxIdent(col)}, ${search[0].name}.Text)`);
        notes.push(`${search[0].name} filters it by ${col}.`);
        if (!this.data.some((x) => x.control === search[0].name))
          this.data.push({ control: search[0].name, property: 'Default', source: g.link.source, field: null, todo: `Search box: filters ${gal.name} as the user types; starts empty.`, linked: true, done: true });
      } else if (search.length > 1) this.warn(`${gal.name} reads ${listName(g.link)}; the screen has several search boxes, so none was wired to it.`, undefined, `Set its Items to Filter(${list}, StartsWith(Title, YourSearchBox.Text)).`, 'info');
      // Dropdowns named {Orders.Status} on the same screen filter the gallery by that column.
      for (const d of this.data.filter((x) => x.linked && x.property === 'Items' && x.field && (x.source ?? "").toLowerCase() === g.link.source.toLowerCase())) {
        const dd = all.find((c) => c.name === d.control);
        if (!dd || dd.control !== CONTROL.dropdown) continue;
        const cond = pickFilterFx(g.link, d.field!, dd.name);
        if (!cond) continue;
        conds.push(cond);
        dd.props.AllowEmptySelection = 'true';
        delete dd.props.Default;
        notes.push(`${dd.name} filters it by ${fieldColumn(g.link, d.field!).column}; left empty it shows every row.`);
        d.todo += ` It filters ${gal.name}; left empty, ${gal.name} shows every row.`;
      }
      let items = conds.length ? `Filter(${list}, ${conds.join(', ')})` : list;
      // Sort: the link's sort column, flipped by a control named like "Sort" on the screen.
      const sortBtn = all.find((c) => /sort/i.test(c.name) && [CONTROL.button, CONTROL.image, CONTROL.label].includes(c.control as never) && !c.props.OnSelect);
      const sortCol = g.link.sort ? fieldColumn(g.link, g.link.sort.column) : sortBtn && col ? { column: col, type: 'text' as const } : null;
      if (sortCol && !canSort(sortCol.type, g.link.kind)) {
        this.warn(`${gal.name}: ${g.link.kind === 'dataverse' ? 'Dataverse' : 'SharePoint'} cannot sort ${listName(g.link)} by ${sortCol.column} (a ${sortCol.type} column) on the server, so it was left unsorted.`, undefined, 'Sort by a text, number or date column instead.', 'info');
      } else if (sortCol) {
        const first = g.link.sort?.descending ? 'SortOrder.Descending' : 'SortOrder.Ascending';
        const other = g.link.sort?.descending ? 'SortOrder.Ascending' : 'SortOrder.Descending';
        let order = first;
        if (sortBtn) {
          const v = this.makeName('loc', null, `${gal.name.replace(/^gal/, '')}SortFlipped`);
          sortBtn.props.OnSelect = `UpdateContext({${v}: !${v}})`;
          order = `If(${v}, ${other}, ${first})`;
          notes.push(`${sortBtn.name} flips the order.`);
          this.data.push({ control: sortBtn.name, property: 'OnSelect', source: g.link.source, field: null, todo: `Sort button: flips the order of ${gal.name}.`, linked: true, done: true });
        }
        items = `Sort(${items}, ${fxIdent(sortCol.column)}, ${order})`;
        notes.push(`It is sorted by ${sortCol.column}.`);
      }
      gal.props.Items = items;
      gal.props.LoadingSpinner = 'LoadingSpinner.Data';
      const gd = this.data.find((x) => x.control === gal.name);
      if (gd && notes.length) gd.todo += ' ' + notes.join(' ');
      const parent = all.find((c) => c.children.includes(gal));
      const siblings = parent ? parent.children : controls;
      const emptyName = this.makeName('lbl', null, `${gal.name.replace(/^gal/, '')}Empty`);
      const gp = gal.props;
      // In an auto layout container the message goes before the gallery: hidden, it takes no room,
      // and shown it stays inside the container (after the gallery it can fall outside and be cut off).
      const flow = !!parent?.props.LayoutDirection;
      const props: Record<string, string> = {};
      for (const k of flow ? ['Width', 'AlignInContainer', 'LayoutMinWidth'] : ['X', 'Y', 'Width']) if (gp[k] != null) props[k] = gp[k];
      Object.assign(props, {
        Height: '48',
        Text: fxString(`No ${listName(g.link)} to show`),
        Align: 'Align.Center',
        VerticalAlign: 'VerticalAlign.Middle',
        Color: 'RGBA(96, 94, 92, 1)',
        Size: '11',
        Visible: `IsEmpty(${gal.name}.AllItems)`,
      });
      siblings.splice(siblings.indexOf(gal) + (flow ? 0 : 1), 0, { name: emptyName, control: CONTROL.label, props, children: [] });
    }
  }

  /** Forms that save. A screen with fields linked to one list or table ({Orders.Title} inputs,
   *  dropdowns, date pickers, toggles) and a button named Save or Submit becomes an edit form: the
   *  fields show the item in a screen variable (blank for a new item), Save patches them back, and
   *  Delete and Cancel buttons do what they say. A linked gallery's click passes its row along. */
  private wireForms(controls: Control[]) {
    const all: Control[] = [];
    const walk = (cs: Control[]) => cs.forEach((c) => (all.push(c), walk(c.children)));
    walk(controls);
    const KIND: Record<string, FieldControl> = {
      [CONTROL.input]: 'input',
      [CONTROL.dropdown]: 'dropdown',
      [CONTROL.datepicker]: 'datepicker',
      [CONTROL.toggle]: 'toggle',
      [CONTROL.checkbox]: 'checkbox',
    };
    const clickable = (c: Control) => [CONTROL.button, CONTROL.image, CONTROL.label].includes(c.control as never);
    const says = (re: RegExp, c: Control) => re.test(c.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2'));
    // [confirm] dialogs (logic tags): their buttons are not the form's buttons, and a button that
    // opens one hands its work to the dialog's confirm button.
    const dialogNames = new Set(this.dialogs.map((d) => d.name));
    const inDialog = new Set<Control>();
    const mark = (c: Control) => (inDialog.add(c), c.children.forEach(mark));
    all.filter((c) => dialogNames.has(c.name)).forEach(mark);
    const closeFx = `UpdateContext({${OVERLAY_VAR}: ""})`;
    const runsAt = (c: Control): { target: Control; then: string | null; prefix: string } => {
      const m = c.props.OnSelect?.match(new RegExp(`^UpdateContext\\(\\{${OVERLAY_VAR}: "(\\w+)"\\}\\)$`));
      const d = m && this.dialogs.find((x) => x.name === m[1]);
      // The dialog's buttons are Cancel then the confirm button, which runs the click.
      const layer = d && all.find((x) => x.name === d.name);
      const btns: Control[] = [];
      const grab = (x: Control) => (x.control === CONTROL.button && btns.push(x), x.children.forEach(grab));
      if (layer) grab(layer);
      const ok = btns.filter((x) => x.props.OnSelect?.startsWith(closeFx)).pop();
      if (!ok) return { target: c, then: c.props.OnSelect ?? null, prefix: '' };
      const rest = ok.props.OnSelect!.startsWith(closeFx) ? ok.props.OnSelect!.slice(closeFx.length).replace(/^;\s*/, '') : ok.props.OnSelect!;
      return { target: ok, then: rest || null, prefix: `${closeFx}; ` };
    };

    // A list screen: its rows and New button open the form with the right item.
    for (const g of this.linkedGalleries) {
      const gal = all.find((c) => c.name === g.gallery);
      if (!gal) continue;
      const v = itemVar(g.link.source);
      const inRow: Control[] = [];
      const rows = (cs: Control[]) => cs.forEach((c) => (inRow.push(c), rows(c.children)));
      rows([gal]);
      for (const c of inRow) if (c.props.OnSelect?.includes('Navigate(')) c.props.OnSelect = passItem(c.props.OnSelect, v, 'ThisItem');
      for (const c of all) {
        if (inRow.includes(c) || !clickable(c) || !says(NEW_RE, c) || !c.props.OnSelect?.includes('Navigate(')) continue;
        c.props.OnSelect = passItem(c.props.OnSelect, v, 'Blank()');
      }
    }

    // A Studio Edit form saves itself: Save submits it, Cancel resets it.
    const form = this.dataForms.find((f) => f.mode === 'edit' && all.some((c) => c.name === f.name));
    if (form) {
      const frm = all.find((c) => c.name === form.name)!;
      const v = itemVar(form.link.source);
      const saves = all.filter((c) => !inDialog.has(c) && clickable(c) && says(SAVE_RE, c));
      if (saves.length > 1) this.warn(`This screen has more than one Save button; only ${saves[0].name} submits ${form.name}.`, undefined, 'Keep one Save button per form.', 'info');
      if (saves[0]) {
        const sv = runsAt(saves[0]);
        sv.target.props.OnSelect = `${sv.prefix}SubmitForm(${form.name})`;
        frm.props.OnSuccess = formSuccessFx(v, sv.then);
        frm.props.OnFailure = FORM_FAILURE_FX;
        this.data.push({ control: saves[0].name, property: 'OnSelect', source: form.link.source, field: null, todo: `Save: submits ${form.name}, which checks required fields and saves to ${listName(form.link)}. Shows a message either way.`, linked: true, done: true });
      }
      const del = all.find((c) => !inDialog.has(c) && clickable(c) && says(DELETE_RE, c));
      if (del) {
        const dl = runsAt(del);
        dl.target.props.OnSelect = dl.prefix + deleteFx(form.link, v, dl.then);
        del.props.DisplayMode = `If(IsBlank(${v}), DisplayMode.Disabled, ${del.props.DisplayMode ?? 'DisplayMode.Edit'})`;
        this.data.push({ control: del.name, property: 'OnSelect', source: form.link.source, field: null, todo: `Delete: removes the item in ${form.name} from ${listName(form.link)}; disabled for a new item.`, linked: true, done: true });
      }
      const cancel = all.find((c) => !inDialog.has(c) && clickable(c) && says(CANCEL_RE, c) && !c.props.OnSelect);
      if (cancel) {
        cancel.props.OnSelect = `ResetForm(${form.name}); Back()`;
        this.data.push({ control: cancel.name, property: 'OnSelect', source: form.link.source, field: null, todo: 'Cancel: undoes the changes and goes back.', linked: true, done: true });
      }
      return;
    }

    const fields = this.data.filter((d) => d.linked && d.field && d.source && all.some((c) => c.name === d.control && KIND[c.control]));
    const sources = [...new Set(fields.map((f) => f.source!.toLowerCase()))];
    const save = all.filter((c) => !inDialog.has(c) && clickable(c) && says(SAVE_RE, c));
    if (!sources.length || !save.length) return;
    if (sources.length > 1 || save.length > 1) {
      this.warn(`This screen has ${sources.length > 1 ? 'fields from more than one list or table' : 'more than one Save button'}, so no form was wired to it.`, undefined, 'Keep one form per screen: fields from one list and one Save button.', 'info');
      return;
    }
    const link = findLink(this.o.sharePoint, fields[0].source);
    if (!link) return;
    const v = itemVar(link.source);
    const values: Record<string, string> = {};
    const used: Control[] = [];
    for (const f of fields) {
      const c = all.find((x) => x.name === f.control)!;
      const kind = KIND[c.control];
      const value = fieldValueFx(link, f.field!, kind, c.name);
      const col = patchColumn(link, f.field!);
      if (!value) {
        this.warn(`${c.name} can't save ${col} (a ${fieldColumn(link, f.field!).type} column); it was left out of the form.`, undefined, 'Use a dropdown for choice, person and lookup columns, a date picker for dates and a toggle for Yes/No.', 'info');
        continue;
      }
      values[col] = value;
      used.push(c);
      if (kind === 'dropdown') {
        // Keep the column's choices; preselect the edited item's value, and nothing for a new item.
        const d = fieldDefaultFx(link, f.field!, kind, v);
        if (d) c.props[d.property] = d.fx;
        c.props.AllowEmptySelection = 'true';
      } else {
        const d = kind === 'input' ? { property: 'Default', fx: propertyFx(link, v, f.field!, 'Default') } : fieldDefaultFx(link, f.field!, kind, v);
        if (d) c.props[d.property] = d.fx;
      }
      f.todo = `Form field: shows ${col} of the item being edited (${v}, blank for a new one) and saves it with ${save[0].name}.`;
      f.done = true;
    }
    if (!used.length) return;
    const btn = save[0];
    const sv = runsAt(btn);
    sv.target.props.OnSelect = sv.prefix + saveFx(link, v, values, sv.then);
    this.data.push({ control: btn.name, property: 'OnSelect', source: link.source, field: null, todo: `Save: writes ${used.map((c) => c.name).join(', ')} to ${listName(link)}, as a new item when ${v} is blank. Shows a message either way.`, linked: true, done: true });
    const del = all.find((c) => !inDialog.has(c) && clickable(c) && says(DELETE_RE, c));
    if (del) {
      const dl = runsAt(del);
      dl.target.props.OnSelect = dl.prefix + deleteFx(link, v, dl.then);
      del.props.DisplayMode = `If(IsBlank(${v}), DisplayMode.Disabled, ${del.props.DisplayMode ?? 'DisplayMode.Edit'})`;
      this.data.push({ control: del.name, property: 'OnSelect', source: link.source, field: null, todo: `Delete: removes the item being edited from ${listName(link)}; disabled for a new item.`, linked: true, done: true });
    }
    const cancel = all.find((c) => !inDialog.has(c) && clickable(c) && says(CANCEL_RE, c) && !c.props.OnSelect);
    if (cancel) {
      cancel.props.OnSelect = `${used.map((c) => `Reset(${c.name})`).join('; ')}; Back()`;
      this.data.push({ control: cancel.name, property: 'OnSelect', source: link.source, field: null, todo: 'Cancel: undoes the changes and goes back.', linked: true, done: true });
    }
  }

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
    const link = findLink(this.o.sharePoint, ref.source);
    if (link && ref.field) {
      const col = fieldColumn(link, ref.field).column;
      if (prop === 'Items') {
        target.props.Items = propertyFx(link, '', ref.field, prop);
        this.data.push({ control: target.name, property: prop, source: ref.source, field: ref.field, todo: `Lists the ${col} values of ${listName(link)}.`, linked: true, done: true });
        return;
      }
      target.props[prop] = `${fxComment(`${path}: shows the first item of ${listName(link)}; point it at the item this screen is about`)}\n${propertyFx(link, `First(${listIdent(link)})`, ref.field, prop)}`;
      this.data.push({
        control: target.name,
        property: prop,
        source: ref.source,
        field: ref.field,
        todo: `Shows ${col} of the first item in ${listName(link)}; replace First(${listIdent(link)}) with the item this screen is about, such as a gallery's Selected item.`,
        linked: true,
      });
      return;
    }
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
    liftLogicTags(root);
    if (!this.o.context) this.ctx = buildContext([root]);
    for (const o of this.ctx.overlays.values()) liftLogicTags(o);
    for (const set of this.ctx.variantSets.values()) set.forEach(liftLogicTags);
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
        if (this.needsFillLayers(root)) {
          const { base, layers } = this.fillLayers(root, op);
          screenProps.Fill = base ?? 'RGBA(255, 255, 255, 1)';
          controls.unshift(...layers);
        } else {
          const bg = this.backgroundImage(root, op);
          if (bg) controls.unshift(bg);
        }
      }
    } else {
      const c = this.container(root, { kind: 'root' }, op, new Map(), this.o.name);
      name = c.name;
      controls = [c];
    }
    const overlays = [...this.overlayLayers(root), ...this.dialogLayers()];
    this.applyFlows([...controls, ...overlays]);
    this.applyValidation([...controls, ...overlays]);
    if (overlays.length) {
      screenProps.OnVisible = `UpdateContext({${OVERLAY_VAR}: ""})`;
      if (kind === 'screen') controls.push(...overlays);
      else {
        // A pasted container keeps its popups inside itself.
        const c = controls[0];
        const w = this.wrap({ ...root, name: root.name + ' with popups' }, { kind: 'root' }, [this.reposition(c), ...overlays]);
        w.props.Width = c.props.Width === 'Parent.Width' ? 'Parent.Width' : num(root.width);
        w.props.Height = c.props.Height === 'Parent.Height' ? 'Parent.Height' : num(root.height);
        controls = [w];
      }
    }
    if (this.o.accessibility !== false) {
      applyAccessibility(controls, this.nodeOf);
      for (const i of contrastIssues(root, (n) => n !== root && classify(n, this.o) === 'input')) // hint text is meant to be faint
        this.warn(`Accessibility: "${i.node.name}" text has ${i.ratio}:1 contrast with its background; WCAG AA needs ${i.needed}:1.`, i.node, 'Darken the text or lighten its background (or the reverse) until the contrast passes.');
    }
    const missing = [...this.navTargets]
      .filter((t) => t !== name && ![...(this.o.screenNames?.values() ?? [])].includes(t))
      .map((t) => `Clicks navigate to ${t}; convert and paste that frame too (or rename an existing screen to ${t}).`);
    this.wireLinkedGalleries(controls);
    this.wireForms(controls);
    if (this.o.controlSet === 'modern') modernize(controls);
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
      components: [...this.usedDefs].map((k) => (this.ctx.definitions.get(k) as DefEntry).def),
      sources: this.sources,
      ...(this.roles.size ? { roles: [...this.roles] } : {}),
      ...(this.flows.length ? { flows: this.flows } : {}),
    };
  }

  // ----- prototype overlays -----

  /** Name of an overlay's layer, which is also the value OVERLAY_VAR takes while it is open. */
  private overlayName(id: string): string {
    let n = this.overlayNames.get(id);
    if (!n) {
      n = this.makeName('ovl', this.ctx.overlays.get(id) ?? null, 'Popup');
      this.overlayNames.set(id, n);
    }
    return n;
  }

  /** One full-screen layer per overlay the screen opens: backdrop, then the overlay frame where Figma puts it. */
  private overlayLayers(root: IRNode): Control[] {
    const out: Control[] = [];
    const done = new Set<string>();
    for (;;) {
      const next = [...this.overlayNames.keys()].find((id) => !done.has(id));
      if (!next) break;
      done.add(next);
      const ov = this.ctx.overlays.get(next)!;
      const s = ov.overlay ?? { position: 'CENTER', background: null, closeOnOutside: false };
      const name = this.overlayNames.get(next)!;
      this.count('overlay');
      const close = `UpdateContext({${OVERLAY_VAR}: ""})`;
      const backdrop: Control = {
        name: this.makeName('btn', null, name.replace(/^ovl/, '') + 'Backdrop'),
        control: CONTROL.button,
        props: {
          X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height', Text: '""',
          Fill: rgba(s.background), HoverFill: 'Self.Fill', PressedFill: 'Self.Fill',
          BorderStyle: 'BorderStyle.None', BorderThickness: '0', FocusedBorderThickness: '0',
          RadiusTopLeft: '0', RadiusTopRight: '0', RadiusBottomLeft: '0', RadiusBottomRight: '0',
          ...(s.closeOnOutside ? { OnSelect: close } : {}),
        },
        children: [],
      };
      const content = this.node({ ...ov, x: 0, y: 0, reactions: [], visible: true, child: { grow: 0, stretch: false, absolute: false } }, { kind: 'manual', x: 0, y: 0 }, 1, new Map());
      const layers = [backdrop];
      if (content) {
        const W = num(ov.width);
        const H = num(ov.height);
        const pos = s.position;
        const fullW = ov.width >= root.width - 1;
        const fullH = ov.height >= root.height - 1;
        content.props.Width = fullW ? 'Parent.Width' : W;
        content.props.Height = fullH ? 'Parent.Height' : H;
        content.props.X = fullW || /LEFT$/.test(pos) ? '0' : /RIGHT$/.test(pos) ? `Parent.Width - ${W}` : `(Parent.Width - ${W}) / 2`;
        content.props.Y = fullH || /^TOP/.test(pos) ? '0' : /^BOTTOM/.test(pos) ? `Parent.Height - ${H}` : `(Parent.Height - ${H}) / 2`;
        if (pos === 'MANUAL') this.warn(`"${ov.name}": overlays placed relative to the clicked layer open centered.`, ov, 'Set the overlay position to Center or another fixed spot.', 'info');
        layers.push(content);
      }
      out.push({
        name,
        control: CONTROL.container,
        variant: 'ManualLayout',
        props: {
          X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height',
          Visible: `${OVERLAY_VAR} = ${fxString(name)}`,
          Fill: 'RGBA(0, 0, 0, 0)', BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.None',
          RadiusTopLeft: '0', RadiusTopRight: '0', RadiusBottomLeft: '0', RadiusBottomRight: '0',
        },
        children: layers,
      });
    }
    return out;
  }

  // ----- selected items and interaction states -----

  /** Tabs and nav items: the look follows a screen variable that each item's click sets. */
  private applySelection(n: IRNode, c: Control) {
    const g = this.selection.get(n.id);
    if (!g) return;
    this.count('selectable');
    const pick = (a: RGBA | null, b: RGBA | null) => (a || b ? `If(${g.condition}, ${rgba(a)}, ${rgba(b)})` : null);
    if (c.control === CANVAS_COMPONENT) {
      c.props.Variant = `If(${g.condition}, ${fxString(variantLabel(g.selectedNode.component?.variant))}, ${fxString(variantLabel(g.otherNode.component?.variant))})`;
      return;
    }
    const target = c.control === CONTROL.button ? c : c.control === CONTROL.container && c.children[0]?.control === CONTROL.container && c.name.startsWith('grp') ? c.children[0] : c;
    const fill = pick(g.selectedLook.fill, g.otherLook.fill);
    if (fill) target.props.Fill = fill;
    if (target.props.BorderColor && (g.selectedLook.border || g.otherLook.border)) target.props.BorderColor = pick(g.selectedLook.border, g.otherLook.border)!;
    if (target.control === CONTROL.button) {
      const col = pick(g.selectedLook.color, g.otherLook.color);
      if (col) target.props.Color = col;
      target.props.HoverFill = `ColorFade(Self.Fill, -10%)`;
    } else if (g.selectedLook.color && g.otherLook.color && JSON.stringify(g.selectedLook.color) !== JSON.stringify(g.otherLook.color)) {
      // Labels inside the item follow the same switch.
      const walk = (x: Control) => {
        if (x.control === CONTROL.label && x.props.Color === rgba(lookOf(n).color)) x.props.Color = pick(g.selectedLook.color, g.otherLook.color)!;
        x.children.forEach(walk);
      };
      walk(target);
    }
  }

  /** Hover, pressed and disabled looks from the component set's State variants. */
  private applyStates(n: IRNode, c: Control) {
    if (this.selection.has(n.id)) return;
    const st = stateLooksOf(n, this.ctx);
    if (!st) return;
    const L = st.looks;
    const base = L.default ?? L[st.self]!;
    if (c.control === CONTROL.button && c.props.Text !== '""') {
      this.count('states');
      const set = (prefix: string, look: Look | undefined) => {
        if (!look) return;
        if (look.fill) c.props[prefix + 'Fill'] = rgba(look.fill);
        if (look.color) c.props[prefix + 'Color'] = rgba(look.color);
        if (look.border && c.props.BorderThickness !== '0') c.props[prefix + 'BorderColor'] = rgba(look.border);
      };
      if (st.self !== 'default' && L.default) {
        // The design shows a hover/pressed/disabled instance: the button's resting look is the Default variant.
        if (L.default.fill) c.props.Fill = rgba(L.default.fill);
        if (L.default.color) c.props.Color = rgba(L.default.color);
        if (L.default.border && c.props.BorderThickness !== '0') c.props.BorderColor = rgba(L.default.border);
      }
      set('Hover', L.hover);
      set('Pressed', L.pressed);
      set('Disabled', L.disabled);
      if (st.self === 'disabled') c.props.DisplayMode = 'DisplayMode.Disabled';
      return;
    }
    if (c.control === CONTROL.button) {
      // A transparent click layer over a drawn item: tint it toward the hover and pressed looks.
      this.count('states');
      const hover = tintBetween(base.fill, L.hover?.fill ?? null);
      const pressed = tintBetween(base.fill, L.pressed?.fill ?? null);
      if (hover) c.props.HoverFill = rgba(hover);
      if (pressed) c.props.PressedFill = rgba(pressed);
      if (st.self === 'disabled') c.props.DisplayMode = 'DisplayMode.Disabled';
    }
  }

  // ----- canvas components -----

  /** Whether an instance becomes a Power Apps component instance (rather than plain controls). */
  private qualifies(n: IRNode): boolean {
    if ((this.o.components ?? 'auto') === 'off' || this.o.output !== 'screen' || this.inDef) return false;
    if (n.type !== 'INSTANCE' || !n.component) return false;
    // Clicks inside the component would need event properties; keep those drawn as plain controls.
    if (descendants(n).some((d) => d.reactions?.length)) return false;
    const uses = this.ctx.instances.get(n.component.key)?.length ?? 1;
    return uses >= 2 || this.selection.has(n.id) || (n.reactions ?? []).some((r) => r.kind === 'changeTo');
  }

  private componentInstance(n: IRNode, place: Placement): Control {
    const e = this.definitionFor(n);
    this.usedDefs.add(n.component!.key);
    this.count('component');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const label = variantLabel(n.component!.variant);
    // Every input is written on every instance: Studio does not apply a component's
    // input defaults to instances that it loads from YAML (they come up blank).
    if (e.variants.size > 1) p.Variant = fxString(label);
    for (const f of e.fields) p[f.name] = f.values.get(n.id) ?? f.default;
    const name = this.uniqueName(e.def.name.replace(/^cmp/, '') + '_1', (b, i) => `${b.replace(/_1$/, '')}_${i}`);
    if (e.transitions.size && e.transitions.has(label) && (n.reactions ?? []).some((r) => r.kind === 'changeTo')) {
      // Interactive component: a click switches the variant (accordion, checkbox, expand/collapse).
      const v = this.makeName('loc', n, 'Variant') + 'Variant';
      const cur = `Coalesce(${v}, ${fxString(label)})`;
      p.Variant = cur;
      const sw = [...e.transitions].map(([a, b]) => `${fxString(a)}, ${fxString(b)}`).join(', ');
      this.extraActions.set(n.id, [...(this.extraActions.get(n.id) ?? []), `UpdateContext({${v}: Switch(${cur}, ${sw}, ${cur})})`]);
      this.changeHandled.add(n.id);
      const sizes = [...e.variants].filter(([l]) => l === label || [...e.transitions.values()].includes(l));
      if (new Set(sizes.map(([, s]) => s.height)).size > 1 && place.kind !== 'root')
        p.Height = `Switch(${cur}, ${sizes.map(([l, s]) => `${fxString(l)}, ${num(s.height)}`).join(', ')}, ${p.Height})`;
    }
    return { name, control: CANVAS_COMPONENT, componentName: e.def.name, props: p, children: [] };
  }

  private uniqueName(base: string, next: (base: string, i: number) => string): string {
    let name = base;
    for (let i = 2; this.names.has(name.toLowerCase()); i++) name = next(base, i);
    this.names.add(name.toLowerCase());
    return name;
  }

  /** Builds (once per app) the component definition for an instance's component. */
  private definitionFor(n: IRNode): DefEntry {
    const comp = n.component!;
    const have = this.ctx.definitions.get(comp.key) as DefEntry | undefined;
    if (have) return have;
    const insts = this.ctx.instances.get(comp.key) ?? [n];
    if (!insts.includes(n)) insts.push(n);
    const defName = this.uniqueName('cmp' + pascal(comp.name, 'Component'), (b, i) => b + i);

    // One drawing per variant in use, plus variants that clicks switch to.
    const bases = new Map<string, IRNode>();
    const of = new Map<string, IRNode[]>();
    for (const i of [n, ...insts.filter((x) => x !== n)]) {
      const l = variantLabel(i.component!.variant);
      if (!bases.has(l)) bases.set(l, i);
      of.set(l, [...(of.get(l) ?? []), i]);
    }
    const lib = comp.setId ? this.ctx.variantSets.get(comp.setId) ?? [] : [];
    const transitions = new Map<string, string>();
    const labelOfId = (id: string) => {
      const v = lib.find((x) => x.id === id) ?? insts.find((x) => x.component?.id === id);
      return v ? variantLabel(v.component?.variant) : null;
    };
    for (let round = 0; round < 8; round++) {
      let added = false;
      for (const [l, b] of [...bases]) {
        const r = (b.reactions ?? []).find((x) => x.kind === 'changeTo') as { targetId: string } | undefined;
        if (!r || transitions.has(l)) continue;
        const to = labelOfId(r.targetId);
        if (!to) continue;
        transitions.set(l, to);
        if (!bases.has(to)) {
          const v = lib.find((x) => x.id === r.targetId);
          if (v && this.hasAssets(v)) {
            bases.set(to, v);
            added = true;
          }
        }
      }
      if (!added) break;
    }
    for (const [a, b] of [...transitions]) if (!bases.has(b) || !bases.has(a)) transitions.delete(a);

    // Values that differ between instances become input properties.
    const fields = new Map<string, DefField>();
    const bind: Bindings = new Map();
    const usedProp = new Set<string>(['variant', 'width', 'height', 'fill', 'x', 'y', 'visible']);
    const field = (key: string, kind: DefField['kind'], want: string, dflt: string): DefField => {
      let f = fields.get(key);
      if (!f) {
        let nm = pascal(want, 'Value');
        for (let i = 2; usedProp.has(nm.toLowerCase()); i++) nm = pascal(want, 'Value') + i;
        usedProp.add(nm.toLowerCase());
        f = { name: nm, kind, default: dflt, values: new Map() };
        fields.set(key, f);
      }
      return f;
    };
    const differs = new Set<string>();
    for (const [l, b] of bases) {
      const group = of.get(l) ?? [];
      const maps = group.map((i) => {
        const m = new Map<string, IRNode>();
        for (const d of [i, ...allNodes(i)]) m.set(sid(d.id), d);
        return { i, m };
      });
      // Looks (colors, icons, shown layers) belong to one variant; text is shared by all of them.
      const vk0 = bases.size > 1 ? l + '|' : '';
      const visit = (d: IRNode, isRoot: boolean) => {
        const twin = (i: { m: Map<string, IRNode> }) => i.m.get(sid(d.id));
        const label = GENERIC.test(d.name.trim()) ? '' : d.name;
        if (d.type === 'TEXT' && d.text) {
          const key = d.propRefs?.characters ? 'p:' + d.propRefs.characters : 't:' + (label || sid(d.id));
          const f = field(key, 'text', d.propRefs?.characters ?? (label || 'Text'), fxString(applyCase(d.text.characters, d.text.style.textCase)));
          if (d.propRefs?.characters) differs.add(key);
          for (const x of maps) {
            const t = twin(x);
            if (!t?.text) continue;
            const v = fxString(applyCase(t.text.characters, t.text.style.textCase));
            f.values.set(x.i.id, v);
            if (v !== f.default) differs.add(key);
          }
          bind.set(d.id, `${defName}.${f.name}`);
          const ck = vk0 + 'c:' + (label || sid(d.id));
          const cf = field(ck, 'color', (label || 'Text') + ' color', rgba(d.text.style.color));
          for (const x of maps) {
            const t = twin(x);
            if (!t?.text) continue;
            const v = rgba(t.text.style.color, t.opacity);
            cf.values.set(x.i.id, v);
            if (v !== cf.default) differs.add(ck);
          }
          bind.set(d.id + '#color', `${defName}.${cf.name}`);
          // Kits often reuse one label component for titles and body text, overriding the size.
          for (const [suffix, want, read] of [
            ['size', 'size', (t: IRNode) => num(t.text!.style.fontSize * this.o.fontScale)],
            ['weight', 'weight', (t: IRNode) => String(t.text!.style.fontWeight)],
          ] as [string, string, (t: IRNode) => string][]) {
            const k = vk0 + suffix + ':' + (label || sid(d.id));
            const sf = field(k, 'number', `${label || 'Text'} ${want}`, read(d));
            for (const x of maps) {
              const t = twin(x);
              if (!t?.text) continue;
              const v = read(t);
              sf.values.set(x.i.id, v);
              if (v !== sf.default) differs.add(k);
            }
            bind.set(d.id + '#' + suffix, `${defName}.${sf.name}`);
          }
        } else if (!isRoot && classify({ ...d, visible: true }, this.o) === 'vector') {
          const src = this.assets.nodes.get(d.id);
          const key = vk0 + 'i:' + (label || sid(d.id));
          const f = field(key, 'image', (label || 'Icon') + ' image', src ? this.img(src, d.name) : '""');
          for (const x of maps) {
            const t = twin(x);
            const a = t && this.assets.nodes.get(t.id);
            if (!a) continue;
            const v = this.img(a, t!.name);
            f.values.set(x.i.id, v);
            if (v !== f.default) differs.add(key);
          }
          bind.set(d.id, `${defName}.${f.name}`);
        } else if (!isRoot || d.fills.length) {
          const fill = lookFill(d);
          if (fill !== null) {
            const key = vk0 + 'f:' + (isRoot ? '@root' : label || sid(d.id));
            const f = field(key, 'fill', isRoot ? 'Background' : (label || 'Shape') + ' fill', fill);
            for (const x of maps) {
              const t = twin(x);
              const v = t ? lookFill(t) : null;
              if (v === null) continue;
              f.values.set(x.i.id, v);
              if (v !== f.default) differs.add(key);
            }
            bind.set(d.id + '#fill', `${defName}.${f.name}`);
          }
        }
        if (!isRoot) {
          const vk = d.propRefs?.visible ? 'b:' + d.propRefs.visible : vk0 + 'v:' + (label || sid(d.id));
          const f = field(vk, 'bool', d.propRefs?.visible ?? 'Show ' + (label || 'Layer'), d.visible ? 'true' : 'false');
          if (d.propRefs?.visible) differs.add(vk);
          for (const x of maps) {
            const t = twin(x);
            const v = t ? (t.visible ? 'true' : 'false') : 'false';
            f.values.set(x.i.id, v);
            if (v !== f.default) differs.add(vk);
          }
          bind.set(d.id + '#visible', `${defName}.${f.name}`);
        }
        if (classify({ ...d, visible: true }, this.o) !== 'vector' || isRoot) d.children.forEach((c) => visit(c, false));
      };
      visit(b, true);
    }
    // Drop properties that never change; their bindings go too.
    const keep = [...fields].filter(([k]) => differs.has(k)).map(([, f]) => f);
    for (const [k, v] of [...bind]) if (!keep.some((f) => v === `${defName}.${f.name}`)) bind.delete(k);

    // Draw each variant; a Variant property picks the one shown.
    this.inDef++;
    const children: Control[] = [];
    const defaultLabel = variantLabel(n.component!.variant) && bases.has(variantLabel(insts[0].component!.variant)) ? variantLabel(insts[0].component!.variant) : [...bases.keys()][0];
    const variants = new Map<string, { width: number; height: number }>();
    for (const [l, b] of bases) {
      variants.set(l, { width: b.width, height: b.height });
      const root: IRNode = { ...b, x: 0, y: 0, reactions: [], opacity: 1, visible: true, child: { grow: 0, stretch: false, absolute: false } };
      const c = this.container(root, { kind: 'manual', x: 0, y: 0 }, 1, bind);
      Object.assign(c.props, { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height' });
      if (bases.size > 1) c.props.Visible = `${defName}.Variant = ${fxString(l)}`;
      children.push(c);
    }
    this.inDef--;
    if (this.o.accessibility !== false) applyAccessibility(children, this.nodeOf);
    const first = bases.get(defaultLabel)!;
    const customProps: ComponentProp[] = [];
    if (bases.size > 1)
      customProps.push({ name: 'Variant', dataType: 'Text', default: fxString(defaultLabel), description: `Which variant shows: ${[...bases.keys()].join(' | ')}` });
    const TYPE: Record<DefField['kind'], ComponentProp['dataType']> = { text: 'Text', bool: 'Boolean', image: 'Image', fill: 'Color', color: 'Color', number: 'Number' };
    for (const f of keep) customProps.push({ name: f.name, dataType: TYPE[f.kind], default: f.default });
    const def: ComponentDef = {
      name: defName,
      description: `From the Figma component "${comp.name}".`,
      width: first.width,
      height: first.height,
      customProps,
      props: { Width: num(first.width), Height: num(first.height), Fill: 'RGBA(0, 0, 0, 0)' },
      children: this.o.controlSet === 'modern' ? modernize(children) : children,
    };
    const entry: DefEntry = { def, fields: keep, variants, defaultLabel, transitions };
    this.ctx.definitions.set(comp.key, entry);
    this.names.add(defName.toLowerCase());
    return entry;
  }

  /** Whether a library variant's icons and pictures were exported (else drawing it would show placeholders). */
  private hasAssets(v: IRNode): boolean {
    return allNodes(v).every((d) => classify({ ...d, visible: true }, this.o) !== 'vector' || this.assets.nodes.has(d.id) || !d.visible);
  }

  // ----- generic node dispatch -----

  node(n: IRNode, place: Placement, op: number, bind: Bindings): Control | null {
    const c = this.nodeInner(n, place, op, bind);
    if (!c) return c;
    const ref = parseDataName(n.name);
    if (ref?.field && bind.size === 0) this.loneData(c, ref);
    const vis = bind.get(n.id + '#visible') ?? this.v(n, 'visible');
    if (vis) c.props.Visible = vis;
    this.applyRoles(n, c);
    this.applySelection(n, c);
    this.applyStates(n, c);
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
      this.applyStates(n, overlay);
      const vis2 = c.props.Visible;
      const switchedHeight = c.props.Height?.startsWith('Switch(') ? c.props.Height : null;
      const w = this.wrap(n, place, [this.reposition(c), overlay]);
      if (vis2) w.props.Visible = vis2;
      if (switchedHeight) w.props.Height = switchedHeight;
      return w;
    }
    this.warn(`"${n.name}": a click action on this kind of control was not added.`, n, 'Put the interaction on the frame around this layer instead.');
    return c;
  }

  private nodeInner(n: IRNode, place: Placement, op: number, bind: Bindings): Control | null {
    const pie = this.pieCharts.get(n.id);
    if (pie) return this.pieChart(n, pie, place, op * n.opacity);
    const role: Role = this.roleOverride.get(n.id) ?? classify(n, this.o);
    if (role !== 'skip') this.effectWarnings(n, role);
    const eff = op * n.opacity;
    if (bind.size === 0 && !this.inDef && n.children.length) {
      const form = this.dataForm(n, place);
      if (form) return form;
    }
    const switches = (n.reactions ?? []).some((r) => r.kind === 'changeTo');
    if ((role === 'container' || (role === 'button' && switches)) && bind.size === 0 && this.qualifies(n)) return this.componentInstance(n, place);
    switch (role) {
      case 'skip':
        return null;
      case 'label':
        return n.type === 'TEXT' ? this.label(n, place, eff, bind) : this.textBox(n, place, eff, bind);
      case 'richtext':
        return this.richText(n, place, eff, bind);
      case 'shape':
        return this.shape(n, place, eff, bind);
      case 'line':
        return this.line(n, place, eff);
      case 'image':
        if (this.needsFillLayers(n) && !bind.get(n.id)) {
          const { base, layers } = this.fillLayers(n, eff);
          const w = this.wrap(n, place, layers);
          if (base) w.props.Fill = base;
          this.radius(w.props, n);
          this.border(w.props, n, eff);
          return w;
        }
        return this.imageFill(n, place, eff, bind);
      case 'vector':
        return this.vector(n, place, eff, bind);
      case 'button':
        return this.button(n, place, eff, bind);
      case 'input':
        return this.input(n, place, eff, bind);
      case 'combobox':
      case 'radio':
      case 'slider':
      case 'rating':
        return this.choiceControl(role, n, place, eff);
      case 'dropdown':
      case 'toggle':
      case 'checkbox':
      case 'datepicker':
        return this.formControl(role, n, place, eff, bind);
      case 'icon':
        return this.builtinIcon(n, place, eff);
      case 'timer':
        return this.timer(n, place, eff);
      case 'progress':
        return this.progress(n, place, eff);
      case 'spinner': {
        const c = this.vector(n, place, eff, bind);
        c.hint = 'spinner';
        return c;
      }
      case 'listbox':
        return this.listBox(n, place, eff);
      case 'richeditor':
        return this.richEditor(n, place, eff);
      case 'number': {
        const c = this.input(n, place, eff, bind);
        const field = c.control === CONTROL.input ? c : c.children.find((k) => k.control === CONTROL.input);
        if (field) {
          field.props.Format = 'TextFormat.Number';
          const v = (textDescendants(n)[0]?.text?.characters ?? '').trim().replace(/,/g, '');
          if (/^-?\d+(\.\d+)?$/.test(v)) {
            field.props.Default = v;
            delete field.props.HintText;
            field.props.Color = rgba(textDescendants(n)[0].text!.style.color, eff);
          }
        }
        this.count('number');
        return c;
      }
      case 'camera':
      case 'pen':
      case 'audio':
      case 'video':
      case 'microphone':
      case 'pdf':
      case 'map':
        return this.mediaControl(role, n, place, eff);
      case 'barcode':
        return this.barcode(n, place, eff);
      case 'address':
        return this.addressInput(n, place, eff);
      case 'addpicture':
        return this.addPicture(n, place, eff);
      case 'columnchart':
        return this.columnChart(n, place, eff);
      case 'piechart': {
        // The frame stays as drawn (title, legend); only the pie becomes the chart control.
        const pc = readPieChart(n)!;
        this.pieCharts.set(pc.pie.id, pc);
        return this.container(n, place, eff, bind);
      }
      case 'attachments': {
        // Classic attachments only exist inside forms, so the classic app keeps the drawing; the
        // modern pass swaps it for the Fluent attachments control.
        this.count('attachments');
        const c = n.children.length ? this.container(n, place, eff, bind) : this.shape(n, place, eff, bind);
        c.hint = 'attachments';
        c.hintText = textDescendants(n).map((t) => t.text!.characters.trim()).filter(Boolean)[0];
        return c;
      }
      default:
        return this.container(n, place, eff, bind);
    }
  }

  /** Instances of one component side by side are one kind of control: when the selected option of a
   *  segmented control (Today | Yesterday | Other) reads as a button, the plain ones are buttons too. */
  private sameKindAsSiblings(kids: IRNode[]) {
    if (!this.o.detectComponents) return;
    const groups = new Map<string, IRNode[]>();
    for (const k of kids) {
      // Variants of one set, or components named as one family ("Segment / selected", "Segment / default").
      const name = k.componentName ?? '';
      const key = k.component?.setId ?? (name.includes('/') ? name.replace(/\s*\/[^/]*$/, '') : k.component?.key ?? name);
      if (key && k.type === 'INSTANCE') groups.set(key, [...(groups.get(key) ?? []), k]);
    }
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      const roles = g.map((k) => classify(k, this.o));
      if (!roles.includes('button')) continue;
      g.forEach((k, i) => {
        if ((roles[i] === 'label' || roles[i] === 'container') && textDescendants(k).length === 1 && Math.abs(k.height - g[roles.indexOf('button')].height) <= 2)
          this.roleOverride.set(k.id, 'button');
      });
    }
  }

  private children(n: IRNode, layout: AutoLayout | null, op: number, bind: Bindings): Control[] {
    // Hidden layers a component property can show are drawn, with Visible bound to that property.
    const kids = n.children
      .filter((c) => this.o.includeHidden || c.visible || bind.has(c.id + '#visible'))
      .map((c) => (c.visible ? c : { ...c, visible: true }));
    if (!this.inDef && bind.size === 0)
      for (const [id, g] of findSelectionGroups(kids, () => this.makeName('locSel', n, 'Group'))) {
        this.selection.set(id, g);
        this.extraActions.set(id, [`UpdateContext({${g.variable}: ${fxString(g.key)}})`]);
      }
    this.sameKindAsSiblings(kids);
    const out: Control[] = [];
    const listRef = parseDataName(n.name);
    const named = !!listRef && !listRef.field && bind.size === 0;
    let run = layout && (this.o.detectGalleries || named) && bind.size === 0 ? findRepeatRun(n, this.o) : null;
    // A layer named {Orders} is a list even when the design draws only one or two rows.
    if (!run && named && layout && !layout.wrap && !kids.some((k) => k.child.absolute)) run = dataRun(kids);
    if (named && !run) this.warn(`"${n.name}": a {Source} list needs auto layout and at least one row frame to become a gallery.`, n, 'Turn on auto layout for the list and keep each row as its own frame.');
    // Modern apps: a header row over rows of plain text cells is a table, drawn as a Data Grid.
    // The header is a row above the repeated rows, or the first of them when drawn alike.
    let table: TableData | null = null;
    let tableStart = -1;
    if (run && this.o.controlSet === 'modern' && !named && !this.inDef
      && !kids.slice(Math.max(0, run.start - 1), run.end).some((k) => [k, ...descendants(k)].some((d) => parseDataName(d.name)))) {
      // Rows drawn a little differently (a wider status pill) can sit between the header and the
      // run, so the earliest sibling that reads as the header of everything after it wins.
      for (let h = 0; h <= run.start && !table; h++)
        if ((table = readTable(kids[h], kids.slice(h + 1, run.end), h === run.start))) tableStart = h;
    }
    for (let i = 0; i < kids.length; i++) {
      if (table && run && i === tableStart) {
        out.push(this.dataGrid(n, table, layout, op));
        i = run.end - 1;
        continue;
      }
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

  /** A color variable bound to the layer, unless the layer or paint is see-through: Power Fx cannot
   *  make a named color transparent, so the literal color with its opacity is used instead. */
  private colorVar(n: IRNode, slot: 'fill' | 'stroke' | 'textColor', op: number, paint?: Paint): string | undefined {
    const name = this.v(n, slot);
    if (!name) return undefined;
    const alpha = paint?.kind === 'solid' ? paint.color.a : 1;
    if (op * alpha < 0.99) {
      this.warn(`"${n.name}": the color variable ${name} is see-through here, so its color was written out instead.`, n, 'Nothing to do; or make a variable with the transparent color and use it.', 'info');
      return undefined;
    }
    return name;
  }

  private solidFill(n: IRNode, op: number): string | null {
    const bound = this.colorVar(n, 'fill', op, n.fills[n.fills.length - 1]);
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
      p.BorderColor = this.colorVar(n, 'stroke', op, s) ?? rgba(s.color, op);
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
    p.Color = (n && this.colorVar(n, 'textColor', op, s.color ? { kind: 'solid', color: s.color } : undefined)) ?? rgba(s.color, op);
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
    const boundColor = bind.get(n.id + '#color');
    if (boundColor) p.Color = boundColor;
    const boundSize = bind.get(n.id + '#size');
    if (boundSize) p.Size = boundSize;
    const boundWeight = bind.get(n.id + '#weight');
    if (boundWeight) p.FontWeight = `If(${boundWeight} >= 700, FontWeight.Bold, ${boundWeight} >= 600, FontWeight.Semibold, ${boundWeight} <= 300, FontWeight.Lighter, FontWeight.Normal)`;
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

  /** A frame holding one run of text, drawn as a single Label: the frame gives the box (position,
   *  size, fill, border) and the text sits in it through padding, where Figma puts it. */
  private textBox(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    const t = textDescendants(n)[0];
    const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && classify(d, this.o) !== 'skip');
    if (others.length) this.warn(`"${n.name}": tagged [label], so only its text is kept; the other layers in it were left out.`, n, 'Remove the [label] tag to keep every layer.');
    const off = this.offsetIn(n, t);
    // The text layer's own settings with the frame's box, so the label covers the frame.
    const c = this.label({ ...t, x: n.x, y: n.y, width: n.width, height: n.height, child: n.child, constraints: n.constraints, name: t.name }, place, op * t.opacity, bind);
    // Named and traced like the frame, which is the box the label draws.
    this.names.delete(c.name.toLowerCase());
    this.nodeOf.delete(c.name);
    delete this.sources[c.name];
    // A kit's or a generic frame name ("msft_Label", "Frame 12") says less than the words it shows.
    const byText = isGenericName(n.name) || n.type === 'INSTANCE';
    c.name = this.makeName('lbl', byText ? { ...t, name: '' } : n, 'Text');
    this.sources[c.name] = n.id;
    this.nodeOf.set(c.name, n);
    const p = c.props;
    p.Fill = this.solidFill(n, op) ?? 'RGBA(0, 0, 0, 0)';
    this.border(p, n, op);
    // Centered text needs no padding on that axis (padding would also stop a shared-width row from
    // shrinking the label below it); off-center text keeps its place through padding.
    const hug = t.text!.autoResize === 'WIDTH_AND_HEIGHT';
    const midX = off.x + t.width / 2;
    if (Math.abs(midX - n.width / 2) <= 1 && (hug || t.text!.alignH === 'CENTER')) {
      p.Align = 'Align.Center';
      p.PaddingLeft = p.PaddingRight = '0';
    } else {
      p.PaddingLeft = num(off.x);
      p.PaddingRight = num(Math.max(0, n.width - off.x - t.width));
      // A one-line text that hugs its width is placed by the frame's alignment, not its own.
      if (hug) p.Align = midX < n.width / 2 ? 'Align.Left' : 'Align.Right';
    }
    const midY = off.y + t.height / 2;
    if (Math.abs(midY - n.height / 2) <= 1) {
      p.VerticalAlign = 'VerticalAlign.Middle';
      p.PaddingTop = p.PaddingBottom = '0';
    } else {
      // The padding leaves exactly the text layer's box, where the text aligns as it does in Figma.
      p.VerticalAlign = { TOP: 'VerticalAlign.Top', CENTER: 'VerticalAlign.Middle', BOTTOM: 'VerticalAlign.Bottom' }[t.text!.alignV];
      p.PaddingTop = num(off.y);
      p.PaddingBottom = num(Math.max(0, n.height - off.y - t.height));
    }
    return c;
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
    p.ImagePosition = position;
    p.Fill = 'RGBA(0, 0, 0, 0)';
    if (src) p.Image = this.img(src, n.name);
    else {
      // SampleImage only exists in apps made from Studio's samples, so a grey box stands in.
      p.Image = '""';
      p.Fill = 'RGBA(229, 231, 235, 1)';
      this.warn(`"${n.name}": the image could not be exported, so a grey box stands in.`, n, 'Check that the image shows in Figma, then convert again.');
    }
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

  /** Whether the layer's fills need stacked pictures: a gradient, or a picture with fills over it. */
  private needsFillLayers(n: IRNode): boolean {
    if (this.colorVar(n, 'fill', 1)) return false;
    const k = n.fills.findIndex((f) => f.kind !== 'solid');
    return k >= 0 && (n.fills[k].kind === 'gradient' || k < n.fills.length - 1);
  }

  /**
   * Power Apps controls have one solid Fill, so a layer whose fills stack a picture and gradients is
   * drawn as full-size layers: the solid color under the first picture or gradient (as `base`),
   * then one control per paint above it (pictures, gradients as SVG pictures, solid tints).
   */
  private fillLayers(n: IRNode, op: number): { base: string | null; layers: Control[] } {
    const k = n.fills.findIndex((f) => f.kind !== 'solid');
    const below = n.fills.slice(0, k).filter((f): f is Extract<Paint, { kind: 'solid' }> => f.kind === 'solid');
    const base = below.length ? rgba(below[below.length - 1].color, op) : null;
    const layers: Control[] = [];
    const full = (c: Control) => {
      Object.assign(c.props, { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height' });
      for (const key of ['LayoutMinWidth', 'LayoutMinHeight', 'FillPortions', 'AlignInContainer']) delete c.props[key];
      return c;
    };
    for (const f of n.fills.slice(k)) {
      if (f.kind === 'image') {
        layers.push(full(this.imageFill({ ...n, name: n.name + ' background', x: 0, y: 0, strokes: [], fills: [f], radii: n.radii }, { kind: 'manual', x: 0, y: 0 }, op)));
      } else if (f.kind === 'gradient') {
        this.count('gradient');
        const p: Record<string, string> = {};
        this.imageProps(p, n, gradientPicture(f, n.width, n.height, op), 'ImagePosition.Stretch');
        p.BorderThickness = '0';
        p.AccessibleLabel = '""';
        this.radius(p, n);
        this.zeroPadding(p);
        layers.push(full({ name: this.makeName('img', null, `${n.name} gradient`), control: CONTROL.image, props: p, children: [] }));
      } else {
        const p: Record<string, string> = { Fill: rgba(f.color, op), BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.None' };
        this.radius(p, n);
        layers.push(full({ name: this.makeName('shp', null, `${n.name} tint`), control: CONTROL.container, variant: 'ManualLayout', props: p, children: [] }));
      }
    }
    return { base, layers };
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
    const stacked = !bind.get(n.id + '#fill') && this.needsFillLayers(n) ? this.fillLayers(n, op) : null;
    const fill = stacked ? stacked.base : this.solidFill(n, op);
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

    if (stacked) {
      if (!auto) {
        self.children.unshift(...stacked.layers);
        return self;
      }
      // An AutoLayout container cannot hold background pictures; stack them in a fixed wrapper,
      // with the base color as the bottom layer so it keeps the corners.
      const layers = [...stacked.layers];
      if (stacked.base) {
        const bp: Record<string, string> = { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height', Fill: stacked.base, BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.None' };
        this.radius(bp, n);
        layers.unshift({ name: this.makeName('shp', null, `${n.name} fill`), control: CONTROL.container, variant: 'ManualLayout', props: bp, children: [] });
      }
      self.props.Fill = 'RGBA(0, 0, 0, 0)';
      return this.wrap(n, place, [...layers, this.reposition(self)]);
    }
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
    if (n.type === 'TEXT') return this.linkButton(n, place, op, bind);
    const t = textDescendants(n)[0];
    const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && d.type !== 'TEXT' && classify(d, this.o) !== 'skip');
    const hasExtras = others.some((d) => !(d.type === 'RECTANGLE' && d.width >= n.width - 1 && d.height >= n.height - 1));
    if (hasExtras || !t) {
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
    // (or on a full-size frame, as when a kit's Button instance sits in a "Buttons" frame).
    const bgRect = descendants(n).find((d) => d.type !== 'TEXT' && d.fills.length > 0 && d.width >= n.width - 1 && d.height >= n.height - 1);
    const bgNode = n.fills.length || !bgRect ? n : { ...n, fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii, vars: bgRect.vars };
    // A gradient background is drawn as a picture behind a transparent button.
    const stacked = this.needsFillLayers(bgNode) ? this.fillLayers(bgNode, op) : null;
    p.Fill = stacked ? stacked.base ?? 'RGBA(0, 0, 0, 0)' : this.solidFill(bgNode, op) ?? 'RGBA(0, 0, 0, 0)';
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
    const btn: Control = { name: this.makeName('btn', n, 'Button'), control: CONTROL.button, props: p, children: [] };
    if (!stacked) return btn;
    if (stacked.base) {
      // The base color goes under the pictures, and the button itself shows only the hover tint.
      const bp: Record<string, string> = { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height', Fill: stacked.base, BorderThickness: '0', BorderStyle: 'BorderStyle.None', DropShadow: 'DropShadow.None' };
      this.radius(bp, bgNode);
      stacked.layers.unshift({ name: this.makeName('shp', null, `${n.name} fill`), control: CONTROL.container, variant: 'ManualLayout', props: bp, children: [] });
    }
    p.Fill = 'RGBA(0, 0, 0, 0)';
    p.HoverFill = 'RGBA(255, 255, 255, 0.1)';
    p.PressedFill = 'RGBA(0, 0, 0, 0.1)';
    return this.wrap(n, place, [...stacked.layers, this.reposition(btn)]);
  }

  /** A text layer with a click (a nav or footer link): a transparent button that looks like the text. */
  private linkButton(n: IRNode, place: Placement, op: number, bind: Bindings): Control {
    this.count('button');
    const t = n.text!;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Text = bind.get(n.id) ?? this.v(n, 'characters') ?? fxString(applyCase(t.characters, t.style.textCase));
    this.textProps(p, t.style, op, n);
    p.Align = { LEFT: 'Align.Left', CENTER: 'Align.Center', RIGHT: 'Align.Right', JUSTIFIED: 'Align.Left' }[t.alignH];
    p.VerticalAlign = { TOP: 'VerticalAlign.Top', CENTER: 'VerticalAlign.Middle', BOTTOM: 'VerticalAlign.Bottom' }[t.alignV];
    this.zeroPadding(p);
    p.Fill = 'RGBA(0, 0, 0, 0)';
    p.HoverFill = 'RGBA(0, 0, 0, 0)';
    p.PressedFill = 'RGBA(0, 0, 0, 0)';
    p.HoverColor = 'ColorFade(Self.Color, 25%)';
    p.PressedColor = 'ColorFade(Self.Color, -20%)';
    p.BorderStyle = 'BorderStyle.None';
    p.BorderThickness = '0';
    p.FocusedBorderThickness = '1';
    p.RadiusTopLeft = p.RadiusTopRight = p.RadiusBottomLeft = p.RadiusBottomRight = '0';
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

  // ----- less common controls (Phase 6) -----

  /** A built-in Power Apps icon, coloured like the layer. */
  private builtinIcon(n: IRNode, place: Placement, op: number): Control {
    this.count('icon');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Icon = `Icon.${iconName(n)}`;
    p.Color = rgba(iconColor(n), op);
    p.Fill = 'RGBA(0, 0, 0, 0)';
    this.zeroPadding(p);
    p.BorderThickness = '0';
    p.FocusedBorderThickness = '0';
    return { name: this.makeName('ico', n, 'Icon'), control: CONTROL.icon, props: p, children: [] };
  }

  /** A countdown: the timer runs for the time the design shows and displays what is left. */
  private timer(n: IRNode, place: Placement, op: number): Control {
    this.count('timer');
    const t = textDescendants(n).find((d) => clockSeconds(d.text!.characters) != null)!;
    const secs = clockSeconds(t.text!.characters)!;
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Duration = String(Math.max(1, secs) * 1000);
    const fmt = secs >= 3600 ? 'hh:mm:ss' : 'mm:ss';
    p.Text = `Text(Time(0, 0, RoundUp((Self.Duration - Self.Value) / 1000, 0)), "${fmt}")`;
    p.AutoStart = 'false';
    p.Repeat = 'false';
    this.textProps(p, t.text!.style, op, t);
    p.Align = { LEFT: 'Align.Left', CENTER: 'Align.Center', RIGHT: 'Align.Right', JUSTIFIED: 'Align.Left' }[t.text!.alignH];
    const bg = this.solidFill(n, op);
    p.Fill = bg ?? 'RGBA(0, 0, 0, 0)';
    p.HoverFill = bg ? `ColorFade(Self.Fill, -10%)` : 'RGBA(0, 0, 0, 0)';
    p.PressedFill = p.HoverFill;
    p.HoverColor = 'Self.Color';
    p.PressedColor = 'Self.Color';
    this.border(p, n, op);
    this.radius(p, n);
    return { name: this.makeName('tmr', n, 'Timer'), control: CONTROL.timer, props: p, children: [] };
  }

  /** A track with a shorter bar in it. The bar's width is a share of the track, so binding the
   *  share to data later is one formula. */
  private progress(n: IRNode, place: Placement, op: number): Control {
    this.count('progress');
    const all = [n, ...descendants(n)];
    const painted = all.filter((d) => d.fills.some((f) => f.kind === 'solid' && f.color.a > 0));
    const track = painted.find((d) => d.width >= n.width - 1) ?? null;
    const bar = painted.filter((d) => d !== track && d.width < n.width - 1).sort((a, b) => b.width - a.width)[0] ?? null;
    const share = bar ? Math.max(0, Math.min(1, bar.width / n.width)) : 0;
    const w = this.wrap(n, place, []);
    if (track) {
      w.props.Fill = this.solidFill(track, op) ?? 'RGBA(0, 0, 0, 0)';
      this.radius(w.props, track);
    }
    w.props.LayoutMinHeight = w.props.LayoutMinHeight ?? '1';
    if (bar) {
      const bp: Record<string, string> = { X: '0', Y: '0', Height: 'Parent.Height', Width: `Parent.Width * ${num(Math.round(share * 1000) / 1000)}` };
      bp.Fill = this.solidFill(bar, op) ?? 'RGBA(0, 120, 212, 1)';
      this.radius(bp, bar);
      bp.BorderThickness = '0';
      w.children.push({ name: this.makeName('bar', bar, 'ProgressValue'), control: CONTROL.container, variant: 'ManualLayout', props: { ...bp, DropShadow: 'DropShadow.None', BorderStyle: 'BorderStyle.None' }, children: [] });
    }
    w.hint = 'progress';
    return w;
  }

  /** A list of choices that stays open: one item per text line in the design. */
  private listBox(n: IRNode, place: Placement, op: number): Control {
    this.count('listbox');
    const texts = textDescendants(n);
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Items = `[${texts.map((t) => fxString(t.text!.characters.trim())).join(', ')}]`;
    this.textProps(p, texts[0].text!.style, op, texts[0]);
    const bg = this.solidFill(n, op);
    if (bg) p.Fill = bg;
    this.border(p, n, op);
    // A highlighted row (its own fill, different from the box) is the selected item and its colours.
    const rows = n.children.filter((c) => c.visible && textDescendants(c).length === 1);
    const sel = rows.find((r) => { const f = this.solidFill(r, op); return f != null && f !== bg && !/, 0\)$/.test(f); });
    if (sel) {
      const label = textDescendants(sel)[0];
      p.Default = fxString(label.text!.characters.trim());
      p.SelectionFill = this.solidFill(sel, op)!;
      p.SelectionColor = rgba(label.text!.style.color, op);
    }
    const first = texts[0];
    p.ItemPaddingLeft = num(Math.max(0, this.offsetIn(n, first).x));
    return { name: this.makeName('lst', n, 'ListBox'), control: CONTROL.listbox, props: p, children: [] };
  }

  // ----- media and capture controls (Phase 6, part 2) -----
  // Property lists checked against Studio by pasting each control: these controls take fewer
  // properties than the classic ones (no corner radii on most, no AccessibleLabel on PDF and map).

  /** Box-shaped media controls that fill the layer: camera, pen input, audio, video, microphone,
   *  PDF viewer and map. Their content (a stream, a recording, a document) comes at run time. */
  private mediaControl(role: 'camera' | 'pen' | 'audio' | 'video' | 'microphone' | 'pdf' | 'map', n: IRNode, place: Placement, op: number): Control {
    this.count(role);
    const p: Record<string, string> = {};
    this.place(p, n, place);
    this.border(p, n, op);
    const bg = this.solidFill(n, op);
    if (role === 'pen' || role === 'video' || role === 'microphone' || role === 'audio' || role === 'pdf') {
      if (bg) p.Fill = bg;
    }
    if (role === 'pen') {
      // Ink in the colour of the design's hint text, if any ("Sign here" in grey stays the pen colour).
      const t = textDescendants(n)[0];
      p.Color = t ? rgba(t.text!.style.color, op) : 'RGBA(0, 0, 0, 1)';
      p.Mode = 'PenMode.Draw';
    }
    if (role === 'microphone') {
      const t = textDescendants(n)[0];
      if (t) p.Color = rgba(t.text!.style.color, op);
      if (bg) p.HoverFill = p.PressedFill = 'ColorFade(Self.Fill, -10%)';
    }
    if (role === 'map') {
      const r = Math.max(...n.radii);
      if (r > 0) p.BorderRadius = num(Math.min(r, Math.min(n.width, n.height) / 2));
    }
    const prefix = { camera: 'cam', pen: 'pen', audio: 'aud', video: 'vid', microphone: 'mic', pdf: 'pdf', map: 'map' }[role];
    const kind = { camera: 'Camera', pen: 'PenInput', audio: 'Audio', video: 'Video', microphone: 'Microphone', pdf: 'PdfViewer', map: 'Map' }[role];
    return { name: this.makeName(prefix, n, kind), control: CONTROL[role], props: p, children: [] };
  }

  /** A button that opens the device's barcode scanner, with the design's text. */
  private barcode(n: IRNode, place: Placement, op: number): Control {
    this.count('barcode');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const t = textDescendants(n)[0];
    p.Text = fxString(t?.text!.characters.trim() || 'Scan');
    if (t) {
      const tp: Record<string, string> = {};
      this.textProps(tp, t.text!.style, op, t);
      p.Font = tp.Font;
      p.FontWeight = tp.FontWeight;
      // Fluent-style control: size in px, like the modern controls.
      p.FontSize = num(t.text!.style.fontSize);
    }
    const r = Math.max(0, ...n.radii);
    p.BorderRadius = num(Math.min(r, n.height / 2));
    return { name: this.makeName('scn', n, 'BarcodeReader'), control: CONTROL.barcode, props: p, children: [] };
  }

  /** An address search box (needs the geospatial features turned on for the environment). */
  private addressInput(n: IRNode, place: Placement, op: number): Control {
    this.count('address');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const t = textDescendants(n)[0];
    if (t) {
      p.HintText = fxString(t.text!.characters.trim());
      const tp: Record<string, string> = {};
      this.textProps(tp, t.text!.style, op, t);
      p.Font = tp.Font;
      p.FontWeight = tp.FontWeight;
      p.FontSize = num(t.text!.style.fontSize);
      p.PaddingLeft = num(Math.max(0, this.offsetIn(n, t).x));
    }
    const s = n.strokes.find((x): x is Extract<Paint, { kind: 'solid' }> => x.kind === 'solid');
    if (s && n.strokeWeight > 0) {
      p.BorderColor = rgba(s.color, op);
      p.BorderThickness = num(n.strokeWeight);
    }
    const r = Math.max(0, ...n.radii);
    if (r > 0) p.BorderRadius = num(Math.min(r, n.height / 2));
    return { name: this.makeName('adr', n, 'Address'), control: CONTROL.address, props: p, children: [] };
  }

  /** Studio's Add picture: a picture that shows what was picked, under a see-through Add picture
   *  button with the design's words. The frame keeps the design's box. */
  private addPicture(n: IRNode, place: Placement, op: number): Control {
    this.count('addpicture');
    const w = this.wrap(n, place, []);
    const bg = this.solidFill(n, op);
    if (bg) w.props.Fill = bg;
    this.border(w.props, n, op);
    this.radius(w.props, n);
    const btnName = this.makeName('add', n, 'AddPicture');
    const imgName = this.makeName('img', n, 'Picture');
    w.children.push({
      name: imgName,
      control: CONTROL.image,
      props: { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height', Image: `${btnName}.Media`, ImagePosition: 'ImagePosition.Fill', AccessibleLabel: '""', BorderThickness: '0' },
      children: [],
    });
    const t = textDescendants(n)[0];
    const bp: Record<string, string> = { X: '0', Y: '0', Width: 'Parent.Width', Height: 'Parent.Height' };
    bp.Text = fxString(t?.text!.characters.trim() || 'Add a picture');
    bp.ChangePictureText = '""';
    if (t) this.textProps(bp, t.text!.style, op, t);
    delete bp.Italic;
    delete bp.Underline;
    delete bp.Strikethrough;
    bp.Fill = 'RGBA(0, 0, 0, 0)';
    bp.HoverFill = 'RGBA(0, 0, 0, 0.04)';
    bp.PressedFill = 'RGBA(0, 0, 0, 0.08)';
    bp.BorderThickness = '0';
    bp.BorderStyle = 'BorderStyle.None';
    bp.Align = 'Align.Center';
    bp.VerticalAlign = 'VerticalAlign.Middle';
    bp.AccessibleLabel = fxString(t?.text!.characters.trim() || 'Add a picture');
    w.children.push({ name: btnName, control: CONTROL.addmedia, props: bp, children: [] });
    return w;
  }

  // ----- charts (Phase 6, part 3) -----

  /** A column chart read back from its bars: categories under the bars, values from the numbers
   *  over them, the y axis, or the bar heights. The frame keeps its box and title. */
  private columnChart(n: IRNode, place: Placement, op: number): Control {
    this.count('columnchart');
    const ch = readColumnChart(n)!;
    const w = this.wrap(n, place, []);
    const bg = this.solidFill(n, op);
    if (bg) w.props.Fill = bg;
    this.border(w.props, n, op);
    this.radius(w.props, n);
    this.shadow(w.props, n);
    let top = 0;
    if (ch.title) {
      const off = this.offsetIn(n, ch.title);
      const t = this.label({ ...ch.title, x: off.x, y: off.y }, { kind: 'manual', x: off.x, y: off.y, pw: n.width, ph: n.height }, op, new Map());
      if (t) w.children.push(t);
      top = off.y + ch.title.height + 4;
    }
    const p: Record<string, string> = {};
    const pad = 8;
    p.X = num(pad);
    p.Y = num(top || pad);
    p.Width = `Parent.Width - ${num(pad * 2)}`;
    p.Height = `Parent.Height - ${num((top || pad) + pad)}`;
    p.Items = `Table(${ch.bars.map((b) => `{Label: ${fxString(b.label)}, Value: ${num(b.value)}}`).join(', ')})`;
    p['Items.Labels'] = 'Label';
    p['Items.Series1'] = 'Value';
    p.NumberOfSeries = '1';
    // One series takes a colour per column from the set (Studio shades them otherwise), so each bar
    // gets its own drawn colour.
    p.ItemColorSet = `[${ch.bars.map((b) => rgba(b.color, op)).join(', ')}]`;
    p.Markers = ch.valueLabels ? 'true' : 'false';
    p.GridStyle = ch.gridLines ? 'GridStyle.All' : 'GridStyle.None';
    // Studio's default draws the columns touching, with labels at 60 degrees.
    const pitch = ch.bars.length > 1 ? (ch.bars[ch.bars.length - 1].node.x - ch.bars[0].node.x) / (ch.bars.length - 1) : 0;
    const gap = pitch - ch.bars[0].node.width;
    if (gap > 0) p.ItemsGap = num(Math.round(gap));
    if (ch.bars.every((b) => b.label.length <= 8)) p.XLabelAngle = '0';
    if (ch.axisText) {
      const tp: Record<string, string> = {};
      this.textProps(tp, ch.axisText.text!.style, op, ch.axisText);
      p.Font = tp.Font;
      p.Size = tp.Size;
      p.Color = tp.Color;
    }
    p.BorderThickness = '0';
    p.AccessibleLabel = fxString(ch.title?.text?.characters.trim() || 'Chart');
    w.children.push({ name: this.makeName('cht', n, 'ColumnChart'), control: CONTROL.columnchart, props: p, children: [] });
    return w;
  }

  /** The pie of a pie chart, with the slices its legend lists. */
  private pieChart(n: IRNode, pc: PieChartData, place: Placement, op: number): Control {
    this.count('piechart');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.Items = `Table(${pc.slices.map((s) => `{Label: ${fxString(s.label)}, Value: ${num(s.value)}}`).join(', ')})`;
    p['Items.Labels'] = 'Label';
    p['Items.Series'] = 'Value';
    p.ItemColorSet = `[${pc.slices.map((s) => rgba(s.color, op)).join(', ')}]`;
    // The design's legend says what each slice is, so the slices carry no labels of their own.
    p.ShowLabels = 'false';
    p.ItemBorderThickness = '0';
    p.BorderThickness = '0';
    const tp: Record<string, string> = {};
    this.textProps(tp, pc.legendText.text!.style, op, pc.legendText);
    p.Font = tp.Font;
    p.Size = tp.Size;
    p.Color = tp.Color;
    return { name: this.makeName('pie', n, 'PieChart'), control: CONTROL.piechart, props: p, children: [] };
  }

  /** A formatted text editor, starting with the text the design shows. */
  private richEditor(n: IRNode, place: Placement, op: number): Control {
    this.count('richeditor');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const body = textDescendants(n).filter((t) => t.height > 0).sort((a, b) => b.text!.characters.length - a.text!.characters.length)[0];
    p.Default = body ? fxString(body.text!.characters) : '""';
    return { name: this.makeName('rte', n, 'RichText'), control: CONTROL.richeditor, props: p, children: [] };
  }

  // ----- more input controls -----

  /** Combo box, radio group, slider and rating, read from how the Figma layer is drawn. */
  private choiceControl(role: Role, n: IRNode, place: Placement, op: number): Control {
    this.count(role);
    const p: Record<string, string> = {};
    this.place(p, n, place);
    const texts = textDescendants(n);
    const all = descendants(n);
    const round = (d: IRNode) => d.type === 'ELLIPSE' || (d.radii.some((r) => r >= Math.min(d.width, d.height) / 2 - 1) && Math.abs(d.width - d.height) <= 2);
    const solid = (d: IRNode) => (d.fills.find((f) => f.kind === 'solid') as Extract<Paint, { kind: 'solid' }> | undefined)?.color ?? null;
    if (texts[0]) this.textProps(p, texts[0].text!.style, op, texts[0]);
    if (role === 'combobox') {
      const hint = texts[0]?.text?.characters ?? '';
      const items = `[${fxString(hint || 'Option 1')}]`;
      p.Items = items;
      // Studio fills these from its ComboBoxSample data unless they are set: point them at Items.
      p.DisplayFields = '["Value"]';
      p.SearchFields = '["Value"]';
      p.SearchItems = `Search(${items}, Self.SearchText, Value)`;
      if (hint) p.InputTextPlaceholder = fxString(hint);
      p.SelectMultiple = /multi/i.test(`${n.name} ${n.componentName ?? ''}`) ? 'true' : 'false';
      const fill = this.solidFill(n, op);
      if (fill) p.Fill = fill;
      this.border(p, n, op);
      return { name: this.makeName('cmb', n, 'ComboBox'), control: CONTROL.combobox, props: p, children: [] };
    }
    if (role === 'radio') {
      const items = texts.map((t) => t.text!.characters.trim()).filter(Boolean);
      p.Items = `[${items.map(fxString).join(', ')}]`;
      // The chosen option has a dot: a round layer with a smaller round layer inside.
      const pos = (d: IRNode) => this.offsetIn(n, d);
      const circles = all.filter((d) => round(d) && d.width <= 32);
      const dots = circles.filter((c) => circles.some((o) => o !== c && o.width > c.width + 2 && Math.abs(pos(o).x + o.width / 2 - (pos(c).x + c.width / 2)) < 3 && Math.abs(pos(o).y + o.height / 2 - (pos(c).y + c.height / 2)) < 3));
      if (dots[0]) {
        const d = pos(dots[0]);
        const near = texts.slice().sort((a, b) => Math.hypot(pos(a).x - d.x, pos(a).y - d.y) - Math.hypot(pos(b).x - d.x, pos(b).y - d.y))[0];
        if (near) p.Default = fxString(near.text!.characters.trim());
        const c = solid(dots[0]);
        if (c) p.RadioSelectionFill = rgba(c, op);
      }
      const xs = texts.map((t) => pos(t).x), ys = texts.map((t) => pos(t).y);
      const horizontal = texts.length > 1 && Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
      p.Layout = horizontal ? 'Layout.Horizontal' : 'Layout.Vertical';
      if (circles[0]) p.RadioSize = num(Math.max(...circles.map((c) => c.width)));
      this.zeroPadding(p);
      return { name: this.makeName('rad', n, 'Radio'), control: CONTROL.radio, props: p, children: [] };
    }
    if (role === 'slider') {
      const vertical = n.height > n.width;
      const len = vertical ? n.height : n.width;
      const knob = all.filter(round).sort((a, b) => b.width - a.width)[0];
      const bars = all.filter((d) => d !== knob && solid(d) && !round(d)).sort((a, b) => (vertical ? b.height - a.height : b.width - a.width));
      const value = knob ? (vertical ? 1 - (this.offsetIn(n, knob).y + knob.height / 2) / len : (this.offsetIn(n, knob).x + knob.width / 2) / len) : 0.5;
      p.Min = '0';
      p.Max = '100';
      p.Default = num(Math.round(Math.max(0, Math.min(1, value)) * 100));
      p.Layout = vertical ? 'Layout.Vertical' : 'Layout.Horizontal';
      p.ShowValue = 'false';
      if (bars[0]) p.RailFill = rgba(solid(bars[0]), op);
      if (bars[1]) p.ValueFill = rgba(solid(bars[1]), op);
      if (knob && solid(knob)) p.HandleFill = rgba(solid(knob), op);
      return { name: this.makeName('sld', n, 'Slider'), control: CONTROL.slider, props: p, children: [] };
    }
    // rating: stars filled with the first star's color count as the value
    const stars = n.children.filter((c) => c.visible);
    const colorOf = (d: IRNode) => JSON.stringify(solid(d) ?? solid(descendants(d).find((x) => solid(x)) ?? d));
    const first = colorOf(stars[0]);
    let value = 0;
    while (value < stars.length && colorOf(stars[value]) === first) value++;
    p.Max = String(stars.length);
    p.Default = String(value === stars.length && new Set(stars.map(colorOf)).size === 1 ? stars.length : value);
    p.ShowValue = 'false';
    const fc = solid(stars[0]) ?? solid(descendants(stars[0]).find((x) => solid(x)) ?? stars[0]);
    if (fc) p.RatingFill = rgba(fc, op);
    return { name: this.makeName('rtg', n, 'Rating'), control: CONTROL.rating, props: p, children: [] };
  }

  // ----- tables -----

  /** A modern Data Grid for a drawn table (header row + text rows). Checked in Studio 2026-12-17:
   *  an imported app shows the rows; the grid lists its column children last to first; the grid has
   *  no TabIndex, BorderRadius, FontWeight or header styling, columns have no Align. */
  /** "Order form {Orders}" (or "Order details {Orders}"): Studio's Edit (or Display) form for a
   *  linked list or table, with a data card for each {Orders.Field} layer, placed as drawn. */
  private dataForm(n: IRNode, place: Placement): Control | null {
    const ref = parseDataName(n.name);
    if (!ref || ref.field) return null;
    const mode = formKind(stripDataName(n.name).replace(TAG_RE, ' '));
    if (!mode) return null;
    const link = findLink(this.o.sharePoint, ref.source);
    if (!link) {
      this.warn(`"${n.name}" looks like a form, but {${ref.source}} is not linked to a SharePoint list or Dataverse table, so it was drawn as it is.`, n, 'Link the source in Settings (Data) to get a working form.', 'info');
      return null;
    }
    // The {Source.Field} layers inside, in reading order, each with its spot in the frame.
    const found: { field: string; x: number; y: number }[] = [];
    const walk = (k: IRNode, ox: number, oy: number) => {
      for (const c of k.children) {
        const r = parseDataName(c.name);
        if (r?.field && r.source.toLowerCase() === ref.source.toLowerCase()) {
          if (!found.some((f) => f.field.toLowerCase() === r.field!.toLowerCase())) found.push({ field: r.field, x: ox + c.x, y: oy + c.y });
        } else walk(c, ox + c.x, oy + c.y);
      }
    };
    walk(n, 0, 0);
    if (!found.length) {
      this.warn(`"${n.name}": a form needs {${ref.source}.Field} layers inside it for its fields; it was drawn as it is.`, n, `Name each field layer like {${ref.source}.Title}.`);
      return null;
    }
    found.sort((a, b) => a.y - b.y || a.x - b.x);
    const grid = cardGrid(found);
    const width = n.width / grid.columns;
    const v = itemVar(link.source);
    const cards: Control[] = [];
    const skipped: string[] = [];
    const guessed: string[] = [];
    found.forEach((f, i) => {
      const nm = (suffix: string, prefix: string) => this.makeName(prefix, null, `${f.field} ${suffix}`.trim());
      const names = { card: nm('Card', 'crd'), key: nm('Name', 'lbl'), value: nm(mode === 'edit' ? 'Value' : 'Text', mode === 'edit' ? 'val' : 'lbl'), error: nm('Error', 'lbl'), star: nm('Required', 'lbl') };
      const card = dataCard(link, f.field, mode, names, { ...grid.cells[i], width });
      if (!card) return skipped.push(f.field);
      if (mode === 'display') {
        card.children = card.children.filter((c) => c.metadataKey === 'FieldName' || c.metadataKey === 'FieldValue');
        [names.error, names.star].forEach((x) => this.names.delete(x.toLowerCase()));
      }
      const iname = internalName(link, f.field);
      if (iname.guessed) guessed.push(`${fieldColumn(link, f.field).column} = ${iname.name}`);
      cards.push(card as Control);
    });
    if (!cards.length) return null;
    const name = this.makeName('frm', { ...n, name: stripDataName(n.name) || `${ref.source} form` }, 'Form');
    const p: Record<string, string> = {};
    this.place(p, n, place);
    p.DataSource = listIdent(link);
    p.Item = v;
    p.NumberOfColumns = String(grid.columns);
    if (mode === 'edit') p.DefaultMode = `If(IsBlank(${v}), FormMode.New, FormMode.Edit)`;
    this.count(mode === 'edit' ? 'editform' : 'displayform');
    this.dataForms.push({ name, link, mode });
    if (skipped.length)
      this.warn(`${name}: ${skipped.join(', ')} ${skipped.length > 1 ? 'are' : 'is a'} ${skipped.map((f) => fieldColumn(link, f).type).join('/')} column${skipped.length > 1 ? 's' : ''} this form can't add yet; ${skipped.length > 1 ? 'they were' : 'it was'} left out.`, n, `Add ${skipped.length > 1 ? 'them' : 'it'} in Studio: select the form, then Edit fields > Add field.`, 'info');
    const what = mode === 'edit' ? 'Edit form' : 'Display form';
    this.data.push({
      control: name,
      property: 'Item',
      source: link.source,
      field: null,
      todo: guessed.length
        ? `${what} for ${listName(link)}: shows ${v} (${mode === 'edit' ? 'a new item when blank' : 'the item a gallery opened'}). The internal column names were guessed (${guessed.join(', ')}); if a card shows no value or doesn't save, add the field again in Edit fields, or give its internal name in the link settings.`
        : `${what} for ${listName(link)}: shows ${v} (${mode === 'edit' ? 'a new item when blank' : 'the item a gallery opened'}).`,
      linked: true,
      done: !guessed.length,
    });
    const control: Control = { name, control: mode === 'edit' ? FORM_CONTROL : FORM_VIEWER, props: p, children: cards, layout: 'Vertical' };
    if (mode === 'edit') control.variant = 'Classic';
    return control;
  }

  private dataGrid(parent: IRNode, t: TableData, layout: AutoLayout | null, op: number): Control {
    this.count('datagrid');
    const last = t.rows[t.rows.length - 1];
    const box: IRNode = { ...t.header, height: last.y + last.height - t.header.y };
    const place: Placement = layout ? { kind: 'auto', parent: layout } : { kind: 'manual', x: box.x, y: box.y, pw: parent.width, ph: parent.height };
    const p: Record<string, string> = {};
    this.place(p, box, place);
    const row = (v: string[]) => '{' + t.columns.map((c, i) => `${fxIdent(c.field)}: ${fxString(v[i])}`).join(', ') + '}';
    p.Items = `Table(${t.values.map(row).join(', ')})`;
    const s = t.sample.text!.style;
    const tp: Record<string, string> = {};
    this.textProps(tp, s, op * t.sample.opacity, t.sample);
    if (tp.Font?.startsWith('Font.')) p.Font = tp.Font;
    const pt = Number(tp.Size);
    if (Number.isFinite(pt)) p.Size = String(Math.round((pt * 4) / 3));
    p.Color = tp.Color;
    p.Fill = this.solidFill(t.rows[0], op) ?? this.solidFill(parent, op) ?? 'RGBA(0, 0, 0, 0)';
    p.BorderThickness = '0';
    p.ShowSelector = 'false';
    p.AccessibleLabel = fxString(isGenericName(parent.name) ? 'Table' : stripDataName(parent.name).replace(TAG_RE, '').trim() || 'Table');
    const name = this.makeName('grd', parent, 'Table');
    this.sources[name] = t.header.id;
    const columns: Control[] = t.columns.map((c) => {
      const cn = this.makeName('col', { ...c.titleNode, name: c.title }, 'Column');
      return {
        name: cn,
        control: CONTROL.gridColumn,
        variant: 'Textual',
        props: {
          FieldDisplayName: fxString(c.title),
          FieldName: fxString(c.field),
          FieldVariantName: '"textualColumn"',
          Text: `ThisItem.${fxIdent(c.field)}`,
          Width: num(c.width),
        },
        children: [],
        locked: true,
      };
    });
    return { name, control: CONTROL.dataGrid, props: p, children: columns.reverse() };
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

    const link = findLink(this.o.sharePoint, source);
    if (link) {
      // Rows read the list: only {Source.Field} layers have columns; other per-row differences in
      // the drawing were sample data, so every row takes the first row's look.
      const dropped = fields.filter((f) => !named.has(f.idx) || f.kind === 'fill' || f.kind === 'color' || (f.kind !== 'text' && fieldColumn(link, f.name).type !== 'hyperlink'));
      if (dropped.length)
        this.warn(`"${parent.name}": rows read ${listName(link)}, so ${dropped.map((f) => f.name).join(', ')} (different in each drawn row but not named {${source}.Field}) show the first row's look.`, parent, `Name those layers {${source}.Column} to show a column, or set them with a formula on ThisItem.`, 'info');
      const keep = fields.filter((f) => !dropped.includes(f));
      fields.length = 0;
      fields.push(...keep);
    }
    const bind: Bindings = new Map();
    for (const f of fields) if (f.kind !== 'color') {
      const col = link ? fieldColumn(link, f.name) : null;
      bind.set(tFlat[f.idx].id + (f.kind === 'fill' ? '#fill' : ''), col ? (f.kind === 'text' ? displayFx('ThisItem', col.column, col.type, link?.kind) : `ThisItem.${fxIdent(col.column)}`) : `ThisItem.${fxIdent(f.name)}`);
    }

    // Tabs and nav items: one row looks selected. Its look follows a variable each row's click sets.
    const selIdx = link ? -1 : selectedRow(items, parent.name);
    for (const it of items) {
      this.selection.delete(it.id);
      this.extraActions.delete(it.id);
    }
    if (selIdx >= 0) {
      this.count('selectable');
      const other = selIdx === 0 ? 1 : 0;
      const variable = this.makeName('locSel', parent, 'List');
      let keyField = fields.find((f) => f.kind === 'text' && new Set(per.map((r) => r[f.idx]?.text?.characters)).size === items.length);
      if (!keyField) {
        keyField = { name: 'Key', kind: 'text', idx: -1 };
        fields.push(keyField);
      }
      const keyOf = (row: number) => (keyField!.idx < 0 ? String(row + 1) : applyCase(per[row][keyField!.idx].text!.characters, per[row][keyField!.idx].text!.style.textCase));
      const cond = `Coalesce(${variable}, ${fxString(keyOf(selIdx))}) = ThisItem.${fxIdent(keyField.name)}`;
      tFlat.forEach((node, idx) => {
        const a = per[selIdx][idx];
        const b = per[other][idx];
        if (!a || !b) return;
        if (node.type === 'TEXT') {
          const ca = rgba(a.text!.style.color, op), cb = rgba(b.text!.style.color, op);
          if (ca !== cb) bind.set(node.id + '#color', `If(${cond}, ${ca}, ${cb})`);
        } else if (classify(node, this.o) !== 'vector') {
          const fa = this.solidFill(a, op) ?? 'RGBA(0, 0, 0, 0)', fb = this.solidFill(b, op) ?? 'RGBA(0, 0, 0, 0)';
          if (fa !== fb) {
            bind.set(node.id + '#fill', `If(${cond}, ${fa}, ${fb})`);
            const i = fields.findIndex((f) => f.kind === 'fill' && f.idx === idx);
            if (i >= 0) fields.splice(i, 1);
          }
        }
      });
      this.extraActions.set(template.id, [`UpdateContext({${variable}: ThisItem.${fxIdent(keyField.name)}})`]);
    }
    if (bind.size === 0) bind.set('__gallery__', 'true'); // prevents nested gallery detection

    const rows = per.map((f, row) => {
      const cols = fields.map((fd) => {
        if (fd.idx < 0) return `${fd.name}: ${fxString(String(row + 1))}`;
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
    let itemsFx = link ? listIdent(link) : `Table(\n${rows.map((r) => '  ' + r).join(',\n')}\n)`;
    if (source && !link) itemsFx = `${fxComment(`Sample rows from Figma. For live data replace this with ${fxIdent(source)}`)}\n${itemsFx}`;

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
    if (link) {
      this.linkedGalleries.push({ gallery: galName, link, fields: fields.filter((f) => f.kind === 'text').map((f) => f.name) });
      this.data.push({ control: galName, property: 'Items', source, field: null, todo: `Reads ${listName(link)}${cols ? ` (the rows show ${cols})` : ''}.`, linked: true, done: true });
      return { name: galName, control: CONTROL.gallery, variant: vertical ? 'Vertical' : 'Horizontal', props: p, children: item ? [item] : [] };
    }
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
  if (n && TAG_RE.test(n.name)) n = { ...n, name: n.name.replace(TAG_RE, ' ').trim() };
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
