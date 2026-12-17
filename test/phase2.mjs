// Components, interaction states, selected tabs, overlays and interactive components.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildPhase2Fixture } from './fixture-phase2.mjs';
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

const file = buildPhase2Fixture();
const frames = core.topFrames(file).filter((f) => f.page === 'Screens');
const irs = frames.map((f) => core.fromRest(f.node, file));
const ctx = core.contextFromRest(file, irs);
const assets = core.emptyAssets();
for (const ir of [...irs, ...core.contextAssetRoots(ctx)]) {
  const plan = core.planAssets(ir, core.defaultOptions);
  // A distinct picture per icon color, so swapped icons are told apart.
  for (const id of plan.svgNodes) assets.nodes.set(id, `data:image/svg+xml;base64,${Buffer.from(id).toString('base64')}`);
}

function convertAll(extra = {}) {
  const o = { ...core.defaultOptions, output: 'screen', context: core.contextFromRest(file, irs), ...extra };
  o.screenNames = core.planScreenNames(frames.map((f) => ({ id: f.id, name: f.name })));
  const used = new Set();
  const results = irs.map((ir) => core.convertFrame(ir, assets, o, used).result);
  return { results, yaml: core.screensYaml(results) };
}

const { results, yaml } = convertAll();
const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'phase2.pa.yaml'), yaml);
const doc = YAML.parse(yaml);

test('context finds the overlay frame and the component sets', () => {
  assert.ok(ctx.overlays.has('60:1'));
  assert.equal(ctx.overlays.get('60:1').overlay.position, 'CENTER');
  assert.equal(ctx.variantSets.get('50:0').length, 4);
  assert.equal(ctx.instances.get('20:1').length, 4, 'order cards across both screens');
});

test('YAML with ComponentDefinitions matches the pa.yaml v3 schema', () => {
  assert.ok(validate(doc), JSON.stringify(validate.errors?.slice(0, 5), null, 1));
});

test('a component used on two screens becomes one definition with input properties', () => {
  const defs = Object.keys(doc.ComponentDefinitions);
  assert.ok(defs.includes('cmpOrderCard'), defs.join(','));
  const def = doc.ComponentDefinitions.cmpOrderCard;
  assert.equal(def.DefinitionType, 'CanvasComponent');
  assert.equal(def.AccessAppScope, true);
  assert.deepEqual(Object.keys(def.CustomProperties).sort(), ['Status', 'StatusColor', 'StatusIconImage', 'Title']);
  assert.equal(def.CustomProperties.Title.DataType, 'Text');
  assert.equal(def.CustomProperties.StatusColor.DataType, 'Color');
  assert.equal(def.CustomProperties.StatusIconImage.DataType, 'Image');
  assert.match(yaml, /Text: =cmpOrderCard\.Title/);
  assert.match(yaml, /Color: =cmpOrderCard\.StatusColor/);
  // Both screens use it, the definition is written once.
  assert.equal((yaml.match(/^  cmpOrderCard:$/gm) ?? []).length, 1);
  const instances = [...yaml.matchAll(/ComponentName: cmpOrderCard/g)];
  assert.equal(instances.length, 4);
  assert.match(yaml, /Title: ="Order 1002"/);
  assert.match(yaml, /Status: ="Late"/);
  // Studio leaves instances blank when an input is missing, so every instance sets every input.
  for (const name of ['OrderCard_1', 'OrderCard_3']) {
    const block = yaml.slice(yaml.indexOf(`- ${name}:`)).split(/\n      - /)[0];
    for (const prop of ['Title', 'Status', 'StatusColor', 'StatusIconImage']) assert.match(block, new RegExp(`\\b${prop}: `), `${name} ${prop}`);
  }
  assert.match(yaml, /Title: ="Order 1001"/);
  assert.equal(results[1].components.map((d) => d.name).join(), 'cmpOrderCard');
});

