// Process: hands the converted app to the helper on this computer (helper/codex-helper.mjs),
// which runs Codex with the PowerLibs MCP server, and takes the finished files back.
import type { Output, OutFile } from './pipeline';

export const DEFAULT_HELPER = 'http://127.0.0.1:47615';

export interface HelperStatus {
  ok: boolean; version?: string; codex?: string; signedIn?: boolean; chatgpt?: boolean; powerlibs?: boolean;
  busy?: boolean; problem?: string; detail?: string;
}
export interface ProcessEvent { kind: 'status' | 'tool' | 'command' | 'edit' | 'message' | 'thinking' | 'error'; text: string }
export interface ProcessResult { summary: string; files: { name: string; text: string; unchanged?: boolean }[]; msapp?: string }

export async function helperStatus(base: string, timeoutMs = 4000): Promise<HelperStatus | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${base}/health`, { signal: ctrl.signal });
    if (!r.ok) return { ok: false, detail: (await r.text()).slice(0, 300) };
    return (await r.json()) as HelperStatus;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const toBase64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s: string) => {
  const b = atob(s);
  const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
};

/** Sends the app and streams Codex's progress until the finished files come back. */
export async function processOutput(base: string, name: string, o: Output, notes: string, onEvent: (e: ProcessEvent) => void, signal: AbortSignal): Promise<ProcessResult> {
  const files = o.files.filter((f) => f.kind !== 'all').map((f) => ({ name: f.name, text: f.text }));
  const body = { name, notes, files, msapp: o.app ? toBase64(o.app.bytes) : undefined };
  const r = await fetch(`${base}/process`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  if (!r.ok || !r.body) {
    let msg = `The helper answered ${r.status}.`;
    try { msg = (await r.json()).error ?? msg; } catch { /* plain answer */ }
    throw new Error(msg);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += dec.decode(value, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop() ?? '';
    for (const l of lines) {
      if (!l.trim()) continue;
      const ev = JSON.parse(l);
      if (ev.kind === 'done') return { summary: ev.summary ?? '', files: ev.files ?? [], msapp: ev.msapp };
      if (ev.kind === 'failed') throw new Error(ev.text || 'Codex could not finish.');
      onEvent(ev as ProcessEvent);
    }
  }
  throw new Error('The helper stopped before Codex finished. Is it still running?');
}

// ---------- putting the files back ----------

/** Splits Power Apps source YAML into its top-level sections and their named entries. */
export function sections(text: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  let sec: Map<string, string> | null = null;
  let key = '';
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const top = line.match(/^([A-Za-z]\w*):\s*$/);
    if (top) {
      sec = out.get(top[1]) ?? new Map();
      out.set(top[1], sec);
      key = '';
      continue;
    }
    if (!sec) continue;
    const entry = line.match(/^ {2}(\S.*?):\s*$/);
    if (entry) {
      key = entry[1].replace(/^(['"])(.*)\1$/, '$2');
      sec.set(key, line + '\n');
    } else if (key) sec.set(key, sec.get(key)! + line + '\n');
  }
  for (const s of out.values()) for (const [k, v] of s) s.set(k, v.replace(/\n+$/, '\n'));
  return out;
}

const join = (title: string, entries: string[]) => (entries.length ? `${title}:\n${entries.join('')}` : '');
const headerOf = (text: string) => (text.match(/^(#[^\n]*\n)+/)?.[0] ?? '');

/** The Formulas block of an App.pa.yaml, as App.Formulas text. */
export function formulasOf(appYaml: string): string | null {
  const lines = appYaml.replace(/\r\n/g, '\n').split('\n');
  const i = lines.findIndex((l) => /^ {4}Formulas:\s*\|[-+]?\s*$/.test(l));
  if (i < 0) {
    const one = lines.find((l) => /^ {4}Formulas:\s*=/.test(l));
    return one ? one.replace(/^ {4}Formulas:\s*=/, '') : null;
  }
  const body: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() && !l.startsWith('      ')) break;
    body.push(l.slice(6));
  }
  while (body.length && !body[body.length - 1].trim()) body.pop();
  if (body[0]?.startsWith('=')) body[0] = body[0].slice(1);
  return body.join('\n');
}

function withFormulas(appYaml: string, formulas: string): string {
  const block = '    Formulas: |-\n' + formulas.split('\n').map((l, i) => '      ' + (i === 0 ? '=' : '') + l).join('\n') + '\n';
  const lines = appYaml.split('\n');
  const i = lines.findIndex((l) => /^ {4}Formulas:/.test(l));
  if (i < 0) return appYaml.replace(/^( {2}Properties:\n)/m, `$1${block}`);
  let j = i + 1;
  while (j < lines.length && (!lines[j].trim() || lines[j].startsWith('      '))) j++;
  return [...lines.slice(0, i), block.trimEnd(), ...lines.slice(j)].join('\n');
}

/** The output with Codex's files in place of the converted ones. */
export function applyResult(o: Output, r: ProcessResult): { output: Output; changed: string[] } {
  const files: OutFile[] = o.files.map((f) => ({ ...f }));
  const changed: string[] = [];
  const byName = new Map(r.files.map((f) => [f.name, f]));
  const appMode = !!r.msapp;

  // Every component and screen Codex left, keyed by name.
  const comps = new Map<string, string>();
  const screens = new Map<string, string>();
  const read = (text: string) => {
    const s = sections(text);
    for (const [k, v] of s.get('ComponentDefinitions') ?? []) comps.set(k, v);
    for (const [k, v] of s.get('Screens') ?? []) screens.set(k, v);
  };
  if (appMode) for (const f of r.files) if (/^Src\/.*\.pa\.yaml$/.test(f.name) && f.name !== 'Src/App.pa.yaml' && !f.name.startsWith('Src/_')) read(f.text);

  for (const f of files) {
    if (f.kind === 'screen') {
      if (appMode) {
        const name = [...sections(f.text).get('Screens')?.keys() ?? []][0];
        const now = name ? screens.get(name) : undefined;
        if (!name || !now) continue;
        const used = [...comps.entries()].filter(([k]) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(now)).map(([, v]) => v);
        const text = headerOf(f.text) + join('ComponentDefinitions', used) + join('Screens', [now]);
        if (text !== f.text) { f.text = text; changed.push(f.label); }
      } else {
        const got = byName.get(f.name);
        if (got && got.text !== f.text) { f.text = got.text; changed.push(f.label); }
        if (got) read(got.text);
      }
    } else if (f.name === 'App.Formulas.txt' || f.name === 'App.pa.yaml') {
      let text = f.text;
      if (appMode) {
        const app = byName.get('Src/App.pa.yaml');
        const formulas = app ? formulasOf(app.text) : null;
        if (formulas != null) text = f.name === 'App.Formulas.txt' ? formulas + (f.text.endsWith('\n') ? '\n' : '') : withFormulas(f.text, formulas);
      } else text = byName.get(f.name)?.text ?? f.text;
      if (text !== f.text) { f.text = text; changed.push(f.label); }
    }
  }
  if (!appMode) for (const f of files) if (f.kind === 'screen' && !byName.has(f.name)) read(f.text);

  // All screens: the screens in their order, then any screen Codex added.
  const all = files.find((f) => f.kind === 'all');
  if (all) {
    const order = [...sections(all.text).get('Screens')?.keys() ?? []];
    for (const k of screens.keys()) if (!order.includes(k)) order.push(k);
    const text = headerOf(all.text) + join('ComponentDefinitions', [...comps.values()]) + join('Screens', order.filter((k) => screens.has(k)).map((k) => screens.get(k)!));
    if (text !== all.text) { all.text = text; if (!changed.length) changed.push(all.label); }
  }
  const out: Output = { ...o, files };
  if (r.msapp && o.app) {
    out.app = { ...o.app, bytes: fromBase64(r.msapp) };
    out.solution = undefined;
  }
  return { output: out, changed };
}
