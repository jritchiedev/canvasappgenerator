// SharePoint lists for {Source} names in Figma. A list in the design named {Orders} can be linked
// to a SharePoint list: the gallery then reads the list itself and each {Orders.Field} layer shows
// that column, written the way its column type needs (a choice shows .Value, a person .DisplayName).
//
// The app file does not carry the connection. Studio marks a list that arrives inside a generated
// file as "Not connected", so the maker adds each list once in Studio (Data > Add data >
// SharePoint) under the same name, and every formula works at once (tested 17 December 2026).

/** SharePoint column kinds the converter knows (SharePoint's TypeAsString, simplified). */
export const SP_COLUMN_TYPES = ['text', 'note', 'number', 'currency', 'date', 'datetime', 'boolean', 'choice', 'person', 'lookup', 'hyperlink'] as const;
export type SpColumnType = (typeof SP_COLUMN_TYPES)[number];

/** Plain names for the column types, for pickers. */
export const SP_COLUMN_LABELS: Record<SpColumnType, string> = {
  text: 'Single line of text',
  note: 'Multiple lines of text',
  number: 'Number',
  currency: 'Currency',
  date: 'Date',
  datetime: 'Date and time',
  boolean: 'Yes/No',
  choice: 'Choice',
  person: 'Person',
  lookup: 'Lookup',
  hyperlink: 'Hyperlink',
};

export interface SpField {
  /** Column name as Power Apps shows it (its display name), when it differs from the Figma field. */
  column?: string;
  type?: SpColumnType;
}

/** One {Source} name in the design linked to a SharePoint list. */
export interface SpLink {
  /** The {Source} name used in Figma layer names. */
  source: string;
  /** The list's name in Power Apps (its title in SharePoint). Defaults to source. */
  list?: string;
  /** Site address, for the "add your list" steps: https://contoso.sharepoint.com/sites/Sales */
  site?: string;
  /** Figma field name -> column. Fields not listed are single line text columns of the same name. */
  fields?: Record<string, SpField>;
}

export type SpLinks = SpLink[];

export function findLink(links: SpLinks | undefined, source: string | null | undefined): SpLink | null {
  if (!links || !source) return null;
  const s = source.trim().toLowerCase();
  return links.find((l) => l.source.trim().toLowerCase() === s) ?? null;
}

export const listName = (l: SpLink) => l.list?.trim() || l.source.trim();

/** The column a Figma field maps to, and its type. */
export function fieldColumn(l: SpLink, field: string): { column: string; type: SpColumnType } {
  const key = Object.keys(l.fields ?? {}).find((k) => k.toLowerCase() === field.toLowerCase());
  const f = key ? l.fields![key] : undefined;
  return { column: f?.column?.trim() || field, type: f?.type ?? 'text' };
}

