// Drives the web app in a browser against a mocked Figma API: connect, browse a team, open a file,
// pick frames, convert, and check the review screen. Run `npm run site` first.
//   node test/web-check.mjs [screenshot-dir]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

const fixture = read('./fixture.json');
const dash = read('./corpus/dashboard.json');
const prefix = (n, p) => ({ ...n, id: p + n.id, children: n.children?.map((c) => prefix(c, p)) });
dash.document.children[0].children = dash.document.children[0].children.map((n) => prefix(n, 'D'));
const form = read('./corpus/mobile-form.json');
const file = {
  name: 'Service requests',
  lastModified: new Date(Date.now() - 2 * 3600e3).toISOString(),
  document: { children: [
    { name: 'Screens', type: 'CANVAS', children: [...form.document.children[0].children, ...fixture.document.children[0].children] },
    { name: 'Desktop', type: 'CANVAS', children: dash.document.children[0].children },
  ] },
  components: { ...fixture.components, ...dash.components, ...form.components },
  componentSets: { ...fixture.componentSets, ...dash.componentSets, ...form.componentSets },
};
const byId = new Map();
const walk = (n) => { byId.set(n.id, n); (n.children ?? []).forEach(walk); };
file.document.children.forEach(walk);
const shallow = (n, depth) => ({ ...n, children: depth > 0 ? (n.children ?? []).map((c) => shallow(c, depth - 1)) : undefined });

