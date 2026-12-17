// Fidelity harness: converts every Figma snapshot in the corpus, draws the result the way Power
// Apps lays it out, and compares it with Figma, by layer position and by pixels.
//
//   node test/fidelity.mjs [--check] [--update-baseline] [--out dir] [snapshot.json | dir]...
//
// Inputs: test/corpus/*.json (public, committed) plus any files or folders given on the command
// line or in FIDELITY_CORPUS (path list), for private designs that must stay out of the repo.
// A snapshot is what the plugin's "Save test snapshot" writes; a Figma REST file response works too.
// Figma's picture: the snapshot's PNG, else a drawing of the layers at their Figma positions.
// Studio's picture (optional): <snapshot>.studio/<frame name>.png next to the snapshot, saved from
// Studio at 100% zoom, is diffed with Figma as well, since Studio is the real ground truth.
//
// Writes <out>/index.html (side by side, diff, worst layers), <out>/summary.json and one .msapp per
// snapshot (fixed size, so Studio draws each screen at its Figma design size).
// --check fails when a committed corpus frame got worse than test/corpus/baseline.json;
// --update-baseline rewrites that file from this run.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, basename, dirname, resolve, relative } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const core = await import('../dist/core.mjs');

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const outIdx = args.indexOf('--out');
const outDir = resolve(outIdx >= 0 ? args[outIdx + 1] : join(here, 'fidelity', 'out'));
const extra = [...args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out'), ...(process.env.FIDELITY_CORPUS ?? '').split(/[:;]/).filter(Boolean)];
const corpusDir = join(here, 'corpus');
// Pixel numbers depend on the machine's fonts and anti-aliasing, so each machine that checks keeps its
// own baseline: FIDELITY_BASELINE=baseline.ci.json on GitHub's runners (see .github/workflows/ci.yml).
const baselineFile = join(corpusDir, process.env.FIDELITY_BASELINE || 'baseline.json');
const GEOMETRY_TOLERANCE = 2; // px: a layer within this of Figma on every edge counts as matching
const PIXEL_THRESHOLD = 48; // summed RGB difference above which a pixel counts as different
const LOOK_THRESHOLD = 12; // % of a layer's pixels that differ before it is listed as looking different

function listInputs() {
  const files = [];
  const add = (p, committed) => {
    if (!existsSync(p)) return console.warn('skip missing', p);
    if (statSync(p).isDirectory()) for (const f of readdirSync(p).sort()) { if (f.endsWith('.json') && !f.endsWith('.controls.json') && !/^baseline(\..+)?\.json$/.test(f)) files.push({ path: join(p, f), committed }); }
    else files.push({ path: p, committed });
  };
  add(corpusDir, true);
  add(join(here, 'fixture.json'), true); // the generated unit-test file doubles as a corpus entry
  for (const p of extra) add(resolve(p), false);
  return files;
}

const slug = (s) => s.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'frame';

/** Each layer's box relative to the frame, from Figma's absoluteBoundingBox. */
function figmaBoxes(frame) {
  const o = frame.absoluteBoundingBox;
  const m = new Map();
  const walk = (n, hidden) => {
    const h = hidden || n.visible === false;
    const b = n.absoluteBoundingBox;
    if (b) m.set(n.id, { id: n.id, x: b.x - o.x, y: b.y - o.y, width: b.width, height: b.height, name: n.name, type: n.type, hidden: h, leaf: !n.children?.length });
    for (const c of n.children ?? []) walk(c, h);
  };
  walk(frame, false);
  return m;
}

function geometry(result, figma, rendered) {
  // One Figma layer can give several controls (a container and the gallery inside it): the one
  // closest to the layer's box stands for it.
  const byLayer = new Map();
  for (const [control, id] of Object.entries(result.sources ?? {})) {
    const f = figma.get(id);
    if (!f || f.hidden) continue;
    const r = rendered[control];
    let row;
    if (!r) row = { control, layer: f.name, id, missing: true, delta: Infinity };
    else {
      const d = { dx: r.x - f.x, dy: r.y - f.y, dw: r.width - f.width, dh: r.height - f.height };
      // A text box that fills the rest of its row is wider than Figma's hug-width box but starts in
      // the same place; where its text lands is the pixel check's job, so only narrower counts.
      const wide = f.type === 'TEXT' && d.dw > 0 && Math.abs(d.dx) <= GEOMETRY_TOLERANCE;
      const delta = Math.max(...Object.entries(d).map(([k, v]) => (k === 'dw' && wide ? 0 : Math.abs(v))));
      row = { control, type: r.type, layer: f.name, id, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Math.round(v * 10) / 10])), delta: Math.round(delta * 10) / 10 };
    }
    const prev = byLayer.get(id);
    if (!prev || row.delta < prev.delta) byLayer.set(id, row);
  }
  const rows = [...byLayer.values()].sort((a, b) => b.delta - a.delta);
  const off = rows.filter((r) => r.delta > GEOMETRY_TOLERANCE);
  return { checked: rows.length, off: off.length, matched: rows.length ? Math.round(((rows.length - off.length) / rows.length) * 1000) / 10 : 100, worst: off.slice(0, 15) };
}

