#!/usr/bin/env node
// Process helper: lets the web converter hand a converted app to Codex on this computer.
// Codex signs in with your ChatGPT account, so a run uses your plan, not an API key.
// It finishes the app with the PowerLibs MCP server and sends the files back to the page.
//
//   node codex-helper.mjs                 start on http://127.0.0.1:47615
//   node codex-helper.mjs check           check Codex, the sign-in and PowerLibs, then exit
//
// Options: --port 47615, --codex <path to codex>, --model <name>, --timeout 20 (minutes),
//          --allow-origin <https://your.site> (repeatable), --keep (keep work folders).
// No dependencies besides Node 18 or later.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep, resolve, isAbsolute } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const VERSION = '1';
const POWERLIBS_URL = 'https://www.powerlibs.com/api/mcp';

// ---------- options ----------

const argv = process.argv.slice(2);
const opt = { port: 47615, codex: process.env.CODEX_BIN || 'codex', model: '', timeout: 20, origins: [], keep: false, command: 'serve' };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i] ?? '';
  if (a === 'check') opt.command = 'check';
  else if (a === '--port') opt.port = Number(next());
  else if (a === '--codex') opt.codex = next();
  else if (a === '--model') opt.model = next();
  else if (a === '--timeout') opt.timeout = Number(next()) || 20;
  else if (a === '--allow-origin') opt.origins.push(next().replace(/\/$/, ''));
  else if (a === '--keep') opt.keep = true;
  else if (a === '-h' || a === '--help') {
    console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 12).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(0);
  } else {
    console.error(`Unknown option ${a}. Try --help.`);
    process.exit(2);
  }
}

const ORIGINS = ['https://jritchiedev.github.io', ...opt.origins];
const originAllowed = (o) => !o || ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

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

/** What the page shows before a run: is Codex there, signed in, and does it have PowerLibs. */
async function status() {
  const v = await run(['--version']);
  if (v.code !== 0) return { ok: false, problem: 'codex-missing', detail: `Could not start "${opt.codex}". Install Codex with: npm install -g @openai/codex` };
  const login = await run(['login', 'status']);
  const signedIn = login.code === 0 && !/not logged in/i.test(login.out);
  const mcp = await run(['mcp', 'list']);
  const powerlibs = /powerlibs/i.test(mcp.out) || !!process.env.POWERLIBS_API_KEY;
  return {
    ok: signedIn,
    version: VERSION,
    codex: v.out.trim().split('\n').pop(),
    signedIn,
    chatgpt: /chatgpt/i.test(login.out),
    powerlibs,
    problem: signedIn ? undefined : 'signed-out',
    detail: signedIn ? undefined : 'Codex is not signed in. Run: codex login (choose Sign in with ChatGPT).',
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
When you are done, reply with a short list of what you changed and anything the person still has to do in Studio. No preamble.`;
}

/** Turns one codex --json event into a line for the page, or null. */
function describe(ev) {
  const item = ev.item ?? {};
  const type = item.type ?? item.item_type ?? '';
  if (ev.type === 'error' || ev.type === 'turn.failed') return { kind: 'error', text: String(ev.message ?? ev.error?.message ?? 'Codex reported an error.') };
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

let busy = null;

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
    send({ kind: 'status', text: 'Codex is working on the app.' });

    await new Promise((done, fail) => {
      const p = codex(args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
      let rest = '';
      let err = '';
      const stop = () => {
        if (p.exitCode !== null) return;
        if (isWin && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true });
        else p.kill('SIGTERM');
      };
      const timer = setTimeout(() => { stop(); fail(new Error(`Codex took longer than ${opt.timeout} minutes and was stopped.`)); }, opt.timeout * 60e3);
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
      p.on('error', (e) => { clearTimeout(timer); fail(new Error(`Could not start Codex: ${e.message}`)); });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) done();
        else fail(new Error(`Codex stopped with an error.${err.trim() ? '\n' + err.trim().split('\n').slice(-6).join('\n') : ''}`));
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

// ---------- server ----------

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  // Chrome asks before a public site talks to this computer.
  if (req.headers['access-control-request-private-network']) res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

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
  const server = createServer(async (req, res) => {
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
    // Only the converter page on this computer may use the helper.
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(host) || !originAllowed(req.headers.origin)) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('This page is not allowed to use the Process helper.');
    }
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = (req.url ?? '').split('?')[0];
    try {
      if (req.method === 'GET' && url === '/health') {
        const s = await status();
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ ...s, busy: !!busy }));
      }
      if (req.method === 'POST' && url === '/process') {
        if (busy) {
          res.writeHead(409, { 'content-type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Codex is already working on an app. Wait for it to finish.' }));
        }
        if (!String(req.headers['content-type'] ?? '').includes('application/json')) {
          res.writeHead(415);
          return res.end();
        }
        const body = JSON.parse(await readBody(req));
        const ctrl = new AbortController();
        busy = ctrl;
        res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
        const send = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
        res.on('close', () => { if (!res.writableFinished) ctrl.abort(); });
        const log = (o) => { if (o.kind !== 'done') console.log(`  ${o.kind}: ${String(o.text).split('\n')[0].slice(0, 120)}`); send(o); };
        console.log(`Processing ${body.name ? `"${String(body.name).slice(0, 80)}"` : 'an app'}…`);
        try {
          await processJob(body, log, ctrl.signal);
          console.log('Done.');
        } catch (e) {
          console.log(`Failed: ${e.message.split('\n')[0]}`);
          send({ kind: 'failed', text: e.message });
        } finally {
          busy = null;
          res.end();
        }
        return;
      }
      res.writeHead(404);
      res.end();
    } catch (e) {
      if (!res.headersSent) res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
  });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${opt.port} is in use. Is the helper already running? Use --port to pick another.` : e.message);
    process.exit(1);
  });
  server.listen(opt.port, '127.0.0.1', async () => {
    console.log(`Process helper ${VERSION} is running on http://127.0.0.1:${server.address().port}`);
    const s = await status();
    if (!s.version) console.log(`  ${s.detail}`);
    else {
      console.log(`  ${s.codex}, ${s.signedIn ? `signed in${s.chatgpt ? ' with ChatGPT' : ''}` : 'NOT signed in: run codex login'}`);
      console.log(`  PowerLibs: ${s.powerlibs ? 'ready' : 'not set up, see the helper README'}`);
    }
    console.log('Leave this window open, then click Process on the converter page. Ctrl+C stops it.');
  });
  return server;
}

if (opt.command === 'check') {
  const s = await status();
  console.log(JSON.stringify(s, null, 2));
  process.exit(s.ok && s.powerlibs ? 0 : 1);
} else serve();