test('tabs: one selected variant becomes a variable that each tab click sets', () => {
  assert.ok(doc.ComponentDefinitions.cmpTab, 'tab component');
  assert.equal(doc.ComponentDefinitions.cmpTab.CustomProperties.Variant.DataType, 'Text');
  assert.match(yaml, /Variant: =If\(Coalesce\(locSelTabs, "Overview"\) = "Details", "Selected", "Default"\)/);
  assert.match(yaml, /UpdateContext\(\{locSelTabs: "History"\}\)/);
  assert.match(yaml, /Visible: =cmpTab\.Variant = "Selected"/);
  assert.match(yaml, /Label: ="History"/);
  assert.match(yaml, /Label: ="Overview"/);
});

test('button states: hover, pressed and disabled colors from the State variants', () => {
  assert.match(yaml, /HoverFill: =RGBA\(29, 78, 216, 1\)/);
  assert.match(yaml, /PressedFill: =RGBA\(30, 64, 175, 1\)/);
  assert.match(yaml, /PressedColor: =RGBA\(224, 231, 255, 1\)/);
  assert.match(yaml, /DisabledFill: =RGBA\(229, 231, 235, 1\)/);
  // The disabled instance rests on the Default look and is disabled.
  const archive = yaml.slice(yaml.indexOf('- btnArchive:'));
  assert.match(archive, /DisplayMode: =DisplayMode\.Disabled/);
  assert.match(archive.slice(0, 1500), /\n\s+Fill: =RGBA\(37, 99, 235, 1\)/);
});

test('overlay: the click opens a centered modal with a backdrop that closes it', () => {
  assert.match(yaml, /OnSelect: \|-\n\s+=UpdateContext\(\{locOverlay: "ovlConfirmDialog"\}\)/);
  assert.match(yaml, /- ovlConfirmDialog:/);
  assert.match(yaml, /Visible: =locOverlay = "ovlConfirmDialog"/);
  assert.match(yaml, /Fill: =RGBA\(0, 0, 0, 0\.4\)/);
  assert.match(yaml, /X: =\(Parent\.Width - 400\) \/ 2/);
  assert.match(yaml, /Y: =\(Parent\.Height - 200\) \/ 2/);
  const closes = [...yaml.matchAll(/=UpdateContext\(\{locOverlay: ""\}\)/g)].length;
  assert.ok(closes >= 3, `backdrop, Cancel and OnVisible close it (${closes})`);
  const screen = doc.Screens.OrdersScreen;
  const last = Object.keys(screen.Children[screen.Children.length - 1])[0];
  assert.equal(last, 'ovlConfirmDialog', 'overlay sits on top');
});

test('accordion: the click switches variants and the height follows', () => {
  assert.ok(doc.ComponentDefinitions.cmpAccordion);
  assert.match(yaml, /Variant: =Coalesce\(locFaqVariant, "Collapsed"\)/);
  assert.match(yaml, /Switch\(Coalesce\(locFaqVariant, "Collapsed"\), "Collapsed", "Expanded", "Expanded", "Collapsed", Coalesce\(locFaqVariant, "Collapsed"\)\)/);
  assert.match(yaml, /Height: =Switch\(Coalesce\(locFaqVariant, "Collapsed"\), "Collapsed", 48, "Expanded", 160, 48\)/);
  assert.match(yaml, /Text: ="Refunds go back to the card used, within 5 days."/);
});

test('radio group, slider, rating and combo box become native controls', () => {
  assert.match(yaml, /Control: Classic\/Radio@/);
  assert.match(yaml, /Items: \|-\n\s+=\["Standard delivery", "Express delivery"\]/);
  assert.match(yaml, /Default: ="Express delivery"/);
  assert.match(yaml, /Layout: =Layout\.Vertical/);
  assert.match(yaml, /Control: Classic\/Slider@/);
  assert.match(yaml, /Default: =25\n/);
  assert.match(yaml, /ValueFill: =RGBA\(37, 99, 235, 1\)/);
  assert.match(yaml, /Control: Rating@/);
  assert.match(yaml, /Max: =5\n/);
  assert.match(yaml, /Default: =3\n/);
  assert.match(yaml, /Control: Classic\/ComboBox@2\.4\.0/);
  assert.match(yaml, /SearchItems: \|-\n\s+=Search\(\["Find people"\], Self\.SearchText, Value\)/);
  assert.match(yaml, /DisplayFields: \|-\n\s+=\["Value"\]/);
  assert.match(yaml, /InputTextPlaceholder: ="Find people"/);
});