const ident = (s: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`);

/** The list as a Power Fx name: Orders or 'Approval Requests'. */
export const listIdent = (l: SpLink) => ident(listName(l));

/** Formula that shows a column as text, given the record (ThisItem, First(Orders), ...). */
export function displayFx(record: string, column: string, type: SpColumnType): string {
  const v = `${record}.${ident(column)}`;
  switch (type) {
    case 'number':
      return `Text(${v})`;
    case 'currency':
      return `Text(${v}, "#,##0.00")`;
    case 'date':
      return `Text(${v}, DateTimeFormat.ShortDate)`;
    case 'datetime':
      return `Text(${v}, DateTimeFormat.ShortDateTime)`;
    case 'boolean':
      return `If(${v}, "Yes", "No")`;
    case 'choice':
    case 'lookup':
      return `${v}.Value`;
    case 'person':
      return `${v}.DisplayName`;
    default:
      return v;
  }
}

/** Formula for a control property bound to a column: text for labels, the raw value for inputs. */
export function propertyFx(l: SpLink, record: string, field: string, property: string): string {
  const { column, type } = fieldColumn(l, field);
  const raw = `${record}.${ident(column)}`;
  if (property === 'Items') return type === 'choice' || type === 'lookup' ? `Choices(${listIdent(l)}.${ident(column)})` : `Distinct(${listIdent(l)}, ${ident(column)})`;
  if (property === 'DefaultDate') return type === 'date' || type === 'datetime' ? raw : `DateValue(${displayFx(record, column, type)})`;
  if (property === 'Default' && type === 'boolean') return raw;
  if (property === 'Image') return type === 'hyperlink' ? raw : displayFx(record, column, type);
  return displayFx(record, column, type);
}

/** A text column a search box can filter with StartsWith and stay delegable on SharePoint. */
export function searchColumn(l: SpLink, fields: string[]): string | null {
  const cols = fields.map((f) => fieldColumn(l, f)).filter((c) => c.type === 'text');
  return (cols.find((c) => c.column.toLowerCase() === 'title') ?? cols[0])?.column ?? null;
}

/** Steps for the maker: add each linked list in Studio under the name the formulas use. */
export function addListSteps(links: SpLinks): string[] {
  return links.map((l) => {
    const where = l.site ? ` (${l.site})` : '';
    return `Add the SharePoint list "${listName(l)}": in Studio open Data > Add data > SharePoint, choose its site${where} and tick the list. The screens that use it show live data as soon as it is added.`;
  });
}

/** Reads links (from a file or a saved setting) and says what is wrong with them. */
export function parseLinks(json: unknown): { links: SpLinks; errors: string[] } {
  const errors: string[] = [];
  const holder = json as { sharePoint?: unknown } | null;
  const raw = Array.isArray(json) ? json : holder && typeof holder === 'object' && Array.isArray(holder.sharePoint) ? holder.sharePoint : null;
  if (!raw) return { links: [], errors: ['Expected a list of links, like [{"source": "Orders", "list": "Orders", "fields": {"Status": "choice"}}].'] };
  const links: SpLinks = [];
  raw.forEach((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    if (typeof o.source !== 'string' || !o.source.trim()) {
      errors.push(`Link ${i + 1}: "source" (the {Source} name in Figma) is missing.`);
      return;
    }
    if (o.list != null && typeof o.list !== 'string') errors.push(`Link ${i + 1}: "list" must be text.`);
    if (o.site != null && (typeof o.site !== 'string' || !/^https:\/\/[^/]+\.sharepoint\.(com|us|de|cn)(\/|$)/i.test(o.site)))
      errors.push(`Link ${i + 1}: "site" should look like https://contoso.sharepoint.com/sites/Sales.`);
    const fields: Record<string, SpField> = {};
    if (o.fields && typeof o.fields === 'object') {
      for (const [k, v] of Object.entries(o.fields as Record<string, unknown>)) {
        const f = (typeof v === 'string' ? { type: v } : v ?? {}) as Record<string, unknown>;
        if (f.type != null && !SP_COLUMN_TYPES.includes(f.type as SpColumnType)) {
          errors.push(`Link ${i + 1}, field ${k}: type must be one of ${SP_COLUMN_TYPES.join(', ')}.`);
          continue;
        }
        const column = typeof f.column === 'string' && f.column.trim() ? f.column.trim() : undefined;
        fields[k] = { ...(column ? { column } : {}), ...(f.type ? { type: f.type as SpColumnType } : {}) };
      }
    }
    links.push({
      source: o.source.trim(),
      ...(typeof o.list === 'string' && o.list.trim() ? { list: o.list.trim() } : {}),
      ...(typeof o.site === 'string' && o.site ? { site: o.site.replace(/\/+$/, '') } : {}),
      ...(Object.keys(fields).length ? { fields } : {}),
    });
  });
  return { links, errors };
}

const TYPE_WORDS: Record<string, SpColumnType> = {
  text: 'text', 'single line of text': 'text', note: 'note', 'multiple lines of text': 'note', number: 'number', currency: 'currency',
  date: 'date', datetime: 'datetime', 'date and time': 'datetime', boolean: 'boolean', 'yes/no': 'boolean', yesno: 'boolean',
  choice: 'choice', person: 'person', 'person or group': 'person', lookup: 'lookup', hyperlink: 'hyperlink', link: 'hyperlink', url: 'hyperlink',
};

/** Column types written as plain text: "Status: Choice, Owner: Person (Requested By), Due: Date". */
export function parseFieldList(text: string): { fields: Record<string, SpField>; errors: string[] } {
  const fields: Record<string, SpField> = {};
  const errors: string[] = [];
  for (const part of text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^([^:()]+?)\s*:\s*([^()]+?)\s*(?:\(\s*([^()]+?)\s*\))?$/);
    const type = m && TYPE_WORDS[m[2].trim().toLowerCase()];
    if (!m || !type) {
      errors.push(`"${part}": write it as Field: type, for example Status: Choice (types: ${Object.values(SP_COLUMN_LABELS).join(', ')}).`);
      continue;
    }
    fields[m[1].trim()] = { type, ...(m[3] ? { column: m[3].trim() } : {}) };
  }
  return { fields, errors };
}

/** The opposite of parseFieldList, for showing saved links. */
export function formatFieldList(fields: Record<string, SpField> | undefined): string {
  return Object.entries(fields ?? {})
    .map(([k, f]) => `${k}: ${SP_COLUMN_LABELS[f.type ?? 'text']}${f.column && f.column !== k ? ` (${f.column})` : ''}`)
    .join(', ');
}

/** Links written one per line: "Orders = Order Requests | Status: Choice, Owner: Person". */
export function parseLinkLines(text: string): { links: SpLinks; errors: string[] } {
  const links: SpLinks = [];
  const errors: string[] = [];
  for (const line of text.split('\n').map((s) => s.trim()).filter(Boolean)) {
    const [head, types = ''] = line.split('|');
    const [src, list = ''] = head.split('=');
    const source = src.trim().replace(/^\{|\}$/g, '').trim();
    if (!source) {
      errors.push(`"${line}": start with the {Source} name from Figma, for example Orders = Order Requests.`);
      continue;
    }
    const f = parseFieldList(types);
    errors.push(...f.errors.map((e) => `${source}: ${e}`));
    links.push({ source, ...(list.trim() ? { list: list.trim() } : {}), ...(Object.keys(f.fields).length ? { fields: f.fields } : {}) });
  }
  return { links, errors };
}
