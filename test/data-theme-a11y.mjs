// Phase 3 tests: {Source.Field} data names, run-time Light/Dark theme, accessibility.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import YAML from 'yaml';
import Ajv from 'ajv';
import * as core from '../dist/core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = YAML.parse(readFileSync(join(here, 'schema/pa.schema.yaml'), 'utf8'));
const safeRegExp = (str, flags) => { try { return new RegExp(str, flags); } catch { return /[\s\S]*/; } };
safeRegExp.code = 'new RegExp';
const validate = new Ajv({ allErrors: true, strict: false, code: { regExp: safeRegExp } }).compile(schema);

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log('ok   ', name); } catch (e) { failures++; console.log('FAIL ', name, '\n     ', e.message); }
};

let id = 0;
const c = (hex, a = 1) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255, a });
const solid = (hex) => ({ type: 'SOLID', color: c(hex) });
const node = (type, name, x, y, w, h, extra = {}, children = []) => ({ id: `2:${++id}`, name, type, absoluteBoundingBox: { x, y, width: w, height: h }, fills: [], strokes: [], effects: [], ...extra, children });
const text = (name, chars, x, y, w, h, color = '#111827', size = 14) =>
  node('TEXT', name, x, y, w, h, { characters: chars, fills: [solid(color)], style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: size, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 20, textAutoResize: 'WIDTH_AND_HEIGHT' } });
const row = (y, title, status) =>
  node('FRAME', 'Order row', 0, y, 360, 56, { layoutMode: 'HORIZONTAL', itemSpacing: 12, counterAxisAlignItems: 'CENTER', layoutAlign: 'STRETCH' }, [
    node('RECTANGLE', '{Orders.Photo}', 0, y + 8, 40, 40, { fills: [{ type: 'IMAGE', imageRef: 'img' + y, scaleMode: 'FILL' }] }),
    text('{Orders.Title}', title, 52, y + 8, 200, 20),
    text('{Orders.Due Date}', 'Due soon', 52, y + 30, 200, 20),
    text('Status', status, 300, y + 18, 60, 20),
  ]);

function build() {
  id = 0;
  // One row drawn only: {Orders} still becomes a gallery.
  const list = node('FRAME', '{Orders}', 0, 80, 360, 56, { layoutMode: 'VERTICAL', layoutAlign: 'STRETCH' }, [row(80, 'Laptop', 'Open')]);
  const detail = text('{Orders.Title}', 'Laptop', 0, 150, 200, 20);
  const back = node('FRAME', 'Icon/Arrow-left', 0, 0, 24, 24, { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }] }, [node('VECTOR', 'Vector', 2, 2, 20, 20, { fills: [solid('#111827')] })]);
  const card = node('FRAME', 'Card', 0, 200, 360, 80, { fills: [solid('#FFFFFF')], reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }] }, [
    text('Card title', 'Open details', 16, 216, 200, 20),
  ]);
  const faint = text('Faint', 'Hard to read', 0, 300, 200, 20, '#D1D5DB');
  const dark = node('FRAME', 'Dark mode toggle', 0, 340, 40, 22, { fills: [solid('#2563EB')], cornerRadius: 11 }, [node('ELLIPSE', 'Knob', 2, 342, 18, 18, { fills: [solid('#FFFFFF')] })]);
  const logo = node('RECTANGLE', 'Company logo', 300, 0, 40, 40, { fills: [{ type: 'IMAGE', imageRef: 'logo', scaleMode: 'FIT' }] });
  const root = node('FRAME', 'Orders', 0, 0, 390, 844, { fills: [solid('#FFFFFF')] }, [back, logo, list, detail, card, faint, dark]);
  root.fills[0].boundVariables = { color: { type: 'VARIABLE_ALIAS', id: 'V:bg' } };
  return root;
}
const variables = core.buildVariables({
  variableCollections: { 'C:t': { id: 'C:t', name: 'Colors', modes: [{ modeId: 'l', name: 'Light' }, { modeId: 'd', name: 'Dark' }], defaultModeId: 'l' } },
  variables: { 'V:bg': { id: 'V:bg', name: 'bg', variableCollectionId: 'C:t', resolvedType: 'COLOR', valuesByMode: { l: c('#FFFFFF'), d: c('#000000') } } },
});
const ir = core.fromRest(build(), {});
const assets = core.emptyAssets();
for (const ref of ['img80', 'logo']) assets.imageFills.set(ref, `data:image/png;base64,${ref}`);
const { yaml, result } = core.convertFrame(ir, assets, { output: 'screen', variables });
mkdirSync(join(here, 'out'), { recursive: true });
writeFileSync(join(here, 'out', 'phase3.pa.yaml'), yaml);
const doc = YAML.parse(yaml);
const find = (re) => assert.match(yaml, re);
const ctl = (name) => {
  let hit = null;
  const walk = (list) => list.forEach((x) => { const [k, v] = Object.entries(x)[0]; if (k === name) hit = v; walk(v.Children ?? []); });
  walk(Object.values(doc.Screens)[0].Children);
  assert.ok(hit, 'no control ' + name);
  return hit.Properties;
};

