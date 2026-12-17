// App logic from layer-name tags: [notify], [confirm], [role], [required]/[email]/[number]/[phone]
// and [submit] become Notify calls, a confirm dialog, group checks in App.Formulas and disabled
// submit buttons, the tags never reach control names, and the YAML still matches pa.yaml v3.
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
const white = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }];
const blue = [{ type: 'SOLID', color: { r: 0, g: 0.47, b: 0.83, a: 1 } }];
const grey = [{ type: 'SOLID', color: { r: 0.6, g: 0.6, b: 0.6, a: 1 } }];
const style = (weight = 400, align = 'LEFT') => ({ fontFamily: 'Segoe UI', fontWeight: weight, fontSize: 14, textAlignHorizontal: align, textAlignVertical: 'CENTER', lineHeightPx: 18 });
const text = (id, name, characters, x, y, w = 200, fills = black, weight = 400, align = 'LEFT') => ({
  id, name, type: 'TEXT', characters, absoluteBoundingBox: { x, y, width: w, height: 20 }, fills, strokes: [], effects: [], style: style(weight, align), children: [],
});
const field = (id, name, hint, y) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x: 16, y, width: 358, height: 40 }, fills: white, strokes: grey, strokeWeight: 1, cornerRadius: 4, effects: [],
  children: [text(id + 't', 'Placeholder', hint, 28, y + 10, 200, [{ type: 'SOLID', color: { r: 0.55, g: 0.55, b: 0.55, a: 1 } }])],
});
const button = (id, name, label, y, extra = {}) => ({
  id, name, type: 'FRAME', absoluteBoundingBox: { x: 16, y, width: 358, height: 44 }, fills: blue, strokes: [], cornerRadius: 6, effects: [],
  layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER', paddingLeft: 16, paddingRight: 16, paddingTop: 12, paddingBottom: 12, itemSpacing: 8,
  children: [text(id + 't', 'Label', label, 150, y + 12, 80, white, 600, 'CENTER')],
  ...extra,
});
const frame = {
  id: '1:1', name: 'New request', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: white, strokes: [], effects: [],
  children: [
    field('2:1', 'Title [required]', 'Title', 80),
    field('2:2', 'Email [required] [email]', 'Email', 140),
    field('2:3', 'Amount [number]', 'Amount', 200),
    button('3:1', 'Send [notify: Request sent] [notify error: never shown twice]', 'Send', 300),
    button('3:2', 'Delete [confirm: Delete this request?] [notify: Deleted]', 'Delete', 360, {
      reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }],
    }),
    {
      id: '4:1', name: 'Admin panel [role: Finance Admins, ops@contoso.com]', type: 'FRAME', absoluteBoundingBox: { x: 16, y: 440, width: 358, height: 80 }, fills: grey, strokes: [], effects: [],
      children: [text('4:2', 'Heading', 'Approve all', 32, 460)],
    },
  ],
};

const convert = (f, o = {}) => core.convertFrame(core.fromRest(structuredClone(f)), core.emptyAssets(), { output: 'screen', ...o }).result;
const all = (cs) => cs.flatMap((c) => [c, ...all(c.children)]);
const find = (cs, pred) => all(cs).find(pred) ?? null;
const r = convert(frame);
const yaml = core.toYaml(r);

test('tags are read from layer names', () => {
  const p = core.parseLogicTags('Delete [confirm: Delete this request?] [notify error: Failed] [role: A | B] [flow: Send approval (Title, Amount)]');
  assert.equal(p.name, 'Delete');
  assert.equal(p.tags.confirm, 'Delete this request?');
  assert.deepEqual(p.tags.notify, [{ text: 'Failed', kind: 'error' }]);
  assert.deepEqual(p.tags.roles, ['A', 'B']);
  assert.deepEqual(p.tags.flow, { name: 'Send approval', args: ['Title', 'Amount'] });
  assert.equal(core.parseLogicTags('Sign in [button]'), null, 'control tags are left alone');
});

