// Phase 6, part 2: media and capture controls (camera, barcode reader, pen input, add picture,
// attachments, audio, video, microphone, PDF viewer, map, address input), classic and modern.
//   node test/phase6-media.mjs [--samples]   (--samples rewrites samples/Phase6Media.msapp and Phase6MediaModern.msapp)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildPhase6MediaFixture } from './fixture-phase6.mjs';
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

const file = buildPhase6MediaFixture();
const ir = core.fromRest(core.topFrames(file)[0].node, file);

function convert(extra = {}) {
  const o = { ...core.defaultOptions, output: 'screen', ...extra };
  const assets = core.emptyAssets();
  const plan = core.planAssets(ir, o);
  for (const id of plan.svgNodes) assets.nodes.set(id, `data:image/svg+xml;base64,${Buffer.from(id).toString('base64')}`);
  const r = core.convertFrame(ir, assets, o, new Set());
  const all = [];
  const walk = (cs) => cs.forEach((c) => { all.push(c); walk(c.children); });
  walk(r.result.controls);
  const byLayer = (id) => all.filter((c) => r.result.sources[c.name] === id);
  return { ...r, all, byLayer, plan };
}

const classic = convert();
const modern = convert({ controlSet: 'modern' });
const one = (r, id) => {
  const cs = r.byLayer(id);
  assert.ok(cs.length, `nothing made from ${id}`);
  return cs[0];
};

test('YAML is valid against the pa.yaml schema (classic, modern)', () => {
  for (const r of [classic, modern]) assert.ok(validate(YAML.parse(r.yaml)), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('each named layer becomes its control', () => {
  const want = {
    '11:1': 'Camera@2.4.0', '12:1': 'BarcodeReader@1.0.25', '13:1': 'PenInput@2.3.0', '16:1': 'Audio@2.3.1',
    '17:1': 'Video@2.4.2', '18:1': 'Microphone@2.2.0', '19:1': 'PDFViewer@2.5.0', '20:1': 'Map@1.8.27', '21:1': 'AddressInput@1.3.21',
  };
  for (const [id, control] of Object.entries(want)) {
    assert.equal(one(classic, id).control, control, id);
    assert.equal(one(modern, id).control, control, id);
    assert.equal(one(classic, id).children.length, 0, id);
  }
});

test('nothing inside a media control is exported as a picture', () => {
  for (const id of ['14:2', '17:2']) assert.ok(![...classic.plan.svgNodes].includes(id), id);
});

test('only properties Studio accepts', () => {
  // From pasting each control into Studio (December 2026): these were rejected with PA2108.
  const rejected = {
    BarcodeReader: ['AccessibleLabel', 'Fill', 'Color', 'Size', 'RadiusTopLeft', 'Align', 'HoverFill'],
    PenInput: ['TabIndex', 'RadiusTopLeft'],
    AddMedia: ['PaddingLeft', 'RadiusTopLeft'],
    Audio: ['RadiusTopLeft'], Video: ['RadiusTopLeft'], Microphone: ['RadiusTopLeft', 'Size'],
    PDFViewer: ['AccessibleLabel', 'TabIndex'],
    Map: ['AccessibleLabel', 'Fill', 'ShowCurrentLocation', 'RadiusTopLeft'],
    AddressInput: ['AccessibleLabel', 'Fill', 'Color', 'Size', 'RadiusTopLeft'],
    ModernAttachments: ['Color', 'Size', 'Text', 'TabIndex'],
  };
  for (const r of [classic, modern]) {
    for (const c of r.all) {
      const bad = rejected[c.control.split('@')[0]] ?? [];
      for (const k of bad) assert.ok(!(k in c.props), `${c.name} (${c.control}) has ${k}`);
    }
  }
});

test('barcode reader keeps the button words and shape', () => {
  const b = one(classic, '12:1');
  assert.equal(b.props.Text, '"Scan barcode"');
  assert.equal(b.props.BorderRadius, '20');
  assert.equal(b.props.FontWeight, 'FontWeight.Semibold');
});

test('pen input draws in the hint colour on the design background', () => {
  const p = one(classic, '13:1');
  assert.equal(p.props.Fill, 'RGBA(255, 255, 255, 1)');
  assert.equal(p.props.Color, 'RGBA(31, 41, 55, 1)');
  assert.equal(p.props.BorderStyle, 'BorderStyle.Dashed');
  assert.ok(p.props.AccessibleLabel);
});

test('add picture: a picture under a see-through Add picture button', () => {
  const g = one(classic, '14:1');
  assert.equal(g.control, 'GroupContainer@1.5.0');
  const [img, btn] = g.children;
  assert.equal(img.control, 'Image@2.2.3');
  assert.equal(btn.control, 'AddMedia@2.2.1');
  assert.equal(img.props.Image, `${btn.name}.Media`);
  assert.equal(btn.props.Text, '"Add photo"');
  assert.equal(btn.props.Fill, 'RGBA(0, 0, 0, 0)');
  assert.equal(g.props.RadiusTopLeft, '60');
});

test('attachments: the drawing in classic, the Fluent control in modern', () => {
  const c = one(classic, '15:1');
  assert.equal(c.control, 'GroupContainer@1.5.0');
  assert.ok(c.children.length > 0);
  const m = one(modern, '15:1');
  assert.equal(m.control, 'ModernAttachments@1.5.0');
  assert.equal(m.props.DropZoneText, '"Drop files here or browse"');
  assert.equal(m.children.length, 0);
});

test('address input shows the placeholder', () => {
  const a = one(classic, '21:1');
  assert.equal(a.props.HintText, '"Start typing an address"');
  assert.equal(a.props.BorderRadius, '4');
});

test('a card about a video stays a card', () => {
  const c = one(classic, '22:1');
  assert.equal(c.control, 'GroupContainer@1.5.0');
});

test('tags force the control on a plain box', () => {
  const f = buildPhase6MediaFixture();
  const frame = f.document.children[0].children[0];
  frame.children.push({ id: '30:1', name: 'Branch locations [map]', type: 'RECTANGLE', absoluteBoundingBox: { x: 0, y: 440, width: 200, height: 100 }, fills: [], strokes: [], effects: [], children: [] });
  const ir2 = core.fromRest(core.topFrames(f)[0].node, f);
  const r = core.convertFrame(ir2, core.emptyAssets(), { ...core.defaultOptions, output: 'screen' }, new Set());
  assert.match(r.yaml, /Map@1\.8\.27/);
  assert.equal((r.yaml.match(/Map@1\.8\.27/g) ?? []).length, 2);
});

test('whole app file validates', () => {
  for (const r of [classic, modern]) {
    const files = core.msappFiles({ appName: 'Phase 6 media', screens: [r.result], ids: { app: 'a', file: 'f' }, now: new Date(Date.UTC(2026, 0, 1)) });
    const text = (n) => new TextDecoder().decode(files.find((f) => f.name === n).data);
    for (const n of files.map((f) => f.name).filter((x) => x.startsWith('Src/') && x.endsWith('.pa.yaml'))) assert.ok(validate(YAML.parse(text(n))), n);
  }
});

if (process.argv.includes('--samples')) {
  for (const [name, r] of [['Phase6Media', classic], ['Phase6MediaModern', modern]]) {
    writeFileSync(join(here, '..', 'samples', `${name}.msapp`), core.buildMsapp({ appName: name, screens: [r.result] }));
    console.log('wrote samples/' + name + '.msapp');
  }
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nphase 6 media passed');