/** Pixel diff of two PNG data URIs in the page; returns % different pixels and a diff picture. */
async function pixelDiff(page, a, b, w, h, regions = []) {
  return page.evaluate(async ({ a, b, w, h, T, regions }) => {
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const cv = (img) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h); };
    const da = cv(ia), db = cv(ib);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const ox = out.getContext('2d'); const od = ox.createImageData(w, h);
    // A pixel differs only if nothing within 1px in the other picture matches it, so sub-pixel
    // text placement and anti-aliasing don't count, but a wrong color or a moved layer does.
    const near = (p, q, x, y) => {
      const i = (y * w + x) * 4;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = (yy * w + xx) * 4;
        if (Math.abs(p.data[i] - q.data[j]) + Math.abs(p.data[i + 1] - q.data[j + 1]) + Math.abs(p.data[i + 2] - q.data[j + 2]) <= T) return true;
      }
      return false;
    };
    let diff = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const g = (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3;
      if (!near(da, db, x, y) || !near(db, da, x, y)) { diff++; od.data.set([230, 30, 60, 255], i); }
      else od.data.set([g, g, g, 60], i);
    }
    ox.putImageData(od, 0, 0);
    // Share of differing pixels inside each Figma layer's box: which layers look different.
    const looks = [];
    for (const r of regions) {
      const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
      const x1 = Math.min(w, Math.ceil(r.x + r.width)), y1 = Math.min(h, Math.ceil(r.y + r.height));
      let n = 0, d = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; if (od.data[(y * w + x) * 4] === 230 && od.data[(y * w + x) * 4 + 3] === 255) d++; }
      if (n >= 16) looks.push({ ...r, percent: Math.round((d / n) * 1000) / 10 });
    }
    return { percent: Math.round((diff / (w * h)) * 10000) / 100, image: out.toDataURL('image/png'), looks };
  }, { a, b, w, h, T: PIXEL_THRESHOLD, regions });
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
mkdirSync(join(outDir, 'img'), { recursive: true });
const summary = [];

