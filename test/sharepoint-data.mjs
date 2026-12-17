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


const extras = (f, kids) => ({ ...f, children: [...f.children, ...kids] });
const statusDropdown = {
  id: '9:1', name: 'Status dropdown {Orders.Status}', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 84, width: 180, height: 32 }, fills: [], strokes: [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5, a: 1 } }], strokeWeight: 1, cornerRadius: 4, effects: [],
  children: [text('9:2', 'Value', 'All statuses', 8, 90)],
};
const sortButton = {
  id: '9:3', name: 'Sort button', type: 'FRAME', absoluteBoundingBox: { x: 300, y: 84, width: 80, height: 32 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0.4, b: 0.8, a: 1 } }], strokes: [], cornerRadius: 4, effects: [],
  children: [text('9:4', 'Label', 'Sort', 310, 90, 60)],
};

test('sort written as text', () => {
  assert.deepEqual(core.parseSort('Modified desc'), { column: 'Modified', descending: true });
  assert.deepEqual(core.parseSort('Due Date, newest first'), { column: 'Due Date', descending: true });
  assert.deepEqual(core.parseSort('Title'), { column: 'Title' });
  assert.equal(core.parseLinks([{ source: 'A', sort: 'Created desc' }]).links[0].sort.column, 'Created');
  assert.equal(core.parseLinks([{ source: 'A', sort: 5 }]).errors.length, 1);
  const r = core.parseLinkLines('Orders = Order Requests | Status: Choice | sort: Modified desc');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.links[0].sort, { column: 'Modified', descending: true });
  assert.equal(r.links[0].fields.Status.type, 'choice');
});

test('a {Orders.Status} dropdown filters the gallery and starts empty', () => {
  const r = convert(extras(frame(true), [statusDropdown]), parsed.links);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  const dd = find(r.controls, (c) => c.control.includes('DropDown'));
  assert.ok(dd, 'dropdown made');
  assert.equal(dd.props.Items, "Choices('Order Requests'.Status)");
  assert.equal(dd.props.AllowEmptySelection, 'true');
  assert.match(gal.props.Items, new RegExp(`IsBlank\\(${dd.name}\\.Selected\\.Value\\) \\|\\| Status\\.Value = ${dd.name}\\.Selected\\.Value`));
  assert.match(gal.props.Items, /^Filter\('Order Requests', StartsWith\(Title, /);
  assert.equal(gal.props.LoadingSpinner, 'LoadingSpinner.Data');
});

test('sort from the link, flipped by a Sort button', () => {
  const sorted = [{ ...parsed.links[0], sort: { column: 'Modified', descending: true } }];
  let r = convert(frame(false), sorted);
  let gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  assert.equal(gal.props.Items, "Sort('Order Requests', Modified, SortOrder.Descending)");
  r = convert(extras(frame(false), [sortButton]), sorted);
  gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  const btn = find(r.controls, (c) => /sort/i.test(c.name) && c.props.OnSelect);
  assert.ok(btn, 'sort button wired');
  const v = btn.props.OnSelect.match(/UpdateContext\(\{(\w+):/)[1];
  assert.equal(gal.props.Items, `Sort('Order Requests', Modified, If(${v}, SortOrder.Ascending, SortOrder.Descending))`);
  r = convert(frame(false), [{ ...parsed.links[0], sort: { column: 'Status' } }]);
  gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  assert.equal(gal.props.Items, "'Order Requests'");
  assert.ok(r.warnings.some((w) => /cannot sort/.test(w)));
});


test('Dataverse tables: links, columns, filter and steps', () => {
  const dv = core.parseLinks([{ source: 'Orders', kind: 'dataverse', table: 'Accounts', fields: { Title: { column: 'Account Name' }, Status: { type: 'choice', column: 'Category' }, Owner: { type: 'lookup', column: 'Primary Contact.Full Name' }, Amount: 'currency' }, sort: 'Status' }]);
  assert.deepEqual(dv.errors, []);
  assert.equal(dv.links[0].kind, 'dataverse');
  assert.equal(dv.links[0].list, 'Accounts');
  assert.equal(core.parseLinks([{ source: 'A', kind: 'sql' }]).errors.length, 1);
  const lines = core.parseLinkLines('Orders = Dataverse Accounts | Status: Choice\nPeople = SharePoint: Staff');
  assert.equal(lines.links[0].kind, 'dataverse');
  assert.equal(lines.links[0].list, 'Accounts');
  assert.equal(lines.links[1].kind, undefined);
  assert.equal(lines.links[1].list, 'Staff');
  const r = convert(extras(frame(true), [statusDropdown]), dv.links);
  const gal = find(r.controls, (c) => c.control.startsWith('Gallery'));
  const dd = find(r.controls, (c) => c.control.includes('DropDown'));
  const fx = JSON.stringify(gal);
  assert.match(fx, /ThisItem\.'Account Name'/);
  assert.match(fx, /Text\(ThisItem\.Category\)/);
  assert.match(fx, /ThisItem\.'Primary Contact'\.'Full Name'/);
  assert.equal(dd.props.Items, 'Choices(Accounts.Category)');
  assert.match(gal.props.Items, new RegExp(`^Sort\\(Filter\\(Accounts, StartsWith\\('Account Name', \\w+\\.Text\\), IsBlank\\(${dd.name}\\.Selected\\.Value\\) \\|\\| Category = ${dd.name}\\.Selected\\.Value\\), Category, SortOrder\\.Ascending\\)$`));
  const md = core.dataChecklist([r], 'Orders', dv.links);
  assert.match(md, /First: add your data sources/);
  assert.match(md, /Dataverse table "Accounts"/);
  const ok = validate(YAML.parse(core.toYaml(r)));
  assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 3)));
});

test('screen YAML matches the pa.yaml schema', () => {
  const r = convert(extras(frame(true), [statusDropdown, sortButton]), [{ ...parsed.links[0], sort: { column: 'Modified' } }]);
  const y = core.screenYaml ? core.screenYaml(r) : core.toYaml(r);
  const ok = validate(YAML.parse(y));
  assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 3)));
});

if (failures) {
  console.log(`\n${failures} SharePoint data test(s) failed`);
  process.exit(1);
}
console.log('\nSharePoint data tests passed');
