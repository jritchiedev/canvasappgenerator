// Solution packaging: the app goes into a Power Platform solution zip with environment variables for
// each SharePoint site and list, connection references, flows, and deployment settings per environment.
// Writes test/out/solution/*.zip for importing into an environment by hand (Solutions > Import).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as core from '../dist/core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log('ok   ', name); } catch (e) { failures++; console.log('FAIL ', name, '\n     ', e.message); }
};

const frame = {
  id: '1:1', name: 'Home', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 844 }, fills: [], strokes: [], effects: [],
  children: [{ id: '1:2', name: 'Bar', type: 'RECTANGLE', absoluteBoundingBox: { x: 0, y: 0, width: 390, height: 64 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 1, a: 1 } }], strokes: [], effects: [], children: [] }],
};
const screen = core.convertFrame(core.fromRest(frame), core.emptyAssets(), { output: 'screen' }).result;
const now = new Date('2026-12-17T12:00:00Z');
const app = { appName: 'Order Tracker', screens: [screen], settings: { description: 'Track & approve orders', color: '#1F6FEB' }, ids: { app: '00000000-0000-4000-8000-000000000001', file: '00000000-0000-4000-8000-000000000002' }, now };
const links = [
  { source: 'Orders', list: 'Order Requests', site: 'https://contoso.sharepoint.com/sites/Sales' },
  { source: 'Customers', site: 'https://contoso.sharepoint.com/sites/Sales' },
];
const flow = { name: 'ApproveOrder', displayName: 'Approve order', workflowId: 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE', json: {
  properties: {
    connectionReferences: {},
    definition: {
      $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#', contentVersion: '1.0.0.0',
      parameters: { $connections: { defaultValue: {}, type: 'Object' }, $authentication: { defaultValue: {}, type: 'SecureObject' } },
      triggers: { manual: { type: 'Request', kind: 'PowerAppV2', inputs: { schema: { type: 'object', properties: {}, required: [] } } } },
      actions: { Respond_to_a_Power_App_or_flow: { runAfter: {}, type: 'Response', kind: 'PowerApp', inputs: { statusCode: 200, body: { ok: 'yes' }, schema: { type: 'object', properties: { ok: { title: 'ok', 'x-ms-dynamically-added': true, type: 'string' } } } } } },
    },
    templateName: '',
  },
  schemaVersion: '1.0.0.0',
}, connectionReferences: [] };
const opts = { app, sharePoint: links, flows: [flow], solution: { publisher: { uniqueName: 'Contoso', prefix: 'con', optionValuePrefix: 12345 } } };
const text = (o) => Object.fromEntries(core.solutionFiles(o).map((f) => [f.name, f.name.endsWith('.msapp') ? f.data : new TextDecoder().decode(f.data)]));

test('plan names follow the publisher prefix and are stable', () => {
  const pl = core.solutionPlan(opts);
  assert.equal(pl.uniqueName, 'OrderTracker');
  assert.equal(pl.version, '1.0.0.0');
  assert.match(pl.appLogicalName, /^con_ordertracker_[0-9a-f]{5}$/);
  assert.deepEqual(pl.envVars.map((v) => v.schemaName), ['con_OrderTrackerSite', 'con_OrderRequestsList', 'con_CustomersList']);
  assert.equal(pl.envVars[1].parent, 'con_OrderTrackerSite');
  assert.deepEqual(pl.connectionRefs.map((c) => [c.logicalName, c.connector]), [['con_OrderTrackerSharePoint', 'shared_sharepointonline']]);
  assert.equal(core.solutionPlan(opts).appLogicalName, pl.appLogicalName);
});

test('zip holds the parts a Power Apps export has', () => {
  const f = text(opts);
  const pl = core.solutionPlan(opts);
  assert.ok(f['[Content_Types].xml'].includes('Extension="msapp"'));
  assert.ok(f[`CanvasApps/${pl.appLogicalName}_DocumentUri.msapp`] instanceof Uint8Array);
  assert.ok(f['environmentvariabledefinitions/con_OrderRequestsList/environmentvariabledefinition.xml']);
  assert.ok(f['Workflows/Approveorder-AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE.json']);
});

