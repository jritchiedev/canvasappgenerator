// End-to-end test: fixture REST JSON -> IR -> Power Apps YAML, then parse and validate
// against Microsoft's pa.yaml v3 schema.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import YAML from 'yaml';
import Ajv from 'ajv';
import { buildFixture } from './fixture.mjs';
import * as core from '../dist/core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = YAML.parse(readFileSync(join(here, 'schema/pa.schema.yaml'), 'utf8'));
// One pattern in Microsoft's schema (PCF control ids) has an unbalanced ')'; treat it as match-all.
const safeRegExp = (str, flags) => { try { return new RegExp(str, flags); } catch { return /[\s\S]*/; } };
safeRegExp.code = 'new RegExp';
const ajv = new Ajv({ allErrors: true, strict: false, code: { regExp: safeRegExp } });
const validate = ajv.compile(schema);

const file = buildFixture();
const frame = core.topFrames(file)[0];
const ir = core.fromRest(frame.node, { ...file, frameNames: file.frameNames });
const variables = core.buildVariables(file.variables);
const plan = core.planAssets(ir, { ...core.defaultOptions });
const assets = core.emptyAssets();
for (const id of plan.svgNodes) assets.nodes.set(id, 'data:image/svg+xml;base64,PHN2Zy8+');
for (const ref of plan.imageRefs) assets.imageFills.set(ref, 'data:image/png;base64,iVBORw0KGgo=');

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

const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });

for (const output of ['screen', 'container']) {
  const { yaml, result } = core.convertFrame(ir, assets, { output, variables });
  writeFileSync(join(outDir, `${output}.pa.yaml`), yaml);
  const doc = YAML.parse(output === 'screen' ? yaml : `Screens:\n  Test:\n    Children:\n${yaml.split('\n').filter((l) => !l.startsWith('#')).map((l) => '      ' + l).join('\n')}`);

  test(`${output}: YAML parses and matches pa.yaml v3 schema`, () => {
    const ok = validate(doc);
    assert.ok(ok, JSON.stringify(validate.errors?.slice(0, 5), null, 1));
  });

  test(`${output}: every formula starts with =`, () => {
    const walk = (c) => {
      const [name, body] = Object.entries(c)[0];
      for (const [k, v] of Object.entries(body.Properties ?? {})) assert.ok(String(v).startsWith('='), `${name}.${k} = ${v}`);
      (body.Children ?? []).forEach(walk);
    };
    Object.values(doc.Screens).forEach((s) => (s.Children ?? []).forEach(walk));
  });

  test(`${output}: control names are unique`, () => {
    const names = [...yaml.matchAll(/^\s*- (\w+):$/gm)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, names.join(','));
  });

  if (output === 'screen') {
    console.log('      stats', JSON.stringify(result.stats));
    console.log('      warnings', result.warnings.length);
  }
}

