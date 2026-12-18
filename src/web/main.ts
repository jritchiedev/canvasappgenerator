import { emptyAssets, SIZE_PRESETS, cleanLocale, parseFieldList, formatFieldList, parseSort, formatSort, type VariablesMeta, type AppLayout, type SpLink } from '../core';
import { Figma, parseFigmaUrl, parseTeamUrl, type FrameInfo } from './figma';
import { convert, framesOf, type Output, type OutFile } from './pipeline';
import { Penpot } from './sources/penpot';
import { openFile } from './sources/files';
import type { Design, Loaded } from './sources/shapes';
import { store, defaultSettings, type Settings } from './store';
import { zip, bytesOf, save } from './zip';
import { DEFAULT_SERVER, serverStatus, processOutput, applyResult, type Server, type ServerStatus } from './process';

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const caret = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 12 12');
  s.setAttribute('class', 'caret');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6"/>';
  return s;
};
const tick = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 12 12');
  s.setAttribute('width', '12');
  s.setAttribute('height', '12');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="1.8"/>';
  return s;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

let figma: Figma | null = null;
let figmaUser = '';
let penpot: Penpot | null = null;
let penpotUser = '';
let design: Design | null = null;
let pageIndex = 0;
const selected = new Set<string>();
let anchor: string | null = null;
let settings: Settings = store.settings();
let variablesFile: VariablesMeta | null = null;
let output: Output | null = null;
let loaded: Loaded | null = null;
let current: number | 'images' = 0;
let codeView: 'split' | 'code' = 'split';
let pendingLink: string | null = null;
let crumbs: string[] = [];
let busy = false;
const done = new Set<number>();
let processing: AbortController | null = null;
let processed = false;

let toastTimer = 0;
function toast(text: string, kind: 'info' | 'error' = 'info', ms = kind === 'error' ? 8000 : 3500) {
  const t = $('toast');
  t.textContent = text;
  t.className = `toast ${kind}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = window.setTimeout(() => (t.hidden = true), ms);
}
const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error');

function setCrumbs(parts: string[]) {
  crumbs = parts;
  const nav = $('crumbs');
  nav.replaceChildren();
  parts.forEach((p, i) => {
    if (i) nav.append(h('span', { 'aria-hidden': 'true' }, '/'));
    nav.append(h('span', {}, p));
  });
}

type View = 'start' | 'home' | 'browse' | 'review';
function show(view: View) {
  for (const v of ['start', 'home', 'browse', 'review'] as View[]) $(`view-${v}`).hidden = v !== view;
  const connected = !!figma || !!penpot || !!design;
  $('side').hidden = view === 'start' && !connected ? true : view === 'review';
  $('panel').hidden = view !== 'browse';
  $('search-box').hidden = view !== 'browse';
  if (view === 'start') setCrumbs([]);
  $('main').scrollTop = 0;
}

function renderSide() {
  const src = $('sources');
  src.replaceChildren(
    h('button', { class: 'item', type: 'button', onclick: () => (figma ? undefined : startFigma()) },
      h('span', { class: `dot${figma ? ' on' : ''}`, 'aria-hidden': 'true' }), h('span', { class: 'name' }, 'Figma'),
      h('span', { class: 'end' }, figma ? figmaUser || 'Connected' : 'Connect')),
    h('button', { class: 'item', type: 'button', onclick: () => (penpot ? undefined : openPenpotDialog()) },
      h('span', { class: `dot${penpot ? ' on' : ''}`, 'aria-hidden': 'true' }), h('span', { class: 'name' }, 'Penpot'),
      h('span', { class: 'end' }, penpot ? penpotUser || 'Connected' : 'Connect')),
    h('button', { class: 'item', type: 'button', onclick: () => $('file-input').click() },
      h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', { class: 'name' }, 'Open a file'),
      h('span', { class: 'end' }, '.sketch, .excalidraw')),
  );
  $('link-form').hidden = !figma;

  const recent = store.recent().filter((r) => (r.source === 'figma' ? !!figma : !!penpot));
  $('recent-sec').hidden = !recent.length;
  $('recent').replaceChildren(...recent.map((r) => h('button', {
    class: 'item', type: 'button', 'aria-current': design?.id === `${r.source}:${r.key}` ? 'true' : null, title: r.name,
    onclick: () => (r.source === 'figma' ? openFigma(r.key, null, crumbsFor(r.name)) : openPenpot(r.key, r.name, [ 'Penpot', r.name ])),
  }, h('span', { class: 'name' }, r.name), r.source === 'penpot' ? h('span', { class: 'end' }, 'Penpot') : null)));

  const tree = $('tree');
  tree.replaceChildren();
  if (figma) {
    const teams = store.teams();
    tree.append(h('div', { class: 'tree-head' }, h('h2', { class: 'side-label' }, 'Figma teams'), h('button', { class: 'link', type: 'button', onclick: openTeamDialog }, 'Add team')));
    if (!teams.length) tree.append(h('p', { class: 'tree-note' }, 'Add a team to browse its folders and files.'));
    for (const t of teams) tree.append(branch(t.name, async () => {
      const r = await figma!.team(t.id);
      if (r.name && r.name !== t.name) store.setTeams(store.teams().map((x) => (x.id === t.id ? { ...x, name: r.name } : x)));
      return r.folders.map((f) => figmaFolder(f.id, f.name, [t.name, f.name]));
    }, () => {
      store.setTeams(store.teams().filter((x) => x.id !== t.id));
      renderSide();
    }));
  }
  if (penpot) {
    tree.append(h('div', { class: 'tree-head' }, h('h2', { class: 'side-label' }, 'Penpot')));
    const p = penpot;
    const files = (t: { name: string }, pr: { id: string; name: string }) => async () =>
      (await p.files(pr.id)).map((f) => fileItem(f.name, `penpot:${f.key}`, () => openPenpot(f.key, f.name, ['Penpot', t.name, pr.name, f.name])));
    const projects = (t: { id: string; name: string }) => async () => (await p.projects(t.id)).map((pr) => branch(pr.name, files(t, pr)));
    tree.append(branch('Teams', async () => (await p.teams()).map((t) => branch(t.name, projects(t))), true));
  }
}

const crumbsFor = (name: string) => ['Figma', name];

function figmaFolder(id: string, name: string, path: string[]): HTMLElement {
  return branch(name, async () => {
    const r = await figma!.folder(id);
    const out: HTMLElement[] = r.folders.map((f) => figmaFolder(f.id, f.name, [...path, f.name]));
    if (!r.files.length && !r.folders.length) out.push(h('p', { class: 'tree-note' }, 'No files here'));
    out.push(...r.files.map((f) => fileItem(f.name, `figma:${f.key}`, () => openFigma(f.key, null, [...path, f.name], f.thumbnail))));
    return out;
  });
}

function fileItem(name: string, id: string, open: () => void): HTMLElement {
  return h('button', { class: 'item', type: 'button', 'data-id': id, 'aria-current': design?.id === id ? 'true' : null, onclick: open, title: name }, h('span', { class: 'name' }, name));
}

function branch(label: string, load: () => Promise<HTMLElement[]>, remove?: (() => void) | boolean): HTMLElement {
  const nest = h('div', { class: 'nest', hidden: true });
  let state: 'idle' | 'loading' | 'loaded' = 'idle';
  const btn = h('button', { class: 'item', type: 'button', 'aria-expanded': 'false' }, caret(), h('span', { class: 'name' }, label));
  const open = async () => {
    const isOpen = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!isOpen));
    nest.hidden = isOpen;
    if (isOpen || state !== 'idle') return;
    state = 'loading';
    nest.replaceChildren(h('p', { class: 'tree-note' }, 'Loading'));
    try {
      const kids = await load();
      nest.replaceChildren(...(kids.length ? kids : [h('p', { class: 'tree-note' }, 'Nothing here')]));
      state = 'loaded';
    } catch (e) {
      state = 'idle';
      nest.replaceChildren(h('p', { class: 'tree-note' }, e instanceof Error ? e.message : String(e)));
      if (typeof remove === 'function') nest.append(h('button', { class: 'link', type: 'button', onclick: remove }, 'Remove this team'));
    }
  };
  btn.addEventListener('click', open);
  if (remove === true) queueMicrotask(open);
  return h('div', {}, btn, nest);
}

function markCurrent() {
  for (const el of document.querySelectorAll<HTMLElement>('#side .item[data-id], #recent .item')) el.removeAttribute('aria-current');
  if (design) document.querySelectorAll<HTMLElement>(`#side .item[data-id="${CSS.escape(design.id)}"]`).forEach((el) => el.setAttribute('aria-current', 'true'));
}