test('solution.xml: publisher, version and root components', () => {
  const s = text(opts)['solution.xml'];
  assert.match(s, /<UniqueName>OrderTracker<\/UniqueName>/);
  assert.match(s, /<CustomizationPrefix>con<\/CustomizationPrefix>/);
  assert.match(s, /<CustomizationOptionValuePrefix>12345<\/CustomizationOptionValuePrefix>/);
  assert.match(s, /<RootComponent type="300" schemaName="con_ordertracker_[0-9a-f]{5}" behavior="0" \/>/);
  assert.match(s, /<RootComponent type="380" schemaName="con_CustomersList" behavior="0" \/>/);
  assert.match(s, /<RootComponent type="29" id="\{aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee\}" behavior="0" \/>/);
  assert.match(s, /<Description description="Track &amp; approve orders"/);
});

test('customizations.xml: canvas app, flow, connection reference, dependencies', () => {
  const c = text(opts)['customizations.xml'];
  assert.match(c, /<DisplayName>Order Tracker<\/DisplayName>/);
  assert.match(c, /<BackgroundColor>RGBA\(31,111,235,1\)<\/BackgroundColor>/);
  assert.match(c, /&quot;primaryDeviceWidth&quot;:&quot;390&quot;/);
  assert.match(c, /<Workflow WorkflowId="\{aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee\}" Name="Approve order">/);
  assert.match(c, /<JsonFileName>\/Workflows\/Approveorder-AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE\.json<\/JsonFileName>/);
  assert.match(c, /connectionreferencelogicalname="con_OrderTrackerSharePoint"/);
  assert.match(c, /<connectorid>\/providers\/Microsoft\.PowerApps\/apis\/shared_sharepointonline<\/connectorid>/);
  assert.match(c, /&quot;logicalname&quot;:&quot;con_OrderRequestsList&quot;,&quot;componenttype&quot;:380/);
  assert.match(c, /&quot;dependencyid&quot;:&quot;aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee&quot;,&quot;componenttype&quot;:29/);
});

test('environment variables: site is a dataset, a list is a table under its site', () => {
  const f = text(opts);
  const site = f['environmentvariabledefinitions/con_OrderTrackerSite/environmentvariabledefinition.xml'];
  assert.match(site, /<parameterkey>dataset<\/parameterkey>/);
  assert.match(site, /<type>100000004<\/type>/);
  assert.match(site, /<apiid>\/providers\/microsoft\.powerapps\/apis\/shared_sharepointonline<\/apiid>/);
  const list = f['environmentvariabledefinitions/con_OrderRequestsList/environmentvariabledefinition.xml'];
  assert.match(list, /<parameterkey>table<\/parameterkey>/);
  assert.match(list, /<parentdefinitionid>\s*<schemaname>con_OrderTrackerSite<\/schemaname>/);
  // Values never go in the solution itself.
  assert.ok(!Object.values(f).some((t) => typeof t === 'string' && t.includes('/sites/Sales')));
});

test('deployment settings: pac format, known site filled, the rest blank', () => {
  const pl = core.solutionPlan(opts);
  const d = core.deploymentSettings(pl);
  assert.deepEqual(d.EnvironmentVariables[0], { SchemaName: 'con_OrderTrackerSite', Value: 'https://contoso.sharepoint.com/sites/Sales' });
  assert.equal(d.EnvironmentVariables[1].Value, '');
  assert.deepEqual(d.ConnectionReferences[0], { LogicalName: 'con_OrderTrackerSharePoint', ConnectionId: '', ConnectorId: '/providers/Microsoft.PowerApps/apis/shared_sharepointonline' });
  assert.equal(core.deploymentSettings(pl, { con_OrderRequestsList: 'x' }).EnvironmentVariables[1].Value, 'x');
});

