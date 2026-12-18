// Power Platform solution (.zip) holding the generated app, so it can move between environments
// (dev, test, prod) with `pac solution import` or Solutions > Import in make.powerapps.com.
//
// The layout copies a solution exported from Power Apps in 2026 (see docs/STUDIO-FORMATS.md):
//   [Content_Types].xml, solution.xml, customizations.xml,
//   CanvasApps/<logical name>_DocumentUri.msapp,
//   environmentvariabledefinitions/<schema name>/environmentvariabledefinition.xml,
//   Workflows/<name>-<ID>.json (flows, when the app has any).
//
// Each SharePoint site and list the design links to gets an environment variable (a data source
// variable, as Studio makes them), and each connector gets a connection reference. Values are not
// put in the solution: they go in a deployment settings file per environment, which
// `pac solution import --settings-file` reads, or the import wizard asks for them.

import { msappFiles, zipStore, type MsappOptions, type ZipEntry } from './msapp';
import { resolveLayout } from './applayout';
import { hexToRgba } from './appsettings';
import { listName, type SpLinks } from './sharepoint';

export const SHAREPOINT_CONNECTOR = 'shared_sharepointonline';

export interface SolutionPublisher {
  /** Publisher unique name, e.g. Contoso. Letters, digits and underscores. */
  uniqueName: string;
  displayName?: string;
  /** Customization prefix, 2 to 8 letters or digits, starting with a letter: put in front of every name. */
  prefix: string;
  /** Option value prefix, 10000 to 99999. */
  optionValuePrefix?: number;
}

export interface SolutionInfo {
  /** Solution unique name; defaults to the app name without spaces. */
  uniqueName?: string;
  displayName?: string;
  /** Four part version, e.g. 1.0.0.0. */
  version?: string;
  description?: string;
  publisher?: SolutionPublisher;
}

/** A Power Automate flow the app calls (built by flows.ts). */
export interface SolutionFlow {
  /** Name the app's formulas use. */
  name: string;
  displayName: string;
  /** The flow's id (a GUID). */
  workflowId: string;
  /** The flow definition (clientdata JSON), as an object or text. */
  json: string | object;
  /** Logical names of the connection references the flow uses. */
  connectionReferences: string[];
}

export interface SolutionOptions {
  app: MsappOptions;
  solution?: SolutionInfo;
  /** SharePoint links from the design: each site and list gets an environment variable. */
  sharePoint?: SpLinks;
  /** More connectors the app or its flows use, e.g. shared_office365users. */
  connectors?: string[];
  flows?: SolutionFlow[];
}

export const DEFAULT_PUBLISHER: Required<SolutionPublisher> = {
  uniqueName: 'FigmaToPowerApps',
  displayName: 'Figma to Power Apps',
  prefix: 'fig',
  optionValuePrefix: 57301,
};

export type EnvVarKind = 'text' | 'number' | 'boolean' | 'json' | 'datasource' | 'secret';
const ENV_TYPE: Record<EnvVarKind, number> = { text: 100000000, number: 100000001, boolean: 100000002, json: 100000003, datasource: 100000004, secret: 100000005 };

export interface EnvVarDef {
  schemaName: string;
  displayName: string;
  kind: EnvVarKind;
  /** Data source variables: the connector, and 'dataset' (a site) or 'table' (a list). */
  apiId?: string;
  parameterKey?: 'dataset' | 'table';
  /** A list's site variable. */
  parent?: string;
  /** What the value is, for people filling in the settings file. */
  hint: string;
  /** A known value (the design's site address); used only in the settings files. */
  value?: string;
}

export interface ConnectionRefDef {
  logicalName: string;
  displayName: string;
  /** e.g. shared_sharepointonline */
  connector: string;
}

export interface SolutionPlan {
  uniqueName: string;
  displayName: string;
  version: string;
  description: string;
  publisher: Required<SolutionPublisher>;
  /** The canvas app's logical name, e.g. fig_orders_1a2b3. */
  appLogicalName: string;
  envVars: EnvVarDef[];
  connectionRefs: ConnectionRefDef[];
  flows: SolutionFlow[];
}

