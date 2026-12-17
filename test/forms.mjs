// Forms that save: {Orders.Field} fields and a Save button on a screen become a Patch form for the
// linked list or table, with Delete and Cancel, and a linked gallery passes its row to the form.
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
const grey = [{ type: 'SOLID', color: { r: 0.5, g: 0.5, b: 0.5, a: 1 } }];
const blue = [{ type: 'SOLID', color: { r: 0, g: 0.4, b: 0.8, a: 1 } }];
const text = (id, name, characters, x, y, w = 160) => ({
  id, name, type: 'TEXT', characters, absoluteBoundingBox: { x, y, width: w, height: 20 }, fills: black, strokes: [], effects: [],
  style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 18 }, children: [],
});
const box = (id, name, y, hint) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x: 16, y, width: 358, height: 40 }, fills: [], strokes: grey, strokeWeight: 1, cornerRadius: 4, effects: [],
  children: [text(`${id}t`, 'Placeholder', hint, 28, y + 10)],
});
const button = (id, name, label, x, y) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x, y, width: 100, height: 40 }, fills: blue, strokes: [], cornerRadius: 4, effects: [],
  children: [text(`${id}t`, 'Label', label, x + 10, y + 10, 80)],
});
const toggle = {
  id: '6:1', name: 'Paid toggle {Orders.Paid}', type: 'FRAME', absoluteBoundingBox: { x: 16, y: 260, width: 44, height: 24 }, fills: blue, strokes: [], cornerRadius: 12, effects: [],
  children: [{ id: '6:2', name: 'Knob', type: 'ELLIPSE', absoluteBoundingBox: { x: 38, y: 262, width: 20, height: 20 }, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: [], effects: [], children: [] }],
};
const formFrame = (extra = []) => ({
  id: '1:1', name: 'Edit order', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: [], effects: [],
  children: [
    box('2:1', 'Title input {Orders.Title}', 40, 'Title'),
    box('2:2', 'Amount input {Orders.Amount}', 100, 'Amount'),
    { ...box('2:3', 'Status dropdown {Orders.Status}', 160, 'Status') },
    box('2:4', 'Owner input {Orders.Owner}', 210, 'Owner'),
    toggle,
    button('3:1', 'Save button', 'Save', 16, 320),
    button('3:2', 'Delete button', 'Delete', 136, 320),
    button('3:3', 'Cancel button', 'Cancel', 256, 320),
    ...extra,
  ],
});
const links = core.parseLinks([{ source: 'Orders', list: 'Order Requests', fields: { Status: 'choice', Owner: { type: 'person', column: 'Requested By' }, Amount: 'currency', Paid: 'boolean' } }]).links;
const convert = (f, sharePoint) => core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', sharePoint }).result;
const find = (cs, pred) => { for (const c of cs) { if (pred(c)) return c; const k = find(c.children, pred); if (k) return k; } return null; };
const named = (r, re) => find(r.controls, (c) => re.test(c.name));

test('item variable name', () => {
  assert.equal(core.itemVar('Orders'), 'locOrdersItem');
  assert.equal(core.itemVar('order requests'), 'locOrderRequestsItem');
});

