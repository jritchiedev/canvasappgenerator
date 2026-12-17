// Runs the built plugin bundle against a mocked Figma plugin API and checks it posts YAML.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import YAML from 'yaml';

const mixed = Symbol('mixed');
const T = (x, y) => [[1, 0, x], [0, 1, y]];
let nextId = 0;
const base = (type, name, x, y, w, h, extra = {}) => ({
  id: `2:${++nextId}`, type, name, visible: true, width: w, height: h, opacity: 1,
  absoluteBoundingBox: { x, y, width: w, height: h }, absoluteTransform: T(x, y), relativeTransform: T(0, 0),
  fills: [], strokes: [], strokeWeight: 1, effects: [], isMask: false, ...extra,
  async exportAsync() { return new Uint8Array([60, 115, 118, 103, 47, 62]); },
});
const solid = (r, g, b) => ({ type: 'SOLID', visible: true, opacity: 1, color: { r, g, b } });
const text = (name, chars, x, y, w, h, size, weight, color) => ({
  ...base('TEXT', name, x, y, w, h), characters: chars, textAlignHorizontal: 'CENTER', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT',
  layoutGrow: 0, layoutAlign: 'INHERIT', layoutPositioning: 'AUTO', layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'HUG',
  getStyledTextSegments: () => [{ characters: chars, start: 0, end: chars.length, fontName: { family: 'Roboto', style: 'Medium' }, fontSize: size, fontWeight: weight,
    fills: [solid(...color)], textDecoration: 'NONE', textCase: 'ORIGINAL', lineHeight: { unit: 'AUTO' }, letterSpacing: { unit: 'PERCENT', value: 0 } }],
});
const frameProps = { clipsContent: true, cornerRadius: 0, topLeftRadius: 0, topRightRadius: 0, bottomLeftRadius: 0, bottomRightRadius: 0, dashPattern: [],
  layoutMode: 'NONE', itemSpacing: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, primaryAxisAlignItems: 'MIN', counterAxisAlignItems: 'MIN', layoutWrap: 'NO_WRAP',
  layoutGrow: 0, layoutAlign: 'INHERIT', layoutPositioning: 'AUTO', layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED' };

const vec = base('VECTOR', 'Vector', 22, 22, 16, 16, { fills: [solid(1, 1, 1)] });
const iconFrame = { ...base('FRAME', 'Icon/Plus', 20, 20, 20, 20, frameProps), ...frameProps, children: [vec] };
const btn = {
  ...base('INSTANCE', 'Button', 20, 80, 160, 40, { ...frameProps, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER', cornerRadius: 6, topLeftRadius: 6, topRightRadius: 6, bottomLeftRadius: 6, bottomRightRadius: 6 }),
  fills: [{ ...solid(0.1, 0.4, 0.9), boundVariables: { color: { type: 'VARIABLE_ALIAS', id: 'VariableID:lib/1' } } }],
  boundVariables: { paddingLeft: { type: 'VARIABLE_ALIAS', id: 'VariableID:1' } },
  reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: '9:9', navigation: 'NAVIGATE' }] }],
  children: [text('Label', 'Save', 80, 90, 40, 20, 16, 500, [1, 1, 1])],
  async getMainComponentAsync() { return { name: 'Primary', parent: { type: 'COMPONENT_SET', name: 'Button' } }; },
};
const root = { ...base('FRAME', 'Home', 0, 0, 400, 300, frameProps), ...frameProps, fills: [solid(1, 1, 1)], children: [iconFrame, btn] };
const all = new Map();
const index = (n) => { all.set(n.id, n); (n.children ?? []).forEach(index); };
index(root);

const posted = [];
let onmessage;
const figma = {
  mixed,
  showUI() {},
  ui: { postMessage: (m) => posted.push(m), set onmessage(f) { onmessage = f; }, get onmessage() { return onmessage; } },
  currentPage: { selection: [root] },
  getNodeByIdAsync: async (id) => (id === '9:9' ? { name: 'Order details' } : all.get(id) ?? null),
  variables: {
    getLocalVariableCollectionsAsync: async () => [{ id: 'C1', name: 'Tokens', modes: [{ modeId: 'm', name: 'Default' }], defaultModeId: 'm' }],
    getLocalVariablesAsync: async () => [{ id: 'VariableID:1', name: 'space/sm', variableCollectionId: 'C1', resolvedType: 'FLOAT', valuesByMode: { m: 8 }, remote: false }],
    getVariableByIdAsync: async (id) => id === 'VariableID:lib/1'
      ? { id, name: 'brand/primary', variableCollectionId: 'C2', resolvedType: 'COLOR', valuesByMode: { x: { r: 0.1, g: 0.4, b: 0.9, a: 1 } }, remote: true } : null,
    getVariableCollectionByIdAsync: async () => ({ id: 'C2', name: 'Brand library', modes: [{ modeId: 'x', name: 'Mode 1' }], defaultModeId: 'x' }),
  },
  getImageByHash: () => null,
  root: { name: 'Smoke file' },
  clientStorage: (() => { const m = new Map(); return { async setAsync(k, v) { m.set(k, v); }, async getAsync(k) { return m.get(k); }, async deleteAsync(k) { m.delete(k); } }; })(),
  notify() {},
  on() {},
  viewport: { zoomedTo: null, scrollAndZoomIntoView(nodes) { this.zoomedTo = nodes; } },
};
const ctx = vm.createContext({ figma, __html__: '', console, Promise, Symbol, Uint8Array, JSON, Math, Object, Array, Set, Map, String, Number, RegExp, Error });
vm.runInContext(readFileSync(new URL('../dist/plugin/code.js', import.meta.url), 'utf8'), ctx);

