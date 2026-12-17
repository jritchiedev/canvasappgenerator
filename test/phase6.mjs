// Phase 6 control coverage: built-in icons, timer, progress bar, spinner, list box, rich text editor,
// number field and web links, in classic and modern (Fluent) versions.
//   node test/phase6.mjs [--samples]   (--samples rewrites samples/Phase6Test.msapp and Phase6Modern.msapp)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildPhase6Fixture } from './fixture-phase6.mjs';
import * as core from '../dist/core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = YAML.parse(readFileSync(join(here, 'schema/pa.schema.yaml'), 'utf8'));
const safeRegExp = (str, flags) => { try { return new RegExp(str, flags); } catch { return /[\s\S]*/; } };
safeRegExp.code = 'new RegExp';
const validate = new Ajv({ allErrors: true, strict: false, code: { regExp: safeRegExp } }).compile(schema);

let failures = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log('ok   ', name);
  } catch (e) {
    failures++;
    console.log('FAIL ', name, '\n     ', e.message);
  }
};

const file = buildPhase6Fixture();
const frames = core.topFrames(file);
const ir = core.fromRest(frames[0].node, file);

function convert(extra = {}) {
  const o = { ...core.defaultOptions, output: 'screen', ...extra };
  const assets = core.emptyAssets();
  for (const id of core.planAssets(ir, o).svgNodes) assets.nodes.set(id, `data:image/svg+xml;base64,${Buffer.from(id).toString('base64')}`);
  const r = core.convertFrame(ir, assets, o, new Set());
  const all = [];
  const walk = (cs) => cs.forEach((c) => { all.push(c); walk(c.children); });
  walk(r.result.controls);
  const byLayer = (id) => all.filter((c) => r.result.sources[c.name] === id);
  return { ...r, all, byLayer, o };
}

const classic = convert();
const icons = convert({ builtinIcons: true });
const modern = convert({ controlSet: 'modern', builtinIcons: true });
const type = (c) => c.control.split('@')[0];
const one = (r, id) => {
  const cs = r.byLayer(id);
  assert.ok(cs.length, `nothing made from ${id}`);
  return cs[0];
};

test('YAML is valid against the pa.yaml schema (classic, icons, modern)', () => {
  for (const r of [classic, icons, modern]) assert.ok(validate(YAML.parse(r.yaml)), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('icons stay pictures unless built-in icons are asked for', () => {
  assert.equal(type(one(classic, '2:1')), 'Image');
  const ic = one(icons, '2:1');
  assert.equal(ic.control, 'Classic/Icon@2.5.0');
  assert.equal(ic.props.Icon, 'Icon.Search');
  assert.equal(ic.props.Color, 'RGBA(55, 65, 81, 1)');
  // No Power Apps icon is called Rocket.
  assert.equal(type(one(icons, '2:3')), 'Image');
  // A built-in icon needs no exported picture.
  assert.ok(!core.planAssets(ir, icons.o).svgNodes.includes('2:1'));
});

test('icon names: kits, variants and synonyms', () => {
  const cases = { 'Icon / Search': 'Search', ic_close_24px: 'Cancel', 'icons/arrow-left': 'ArrowLeft', 'Icon=Settings, Size=24': 'Settings', 'chevron-down': 'ChevronDown', 'eye-off': 'Hide', 'More horizontal': 'More', Menu: 'Hamburger', 'Frame 12': null, Logo: null };
  for (const [name, want] of Object.entries(cases)) assert.equal(core.builtInIcon(name), want, name);
});

test('[icon] tag asks for the built-in icon', () => {
  const f = JSON.parse(JSON.stringify(file));
  f.document.children[0].children[0].children[0].name = 'Search [icon]';
  const r = core.convertFrame(core.fromRest(core.topFrames(f)[0].node, f), core.emptyAssets(), { ...core.defaultOptions, output: 'screen' }, new Set());
  assert.match(r.yaml, /Icon: =Icon\.Search/);
});

test('timer counts down from the time shown', () => {
  const t = one(classic, '3:1');
  assert.equal(t.control, 'Timer@2.1.1');
  assert.equal(t.props.Duration, '300000');
  assert.match(t.props.Text, /Self\.Duration - Self\.Value/);
  assert.equal(t.props.AutoStart, 'false');
  assert.equal(t.props.Fill, 'RGBA(17, 24, 39, 1)');
});

test('progress bar: classic track and bar, modern progress bar', () => {
  const p = one(classic, '4:1');
  assert.equal(type(p), 'GroupContainer');
  assert.equal(p.children[0].props.Width, 'Parent.Width * 0.6');
  const m = one(modern, '4:1');
  assert.equal(m.control, 'ModernProgressBar@1.0.0');
  assert.equal(m.props.Value, '60');
  assert.equal(m.props.Max, '100');
});

test('spinner: a picture in classic, the Fluent spinner in modern', () => {
  assert.equal(type(one(classic, '5:1')), 'Image');
  assert.equal(one(modern, '5:1').control, 'ModernSpinner@1.1.0');
});

test('list box lists the rows and selects the highlighted one', () => {
  const l = one(classic, '6:1');
  assert.equal(l.control, 'ListBox@2.2.0');
  assert.equal(l.props.Items, '["Apple", "Banana", "Cherry"]');
  assert.equal(l.props.Default, '"Banana"');
  assert.equal(l.props.SelectionFill, 'RGBA(219, 234, 254, 1)');
});

test('rich text editor starts with the design text', () => {
  const r = one(classic, '7:1');
  assert.equal(r.control, 'RichTextEditor@2.7.1');
  assert.equal(r.props.Default, '"Write your notes here."');
});

test('number field: classic text input in number format, modern number input', () => {
  const n = classic.all.find((c) => c.control.startsWith('Classic/TextInput') && classic.byLayer('8:1').includes(c));
  assert.equal(n.props.Format, 'TextFormat.Number');
  assert.equal(n.props.Default, '2');
  const m = one(modern, '8:1');
  assert.equal(m.control, 'ModernNumberInput@1.1.3');
  assert.equal(m.props.Default, '2');
});

test('web link: classic text button, modern link', () => {
  const b = one(classic, '9:1');
  assert.equal(type(b), 'Classic/Button');
  assert.equal(b.props.OnSelect, 'Launch("https://example.com/privacy")');
  const m = one(modern, '9:1');
  assert.equal(m.control, 'ModernLink@1.0.1');
  assert.equal(m.props.URL, '"https://example.com/privacy"');
});

test('whole app file validates', () => {
  for (const r of [icons, modern]) {
    const files = core.msappFiles({ appName: 'Phase 6', screens: [r.result], ids: { app: 'a', file: 'f' }, now: new Date(Date.UTC(2026, 0, 1)) });
    const text = (n) => new TextDecoder().decode(files.find((f) => f.name === n).data);
    for (const n of files.map((f) => f.name).filter((x) => x.startsWith('Src/') && x.endsWith('.pa.yaml'))) assert.ok(validate(YAML.parse(text(n))), n);
  }
});

if (process.argv.includes('--samples')) {
  for (const [name, r] of [['Phase6Test', icons], ['Phase6Modern', modern]]) {
    const bytes = core.buildMsapp({ appName: name, screens: [r.result] });
    writeFileSync(join(here, '..', 'samples', `${name}.msapp`), bytes);
    console.log('wrote samples/' + name + '.msapp');
  }
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nphase 6 passed');