for (const input of listInputs()) {
  let json;
  try { json = JSON.parse(readFileSync(input.path, 'utf8')); } catch (e) { console.warn('skip unreadable', input.path, e.message); continue; }
  const snap = core.isSnapshot(json) ? json : core.snapshotFromRest(json);
  if (!snap.frames.length) { console.warn('skip, no frames:', input.path); continue; }
  const { screens, formulas } = core.convertSnapshot(snap, { imageMode: 'inline' });
  const studioDir = input.path.replace(/\.json$/, '.studio');
  // The same screens as one app file, to open in Studio (Apps > Import app) and screenshot each
  // screen at 100% zoom into the .studio folder above.
  const appFile = `${slug(basename(input.path, '.json'))}.msapp`;
  writeFileSync(join(outDir, appFile), core.buildMsapp({ appName: `Fidelity ${snap.file}`.slice(0, 60), screens: screens.map((x) => x.result), formulas, responsive: false }));
  for (const s of screens) {
    const frame = s.frame.node;
    const w = Math.round(frame.absoluteBoundingBox.width), h = Math.round(frame.absoluteBoundingBox.height);
    const id = `${slug(basename(input.path, '.json'))}--${slug(frame.name)}`;
    await page.setViewportSize({ width: w, height: h });
    await page.setContent('<!doctype html><html><body style="margin:0"><div id="root"></div></body></html>');
    await page.addScriptTag({ path: join(here, 'fidelity', 'pa-render.js') });
    await page.addScriptTag({ path: join(here, 'fidelity', 'figma-render.js') });
    // Figma's picture
    let figmaPng = s.frame.png;
    if (!figmaPng) {
      await page.evaluate(({ f, a }) => window.renderFigma(document.getElementById('root'), f, a), { f: frame, a: snap.assets ?? { nodes: {}, imageFills: {} } });
      await page.evaluate(() => document.fonts.ready);
      figmaPng = 'data:image/png;base64,' + (await page.locator('#root').screenshot()).toString('base64');
    }
    // Power Apps' picture
    const { boxes, issues } = await page.evaluate(({ r, f }) => window.renderPowerApps(document.getElementById('root'), r, f), { r: s.result, f: formulas });
    await page.evaluate(() => document.fonts.ready);
    const paPng = 'data:image/png;base64,' + (await page.locator('#root').screenshot()).toString('base64');
    const fboxes = figmaBoxes(frame);
    // Without exported graphics (a REST file) vectors show placeholders on both sides: leave them out.
    const noGraphics = !Object.keys(snap.assets?.nodes ?? {}).length;
    const regions = [...fboxes.values()].filter((b) => b.leaf && !b.hidden && !(noGraphics && ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON'].includes(b.type))).map(({ x, y, width, height, name, type, id }) => ({ x, y, width, height, name, type, id }));
    const px = await pixelDiff(page, figmaPng, paPng, w, h, regions);
    const looksOff = px.looks.filter((l) => l.percent > LOOK_THRESHOLD).sort((a, b) => b.percent - a.percent);
    let studio = null;
    const studioFile = join(studioDir, `${frame.name}.png`);
    if (existsSync(studioFile)) {
      const sp = 'data:image/png;base64,' + readFileSync(studioFile).toString('base64');
      const sd = await pixelDiff(page, figmaPng, sp, w, h);
      writeFileSync(join(outDir, 'img', `${id}.studio.png`), readFileSync(studioFile));
      writeFileSync(join(outDir, 'img', `${id}.studio-diff.png`), Buffer.from(sd.image.split(',')[1], 'base64'));
      studio = { percent: sd.percent };
    }
    const geo = geometry(s.result, fboxes, boxes);
    for (const [k, v] of [['figma', figmaPng], ['powerapps', paPng], ['diff', px.image]]) writeFileSync(join(outDir, 'img', `${id}.${k}.png`), Buffer.from(v.split(',')[1], 'base64'));
    writeFileSync(join(outDir, `${id}.pa.yaml`), s.yaml);
    const row = {
      id, file: input.committed ? relative(here, input.path) : basename(input.path), committed: input.committed, frame: frame.name, width: w, height: h,
      figmaSource: s.frame.png ? 'figma export' : 'layer drawing',
      pixelDiff: px.percent, studioDiff: studio?.percent ?? null,
      looksOff: looksOff.length, looksWorst: looksOff.slice(0, 15).map(({ name, type, id, percent }) => ({ layer: name, type, id, percent })),
      layers: geo.checked, layersOff: geo.off, layersMatched: geo.matched, worst: geo.worst,
      warnings: s.result.warnings, previewIssues: [...new Set(issues)].slice(0, 30),
    };
    summary.push(row);
    console.log(`${geo.off || looksOff.length ? '~' : 'ok'}    ${row.file} / ${frame.name}: ${geo.matched}% of ${geo.checked} layers within ${GEOMETRY_TOLERANCE}px, ${looksOff.length} layers look different, ${px.percent}% pixels differ${studio ? `, Studio ${studio.percent}%` : ''}`);
  }
}
await browser.close();

// ---------- report ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const card = (r) => `
<section>
  <h2>${esc(r.file)} · ${esc(r.frame)} <small>${r.width}×${r.height}</small></h2>
  <p class="stats"><b>${r.layersMatched}%</b> of ${r.layers} layers within ${GEOMETRY_TOLERANCE}px · <b>${r.looksOff}</b> layers look different · <b>${r.pixelDiff}%</b> pixels differ from Figma (${r.figmaSource})${r.studioDiff != null ? ` · Studio screenshot: <b>${r.studioDiff}%</b>` : ''}</p>
  <div class="imgs">
    <figure><img src="img/${r.id}.figma.png"><figcaption>Figma</figcaption></figure>
    <figure><img src="img/${r.id}.powerapps.png"><figcaption>Power Apps (preview)</figcaption></figure>
    <figure><img src="img/${r.id}.diff.png"><figcaption>Difference</figcaption></figure>
    ${r.studioDiff != null ? `<figure><img src="img/${r.id}.studio.png"><figcaption>Studio</figcaption></figure><figure><img src="img/${r.id}.studio-diff.png"><figcaption>Studio vs Figma</figcaption></figure>` : ''}
  </div>
  ${r.worst.length ? `<table><tr><th>Control</th><th>Figma layer</th><th>dx</th><th>dy</th><th>dw</th><th>dh</th></tr>${r.worst.map((w) => `<tr><td>${esc(w.control)}</td><td>${esc(w.layer)}</td>${w.missing ? '<td colspan=4>not drawn</td>' : ['dx', 'dy', 'dw', 'dh'].map((k) => `<td class="${Math.abs(w[k]) > GEOMETRY_TOLERANCE ? 'bad' : ''}">${w[k]}</td>`).join('')}</tr>`).join('')}</table>` : '<p>Every converted layer sits where Figma has it.</p>'}
  ${r.looksWorst.length ? `<table><tr><th>Figma layer that looks different</th><th>Type</th><th>% of its pixels</th></tr>${r.looksWorst.map((l) => `<tr><td>${esc(l.layer)}</td><td>${l.type}</td><td class="bad">${l.percent}</td></tr>`).join('')}</table>` : ''}
  ${r.previewIssues.length ? `<details><summary>Preview notes (${r.previewIssues.length})</summary><ul>${r.previewIssues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}
  ${r.warnings.length ? `<details><summary>Converter warnings (${r.warnings.length})</summary><ul>${r.warnings.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}
</section>`;
writeFileSync(join(outDir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Fidelity report</title>
<style>body{font:14px system-ui,sans-serif;margin:24px;color:#222}section{border-top:1px solid #ddd;padding:12px 0 24px}h2{font-size:16px;margin:0 0 4px}small{color:#777;font-weight:400}
.imgs{display:flex;gap:12px;overflow-x:auto}figure{margin:0}img{max-width:420px;border:1px solid #ccc;display:block}figcaption{color:#666;font-size:12px}
table{border-collapse:collapse;margin-top:8px}td,th{border:1px solid #ddd;padding:2px 8px;text-align:left}.bad{color:#c0143c;font-weight:600}</style>
<h1>Figma to Power Apps fidelity</h1>
<p>${summary.length} frames. Layer positions compare each converted control with its Figma layer. The Power Apps picture is a browser preview of Studio's layout rules; a Studio screenshot (when present) is the real thing. Fonts missing on the test machine add pixel noise around text.</p>
${summary.map(card).join('')}`);
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(`\nreport: ${join(outDir, 'index.html')}`);

// ---------- baseline ----------
const committed = summary.filter((r) => r.committed);
if (flag('--update-baseline')) {
  writeFileSync(baselineFile, JSON.stringify(Object.fromEntries(committed.map((r) => [r.id, { layersOff: r.layersOff, looksOff: r.looksOff, pixelDiff: r.pixelDiff }])), null, 1) + '\n');
  console.log('baseline updated:', baselineFile);
} else if (flag('--check')) {
  const base = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {};
  const worse = committed.filter((r) => base[r.id] && (r.layersOff > base[r.id].layersOff || r.looksOff > (base[r.id].looksOff ?? Infinity) || r.pixelDiff > base[r.id].pixelDiff + 0.5));
  for (const r of worse) console.log(`FAIL  ${r.id}: ${r.layersOff} layers off (baseline ${base[r.id].layersOff}), ${r.looksOff} look different (baseline ${base[r.id].looksOff}), ${r.pixelDiff}% pixels (baseline ${base[r.id].pixelDiff}%)`);
  if (worse.length) process.exit(1);
  console.log('fidelity: no frame got worse than the baseline');
}
