// Design check, control naming and data checklist tests on a small hand-built Figma file.
import assert from 'node:assert/strict';
import * as core from '../dist/core.mjs';
import { buildFixture } from './fixture.mjs';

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

let id = 100;
const solid = (r, g, b) => ({ type: 'SOLID', color: { r, g, b, a: 1 } });
const node = (type, name, x, y, w, h, extra = {}, children = []) => ({
  id: `5:${++id}`, name, type, absoluteBoundingBox: { x, y, width: w, height: h }, fills: [], strokes: [], effects: [], ...extra, children,
});
const text = (name, chars, x, y, w, h, extra = {}, style = {}) =>
  node('TEXT', name, x, y, w, h, {
    characters: chars, fills: [solid(0.1, 0.1, 0.1)],
    style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: 'WIDTH_AND_HEIGHT', ...style },
    ...extra,
  });
const card = (y, title, price) =>
  node('FRAME', 'Card', 20, y, 300, 60, { fills: [solid(1, 1, 1)] }, [text('Title', title, 30, y + 10, 200, 20), text('Price', price, 30, y + 34, 80, 20)]);
const btn = (name, label, x, y, extra = {}) =>
  node('FRAME', name, x, y, 120, 40, { fills: [solid(0.1, 0.4, 0.9)], cornerRadius: 6, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER', ...extra }, label ? [text('Text', label, x + 30, y + 10, 60, 20)] : []);

const screen = node('FRAME', 'Orders', 0, 0, 400, 800, { fills: [solid(0.97, 0.97, 0.97)], clipsContent: true }, [
  // a hand-placed list: three identical cards, no auto layout
  node('FRAME', 'Order list', 0, 100, 400, 240, { clipsContent: true }, [card(100, 'Coffee', '$4.50'), card(170, 'Tea', '$3.20'), card(240, 'Cake', '$5.00')]),
  // effects Power Apps cannot draw
  node('RECTANGLE', 'Glass', 20, 360, 300, 80, { fills: [solid(1, 1, 1)], effects: [{ type: 'BACKGROUND_BLUR', radius: 10 }] }),
  node('RECTANGLE', 'Inset', 20, 450, 300, 40, { fills: [solid(1, 1, 1)], effects: [{ type: 'INNER_SHADOW', radius: 4, offset: { x: 0, y: 1 }, color: { r: 0, g: 0, b: 0, a: 0.2 } }] }),
  node('RECTANGLE', 'Tint', 20, 500, 300, 40, { fills: [solid(1, 0, 0)], blendMode: 'MULTIPLY' }),
  // wide fixed-width paragraph pinned to the left: will not reflow
  text('Intro', 'Your orders from the last 30 days.', 20, 40, 260, 40, { constraints: { horizontal: 'LEFT', vertical: 'TOP' } }, { textAutoResize: 'HEIGHT' }),
  // a picture far bigger than an app needs
  node('RECTANGLE', 'Hero photo', 0, 560, 400, 120, { fills: [{ type: 'IMAGE', imageRef: 'big', scaleMode: 'FILL' }] }),
  // buttons: one named well, one generic with text, one generic and empty (an icon-less ghost)
  btn('Button / Primary', 'Checkout', 20, 700, { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }] }),
  btn('Frame 12', 'Add note', 150, 700),
  node('FRAME', 'Search field', 20, 750, 200, 36, { fills: [solid(1, 1, 1)], strokes: [solid(0.8, 0.8, 0.8)], strokeWeight: 1 }, [text('Placeholder', 'Search orders', 30, 758, 120, 20)]),
  node('FRAME', 'Remember toggle', 240, 750, 44, 24, { fills: [solid(0.1, 0.4, 0.9)], cornerRadius: 12 }, [node('ELLIPSE', 'Knob', 262, 752, 20, 20, { fills: [solid(1, 1, 1)] })]),
  text('Total', '$12.70', 300, 40, 80, 20),
]);

const ir = core.fromRest(screen);
const findings = core.designCheck({ roots: [ir], imageSizes: new Map([['big', { width: 6000, height: 4000 }]]) });
const rule = (r) => findings.find((f) => f.rule === r);

test('design check: every converter warning shows as a finding with its layer', () => {
  const plan = core.planAssets(ir, core.defaultOptions);
  const assets = core.emptyAssets();
  for (const i of plan.svgNodes) assets.nodes.set(i, 'data:image/svg+xml;base64,');
  for (const r of plan.imageRefs) assets.imageFills.set(r, 'data:image/png;base64,');
  const { result } = core.convertFrame(ir, assets, { output: 'screen' });
  assert.ok(result.warnings.length >= 3, 'warnings: ' + result.warnings.length);
  for (const w of result.warnings) {
    const generic = w.replace(/^"[^"]*": /, '').replace(/^./, (c) => c.toUpperCase());
    assert.ok(findings.some((f) => f.message === w || f.message === generic), 'no finding for: ' + w);
  }
  for (const i of result.issues) if (i.nodeId) assert.ok(findings.some((f) => f.layers.some((l) => l.id === i.nodeId)), 'no layer link for: ' + i.message);
  assert.equal(result.issues.length >= result.warnings.length, true);
});

