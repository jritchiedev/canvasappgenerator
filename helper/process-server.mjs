#!/usr/bin/env node
// Process server: finishes apps from the web converter with Codex and the PowerLibs MCP server.
// Codex signs in with a ChatGPT account, so runs use that plan, not an API key. Run it on any
// machine (a headless one in the office is fine) and point the converter's Process dialog at it.
//
//   node process-server.mjs                     this computer only, http://127.0.0.1:47615
//   node process-server.mjs --remote            other computers too (put HTTPS in front, see README)
//   node process-server.mjs check               check Codex, the sign-in and PowerLibs, then exit
//   node process-server.mjs new-key             make a new access key
//
// Options: --port 47615, --host <address>, --tls-cert <file> --tls-key <file> (serve HTTPS),
//          --codex <path to codex>, --model <name>, --timeout 20 (minutes),
//          --allow-origin <https://your.site> (repeatable), --keep (keep work folders).
// The access key is in ~/.figma2pa-process.json, or set PROCESS_KEY. No dependencies besides Node 18+.
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { tmpdir, homedir, networkInterfaces } from 'node:os';
import { join, dirname, relative, sep, resolve, isAbsolute } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { randomBytes, randomUUID, timingSafeEqual, createHash } from 'node:crypto';

const VERSION = '2';
const POWERLIBS_URL = 'https://www.powerlibs.com/api/mcp';

// ---------- options ----------

const argv = process.argv.slice(2);
const opt = { port: 47615, host: '127.0.0.1', codex: process.env.CODEX_BIN || 'codex', model: '', timeout: 20, origins: [], keep: false, command: 'serve', cert: '', certKey: '' };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i] ?? '';
  if (a === 'check' || a === 'new-key') opt.command = a;
  else if (a === '--port') opt.port = Number(next());
  else if (a === '--host') opt.host = next();
  else if (a === '--remote') opt.host = '0.0.0.0';
  else if (a === '--tls-cert') opt.cert = next();
  else if (a === '--tls-key') opt.certKey = next();
  else if (a === '--codex') opt.codex = next();
  else if (a === '--model') opt.model = next();
  else if (a === '--timeout') opt.timeout = Number(next()) || 20;
  else if (a === '--allow-origin') opt.origins.push(next().replace(/\/$/, ''));
  else if (a === '--keep') opt.keep = true;
  else if (a === '-h' || a === '--help') {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 16).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(0);
  } else {
    console.error(`Unknown option ${a}. Try --help.`);
    process.exit(2);
  }
}

const ORIGINS = ['https://jritchiedev.github.io', ...opt.origins];
const originAllowed = (o) => !o || ORIGINS.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

// ---------- access key ----------

const KEY_FILE = join(homedir(), '.figma2pa-process.json');
function accessKey(fresh = false) {
  if (process.env.PROCESS_KEY && !fresh) return process.env.PROCESS_KEY;
  if (!fresh) {
    try {
      const k = JSON.parse(readFileSync(KEY_FILE, 'utf8')).key;
      if (typeof k === 'string' && k.length >= 20) return k;
    } catch {
      // no key yet
    }
  }
  const key = 'pk_' + randomBytes(24).toString('base64url');
  writeFileSync(KEY_FILE, JSON.stringify({ key }, null, 2) + '\n', { mode: 0o600 });
  return key;
}
const digest = (s) => createHash('sha256').update(String(s)).digest();
const keyMatches = (given, key) => timingSafeEqual(digest(given), digest(key));

// ---------- running codex ----------

const isWin = process.platform === 'win32';

