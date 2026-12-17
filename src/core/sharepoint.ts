// SharePoint lists as data sources inside the .msapp, written the way Studio writes them: an entry in
// References/DataSources.json holding the SharePoint connector's description of the list, and a
// connection in Properties.json LocalConnectionReferences. See docs/STUDIO-FORMATS.md.

export const SHAREPOINT_API = '/providers/microsoft.powerapps/apis/shared_sharepointonline';

/** SharePoint column kinds the converter knows (SharePoint's TypeAsString, simplified). */
export type SpColumnType = 'text' | 'note' | 'number' | 'currency' | 'date' | 'datetime' | 'boolean' | 'choice' | 'person';

export interface SpColumn {
  /** Display name, as formulas use it: 'Due Date'. */
  title: string;
  /** Internal name, as SharePoint stores it: Due_x0020_Date. Defaults to the encoded title. */
  internalName?: string;
  type: SpColumnType;
  required?: boolean;
  /** Choice column options. */
  choices?: string[];
  /** SharePoint's field id; only used to tie choice and person values to their column. */
  id?: string;
}

export interface SpList {
  /** Name formulas use for the list (the Data panel name): usually the list's title. */
  name: string;
  /** Site address: https://contoso.sharepoint.com/sites/Sales */
  site: string;
  /** The list's id (a GUID). Studio refers to lists by id, not title. */
  listId: string;
  /** The list's title in SharePoint; defaults to name. */
  title?: string;
  columns: SpColumn[];
  /** Environment variables for the site and the list (solution-aware apps). */
  siteVariable?: string;
  listVariable?: string;
}

/** SharePoint's internal name for a new column title: spaces and symbols become _x0020_ style codes. */
export function spInternalName(title: string): string {
  return title.replace(/[^A-Za-z0-9_]/g, (c) => `_x${c.charCodeAt(0).toString(16).padStart(4, '0')}_`).slice(0, 32);
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isGuid = (s: string) => GUID.test(s.trim().replace(/^\{|\}$/g, ''));

/** A stable GUID-shaped id from text, so the same list always gives the same file. */
export function stableGuid(seed: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193, h3 = 0x9e3779b9, h4 = 0x85ebca6b;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); h3 = Math.imul(h3 ^ c, 3266489917); h4 = Math.imul(h4 ^ c, 668265263);
  }
  const hex = [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${'89ab'[parseInt(hex[16], 16) & 3]}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

type J = Record<string, unknown>;
const odataType: J = { title: '@odata.type', 'x-ms-visibility': 'internal', type: 'string', 'x-ms-permission': 'read-only' };
const CMP = ['eq', 'gt', 'ge', 'lt', 'le', 'ne'];
const dyn = (id: string, path: string, title: string) => ({
  operationId: 'GetEntityValues',
  parameters: { dataset: { parameter: 'dataset' }, table: { parameter: 'table' }, id },
  'value-path': path,
  'value-title': title,
  'value-collection': 'value',
});

function person(title: string, description: string, perm: string, id: string, site: string): J {
  const p = (t: string, d: string, extra: J = {}) => ({ title: t, type: 'string', description: d, 'x-ms-permission': 'read-only', ...extra });
  return {
    title, description, type: 'object', 'x-ms-permission': perm, 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: ['eq'] },
    properties: {
      '@odata.type': { ...odataType, 'x-ms-permission': perm },
      Claims: { title: 'Claims', type: 'string', 'x-ms-permission': perm, 'x-ms-dynamic-values': dyn(id, 'Claims', 'DisplayName') },
      DisplayName: p('DisplayName', 'The name of the person.', { 'x-ms-capabilities': { 'x-ms-sp': { OdataQueryName: 'Title' }, filterFunctions: ['eq', 'startswith'] } }),
      Email: p('Email', 'Email address of the person.', { format: 'email', 'x-ms-capabilities': { 'x-ms-sp': { OdataQueryName: 'EMail' }, filterFunctions: ['eq', 'startswith'] } }),
      Picture: p('Picture', 'Link to a picture of the person.', { format: 'uri', 'x-ms-media-kind': 'image', 'x-ms-media-default-folder-path': new URL(site).pathname, 'x-ms-media-base-url': site }),
      Department: p('Department', 'Department name of the person.'),
      JobTitle: p('JobTitle', 'Job title of the person.'),
    },
    'x-ms-displayFormat': { titleProperty: 'DisplayName', subtitleProperty: 'Email', thumbnailProperty: 'Picture' },
  };
}

const sys = (title: string, description: string, type = 'string', extra: J = {}): J => ({ title, description, type, 'x-ms-permission': 'read-only', 'x-ms-sort': 'none', ...extra });