function startFigma() {
  show('start');
  $('side').hidden = !(penpot || design);
  $<HTMLInputElement>('figma-token').focus();
}

async function connectFigma(e: Event) {
  e.preventDefault();
  const token = $<HTMLInputElement>('figma-token').value.trim();
  const team = $<HTMLInputElement>('figma-team').value.trim();
  const err = $('figma-error');
  err.hidden = true;
  if (team && !parseTeamUrl(team)) {
    err.textContent = 'That team link has no team number in it. Open the team in Figma and copy the address again.';
    err.hidden = false;
    return;
  }
  const btn = $<HTMLButtonElement>('figma-connect');
  btn.disabled = true;
  btn.textContent = 'Connecting';
  try {
    const f = new Figma(token);
    figmaUser = (await f.me()).name;
    figma = f;
    if ($<HTMLInputElement>('figma-remember').checked) store.setFigmaToken(token);
    else store.setFigmaToken(null);
    if (team) await addTeam(parseTeamUrl(team)!);
    $<HTMLInputElement>('figma-token').value = '';
    renderSide();
    if (pendingLink) {
      const l = pendingLink;
      pendingLink = null;
      await openLink(l);
    } else goHome();
  } catch (x) {
    err.textContent = x instanceof Error ? x.message : String(x);
    err.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Connect Figma';
  }
}

async function addTeam(id: string) {
  const r = await figma!.team(id);
  store.setTeams([...store.teams().filter((t) => t.id !== id), { id, name: r.name || `Team ${id}` }]);
}

function goHome() {
  design = null;
  selected.clear();
  setCrumbs(figma ? ['Figma'] : penpot ? ['Penpot'] : []);
  const actions = $('home-actions');
  actions.replaceChildren();
  if (figma && !store.teams().length) {
    $('home-title').textContent = 'Add your Figma team';
    $('home-text').textContent = 'Add a team link to browse its folders and files, or paste a link to one Figma file at the top of the list.';
    actions.append(h('button', { class: 'btn primary', type: 'button', onclick: openTeamDialog }, 'Add a team'));
  } else {
    $('home-title').textContent = 'Choose a file';
    $('home-text').textContent = figma ? 'Pick a file on the left, or paste a Figma link at the top of the list.' : 'Pick a file on the left, or open a design file.';
  }
  actions.append(h('button', { class: 'btn', type: 'button', onclick: () => $('file-input').click() }, 'Open a file'));
  markCurrent();
  show(figma || penpot ? 'home' : 'start');
}

async function openLink(raw: string) {
  const p = parseFigmaUrl(raw);
  if (!p) return toast('That is not a Figma file link. Copy the link from the Share menu in Figma.', 'error');
  if (!figma) {
    pendingLink = raw;
    startFigma();
    return toast('Connect Figma first. The file opens as soon as you do.');
  }
  await openFigma(p.key, p.nodeId, null);
}

async function withLoading<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  if (busy) return;
  busy = true;
  toast(label, 'info', 0);
  document.body.style.cursor = 'progress';
  try {
    const r = await fn();
    $('toast').hidden = true;
    return r;
  } catch (e) {
    fail(e);
  } finally {
    busy = false;
    document.body.style.cursor = '';
  }
}

async function openFigma(key: string, nodeId: string | null, path: string[] | null, thumbnail?: string) {
  await withLoading('Opening the file', async () => {
    const f = figma!;
    const outline = await f.outline(key);
    const d: Design = {
      source: 'figma',
      id: `figma:${key}`,
      name: outline.name,
      detail: outline.modified ? `Edited ${when(outline.modified)}` : undefined,
      pages: outline.pages.filter((p) => p.frames.length),
      thumbs: {},
      async load(ids, log) {
        const file = await f.frames(outline, ids, log);
        const variables = await f.variables(key);
        return { file, assets: emptyAssets(), variables, api: f.forFile(key) };
      },
    };
    store.addRecent({ source: 'figma', key, name: outline.name, thumbnail, opened: Date.now() });
    openDesign(d, path ?? ['Figma', outline.name]);
    if (nodeId) {
      const pi = d.pages.findIndex((p) => p.frames.some((fr) => fr.id === nodeId));
      if (pi >= 0) {
        pageIndex = pi;
        selected.add(nodeId);
        renderBrowse();
      }
    }
    renderSide();
  });
}