test('fields show the edited item and Save patches them back', () => {
  const r = convert(formFrame(), links);
  const title = named(r, /^txtTitle/);
  assert.equal(title.props.Default, 'locOrdersItem.Title');
  assert.equal(named(r, /^txtAmount/).props.Default, 'Text(locOrdersItem.Amount, "#,##0.00")');
  const drp = named(r, /^drpStatus/);
  assert.equal(drp.props.Items, "Choices('Order Requests'.Status)");
  assert.equal(drp.props.Default, 'locOrdersItem.Status.Value');
  assert.equal(drp.props.AllowEmptySelection, 'true');
  const tgl = named(r, /^tgl/);
  assert.equal(tgl.props.Default, 'locOrdersItem.Paid');
  const save = named(r, /^btnSave/).props.OnSelect;
  assert.match(save, /^IfError\(/);
  assert.match(save, /UpdateContext\(\{locOrdersItem: Patch\('Order Requests', If\(IsBlank\(locOrdersItem\), Defaults\('Order Requests'\), locOrdersItem\)/);
  assert.match(save, new RegExp(`Title: ${title.name}\\.Text`));
  assert.match(save, /Amount: Value\(txtAmount\w*\.Text\)/);
  assert.match(save, /Status: drpStatus\w*\.Selected/);
  assert.match(save, /Paid: tgl\w*\.Value/);
  assert.match(save, /Notify\("Could not save: " & FirstError\.Message, NotificationType\.Error\)/);
  // A text box can't hold a person, so Requested By is left out with a note.
  assert.doesNotMatch(save, /Requested By/);
  assert.ok(r.issues.some((i) => /can't save Requested By/.test(i.message)));
});

test('Delete removes the item and is off for a new one; Cancel resets and goes back', () => {
  const r = convert(formFrame(), links);
  const del = named(r, /^btnDelete/);
  assert.match(del.props.OnSelect, /Remove\('Order Requests', locOrdersItem\)/);
  assert.equal(del.props.DisplayMode, 'If(IsBlank(locOrdersItem), DisplayMode.Disabled, DisplayMode.Edit)');
  const cancel = named(r, /^btnCancel/).props.OnSelect;
  assert.match(cancel, /^Reset\(txtTitle\w*\); .*Back\(\)$/);
});

test('no Save button, no form', () => {
  const f = formFrame();
  f.children = f.children.filter((c) => !/Save/.test(c.name));
  const r = convert(f, links);
  assert.match(named(r, /^txtTitle/).props.Default, /First\('Order Requests'\)/);
});

test('Dataverse: choice and lookup through dropdowns', () => {
  const dv = core.parseLinks([{ source: 'Orders', kind: 'dataverse', table: 'Accounts', fields: { Status: 'choice' } }]).links;
  const r = convert(formFrame(), dv);
  const save = named(r, /^btnSave/).props.OnSelect;
  assert.match(save, /Status: drpStatus\w*\.Selected\.Value/);
  assert.equal(named(r, /^drpStatus/).props.Default, 'Text(locOrdersItem.Status)');
  assert.deepEqual(
    [core.fieldValueFx(core.parseLinks([{ source: 'A', kind: 'dataverse', fields: { C: { type: 'lookup', column: 'Primary Contact.Full Name' } } }]).links[0], 'C', 'dropdown', 'drpC'),
     core.patchColumn(core.parseLinks([{ source: 'A', kind: 'dataverse', fields: { C: { type: 'lookup', column: 'Primary Contact.Full Name' } } }]).links[0], 'C')],
    ['drpC.Selected', 'Primary Contact'],
  );
});

test('a click that already notifies keeps its own message', () => {
  const s = core.saveFx(links[0], 'locOrdersItem', { Title: 'txtTitle.Text' }, 'Notify("Order sent", NotificationType.Success); Back()');
  assert.doesNotMatch(s, /"Saved"/);
  assert.match(s, /Notify\("Order sent"/);
  assert.match(core.saveFx(links[0], 'locOrdersItem', { Title: 'txtTitle.Text' }, 'Back()'), /Notify\("Saved", NotificationType\.Success\); Back\(\)/);
});

test('logic tags: Delete behind [confirm] removes only from the dialog; Save keeps its [notify]', () => {
  const f = formFrame();
  f.children = f.children.map((c) => c.name === 'Delete button' ? { ...c, name: 'Delete button [confirm: Delete this order?]' } : c.name === 'Save button' ? { ...c, name: 'Save button [notify: Order saved]' } : c);
  const r = convert(f, links);
  const del = named(r, /^btnDelete$/);
  assert.match(del.props.OnSelect, /^UpdateContext\(\{locOverlay: "dlg\w+"\}\)$/);
  assert.equal(del.props.DisplayMode, 'If(IsBlank(locOrdersItem), DisplayMode.Disabled, DisplayMode.Edit)');
  const ok = find(r.controls, (c) => /Remove\('Order Requests', locOrdersItem\)/.test(c.props.OnSelect ?? ''));
  assert.ok(ok && ok !== del, 'the dialog confirm button removes');
  assert.match(ok.props.OnSelect, /^UpdateContext\(\{locOverlay: ""\}\); IfError\(/);
  const save = named(r, /^btnSave$/).props.OnSelect;
  assert.match(save, /Notify\("Order saved"/);
  assert.doesNotMatch(save, /"Saved"/);
  assert.ok(!r.issues.some((i) => /more than one Save/.test(i.message)));
});

test('a linked gallery passes its row when it opens another screen', () => {
  const r0 = core.fromRest({
    id: '1:1', name: 'Orders', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [], strokes: [], effects: [],
    children: [
      button('5:1', 'New order button', 'New', 16, 40),
      {
        id: '3:0', name: '{Orders}', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 120, width: 390, height: 96 }, fills: [], strokes: [], effects: [],
        layoutMode: 'VERTICAL', itemSpacing: 0, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'MIN',
        children: [0, 1].map((i) => ({
          id: `4:${i}`, name: 'Row', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 120 + i * 48, width: 390, height: 48 }, fills: [], strokes: [], effects: [],
          layoutMode: 'HORIZONTAL', itemSpacing: 8, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'CENTER',
          children: [text(`7:${i}`, '{Orders.Title}', `Item ${i}`, 0, 120 + i * 48)],
        })),
      },
    ],
  });
  const nav = [{ kind: 'navigate', targetId: '9:9', targetName: 'Edit order' }];
  r0.children[0].reactions = nav;
  r0.children[1].children.forEach((row) => (row.reactions = nav));
  const r = core.convertFrame(r0, core.emptyAssets(), { output: 'screen', sharePoint: links }).result;
  assert.match(named(r, /^btnNew/).props.OnSelect, /Navigate\(\w+, ScreenTransition\.None, \{locOrdersItem: Blank\(\)\}\)/);
  const rowNav = find(r.controls, (c) => /locOrdersItem: ThisItem/.test(c.props.OnSelect ?? ''));
  assert.ok(rowNav, 'a row click passes ThisItem');
});

test('form screen YAML matches the pa.yaml schema', () => {
  const r = convert(formFrame(), links);
  const ok = validate(YAML.parse(core.toYaml(r)));
  assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 3)));
});

if (failures) {
  console.log(`\n${failures} form test(s) failed`);
  process.exit(1);
}
console.log('\nForm tests passed');
