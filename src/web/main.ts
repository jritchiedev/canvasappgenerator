// Page script for the GitHub Pages converter.

import { FigmaApi, parseFigmaUrl, loadFile, framesOf, convert, type Frame, type WebOptions, type Output } from './pipeline';
import { zip, bytesOf, save } from './zip';
import type { VariablesMeta } from '../core';

/* eslint-disable @typescript-eslint/no-explicit-any */
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TOKEN_KEY = 'figma2pa.token';

let source: 'link' | 'json' = 'link';
let file: any = null;
let frames: Frame[] = [];
let api: FigmaApi | null = null;
let variablesMeta: VariablesMeta | null = null;
let out: Output | null = null;
let current = 0;

const status = (s: string, kind: 'info' | 'error' | 'ok' = 'info') => {
  const el = $('status');
  el.textContent = s;
  el.dataset.kind = kind;
};

// ---- source tabs
for (const b of document.querySelectorAll<HTMLButtonElement>('#source button')) {
  b.onclick = () => {
    source = b.dataset.v as 'link' | 'json';
    for (const x of document.querySelectorAll('#source button')) x.classList.toggle('on', x === b);
    $('link-fields').hidden = source !== 'link';
    $('json-fields').hidden = source !== 'json';
  };
}

const saved = localStorage.getItem(TOKEN_KEY);
if (saved) {
  $<HTMLInputElement>('token').value = saved;
  $<HTMLInputElement>('remember').checked = true;
}

async function readJsonFile(input: HTMLInputElement): Promise<any | null> {
  const f = input.files?.[0];
  if (!f) return null;
  try {
    return JSON.parse(await f.text());
  } catch {
    throw new Error(`${f.name} is not valid JSON.`);
  }
}

// ---- step 1: load frames
$('load').onclick = async () => {
  const btn = $<HTMLButtonElement>('load');
  btn.disabled = true;
  $('frames-step').hidden = true;
  $('results').hidden = true;
  try {
    variablesMeta = null;
    if (source === 'link') {
      const url = $<HTMLInputElement>('url').value.trim();
      const token = $<HTMLInputElement>('token').value.trim();
      if (!url) throw new Error('Paste a Figma file link first.');
      if (!token) throw new Error('Add a Figma personal access token (Figma > Settings > Security > Personal access tokens).');
      if ($<HTMLInputElement>('remember').checked) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
      const { key, nodeId } = parseFigmaUrl(url);
      api = new FigmaApi(token, key);
      file = await loadFile(api, nodeId, status);
      try {
        variablesMeta = (await api.get(`/v1/files/${key}/variables/local`)).meta ?? null;
      } catch {
        variablesMeta = null; // the variables endpoint needs a Figma Enterprise plan
      }
    } else {
      api = null;
      file = await readJsonFile($<HTMLInputElement>('json'));
      if (!file) throw new Error('Choose a JSON file saved from GET /v1/files/:key.');
      if (!file.document) throw new Error('This JSON has no "document"; save the full response of GET /v1/files/:key.');
      file.frameNames ??= undefined;
      variablesMeta = file.variables ?? null;
    }
    const vfile = await readJsonFile($<HTMLInputElement>('variables'));
    if (vfile) variablesMeta = vfile.meta ?? vfile;

    frames = framesOf(file);
    if (!frames.length) throw new Error('No top-level frames found in this file.');
    renderFrames();
    $('frames-step').hidden = false;
    const vars = variablesMeta ? Object.keys((variablesMeta as any).variables ?? {}).length : 0;
    status(`Found ${frames.length} frame${frames.length === 1 ? '' : 's'}${vars ? ` and ${vars} variables` : ''}.`, 'ok');
    $('frames-step').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    status((e as Error).message, 'error');
  } finally {
    btn.disabled = false;
  }
};

function renderFrames() {
  const box = $('frame-list');
  box.innerHTML = '';
  const pages = [...new Set(frames.map((f) => f.page))];
  for (const p of pages) {
    const fs = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = p;
    fs.append(lg);
    frames.forEach((f, i) => {
      if (f.page !== p) return;
      const l = document.createElement('label');
      const c = document.createElement('input');
      c.type = 'checkbox';
      c.checked = true;
      c.value = String(i);
      const bb = f.node.absoluteBoundingBox;
      const size = document.createElement('span');
      size.className = 'dim';
      size.textContent = bb ? ` ${Math.round(bb.width)} × ${Math.round(bb.height)}` : '';
      l.append(c, ` ${f.name}`, size);
      fs.append(l);
    });
    box.append(fs);
  }
}

