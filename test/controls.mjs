// Control check: does each Figma layer become the right kind of Power Apps control?
//
//   node test/controls.mjs [--write] [snapshot.json | dir]...
//
// Expectations live next to each design: test/corpus/<name>.controls.json for the committed corpus,
// <snapshot>.controls.json beside a private snapshot. Each lists Figma layers by id with the control
// a person checked it should become ("Button", "Label", "TextInput", "Container", "Image", ...).
// The check converts the design and looks at every control made from that layer (an icon button is a
// container with a button on top, so "Button" matches when any of them is a button).
// --write adds the layers worth checking (boxes with a word or two, fields, toggles) that are not
// listed yet, with the control they become today, for a person to review and correct.
// Exits 1 when a committed design has a layer that became the wrong control.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const core = await import('../dist/core.mjs');
const args = process.argv.slice(2);
const write = args.includes('--write');
const inputs = [];
const add = (p, committed) => {
  if (!existsSync(p)) return;
  if (statSync(p).isDirectory()) { for (const f of readdirSync(p).sort()) if (f.endsWith('.json') && !f.endsWith('.controls.json') && f !== 'baseline.json') inputs.push({ path: join(p, f), committed }); }
  else inputs.push({ path: p, committed });
};
add(join(here, 'corpus'), true);
for (const a of args.filter((a) => !a.startsWith('--'))) add(resolve(a), false);

/** "Classic/Button@2.2.0" -> "Button", "GroupContainer@1.5.0" -> "Container". */
const kind = (c) => {
  if (c.control === 'CanvasComponent') return 'Component';
  const k = c.control.replace(/@.*/, '').replace(/^Classic\//, '').replace(/^Modern/, '');
  return k === 'GroupContainer' ? 'Container' : k;
};

/** Layers a person would name a control for: boxes with a word or two, text, fields. */
function worthChecking(n, o) {
  if (!n.visible || n.width < 8 || n.height < 8) return false;
  if (n.type === 'TEXT') return (n.reactions ?? []).length > 0;
  if (!core.isContainer(n)) return false;
  const role = core.classify(n, o);
  if (!['container', 'label', 'vector'].includes(role)) return true;
  const texts = core.textDescendants(n).length;
  return texts >= 1 && texts <= 2 && n.height <= 100;
}

let total = 0, right = 0, failedCommitted = 0;
for (const input of inputs) {
  const json = JSON.parse(readFileSync(input.path, 'utf8'));
  const snap = core.isSnapshot(json) ? json : core.snapshotFromRest(json);
  const expFile = input.path.replace(/\.json$/, '.controls.json');
  const exp = existsSync(expFile) ? JSON.parse(readFileSync(expFile, 'utf8')) : {};
  const { screens } = core.convertSnapshot(snap, { imageMode: 'inline' });
  const made = new Map(); // layer id -> control kinds
  for (const s of screens) {
    const walk = (cs) => cs.forEach((c) => {
      const id = s.result.sources?.[c.name];
      if (id) made.set(id, [...(made.get(id) ?? []), kind(c)]);
      walk(c.children ?? []);
    });
    walk(s.result.controls);
  }
  const o = { detectComponents: true, includeHidden: false };
  const names = new Map();
  let added = 0;
  for (const f of snap.frames) {
    const visit = (n, frame, depth, parentKinds) => {
      if (!n.visible) return;
      names.set(n.id, n.name);
      // Below a layer that became one control (a button, a field) its insides are that control.
      const mine = made.get(n.id);
      if (depth > 0 && write && !exp[n.id] && worthChecking(n, o) && mine) {
        exp[n.id] = { frame, layer: n.name, control: mine.includes('Container') && mine.length === 1 ? 'Container' : mine.filter((k) => k !== 'Container')[0] ?? mine[0], review: true };
        added++;
      }
      const leaf = mine && mine.some((k) => k !== 'Container' && k !== 'Component');
      if (!leaf) n.children.forEach((c) => visit(c, frame, depth + 1));
    };
    visit(core.fromRest(f.node), f.node.name, 0);
  }
  const misses = [];
  for (const [id, e] of Object.entries(exp)) {
    total++;
    const got = made.get(id) ?? [];
    if (got.includes(e.control)) right++;
    else misses.push(`  ${e.frame} / "${e.layer}" should be ${e.control}, became ${got.join(' + ') || 'nothing'}${e.note ? ` (${e.note})` : ''}`);
  }
  const n = Object.keys(exp).length;
  console.log(`${misses.length ? 'FAIL' : 'ok  '}  ${basename(input.path)}: ${n - misses.length} of ${n} layers became the right control`);
  misses.forEach((m) => console.log(m));
  if (misses.length && input.committed) failedCommitted += misses.length;
  if (write && added) {
    writeFileSync(expFile, JSON.stringify(exp, null, 1) + '\n');
    console.log(`  wrote ${added} new layers to ${expFile} for review`);
  }
}
console.log(`\ncontrols: ${right} of ${total} checked layers are the right control`);
if (failedCommitted) process.exit(1);