const CONNECTOR_NAMES: Record<string, string> = {
  shared_sharepointonline: 'SharePoint',
  shared_office365users: 'Office 365 Users',
  shared_office365groups: 'Office 365 Groups',
  shared_office365: 'Office 365 Outlook',
  shared_teams: 'Microsoft Teams',
  shared_logicflows: 'Logic flows',
  shared_commondataserviceforapps: 'Microsoft Dataverse',
};

const pascal = (s: string) =>
  s
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

/** A short stable hex tag from text, like Studio's _1d2dd suffix on app names. */
function tag(seed: string, n = 5): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, n);
}

/** Says what is wrong with the solution details; empty when they are fine. */
export function solutionErrors(s: SolutionInfo | undefined): string[] {
  const e: string[] = [];
  if (!s) return e;
  if (s.uniqueName != null && !/^[A-Za-z_][A-Za-z0-9_]{0,64}$/.test(s.uniqueName)) e.push('Solution name: use letters, digits and underscores, starting with a letter (no spaces).');
  if (s.version != null && !/^\d+\.\d+(\.\d+){0,2}$/.test(s.version)) e.push('Version: use numbers like 1.0.0.0.');
  const p = s.publisher;
  if (p) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,64}$/.test(p.uniqueName ?? '')) e.push('Publisher name: use letters, digits and underscores, starting with a letter.');
    if (!/^[A-Za-z][A-Za-z0-9]{1,7}$/.test(p.prefix ?? '') || /^mscrm/i.test(p.prefix)) e.push('Publisher prefix: 2 to 8 letters or digits, starting with a letter (not mscrm).');
    if (p.optionValuePrefix != null && !(Number.isInteger(p.optionValuePrefix) && p.optionValuePrefix >= 10000 && p.optionValuePrefix <= 99999)) e.push('Option value prefix: a whole number from 10000 to 99999.');
  }
  return e;
}

