// Phase 6, part 4: drawn tables become a modern Data Grid (modern mode only).
//   node test/phase6-tables.mjs [--samples]   (--samples rewrites samples/Phase6Tables.msapp)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildPhase6TableFixture } from './fixture-phase6.mjs';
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

const file = buildPhase6TableFixture();
const ir = core.fromRest(core.topFrames(file)[0].node, file);
function convert(extra = {}) {
  const o = { ...core.defaultOptions, output: 'screen', ...extra };
  const r = core.convertFrame(ir, core.emptyAssets(), o, new Set());
  const all = [];
  const walk = (cs) => cs.forEach((c) => { all.push(c); walk(c.children); });
  walk(r.result.controls);
  return { ...r, all };
}
const classic = convert();
const modern = convert({ controlSet: 'modern' });
const grid = modern.all.find((c) => c.control === 'ModernDataGrid@1.8.0');

test('modern: the orders table is one Data Grid', () => {
  assert.ok(grid, 'no data grid');
  assert.equal(modern.all.filter((c) => c.control === 'ModernDataGrid@1.8.0').length, 1);
  assert.equal(grid.props.Items, 'Table({Customer: "Ann Lee", Qty: "3", Status: "Open"}, {Customer: "Bob Ray", Qty: "5", Status: "Closed"}, {Customer: "Cy Moss", Qty: "2", Status: "Open"}, {Customer: "Di Fox", Qty: "8", Status: "Pending"})');
  assert.equal(grid.props.AccessibleLabel, '"Orders table"');
  assert.equal(grid.props.ShowSelector, 'false');
  assert.equal(grid.props.Height, '200');
});

test('columns are listed last to first, as Studio shows them first to last', () => {
  assert.deepEqual(grid.children.map((c) => c.props.FieldDisplayName), ['"Status"', '"Qty"', '"Customer"']);
  for (const c of grid.children) {
    assert.equal(c.control, 'ModernDataGridColumn@1.2.0');
    assert.equal(c.variant, 'Textual');
    assert.equal(c.locked, true);
    assert.equal(c.props.FieldVariantName, '"textualColumn"');
  }
  assert.equal(grid.children[2].props.Text, 'ThisItem.Customer');
  assert.deepEqual(grid.children.map((c) => c.props.Width), ['184', '120', '216']);
});

test('only properties Studio accepts', () => {
  for (const bad of ['TabIndex', 'BorderRadius', 'FontWeight', 'HeaderFill', 'RowHeight']) assert.ok(!(bad in grid.props), bad);
  for (const c of grid.children) assert.ok(!('Align' in c.props));
  assert.equal(grid.props.Size, '14');
});

test('the title above the table stays a text', () => {
  assert.ok(modern.all.some((c) => /Recent orders/.test(c.props.Text ?? '')));
  assert.ok(!modern.all.some((c) => c.props.Text === '"Customer"'), 'header drawn twice');
});

test('a list with avatars stays a gallery', () => {
  assert.ok(modern.all.some((c) => c.control.startsWith('Gallery') && /Contacts/i.test(c.name)) || modern.all.filter((c) => c.control.startsWith('Gallery')).length === 1);
});

test('classic mode keeps galleries', () => {
  assert.ok(!classic.all.some((c) => c.control.startsWith('ModernDataGrid')));
  assert.equal(classic.all.filter((c) => c.control.startsWith('Gallery')).length, 2);
});

test('YAML writes IsLocked and validates', () => {
  const y = core.toYaml(modern.result);
  assert.match(y, /Variant: Textual\n\s+IsLocked: true\n/);
  const v = validate(YAML.parse(y));
  assert.ok(v, JSON.stringify(validate.errors?.slice(0, 3)));
});

if (process.argv.includes('--samples')) {
  writeFileSync(join(here, '..', 'samples', 'Phase6Tables.msapp'), core.buildMsapp({ appName: 'Phase6Tables', screens: [modern.result] }));
  console.log('wrote samples/Phase6Tables.msapp');
}
if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('phase 6 tables passed');
