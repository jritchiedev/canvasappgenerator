// Data names in Figma: a layer named like {Orders.Title} says which data field it shows, and a
// list named {Orders} says which table it lists. The converter uses them to name gallery columns
// after the real fields, so pointing a gallery's Items at the real source is the only edit needed.

export interface DataRef {
  /** Table or data source name, e.g. Orders. */
  source: string;
  /** Column name, e.g. Title; null when the layer names a whole table ({Orders}). */
  field: string | null;
}

/** One place where generated controls expect data, for the maker's checklist. */
export interface DataBinding {
  /** Control name in Power Apps. */
  control: string;
  /** Property that holds sample values now and should read from the source. */
  property: string;
  source: string | null;
  field: string | null;
  /** What to do in Studio, in a sentence. */
  todo: string;
  /** Already reads a linked SharePoint list (it works once the list is added in Studio). */
  linked?: boolean;
  /** Works as generated: nothing left to do in Studio beyond adding the list. */
  done?: boolean;
}

const PART = String.raw`[A-Za-z_][A-Za-z0-9_ ]*?`;
const REF = new RegExp(String.raw`\{\s*(${PART})\s*(?:\.\s*(${PART})\s*)?\}`);

/** The {Source.Field} or {Source} written in a layer name, if any. */
export function parseDataName(name: string | null | undefined): DataRef | null {
  if (!name) return null;
  const m = name.match(REF);
  if (!m) return null;
  return { source: m[1].trim(), field: m[2]?.trim() || null };
}

/** The layer name without its {…} data part, for control names and labels. */
export function stripDataName(name: string): string {
  return name.replace(new RegExp(REF.source, 'g'), ' ').replace(/\s+/g, ' ').trim();
}

/** A Power Fx identifier: plain when it can be, otherwise in single quotes ('Due Date'). */
export function fxIdent(s: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
}

/** Power Fx block comment, safe for any text. */
export const fxComment = (s: string) => `/* ${s.replace(/\*\//g, '* /')} */`;