for (const [output, imageMode] of [['container', 'inline'], ['screen', 'media'], ['screen', 'inline']]) {
  posted.length = 0;
  await onmessage({ type: 'convert', options: { output, imageMode } });
  const res = posted.find((m) => m.type === 'result');
  if (!res) { console.log('FAIL', output, posted); process.exit(1); }
  YAML.parse(res.yaml);
  const checks = [/Control: Classic\/Button@2.2.0/, /Text: ="Save"/, /Font: ="Roboto"/, /FontWeight: =FontWeight.Normal|FontWeight: =FontWeight.Semibold/,
    /Fill: =BrandPrimary/, /OnSelect: =Navigate\(OrderDetailsScreen, ScreenTransition.None\)/,
    imageMode === 'inline' ? /Image: \|-\n\s+="data:image\/svg\+xml;base64,PHN2Zy8\+"/ : /Image: =assetIconPlus/];
  if (!/^BrandPrimary = RGBA\(26, 102, 230, 1\); \/\/ fig:/m.test(res.formulas) || !/^SpaceSm = 8; \/\/ fig:/m.test(res.formulas)) { console.log('FAIL formulas\n' + res.formulas); process.exit(1); }
  if (imageMode === 'media' && res.media.length !== 1) { console.log('FAIL media', res.media); process.exit(1); }
  for (const re of checks) if (!re.test(res.yaml)) { console.log('FAIL', output, re, '\n' + res.yaml); process.exit(1); }
  const wantApp = output === 'screen' && imageMode === 'inline';
  if (wantApp !== !!res.msapp || (wantApp && !(res.msapp.length > 100000 && res.appFileName.endsWith('.msapp')))) { console.log('FAIL app file', output, imageMode, res.msapp?.length); process.exit(1); }
  console.log('ok    plugin', output, imageMode, JSON.stringify(res.stats), res.msapp ? `app ${Math.round(res.msapp.length / 1024)} KB` : '');
}

// Design check: findings with layer ids; clicking one selects the layer and zooms to it.
posted.length = 0;
await onmessage({ type: 'check', options: { output: 'screen' } });
const check = posted.find((m) => m.type === 'check');
const font = check?.findings.find((f) => f.rule === 'font');
if (!font || !font.layers.length || !font.fix) { console.log('FAIL design check', JSON.stringify(posted).slice(0, 500)); process.exit(1); }
const page = { type: 'PAGE', name: 'Page 1' };
for (const n of all.values()) n.parent ??= page;
figma.currentPage = Object.assign(page, { selection: [] });
await onmessage({ type: 'select', ids: [font.layers[0].id] });
if (figma.currentPage.selection[0]?.id !== font.layers[0].id || figma.viewport.zoomedTo?.[0]?.id !== font.layers[0].id) { console.log('FAIL select layer'); process.exit(1); }
console.log('ok    plugin design check', check.findings.map((f) => f.rule).join(', '), '-> select', font.layers[0].name);

// The convert result carries findings with layer links and the data checklist.
figma.currentPage.selection = [root];
posted.length = 0;
await onmessage({ type: 'convert', options: { output: 'screen' } });
const res2 = posted.find((m) => m.type === 'result');
if (!res2.findings?.some((f) => f.layers.length) || !/^# Data checklist for Smoke file/.test(res2.checklist)) { console.log('FAIL result findings/checklist'); process.exit(1); }
console.log('ok    plugin result has findings and data checklist');

// App type: a phone-only fixed app scales the frame to the chosen phone width and says how to set up Studio.
posted.length = 0;
await onmessage({ type: 'convert', options: { output: 'screen', layout: { device: 'phone', fit: 'fixed', size: 'phone-430' } } });
const res3 = posted.find((m) => m.type === 'result');
if (!res3 || res3.layout.width !== 430 || !res3.layoutSteps.some((t) => /Size: Custom, 430 × 932/.test(t)) || res3.frames[0].width !== 430) { console.log('FAIL app type', JSON.stringify(res3?.layout), res3?.frames); process.exit(1); }
console.log('ok    plugin app type phone, fixed, 430 wide');

// "Save test snapshot": frames, assets and Figma's PNG in one JSON the fidelity tests can convert.
{
  posted.length = 0;
  await onmessage({ type: 'snapshot', options: { output: 'screen' } });
  const m = posted.find((x) => x.type === 'snapshot');
  if (!m) { console.log('FAIL snapshot', posted.filter((x) => x.type !== 'progress')); process.exit(1); }
  const snap = JSON.parse(m.json);
  const core = await import('../dist/core.mjs');
  const { screens } = core.convertSnapshot(snap);
  const ok = core.isSnapshot(snap) && snap.frames.length === 1 && snap.frames[0].png?.startsWith('data:image/png') && snap.frames[0].node.name === 'Home'
    && Object.keys(snap.assets.nodes).length === 1 && snap.variables && /Control: Classic\/Button@2.2.0/.test(screens[0].yaml) && m.fileName === 'Smoke file.snapshot.json';
  if (!ok) { console.log('FAIL snapshot content', m.fileName, Object.keys(snap)); process.exit(1); }
  console.log('ok    plugin snapshot', Math.round(m.json.length / 1024) + ' KB');
}