test('two sites get two site variables; lists without a site use the first', () => {
  const pl = core.solutionPlan({ app, sharePoint: [{ source: 'A', site: 'https://contoso.sharepoint.com/sites/One' }, { source: 'B', site: 'https://contoso.sharepoint.com/sites/Two' }, { source: 'C' }] });
  assert.deepEqual(pl.envVars.map((v) => [v.schemaName, v.parent ?? null]), [
    ['fig_OrderTrackerSite1', null], ['fig_OrderTrackerSite2', null], ['fig_AList', 'fig_OrderTrackerSite1'], ['fig_BList', 'fig_OrderTrackerSite2'], ['fig_CList', 'fig_OrderTrackerSite1'],
  ]);
});

test('Dataverse tables need no variables or SharePoint connection', () => {
  const pl = core.solutionPlan({ app, sharePoint: [{ source: 'Accounts', kind: 'dataverse', list: 'Accounts' }, { source: 'Orders', site: 'https://contoso.sharepoint.com/sites/Team' }] });
  assert.deepEqual(pl.envVars.map((v) => v.schemaName), ['fig_OrderTrackerSite', 'fig_OrdersList']);
  assert.equal(core.solutionPlan({ app, sharePoint: [{ source: 'Accounts', kind: 'dataverse' }] }).connectionRefs.length, 0);
});

test('flows the screens run go into the solution, with a step to add them in Studio', () => {
  const withFlow = { ...screen, flows: [{ name: 'Send approval', inputs: [{ title: 'Title', type: 'string' }] }, { name: 'send approval', inputs: [] }] };
  const o = { app: { ...app, screens: [withFlow] }, flows: core.flowDefinitions([withFlow]) };
  const pl = core.solutionPlan(o);
  assert.equal(pl.flows.length, 1);
  assert.notEqual(core.flowDefinitions([withFlow], 'Order Tracker')[0].workflowId, core.flowDefinitions([withFlow], 'Leave Requests')[0].workflowId, 'flow ids differ per app');
  assert.equal(core.flowDefinitions([withFlow], 'Order Tracker')[0].workflowId, core.flowDefinitions([withFlow], 'order tracker ')[0].workflowId, 'and are stable');
  const f = text(o);
  const wf = Object.keys(f).find((n) => n.startsWith('Workflows/Sendapproval-'));
  assert.ok(wf, 'flow file');
  const def = JSON.parse(f[wf]);
  assert.equal(def.schemaVersion, '1.0.0.0');
  assert.equal(def.properties.definition.triggers.manual.kind, 'PowerAppV2');
  assert.match(f['solution.xml'], new RegExp(`type="29" id="\\{${pl.flows[0].workflowId.toLowerCase()}\\}"`));
  assert.match(core.solutionSteps(pl, 'x.zip').join('\n'), /flow "Send approval", turned on.*Add flow/);
});

test('an app with no data is a solution with just the app', () => {
  const f = text({ app });
  assert.deepEqual(Object.keys(f).filter((n) => !n.startsWith('CanvasApps/')), ['[Content_Types].xml', 'solution.xml', 'customizations.xml']);
  assert.ok(!f['customizations.xml'].includes('<connectionreferences>'));
  assert.match(f['solution.xml'], /FigmaToPowerApps/);
});

test('bad solution details are explained', () => {
  assert.deepEqual(core.solutionErrors({ uniqueName: 'Order Tracker', version: 'v1', publisher: { uniqueName: 'C', prefix: 'mscrmx', optionValuePrefix: 5 } }).length, 4);
  assert.deepEqual(core.solutionErrors({ uniqueName: 'OrderTracker', version: '2.1', publisher: { uniqueName: 'Contoso', prefix: 'con' } }), []);
});

if (process.argv.includes('--write')) {
  const out = join(here, 'out', 'solution');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'OrderTracker_1_0_0_0.zip'), core.buildSolution(opts));
  const pl = core.solutionPlan(opts);
  writeFileSync(join(out, 'deploymentSettings.dev.json'), JSON.stringify(core.deploymentSettings(pl), null, 2));
  console.log('wrote', out);
}

if (failures) {
  console.log(`\n${failures} solution test(s) failed`);
  process.exit(1);
}
console.log('\nSolution tests passed');