/** Names of everything that goes in the solution. Same input, same names. */
export function solutionPlan(o: SolutionOptions): SolutionPlan {
  const s = o.solution ?? {};
  const publisher: Required<SolutionPublisher> = {
    ...DEFAULT_PUBLISHER,
    ...(s.publisher ?? {}),
    displayName: s.publisher?.displayName || s.publisher?.uniqueName || DEFAULT_PUBLISHER.displayName,
  } as Required<SolutionPublisher>;
  const p = publisher.prefix.toLowerCase();
  const appPascal = pascal(o.app.appName) || 'App';
  const uniqueName = s.uniqueName || (/^[A-Za-z]/.test(appPascal) ? appPascal : 'App' + appPascal);
  const version = (s.version || '1.0.0.0').split('.').concat(['0', '0', '0']).slice(0, 4).join('.');
  const appLogicalName = `${p}_${appPascal.toLowerCase().slice(0, 40)}_${tag(uniqueName + '/' + o.app.appName)}`;

  const envVars: EnvVarDef[] = [];
  const connectionRefs: ConnectionRefDef[] = [];
  const used = new Set<string>();
  const unique = (base: string) => {
    let n = base.slice(0, 90);
    for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 88)}${i}`;
    used.add(n.toLowerCase());
    return n;
  };

  // Dataverse tables live in the environment itself, so only SharePoint lists need variables.
  const links = (o.sharePoint ?? []).filter((l) => (l.kind ?? 'sharepoint') === 'sharepoint');
  if (links.length) {
    const api = `/providers/microsoft.powerapps/apis/${SHAREPOINT_CONNECTOR}`;
    const sites = [...new Set(links.map((l) => l.site ?? ''))];
    // Lists with no site address share the first site variable.
    const siteNames = new Map<string, string>();
    const named = sites.filter(Boolean);
    const keys = named.length ? named : [''];
    keys.forEach((site, i) => {
      const schemaName = unique(`${p}_${appPascal}Site${keys.length > 1 ? i + 1 : ''}`);
      siteNames.set(site, schemaName);
      envVars.push({
        schemaName,
        displayName: `${o.app.appName} - SharePoint site${keys.length > 1 ? ' ' + (i + 1) : ''}`,
        kind: 'datasource',
        apiId: api,
        parameterKey: 'dataset',
        hint: 'SharePoint site address, like https://contoso.sharepoint.com/sites/Team',
        ...(site ? { value: site } : {}),
      });
    });
    if (!named.length) siteNames.set('', keys.map((k) => siteNames.get(k)!)[0]);
    for (const l of links) {
      const parent = siteNames.get(l.site ?? '') ?? siteNames.get(keys[0])!;
      envVars.push({
        schemaName: unique(`${p}_${pascal(listName(l)) || 'List'}List`),
        displayName: `${o.app.appName} - ${listName(l)} list`,
        kind: 'datasource',
        apiId: api,
        parameterKey: 'table',
        parent,
        hint: `Id (a GUID) of the "${listName(l)}" list on that site: List settings, the List= part of the address`,
      });
    }
  }

  const connectors = new Set<string>();
  if (links.length) connectors.add(SHAREPOINT_CONNECTOR);
  for (const c of o.connectors ?? []) connectors.add(c.replace(/^.*\//, ''));
  for (const c of connectors) {
    const nice = CONNECTOR_NAMES[c] ?? c.replace(/^shared_/, '');
    connectionRefs.push({ logicalName: unique(`${p}_${appPascal}${pascal(nice)}`), displayName: `${o.app.appName} - ${nice}`, connector: c });
  }

  return {
    uniqueName,
    displayName: s.displayName || o.app.appName,
    version,
    description: s.description ?? o.app.settings?.description ?? '',
    publisher,
    appLogicalName,
    envVars,
    connectionRefs,
    flows: o.flows ?? [],
  };
}

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BOM = '\ufeff';

function solutionXml(pl: SolutionPlan): string {
  const pub = pl.publisher;
  const nil = (t: string) => `<${t} xsi:nil="true"></${t}>`;
  const address = (n: number) =>
    `        <Address>\n          <AddressNumber>${n}</AddressNumber>\n          <AddressTypeCode>1</AddressTypeCode>\n` +
    ['City', 'County', 'Country', 'Fax', 'FreightTermsCode', 'ImportSequenceNumber', 'Latitude', 'Line1', 'Line2', 'Line3', 'Longitude', 'Name', 'PostalCode', 'PostOfficeBox', 'PrimaryContactName', 'ShippingMethodCode', 'StateOrProvince', 'Telephone1', 'Telephone2', 'Telephone3', 'TimeZoneRuleVersionNumber', 'UPSZone', 'UTCOffset', 'UTCConversionTimeZoneCode']
      .map((t) => `          ${nil(t)}\n`)
      .join('') +
    '        </Address>\n';
  const roots = [
    ...pl.flows.map((f) => `      <RootComponent type="29" id="{${f.workflowId.toLowerCase()}}" behavior="0" />`),
    ...pl.envVars.map((v) => `      <RootComponent type="380" schemaName="${x(v.schemaName)}" behavior="0" />`),
    `      <RootComponent type="300" schemaName="${x(pl.appLogicalName)}" behavior="0" />`,
  ];
  return (
    '<ImportExportXml version="9.2.26104.168" SolutionPackageVersion="9.2" languagecode="1033" generatedBy="CrmLive" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" OrganizationVersion="9.2.26104.168" OrganizationSchemaType="Standard" CRMServerServiceabilityVersion="9.2.26104.00168">\n' +
    '  <SolutionManifest>\n' +
    `    <UniqueName>${x(pl.uniqueName)}</UniqueName>\n` +
    `    <LocalizedNames>\n      <LocalizedName description="${x(pl.displayName)}" languagecode="1033" />\n    </LocalizedNames>\n` +
    (pl.description ? `    <Descriptions>\n      <Description description="${x(pl.description)}" languagecode="1033" />\n    </Descriptions>\n` : '    <Descriptions />\n') +
    `    <Version>${pl.version}</Version>\n` +
    '    <Managed>0</Managed>\n' +
    '    <Publisher>\n' +
    `      <UniqueName>${x(pub.uniqueName)}</UniqueName>\n` +
    `      <LocalizedNames>\n        <LocalizedName description="${x(pub.displayName)}" languagecode="1033" />\n      </LocalizedNames>\n` +
    '      <Descriptions />\n' +
    `      ${nil('EMailAddress')}\n      ${nil('SupportingWebsiteUrl')}\n` +
    `      <CustomizationPrefix>${x(pub.prefix.toLowerCase())}</CustomizationPrefix>\n` +
    `      <CustomizationOptionValuePrefix>${pub.optionValuePrefix}</CustomizationOptionValuePrefix>\n` +
    '      <Addresses>\n' + address(1) + address(2) + '      </Addresses>\n' +
    '    </Publisher>\n' +
    `    <RootComponents>\n${roots.join('\n')}\n    </RootComponents>\n` +
    '    <MissingDependencies />\n' +
    '  </SolutionManifest>\n' +
    '</ImportExportXml>'
  );
}

/** The app's Tags, as Studio writes them in customizations.xml. */
function appTags(o: MsappOptions): string {
  const first = o.screens[0];
  const layout = o.layout ?? resolveLayout({ fit: o.responsive === false ? 'fixed' : 'responsive', size: 'design', orientation: 'auto', device: 'any', lockOrientation: 'auto' }, [{ name: first.name, width: first.width, height: first.height }]);
  const phone = layout.device === 'phone';
  const portraitOk = !layout.lockOrientation || layout.orientation === 'portrait';
  const landscapeOk = !layout.lockOrientation || layout.orientation === 'landscape';
  const hasComponent = o.screens.some((s) => (s.components ?? []).length > 0);
  return JSON.stringify({
    primaryDeviceWidth: String(layout.width),
    primaryDeviceHeight: String(layout.height),
    supportsPortrait: String(portraitOk),
    supportsLandscape: String(landscapeOk),
    primaryFormFactor: phone ? 'Phone' : 'Tablet',
    showStatusBar: 'false',
    publisherVersion: '3.26084.8',
    minimumRequiredApiVersion: '2.2.0',
    hasComponent: String(hasComponent),
    hasUnlockedComponent: String(hasComponent),
    isUnifiedRootApp: 'false',
  });
}

function customizationsXml(pl: SolutionPlan, o: SolutionOptions, now: Date): string {
  const app = o.app;
  const color = hexToRgba(app.settings?.color) ?? 'RGBA(0,176,240,1)';
  const deps = [
    ...pl.flows.map((f) => ({ dependencyid: f.workflowId.toLowerCase(), componenttype: 29, componenttypeplatformname: 'Workflow' })),
    ...pl.envVars.map((v) => ({ logicalname: v.schemaName, componenttype: 380, componenttypeplatformname: 'EnvironmentVariableDefinition' })),
  ];
  const nil = (t: string) => `<${t} xsi:nil="true"></${t}>`;
  const workflows = pl.flows
    .map((f) => {
      const id = f.workflowId.toLowerCase();
      return (
        `    <Workflow WorkflowId="{${id}}" Name="${x(f.displayName)}">\n` +
        `      <JsonFileName>/${flowFile(f)}</JsonFileName>\n` +
        '      <Type>1</Type>\n      <Subprocess>0</Subprocess>\n      <Category>5</Category>\n      <Mode>0</Mode>\n      <Scope>4</Scope>\n' +
        '      <OnDemand>0</OnDemand>\n      <TriggerOnCreate>0</TriggerOnCreate>\n      <TriggerOnDelete>0</TriggerOnDelete>\n      <AsyncAutodelete>0</AsyncAutodelete>\n' +
        '      <SyncWorkflowLogOnFailure>0</SyncWorkflowLogOnFailure>\n      <StateCode>1</StateCode>\n      <StatusCode>2</StatusCode>\n      <RunAs>1</RunAs>\n' +
        '      <IsTransacted>1</IsTransacted>\n      <IntroducedVersion>1.0.0.0</IntroducedVersion>\n      <IsCustomizable>1</IsCustomizable>\n' +
        '      <BusinessProcessType>0</BusinessProcessType>\n      <IsCustomProcessingStepAllowedForOtherPublishers>1</IsCustomProcessingStepAllowedForOtherPublishers>\n' +
        '      <ModernFlowType>0</ModernFlowType>\n      <PrimaryEntity>none</PrimaryEntity>\n' +
        `      <LocalizedNames>\n        <LocalizedName languagecode="1033" description="${x(f.displayName)}" />\n      </LocalizedNames>\n` +
        '    </Workflow>\n'
      );
    })
    .join('');
  const refs = pl.connectionRefs
    .map(
      (c) =>
        `    <connectionreference connectionreferencelogicalname="${x(c.logicalName)}">\n` +
        `      <connectionreferencedisplayname>${x(c.displayName)}</connectionreferencedisplayname>\n` +
        `      <connectorid>/providers/Microsoft.PowerApps/apis/${x(c.connector)}</connectorid>\n` +
        '      <iscustomizable>1</iscustomizable>\n      <promptingbehavior>0</promptingbehavior>\n      <statecode>0</statecode>\n      <statuscode>1</statuscode>\n' +
        '    </connectionreference>\n',
    )
    .join('');
  return (
    '<ImportExportXml xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" OrganizationVersion="9.2.26104.168" OrganizationSchemaType="Standard" CRMServerServiceabilityVersion="9.2.26104.00168">\n' +
    '  <Entities></Entities>\n  <Roles></Roles>\n' +
    (workflows ? `  <Workflows>\n${workflows}  </Workflows>\n` : '  <Workflows></Workflows>\n') +
    '  <FieldSecurityProfiles></FieldSecurityProfiles>\n  <Templates />\n  <EntityMaps />\n  <EntityRelationships />\n  <OrganizationSettings />\n  <optionsets />\n  <CustomControls />\n  <EntityDataProviders />\n' +
    '  <CanvasApps>\n    <CanvasApp>\n' +
    `      <Name>${x(pl.appLogicalName)}</Name>\n` +
    `      <AppVersion>${now.toISOString().replace(/\.\d+Z$/, 'Z')}</AppVersion>\n` +
    '      <Status>Ready</Status>\n' +
    '      <CreatedByClientVersion>3.26084.8.0</CreatedByClientVersion>\n      <MinClientVersion>3.26084.8.0</MinClientVersion>\n' +
    `      <Tags>${x(appTags(app))}</Tags>\n` +
    '      <IsCdsUpgraded>0</IsCdsUpgraded>\n' +
    `      ${nil('GalleryItemId')}\n` +
    `      <BackgroundColor>${color}</BackgroundColor>\n` +
    `      <DisplayName>${x(app.appName)}</DisplayName>\n` +
    (app.settings?.description ? `      <Description>${x(app.settings.description.slice(0, 2000))}</Description>\n` : `      ${nil('Description')}\n`) +
    `      ${nil('CommitMessage')}\n      ${nil('Publisher')}\n` +
    '      <AuthorizationReferences>[]</AuthorizationReferences>\n' +
    '      <ConnectionReferences>{}</ConnectionReferences>\n' +
    '      <DatabaseReferences>{}</DatabaseReferences>\n' +
    '      <AppComponents>[]</AppComponents>\n      <AppComponentDependencies>[]</AppComponentDependencies>\n' +
    '      <CanConsumeAppPass>0</CanConsumeAppPass>\n      <CanvasAppType>0</CanvasAppType>\n      <BypassConsent>0</BypassConsent>\n      <AdminControlBypassConsent>0</AdminControlBypassConsent>\n' +
    `      ${nil('EmbeddedApp')}\n` +
    '      <IntroducedVersion>1.0</IntroducedVersion>\n' +
    `      <CdsDependencies>${x(JSON.stringify({ cdsdependencies: deps }))}</CdsDependencies>\n` +
    '      <IsCustomizable>1</IsCustomizable>\n' +
    `      <DocumentUri>/CanvasApps/${x(pl.appLogicalName)}_DocumentUri.msapp</DocumentUri>\n` +
    '    </CanvasApp>\n  </CanvasApps>\n' +
    (refs ? `  <connectionreferences>\n${refs}  </connectionreferences>\n` : '') +
    '  <Languages>\n    <Language>1033</Language>\n  </Languages>\n' +
    '</ImportExportXml>'
  );
}

function envVarXml(v: EnvVarDef): string {
  return (
    `<environmentvariabledefinition schemaname="${x(v.schemaName)}">\n` +
    (v.apiId ? `  <apiid>${x(v.apiId)}</apiid>\n` : '') +
    `  <displayname default="${x(v.displayName)}">\n    <label description="${x(v.displayName)}" languagecode="1033" />\n  </displayname>\n` +
    `  <description default="${x(v.hint)}">\n    <label description="${x(v.hint)}" languagecode="1033" />\n  </description>\n` +
    '  <introducedversion>1.0.0.0</introducedversion>\n  <iscustomizable>1</iscustomizable>\n  <isrequired>0</isrequired>\n' +
    (v.parameterKey ? `  <parameterkey>${v.parameterKey}</parameterkey>\n` : '') +
    (v.parent ? `  <parentdefinitionid>\n    <schemaname>${x(v.parent)}</schemaname>\n  </parentdefinitionid>\n` : '') +
    '  <secretstore>0</secretstore>\n' +
    `  <type>${ENV_TYPE[v.kind]}</type>\n` +
    '</environmentvariabledefinition>'
  );
}

function flowFile(f: SolutionFlow): string {
  return `Workflows/${f.displayName.replace(/[^A-Za-z0-9]/g, '') || 'Flow'}-${f.workflowId.toUpperCase()}.json`;
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/octet-stream" /><Default Extension="json" ContentType="application/octet-stream" /><Default Extension="msapp" ContentType="application/octet-stream" /></Types>';

const utf8 = (s: string) => new TextEncoder().encode(s);

/** The files of the solution zip. */
export function solutionFiles(o: SolutionOptions): ZipEntry[] {
  const pl = solutionPlan(o);
  const now = o.app.now ?? new Date();
  const msapp = zipStore(msappFiles(o.app), now);
  const files: ZipEntry[] = [
    { name: '[Content_Types].xml', data: utf8(BOM + CONTENT_TYPES) },
    { name: 'solution.xml', data: utf8(solutionXml(pl)) },
    { name: 'customizations.xml', data: utf8(customizationsXml(pl, o, now)) },
    { name: `CanvasApps/${pl.appLogicalName}_DocumentUri.msapp`, data: msapp },
  ];
  for (const v of pl.envVars) files.push({ name: `environmentvariabledefinitions/${v.schemaName}/environmentvariabledefinition.xml`, data: utf8(envVarXml(v)) });
  for (const f of pl.flows) files.push({ name: flowFile(f), data: utf8(typeof f.json === 'string' ? f.json : JSON.stringify(f.json)) });
  return files;
}

/** The solution zip as bytes. */
export function buildSolution(o: SolutionOptions): Uint8Array {
  return zipStore(solutionFiles(o), o.app.now);
}

export interface DeploymentSettings {
  EnvironmentVariables: { SchemaName: string; Value: string }[];
  ConnectionReferences: { LogicalName: string; ConnectionId: string; ConnectorId: string }[];
}

/** A deployment settings file (the format `pac solution create-settings` writes and
 *  `pac solution import --settings-file` reads). Known values are filled in; the rest are blank. */
export function deploymentSettings(pl: SolutionPlan, values: Record<string, string> = {}): DeploymentSettings {
  return {
    EnvironmentVariables: pl.envVars.map((v) => ({ SchemaName: v.schemaName, Value: values[v.schemaName] ?? v.value ?? '' })),
    ConnectionReferences: pl.connectionRefs.map((c) => ({ LogicalName: c.logicalName, ConnectionId: values[c.logicalName] ?? '', ConnectorId: `/providers/Microsoft.PowerApps/apis/${c.connector}` })),
  };
}

/** Steps to bring the solution into an environment, for the report and the README. */
export function solutionSteps(pl: SolutionPlan, zipName: string): string[] {
  const steps = [
    `Import ${zipName}: in make.powerapps.com open Solutions > Import solution, or run pac solution import --path ${zipName} --settings-file deploymentSettings.dev.json.`,
  ];
  if (pl.connectionRefs.length) steps.push(`Pick a connection for ${pl.connectionRefs.map((c) => c.displayName).join(', ')} when the import asks (or put its id in ConnectionId in the settings file).`);
  if (pl.envVars.length) steps.push(`Fill in the environment variables when the import asks (or in the settings file): ${pl.envVars.map((v) => v.schemaName).join(', ')}.`);
  if (pl.envVars.some((v) => v.parameterKey === 'table'))
    steps.push('Add each SharePoint list in Studio (Data > Add data > SharePoint). When Studio offers environment variables for the site and list, pick this solution\'s ones, so test and prod point at their own lists.');
  if (pl.flows.length) {
    const names = pl.flows.map((f) => `"${f.displayName}"`).join(', ');
    steps.push(`The solution brings the flow${pl.flows.length > 1 ? 's' : ''} ${names}, turned on. In Studio, add ${pl.flows.length > 1 ? 'each' : 'it'} once (Power Automate pane > Add flow) so the app's Run calls connect. Each starter flow only answers the app: open it in Power Automate and add your own steps before the response.`);
  }
  return steps;
}