async function openPenpot(id: string, name: string, path: string[]) {
  await withLoading('Opening the file', async () => {
    const d = await penpot!.design(id);
    store.addRecent({ source: 'penpot', key: id, name: d.name || name, opened: Date.now() });
    openDesign(d, path);
    renderSide();
  });
}

async function openLocal(file: File) {
  await withLoading(`Opening ${file.name}`, async () => {
    const d = await openFile(file);
    openDesign(d, [d.detail ?? 'File', d.name]);
    renderSide();
  });
}

function when(iso: string): string {
  const t = Date.parse(iso);
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${plural(m, 'minute')} ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${plural(hr, 'hour')} ago`;
  const d = Math.round(hr / 24);
  if (d < 30) return `${plural(d, 'day')} ago`;
  return new Date(t).toLocaleDateString();
}

function openDesign(d: Design, path: string[]) {
  design = d;
  selected.clear();
  anchor = null;
  pageIndex = 0;
  output = null;
  $<HTMLInputElement>('search').value = '';
  setCrumbs(path);
  show('browse');
  renderBrowse();
  renderPanel();
  markCurrent();
}

const allFrames = () => design?.pages.flatMap((p) => p.frames) ?? [];

function renderBrowse() {
  if (!design) return;
  const d = design;
  const total = allFrames().length;
  $('file-name').textContent = d.name;
  $('file-meta').textContent = [`${plural(d.pages.length, 'page')}, ${plural(total, 'frame')}`, d.detail].filter(Boolean).join('. ') + '.';
  const pages = $('pages');
  pages.hidden = d.pages.length < 2;
  pages.replaceChildren(...d.pages.map((p, i) => {
    const n = p.frames.filter((f) => selected.has(f.id)).length;
    return h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === pageIndex), onclick: () => { pageIndex = i; renderBrowse(); } },
      p.name, n ? h('span', { class: 'n' }, `${n} selected`) : null);
  }));
  const page = d.pages[pageIndex];
  const q = $<HTMLInputElement>('search').value.trim().toLowerCase();
  const frames = (page?.frames ?? []).filter((f) => !q || f.name.toLowerCase().includes(q));
  const grid = $('grid');
  grid.replaceChildren(...frames.map((f) => card(f, frames)));
  const empty = $('grid-empty');
  empty.hidden = frames.length > 0;
  empty.textContent = q ? `No frames on this page match "${$<HTMLInputElement>('search').value.trim()}".` : 'This page has no frames.';
  if (d.source === 'figma') loadThumbs(frames);
}

function card(f: FrameInfo, list: FrameInfo[]): HTMLElement {
  const on = selected.has(f.id);
  const src = design!.thumbs[f.id] ?? null;
  const pic = h('div', { class: 'pic' }, h('span', { class: 'tick' }, tick()));
  if (src) pic.append(h('img', { src, alt: '', loading: 'lazy' }));
  else if (design!.preview) {
    const url = design!.preview(f.id);
    if (url) {
      design!.thumbs[f.id] = url;
      pic.append(h('img', { src: url, alt: '', loading: 'lazy' }));
    }
  } else pic.append(h('span', { class: 'wait', 'data-wait': f.id }));
  return h('button', {
    class: 'frame', type: 'button', 'aria-pressed': String(on), 'data-id': f.id, title: f.name,
    onclick: (e: MouseEvent) => toggle(f, list, e.shiftKey),
  }, pic, h('span', { class: 'meta' }, h('b', {}, f.name), h('span', {}, `${f.width} × ${f.height}`)));
}

let thumbQueue: Promise<void> = Promise.resolve();
function loadThumbs(frames: FrameInfo[]) {
  const d = design!;
  const key = d.id.replace(/^figma:/, '');
  const need = frames.filter((f) => !d.thumbs[f.id]);
  if (!need.length || !figma) return;
  const f = figma;
  thumbQueue = thumbQueue.then(async () => {
    try {
      const urls = await f.thumbnails(key, need);
      Object.assign(d.thumbs, urls);
      if (design !== d) return;
      for (const [id, url] of Object.entries(urls)) {
        const wait = document.querySelector(`[data-wait="${CSS.escape(id)}"]`);
        wait?.replaceWith(h('img', { src: url, alt: '', loading: 'lazy' }));
      }
    } catch {
      for (const f of need) document.querySelector(`[data-wait="${CSS.escape(f.id)}"]`)?.remove();
    }
  });
}

function toggle(f: FrameInfo, list: FrameInfo[], range: boolean) {
  if (range && anchor) {
    const a = list.findIndex((x) => x.id === anchor);
    const b = list.findIndex((x) => x.id === f.id);
    if (a >= 0 && b >= 0) {
      for (const x of list.slice(Math.min(a, b), Math.max(a, b) + 1)) selected.add(x.id);
    }
  } else if (selected.has(f.id)) selected.delete(f.id);
  else selected.add(f.id);
  anchor = f.id;
  syncSelection();
}

function syncSelection() {
  for (const el of document.querySelectorAll<HTMLElement>('#grid .frame')) el.setAttribute('aria-pressed', String(selected.has(el.dataset.id!)));
  const tabs = document.querySelectorAll<HTMLElement>('#pages button');
  design?.pages.forEach((p, i) => {
    const n = p.frames.filter((f) => selected.has(f.id)).length;
    const tab = tabs[i];
    if (!tab) return;
    tab.querySelector('.n')?.remove();
    if (n) tab.append(h('span', { class: 'n' }, `${n} selected`));
  });
  renderPanel();
}

function renderPanel() {
  const n = selected.size;
  $('count').textContent = n ? `${plural(n, 'frame')} selected` : 'No frames selected';
  const out = settings.app ? 'app' : settings.output;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=out]')) r.checked = r.value === out;
  renderAppType();
  $<HTMLInputElement>('q-variables').checked = settings.useVariables;
  $<HTMLInputElement>('q-modern').checked = settings.controlSet === 'modern';
  $<HTMLInputElement>('q-icons').checked = !!settings.builtinIcons;
  const btn = $<HTMLButtonElement>('convert');
  btn.disabled = !n || busy;
  btn.textContent = !n ? 'Select frames to convert' : `Convert ${plural(n, 'frame')}`;
}

const SIZE_GROUPS = { phone: 'Phone', tablet: 'Tablet', desktop: 'Desktop' } as const;

function renderAppType() {
  const l = settings.layout;
  $<HTMLSelectElement>('a-device').value = l.device;
  $<HTMLSelectElement>('a-fit').value = l.fit;
  $<HTMLSelectElement>('a-orient').value = l.orientation;
  $<HTMLSelectElement>('a-lock').value = l.lockOrientation;
  const size = $<HTMLSelectElement>('a-size');
  const opts: Node[] = [h('option', { value: 'design' }, 'Same as the design')];
  for (const k of Object.keys(SIZE_GROUPS) as (keyof typeof SIZE_GROUPS)[]) {
    if (l.device !== 'any' && l.device !== k) continue;
    opts.push(h('optgroup', { label: SIZE_GROUPS[k] }, ...SIZE_PRESETS[k].map((p) => h('option', { value: p.id }, p.label))));
  }
  opts.push(h('option', { value: 'custom' }, 'Custom size'));
  size.replaceChildren(...opts);
  size.value = [...size.options].some((o) => o.value === l.size) ? l.size : 'design';
  $('a-custom').hidden = size.value !== 'custom';
  $<HTMLInputElement>('a-w').value = String(l.width ?? 390);
  $<HTMLInputElement>('a-h').value = String(l.height ?? 844);
  $('a-hint').textContent =
    l.fit === 'fixed'
      ? 'The design keeps its size and the whole app scales to the device. Frames of another width are scaled to the screen size.'
      : l.device === 'phone'
        ? 'Only phone frames are used. Screens fill any phone, portrait is locked, and windows narrower than 320 px scroll.'
        : l.device === 'any'
          ? 'Screens fill any device. Select the phone, tablet and desktop frames of a screen together to get one screen that switches layout.'
          : `Only ${l.device} frames are used, and screens fill any ${l.device === 'tablet' ? 'tablet' : 'window'}.`;
}

function readAppType() {
  const v = (id: string) => $<HTMLSelectElement | HTMLInputElement>(id).value;
  const device = v('a-device') as AppLayout['device'];
  settings.layout = {
    device,
    fit: v('a-fit') as AppLayout['fit'],
    // A preset for another device does not carry over when the device changes.
    size: device !== settings.layout.device && v('a-size').startsWith(settings.layout.device + '-') ? 'design' : v('a-size'),
    width: parseInt(v('a-w'), 10) || undefined,
    height: parseInt(v('a-h'), 10) || undefined,
    orientation: v('a-orient') as AppLayout['orientation'],
    lockOrientation: v('a-lock') as AppLayout['lockOrientation'],
  };
  saveSettings();
}

function saveSettings() {
  store.setSettings(settings);
  renderPanel();
}

async function runConvert() {
  if (!design || !selected.size || busy) return;
  const d = design;
  const ids = allFrames().filter((f) => selected.has(f.id)).map((f) => f.id);
  const btn = $<HTMLButtonElement>('convert');
  btn.disabled = true;
  btn.textContent = 'Converting';
  busy = true;
  try {
    loaded = await d.load(ids, (s) => toast(s, 'info', 0));
    const order = new Map(ids.map((id, i) => [id, i]));
    const frames = framesOf(loaded.file).filter((f) => order.has(f.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    if (!frames.length) throw new Error('Those frames could not be loaded. Open the file again and retry.');
    const options = { ...settings, output: settings.app ? 'screen' as const : settings.output, imageMode: settings.app ? 'inline' as const : settings.imageMode };
    output = await convert({
      file: loaded.file, frames, options, api: loaded.api, existingFormulas: $<HTMLTextAreaElement>('s-existing').value,
      variables: variablesFile ?? loaded.variables, assets: loaded.assets, missingPictures: loaded.missingPictures,
    }, (s) => toast(s, 'info', 0));
    $('toast').hidden = true;
    done.clear();
    processed = false;
    current = output.files.findIndex((f) => f.kind === 'all');
    if (current < 0) current = Math.max(0, output.files.findIndex((f) => f.kind === 'screen'));
    renderReview();
    show('review');
  } catch (e) {
    fail(e);
  } finally {
    busy = false;
    renderPanel();
  }
}

function fileByName(name?: string) {
  return output?.files.findIndex((f) => f.name === name) ?? -1;
}

function renderReview() {
  if (!output || !design) return;
  const o = output;
  const screens = o.files.filter((f) => f.kind === 'screen').length;
  $('review-name').textContent = design.name;
  $('review-meta').textContent = [plural(screens, 'screen'), o.variableCount ? plural(o.variableCount, 'formula') : '', o.media.length ? plural(o.media.length, 'image') : '', processed ? 'processed' : ''].filter(Boolean).join(', ');
  const app = $<HTMLButtonElement>('download-app');
  app.hidden = !o.app;
  app.classList.toggle('primary', settings.app);

  const steps = $('steps');
  steps.replaceChildren();
  if (o.app && settings.app) {
    steps.append(h('li', {}, h('span', {}, 'Download the app, then in Power Apps choose Apps > Import app > From file.'),
      h('button', { class: 'btn primary', type: 'button', onclick: downloadApp }, 'Download app')));
    if (o.solution)
      steps.append(h('li', {}, h('span', {}, 'Moving it between dev, test and prod? Download it as a solution (Solutions > Import solution), with its environment variables and deployment settings.'),
        h('button', { class: 'btn', type: 'button', onclick: downloadSolution }, 'Download solution'),
        h('button', { class: 'btn', type: 'button', onclick: downloadSolutionSettings }, 'Settings file')));
    steps.append(h('li', {}, h('span', { class: 'muted' }, 'Prefer to paste into an app you already have? Use the files below.')));
  }
  o.steps.forEach((s, i) => {
    const li = h('li', { class: done.has(i) ? 'done' : '' }, h('span', {}, s.text));
    if (s.copy && fileByName(s.copy) >= 0) {
      li.append(h('button', { class: 'btn', type: 'button', onclick: async () => {
        await copyText(o.files[fileByName(s.copy)].text);
        done.add(i);
        li.classList.add('done');
        toast(`Copied ${o.files[fileByName(s.copy)].label}.`);
      } }, 'Copy'));
    }
    if (s.media) li.append(h('button', { class: 'btn', type: 'button', onclick: () => { downloadImages(); done.add(i); li.classList.add('done'); } }, 'Download images'));
    steps.append(li);
  });
  renderFiles();
  renderCode();
}

function renderFiles() {
  const o = output!;
  const nav = $('files');
  nav.replaceChildren(h('h2', { class: 'side-label' }, 'Paste these'));
  const item = (i: number, f: OutFile, sub = false) => h('button', {
    class: `item${sub ? ' sub' : ''}`, type: 'button', 'aria-current': current === i ? 'true' : null,
    onclick: () => { current = i; renderFiles(); renderCode(); },
  }, h('span', { class: 'name' }, f.label));
  const hasAll = o.files.some((f) => f.kind === 'all');
  o.files.forEach((f, i) => {
    if (f.kind === 'formulas' && f.name === 'App.Formulas.txt') nav.append(item(i, f));
  });
  o.files.forEach((f, i) => {
    if (f.kind === 'all' || f.kind === 'screen') nav.append(item(i, f, hasAll && f.kind === 'screen'));
  });
  const extra: HTMLElement[] = [];
  if (o.media.length) extra.push(h('button', { class: 'item', type: 'button', 'aria-current': current === 'images' ? 'true' : null, onclick: () => { current = 'images'; renderFiles(); renderCode(); } }, h('span', { class: 'name' }, `Images (${o.media.length})`)));
  o.files.forEach((f, i) => {
    if (f.kind === 'report') extra.push(item(i, { ...f, label: 'Data to connect' }));
    if (f.kind === 'formulas' && f.name !== 'App.Formulas.txt') extra.push(item(i, f));
  });
  if (extra.length) nav.append(h('h2', { class: 'side-label' }, 'Also included'), ...extra);
}

function frameFor(f: OutFile): FrameInfo | null {
  const all = allFrames();
  const ids = [...selected];
  if (f.kind === 'all') return all.find((x) => x.id === ids[0]) ?? null;
  const first = f.label.split(' + ')[0];
  return all.find((x) => selected.has(x.id) && x.name === first) ?? null;
}

const highlight = (text: string): string => {
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  return text.split('\n').map((line) => {
    const m = line.match(/^(\s*(?:- )?)([A-Za-z_][\w.@ ]*?)(:)(.*)$/);
    if (/^\s*(#|\/\/)/.test(line)) return `<span class="c">${esc(line)}</span>`;
    if (!m) return esc(line);
    return `${esc(m[1])}<span class="k">${esc(m[2])}</span>${m[3]}${m[4] ? `<span class="v">${esc(m[4])}</span>` : ''}`;
  }).join('\n');
};
const shorten = (text: string) => text.replace(/data:([\w/+.-]+);base64,[A-Za-z0-9+/=]{200,}/g, (m, mime) => `data:${mime};base64,… (${kb(m.length * 0.75)} picture, shortened here, copied in full)`);

function renderCode() {
  const o = output!;
  const body = $('code-body');
  const pre = $('code');
  const preview = $('preview');
  const copy = $<HTMLButtonElement>('copy');
  const dl = $<HTMLButtonElement>('download');
  $('code-view').hidden = false;
  pre.classList.remove('wrap');
  body.querySelector('.media-grid')?.remove();
  pre.hidden = false;
  if (current === 'images') {
    $('code-title').textContent = 'Images';
    $('code-size').textContent = `${plural(o.media.length, 'file')}`;
    $('code-view').hidden = true;
    preview.hidden = true;
    pre.hidden = true;
    body.classList.add('solo');
    body.append(h('div', { class: 'media-grid' }, ...o.media.map((m) => h('figure', {}, h('img', { src: m.dataUri, alt: '' }), h('figcaption', {}, m.fileName)))));
    copy.textContent = 'Copy file names';
    dl.textContent = 'Download images';
    renderNotes([]);
    return;
  }
  const f = o.files[current];
  $('code-title').textContent = f.kind === 'report' ? 'Data to connect' : f.label;
  $('code-size').textContent = `${f.name}, ${kb(f.text.length)}`;
  copy.textContent = 'Copy';
  dl.textContent = 'Download';
  const fr = f.kind === 'screen' || f.kind === 'all' ? frameFor(f) : null;
  const src = fr ? design?.thumbs[fr.id] : null;
  const split = codeView === 'split' && !!src;
  $('code-view').hidden = !src;
  for (const b of document.querySelectorAll<HTMLElement>('#code-view button')) b.setAttribute('aria-selected', String(b.dataset.v === codeView));
  preview.hidden = !split;
  body.classList.toggle('solo', !split);
  if (split && fr && src) {
    $<HTMLImageElement>('preview-img').src = src;
    $('preview-cap').textContent = f.kind === 'all' ? `${fr.name} and the other screens, as designed` : `${fr.name}, as designed`;
  }
  if (f.kind === 'report') {
    pre.classList.add('wrap');
    pre.textContent = f.text;
  } else pre.innerHTML = highlight(shorten(f.text));
  const notes = f.kind === 'all' ? [...new Set(o.files.filter((x) => x.kind === 'screen').flatMap((x) => x.warnings))] : f.warnings;
  renderNotes(notes);
}

function renderNotes(list: string[]) {
  const box = $('notes');
  box.replaceChildren(...(list.length
    ? list.map((w) => h('div', { class: /no data|placeholder|grey box|did not/i.test(w) ? 'note warn' : 'note' }, w))
    : [h('p', { class: 'muted small' }, 'Nothing to check for this file.')]));
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', {}, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

function downloadApp() {
  if (output?.app) save(new Blob([output.app.bytes as BlobPart], { type: 'application/octet-stream' }), `${output.app.name}.msapp`);
}
function downloadSolution() {
  if (output?.solution) save(new Blob([output.solution.bytes as BlobPart], { type: 'application/zip' }), `${output.solution.name}.zip`);
}
function downloadSolutionSettings() {
  if (output?.solution) save(new Blob([output.solution.settings], { type: 'application/json' }), 'deploymentSettings.json');
}
function downloadImages() {
  if (output?.media.length) save(zip(output.media.map((m) => ({ name: m.fileName, data: bytesOf(m.dataUri) }))), 'powerapps-images.zip');
}

// ---------- Process ----------

function processServer(): Server {
  try {
    const v = JSON.parse(localStorage.getItem('figma2pa.process') ?? 'null');
    if (v && typeof v.url === 'string') return { url: v.url, key: String(v.key ?? '') };
  } catch {
    // saved value unreadable
  }
  return { url: DEFAULT_SERVER, key: '' };
}

function processStatus(text: string, kind: '' | 'ok' | 'warn' = '') {
  const el = $('process-status');
  el.textContent = text;
  el.className = `process-status ${kind}`;
}

async function checkServer(): Promise<ServerStatus> {
  const server = processServer();
  const start = $<HTMLButtonElement>('process-start');
  const details = $<HTMLDetailsElement>('process-server');
  start.disabled = true;
  if (!server.key) {
    processStatus('Add your process server\'s address and access key.', 'warn');
    details.open = true;
    return { ok: false, reach: 'key' };
  }
  processStatus('Connecting to the process server…');
  const s = await serverStatus(server);
  if (s.reach === 'unreachable') {
    const https = location.protocol === 'https:' && /^http:/.test(server.url) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(server.url);
    processStatus(https
      ? 'Can\'t reach the server. From this site it needs an https:// address (see the setup steps).'
      : 'Can\'t reach the process server. Check it is running and the address is right.', 'warn');
    details.open = true;
  } else if (s.reach === 'key') {
    processStatus('The access key is wrong. Copy it again from the process server.', 'warn');
    details.open = true;
  } else if (s.reach === 'blocked') {
    processStatus('The process server does not allow this site. Start it with --allow-origin ' + location.origin, 'warn');
    details.open = true;
  } else if (!s.ok) {
    processStatus(s.detail || 'The process server is not ready yet.', 'warn');
  } else if (s.busy) {
    processStatus('The server is processing another app. Try again when it finishes.', 'warn');
  } else {
    processStatus(s.powerlibs ? 'Ready. PowerLibs is connected.' : 'Ready, but PowerLibs is not set up on the server, so it works without it.', s.powerlibs ? 'ok' : 'warn');
    details.open = false;
    start.disabled = false;
  }
  return s;
}

function openProcess() {
  if (!output) return;
  const server = processServer();
  $<HTMLInputElement>('process-url').value = server.url;
  $<HTMLInputElement>('process-key').value = server.key;
  if (!processing) {
    $('process-log').hidden = true;
    $('process-log').replaceChildren();
    $('process-summary').hidden = true;
    $('process-notes-field').hidden = false;
    $<HTMLButtonElement>('process-start').textContent = 'Process';
  }
  $<HTMLDialogElement>('process-dlg').showModal();
  if (!processing) checkServer();
}

async function startProcess() {
  if (!output || processing) return;
  const log = $('process-log');
  const start = $<HTMLButtonElement>('process-start');
  log.replaceChildren();
  log.hidden = false;
  $('process-summary').hidden = true;
  $('process-notes-field').hidden = true;
  start.disabled = true;
  start.textContent = 'Working';
  $('process-close').textContent = 'Stop';
  processStatus('Working on the app. This usually takes a few minutes.');
  const add = (kind: string, text: string) => {
    log.append(h('li', { class: kind }, text));
    log.scrollTop = log.scrollHeight;
  };
  processing = new AbortController();
  try {
    const r = await processOutput(processServer(), design?.name ?? 'app', output, $<HTMLTextAreaElement>('process-notes').value.trim(), (e) => {
      if (e.kind === 'thinking' || e.kind === 'message' || !e.text) return;
      add(e.kind, e.kind === 'command' ? `$ ${e.text}` : e.text);
    }, processing.signal);
    const { output: next, changed } = applyResult(output, r);
    output = next;
    processed = true;
    renderReview();
    processStatus(changed.length ? `Done. Updated ${changed.join(', ')}. Download or copy as usual.` : 'Done. Nothing needed changing.', 'ok');
    if (r.summary) {
      $('process-summary').textContent = r.summary;
      $('process-summary').hidden = false;
    }
    if (r.msapp && settings.app) toast('The app is processed. Download it as usual.');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    processStatus(processing?.signal.aborted ? 'Stopped. Nothing was changed.' : msg, 'warn');
  } finally {
    processing = null;
    start.disabled = false;
    start.textContent = 'Process again';
    $('process-notes-field').hidden = false;
    $('process-close').textContent = 'Close';
  }
}

function openTeamDialog() {
  $('team-error').hidden = true;
  $<HTMLInputElement>('team-link').value = '';
  $<HTMLDialogElement>('team').showModal();
}
function openPenpotDialog() {
  $('penpot-error').hidden = true;
  $<HTMLDialogElement>('penpot').showModal();
}

function fillSettings() {
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=s-images]')) r.checked = r.value === settings.imageMode;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=s-sizing]')) r.checked = r.value === settings.responsive;
  $<HTMLInputElement>('s-autolayout').checked = settings.preserveAutoLayout;
  $<HTMLInputElement>('s-components').checked = settings.detectComponents;
  $<HTMLInputElement>('s-galleries').checked = settings.detectGalleries;
  $<HTMLInputElement>('s-merge').checked = settings.mergeBreakpoints;
  $<HTMLInputElement>('s-hidden').checked = settings.includeHidden;
  $<HTMLInputElement>('s-font').value = String(settings.fontScale);
  const a = settings.appSettings ?? {};
  $<HTMLInputElement>('s-description').value = a.description ?? '';
  $<HTMLInputElement>('s-color').value = a.color ?? '#00b0f0';
  $<HTMLInputElement>('s-locale').value = a.locale ?? '';
  $<HTMLInputElement>('s-errors').checked = a.errors === 'report';
  $<HTMLInputElement>('s-exit').checked = !!a.confirmExit;
  $('s-sp-rows').replaceChildren();
  for (const l of settings.sharePoint ?? []) spRow(l);
  if (!settings.sharePoint?.length) spRow();
  ($('s-sp') as HTMLDetailsElement).open = !!settings.sharePoint?.length;
  checkSpRows();
}
const SP_INPUTS: [string, string, string][] = [
  ['source', 'Name in Figma', 'Orders'],
  ['list', 'List or table', 'Order Requests'],
  ['site', 'Site address', 'https://contoso.sharepoint.com/sites/Sales'],
  ['fields', 'Column types', 'Status: Choice, Owner: Person, Due: Date'],
  ['sort', 'Sort by', 'Modified desc'],
];

function spRow(l: Partial<SpLink> = {}) {
  const row = document.createElement('div');
  row.className = 'sp-row';
  const kindWrap = document.createElement('label');
  kindWrap.append('Source');
  const kind = document.createElement('select');
  kind.dataset.sp = 'kind';
  for (const [v, t] of [['sharepoint', 'SharePoint list'], ['dataverse', 'Dataverse table']]) kind.append(new Option(t, v, false, (l.kind ?? 'sharepoint') === v));
  kindWrap.append(kind);
  row.append(kindWrap);
  for (const [key, label, example] of SP_INPUTS) {
    const wrap = document.createElement('label');
    if (key === 'site' || key === 'fields') wrap.className = 'wide';
    wrap.append(label);
    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.sp = key;
    input.placeholder = example;
    input.value = key === 'fields' ? formatFieldList(l.fields) : key === 'sort' ? formatSort(l.sort) : String((l as Record<string, unknown>)[key] ?? '');
    if (key === 'fields') input.addEventListener('change', checkSpRows);
    wrap.append(input);
    row.append(wrap);
  }
  const siteWrap = row.querySelector<HTMLInputElement>('input[data-sp=site]')!.parentElement!;
  const showSite = () => (siteWrap.hidden = kind.value === 'dataverse');
  kind.addEventListener('change', () => (showSite(), checkSpRows()));
  showSite();
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'link';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => row.remove());
  row.append(remove);
  $('s-sp-rows').append(row);
}

function readSpRows(): { links: SpLink[]; errors: string[] } {
  const links: SpLink[] = [];
  const errors: string[] = [];
  for (const row of document.querySelectorAll<HTMLElement>('#s-sp-rows .sp-row')) {
    const val = (k: string) => row.querySelector<HTMLInputElement>(`[data-sp=${k}]`)!.value.trim();
    const dataverse = val('kind') === 'dataverse';
    const source = val('source').replace(/^\{|\}$/g, '').trim();
    if (!source) continue;
    const f = parseFieldList(val('fields'));
    errors.push(...f.errors.map((e) => `${source}: ${e}`));
    const site = dataverse ? '' : val('site').replace(/\/+$/, '');
    if (site && !/^https:\/\/[^/]+\.sharepoint\.(com|us|de|cn)(\/|$)/i.test(site)) errors.push(`${source}: the site address should look like https://contoso.sharepoint.com/sites/Sales.`);
    const sort = val('sort') ? parseSort(val('sort')) : null;
    links.push({ source, ...(dataverse ? { kind: 'dataverse' as const } : {}), ...(val('list') ? { list: val('list') } : {}), ...(site ? { site } : {}), ...(Object.keys(f.fields).length ? { fields: f.fields } : {}), ...(sort ? { sort } : {}) });
  }
  return { links, errors };
}

