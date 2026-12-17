// Builds a whole Power Apps app file (.msapp) that opens in Studio: Apps > Import app > From file,
// or Open > Browse. It is a blank app saved from Studio with our screens, App.Formulas and settings
// written as Src/*.pa.yaml, plus packed.json telling Studio to load the app from that YAML
// (the same thing `pac canvas pack --layout SourceCode` does).

import type { ScreenResult } from './convert';
import { MSAPP_TEMPLATE } from './msapp-template';
import { toYaml, componentDefYaml, yamlText } from './yaml';
import { themeOnStart } from './variables';
import { resolveLayout, layoutAppProps, type ResolvedLayout } from './applayout';
import { listDataSource, sharePointConnection, type SpList } from './sharepoint';
import { appSettingsProps, appPropsYaml, hexToRgba, cleanLocale, type AppSettings } from './appsettings';

export interface MsappOptions {
  /** App name shown in Studio and on the Apps list. */
  appName: string;
  /** Screens in order; the first is the start screen. */
  screens: ScreenResult[];
  /** App.Formulas text (named formulas), if any. */
  formulas?: string;
  /** true (default): App layout Responsive, so screens follow the device size. */
  responsive?: boolean;
  /** Fixed size for a non-responsive app; defaults to the first screen's design size. */
  width?: number;
  height?: number;
  /** Device, size and orientation (see applayout.ts). Wins over responsive/width/height. */
  layout?: ResolvedLayout;
  /** Description, tile colour, language, error handling, exit prompt (see appsettings.ts). */
  settings?: AppSettings;
  /** SharePoint lists to add as data sources (Data panel), with their connection. */
  sharePoint?: SpList[];
  /** Id of an existing SharePoint connection in the environment, if known. */
  sharePointConnectionId?: string;
  /** For tests: fixed ids and time. */
  ids?: { app: string; file: string };
  now?: Date;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

// Figma's plugin sandbox has no TextEncoder or btoa, so both are done by hand.
const enc = {
  encode(s: string): Uint8Array {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d < 0xe000) {
          c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
          i++;
        }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  },
};

function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

function b64(s: string): string {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const b = enc.encode(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += A[(n >> 18) & 63] + A[(n >> 12) & 63] + (i + 1 < b.length ? A[(n >> 6) & 63] : '=') + (i + 2 < b.length ? A[n & 63] : '=');
  }
  return out;
}

const SRC_HEADER =
  '# Generated from Figma by figma-to-powerapps.\n';

function appSource(formulas: string | undefined, start: string, extra: Record<string, string> = {}): string {
  let out = 'App:\n  Properties:\n';
  const f = (formulas ?? '').trimEnd();
  if (f) {
    out += '    Formulas: |-\n' + yamlText(f).split('\n').map((l, i) => '      ' + (i === 0 ? '=' : '') + l).join('\n') + '\n';
  }
  const onStart = themeOnStart(formulas);
  if (onStart) out += `    OnStart: =${onStart}\n`;
  out += `    StartScreen: =${start}\n`;
  out += '    Theme: =PowerAppsTheme\n';
  out += appPropsYaml(extra);
  return SRC_HEADER + out;
}

