// Pre-publish check for the Figma plugin: run `npm run publish-check` before Plugins > Manage plugins > Publish.
// Exits non-zero, listing what to fix, when the plugin is not ready to publish.
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const m = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const problems = [];
const ok = [];
const need = (cond, good, bad) => (cond ? ok.push(good) : problems.push(bad));

need(m.name === 'Figma to Power Apps', 'name', 'manifest name should be "Figma to Power Apps"');
need(typeof m.id === 'string' && /^\d{6,}$/.test(m.id),
  `id ${m.id}`,
  `manifest id is "${m.id}": replace it with the numeric id Figma gives you (see publish/PUBLISHING.md, step 2)`);
need(m.api === '1.0.0', 'api 1.0.0', 'api should be "1.0.0"');
need(Array.isArray(m.editorType) && m.editorType.includes('figma'), 'editorType includes figma', 'editorType must include "figma"');
need(m.documentAccess === 'dynamic-page', 'documentAccess dynamic-page', 'documentAccess must be "dynamic-page" for new plugins');
need(JSON.stringify(m.networkAccess?.allowedDomains) === '["none"]', 'network access: none', 'networkAccess.allowedDomains should be ["none"]: the plugin never goes online');

for (const f of [m.main, m.ui]) need(existsSync(join(root, f)), `${f} built`, `${f} is missing: run npm run build`);
if (existsSync(join(root, m.main))) {
  const code = readFileSync(join(root, m.main), 'utf8');
  need(!/\bfetch\(|XMLHttpRequest|WebSocket/.test(code), 'plugin code makes no network calls', 'plugin code calls the network but the manifest says none');
  // Built files older than the sources mean the publish would ship stale code.
  const newest = (dir) => readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs).reduce((a, b) => Math.max(a, b), 0);
  need(statSync(join(root, m.main)).mtimeMs >= newest(join(root, 'src/core')) && statSync(join(root, m.main)).mtimeMs >= newest(join(root, 'src/plugin')),
    'build is newer than the sources', 'dist/plugin is older than src: run npm run build');
}
const ui = existsSync(join(root, m.ui)) ? readFileSync(join(root, m.ui), 'utf8') : '';
need(!/<script[^>]+src=["']https?:|<link[^>]+href=["']https?:/i.test(ui), 'UI loads nothing from the web', 'ui.html loads a remote script or stylesheet; inline it');

const png = (f) => {
  const p = join(root, 'publish', f);
  if (!existsSync(p)) return null;
  const b = readFileSync(p);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};
const icon = png('icon.png');
const cover = png('cover.png');
need(icon?.w === 128 && icon?.h === 128, 'icon 128 x 128', 'publish/icon.png must be 128 x 128 (node publish/render.mjs)');
need(cover?.w === 1920 && cover?.h === 1080, 'cover 1920 x 1080', 'publish/cover.png must be 1920 x 1080 (node publish/render.mjs)');

for (const g of ok) console.log('ok   ', g);
for (const p of problems) console.log('TODO ', p);
console.log(problems.length ? `\n${problems.length} to fix before publishing.` : '\nReady to publish.');
process.exit(problems.length ? 1 : 0);