const { yaml } = core.convertFrame(ir, assets, { output: 'screen', variables });
writeFileSync(join(outDir, 'AppFormulas.txt'), variables.formulas);
writeFileSync(join(outDir, 'App.pa.yaml'), core.appYaml(variables.formulas));
const find = (re) => assert.match(yaml, re);
test('header keeps auto layout with space between', () => {
  find(/LayoutJustifyContent: =LayoutJustifyContent.SpaceBetween/);
  find(/LayoutDirection: =LayoutDirection.Horizontal/);
});
test('nav items become a gallery with a Table of labels', () => {
  find(/Control: Gallery@2.15.0\n\s+Variant: Vertical/);
  find(/Label: "Dashboard"/);
  find(/TemplateSize: =44/);
  find(/Text: =ThisItem.Label/);
});
test('primary button becomes a Classic/Button', () => {
  find(/- btnPrimary:\n\s+Control: Classic\/Button@2.2.0/);
  find(/Text: ="Sign in"/);
  find(/Fill: =RGBA\(37, 99, 235, 1\)/);
});
test('inputs become text inputs with hint text, password mode and icon overlay', () => {
  find(/HintText: ="you@contoso.com"/);
  find(/Mode: =TextMode.Password/);
  find(/- icoEye:/);
});
test('toggle, divider, image fill, icon, rich text', () => {
  find(/Control: Classic\/Toggle@2.1.0/);
  find(/- linDivider:\n\s+Control: Rectangle@2.3.0/);
  find(/Image: \|-\n\s+="data:image\/png;base64/);
  find(/- icoLogo:/);
  find(/Control: HtmlViewer@2.1.0/);
  find(/- tglRemember:[\s\S]*?Default: =true/); // knob drawn on the right
  find(/Segoe UI,sans-serif/); // font fallback in HTML text
  find(/margin:0 0 -8px 0;height:20px;overflow:hidden/); // no scrollbar in HTML text
});
test('font sizes convert px to pt', () => {
  find(/Size: =18\n/); // 24px title
  find(/Size: =10.5\n/); // 14px body
});
test('card keeps radius, border and shadow', () => {
  find(/- conSignInCard:[\s\S]*?DropShadow: =DropShadow.Regular[\s\S]*?RadiusTopLeft: =RadiusLg/);
});

test('App.Formulas from variables, with modes and aliases', () => {
  const f = variables.formulas;
  assert.match(f, /^Blue600 = RGBA\(37, 99, 235, 1\); \/\/ fig:V:blue600$/m);
  assert.match(f, /^ThemeMode = Coalesce\(gblThemeMode, "Light"\);$/m);
  assert.match(f, /^ColorPrimary = Switch\(ThemeMode, "Dark", RGBA\(59, 130, 246, 1\), Blue600\); \/\/ fig:/m);
  assert.match(f, /^SpaceMd = 16; \/\/ fig:/m);
  assert.match(f, /^CopyWelcomeTitle = "Welcome back"; \/\/ fig:/m);
  assert.match(f, /^WidthToken = 1366; \/\/ fig:/m);
  const app = YAML.parse(core.appYaml(f));
  assert.ok(validate(app), JSON.stringify(validate.errors?.slice(0, 3)));
});
test('bound properties reference the named formulas', () => {
  find(/- btnPrimary:[\s\S]*?Fill: =ColorPrimary/);
  find(/- conSignInCard:[\s\S]*?Fill: =ColorSurface[\s\S]*?RadiusTopLeft: =RadiusLg/);
  find(/- conSidebar:[\s\S]*?PaddingLeft: =SpaceMd/);
  find(/- lblTitle:[\s\S]*?Color: =ColorText[\s\S]*?Text: =CopyWelcomeTitle/);
});
test('prototype links become OnSelect', () => {
  find(/OnSelect: =Navigate\(DashboardScreen, ScreenTransition.None\)/);
  find(/OnSelect: =Launch\("https:\/\/support.contoso.com"\)|OnSelect: \|-\n\s+=Launch\("https:\/\/support.contoso.com"\)/);
  find(/OnSelect: =Back\(\)/);
});
test('hug text in a space-between row fills the free space', () => {
  const box = (x, y, w, h) => ({ x, y, width: w, height: h });
  const txt = (id, name, chars, x) => ({ id, name, type: 'TEXT', visible: true, characters: chars, absoluteBoundingBox: box(x, 10, 91, 22), fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], style: { fontFamily: 'Inter', fontWeight: 600, fontSize: 18, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT' }, layoutSizingHorizontal: 'HUG' });
  const row = { id: 'r1', name: 'Row', type: 'FRAME', visible: true, absoluteBoundingBox: box(0, 0, 200, 40), layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', itemSpacing: 5, fills: [],
    children: [txt('t1', 'Name', 'Panhandle', 0), { id: 'c1', name: 'Chevron', type: 'RECTANGLE', visible: true, absoluteBoundingBox: box(185, 12, 15, 15), fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }] }, ] };
  const { yaml } = core.convertFrame(core.fromRest(row), core.emptyAssets(), { output: 'container' });
  assert.match(yaml, /- lblName:[\s\S]*?FillPortions: =1/);
  const row2 = { ...row, children: [row.children[1], txt('t2', 'Price', '$120', 100)] };
  const y2 = core.convertFrame(core.fromRest(row2), core.emptyAssets(), { output: 'container' }).yaml;
  assert.match(y2, /- lblPrice:[\s\S]*?Align: =Align.Right[\s\S]*?FillPortions: =1/);
});
test('text with Figma line breaks (U+2028), CR and ": " stays valid YAML for Studio (YAML 1.1)', () => {
  const box = (x, y, w, h) => ({ x, y, width: w, height: h });
  const chars = "What\u2028s new: faster sync\u2029Fixed: login\r\nTabs\tok\u0085# done {x}";
  const t = { id: 't1', name: 'Release notes', type: 'TEXT', visible: true, characters: chars, absoluteBoundingBox: box(0, 0, 300, 80), fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: 'HEIGHT' } };
  const frame = { id: 'f1', name: 'Whats New', type: 'FRAME', visible: true, absoluteBoundingBox: box(0, 0, 400, 300), fills: [], children: [t] };
  const r = core.convertFrame(core.fromRest(frame), core.emptyAssets(), { output: 'screen' }).result;
  const formulas = 'Note = "a\u2028b: c";';
  const y = core.toYaml(r);
  for (const out of [y, core.appYaml(formulas)]) {
    assert.doesNotMatch(out, /[\r\u0085\u2028\u2029]/);
    YAML.parse(out, { version: '1.1' });
  }
  const text = YAML.parse(y, { version: '1.1' }).Screens[r.name].Children[0].lblReleaseNotes?.Properties?.Text
    ?? JSON.stringify(YAML.parse(y, { version: '1.1' }));
  assert.match(text, /What\ns new: faster sync\nFixed: login\n[\s\S]*Tabs\tok\n# done \{x\}/);
  // the whole-app file too
  const bytes = core.buildMsapp({ appName: 'Line breaks', screens: [r], formulas, now: new Date('2026-12-17T00:00:00Z'), ids: { app: 'a', file: 'f' } });
  const path = join(outDir, 'Line breaks.msapp');
  writeFileSync(path, bytes);
  const py = `import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist() if n.startswith('Src/')}))`;
  for (const [n, src] of Object.entries(JSON.parse(execFileSync('python3', ['-c', py, path]).toString()))) {
    assert.doesNotMatch(src, /[\r\u0085\u2028\u2029]/, n);
    YAML.parse(src, { version: '1.1' });
  }
});
test('a repeated list (gallery) whose texts hold Figma line breaks and non-ASCII stays valid YAML 1.1', () => {
  // Shape of the Landify "What's new" frame that failed in Studio: cards whose text uses Shift+Enter (U+2028).
  const box = (x, y, w, h) => ({ x, y, width: w, height: h });
  const fill = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }];
  const titles = ['20+ Pages\u2028Build entire websites: no piecing together.', '350+ Sections\u2028A larger collection: SaaS & AI.', '80+ Icons\u2028Caf\u00e9 \u2728 {icons} # one library', 'Figma & Framer\u2028Landify is now available.'];
  const card = (i) => ({ id: `c${i}`, name: 'Card', type: 'FRAME', visible: true, absoluteBoundingBox: box(0, i * 120, 600, 100), fills: [], layoutMode: 'HORIZONTAL', itemSpacing: 16, children: [
    { id: `i${i}`, name: 'Icon', type: 'RECTANGLE', visible: true, absoluteBoundingBox: box(0, i * 120, 48, 48), fills: fill },
    { id: `t${i}`, name: titles[i], type: 'TEXT', visible: true, characters: titles[i], absoluteBoundingBox: box(64, i * 120, 500, 60), fills: fill, style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 16, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: 'HEIGHT' } },
  ] });
  const list = { id: 'l1', name: 'Features', type: 'FRAME', visible: true, absoluteBoundingBox: box(0, 0, 600, 460), fills: [], layoutMode: 'VERTICAL', itemSpacing: 20, children: [0, 1, 2, 3].map(card) };
  const frame = { id: 'f1', name: "What's new \u2014 caf\u00e9", type: 'FRAME', visible: true, absoluteBoundingBox: box(0, 0, 880, 600), fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], children: [list, { id: 'p1', name: 'Hero', type: 'RECTANGLE', visible: true, absoluteBoundingBox: box(620, 0, 200, 120), fills: [{ type: 'IMAGE', imageRef: 'abc', scaleMode: 'FILL' }] }] };
  const r = core.convertFrame(core.fromRest(frame), core.emptyAssets(), { output: 'screen' }).result;
  const y = core.toYaml(r);
  assert.doesNotMatch(y, /[\r\u0085\u2028\u2029]/);
  const doc = YAML.parse(y, { version: '1.1' });
  assert.ok(validate(doc), JSON.stringify(validate.errors?.slice(0, 3)));
  // every value with non-ASCII, a colon or braces is a block, never plain
  for (const line of y.split('\n')) {
    const m = line.match(/^\s+[A-Za-z]+: (=.*)$/);
    if (m) assert.doesNotMatch(m[1], /[^\x20-\x7e]|[:#{}[\]]/, line);
  }
  assert.match(y, /Caf\u00e9 \u2728 \{icons\} # one library/);
  // a picture that could not be exported must not point at SampleImage, which a new app does not have
  assert.doesNotMatch(y, /SampleImage/);
  assert.match(y, /Image: =""/);
  const bytes = core.buildMsapp({ appName: 'Whats new', screens: [r], formulas: '', now: new Date('2026-12-17T00:00:00Z'), ids: { app: 'a', file: 'f' } });
  const path = join(outDir, 'Whats new.msapp');
  writeFileSync(path, bytes);
  const py = `import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist() if n.startswith('Src/')}))`;
  for (const [n, src] of Object.entries(JSON.parse(execFileSync('python3', ['-c', py, path]).toString()))) YAML.parse(src, { version: '1.1' }, n);
});
test('formulas merge: same names update, new ones are added, hand-written ones kept', () => {
  const existing = '=// mine\nMyBrand = RGBA(1, 2, 3, 1);\nBlue600 = RGBA(0, 0, 0, 1); // fig:V:blue600\nGreeting = "Hi; there";\n';
  const m = core.mergeFormulas(existing, variables.formulas);
  assert.match(m.text, /^MyBrand = RGBA\(1, 2, 3, 1\);$/m);
  assert.match(m.text, /^Greeting = "Hi; there";$/m);
  assert.match(m.text, /^Blue600 = RGBA\(37, 99, 235, 1\); \/\/ fig:V:blue600$/m);
  assert.equal((m.text.match(/^Blue600 =/gm) || []).length, 1);
  assert.deepEqual(m.updated, ['Blue600']);
  assert.ok(m.added.includes('ColorPrimary') && m.added.includes('ThemeMode'));
  assert.match(m.text, /\/\/ Added from Figma\n/);
  // merging the result again changes nothing
  const again = core.mergeFormulas(m.text, variables.formulas);
  assert.equal(again.added.length + again.updated.length, 0);
  assert.equal(again.text, m.text);
  // names already in the app win, so earlier screens keep working
  const kept = core.buildVariables(file.variables, core.formulaNamesById('BrandBlue = RGBA(37, 99, 235, 1); // fig:V:blue600'));
  assert.match(kept.formulas, /^BrandBlue = RGBA\(37, 99, 235, 1\); \/\/ fig:V:blue600$/m);
  assert.match(kept.formulas, /^ColorPrimary = Switch\(ThemeMode, "Dark", RGBA\(59, 130, 246, 1\), BrandBlue\);/m);
});
test('several screens at once: unique names, one paste, links between them', () => {
  const names = core.planScreenNames([
    { id: 'a', name: 'Home', context: 'Light' },
    { id: 'b', name: 'Home', context: 'Dark' },
    { id: 'c', name: 'Details', context: 'Light' },
  ]);
  assert.deepEqual([...names.values()], ['LightHomeScreen', 'DarkHomeScreen', 'DetailsScreen']);
  const nav = { id: 'n1', name: 'Home', type: 'FRAME', visible: true, absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 }, fills: [],
    children: [{ id: 'b1', name: 'Go', type: 'RECTANGLE', visible: true, absoluteBoundingBox: { x: 0, y: 0, width: 50, height: 20 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 1, a: 1 } }],
      reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: 'n2', navigation: 'NAVIGATE' }] }] }] };
  const det = { ...nav, id: 'n2', name: 'Home', children: [] };
  const screenNames = core.planScreenNames([{ id: 'n1', name: 'Home', context: 'Light' }, { id: 'n2', name: 'Home', context: 'Dark' }]);
  const used = new Set();
  const rs = [nav, det].map((n) => core.convertFrame(core.fromRest(n), core.emptyAssets(), { output: 'screen', screenNames }, used).result);
  const y = core.screensYaml(rs);
  assert.match(y, /^  LightHomeScreen:$/m);
  assert.match(y, /^  DarkHomeScreen:$/m);
  assert.match(y, /OnSelect: =Navigate\(DarkHomeScreen, ScreenTransition.None\)/);
  assert.ok(!rs[0].warnings.some((w) => /navigate to/.test(w)), rs[0].warnings.join('; '));
  assert.ok(validate(YAML.parse(y)), JSON.stringify(validate.errors?.slice(0, 3)));
});
const box = (id, name, x, y, w, h, extra = {}, children = []) => ({ id, name, type: 'RECTANGLE', visible: true,
  absoluteBoundingBox: { x, y, width: w, height: h }, fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.3, b: 0.9, a: 1 } }], ...extra, children });
