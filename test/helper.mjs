// Process server: runs helper/process-server.mjs with a stand-in for codex, sends a converted app
// the way the web page does, and checks the finished files and the .msapp that come back.
//   node test/helper.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { build } from 'esbuild';
import YAML from 'yaml';

const tmp = new URL('./helper/.bundle.mjs', import.meta.url);
await build({ stdin: { contents: "export * from './src/web/pipeline'; export * from './src/web/process';", resolveDir: '.', loader: 'ts' }, bundle: true, outfile: tmp.pathname, format: 'esm', platform: 'node', logLevel: 'warning' });
const web = await import(tmp.href);
rmSync(tmp);

const fake = new URL('./helper/fake-codex.mjs', import.meta.url).pathname;
const port = 47000 + Math.floor(Math.random() * 900);
const base = `http://127.0.0.1:${port}`;
const KEY = 'pk_test_key_for_the_process_server';
const server = { url: base, key: KEY };
function startHelper(env = {}, extra = []) {
  const p = spawn(process.execPath, ['helper/process-server.mjs', '--port', String(port), '--codex', fake, ...extra], { env: { ...process.env, PROCESS_KEY: KEY, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  return new Promise((ok) => p.stdout.on('data', (d) => { out += d; if (/Ready\./.test(out)) ok(Object.assign(p, { out: () => out })); }));
}
const run = (o, notes = '', events = [], signal = new AbortController().signal) => web.processOutput(server, 'Fixture', o, notes, (e) => events.push(e), signal, 100);
const stop = (p) => new Promise((ok) => { p.on('close', ok); p.kill(); });

const file = JSON.parse(readFileSync(new URL('./fixture.json', import.meta.url), 'utf8'));
const frames = web.framesOf(file);
const options = { output: 'screen', imageMode: 'inline', responsive: 'smart', mergeBreakpoints: true, preserveAutoLayout: true, detectComponents: true, detectGalleries: true, includeHidden: false, fontScale: 0.75, useVariables: true };
const convert = (o) => web.convert({ file, frames, options: { ...options, ...o }, api: null, existingFormulas: 'Existing = 1;', variables: null }, () => {});

function unzip(buf) {
  const out = new Map();
  let e = buf.length - 22;
  while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    out.set(name, (method ? inflateRawSync(raw) : raw).toString('utf8'));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

let helper = await startHelper();
try {
  // Status the page shows before a run.
  assert.match(helper.out(), new RegExp(`Access key: ${KEY}`));
  const s = await web.serverStatus(server);
  assert.equal(s.reach, 'ok');
  assert.equal(s.ok, true);
  assert.equal(s.powerlibs, true);

  // The access key is needed, and other sites may not use the server.
  assert.equal((await web.serverStatus({ url: base, key: 'pk_wrong' })).reach, 'key');
  assert.equal((await web.serverStatus({ url: base, key: '' })).reach, 'key');
  assert.equal((await web.serverStatus({ url: 'http://127.0.0.1:1', key: KEY }, 1000)).reach, 'unreachable');
  const bad = await fetch(`${base}/health`, { headers: { origin: 'https://evil.example', authorization: `Bearer ${KEY}` } });
  assert.equal(bad.status, 403);
  const preflight = await fetch(`${base}/jobs`, { method: 'OPTIONS', headers: { origin: 'https://jritchiedev.github.io', 'access-control-request-private-network': 'true', 'access-control-request-headers': 'authorization,content-type' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-private-network'), 'true');
  assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/);
  assert.equal((await fetch(`${base}/jobs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);

  // Whole app: the .msapp goes in, Codex edits Src/, and the paste files follow.
  const o = await convert({});
  assert.ok(o.app && o.solution, 'converted app has an .msapp and a solution');
  const events = [];
  const r = await run(o, 'Make Submit save.', events);
  // Nothing the page shows names the tools behind the server.
  for (const e of events) assert.doesNotMatch(e.text, /codex|chatgpt/i);
  assert.ok(events.some((e) => e.kind === 'tool' && /get_yaml_syntax_guide/.test(e.text)), 'tool calls are streamed');
  assert.ok(events.some((e) => e.kind === 'edit'), 'edits are streamed');
  assert.match(r.summary, /Added OnVisible/);
  const { output: next, changed } = web.applyResult(o, r);
  assert.ok(changed.length >= 2, `changed ${changed}`);
  const screen = next.files.find((f) => f.kind === 'screen');
  assert.match(screen.text, /OnVisible: =Set\(varProcessed, true\)/);
  assert.match(screen.text, /^# Generated from Figma/);
  for (const f of next.files.filter((f) => /\.pa\.yaml$/.test(f.name))) YAML.parse(f.text);
  const all = next.files.find((f) => f.kind === 'all');
  if (all) assert.match(all.text, /varProcessed/);
  const formulas = next.files.find((f) => f.name === 'App.Formulas.txt');
  assert.match(formulas.text, /^ProcessedBy = "codex";/);
  assert.match(formulas.text, /Existing = 1;/);
  assert.match(next.files.find((f) => f.name === 'App.pa.yaml').text, /=ProcessedBy = "codex";/);
  assert.equal(next.solution, undefined, 'solution is dropped after processing');
  const msapp = unzip(Buffer.from(next.app.bytes));
  const before = unzip(Buffer.from(o.app.bytes));
  assert.deepEqual([...msapp.keys()].sort(), [...before.keys()].sort(), 'same files in the app');
  assert.ok([...msapp].some(([n, t]) => n.startsWith('Src/') && /varProcessed/.test(t)), 'the .msapp has the edit');
  assert.equal(msapp.get('Properties.json'), before.get('Properties.json'));
  assert.match(msapp.get('Src/App.pa.yaml'), /ProcessedBy/);

  // Container output has no app: the files themselves go to Codex.
  const c = await convert({ output: 'container' });
  assert.equal(c.app, undefined);
  const rc = await run(c);
  assert.equal(rc.msapp, undefined);
  const nc = web.applyResult(c, rc).output;
  assert.match(nc.files.find((f) => f.kind === 'screen').text, /varProcessed|ProcessedBy/);
  assert.match(nc.files.find((f) => f.name === 'App.Formulas.txt').text, /ProcessedBy/);

  // Several screens, no app (Images = Media files): All screens is rebuilt from the edited screen.
  const m = await convert({ imageMode: 'media' });
  if (m.files.some((f) => f.kind === 'all')) {
    const rm = await run(m);
    const nm = web.applyResult(m, rm).output;
    assert.match(nm.files.find((f) => f.kind === 'all').text, /varProcessed/);
    YAML.parse(nm.files.find((f) => f.kind === 'all').text);
  }

  // A failed run reports the error and leaves the output alone.
  await stop(helper);
  helper = await startHelper({ FAKE_CODEX_FAIL: '1' });
  await assert.rejects(run(o), (e) => /The build stopped with an error[\s\S]*boom/.test(e.message) && !/codex/i.test(e.message.split('\n')[0]));

  // Stop ends a long run; a second run waits for the first.
  await stop(helper);
  helper = await startHelper({ FAKE_CODEX_SLOW: '1' });
  const ctrl = new AbortController();
  const slow = run(o, '', [], ctrl.signal);
  await new Promise((r) => setTimeout(r, 500));
  await assert.rejects(run(o), /already processing/);
  assert.equal((await web.serverStatus(server)).busy, true);
  ctrl.abort();
  await assert.rejects(slow, /Stopped/);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal((await web.serverStatus(server)).busy, false);

  // --remote listens on every address.
  await stop(helper);
  helper = await startHelper({}, ['--remote']);
  assert.match(helper.out(), /need HTTPS/);
  assert.equal((await web.serverStatus(server)).reach, 'ok');

  // HTTPS with your own certificate.
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  let certDir = '';
  try {
    certDir = mkdtempSync(`${tmpdir()}/pscert-`);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', `${certDir}/k.pem`, '-out', `${certDir}/c.pem`], { stdio: 'ignore' });
  } catch {
    certDir = '';
  }
  if (certDir) {
    await stop(helper);
    helper = await startHelper({}, ['--tls-cert', `${certDir}/c.pem`, '--tls-key', `${certDir}/k.pem`]);
    const https = await import('node:https');
    const code = await new Promise((ok, fail) => https.get(`https://127.0.0.1:${port}/health`, { rejectUnauthorized: false, headers: { authorization: `Bearer ${KEY}` } }, (res) => { res.resume(); ok(res.statusCode); }).on('error', fail));
    assert.equal(code, 200);
    rmSync(certDir, { recursive: true, force: true });
  }
  console.log('process server ok: key, origin check, app, container and screens, failure, stop, remote, https');
} finally {
  await stop(helper);
}
