// Studio's Edit and Display forms: a frame named "Order form {Orders}" becomes a Form control with a
// data card for each {Orders.Field} layer, laid out as drawn, and the screen's Save, Delete and
// Cancel buttons submit, remove and reset it. Card shapes follow what Studio writes (Dec 2026).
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
const box = (id, name, x, y, hint) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x, y, width: 160, height: 40 }, fills: [], strokes: grey, strokeWeight: 1, cornerRadius: 4, effects: [],
  children: [text(`${id}t`, 'Placeholder', hint, x + 12, y + 10)],
});
const button = (id, name, label, x, y) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x, y, width: 100, height: 40 }, fills: blue, strokes: [], cornerRadius: 4, effects: [],
  children: [text(`${id}t`, 'Label', label, x + 10, y + 10, 80)],
});
// Two columns: Title and Amount on the first row, Status and Owner on the second, Due alone below.
const formBox = (name) => ({
  id: '2:0', name, type: 'FRAME', absoluteBoundingBox: { x: 16, y: 40, width: 358, height: 260 }, fills: [], strokes: [], effects: [],
  children: [
    box('2:1', 'Title {Orders.Title}', 16, 40, 'Title'),
    box('2:2', 'Amount {Orders.Amount}', 196, 42, 'Amount'),
    box('2:3', 'Status {Orders.Status}', 16, 110, 'Status'),
    box('2:4', 'Owner {Orders.Owner}', 196, 110, 'Owner'),
    box('2:5', 'Due {Orders.Due}', 16, 180, 'Due'),
  ],
});
const screen = (formName, extra = []) => ({
  id: '1:1', name: 'Edit order', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: [], effects: [],
  children: [formBox(formName), ...extra],
});
const buttons = [button('3:1', 'Save button', 'Save', 16, 320), button('3:2', 'Delete button', 'Delete', 136, 320), button('3:3', 'Cancel button', 'Cancel', 256, 320)];
const spLinks = core.parseLinks([{ source: 'Orders', list: 'Order Requests', fields: { Status: 'choice', Owner: { type: 'person', column: 'Requested By' }, Amount: 'currency', Due: { type: 'date', column: 'Due Date', name: 'DueDate' } } }]).links;
const dvLinks = core.parseLinks([{ source: 'Orders', kind: 'dataverse', list: 'Accounts', fields: { Title: { column: 'Account Name', name: 'name' }, Amount: { type: 'currency', column: 'Credit Limit', name: 'creditlimit' }, Status: { type: 'choice', column: 'Category' }, Owner: { type: 'lookup', column: 'Primary Contact', name: 'primarycontactid' }, Due: { type: 'boolean', column: 'Do not allow Emails', name: 'donotemail' } } }]).links;
const convert = (f, sharePoint, o = {}) => core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', sharePoint, ...o }).result;
const find = (cs, pred) => { for (const c of cs) { if (pred(c)) return c; const k = find(c.children, pred); if (k) return k; } return null; };
const named = (r, re) => find(r.controls, (c) => re.test(c.name));
const cardFor = (form, field) => form.children.find((c) => c.props.DataField === `"${field}"`);
const valueOf = (card) => card.children.find((c) => c.metadataKey === 'FieldValue');

test('form kind from the frame name', () => {
  assert.equal(core.formKind('Order form'), 'edit');
  assert.equal(core.formKind('Edit form'), 'edit');
  assert.equal(core.formKind('frmOrder'), 'edit');
  assert.equal(core.formKind('Order details'), 'display');
  assert.equal(core.formKind('Display form'), 'display');
  assert.equal(core.formKind('Formula card'), null);
  assert.equal(core.formKind('Order list'), null);
});