function checkSpRows() {
  const { errors } = readSpRows();
  const el = $('s-sp-error');
  el.textContent = errors.join(' ');
  el.hidden = !errors.length;
}

function readSettings() {
  const v = (n: string) => document.querySelector<HTMLInputElement>(`input[name=${n}]:checked`)?.value;
  settings = {
    ...settings,
    imageMode: (v('s-images') as Settings['imageMode']) ?? settings.imageMode,
    responsive: (v('s-sizing') as Settings['responsive']) ?? settings.responsive,
    preserveAutoLayout: $<HTMLInputElement>('s-autolayout').checked,
    detectComponents: $<HTMLInputElement>('s-components').checked,
    detectGalleries: $<HTMLInputElement>('s-galleries').checked,
    mergeBreakpoints: $<HTMLInputElement>('s-merge').checked,
    includeHidden: $<HTMLInputElement>('s-hidden').checked,
    fontScale: parseFloat($<HTMLInputElement>('s-font').value) || 0.75,
    appSettings: {
      description: $<HTMLInputElement>('s-description').value.trim() || undefined,
      color: $<HTMLInputElement>('s-color').value.toLowerCase() === '#00b0f0' ? undefined : $<HTMLInputElement>('s-color').value,
      locale: cleanLocale($<HTMLInputElement>('s-locale').value) ?? undefined,
      errors: $<HTMLInputElement>('s-errors').checked ? 'report' : 'default',
      confirmExit: $<HTMLInputElement>('s-exit').checked,
    },
    sharePoint: readSpRows().links,
  };
  saveSettings();
}

