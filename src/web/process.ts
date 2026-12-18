// Process: hands the converted app to the process server (helper/process-server.mjs), which may
// run on this computer or another one, and takes the finished files back.
import type { Output, OutFile } from './pipeline';

export const DEFAULT_SERVER = 'http://127.0.0.1:47615';

export interface Server { url: string; key: string }
export interface ServerStatus {
  ok: boolean; version?: string; signedIn?: boolean; powerlibs?: boolean; busy?: boolean; detail?: string;
  /** How the check went: 'ok', 'unreachable', 'key' (wrong or missing key), 'blocked' (this page is not allowed). */
  reach: 'ok' | 'unreachable' | 'key' | 'blocked';
}
export interface ProcessEvent { kind: 'status' | 'tool' | 'command' | 'edit' | 'message' | 'thinking' | 'error'; text: string }
export interface ProcessResult { summary: string; files: { name: string; text: string; unchanged?: boolean }[]; msapp?: string }

const auth = (s: Server) => ({ authorization: `Bearer ${s.key}` });
const clean = (url: string) => url.trim().replace(/\/+$/, '');

export async function serverStatus(s: Server, timeoutMs = 6000): Promise<ServerStatus> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${clean(s.url)}/health`, { headers: auth(s), signal: ctrl.signal });
    if (r.status === 401) return { ok: false, reach: 'key' };
    if (r.status === 403) return { ok: false, reach: 'blocked' };
    if (!r.ok) return { ok: false, reach: 'unreachable', detail: `The server answered ${r.status}.` };
    return { ...(await r.json()), reach: 'ok' };
  } catch {
    return { ok: false, reach: 'unreachable' };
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
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => {
  const t = setTimeout(ok, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
});

async function errorOf(r: Response): Promise<string> {
  try {
    return (await r.json()).error ?? `The server answered ${r.status}.`;
  } catch {
    return `The server answered ${r.status}.`;
  }
}

/** Starts a run and reports its progress until the finished files come back. Aborting stops the run. */
export async function processOutput(s: Server, name: string, o: Output, notes: string, onEvent: (e: ProcessEvent) => void, signal: AbortSignal, pollMs = 1500): Promise<ProcessResult> {
  const base = clean(s.url);
  const files = o.files.filter((f) => f.kind !== 'all').map((f) => ({ name: f.name, text: f.text }));
  const body = { name, notes, files, msapp: o.app ? toBase64(o.app.bytes) : undefined };
  const r = await fetch(`${base}/jobs`, { method: 'POST', headers: { ...auth(s), 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  if (!r.ok) throw new Error(await errorOf(r));
  const { id } = await r.json();
  const stop = () => { fetch(`${base}/jobs/${id}/stop`, { method: 'POST', headers: auth(s) }).catch(() => undefined); };
  signal.addEventListener('abort', stop, { once: true });
  let after = 0;
  let misses = 0;
  for (;;) {
    if (signal.aborted) throw new Error('Stopped.');
    let j: { state: string; events: ProcessEvent[]; next: number; error?: string; result?: ProcessResult };
    try {
      const p = await fetch(`${base}/jobs/${id}?after=${after}`, { headers: auth(s), signal });
      if (!p.ok) throw new Error(await errorOf(p));
      j = await p.json();
      misses = 0;
    } catch (e) {
      if (signal.aborted) throw new Error('Stopped.');
      // A dropped check is retried; the run carries on on the server.
      if (++misses >= 8) throw e instanceof Error ? e : new Error(String(e));
      await wait(pollMs * 2, signal);
      continue;
    }
    for (const e of j.events) onEvent(e);
    after = j.next;
    if (j.state === 'done' && j.result) return { summary: j.result.summary ?? '', files: j.result.files ?? [], msapp: j.result.msapp };
    if (j.state === 'failed' || j.state === 'stopped') throw new Error(j.error || 'The run did not finish.');
    await wait(pollMs, signal);
  }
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

/** The output with the server's files in place of the converted ones. */
export function applyResult(o: Output, r: ProcessResult): { output: Output; changed: string[] } {
  const files: OutFile[] = o.files.map((f) => ({ ...f }));
  const changed: string[] = [];
  const byName = new Map(r.files.map((f) => [f.name, f]));
  const appMode = !!r.msapp;

  // Every component and screen the server sent back, keyed by name.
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

  // All screens: the screens in their order, then any screen the server added.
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