test('components off: instances are drawn with plain controls', () => {
  const off = convertAll({ components: 'off' });
  assert.doesNotMatch(off.yaml, /CanvasComponent|ComponentDefinitions/);
  assert.ok(validate(YAML.parse(off.yaml)));
});

test('modern controls option: Fluent controls, classic click layers stay', () => {
  const m = convertAll({ controlSet: 'modern' });
  assert.ok(validate(YAML.parse(m.yaml)), JSON.stringify(validate.errors?.slice(0, 3)));
  for (const t of ['ModernRadio@1.0.2', 'ModernSlider@1.0.2', 'ModernRating@1.1.0', 'ModernCombobox@1.1.3', 'ModernButton@1.0.0'])
    assert.match(m.yaml, new RegExp(`Control: ${t}`), t);
  assert.doesNotMatch(m.yaml, /Control: (Classic\/(Radio|Slider|ComboBox|TextInput|Toggle|CheckBox|DropDown|DatePicker)|Rating)@/);
  // The Delete button keeps its blue as the palette colour; hover/pressed come from the theme.
  const del = m.yaml.slice(m.yaml.indexOf('- btnDelete:')).split(/\n      - /)[0];
  assert.match(del, /Control: ModernButton@1\.0\.0/);
  assert.match(del, /Appearance: =ButtonAppearance\.Primary/);
  assert.match(del, /BasePaletteColor: =RGBA\(37, 99, 235, 1\)/);
  assert.doesNotMatch(del, /HoverFill|PressedFill|\bFill:/);
  // Transparent click layers (tabs, backdrop) stay classic buttons.
  assert.match(m.yaml, /- btnConfirmDialogBackdrop:\n\s+Control: Classic\/Button@2\.2\.0/);
  assert.match(m.yaml, /LayoutDirection: =LayoutDirection\.Horizontal/);
  // Property names and enums as Studio lists them for the modern controls.
  assert.match(m.yaml, /ItemDisplayText: =ThisItem\.Value\n/);
  assert.doesNotMatch(m.yaml, /Layout: =Layout\./);
  // Fluent radio items need about 40 px each; classic point sizes become pixels.
  const radio = m.yaml.slice(m.yaml.indexOf('Control: ModernRadio')).split(/\n\s+- /)[0];
  assert.match(radio, /Height: =96\n/);
  assert.match(radio, /AccessibleLabel: =/);
  assert.match(del, /AccessibleLabel: ="Delete"/);
  assert.match(radio, /\n\s+Size: =14\n/);
  // Component definitions are modernized too.
  assert.ok(m.results.some((r) => (r.components ?? []).length));

  // Inputs, toggles and the rest from the main fixture.
  const f1 = JSON.parse(readFileSync(join(here, 'fixture.json'), 'utf8'));
  const o = { ...core.defaultOptions, output: 'screen', controlSet: 'modern' };
  const y1 = core.topFrames(f1).map((f) => core.convertFrame(core.fromRest(f.node, f1), core.emptyAssets(), o, new Set()).yaml).join('\n');
  assert.match(y1, /Control: ModernTextInput@1\.1\.4/);
  assert.match(y1, /Placeholder: =/);
  assert.match(y1, /Type: =TextInputType\.Password/);
  assert.match(y1, /Control: ModernToggle@1\.0\.1/);
  // Classic click layers keep their focus ring; the modern inputs drop classic-only props.
  assert.doesNotMatch(y1, /HintText|TrueFill|ShowLabel|TabIndex: =0\n\s+Type:/);
  assert.doesNotMatch(y1, /Checked:/);
  // A Figma font that isn't a Power Apps font is left to the Fluent theme on modern controls.
  const ti = y1.slice(y1.indexOf('Control: ModernTextInput')).split(/\n\s+- /)[0];
  assert.doesNotMatch(ti, /Font: ="/);
});

test('container output: no component definitions, popups travel inside the container', () => {
  const o = { ...core.defaultOptions, output: 'container', context: core.contextFromRest(file, irs) };
  const { yaml: y } = core.convertFrame(irs[0], assets, o, new Set());
  assert.doesNotMatch(y, /CanvasComponent|ComponentDefinitions/);
  assert.match(y, /- ovlConfirmDialog:/);
  const parsed = YAML.parse(`Screens:\n  Test:\n    Children:\n${y.split('\n').filter((l) => !l.startsWith('#')).map((l) => '      ' + l).join('\n')}`);
  assert.ok(validate(parsed), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('whole app file: components in Src/Components and the editor order', () => {
  const files = core.msappFiles({ appName: 'Phase 2', screens: results, ids: { app: 'a', file: 'f' }, now: new Date(Date.UTC(2026, 0, 1)) });
  const names = files.map((f) => f.name);
  const text = (n) => new TextDecoder().decode(files.find((f) => f.name === n).data);
  for (const d of ['cmpOrderCard', 'cmpTab', 'cmpAccordion']) assert.ok(names.includes(`Src/Components/${d}.pa.yaml`), d);
  assert.match(text('Src/_EditorState.pa.yaml'), /ComponentDefinitionsOrder:\n(\s+- cmp\w+\n)+/);
  assert.doesNotMatch(text('Src/OrdersScreen.pa.yaml'), /ComponentDefinitions/);
  for (const n of names.filter((x) => x.startsWith('Src/') && x.endsWith('.pa.yaml'))) assert.ok(validate(YAML.parse(text(n))), n + JSON.stringify(validate.errors?.slice(0, 3)));
});

test('without a context (old callers) a single frame still converts', () => {
  const { yaml: y, result } = core.convertFrame(irs[0], assets, { output: 'screen' }, new Set());
  assert.ok(validate(YAML.parse(y)));
  assert.match(y, /ComponentName: cmpOrderCard/);
  assert.ok(result.warnings.some((w) => /opens an overlay \("Confirm dialog"\)|opens an overlay/.test(w)), result.warnings.join('\n'));
});

test('a reused component keeps each instance\'s text size (kits reuse one label for titles and body)', () => {
  const f2 = JSON.parse(JSON.stringify(file));
  const walk = (n) => { if (n.id === 'I30:2;21:2') n.style.fontSize = 24; (n.children ?? []).forEach(walk); };
  walk(f2.document);
  const fr2 = core.topFrames(f2).filter((f) => f.page === 'Screens');
  const irs2 = fr2.map((f) => core.fromRest(f.node, f2));
  const o = { ...core.defaultOptions, output: 'screen', context: core.contextFromRest(f2, irs2) };
  const r = core.convertFrame(irs2[0], assets, o, new Set());
  const def = r.result.components.find((d) => d.name === 'cmpOrderCard');
  const size = def.customProps.find((p) => p.dataType === 'Number' && /Size$/.test(p.name));
  assert.ok(size, def.customProps.map((p) => p.name).join(', '));
  assert.match(r.yaml, new RegExp(`Size: =cmpOrderCard\\.${size.name}`));
  assert.match(r.yaml, new RegExp(`${size.name}: =18\\b`));
  assert.ok(validate(YAML.parse(r.yaml)), JSON.stringify(validate.errors?.slice(0, 3)));
  // unchanged sizes add no property
  const plain = results[0].components.find((d) => d.name === 'cmpOrderCard');
  assert.ok(!plain.customProps.some((p) => p.dataType === 'Number'));
});

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nphase 2 passed');