test('YAML matches the pa.yaml v3 schema', () => assert.ok(validate(doc), JSON.stringify(validate.errors?.slice(0, 3))));

test('{Orders} with one drawn row becomes a gallery with columns named after the fields', () => {
  const g = ctl('galOrders');
  assert.match(g.Items, /replace this with Orders \*\//);
  assert.match(g.Items, /Title: "Laptop"/);
  assert.match(g.Items, /'Due Date': "Due soon"/);
  assert.match(g.Items, /Photo: "data:image\/png;base64,img80"/);
  find(/Text: =ThisItem.Title/);
  find(/Text: =ThisItem.'Due Date'/);
  find(/Image: =ThisItem.Photo/);
  // control names come from the field names
  ctl('lblTitle');
  assert.deepEqual(result.data.find((d) => d.control === 'galOrders'), { control: 'galOrders', property: 'Items', source: 'Orders', field: null, todo: 'Set Items to Orders (the rows show Photo, Title, Due Date).' });
});

test('Changing Items to the source is the only edit: no sample column is left in the row', () => {
  const g = ctl('galOrders');
  const cols = [...g.Items.matchAll(/(\w+|'[^']+'): /g)].map((m) => m[1]);
  // "Status" is the same in every row (one row) so it stays a plain label
  assert.deepEqual([...new Set(cols)].sort(), ["'Due Date'", 'Photo', 'Title']);
});

test('a lone {Orders.Title} label keeps its sample text and notes the field', () => {
  const l = ctl('lblTitle2');
  assert.equal(l.Text, '="Laptop" /* Data: Orders.Title */');
  assert.ok(result.data.some((d) => d.control === 'lblTitle2' && d.field === 'Title' && d.property === 'Text'));
});

test('Light/Dark modes follow gblThemeMode at run time', () => {
  assert.match(variables.formulas, /^ColorsMode = Coalesce\(gblThemeMode, "Light"\);$/m);
  assert.match(variables.formulas, /^Bg = Switch\(ColorsMode, "Dark", RGBA\(0, 0, 0, 1\), RGBA\(255, 255, 255, 1\)\);/m);
  assert.deepEqual(variables.theme, { variable: 'gblThemeMode', modes: ['Light', 'Dark'], initial: 'Light', dark: 'Dark' });
  assert.equal(core.themeOnStart(variables.formulas), 'Set(gblThemeMode, "Light")');
  assert.match(core.appYaml(variables.formulas), /\n    OnStart: =Set\(gblThemeMode, "Light"\)\n/);
  assert.equal(doc.Screens.OrdersScreen.Properties.Fill, '=Bg');
});

test('a "Dark mode" toggle switches the theme', () => {
  const t = ctl('tglDarkModeToggle');
  assert.equal(t.Default, '=gblThemeMode = "Dark"');
  assert.equal(t.OnChange, '=Set(gblThemeMode, If(Self.Value, "Dark", "Light"))');
});

test('themeSwitch off keeps a fixed mode formula', () => {
  const v = core.buildVariables({
    variableCollections: { 'C:t': { id: 'C:t', name: 'Colors', modes: [{ modeId: 'l', name: 'Light' }, { modeId: 'd', name: 'Dark' }], defaultModeId: 'l' } },
    variables: { 'V:bg': { id: 'V:bg', name: 'bg', variableCollectionId: 'C:t', resolvedType: 'COLOR', valuesByMode: { l: c('#FFFFFF'), d: c('#000000') } } },
  }, undefined, { themeSwitch: false });
  assert.match(v.formulas, /^ColorsMode = "Light";$/m);
  assert.equal(v.theme, null);
  assert.equal(core.themeOnStart(v.formulas), null);
});

test('the .msapp sets gblThemeMode in App.OnStart', () => {
  const bytes = core.buildMsapp({ appName: 'Theme', screens: [result], formulas: variables.formulas, now: new Date('2026-12-17T00:00:00Z'), ids: { app: 'a', file: 'f' } });
  const path = join(here, 'out', 'Theme.msapp');
  writeFileSync(path, bytes);
  const app = execFileSync('python3', ['-c', 'import zipfile,sys;print(zipfile.ZipFile(sys.argv[1]).read("Src/App.pa.yaml").decode())', path]).toString();
  assert.equal(YAML.parse(app).App.Properties.OnStart, '=Set(gblThemeMode, "Light")');
});

test('click layers read their words to screen readers and show keyboard focus', () => {
  // transparent button over a clickable card: invisible text instead of ""
  const b = ctl('btnCard');
  assert.equal(b.Text, '="Open details"');
  assert.equal(b.Color, '=RGBA(0, 0, 0, 0)');
  assert.equal(b.TabIndex, '=0');
  assert.equal(b.FocusedBorderThickness, '=2');
  assert.ok(!('AccessibleLabel' in b), 'Classic/Button has no AccessibleLabel');
  // a clickable icon is a labelled image button
  const i = ctl('icoIconArrowLeft');
  assert.equal(i.AccessibleLabel, '="Arrow left"');
  assert.equal(i.TabIndex, '=0');
  assert.equal(i.FocusedBorderThickness, '=2');
});

test('pictures: named ones are described, gallery rows and default names are hidden', () => {
  assert.equal(ctl('imgCompanyLogo').AccessibleLabel, '="Company logo"');
  assert.equal(ctl('imgPhoto').AccessibleLabel, '=""');
  assert.equal(ctl('galOrders').AccessibleLabel, '="Orders"');
  assert.equal(ctl('tglDarkModeToggle').AccessibleLabel, '="Dark mode toggle"');
});

test('low contrast text is reported', () => {
  assert.ok(result.warnings.some((w) => /"Faint" text has 1\.\d+:1 contrast/.test(w)), result.warnings.join('\n'));
  assert.ok(!result.warnings.some((w) => /"\{Orders.Title\}" text has/.test(w)));
  assert.equal(core.contrastRatio({ r: 0, g: 0, b: 0, a: 1 }, { r: 255, g: 255, b: 255, a: 1 }), 21);
});

test('accessibility off leaves controls as before', () => {
  const { yaml: y } = core.convertFrame(core.fromRest(build(), {}), assets, { output: 'screen', variables, accessibility: false });
  assert.doesNotMatch(y, /AccessibleLabel|TabIndex/);
});

test('humanize turns layer names into words', () => {
  assert.equal(core.humanize('Icon/Arrow-left'), 'Arrow left');
  assert.equal(core.humanize('Button/Primary, State=Hover'), 'Primary');
  assert.equal(core.humanize('Frame 12'), '');
  assert.equal(core.humanize('{Orders.Title}'), '');
  assert.deepEqual(core.parseDataName('Row {Order Lines.Unit Price}'), { source: 'Order Lines', field: 'Unit Price' });
  assert.equal(core.fxIdent('Unit Price'), "'Unit Price'");
});

if (failures) { console.log(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