const png = readFileSync(new URL('../docs/images/sample-preview.png', import.meta.url));
const calls = [];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.zip': 'application/zip' };
const server = createServer((req, res) => {
  const p = join('site', decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': mime[extname(p)] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

// index.html must load the script and styles built with it, not a cached older copy.
{
  const html = readFileSync('site/index.html', 'utf8');
  if (!/src="app\.js\?v=[0-9a-f]{10}"/.test(html) || !/href="app\.css\?v=[0-9a-f]{10}"/.test(html)) throw new Error('index.html has no versioned app.js and app.css');
}
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
await pg.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
await pg.route('https://img.test/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));
await pg.route('https://api.figma.com/**', (r) => {
  const u = new URL(r.request().url());
  calls.push(u.pathname + u.search);
  const json = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (r.request().headers()['x-figma-token'] !== 'figd_test') return json({ status: 403, err: 'Invalid token' }, 403);
  const p = u.pathname;
  if (p === '/v1/me') return json({ id: '1', handle: 'Test user', email: 't@example.com' });
  if (p === '/v2/teams/1234567890/folders') return json({ name: 'Acme Design', folders: [{ id: 'F1', name: 'Field apps', parent_folder_id: null }] });
  if (p === '/v2/folders/F1/folders') return json({ name: 'Field apps', folders: [] });
  if (p === '/v2/folders/F1/files') return json({ name: 'Field apps', files: [{ key: 'KEY1', name: 'Service requests', thumbnail_url: 'https://img.test/t.png', last_modified: file.lastModified }] });
  if (p === '/v1/files/KEY1' && u.searchParams.get('depth') === '3') return json({ ...file, document: shallow(file.document, 3) });
  if (p === '/v1/files/KEY1/nodes') {
    const ids = u.searchParams.get('ids').split(',');
    return json({ name: file.name, nodes: Object.fromEntries(ids.map((id) => [id, { document: byId.get(id), components: file.components, componentSets: file.componentSets }])) });
  }
  if (p === '/v1/images/KEY1') {
    const ids = u.searchParams.get('ids').split(',');
    return json({ images: Object.fromEntries(ids.map((id) => [id, `https://img.test/${encodeURIComponent(id)}.${u.searchParams.get('format')}`])) });
  }
  if (p === '/v1/files/KEY1/images') return json({ meta: { images: {} } });
  if (p === '/v1/files/KEY1/variables/local') return json({ status: 403, err: 'Enterprise only' }, 403);
  return json({ status: 404, err: 'Not found' }, 404);
});
await pg.route('https://img.test/**.svg', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));

const fail = (m) => { console.log('FAIL ' + m); process.exitCode = 1; };
const shot = async (name) => out && pg.screenshot({ path: `${out}/${name}.png` });

await pg.goto(base);
await pg.waitForSelector('#view-start:not([hidden])');
await shot('1-start');
await pg.fill('#figma-token', 'figd_test');
await pg.fill('#figma-team', 'https://www.figma.com/files/team/1234567890/Acme-Design');
await pg.click('#figma-connect');
await pg.waitForSelector('#view-home:not([hidden])');
await pg.getByRole('button', { name: 'Acme Design' }).click();
await pg.getByRole('button', { name: 'Field apps' }).click();
await pg.locator('#tree').getByRole('button', { name: 'Service requests' }).click();
await pg.waitForSelector('#view-browse:not([hidden]) .frame');
await pg.waitForSelector('#grid .frame img');
const cards = await pg.locator('#grid .frame').count();
if (cards !== 2) fail(`expected 2 frames on the first page, got ${cards}`);
await pg.locator('#grid .frame').nth(0).click();
await pg.locator('#grid .frame').nth(1).click();
await pg.getByRole('tab', { name: /Desktop/ }).click();
await pg.locator('#grid .frame').nth(0).click();
await shot('2-browse');
const label = await pg.textContent('#convert');
if (label !== 'Convert 3 frames') fail(`convert button says "${label}"`);
await pg.click('#convert');
await pg.waitForSelector('#view-review:not([hidden])', { timeout: 30000 });
await shot('3-review');
const title = await pg.textContent('#code-title');
if (title !== 'All screens') fail(`review opens on "${title}"`);
const code = await pg.textContent('#code');
if (!/Screens:/.test(code)) fail('review code has no Screens:');
const files = await pg.locator('#files .item').allTextContents();
if (files.length < 4) fail(`file list: ${files.join(', ')}`);
await pg.locator('#files .item').nth(1).click();
await shot('4-review-screen');

// Process: the process server (with a stand-in engine) works on the app and the files come back.
{
  const { spawn } = await import('node:child_process');
  const port = 47000 + Math.floor(Math.random() * 900);
  const key = 'pk_web_check_key_123456789';
  const fake = new URL('./helper/fake-codex.mjs', import.meta.url).pathname;
  const server = spawn(process.execPath, ['helper/process-server.mjs', '--port', String(port), '--codex', fake], { env: { ...process.env, PROCESS_KEY: key }, stdio: ['ignore', 'pipe', 'inherit'] });
  let said = '';
  await new Promise((ok) => server.stdout.on('data', (d) => { said += d; if (/Ready\./.test(said)) ok(); }));
  const brand = /codex|chatgpt|openai/i;
  try {
    await pg.click('#process');
    await pg.waitForSelector('#process-dlg[open]');
    await pg.waitForFunction(() => /address and access key/.test(document.querySelector('#process-status')?.textContent ?? ''));
    await pg.fill('#process-url', `http://127.0.0.1:${port}`);
    await pg.fill('#process-key', 'pk_wrong');
    await pg.click('#process-save');
    await pg.waitForFunction(() => /access key is wrong/.test(document.querySelector('#process-status')?.textContent ?? ''), null, { timeout: 10000 });
    await pg.fill('#process-key', key);
    await pg.click('#process-save');
    await pg.waitForFunction(() => /^Ready/.test(document.querySelector('#process-status')?.textContent ?? ''), null, { timeout: 10000 });
    await shot('4b-process-ready');
    await pg.click('#process-start');
    await pg.waitForFunction(() => /^Done/.test(document.querySelector('#process-status')?.textContent ?? ''), null, { timeout: 30000 });
    await shot('4c-process-done');
    const dialogText = await pg.textContent('#process-dlg');
    if (brand.test(dialogText)) fail(`Process dialog names the engine: ${dialogText.match(brand)[0]}`);
    const log = await pg.locator('#process-log li').allTextContents();
    if (!log.some((l) => /get_yaml_syntax_guide/.test(l))) fail(`process log: ${log.join(' | ')}`);
    await pg.click('#process-close');
    if (!/processed/.test(await pg.textContent('#review-meta'))) fail('review does not say processed');
    await pg.locator('#files .item', { hasText: 'All screens' }).click();
    if (!/varProcessed/.test(await pg.textContent('#code'))) fail('All screens has no processed edit');
    // With the server gone, the dialog says so and opens the server fields.
    server.kill();
    await pg.click('#process');
    await pg.waitForSelector('#process-server[open]', { timeout: 10000 });
    await shot('4d-process-unreachable');
    await pg.click('#process-close');
  } finally {
    server.kill();
  }
  for (const f of ['site/index.html', 'site/app.js']) if (brand.test(readFileSync(f, 'utf8'))) fail(`${f} names the engine`);
}
await pg.click('#back');
await pg.waitForSelector('#view-browse:not([hidden])');
if ((await pg.textContent('#convert')) !== 'Convert 3 frames') fail('selection lost after going back');

const tokenCalls = calls.filter((c) => c.startsWith('/v1/files/KEY1?')).length;
if (tokenCalls !== 1) fail(`file outline fetched ${tokenCalls} times`);
if (errors.length) fail('page errors: ' + errors.join(' | '));

const pg2 = await b.newPage({ viewport: { width: 1440, height: 900 } });
pg2.on('pageerror', (e) => errors.push(e.message));
pg2.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
await pg2.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
await pg2.goto(base);
await pg2.setInputFiles('#file-input', { name: 'wireframe.excalidraw', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(read('./sources/wireframe.excalidraw'))) });
await pg2.waitForSelector('#view-browse:not([hidden]) .frame img');
const ex = await pg2.locator('#grid .frame').count();
if (ex !== 2) fail(`excalidraw: expected 2 frames, got ${ex}`);
await pg2.click('#select-all');
await pg2.click('#convert');
await pg2.waitForSelector('#view-review:not([hidden])', { timeout: 30000 });
if (out) await pg2.screenshot({ path: `${out}/5-excalidraw-review.png` });
const exCode = await pg2.textContent('#code');
if (!/Label@|Text:/.test(exCode)) fail('excalidraw conversion has no text');
if (errors.length) fail('page errors: ' + errors.join(' | '));

const pg3 = await b.newPage({ viewport: { width: 1440, height: 900 } });
pg3.on('pageerror', (e) => errors.push(e.message));
pg3.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
await pg3.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
await pg3.goto(base);
await pg3.setInputFiles('#file-input', { name: 'profile.sketch', mimeType: 'application/zip', buffer: readFileSync(new URL('./sources/profile.sketch', import.meta.url)) });
await pg3.waitForSelector('#view-browse:not([hidden]) .frame img');
if (out) await pg3.screenshot({ path: `${out}/6-sketch-browse.png` });
await pg3.click('#select-all');
await pg3.click('#convert');
await pg3.waitForSelector('#view-review:not([hidden])', { timeout: 30000 });
const sk = await pg3.textContent('#code');
if (!/Your profile/.test(sk) || !/Jordan Lee/.test(sk) || !/Continue/.test(sk)) fail('sketch conversion is missing text');
if (!/Button/.test(sk)) fail('sketch symbol did not become a button');
if (out) await pg3.screenshot({ path: `${out}/7-sketch-review.png` });

const ROOT = '00000000-0000-0000-0000-000000000000';
const penpotFile = { id: 'PF1', name: 'Booking flow', data: { pages: ['pg1'], pagesIndex: { pg1: { name: 'Mobile', objects: {
  [ROOT]: { id: ROOT, type: 'frame', name: 'Root', shapes: ['b1'] },
  b1: { id: 'b1', type: 'frame', name: 'Book a room', x: 100, y: 100, width: 390, height: 844, fills: [{ fillColor: '#FFFFFF', fillOpacity: 1 }], shapes: ['t1', 'r1', 'c1'],
    layout: 'flex', layoutFlexDir: 'column', layoutGap: { rowGap: 16, columnGap: 0 }, layoutPadding: { p1: 24, p2: 24, p3: 24, p4: 24 } },
  t1: { id: 't1', type: 'text', name: 'Heading', x: 124, y: 124, width: 342, height: 32, content: { type: 'root', children: [{ type: 'paragraph-set', children: [{ type: 'paragraph', textAlign: 'left', children: [{ text: 'Pick a date', fontFamily: 'Work Sans', fontSize: '24', fontWeight: '700', fillColor: '#111111', fillOpacity: 1 }] }] }] } },
  r1: { id: 'r1', type: 'rect', name: 'Calendar', x: 124, y: 172, width: 342, height: 300, rx: 12, fills: [{ fillColor: '#EEF1F6', fillOpacity: 1 }], strokes: [{ strokeColor: '#C3C9D4', strokeOpacity: 1, strokeWidth: 1, strokeStyle: 'solid' }] },
  c1: { id: 'c1', type: 'circle', name: 'Dot', x: 124, y: 488, width: 24, height: 24, fills: [{ fillColor: '#2B45C8', fillOpacity: 1 }] },
} } } } };
const pg4 = await b.newPage({ viewport: { width: 1440, height: 900 } });
pg4.on('pageerror', (e) => errors.push(e.message));
pg4.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(m.text()); });
await pg4.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
await pg4.route('https://penpot.test/api/rpc/command/**', (r) => {
  const cmd = r.request().url().split('/').pop();
  const body = { 'get-profile': { fullname: 'Test user' }, 'get-teams': [{ id: 'T1', name: 'Default', isDefault: true }], 'get-projects': [{ id: 'PR1', name: 'Hotel app' }], 'get-project-files': [{ id: 'PF1', name: 'Booking flow' }], 'get-file': penpotFile }[cmd];
  if (r.request().headers().authorization !== 'Token pp_test') return r.fulfill({ status: 401, body: '' });
  return r.fulfill({ status: body ? 200 : 404, contentType: 'application/json', body: JSON.stringify(body ?? {}) });
});
await pg4.goto(base);
await pg4.click('#start-penpot');
await pg4.fill('#penpot-base', 'https://penpot.test/');
await pg4.fill('#penpot-token', 'pp_test');
await pg4.click('#penpot-connect');
await pg4.waitForSelector('#view-home:not([hidden])');
await pg4.getByRole('button', { name: 'Your projects' }).click();
await pg4.getByRole('button', { name: 'Hotel app' }).click();
await pg4.getByRole('button', { name: 'Booking flow' }).click();
await pg4.waitForSelector('#view-browse:not([hidden]) .frame img');
await pg4.click('#select-all');
await pg4.click('#convert');
await pg4.waitForSelector('#view-review:not([hidden])', { timeout: 30000 });
const pp = await pg4.textContent('#code');
if (!/Pick a date/.test(pp) || !/LayoutDirection\.Vertical/.test(pp)) fail('penpot conversion is missing text or auto layout');
if (out) await pg4.screenshot({ path: `${out}/8-penpot-review.png` });
if (errors.length) fail('page errors: ' + errors.join(' | '));

await b.close();
server.close();
if (!process.exitCode) console.log('web app ok: Figma browse and convert, Excalidraw, Sketch and Penpot');