test('control names and labels carry no tags', () => {
  for (const c of all(r.controls)) assert.doesNotMatch(c.name, /notify|role|required|Finance|Request/i, c.name);
  assert.doesNotMatch(yaml, /\[notify|\[confirm|\[role|\[required/);
});

test('[notify] adds Notify after the click', () => {
  const send = find(r.controls, (c) => c.props.OnSelect?.includes('Request sent'));
  assert.ok(send, 'Send button has OnSelect');
  assert.match(send.props.OnSelect, /Notify\("Request sent", NotificationType\.Success\)/);
  assert.match(send.props.OnSelect, /Notify\("never shown twice", NotificationType\.Error\)/);
});

test('[confirm] opens a dialog whose button runs the click', () => {
  const del = find(r.controls, (c) => /^UpdateContext\(\{locOverlay: "dlg/.test(c.props.OnSelect ?? ''));
  assert.ok(del, 'Delete opens the dialog');
  const name = del.props.OnSelect.match(/"(dlg\w+)"/)[1];
  const dlg = find(r.controls, (c) => c.name === name);
  assert.ok(dlg, 'dialog layer exists');
  assert.equal(dlg.props.Visible, `locOverlay = "${name}"`);
  assert.ok(find(dlg.children, (c) => c.props.Text === '"Delete this request?"'), 'message');
  const ok = find(dlg.children, (c) => c.name.endsWith('Confirm'));
  assert.equal(ok.props.Text, '"Delete"');
  assert.equal(ok.props.OnSelect, 'UpdateContext({locOverlay: ""}); Back(); Notify("Deleted", NotificationType.Success)');
  assert.equal(find(dlg.children, (c) => c.name.endsWith('Cancel')).props.OnSelect, 'UpdateContext({locOverlay: ""})');
  assert.equal(r.screenProps.OnVisible, 'UpdateContext({locOverlay: ""})', 'dialog closed when the screen opens');
});

test('[role] shows a layer only to group members, with App.Formulas checks', () => {
  const panel = find(r.controls, (c) => /AdminPanel/.test(c.name));
  assert.equal(panel.props.Visible, 'IsFinanceAdmins || IsOps');
  assert.deepEqual(r.roles.sort(), ['Finance Admins', 'ops@contoso.com']);
  const fx = core.withLogicFormulas('', [r]);
  assert.match(fx, /MyGroups = Office365Groups\.ListOwnedGroupsV3\(\)\.value;/);
  assert.match(fx, /IsFinanceAdmins = !IsBlank\(LookUp\(MyGroups, displayName = "Finance Admins"\)\);/);
  assert.match(fx, /IsOps = !IsBlank\(LookUp\(MyGroups, mail = "ops@contoso\.com"\)\);/);
  assert.equal(core.parseFormulas(fx).entries.length, 3);
  assert.match(core.roleFormula('0f8fad5b-d9cb-469f-a165-70867728950e'), /^IsGroup0f8fad5b = .*id = "0f8f/);
  assert.equal(core.logicSteps([r]).length, 1);
  assert.match(core.dataChecklist([r]), /Office 365 Groups/);
});

test('checked fields disable the submit buttons until they pass', () => {
  const send = find(r.controls, (c) => c.props.OnSelect?.includes('Request sent'));
  const title = find(r.controls, (c) => c.control === core.CONTROL.input && /Title/.test(c.name));
  const email = find(r.controls, (c) => c.control === core.CONTROL.input && /Email/.test(c.name));
  const amount = find(r.controls, (c) => c.control === core.CONTROL.input && /Amount/.test(c.name));
  assert.ok(title && email && amount, 'inputs found');
  assert.equal(
    send.props.DisplayMode,
    `If(!IsBlank(${title.name}.Text) && IsMatch(${email.name}.Text, Match.Email) && (IsBlank(${amount.name}.Text) || IsNumeric(${amount.name}.Text)), DisplayMode.Edit, DisplayMode.Disabled)`,
  );
  assert.match(email.props.BorderColor, /^If\(!IsBlank\(Self\.Text\) && !IsMatch\(Self\.Text, Match\.Email\), RGBA\(209, 52, 56, 1\), /);
  const del = find(r.controls, (c) => /^UpdateContext\(\{locOverlay: "dlg/.test(c.props.OnSelect ?? ''));
  assert.equal(del.props.DisplayMode, undefined, 'Delete is not a submit button');
});

test('[submit] picks the button; modern controls read Text and Checked', () => {
  const f = structuredClone(frame);
  f.children[4].name = 'Go [submit]';
  const m = convert(f, { controlSet: 'modern' });
  const go = find(m.controls, (c) => /Go/.test(c.name) && c.props.DisplayMode);
  assert.ok(go, 'marked button gated');
  assert.match(go.props.DisplayMode, /\.Text\)/);
  assert.doesNotMatch(go.props.DisplayMode, /\.Value\b/);
  assert.equal(find(m.controls, (c) => c.props.OnSelect?.includes('Request sent')).props.DisplayMode, undefined);
});

test('no submit button: a warning says how to mark one', () => {
  const f = structuredClone(frame);
  f.children = f.children.filter((c) => !c.id.startsWith('3:'));
  const m = convert(f);
  assert.ok(m.warnings.some((w) => /no button submits/.test(w)));
});

test('the screen YAML matches the pa.yaml v3 schema', () => {
  const doc = YAML.parse(yaml);
  assert.ok(validate(doc), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('the app file opens with the role formulas', () => {
  const files = Object.fromEntries(core.msappFiles({ appName: 'Logic', screens: [r], formulas: core.withLogicFormulas('', [r]) }).map((f) => [f.name, new TextDecoder().decode(f.data)]));
  assert.match(files['Src/App.pa.yaml'], /IsFinanceAdmins/);
});

test('[flow] runs the flow with the named inputs, before the notify', () => {
  const f = structuredClone(frame);
  f.children[3].name = 'Send [flow: Send approval (Title, Amount, Nope)] [notify: Request sent]';
  const m = convert(f);
  const send = find(m.controls, (c) => c.props.OnSelect?.includes('Request sent'));
  const title = find(m.controls, (c) => c.control === core.CONTROL.input && /Title/.test(c.name));
  const amount = find(m.controls, (c) => c.control === core.CONTROL.input && /Amount/.test(c.name));
  assert.equal(send.props.OnSelect, `'Send approval'.Run(${title.name}.Text, Value(${amount.name}.Text)); Notify("Request sent", NotificationType.Success)`);
  assert.deepEqual(m.flows, [{ name: 'Send approval', inputs: [{ title: 'Title', type: 'string' }, { title: 'Amount', type: 'number' }] }]);
  assert.ok(m.warnings.some((w) => /passes "Nope"/.test(w)), 'unknown input warned');
  assert.ok(!all(m.controls).some((c) => Object.values(c.props).some((v) => v.includes('__FLOW_'))), 'no markers left');
  const steps = core.logicSteps([m]);
  assert.match(steps.join('\n'), /Add the flow "Send approval".*2 inputs \(Title: text, Amount: number\)/);
});

test('[flow] behind [confirm] runs from the dialog button', () => {
  const f = structuredClone(frame);
  f.children[4].name = "Delete [confirm: Delete this request?] [flow: Delete request]";
  const m = convert(f);
  const ok = find(m.controls, (c) => c.name.endsWith('Confirm') && c.props.OnSelect?.includes('Run'));
  assert.equal(ok.props.OnSelect, `UpdateContext({locOverlay: ""}); Back(); 'Delete request'.Run()`);
});

test('flow definitions: Power Apps V2 trigger, respond step, stable id', () => {
  const defs = core.flowDefinitions([{ flows: [{ name: "Send approval", inputs: [{ title: 'Title', type: 'string' }, { title: 'Urgent', type: 'boolean' }, { title: 'Note', type: 'string' }] }] }]);
  assert.equal(defs.length, 1);
  const d = defs[0];
  assert.equal(d.name, 'Sendapproval');
  assert.equal(d.displayName, 'Send approval');
  assert.match(d.workflowId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(d.workflowId, core.flowDefinitions([{ flows: [{ name: 'Send approval', inputs: [] }] }])[0].workflowId);
  assert.notEqual(d.workflowId, core.stableGuid('flow:other'));
  assert.deepEqual(d.connectionReferences, []);
  const j = JSON.parse(d.json);
  assert.equal(j.schemaVersion, '1.0.0.0');
  const trig = j.properties.definition.triggers.manual;
  assert.equal(trig.kind, 'PowerAppV2');
  assert.deepEqual(Object.keys(trig.inputs.schema.properties), ['text', 'boolean', 'text_1']);
  assert.deepEqual(trig.inputs.schema.required, ['text', 'boolean', 'text_1']);
  assert.equal(trig.inputs.schema.properties.boolean['x-ms-content-hint'], 'BOOLEAN');
  const respond = Object.values(j.properties.definition.actions)[0];
  assert.equal(respond.type, 'Response');
  assert.equal(respond.kind, 'PowerApp');
  assert.equal(core.flowRunFx("Bob's flow", ['a']), "'Bob''s flow'.Run(a)");
});

if (failures) {
  console.log(`\n${failures} logic test(s) failed`);
  process.exit(1);
}
console.log('logic tests passed');
