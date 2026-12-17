// Phase 6, part 3: column and pie charts read back from their drawings.
//   node test/phase6-charts.mjs [--samples]   (--samples rewrites samples/Phase6Charts.msapp)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildPhase6ChartFixture } from './fixture-phase6.mjs';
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

const file = buildPhase6ChartFixture();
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
  return { ...r, all, plan, byLayer: (id) => all.filter((c) => r.result.sources[c.name] === id) };
}
const classic = convert();
const modern = convert({ controlSet: 'modern' });
const chartIn = (r, id) => {
  const g = r.byLayer(id)[0];
  assert.ok(g, `nothing made from ${id}`);
  const c = [g, ...g.children].find((k) => /^(BarChart|PieChart)@/.test(k.control));
  assert.ok(c, `no chart in ${id}`);
  return { g, c };
};

test('YAML is valid against the pa.yaml schema (classic, modern)', () => {
  for (const r of [classic, modern]) assert.ok(validate(YAML.parse(r.yaml)), JSON.stringify(validate.errors?.slice(0, 3)));
});

test('column chart: categories and the numbers over the bars', () => {
  const { g, c } = chartIn(classic, '41:1');
  assert.equal(c.control, 'BarChart@2.4.0');
  assert.equal(c.props.Items, 'Table({Label: "Jan", Value: 12}, {Label: "Feb", Value: 18}, {Label: "Mar", Value: 24}, {Label: "Apr", Value: 15}, {Label: "May", Value: 28})');
  assert.equal(c.props['Items.Labels'], 'Label');
  assert.equal(c.props['Items.Series1'], 'Value');
  assert.equal(c.props.ItemColorSet, `[${Array(5).fill('RGBA(37, 99, 235, 1)').join(', ')}]`);
  assert.equal(c.props.Markers, 'true');
  assert.equal(c.props.AccessibleLabel, '"Revenue"');
  assert.ok(g.children.some((k) => k.control.startsWith('Label@') && k.props.Text === '"Revenue"'), 'title kept');
  assert.ok(!('Fill' in c.props) && !('FontWeight' in c.props), 'BarChart has no Fill or FontWeight in Studio');
});

test('column chart: values read from the y axis', () => {
  const { c } = chartIn(classic, '42:1');
  assert.equal(c.props.Items, 'Table({Label: "Jan", Value: 50}, {Label: "Feb", Value: 100}, {Label: "Mar", Value: 25}, {Label: "Apr", Value: 75}, {Label: "May", Value: 100})');
  assert.equal(c.props.Markers, 'false');
});

test('pie chart: slices from the legend, legend and title stay as drawn', () => {
  const pie = classic.byLayer('43:3')[0];
  assert.equal(pie.control, 'PieChart@2.3.0');
  assert.equal(pie.props.Items, 'Table({Label: "Direct", Value: 45}, {Label: "Search", Value: 35}, {Label: "Social", Value: 20})');
  assert.equal(pie.props['Items.Series'], 'Value');
  assert.equal(pie.props.ItemColorSet, '[RGBA(37, 99, 235, 1), RGBA(245, 158, 11, 1), RGBA(16, 185, 129, 1)]');
  assert.equal(pie.props.ShowLabels, 'false');
  assert.ok(!('AccessibleLabel' in pie.props), 'PieChart has no AccessibleLabel in Studio');
  assert.ok(classic.byLayer('43:8').length, 'legend kept');
  assert.ok(![...classic.plan.svgNodes].includes('43:3'), 'the pie is not exported as a picture');
});

test('a line chart stays a drawing', () => {
  assert.ok(!classic.all.some((c) => classic.result.sources[c.name] === '44:1' && /Chart@/.test(c.control)));
  assert.ok(!/LineChart@/.test(classic.yaml));
});

test('charts are the same in modern mode', () => {
  assert.equal(chartIn(modern, '41:1').c.control, 'BarChart@2.4.0');
  assert.equal(modern.byLayer('43:3')[0].control, 'PieChart@2.3.0');
});

test('a row of equal tiles is not a chart', () => {
  const f = buildPhase6ChartFixture();
  const frame = f.document.children[0].children[0];
  for (const n of frame.children[0].children) if (n.type === 'RECTANGLE') n.absoluteBoundingBox.height = 40, n.absoluteBoundingBox.y = 180;
  const ir2 = core.fromRest(core.topFrames(f)[0].node, f);
  assert.ok(core.readColumnChart(ir2.children[0]) == null);
});

test('whole app file validates', () => {
  const files = core.msappFiles({ appName: 'Charts', screens: [classic.result], ids: { app: 'a', file: 'f' }, now: new Date(Date.UTC(2026, 0, 1)) });
  const text = (n) => new TextDecoder().decode(files.find((f) => f.name === n).data);
  for (const n of files.map((f) => f.name).filter((x) => x.startsWith('Src/') && x.endsWith('.pa.yaml'))) assert.ok(validate(YAML.parse(text(n))), n);
});

if (process.argv.includes('--samples')) {
  writeFileSync(join(here, '..', 'samples', 'Phase6Charts.msapp'), core.buildMsapp({ appName: 'Phase6Charts', screens: [classic.result] }));
  console.log('wrote samples/Phase6Charts.msapp');
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nphase 6 charts passed');