test('design check: blur, inner shadow and blend mode point at their layers with a fix', () => {
  for (const [r, name] of [['blur', 'Glass'], ['inner-shadow', 'Inset'], ['blend-mode', 'Tint']]) {
    const f = rule(r);
    assert.ok(f, 'missing ' + r);
    assert.deepEqual(f.layers.map((l) => l.name), [name]);
    assert.ok(f.fix && f.fix.length > 10);
    assert.equal(f.severity, 'warning');
  }
});

test('design check: designer-only checks (list without auto layout, text width, huge image, names)', () => {
  assert.deepEqual(rule('list-without-auto-layout')?.layers.map((l) => l.name), ['Order list']);
  assert.match(rule('list-without-auto-layout').fix, /Shift\+A/);
  assert.deepEqual(rule('text-constraints')?.layers.map((l) => l.name), ['Intro']);
  assert.match(rule('huge-image')?.message ?? '', /6000 × 4000/);
  // a generic name with text is fine (the control is named after the text); nothing generic and empty here
  assert.equal(rule('unnamed-control'), undefined);
  // warnings sort before tips
  const sev = findings.map((f) => f.severity);
  assert.deepEqual(sev, [...sev].sort((a, b) => (a === b ? 0 : a === 'warning' ? -1 : 1)));
});

test('design check: same message on many layers is one finding', () => {
  const file = buildFixture();
  const r = core.fromRest(core.topFrames(file)[0].node, file);
  const f = core.designCheck({ roots: [r] }).find((x) => x.rule === 'font');
  assert.ok(f.layers.length > 3, 'layers ' + f.layers.length);
  assert.ok(f.layers.every((l) => l.id && l.name));
});

const { yaml, result } = core.convertFrame(ir, core.emptyAssets(), { output: 'screen' });

test('control names: role prefix, no repeated role words, generic layers named after their text', () => {
  assert.match(yaml, /- btnPrimary:/); // "Button / Primary"
  assert.match(yaml, /- btnAddNote:/); // "Frame 12" holding "Add note"
  assert.match(yaml, /- txtSearch:/); // "Search field"
  assert.match(yaml, /- tglRemember:/); // "Remember toggle"
  assert.equal(core.controlName('lbl', null, 'Order total'), 'lblOrderTotal');
  const n = (name, extra = {}) => core.fromRest(node('FRAME', name, 0, 0, 10, 10, extra));
  assert.equal(core.controlName('btn', n('btnSave')), 'btnSave');
  assert.equal(core.controlName('btn', n('Type=Primary, State=Default')), 'btnPrimaryDefault');
  assert.equal(core.controlName('con', n('SIGN IN CARD')), 'conSignInCard');
  assert.equal(core.controlName('btn', n('Button'), 'Button'), 'btnButton');
  assert.equal(core.controlName('gal', n('3 columns'), 'List'), 'gal_3Columns');
});

test('control names: the same file converts to the same names every time', () => {
  const again = core.convertFrame(core.fromRest(screen), core.emptyAssets(), { output: 'screen' }).yaml;
  const names = (y) => [...y.matchAll(/^\s*- (\w+):/gm)].map((m) => m[1]);
  assert.deepEqual(names(again), names(yaml));
  assert.equal(new Set(names(yaml).map((x) => x.toLowerCase())).size, names(yaml).length, 'names are unique');
});

test('data checklist lists every control that needs a data formula', () => {
  const items = core.checklistItems([result]);
  const open = items.filter((i) => !i.done).map((i) => `${i.control}.${i.property}`).sort();
  // the hand-placed list is not a gallery, so its prices are sample values too
  assert.deepEqual(open, ['btnAddNote.OnSelect', 'lblPrice.Text', 'lblPrice2.Text', 'lblPrice3.Text', 'lblTotal.Text', 'tglRemember.Default', 'txtSearch.Default'].sort());
  const done = items.filter((i) => i.done);
  assert.deepEqual(done.map((i) => i.control), ['btnPrimary']);
  assert.match(done[0].todo, /goes back/);
  const md = core.dataChecklist([result], 'Orders app');
  assert.match(md, /^# Data checklist for Orders app/);
  assert.match(md, /7 controls still need a data formula/);
  assert.match(md, /- \[ \] \*\*txtSearch\*\* \(Text input\) · Default:/);
  assert.match(md, /- \[x\] \*\*btnPrimary\*\*/);
});

test('data checklist: galleries name their sample columns; rows run per item', () => {
  const file = buildFixture();
  const r = core.convertFrame(core.fromRest(core.topFrames(file)[0].node, file), core.emptyAssets(), { output: 'screen' }).result;
  const items = core.checklistItems([r]);
  const gal = items.find((i) => i.kind === 'Gallery');
  assert.ok(gal, 'gallery listed');
  assert.match(gal.todo, /columns .*Label/);
  // every input and toggle in the fixture is listed
  const walk = (c, out = []) => { out.push(c); c.children.forEach((k) => walk(k, out)); return out; };
  const all = r.controls.flatMap((c) => walk(c));
  for (const c of all.filter((c) => [core.CONTROL.input, core.CONTROL.toggle, core.CONTROL.gallery, core.CONTROL.dropdown].includes(c.control)))
    assert.ok(items.some((i) => i.control === c.name), 'missing ' + c.name);
});

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
