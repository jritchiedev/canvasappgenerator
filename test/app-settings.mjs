// App details: description, tile colour, language, error handler and exit prompt reach the app file
// and App.pa.yaml, and the YAML still matches Microsoft's pa.yaml v3 schema.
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

const frame = {
  id: '1:1', name: 'Home', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [], strokes: [], effects: [],
  children: [{ id: '1:2', name: 'Bar', type: 'RECTANGLE', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 64 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 1, a: 1 } }], strokes: [], effects: [], children: [] }],
};
const screen = core.convertFrame(core.fromRest(frame), core.emptyAssets(), { output: 'screen' }).result;
const settings = { description: 'Track orders: new, shipped and late', color: '#1f6feb', locale: 'en-GB', errors: 'report', confirmExit: true };
const files = (s) => Object.fromEntries(core.msappFiles({ appName: 'Orders', screens: [screen], settings: s }).map((f) => [f.name, new TextDecoder().decode(f.data)]));

test('colour and locale checks', () => {
  assert.equal(core.hexToRgba('#1F6FEB'), 'RGBA(31,111,235,1)');
  assert.equal(core.hexToRgba('#fff'), 'RGBA(255,255,255,1)');
  assert.equal(core.hexToRgba('blue'), null);
  assert.equal(core.cleanLocale('en-GB'), 'en-GB');
  assert.equal(core.cleanLocale('zh-Hans-CN'), 'zh-Hans-CN');
  assert.equal(core.cleanLocale('english'), null);
});

test('the app file carries the description, tile colour and language', () => {
  const f = files(settings);
  assert.equal(JSON.parse(f['Properties.json']).AppDescription, settings.description);
  const pub = JSON.parse(f['Resources/PublishInfo.json']);
  assert.equal(pub.BackgroundColor, 'RGBA(31,111,235,1)');
  assert.equal(pub.UserLocale, 'en-GB');
  assert.equal(pub.AppName, 'Orders');
});

test('App.OnError reports errors and App.ConfirmExit asks before leaving', () => {
  const app = YAML.parse(files(settings)['Src/App.pa.yaml']);
  assert.ok(validate(app), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.match(app.App.Properties.OnError, /^=Trace\(/);
  assert.match(app.App.Properties.OnError, /FirstError\.Message/);
  assert.match(app.App.Properties.OnError, /Notify\(/);
  assert.equal(app.App.Properties.ConfirmExit, '=true');
  assert.equal(app.App.Properties.StartScreen, '=HomeScreen');
});

test('without settings the app file is as before', () => {
  const f = files(undefined);
  const app = YAML.parse(f['Src/App.pa.yaml']);
  assert.equal(app.App.Properties.OnError, undefined);
  assert.equal(app.App.Properties.ConfirmExit, undefined);
  assert.equal(JSON.parse(f['Properties.json']).AppDescription, '');
  assert.equal(JSON.parse(f['Resources/PublishInfo.json']).BackgroundColor, 'RGBA(0,176,240,1)');
});

test('a bad colour or language is ignored, not written', () => {
  const pub = JSON.parse(files({ color: 'blue', locale: 'english' })['Resources/PublishInfo.json']);
  assert.equal(pub.BackgroundColor, 'RGBA(0,176,240,1)');
  assert.equal(pub.UserLocale, 'en-US');
});

test('App.pa.yaml for pasting holds the settings, with or without formulas', () => {
  const props = core.appSettingsProps(settings);
  const alone = YAML.parse(core.appYaml('', props));
  assert.ok(validate(alone), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.equal(alone.App.Properties.Formulas, undefined);
  assert.match(alone.App.Properties.OnError, /^=Trace\(/);
  const withF = YAML.parse(core.appYaml('ColorPrimary = RGBA(1, 2, 3, 1);', props));
  assert.ok(validate(withF), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.match(withF.App.Properties.Formulas, /^=ColorPrimary/);
  assert.equal(withF.App.Properties.ConfirmExit, '=true');
  assert.equal(core.appSettingsSteps(settings).length, 3);
});

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\napp settings passed');