/** The files of the .msapp, in the order Studio writes them. */
export function msappFiles(o: MsappOptions): ZipEntry[] {
  if (!o.screens.length) throw new Error('No screens to put in the app.');
  const screens = o.screens.filter((s) => s.kind === 'screen');
  if (screens.length !== o.screens.length) throw new Error('A whole app needs Screen output, not Container.');
  const first = screens[0];
  const layout = o.layout ?? resolveLayout(
    {
      fit: o.responsive === false ? 'fixed' : 'responsive',
      size: o.width && o.height ? 'custom' : 'design',
      width: o.width,
      height: o.height,
    },
    [{ name: first.name, width: first.width, height: first.height }],
  );
  const now = o.now ?? new Date();
  const ids = o.ids ?? { app: uuid(), file: uuid() };
  const files: Record<string, string> = { ...MSAPP_TEMPLATE };

  const props = JSON.parse(files['Properties.json']);
  props.Name = b64(o.appName) + '.msapp';
  props.Id = ids.app;
  props.FileID = ids.file;
  props.DocumentLayoutScaleToFit = layout.scaleToFit;
  props.DocumentLayoutMaintainAspectRatio = layout.lockAspect;
  props.DocumentLayoutLockOrientation = layout.lockOrientation;
  props.DocumentLayoutWidth = layout.width;
  props.DocumentLayoutHeight = layout.height;
  props.DocumentLayoutOrientation = layout.orientation;
  // Studio's Tablet format with a custom size keeps Figma's pixels (see applayout.ts).
  props.DocumentAppType = 'DesktopOrTablet';
  props.ControlCount = {};
  if (o.settings?.description) props.AppDescription = o.settings.description.slice(0, 2000);
  if (o.sharePoint?.length) {
    const refs = JSON.parse(props.LocalConnectionReferences || '{}');
    Object.assign(refs, sharePointConnection(o.sharePoint, o.sharePointConnectionId));
    props.LocalConnectionReferences = JSON.stringify(refs);
    const ds = JSON.parse(files['References/DataSources.json']);
    for (const l of o.sharePoint) ds.DataSources.push(listDataSource(l, now));
    files['References/DataSources.json'] = JSON.stringify(ds);
  }
  files['Properties.json'] = JSON.stringify(props);

  const pub = JSON.parse(files['Resources/PublishInfo.json']);
  pub.AppName = o.appName;
  const tile = hexToRgba(o.settings?.color);
  if (tile) pub.BackgroundColor = tile;
  const locale = cleanLocale(o.settings?.locale);
  if (locale) pub.UserLocale = locale;
  files['Resources/PublishInfo.json'] = JSON.stringify(pub);

  // The blank app's own screen; Studio rebuilds controls from Src, so it is left out.
  for (const k of Object.keys(files)) if (k.startsWith('Controls/') && k !== 'Controls/1.json') delete files[k];

  files['Src/App.pa.yaml'] = appSource(o.formulas, first.name, { ...layoutAppProps(layout), ...appSettingsProps(o.settings) });
  // A click that goes to a frame not in this app would be a formula error in Studio, so it tells
  // the user which screen to add instead.
  const known = new Set(screens.map((s) => s.name));
  const fixNav = (y: string) =>
    y.replace(/Navigate\(([A-Za-z_][A-Za-z0-9_]*), ScreenTransition\.None\)/g, (m, t: string) =>
      known.has(t) ? m : `Notify("Add the ${t} screen to make this work.", NotificationType.Information)`);
  // Canvas components live in Src/Components, one file each; screens refer to them by name.
  const defs = new Map<string, NonNullable<ScreenResult['components']>[number]>();
  for (const s of screens) for (const d of s.components ?? []) defs.set(d.name, d);
  for (const s of screens) files[`Src/${s.name}.pa.yaml`] = SRC_HEADER + fixNav(toYaml({ ...s, components: [] }, false));
  for (const d of defs.values()) files[`Src/Components/${d.name}.pa.yaml`] = SRC_HEADER + 'ComponentDefinitions:\n' + fixNav(componentDefYaml(d));
  files['Src/_EditorState.pa.yaml'] = SRC_HEADER + 'EditorState:\n  ScreensOrder:\n' + screens.map((s) => `    - ${s.name}\n`).join('') +
    (defs.size ? '  ComponentDefinitionsOrder:\n' + [...defs.keys()].map((n) => `    - ${n}\n`).join('') : '');
  files['packed.json'] = JSON.stringify(
    {
      PackedStructureVersion: '0.1',
      LastPackedDateTimeUtc: now.toISOString().replace(/\.\d+Z$/, 'Z'),
      PackingClient: { Name: 'figma-to-powerapps', Version: '0.4.0' },
      LoadConfiguration: { LoadFromYaml: true },
    },
    null,
    2,
  );
  return Object.entries(files).map(([name, text]) => ({ name, data: enc.encode(text) }));
}

/** The .msapp as bytes. */
export function buildMsapp(o: MsappOptions): Uint8Array {
  return zipStore(msappFiles(o), o.now);
}

// ---------- minimal ZIP writer (stored entries) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A zip with uncompressed entries; every unzip tool and Power Apps read these. */
export function zipStore(files: ZipEntry[], when: Date = new Date()): Uint8Array {
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true); // UTF-8 names
    h.setUint16(10, dosTime, true);
    h.setUint16(12, dosDate, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(12, dosTime, true);
    c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