$('all').onclick = () => document.querySelectorAll<HTMLInputElement>('#frame-list input').forEach((c) => (c.checked = true));
$('none').onclick = () => document.querySelectorAll<HTMLInputElement>('#frame-list input').forEach((c) => (c.checked = false));

const val = (id: string) => (document.querySelector<HTMLInputElement>(`input[name="${id}"]:checked`)?.value ?? '');
const on = (id: string) => $<HTMLInputElement>(id).checked;

// ---- step 2: convert
$('convert').onclick = async () => {
  const btn = $<HTMLButtonElement>('convert');
  const picked = [...document.querySelectorAll<HTMLInputElement>('#frame-list input:checked')].map((c) => frames[+c.value]);
  if (!picked.length) return status('Pick at least one frame.', 'error');
  const w: WebOptions = {
    output: val('output') as WebOptions['output'],
    imageMode: val('images') as WebOptions['imageMode'],
    responsive: val('responsive') as WebOptions['responsive'],
    mergeBreakpoints: on('mergeBreakpoints'),
    controlSet: on('modernControls') ? 'modern' : 'classic',
    preserveAutoLayout: on('preserveAutoLayout'),
    detectComponents: on('detectComponents'),
    detectGalleries: on('detectGalleries'),
    includeHidden: on('includeHidden'),
    fontScale: parseFloat($<HTMLInputElement>('fontScale').value) || 0.75,
    useVariables: on('useVariables'),
  };
  btn.disabled = true;
  try {
    out = await convert(file, picked, w, api, $<HTMLTextAreaElement>('existing').value, variablesMeta, status);
    current = 0;
    renderResults();
    $('results').hidden = false;
    status(`Done: ${out.files.filter((f) => f.kind === 'screen').length} screen file(s)${out.variableCount ? `, ${out.variableCount} formulas` : ''}${out.media.length ? `, ${out.media.length} images` : ''}.`, 'ok');
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    status((e as Error).message, 'error');
  } finally {
    btn.disabled = false;
  }
};

function renderResults() {
  if (!out) return;
  const tabs = $('tabs');
  tabs.innerHTML = '';
  out.files.forEach((f, i) => {
    const b = document.createElement('button');
    b.textContent = f.label;
    b.title = f.name;
    b.className = i === current ? 'on' : '';
    b.onclick = () => {
      current = i;
      renderResults();
    };
    tabs.append(b);
  });
  const f = out.files[current];
  $<HTMLTextAreaElement>('yaml').value = f.text;
  $('filename').textContent = `${f.name} · ${Math.max(1, Math.round(f.text.length / 1024))} KB`;
  const wl = $('warnings');
  wl.innerHTML = '';
  for (const w of f.warnings) {
    const li = document.createElement('li');
    li.textContent = w;
    wl.append(li);
  }
  $('warn-box').hidden = !f.warnings.length;
  const st = $('steps');
  st.innerHTML = '';
  for (const s of out.steps) {
    const li = document.createElement('li');
    li.textContent = s;
    st.append(li);
  }
  $('media').hidden = !out.media.length;
  $('media').textContent = `Download ${out.media.length} images (.zip)`;
  $('app').hidden = !out.app;
}

$('copy').onclick = async () => {
  if (!out) return;
  const f = out.files[current];
  try {
    await navigator.clipboard.writeText(f.text);
  } catch {
    const ta = $<HTMLTextAreaElement>('yaml');
    ta.select();
    document.execCommand('copy');
  }
  status(f.kind === 'report' ? `Copied ${f.name}.` : f.kind === 'formulas' ? 'Copied. Paste into App > Formulas in Studio.' : `Copied ${f.name}. Paste it into Power Apps Studio.`, 'ok');
};
$('download').onclick = () => {
  if (!out) return;
  const f = out.files[current];
  save(new Blob([f.text], { type: 'text/plain' }), f.name);
};
$('download-all').onclick = () => {
  if (!out) return;
  const enc = new TextEncoder();
  save(zip([
    ...out.files.map((f) => ({ name: f.name, data: enc.encode(f.text) })),
    ...out.media.map((m) => ({ name: `media/${m.fileName}`, data: bytesOf(m.dataUri) })),
  ]), 'powerapps.zip');
};
$('app').onclick = () => {
  if (out?.app) save(new Blob([out.app.bytes as BlobPart], { type: 'application/octet-stream' }), `${out.app.name}.msapp`);
};
$('media').onclick = () => {
  if (out) save(zip(out.media.map((m) => ({ name: m.fileName, data: bytesOf(m.dataUri) }))), 'powerapps-images.zip');
};