function wire() {
  $('figma-form').addEventListener('submit', connectFigma);
  $('start-penpot').addEventListener('click', openPenpotDialog);
  $('start-file').addEventListener('click', () => $('file-input').click());
  $<HTMLInputElement>('file-input').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) openLocal(f);
  });
  $('link-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $<HTMLInputElement>('link').value.trim();
    if (v) openLink(v).then(() => ($<HTMLInputElement>('link').value = ''));
  });
  $('help-btn').addEventListener('click', () => $<HTMLDialogElement>('help').showModal());
  $<HTMLDialogElement>('help').addEventListener('close', () => {
    if ($<HTMLDialogElement>('help').returnValue !== 'forget') return;
    store.setFigmaToken(null);
    store.setPenpot(null);
    store.setTeams([]);
    for (const r of store.recent()) store.forgetRecent(r.source, r.key);
    localStorage.removeItem('figma2pa.process');
    figma = null;
    penpot = null;
    renderSide();
    goHome();
    toast('Your tokens, keys, teams and recent files are removed from this browser.');
  });

  $<HTMLDialogElement>('team').addEventListener('close', async () => {
    const d = $<HTMLDialogElement>('team');
    if (d.returnValue !== 'ok') return;
    const id = parseTeamUrl($<HTMLInputElement>('team-link').value);
    if (!id) {
      $('team-error').textContent = 'That link has no team number in it. Open the team in Figma and copy the address again.';
      $('team-error').hidden = false;
      d.showModal();
      return;
    }
    await withLoading('Adding the team', async () => {
      await addTeam(id);
      renderSide();
      if (!design) goHome();
    });
  });

  $<HTMLDialogElement>('penpot').addEventListener('close', async () => {
    const d = $<HTMLDialogElement>('penpot');
    if (d.returnValue !== 'ok') return;
    const base = $<HTMLInputElement>('penpot-base').value.trim();
    const token = $<HTMLInputElement>('penpot-token').value.trim();
    try {
      if (!token) throw new Error('Add your Penpot access token.');
      const p = new Penpot(base, token);
      penpotUser = await p.me();
      penpot = p;
      store.setPenpot($<HTMLInputElement>('penpot-remember').checked ? { base: p.base, token } : null);
      $<HTMLInputElement>('penpot-token').value = '';
      renderSide();
      if (!design) goHome();
      toast('Penpot is connected. Its files are in the list on the left.');
    } catch (e) {
      $('penpot-error').textContent = e instanceof Error ? e.message : String(e);
      $('penpot-error').hidden = false;
      d.showModal();
    }
  });

  $('search').addEventListener('input', renderBrowse);
  $('select-all').addEventListener('click', () => {
    for (const f of design?.pages[pageIndex]?.frames ?? []) selected.add(f.id);
    syncSelection();
  });
  $('select-none').addEventListener('click', () => {
    selected.clear();
    syncSelection();
  });
  $('select-size').addEventListener('click', () => {
    const sizes = new Set(allFrames().filter((f) => selected.has(f.id)).map((f) => `${f.width}x${f.height}`));
    if (!sizes.size) return toast('Select a frame first, then this selects every frame of the same size on this page.');
    for (const f of design?.pages[pageIndex]?.frames ?? []) if (sizes.has(`${f.width}x${f.height}`)) selected.add(f.id);
    syncSelection();
  });

  for (const r of document.querySelectorAll<HTMLInputElement>('input[name=out]')) {
    r.addEventListener('change', () => {
      settings.app = r.value === 'app';
      if (r.value !== 'app') settings.output = r.value as Settings['output'];
      saveSettings();
    });
  }
  for (const id of ['a-device', 'a-fit', 'a-size', 'a-w', 'a-h', 'a-orient', 'a-lock']) $(id).addEventListener('change', readAppType);
  $('q-variables').addEventListener('change', (e) => {
    settings.useVariables = (e.target as HTMLInputElement).checked;
    saveSettings();
  });
  $('q-modern').addEventListener('change', (e) => {
    settings.controlSet = (e.target as HTMLInputElement).checked ? 'modern' : 'classic';
    saveSettings();
  });
  $('q-icons').addEventListener('change', (e) => {
    settings.builtinIcons = (e.target as HTMLInputElement).checked;
    saveSettings();
  });
  $('open-settings').addEventListener('click', () => {
    fillSettings();
    $<HTMLDialogElement>('settings').showModal();
  });
  $<HTMLDialogElement>('settings').addEventListener('close', () => {
    const rv = $<HTMLDialogElement>('settings').returnValue;
    if (rv === 'reset') {
      settings = { ...defaultSettings };
      saveSettings();
      fillSettings();
      return;
    }
    readSettings();
  });
  $('s-sp-add').addEventListener('click', () => spRow());
  $('s-vars').addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      variablesFile = j.meta ?? j;
      const n = Object.keys((variablesFile as { variables?: object }).variables ?? {}).length;
      $('s-vars-name').textContent = `${f.name}: ${plural(n, 'variable')}.`;
    } catch {
      variablesFile = null;
      $('s-vars-name').textContent = `${f.name} could not be read as JSON.`;
    }
  });
  $('convert').addEventListener('click', runConvert);

  $('back').addEventListener('click', () => {
    show('browse');
    renderBrowse();
    renderPanel();
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>('#code-view button')) {
    b.addEventListener('click', () => {
      codeView = b.dataset.v as typeof codeView;
      renderCode();
    });
  }
  $('copy').addEventListener('click', async () => {
    if (!output) return;
    if (current === 'images') {
      await copyText(output.media.map((m) => m.fileName).join('\n'));
      return toast('Copied the file names.');
    }
    const f = output.files[current];
    await copyText(f.text);
    const i = output.steps.findIndex((s) => s.copy === f.name);
    if (i >= 0) {
      done.add(i);
      document.querySelectorAll('#steps li')[i + (output.app && settings.app ? 2 : 0)]?.classList.add('done');
    }
    toast(f.kind === 'formulas' ? 'Copied. Paste it into App > Formulas in Studio.' : f.kind === 'report' ? 'Copied the list.' : settings.output === 'container' ? 'Copied. Select a screen in Studio and press Ctrl+V.' : 'Copied. In the Tree view, open a screen\'s ... menu and choose Paste.');
  });
  $('download').addEventListener('click', () => {
    if (!output) return;
    if (current === 'images') return downloadImages();
    const f = output.files[current];
    save(new Blob([f.text], { type: 'text/plain' }), f.name);
  });
  $('download-zip').addEventListener('click', () => {
    if (!output) return;
    const enc = new TextEncoder();
    save(zip([
      ...output.files.map((f) => ({ name: f.name, data: enc.encode(f.text) })),
      ...output.media.map((m) => ({ name: `media/${m.fileName}`, data: bytesOf(m.dataUri) })),
    ]), `${(design?.name ?? 'powerapps').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'powerapps'}.zip`);
  });
  $('download-app').addEventListener('click', downloadApp);
  $('process').addEventListener('click', openProcess);
  $('process-start').addEventListener('click', startProcess);
  $('process-close').addEventListener('click', () => {
    if (processing) processing.abort();
    else $<HTMLDialogElement>('process-dlg').close();
  });
  $('process-dlg').addEventListener('cancel', (e) => { if (processing) e.preventDefault(); });
  $('process-save').addEventListener('click', () => {
    const url = $<HTMLInputElement>('process-url').value.trim() || DEFAULT_SERVER;
    const key = $<HTMLInputElement>('process-key').value.trim();
    localStorage.setItem('figma2pa.process', JSON.stringify({ url, key }));
    if (!processing) checkServer();
  });

  let depth = 0;
  document.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    depth++;
    document.body.classList.add('dragging');
  });
  document.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) document.body.classList.remove('dragging');
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    document.body.classList.remove('dragging');
    const f = e.dataTransfer?.files?.[0];
    if (f) openLocal(f);
  });
  document.addEventListener('paste', (e) => {
    const t = (e.target as HTMLElement)?.tagName;
    if (t === 'INPUT' || t === 'TEXTAREA') return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (parseFigmaUrl(text) && /figma\.com/.test(text)) openLink(text);
  });
}

async function start() {
  wire();
  const token = store.figmaToken();
  const pp = store.penpot();
  if (token) figma = new Figma(token);
  if (pp) penpot = new Penpot(pp.base, pp.token);
  renderSide();
  goHome();
  const params = new URLSearchParams(location.search);
  const link = params.get('open');
  if (figma) {
    figma.me().then((u) => {
      figmaUser = u.name;
      renderSide();
    }, (e) => {
      if (e?.status === 401 || e?.status === 403) {
        figma = null;
        renderSide();
        goHome();
        $<HTMLInputElement>('figma-token').focus();
        toast('Your saved Figma token no longer works. Add a new one to keep browsing.', 'error');
      }
    });
  }
  if (penpot) penpot.me().then((u) => { penpotUser = u; renderSide(); }, () => undefined);
  if (link) openLink(link);
}

start();