/** The SharePoint connector's description of a list (Studio's DataEntityMetadataJson). */
export function listMetadata(l: SpList): J {
  const props: J = {};
  const rel: J = {};
  const refs: J = {};
  const lookup = (key: string, path = key) => { refs[key] = { lookupEndpoint: { path: `/tables/${l.listId}/entities/${path}`, capabilities: { searchable: true, requiresSearch: false } } }; };
  props.ID = { title: 'ID', description: 'List item id. Use this value for specifying the item to act on in other list related actions.', type: 'integer', format: 'int64', 'x-ms-keyType': 'primary', 'x-ms-keyOrder': 1, 'x-ms-permission': 'read-only', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: ['eq'] } };
  const required: string[] = [];
  const cols = l.columns.some((c) => (c.internalName ?? '') === 'Title' || c.title === 'Title') ? l.columns : [{ title: 'Title', internalName: 'Title', type: 'text' as const }, ...l.columns];
  for (const c of cols) {
    const key = c.internalName || (c.title === 'Title' ? 'Title' : spInternalName(c.title));
    const id = c.id ?? stableGuid(`${l.listId}/${key}`);
    if (c.required) required.push(key);
    const base: J = { title: c.title, 'x-ms-permission': 'read-write' };
    switch (c.type) {
      case 'note':
        props[key] = { ...base, type: 'string', 'x-ms-sort': 'none' };
        break;
      case 'number':
      case 'currency':
        props[key] = { ...base, type: 'number', format: 'double', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: CMP }, maximum: 1.7976931348623157e308, minimum: -1.7976931348623157e308 };
        break;
      case 'date':
      case 'datetime':
        props[key] = { ...base, type: 'string', format: c.type === 'date' ? 'date' : 'date-time', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: CMP } };
        break;
      case 'boolean':
        props[key] = { ...base, type: 'boolean', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: ['eq', 'ne'] } };
        break;
      case 'choice':
        props[`${key}#Id`] = { title: `${c.title} Id`, type: 'integer', format: 'int64', 'x-ms-permission': 'read-only', 'x-ms-visibility': 'internal' };
        props[key] = {
          ...base, type: 'object', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { 'x-ms-sp': { IsChoice: true }, filterFunctions: ['eq'] },
          properties: {
            '@odata.type': { ...odataType, 'x-ms-permission': 'read-write' },
            Value: { title: 'Value', type: 'string', ...(c.choices?.length ? { default: c.choices[0] } : {}), 'x-ms-dynamic-values': dyn(id, 'Value', 'Value') },
            Id: { title: 'Id', type: 'integer', format: 'int64', 'x-ms-visibility': 'internal', default: 0, 'x-ms-permission': 'read-only' },
          },
          'x-ms-displayFormat': { titleProperty: 'Value' },
        };
        rel[key] = { targetEntity: key, referentialConstraints: { [`${key}#Id`]: { referencedProperty: 'Id' } } };
        lookup(key);
        break;
      case 'person':
        props[`${key}#Claims`] = { title: `${c.title} Claims`, type: 'string', 'x-ms-permission': 'read-write', 'x-ms-visibility': 'internal' };
        props[key] = { ...person(c.title, '', 'read-write', id, l.site), description: undefined };
        delete (props[key] as J).description;
        rel[key] = { targetEntity: key, referentialConstraints: { [`${key}#Claims`]: { referencedProperty: 'Claims' } } };
        lookup(key);
        break;
      default:
        props[key] = { ...base, type: 'string', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: ['eq', 'startswith'] }, maxLength: 255 };
    }
  }
  props.Modified = { title: 'Modified', description: 'When this item was last changed.', type: 'string', format: 'date-time', 'x-ms-permission': 'read-only', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: CMP } };
  props.Created = { title: 'Created', description: 'When this item was created.', type: 'string', format: 'date-time', 'x-ms-permission': 'read-only', 'x-ms-sort': 'asc,desc', 'x-ms-capabilities': { filterFunctions: CMP } };
  for (const [k, t, d] of [['Author', 'Created By', 'The user who created this item.'], ['Editor', 'Modified By', 'The user who last changed this item.']]) {
    props[`${k}#Claims`] = { title: `${t} Claims`, type: 'string', description: `Internal identifier for ${d.slice(4, -1)}.`, 'x-ms-permission': 'read-only', 'x-ms-visibility': 'internal' };
    props[k] = person(t, d, 'read-only', stableGuid(`${l.listId}/${k}`), l.site);
    rel[k] = { targetEntity: k, referentialConstraints: { [`${k}#Claims`]: { referencedProperty: 'Claims' } } };
    lookup(k);
  }
  props['{Identifier}'] = sys('Identifier', 'Value that can be used in file related actions for selecting a file.');
  props['{IsFolder}'] = sys('Is folder', 'True when the item is a folder, false otherwise.', 'boolean');
  props['{Link}'] = sys('Link to item', 'Link that can be used to get to the file or list item. Only people with permissions to the item will be able to open the link.');
  props['{Name}'] = sys('Name', 'File name of the item in document libraries, display name of the item in lists.');
  props['{FilenameWithExtension}'] = sys('File name with extension', 'For libraries, returns file name including extension. For lists, returns the title property.');
  props['{Path}'] = sys('Folder path', 'Path to the folder the item is in, relative to the site address.');
  props['{FullPath}'] = sys('Full Path', 'Full path of an item or a folder or a file');
  props['{HasAttachments}'] = sys('Has attachments', 'Indicates the presence of attachments in the item.', 'boolean');
  props['{VersionNumber}'] = sys('Version number', 'The version number of the file or the list item.');
  const unsortable = Object.keys(props).filter((k) => k.startsWith('{') || (props[k] as J)['x-ms-sort'] === 'none');
  const shown = cols.map((c) => c.internalName || (c.title === 'Title' ? 'Title' : spInternalName(c.title)));
  return {
    name: l.listId,
    title: l.title ?? l.name,
    'x-ms-permission': 'read-write',
    'x-ms-capabilities': {
      sortRestrictions: { sortable: true, unsortableProperties: unsortable },
      filterRestrictions: { filterable: true, nonFilterableProperties: unsortable },
      isOnlyServerPagable: true,
      filterFunctionSupport: ['and', 'or', 'eq', 'startswith', 'gt', 'ge', 'lt', 'le', 'ne'],
      serverPagingOptions: ['top', 'skiptoken'],
      odataVersion: 3,
    },
    schema: {
      type: 'array',
      items: {
        type: 'object',
        required,
        properties: props,
        'x-ms-relationships': rel,
        'x-ms-displayFormat': { propertiesDisplayOrder: shown, propertiesCompactDisplayOrder: shown, propertiesTabularDisplayOrder: shown },
      },
    },
    referencedEntities: refs,
    webUrl: `${l.site.replace(/\/+$/, '')}/Lists/${encodeURIComponent((l.title ?? l.name).replace(/\s+/g, ''))}/AllItems.aspx`,
  };
}

