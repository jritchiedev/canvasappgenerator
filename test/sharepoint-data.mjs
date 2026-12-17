// SharePoint links: a {Orders} list reads the SharePoint list, {Orders.Field} layers show its
// columns the way their types need, a search box filters with StartsWith, an empty list shows a
// message, and the YAML still matches Microsoft's pa.yaml v3 schema.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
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

const black = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }];
const text = (id, name, characters, x, y, w = 160) => ({
  id, name, type: 'TEXT', characters, absoluteBoundingBox: { x, y, width: w, height: 20 }, fills: black, strokes: [], effects: [],
  style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 18 }, children: [],
});
const row = (i, title, status, owner, amount) => ({
  id: `3:${i}`, name: 'Row', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 120 + i * 48, width: 390, height: 48 }, fills: [], strokes: [], effects: [],
  layoutMode: 'HORIZONTAL', itemSpacing: 8, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'CENTER',
  children: [
    text(`4:${i}`, '{Orders.Title}', title, 0, 120 + i * 48),
    text(`5:${i}`, '{Orders.Status}', status, 168, 120 + i * 48, 80),
    text(`6:${i}`, '{Orders.Owner}', owner, 256, 120 + i * 48, 80),
    text(`7:${i}`, '{Orders.Amount}', amount, 340, 120 + i * 48, 50),
  ],
});
const frame = (withSearch) => ({
  id: '1:1', name: 'Orders', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: [], effects: [],
  children: [
    ...(withSearch ? [{
      id: '2:1', name: 'Search', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 40, width: 390, height: 40 }, fills: [], strokes: [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5, a: 1 } }], strokeWeight: 1, cornerRadius: 4, effects: [],
      children: [text('2:2', 'Placeholder', 'Search orders', 12, 50)],
    }] : []),
    {
      id: '3:0', name: '{Orders}', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 120, width: 390, height: 144 }, fills: [], strokes: [], effects: [],
      layoutMode: 'VERTICAL', itemSpacing: 0, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'MIN',
      children: [row(0, 'Laptop', 'New', 'Ana', '1,200.00'), row(1, 'Desk', 'Shipped', 'Ben', '300.00'), row(2, 'Chair', 'Late', 'Cy', '80.00')],
    },
    text('8:1', '{Orders.Title}', 'Laptop', 0, 300),
  ],
});
const links = [{ source: 'Orders', list: 'Order Requests', site: 'https://contoso.sharepoint.com/sites/Sales', fields: { Status: 'choice', Owner: { type: 'person', column: 'Requested By' }, Amount: 'currency' } }];
const parsed = core.parseLinks(links);
const convert = (f, sharePoint) => core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', sharePoint }).result;
const find = (cs, pred) => { for (const c of cs) { if (pred(c)) return c; const k = find(c.children, pred); if (k) return k; } return null; };

test('links file is read and checked', () => {
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.links[0].fields.Status.type, 'choice');
  const bad = core.parseLinks([{ list: 'x' }, { source: 'A', site: 'http://x.com', fields: { F: 'colour' } }]);
  assert.equal(bad.errors.length, 3);
  assert.match(core.parseLinks({}).errors[0], /Expected a list/);
});

test('column types written as plain text', () => {
  const r = core.parseFieldList('Status: Choice, Owner: Person (Requested By); Due: date and time, Paid: Yes/No');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.fields.Owner, { type: 'person', column: 'Requested By' });
  assert.equal(r.fields.Due.type, 'datetime');
  assert.equal(r.fields.Paid.type, 'boolean');
  assert.equal(core.parseFieldList('Status choice, X: colour').errors.length, 2);
  assert.equal(core.formatFieldList(r.fields), 'Status: Choice, Owner: Person (Requested By), Due: Date and time, Paid: Yes/No');
});

test('links written one per line (plugin)', () => {
  const r = core.parseLinkLines('{Orders} = Order Requests | Status: Choice, Owner: Person (Requested By)\nPeople\n = x');
  assert.equal(r.links.length, 2);
  assert.equal(r.links[0].list, 'Order Requests');
  assert.equal(r.links[0].fields.Owner.column, 'Requested By');
  assert.equal(r.links[1].source, 'People');
  assert.equal(r.errors.length, 1);
});

test('gallery reads the list, columns follow their types', () => {
  const r = convert(frame(false), parsed.links);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  assert.equal(gal.props.Items, "'Order Requests'");
  const fx = JSON.stringify(gal);
  assert.match(fx, /ThisItem\.Title/);
  assert.match(fx, /ThisItem\.Status\.Value/);
  assert.match(fx, /ThisItem\.'Requested By'\.DisplayName/);
  assert.match(fx, /Text\(ThisItem\.Amount, \\"#,##0\.00\\"\)/);
  assert.doesNotMatch(fx, /Table\(/);
});

test('without a link the gallery keeps sample rows', () => {
  const r = convert(frame(false), []);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  assert.match(gal.props.Items, /Table\(/);
});

test('a search box filters the gallery with StartsWith on Title', () => {
  const r = convert(frame(true), parsed.links);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  const input = find(r.controls, (c) => c.control.includes('TextInput'));
  assert.ok(input, 'search box became a text input');
  assert.equal(gal.props.Items, `Filter('Order Requests', StartsWith(Title, ${input.name}.Text))`);
});

test('empty list message sits with the gallery', () => {
  const r = convert(frame(false), parsed.links);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  const empty = find(r.controls, (c) => c.props.Visible === `IsEmpty(${gal.name}.AllItems)`);
  assert.ok(empty);
  assert.equal(empty.props.Text, '"No Order Requests to show"');
});

test('a lone field shows the first item and the checklist says how to add the list', () => {
  const r = convert(frame(false), parsed.links);
  const lone = r.data.find((d) => d.control !== find(r.controls, (c) => c.control.startsWith('Gallery')).name && d.field === 'Title');
  assert.ok(lone?.linked);
  const lbl = find(r.controls, (c) => c.name === lone.control);
  assert.match(lbl.props.Text, /First\('Order Requests'\)\.Title/);
  const md = core.dataChecklist([r], 'Orders', parsed.links);
  assert.match(md, /First: add your SharePoint lists/);
  assert.match(md, /Data > Add data > SharePoint/);
  assert.match(md, /contoso\.sharepoint\.com\/sites\/Sales/);
  assert.match(md, /- \[x\] \*\*gal/);
});

test('screen YAML matches the pa.yaml schema', () => {
  const r = convert(frame(true), parsed.links);
  const y = core.screenYaml ? core.screenYaml(r) : core.toYaml(r);
  const ok = validate(YAML.parse(y));
  assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 3)));
});

if (failures) {
  console.log(`\n${failures} SharePoint data test(s) failed`);
  process.exit(1);
}
console.log('\nSharePoint data tests passed');