test('internal names: given, Title, or guessed', () => {
  assert.equal(core.spInternalName('Due Date'), 'Due_x0020_Date');
  assert.equal(core.spInternalName("Center's Budget"), 'Center_x0027_s_x0020_Budget');
  const l = spLinks[0];
  assert.deepEqual(core.internalName(l, 'Due'), { name: 'DueDate', guessed: false });
  assert.deepEqual(core.internalName(l, 'Title'), { name: 'Title', guessed: false });
  assert.deepEqual(core.internalName(l, 'Owner'), { name: 'Requested_x0020_By', guessed: true });
  assert.deepEqual(core.internalName(dvLinks[0], 'Status'), { name: 'category', guessed: true });
});

test('field lists take an internal name in square brackets, and show it again', () => {
  const { fields, errors } = core.parseFieldList('Name: Text (Account Name) [name], Status: Choice');
  assert.deepEqual(errors, []);
  assert.deepEqual(fields.Name, { type: 'text', column: 'Account Name', name: 'name' });
  assert.equal(core.formatFieldList(fields), 'Name: Single line of text (Account Name) [name], Status: Choice');
});

test('SharePoint edit form: cards laid out as drawn, with Studio card variants', () => {
  const r = convert(screen('Order form {Orders}', buttons), spLinks);
  const form = find(r.controls, (c) => c.control === 'Form@2.4.4');
  assert.ok(form, 'a Form control');
  assert.equal(form.variant, 'Classic');
  assert.equal(form.layout, 'Vertical');
  assert.equal(form.props.DataSource, "'Order Requests'");
  assert.equal(form.props.Item, 'locOrdersItem');
  assert.equal(form.props.DefaultMode, 'If(IsBlank(locOrdersItem), FormMode.New, FormMode.Edit)');
  assert.equal(form.props.NumberOfColumns, '2');
  const title = cardFor(form, 'Title');
  assert.equal(title.control, 'TypedDataCard@1.0.8');
  assert.equal(title.variant, 'ClassicTextualEdit');
  assert.equal(title.locked, true);
  assert.equal([title.props.X, title.props.Y].join(), '0,0');
  assert.equal(title.props.Update, `${valueOf(title).name}.Text`);
  assert.equal(title.props.Default, 'ThisItem.Title');
  assert.deepEqual(title.children.map((c) => c.metadataKey), ['FieldName', 'FieldValue', 'ErrorMessage', 'FieldRequired']);
  const amount = cardFor(form, 'Amount');
  assert.equal([amount.props.X, amount.props.Y].join(), '1,0');
  assert.equal(amount.variant, 'ClassicNumberEdit');
  assert.equal(amount.props.Update, `Value(${valueOf(amount).name}.Text)`);
  const status = cardFor(form, 'Status');
  assert.equal(status.variant, 'ClassicComboBoxEdit');
  assert.equal(valueOf(status).props.Items, "Choices([@'Order Requests'].Status)");
  assert.equal(status.props.Update, `${valueOf(status).name}.Selected`);
  const due = cardFor(form, 'DueDate');
  assert.equal(due.variant, 'ClassicDateEdit');
  assert.equal([due.props.X, due.props.Y].join(), '0,2');
  assert.equal(due.props.Default, "ThisItem.'Due Date'");
  assert.equal(valueOf(due).control, 'Classic/DatePicker@2.6.0');
  // A SharePoint person column has no card yet: left out, with a note on how to add it.
  assert.equal(cardFor(form, 'Requested_x0020_By'), undefined);
  assert.ok(r.warnings.some((w) => /Owner is a person column this form can't add yet/.test(w)), r.warnings.join('\n'));
});

test('Save submits the form, Delete removes the item, Cancel resets', () => {
  const r = convert(screen('Order form {Orders}', buttons), spLinks);
  const form = find(r.controls, (c) => c.control === 'Form@2.4.4');
  assert.equal(named(r, /^btnSave/).props.OnSelect, `SubmitForm(${form.name})`);
  assert.equal(form.props.OnSuccess, 'UpdateContext({locOrdersItem: Self.LastSubmit}); Notify("Saved", NotificationType.Success)');
  assert.match(form.props.OnFailure, /^Notify\("Could not save: " & Self\.Error, NotificationType\.Error\)$/);
  assert.match(named(r, /^btnDelete/).props.OnSelect, /Remove\('Order Requests', locOrdersItem\)/);
  assert.equal(named(r, /^btnCancel/).props.OnSelect, `ResetForm(${form.name}); Back()`);
});

test('display form: text cards only', () => {
  const r = convert(screen('Order details {Orders}'), spLinks);
  const form = find(r.controls, (c) => c.control === 'FormViewer@2.3.4');
  assert.ok(form, 'a FormViewer control');
  assert.equal(form.variant, undefined);
  assert.equal(form.props.DefaultMode, undefined);
  for (const c of form.children) {
    assert.equal(c.variant, 'ClassicTextualView');
    assert.deepEqual(c.children.map((k) => k.metadataKey), ['FieldName', 'FieldValue']);
  }
  assert.equal(cardFor(form, 'Status').props.Default, 'ThisItem.Status.Value');
  assert.equal(cardFor(form, 'Requested_x0020_By').props.Default, "ThisItem.'Requested By'.DisplayName");
});

test('Dataverse cards: choice, yes/no and lookup as Studio writes them', () => {
  const r = convert(screen('Account form {Orders}', buttons), dvLinks);
  const form = find(r.controls, (c) => c.control === 'Form@2.4.4');
  assert.equal(form.props.DataSource, 'Accounts');
  const title = cardFor(form, 'name');
  assert.equal(title.props.Default, "ThisItem.'Account Name'");
  assert.equal(title.props.DisplayName, 'DataSourceInfo([@Accounts], DataSourceInfo.DisplayName, name)');
  assert.equal(cardFor(form, 'creditlimit').variant, 'ClassicCurrencyEdit');
  const cat = cardFor(form, 'category');
  assert.equal(cat.variant, 'ClassicComboBoxOptionSetSingleEdit');
  assert.equal(valueOf(cat).props.Items, "Choices('Category (Accounts)')");
  assert.equal(valueOf(cat).props.DefaultSelectedItems, '[Parent.Default]');
  assert.equal(cat.props.Update, `${valueOf(cat).name}.Selected.Value`);
  const yn = cardFor(form, 'donotemail');
  assert.equal(valueOf(yn).props.Items, "Choices('Do not allow Emails (Accounts)')");
  const lookup = cardFor(form, 'primarycontactid');
  assert.equal(lookup.variant, 'ClassicComboBoxEdit');
  assert.equal(valueOf(lookup).props.Items, 'Choices([@Accounts].primarycontactid)');
  assert.equal(lookup.props.Update, `${valueOf(lookup).name}.Selected`);
  // Category's logical name was guessed, so the checklist says to check it.
  const item = r.data.find((d) => d.control === form.name);
  assert.equal(item.done, false);
  assert.match(item.todo, /Category = category/);
});

test('an unlinked form frame is drawn as it is, with a note', () => {
  const r = convert(screen('Order form {Orders}', buttons), []);
  assert.equal(find(r.controls, (c) => c.control === 'Form@2.4.4'), null);
  assert.ok(r.warnings.some((w) => /looks like a form, but \{Orders\} is not linked/.test(w)));
});

test('modern apps keep the classic cards', () => {
  const r = convert(screen('Order form {Orders}', buttons), spLinks, { controlSet: 'modern' });
  const form = find(r.controls, (c) => c.control === 'Form@2.4.4');
  assert.equal(valueOf(cardFor(form, 'Title')).control, 'Classic/TextInput@2.3.2');
});

test('form YAML matches the pa.yaml schema and writes Layout and MetadataKey', () => {
  for (const [links, name] of [[spLinks, 'Order form {Orders}'], [spLinks, 'Order details {Orders}'], [dvLinks, 'Account form {Orders}']]) {
    const y = core.toYaml(convert(screen(name, buttons), links));
    const ok = validate(YAML.parse(y));
    assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 3)));
    assert.match(y, /Layout: Vertical/);
    assert.match(y, /MetadataKey: FieldValue/);
    assert.match(y, /IsLocked: true/);
  }
});

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall data form tests passed');