/** Internal name to display name for every column, as Studio keeps it. */
function nameMapping(meta: J): Record<string, string> {
  const props = ((meta.schema as J).items as J).properties as Record<string, J>;
  return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, String(v.title)]));
}

/** The entry for References/DataSources.json. */
export function listDataSource(l: SpList, now: Date): J {
  const meta = listMetadata(l);
  return {
    Name: l.name,
    IsSampleData: false,
    IsWritable: true,
    Type: 'ConnectedDataSourceInfo',
    DatasetName: l.site.replace(/\/+$/, ''),
    TableName: l.listId,
    ApiId: SHAREPOINT_API,
    EncodeDataset: true,
    CdpRevision: { RevisionNumber: 1, BaseUrl: '/', LastChangedTimeString: now.toISOString().replace('Z', '0000Z') },
    DataEntityMetadataJson: { [l.listId]: JSON.stringify(meta) },
    ConnectedDataSourceInfoNameMapping: nameMapping(meta),
  };
}

/** The SharePoint connection for Properties.json LocalConnectionReferences, keyed by its id. */
export function sharePointConnection(lists: SpList[], connectionId?: string): Record<string, J> {
  const id = stableGuid('sharepoint/' + lists.map((l) => l.listId).join(','));
  const datasets: J = {};
  for (const l of lists) {
    const site = l.site.replace(/\/+$/, '');
    const key = l.siteVariable ? `${site}_${l.siteVariable}` : site;
    const ds = (datasets[key] ??= { dataSources: {} as J, ...(l.siteVariable ? { datasetOverride: { name: site, environmentVariableName: l.siteVariable } } : {}) }) as J;
    (ds.dataSources as J)[l.name] = { tableName: l.listId, ...(l.listVariable ? { tableNameOverride: { name: l.listId, environmentVariableName: l.listVariable } } : {}) };
  }
  return {
    [id]: {
      id,
      connectionInstanceId: `${SHAREPOINT_API}/connections/${connectionId ?? id.replace(/-/g, '')}`,
      dataSources: lists.map((l) => l.name),
      datasets,
      dependencies: {},
      dependents: [],
      connectionRef: { id: SHAREPOINT_API, displayName: 'SharePoint', apiTier: 'Standard', iconUri: '', parameterHints: {}, parameterHintsV2: {} },
      appActions: [],
    },
  };
}