const fr = (id, name, w, h, children, extra = {}) => ({ id, name, type: 'FRAME', visible: true,
  absoluteBoundingBox: { x: 0, y: 0, width: w, height: h }, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], ...extra, children });
const propsOf = (y, name) => {
  const find = (list) => { for (const item of list ?? []) { const [k, v] = Object.entries(item)[0]; if (k === name) return v.Properties ?? {}; const r = find(v.Children); if (r) return r; } };
  const doc = YAML.parse(y);
  const scr = Object.values(doc.Screens ?? {})[0];
  return find(scr ? scr.Children : doc);
};

test('Figma constraints become formulas that follow the screen size', () => {
  const f = fr('r1', 'Home', 390, 844, [
    box('h', 'Header', 0, 0, 390, 64, { constraints: { horizontal: 'LEFT_RIGHT', vertical: 'TOP' } }),
    box('fab', 'Fab', 318, 772, 56, 56, { constraints: { horizontal: 'RIGHT', vertical: 'BOTTOM' } }),
    box('logo', 'Logo', 145, 300, 100, 100, { constraints: { horizontal: 'CENTER', vertical: 'CENTER' } }),
    box('pin', 'Pinned', 20, 120, 80, 40, { constraints: { horizontal: 'LEFT', vertical: 'TOP' } }),
  ]);
  const { yaml: y } = core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', responsive: 'constraints' });
  assert.ok(validate(YAML.parse(y)), JSON.stringify(validate.errors?.slice(0, 3)));
  const strip = (s) => String(s).replace(/\s+/g, '');
  const h = propsOf(y, 'recHeader');
  assert.equal(strip(h.Width), '=Parent.Width', 'header width ' + h.Width);
  const fab = propsOf(y, 'recFab');
  assert.match(strip(fab.X), /^=Parent\.Width-72$/, 'fab x ' + fab.X);
  assert.match(strip(fab.Y), /^=Parent\.Height-72$/, 'fab y ' + fab.Y);
  const logo = propsOf(y, 'recLogo');
  assert.match(strip(logo.X), /^=\(Parent\.Width-100\)\/2/, 'logo x ' + logo.X);
  const pin = propsOf(y, 'recPinned');
  assert.equal(strip(pin.X), '=20');
  // fixed pixels when sizing is off
  const { yaml: fixed } = core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', responsive: 'off' });
  assert.doesNotMatch(fixed, /Parent\.Width -|Parent\.Width-/);
});
test('smart sizing guesses for layers left at the default constraint', () => {
  const f = fr('r2', 'Home', 390, 844, [
    box('bar', 'Bar', 0, 0, 390, 64),
    box('card', 'Card', 16, 100, 358, 120),
    box('badge', 'Badge', 175, 400, 40, 40),
    box('cta', 'Cta', 300, 780, 70, 44),
  ]);
  const { yaml: y } = core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen' });
  const strip = (s) => String(s).replace(/\s+/g, '');
  assert.equal(strip(propsOf(y, 'recBar').Width), '=Parent.Width');
  assert.match(strip(propsOf(y, 'recCard').Width), /^=Parent\.Width-32$/);
  assert.match(strip(propsOf(y, 'recBadge').X), /^=\(Parent\.Width-40\)\/2/);
  assert.match(strip(propsOf(y, 'recCta').X), /^=Parent\.Width-90$/);
  assert.match(strip(propsOf(y, 'recCta').Y), /^=Parent\.Height-64$/);
});
test('phone, tablet and desktop frames become one screen that switches by width', () => {
  const refs = [
    { id: 'm', name: 'Home – Mobile', width: 390, context: 'App' },
    { id: 'd', name: 'Home – Desktop', width: 1440, context: 'App' },
    { id: 't', name: 'Home (Tablet 834)', width: 834, context: 'App' },
    { id: 'x', name: 'Settings', width: 390, context: 'App' },
    { id: 'l', name: 'Home', width: 390, context: 'Light' },
    { id: 'k', name: 'Home', width: 390, context: 'Dark' },
  ];
  const groups = core.groupBreakpoints(refs);
  assert.deepEqual(groups.map((g) => g.map((r) => r.id)), [['m', 't', 'd'], ['x'], ['l'], ['k']]);
  assert.deepEqual(core.groupBreakpoints([{ id: 'a', name: 'Card', width: 390 }, { id: 'b', name: 'Card', width: 390 }]).length, 2);
  assert.deepEqual(core.breakpointsFor([390, 834, 1440]), [612, 1137]);
  const names = core.planGroupScreenNames(groups);
  assert.equal(names.get('m'), names.get('d'));
  assert.equal(new Set(names.values()).size, 4);
  const pair = core.planGroupScreenNames(core.groupBreakpoints([refs[0], refs[1]]));
  assert.deepEqual([...pair.values()], ['HomeScreen', 'HomeScreen']);
  const mob = fr('m', 'Home – Mobile', 390, 844, [box('b1', 'Bar', 0, 0, 390, 64,
    { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: 'd', navigation: 'NAVIGATE' }] }] })]);
  const desk = fr('d', 'Home – Desktop', 1440, 900, [box('b2', 'Bar', 0, 0, 1440, 72), box('side', 'Sidebar', 0, 72, 280, 828)],
    { fills: [{ type: 'SOLID', color: { r: 0.95, g: 0.95, b: 0.97, a: 1 } }] });
  const r = core.convertBreakpointScreen([core.fromRest(desk), core.fromRest(mob)], core.emptyAssets(), { ...core.defaultOptions, output: 'screen', screenNames: pair }, new Set());
  const y = core.toYaml(r);
  assert.ok(validate(YAML.parse(y)), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.equal(r.name, 'HomeScreen');
  assert.match(y, /- conPhoneHome:/);
  assert.match(y, /- conDesktopHome:/);
  assert.match(y, /Visible: =Parent.Width < 915/);
  assert.match(y, /Visible: =Parent.Width >= 915/);
  assert.match(y, /Navigate\(HomeScreen/);
  assert.ok(r.warnings[0].includes('App layout to Responsive'), r.warnings[0]);
  const doc = YAML.parse(y);
  const kids = doc.Screens.HomeScreen.Children.map((c) => Object.keys(c)[0]);
  assert.deepEqual(kids, ['conPhoneHome', 'conDesktopHome']);
  // control names stay unique across layouts
  const all = [...y.matchAll(/^\s*- (\w+):$/gm)].map((m) => m[1]);
  assert.equal(new Set(all).size, all.length, all.join(','));
});
test('whole app file (.msapp): screens, App.Formulas and settings Studio loads from YAML', () => {
  const r = core.convertFrame(ir, assets, { output: 'screen', variables }).result;
  const bytes = core.buildMsapp({ appName: 'Test App', screens: [r], formulas: variables.formulas, now: new Date('2026-12-17T00:00:00Z'), ids: { app: 'a', file: 'f' } });
  const path = join(outDir, 'Test App.msapp');
  writeFileSync(path, bytes);
  const py = `import zipfile,json,sys\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({n: z.read(n).decode('utf-8') for n in z.namelist() if not n.startswith('References/Themes')}))`;
  const files = JSON.parse(execFileSync('python3', ['-c', py, path]).toString());
  for (const n of ['Header.json', 'Properties.json', 'Resources/PublishInfo.json', 'Src/App.pa.yaml', `Src/${r.name}.pa.yaml`, 'Src/_EditorState.pa.yaml', 'packed.json']) assert.ok(n in files, 'missing ' + n);
  assert.equal(JSON.parse(files['packed.json']).LoadConfiguration.LoadFromYaml, true);
  const props = JSON.parse(files['Properties.json']);
  assert.equal(props.DocumentLayoutScaleToFit, false);
  assert.equal(JSON.parse(files['Resources/PublishInfo.json']).AppName, 'Test App');
  const app = YAML.parse(files['Src/App.pa.yaml']);
  assert.equal(app.App.Properties.StartScreen, '=' + r.name);
  assert.match(app.App.Properties.Formulas, /ColorPrimary = Switch/);
  const scr = YAML.parse(files[`Src/${r.name}.pa.yaml`]);
  assert.ok(validate(scr), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.ok(!Object.keys(files).some((n) => n.startsWith('Controls/') && n !== 'Controls/1.json'));
  // the fixture links to a frame that is not in this one-screen app: no broken Navigate
  assert.doesNotMatch(files[`Src/${r.name}.pa.yaml`], /Navigate\(/);
  assert.match(files[`Src/${r.name}.pa.yaml`], /Notify\("Add the \w+ screen/);
});
test('app type: phone only, responsive, with a phone size', () => {
  const r = core.resolveLayout({ device: 'phone', size: 'phone-390' }, []);
  assert.deepEqual([r.width, r.height, r.orientation, r.scaleToFit, r.lockOrientation, r.minWidth, r.minHeight], [390, 844, 'portrait', false, true, 320, 568]);
  // landscape swaps the preset; a custom size is clamped to Studio's range
  assert.deepEqual([core.resolveLayout({ device: 'phone', size: 'phone-390', orientation: 'landscape' }, []).width], [844]);
  assert.equal(core.resolveLayout({ size: 'custom', width: 9000, height: 20 }, []).width, 3840);
  // 'design' takes the first frame drawn for the device
  const d = core.resolveLayout({ device: 'phone' }, [{ name: 'Home – Desktop', width: 1440, height: 900 }, { name: 'Home – Mobile', width: 375, height: 812 }]);
  assert.deepEqual([d.width, d.height], [375, 812]);
  // any device keeps Studio's own minimum and does not lock orientation
  const any = core.resolveLayout({}, [{ name: 'Home', width: 1440, height: 900 }]);
  assert.deepEqual([any.minWidth, any.lockOrientation, any.orientation], [null, false, 'landscape']);
  // phone only keeps the phone layout of a screen drawn at several widths
  const refs = [
    { id: 'm', name: 'Home – Mobile', width: 390, context: 'App' },
    { id: 't', name: 'Home (Tablet 834)', width: 834, context: 'App' },
    { id: 'd', name: 'Home – Desktop', width: 1440, context: 'App' },
    { id: 's', name: 'Settings', width: 390, context: 'App' },
  ];
  const groups = core.groupBreakpoints(refs);
  const phone = core.pickLayouts(groups, 'phone');
  assert.deepEqual(phone.groups.map((g) => g.map((f) => f.id)), [['m'], ['s']]);
  assert.deepEqual(phone.dropped.map((f) => f.id), ['t', 'd']);
  assert.deepEqual(core.pickLayouts(groups, 'desktop').groups.map((g) => g.map((f) => f.id)), [['d'], ['s']]);
  assert.equal(core.pickLayouts(groups, 'any').groups[0].length, 3);
  // the app file carries the settings
  const res = core.convertFrame(core.fromRest(fr('p', 'Home', 390, 844, [box('b', 'Bar', 0, 0, 390, 64)])), core.emptyAssets(), { output: 'screen' }).result;
  const files = Object.fromEntries(core.msappFiles({ appName: 'Phone', screens: [res], layout: r }).map((f) => [f.name, new TextDecoder().decode(f.data)]));
  const props = JSON.parse(files['Properties.json']);
  assert.deepEqual(
    [props.DocumentLayoutWidth, props.DocumentLayoutHeight, props.DocumentLayoutOrientation, props.DocumentLayoutScaleToFit, props.DocumentLayoutMaintainAspectRatio, props.DocumentLayoutLockOrientation, props.DocumentAppType],
    [390, 844, 'portrait', false, false, true, 'DesktopOrTablet'],
  );
  const app = YAML.parse(files['Src/App.pa.yaml']);
  assert.ok(validate(app), JSON.stringify(validate.errors?.slice(0, 3)));
  assert.equal(app.App.Properties.MinScreenWidth, '=320');
  assert.equal(app.App.Properties.MinScreenHeight, '=568');
  const steps = core.layoutSteps(r).join(' ');
  assert.match(steps, /Portrait, Size: Custom, 390 × 844, App layout: Responsive/);
  assert.match(steps, /Lock orientation on/);
  assert.match(steps, /MinScreenWidth to 320/);
  assert.deepEqual(core.layoutConvertOptions(r, 'constraints'), { responsive: 'constraints' });
});
test('app type: fixed apps scale frames to the chosen width', () => {
  const r = core.resolveLayout({ device: 'phone', fit: 'fixed', size: 'phone-390' }, []);
  assert.deepEqual([r.scaleToFit, r.lockAspect, r.lockOrientation, r.minWidth], [true, true, true, null]);
  assert.deepEqual(core.layoutConvertOptions(r, 'smart'), { responsive: 'off' });
  const text = { id: 'tx', name: 'Title', type: 'TEXT', visible: true, characters: 'Hi', absoluteBoundingBox: { x: 15, y: 30, width: 150, height: 30 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 20, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: 'NONE' }, children: [] };
  const root = core.fromRest(fr('p', 'Home', 375, 812, [box('b', 'Bar', 0, 0, 375, 60, { cornerRadius: 10 }), text]));
  const note = core.fitFrameToLayout(root, r);
  assert.match(note, /scaled by 104%/);
  assert.equal(root.width, 390);
  const bar = root.children[0];
  assert.deepEqual([bar.width, bar.height, bar.radii[0]], [390, 62.4, 10.4]);
  assert.equal(root.children[1].text.style.fontSize, 20.8);
  // a frame taller than the app is called out
  const tall = core.fromRest(fr('q', 'Long', 390, 1400, []));
  assert.match(core.fitFrameToLayout(tall, r), /cut off/);
  // responsive apps are not scaled; a desktop frame in a phone app is called out
  const pr = core.resolveLayout({ device: 'phone' }, []);
  const wide = core.fromRest(fr('w', 'Dashboard', 1440, 900, []));
  assert.match(core.fitFrameToLayout(wide, pr), /not a phone layout/);
  assert.equal(wide.width, 1440);
  // the older responsive: false call still makes a fixed app at the first screen's size
  const res = core.convertFrame(root, core.emptyAssets(), { output: 'screen', responsive: 'off' }).result;
  const props = JSON.parse(new TextDecoder().decode(core.msappFiles({ appName: 'F', screens: [res], responsive: false }).find((f) => f.name === 'Properties.json').data));
  assert.deepEqual([props.DocumentLayoutScaleToFit, props.DocumentLayoutWidth, props.DocumentLayoutHeight], [true, 390, 844]);
  assert.match(core.layoutSteps(r)[0], /App layout: Scale to fit/);
});
test('media mode references uploaded files by name and lists them', () => {
  const { yaml: y, result } = core.convertFrame(ir, assets, { output: 'screen', variables, imageMode: 'media' });
  assert.ok(result.media.length >= 2, 'media files: ' + result.media.length);
  assert.doesNotMatch(y, /data:image/);
  assert.match(y, /Image: =assetHeroImage/);
  assert.ok(result.media.every((m) => m.fileName.startsWith(m.name + '.')));
  // same picture used several times is exported once
  assert.equal(new Set(result.media.map((m) => m.dataUri)).size, result.media.length);
});

test('fidelity fixes: per-row colors in galleries, unnamed search box, shadow strength', () => {
  const dash = JSON.parse(readFileSync(join(here, 'corpus/dashboard.json'), 'utf8'));
  const { screens } = core.convertSnapshot(core.snapshotFromRest(dash));
  const y = screens[0].yaml;
  // status pills and red/green deltas change color per row
  assert.match(y, /StatustextColor: RGBA\(22, 101, 52, 1\)/);
  assert.match(y, /Color: =ThisItem\.StatustextColor/);
  assert.match(y, /Fill: =ThisItem\.StatusFill/);
  assert.match(y, /Color: =ThisItem\.DeltatextColor/);
  // an outlined box with gray left-aligned text is a text input even when named just "Search"
  assert.match(y, /- txtSearch:\n\s+Control: Classic\/TextInput/);
  assert.match(y, /HintText: ="Search requests"/);
  assert.equal(core.shadowPreset(24, 0.08), 'DropShadow.Regular');
  assert.equal(core.shadowPreset(4, 0.1), 'DropShadow.Light');
  assert.equal(core.shadowPreset(60, 0.25), 'DropShadow.Bold');
  // every converted control remembers its Figma layer, for the fidelity report
  assert.ok(Object.keys(screens[0].result.sources).length > 20);
});

test('fidelity fixes: gradients as pictures, kit field families, gradient buttons, see-through variables', () => {
  const grad = { type: 'GRADIENT_LINEAR', gradientHandlePositions: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }, { x: 0, y: 1 }], gradientStops: [{ color: { r: 0, g: 0, b: 0, a: 1 }, position: 0 }, { color: { r: 0, g: 0, b: 0, a: 0 }, position: 1 }] };
  const txt = (id, name, chars, x, y, w, h) => ({ id, name, type: 'TEXT', visible: true, absoluteBoundingBox: { x, y, width: w, height: h }, characters: chars, fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.1, a: 1 } }], style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER' }, children: [] });
  const circle = (id, x, y) => ({ id, name: 'Circle', type: 'ELLIPSE', visible: true, absoluteBoundingBox: { x, y, width: 20, height: 20 }, fills: [], strokes: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }], strokeWeight: 1, children: [] });
  const f = fr('g0', 'Home', 400, 600, [
    fr('g1', 'Hero', 400, 200, [txt('g1t', 'Title', 'Welcome', 20, 20, 200, 30)], { fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.1, b: 0.2, a: 1 } }, grad] }),
    { ...fr('g2', 'Toggle, CheckBox, Radio / DataCard', 360, 140, [
      txt('g2l', 'Label', 'Select a meal', 20, 210, 200, 24),
      fr('g2r', 'Radio', 300, 100, [circle('c1', 20, 250), txt('o1', 'Option', 'Pie', 50, 250, 100, 20), circle('c2', 20, 280), txt('o2', 'Option', 'Salad', 50, 280, 100, 20)], { absoluteBoundingBox: { x: 20, y: 240, width: 300, height: 100 }, fills: [] }),
    ], { absoluteBoundingBox: { x: 20, y: 200, width: 360, height: 140 } }) },
    { ...fr('g3', 'Sign in', 200, 48, [txt('g3t', 'Label', 'Sign in', 70, 412, 60, 24)], { absoluteBoundingBox: { x: 100, y: 400, width: 200, height: 48 }, fills: [grad], cornerRadius: 8, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER' }) },
    box('g4', 'Scrim', 0, 0, 400, 600, { opacity: 0.4, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0.3, a: 1 }, boundVariables: { color: { type: 'VARIABLE_ALIAS', id: 'V:1' } } }] }),
  ]);
  const variables = core.buildVariables({
    variableCollections: { C: { id: 'C', name: 'Colors', modes: [{ modeId: 'm', name: 'Default' }], defaultModeId: 'm' } },
    variables: { 'V:1': { id: 'V:1', name: 'Navy', variableCollectionId: 'C', resolvedType: 'COLOR', valuesByMode: { m: { r: 0, g: 0, b: 0.3, a: 1 } } } },
  });
  const { yaml: y, result } = core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen', variables });
  assert.ok(validate(YAML.parse(y)), JSON.stringify(validate.errors?.slice(0, 3)));
  // the hero gradient is an SVG picture behind the content, not its first color
  const pics = [...y.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)].map((m) => Buffer.from(m[1], 'base64').toString());
  assert.ok(pics.some((s) => /<linearGradient id="g" gradientUnits="objectBoundingBox" x1="0" y1="0.5" x2="1" y2="0.5">/.test(s)), pics.join('\n'));
  assert.ok(!result.warnings.some((w) => /approximated with its first color/.test(w)), result.warnings.join('; '));
  assert.match(y, /ImagePosition: =ImagePosition.Stretch/);
  // a "Toggle, CheckBox, Radio" field family is a label plus a radio, not one radio with the label as an option
  const radio = Object.entries(propsOf(y, 'radRadio') ?? {});
  assert.ok(radio.length, 'radio control');
  assert.doesNotMatch(String(propsOf(y, 'radRadio').Items), /Select a meal/);
  assert.match(y, /Text: ="Select a meal"/);
  // a gradient button: the picture sits behind a transparent button
  const btn = propsOf(y, 'btnSignIn');
  assert.equal(btn.Fill, '=RGBA(0, 0, 0, 0)');
  assert.equal(String(btn.Width).replace(/\s/g, ''), '=Parent.Width');
  // icon-font glyphs (private use area) are exported as pictures
  const glyph = core.fromRest(txt('ic', 'Bell', '\uf131', 0, 0, 16, 16));
  assert.equal(core.classify(glyph, core.defaultOptions), 'vector');
  assert.equal(core.classify(core.fromRest(txt('t', 'T', 'Bell', 0, 0, 16, 16)), core.defaultOptions), 'label');
  // a see-through layer keeps its color with the opacity rather than the (opaque) variable
  assert.match(String(propsOf(y, 'recScrim').Fill), /RGBA\(0, 0, 77, 0\.4\)/);
});