/** Starts codex with these arguments. A .js/.mjs path runs under this Node (used by the tests). */
function codex(args, o = {}) {
  if (/\.m?js$/.test(opt.codex)) return spawn(process.execPath, [opt.codex, ...args], { ...o, windowsHide: true });
  // npm installs codex as codex.cmd on Windows, which needs a shell.
  if (isWin) {
    const q = (s) => (/[\s"&|<>^]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    return spawn([q(opt.codex), ...args.map(q)].join(' '), { ...o, shell: true, windowsHide: true });
  }
  return spawn(opt.codex, args, o);
}

function run(args, input = '') {
  return new Promise((done) => {
    let out = '';
    let p;
    try {
      p = codex(args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return done({ code: -1, out: String(e.message) });
    }
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', (e) => done({ code: -1, out: String(e.message) }));
    p.on('close', (code) => done({ code, out }));
    p.stdin.end(input);
  });
}

/** What the page shows before a run. Messages for the page don't name the tools behind it. */
async function status() {
  const v = await run(['--version']);
  if (v.code !== 0) return { ok: false, version: VERSION, problem: 'engine-missing', detail: 'The build engine is not installed on the server. See the server setup steps.', log: `Could not start "${opt.codex}". Install Codex: npm install -g @openai/codex` };
  const login = await run(['login', 'status']);
  const signedIn = login.code === 0 && !/not logged in/i.test(login.out);
  const mcp = await run(['mcp', 'list']);
  const powerlibs = /powerlibs/i.test(mcp.out) || !!process.env.POWERLIBS_API_KEY;
  return {
    ok: signedIn,
    version: VERSION,
    engine: v.out.trim().split('\n').pop(),
    signedIn,
    plan: /chatgpt/i.test(login.out),
    powerlibs,
    problem: signedIn ? undefined : 'signed-out',
    detail: signedIn ? undefined : 'The server is not signed in yet. See the server setup steps.',
    log: signedIn ? undefined : 'Codex is not signed in. Run: codex login --device-auth (choose ChatGPT).',
  };
}

// ---------- zip (the .msapp) ----------

function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('The app file is not a zip.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The app file is damaged.');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
    if (!data) throw new Error(`The app file uses a zip method this helper cannot read (${method}).`);
    if (!name.endsWith('/')) entries.push({ name, data });
    p += 46 + nameLen + extra + comment;
  }
  return entries;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(entries) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(e.data.length, 18); h.writeUInt32LE(e.data.length, 22); h.writeUInt16LE(name.length, 26);
    parts.push(h, name, e.data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(e.data.length, 20); c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + e.data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

// ---------- the job ----------

const safePath = (root, name) => {
  const p = resolve(root, name);
  if (isAbsolute(name) || name.includes('..') || !p.startsWith(resolve(root) + sep)) throw new Error(`Refused file name ${name}.`);
  return p;
};

function walk(dir, root = dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
}

function prompt(job, appMode) {
  const where = appMode
    ? 'This folder is an unpacked Power Apps .msapp. The app is defined by the Power Apps source YAML in Src/ (Src/App.pa.yaml, one Src/<Screen>.pa.yaml per screen, Src/Components/*.pa.yaml). Studio rebuilds the app from Src/ when it opens the file. Only edit files in Src/. Leave every other file as it is.'
    : 'This folder holds Power Apps source YAML that will be pasted into Power Apps Studio: one .pa.yaml file per screen (or per container), App.Formulas.txt (named formulas pasted into App.Formulas) and App.pa.yaml when there is one. Keep App.Formulas.txt and the Formulas in App.pa.yaml the same.';
  return `You are finishing a Power Apps canvas app that was converted from a Figma design.

${where}
${existsSync(join(job.dir, 'DataChecklist.md')) ? 'DataChecklist.md lists every control that still needs a data formula and what to put in which property. Do not edit it.\n' : ''}
Use the PowerLibs MCP tools to do this well: get_yaml_syntax_guide, get_yaml_error_patterns and get_yaml_examples for the YAML rules; search_components and get_component_details for controls; search_powerfx_functions and get_powerfx_function_details for formulas. Check the rules before you change something you are not sure about.

Do this:
1. Make every .pa.yaml file valid for Power Apps Studio: YAML syntax, Control: Type@Version values, property names and Power Fx formulas (every formula starts with =).
2. Finish the logic the design implies: buttons that submit, cancel or go back, input validation with clear messages, empty states, and the items in DataChecklist.md where the data source name is known. Where a data source is not known yet, use a named formula or a collection with a few sample rows so the screen works, and say so in your summary.
3. Keep the design exactly as it is: do not change X, Y, Width, Height, colours, fonts, sizes, padding, radii or the order of controls, and do not remove or rename controls unless they are invalid.
4. Do not invent connection details, site addresses, list ids or keys.
5. Do not run commands that need the network. Only edit files in this folder.
${job.notes ? `\nThe person also asked for this:\n${job.notes}\n` : ''}
When you are done, reply with a short list of what you changed and anything the person still has to do in Studio. No preamble, and do not name yourself, your model or the tools you used.`;
}

/** Turns one codex --json event into a line for the page, or null. */
function describe(ev) {
  const item = ev.item ?? {};
  const type = item.type ?? item.item_type ?? '';
  if (ev.type === 'error' || ev.type === 'turn.failed') return { kind: 'error', text: String(ev.message ?? ev.error?.message ?? 'The build reported an error.') };
  if (ev.type !== 'item.completed' && ev.type !== 'item.started') return null;
  const started = ev.type === 'item.started';
  if (type === 'mcp_tool_call') {
    if (!started) return null;
    return { kind: 'tool', text: `${item.server ?? 'MCP'}: ${item.tool ?? item.name ?? 'tool'}` };
  }
  if (type === 'command_execution') return started ? { kind: 'command', text: String(item.command ?? '').slice(0, 200) } : null;
  if (type === 'file_change') {
    if (started) return null;
    const paths = (item.changes ?? []).map((c) => c.path).filter(Boolean);
    return { kind: 'edit', text: paths.length ? `Edited ${paths.map((p) => p.split(/[\\/]/).pop()).join(', ')}` : 'Edited files' };
  }
  if (type === 'agent_message' && !started) return { kind: 'message', text: String(item.text ?? '') };
  if (type === 'reasoning' && !started) return { kind: 'thinking', text: String(item.text ?? '').split('\n')[0].replace(/\*\*/g, '').slice(0, 160) };
  return null;
}


async function processJob(body, send, signal) {
  const dir = mkdtempSync(join(tmpdir(), 'figma2pa-'));
  const job = { dir, notes: String(body.notes ?? '').slice(0, 4000) };
  try {
    const appMode = typeof body.msapp === 'string' && body.msapp.length > 0;
    let entries = [];
    if (appMode) {
      entries = unzip(Buffer.from(body.msapp, 'base64'));
      for (const e of entries) {
        const p = safePath(dir, e.name);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, e.data);
      }
    }
    const files = Array.isArray(body.files) ? body.files : [];
    for (const f of files) {
      if (typeof f?.name !== 'string' || typeof f?.text !== 'string') continue;
      if (appMode && f.name !== 'DataChecklist.md') continue;
      writeFileSync(safePath(dir, f.name.replace(/[\\/]/g, '_')), f.text);
    }
    if (!appMode && !files.length) throw new Error('Nothing to process.');
    const before = new Map(walk(dir).map((n) => [n, readFileSync(join(dir, n))]));

    const args = ['exec', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--json', '--ephemeral', '-C', dir, '-o', join(dir, '.last-message.txt')];
    if (opt.model) args.push('--model', opt.model);
    // A PowerLibs key in the environment adds the server for this run when Codex does not have it yet.
    if (process.env.POWERLIBS_API_KEY && !/powerlibs/i.test((await run(['mcp', 'list'])).out)) {
      args.push('-c', `mcp_servers.powerlibs.url="${POWERLIBS_URL}"`, '-c', 'mcp_servers.powerlibs.bearer_token_env_var="POWERLIBS_API_KEY"');
    }
    args.push('-');
    send({ kind: 'status', text: 'Working on the app.' });

    await new Promise((done, fail) => {
      const p = codex(args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
      let rest = '';
      let err = '';
      const stop = () => {
        if (p.exitCode !== null) return;
        if (isWin && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true });
        else p.kill('SIGTERM');
      };
      const timer = setTimeout(() => { stop(); fail(new Error(`The build took longer than ${opt.timeout} minutes and was stopped.`)); }, opt.timeout * 60e3);
      signal.onabort = () => { stop(); fail(new Error('Stopped.')); };
      p.stdout.on('data', (d) => {
        rest += d;
        const lines = rest.split('\n');
        rest = lines.pop();
        for (const l of lines) {
          if (!l.trim()) continue;
          try {
            const line = describe(JSON.parse(l));
            if (line && line.text) send(line);
          } catch {
            // not an event line
          }
        }
      });
      p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
      p.on('error', (e) => { clearTimeout(timer); fail(new Error(`Could not start the build: ${e.message}`)); });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) done();
        else fail(new Error(`The build stopped with an error.${err.trim() ? '\n' + err.trim().split('\n').slice(-6).join('\n') : ''}`));
      });
      p.stdin.end(prompt(job, appMode));
    });

    const summaryPath = join(dir, '.last-message.txt');
    const summary = existsSync(summaryPath) ? readFileSync(summaryPath, 'utf8').trim() : '';
    const changed = [];
    for (const name of walk(dir)) {
      if (name === '.last-message.txt' || name === 'DataChecklist.md') continue;
      if (!/\.(ya?ml|txt|md|json)$/i.test(name)) continue;
      if (appMode && !name.startsWith('Src/')) continue;
      const now = readFileSync(join(dir, name));
      const old = before.get(name);
      if (old && old.equals(now)) continue;
      changed.push({ name, text: now.toString('utf8') });
    }
    let msapp;
    if (appMode) {
      const byName = new Map(entries.map((e) => [e.name, e]));
      for (const name of walk(dir)) {
        if (!name.startsWith('Src/') || !name.endsWith('.pa.yaml')) continue;
        const data = readFileSync(join(dir, name));
        if (byName.has(name)) byName.get(name).data = data;
        else byName.set(name, { name, data });
      }
      const src = walk(join(dir, 'Src')).map((n) => 'Src/' + n);
      for (const n of [...byName.keys()]) if (n.startsWith('Src/') && n.endsWith('.pa.yaml') && !src.includes(n)) byName.delete(n);
      msapp = zip([...byName.values()]).toString('base64');
      // Studio reads every file in Src/, so the whole set goes back for the paste files.
      for (const n of src) if (n.endsWith('.pa.yaml') && !changed.some((c) => c.name === n)) changed.push({ name: n, text: readFileSync(join(dir, n), 'utf8'), unchanged: true });
    }
    send({ kind: 'done', summary, files: changed, msapp });
  } finally {
    if (opt.keep) console.log(`Kept the work folder ${dir}`);
    else rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- jobs ----------

// A run is a job the page checks on, so it survives proxies, tunnels and a closed tab.
const jobs = new Map();
const running = () => [...jobs.values()].find((j) => j.state === 'running');
setInterval(() => {
  for (const [id, j] of jobs) if (j.state !== 'running' && Date.now() - j.ended > 60 * 60e3) jobs.delete(id);
}, 60e3).unref();

function startJob(body) {
  const job = { id: randomUUID(), state: 'running', events: [], result: null, error: '', ended: 0, ctrl: new AbortController() };
  jobs.set(job.id, job);
  const label = body.name ? `"${String(body.name).slice(0, 80)}"` : 'an app';
  console.log(`${new Date().toLocaleTimeString()} Processing ${label}…`);
  processJob(body, (e) => {
    if (e.kind === 'done') job.result = { summary: e.summary, files: e.files, msapp: e.msapp };
    else {
      job.events.push(e);
      console.log(`  ${e.kind}: ${String(e.text).split('\n')[0].slice(0, 120)}`);
    }
  }, job.ctrl.signal).then(
    () => { job.state = 'done'; console.log('  done'); },
    (e) => { job.state = job.ctrl.signal.aborted ? 'stopped' : 'failed'; job.error = e.message; console.log(`  ${job.state}: ${e.message.split('\n')[0]}`); },
  ).finally(() => { job.ended = Date.now(); });
  return job;
}

// ---------- server ----------

function readBody(req, limit = 80 * 1024 * 1024) {
  return new Promise((done, fail) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { fail(new Error('That app is too big to send.')); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

function serve() {
  const key = accessKey();
  const handler = async (req, res) => {
    const json = (status, o) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(o));
    };
    if (!originAllowed(req.headers.origin)) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('This page is not allowed to use the process server.');
    }
    if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
      res.setHeader('Access-Control-Max-Age', '600');
      // Chrome asks before a public site talks to a computer on the local network.
      if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.writeHead(204);
      return res.end();
    }
    const given = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    if (!given || !keyMatches(given, key)) return json(401, { error: 'The access key is wrong. Copy it again from the process server.' });
    const url = (req.url ?? '').split('?')[0];
    const query = new URLSearchParams((req.url ?? '').split('?')[1] ?? '');
    try {
      if (req.method === 'GET' && url === '/health') return json(200, { ...(await status()), busy: !!running() });
      if (req.method === 'POST' && url === '/jobs') {
        if (running()) return json(409, { error: 'The server is already processing an app. Try again when it finishes.' });
        if (!String(req.headers['content-type'] ?? '').includes('application/json')) return json(415, { error: 'Send JSON.' });
        const job = startJob(JSON.parse(await readBody(req)));
        return json(202, { id: job.id });
      }
      const m = url.match(/^\/jobs\/([\w-]+)(\/stop)?$/);
      const job = m ? jobs.get(m[1]) : null;
      if (m && !job) return json(404, { error: 'That run is no longer on the server.' });
      if (job && req.method === 'POST' && m[2]) {
        job.ctrl.abort();
        return json(200, { state: job.state });
      }
      if (job && req.method === 'GET' && !m[2]) {
        const after = Math.max(0, Number(query.get('after')) || 0);
        return json(200, { state: job.state, events: job.events.slice(after), next: job.events.length, error: job.error || undefined, result: job.state === 'done' ? job.result : undefined });
      }
      json(404, { error: 'Not found.' });
    } catch (e) {
      if (!res.headersSent) json(400, { error: e.message });
    }
  };
  const tls = opt.cert && opt.certKey;
  const server = tls ? createHttpsServer({ cert: readFileSync(opt.cert), key: readFileSync(opt.certKey) }, handler) : createServer(handler);
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${opt.port} is in use. Is the server already running? Use --port to pick another.` : e.message);
    process.exit(1);
  });
  server.listen(opt.port, opt.host, async () => {
    const port = server.address().port;
    const scheme = tls ? 'https' : 'http';
    console.log(`Process server ${VERSION} is running.`);
    if (opt.host === '127.0.0.1' || opt.host === 'localhost') console.log(`  Address: ${scheme}://127.0.0.1:${port} (this computer only; --remote for others)`);
    else {
      const ips = Object.values(networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
      for (const ip of ips) console.log(`  Address: ${scheme}://${ip}:${port}`);
      if (!tls) console.log('  Other computers need HTTPS to reach it from the converter site: see the README (tunnel or --tls-cert).');
    }
    console.log(`  Access key: ${key}`);
    const s = await status();
    if (s.log) console.log(`  ${s.log}`);
    else {
      console.log(`  ${s.engine}, ${s.signedIn ? `signed in${s.plan ? ' with ChatGPT' : ''}` : 'NOT signed in: run codex login --device-auth'}`);
      console.log(`  PowerLibs: ${s.powerlibs ? 'ready' : 'not set up, see the README'}`);
    }
    console.log('Ready. Ctrl+C stops it.');
  });
  return server;
}

if (opt.command === 'check') {
  const s = await status();
  console.log(JSON.stringify(s, null, 2));
  process.exit(s.ok && s.powerlibs ? 0 : 1);
} else if (opt.command === 'new-key') {
  if (process.env.PROCESS_KEY) console.log('PROCESS_KEY is set, so the server uses that. Change it there.');
  else console.log(`New access key: ${accessKey(true)}\nRestart the server, then paste the key into the Process dialog.`);
} else serve();