test('control detection: buttons, badges, text boxes, captioned fields, clicks and [tags]', () => {
  const ink = { r: 0.1, g: 0.1, b: 0.1, a: 1 };
  const t = (id, name, chars, x, y, w, h, extra = {}) => ({ id, name, type: 'TEXT', visible: true, absoluteBoundingBox: { x, y, width: w, height: h }, characters: chars, fills: [{ type: 'SOLID', color: ink }], style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT' }, children: [], ...extra });
  const at = (n, x, y, w, h, extra = {}) => ({ ...n, absoluteBoundingBox: { x, y, width: w, height: h }, ...extra });
  const blue = [{ type: 'SOLID', color: { r: 0.2, g: 0.3, b: 0.9, a: 1 } }];
  const line = [{ type: 'SOLID', color: { r: 0.8, g: 0.8, b: 0.8, a: 1 } }];
  const icon = (id, x, y) => ({ id, name: 'Vector', type: 'VECTOR', visible: true, absoluteBoundingBox: { x, y, width: 18, height: 18 }, fills: blue, children: [] });
  const role = (n) => core.classify(core.fromRest(n), core.defaultOptions);
  // an outlined, rounded box with an icon and a short centered text is a button, whatever its name
  assert.equal(role(at(fr('b1', 'Another Step login', 0, 0, [icon('b1i', 80, 15), t('b1t', 'Google', 'Continue with Google', 106, 14, 144, 20)], { fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: line, strokeWeight: 1, cornerRadius: 10, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER' }), 0, 0, 327, 48)), 'button');
  // a small pill with a word and nothing to press is a badge
  assert.notEqual(role(at(fr('b2', 'Frame 7', 0, 0, [t('b2t', 'NEW', 'NEW', 8, 4, 25, 16)], { fills: blue, cornerRadius: 4, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER' }), 0, 0, 41, 24)), 'button');
  assert.notEqual(role(at(fr('b3', 'District code badge', 0, 0, [t('b3t', 'D', 'D66', 8, 8, 30, 20)], { fills: blue, cornerRadius: 6, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER' }), 0, 0, 46, 36)), 'button');
  // ... unless it has a click
  assert.equal(role(at(fr('b4', 'Frame 8', 0, 0, [t('b4t', 'NEW', 'NEW', 8, 4, 25, 16)], { fills: blue, cornerRadius: 4, reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }] }), 0, 0, 41, 24)), 'button');
  // a stepper (icons both sides of a number) is not one button
  assert.notEqual(role(at(fr('s1', 'Frame 9', 0, 0, [icon('s1a', 8, 13), t('s1t', 'Qty', '3', 54, 12, 9, 20), icon('s1b', 91, 13)], { fills: blue, cornerRadius: 8, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'SPACE_BETWEEN' }), 0, 0, 117, 44)), 'button');
  // a frame around one text is a Label carrying the frame's fill, with the text placed by padding
  const nav = at(fr('n1', 'Menu Item / Default', 0, 0, [t('n1t', 'Label', 'Pricing', 112, 4, 40, 20)], { fills: [], type: 'INSTANCE' }), 100, 0, 64, 28);
  assert.equal(role(nav), 'label');
  // ... and a link: text with a click is a button drawn like the text
  assert.equal(role(t('l1', 'Help', 'Help', 0, 0, 30, 20, { reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'URL', url: 'https://example.com' }] }] })), 'button');
  // a field with its caption above: the box is the input, the caption a label
  const field = at(fr('f1', 'Input Field', 0, 0, [
    at(fr('f1c', 'Title', 0, 0, [t('f1ct', 'Email', 'Email', 0, 201, 30, 19)], { fills: [] }), 0, 200, 30, 21),
    at(fr('f1b', 'Input Area', 0, 0, [t('f1bt', 'Value', 'lois@example.com', 14, 236, 200, 21)], { fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], strokes: line, strokeWeight: 1, cornerRadius: 10 }), 0, 223, 327, 46),
  ], { fills: [], layoutMode: 'VERTICAL' }), 0, 200, 327, 69);
  assert.equal(role(field), 'container');
  assert.equal(role(field.children[1]), 'input');
  // a [tag] in the layer name decides
  assert.equal(role(at(fr('g1', 'Status [button]', 0, 0, [t('g1t', 'S', 'Open', 0, 0, 40, 20)], { fills: [] }), 0, 0, 40, 20)), 'button');
  assert.equal(role(at(fr('g2', 'Sign in [label]', 0, 0, [t('g2t', 'S', 'Sign in', 50, 10, 60, 20)], { fills: blue, cornerRadius: 8, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER' }), 0, 0, 160, 40)), 'label');
  // converted: the nav item is one Label, the tag stays out of control names
  const f = fr('p0', 'Home', 400, 300, [nav, at(fr('g3', 'Sign in [button]', 0, 0, [t('g3t', 'S', 'Go', 0, 100, 40, 20)], { fills: [] }), 0, 100, 40, 20)]);
  const { yaml: y } = core.convertFrame(core.fromRest(f), core.emptyAssets(), { output: 'screen' });
  assert.ok(validate(YAML.parse(y)), JSON.stringify(validate.errors?.slice(0, 3)));
  const lbl = propsOf(y, 'lblPricing');
  assert.ok(lbl, y);
  assert.equal(lbl.Text, '="Pricing"');
  assert.equal(lbl.X, '=100');
  assert.equal(lbl.Width, '=64');
  assert.match(y, /- btnSignIn:/);
  assert.doesNotMatch(y, /\[button\]|BtnButton|SignInButton/);
});

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
