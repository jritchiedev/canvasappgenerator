// Reads and merges App.Formulas text, so formulas from several conversions (or ones already
// in the app) combine into one set instead of replacing each other.

export interface FormulaEntry {
  name: string;
  /** Comment and blank lines just before the formula. */
  lead: string;
  /** `Name = expr;` */
  code: string;
  /** Comment on the same line after the `;`. */
  trail: string;
  /** Figma variable id from a `// fig:<id>` marker, if any. */
  figId: string | null;
}

export interface ParsedFormulas {
  entries: FormulaEntry[];
  /** Comments after the last formula. */
  tail: string;
}

const NAME = /^\s*('[^']+'|[A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/;
const FIG = /\/\/\s*fig:(\S+)/;

/** Splits App.Formulas text into named formulas, keeping comments with the formula they precede. */
export function parseFormulas(text: string): ParsedFormulas {
  const s = text.replace(/^\s*=/, ''); // copied from the formula bar it can start with '='
  const entries: FormulaEntry[] = [];
  let lead = '';
  let code = '';
  let depth = 0;
  let i = 0;
  const flush = () => {
    // trailing comment on the same line
    let j = i;
    while (j < s.length && (s[j] === ' ' || s[j] === '\t')) j++;
    let trail = '';
    if (s.startsWith('//', j)) {
      const end = s.indexOf('\n', j);
      trail = s.slice(j, end < 0 ? s.length : end);
      i = end < 0 ? s.length : end;
    }
    const m = code.match(NAME);
    if (m) {
      entries.push({ name: m[1], lead, code: code.trim(), trail, figId: trail.match(FIG)?.[1] ?? null });
      lead = '';
    } else lead += code + trail; // not a named formula; keep the text
    code = '';
  };
  while (i < s.length) {
    const c = s[i];
    if (c === '"') {
      // string with "" escapes
      let j = i + 1;
      while (j < s.length && !(s[j] === '"' && s[j + 1] !== '"')) j += s[j] === '"' ? 2 : 1;
      code += s.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (s.startsWith('//', i) || s.startsWith('/*', i)) {
      const end = s.startsWith('//', i) ? s.indexOf('\n', i) : s.indexOf('*/', i) + 2;
      const stop = end <= 1 || end < 0 ? s.length : end;
      if (code.trim()) code += s.slice(i, stop);
      else lead += s.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth++;
    if (c === ')' || c === ']' || c === '}') depth = Math.max(0, depth - 1);
    if (c === ';' && depth === 0) {
      code += ';';
      i++;
      flush();
      continue;
    }
    if (!code.trim() && (c === '\n' || c === ' ' || c === '\t' || c === '\r')) lead += c;
    else code += c;
    i++;
  }
  if (code.trim()) {
    // last formula without ';'
    code = code.trimEnd() + ';';
    flush();
  }
  return { entries, tail: lead };
}

const render = (e: FormulaEntry, withLead = true) => (withLead ? e.lead : '') + e.code + (e.trail ? ' ' + e.trail : '');

/** Figma variable id -> formula name, from `// fig:` markers in existing formulas. */
export function formulaNamesById(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of parseFormulas(text).entries) if (e.figId) out.set(e.figId, e.name);
  return out;
}

export interface MergeResult {
  text: string;
  added: string[];
  updated: string[];
}

/**
 * Merges `incoming` into `existing`: formulas with the same name are updated in place, new ones are
 * added at the end, and everything else in `existing` (including hand-written formulas) is kept.
 */
export function mergeFormulas(existing: string, incoming: string): MergeResult {
  if (!existing.trim()) return { text: incoming, added: parseFormulas(incoming).entries.map((e) => e.name), updated: [] };
  const a = parseFormulas(existing);
  const b = parseFormulas(incoming);
  const index = new Map(a.entries.map((e, i) => [e.name.toLowerCase(), i]));
  const updated: string[] = [];
  const fresh: FormulaEntry[] = [];
  for (const e of b.entries) {
    const i = index.get(e.name.toLowerCase());
    if (i === undefined) {
      fresh.push(e);
      continue;
    }
    const old = a.entries[i];
    const changed = old.code.replace(/\s+/g, ' ') !== e.code.replace(/\s+/g, ' ');
    if (changed || (e.figId && old.figId !== e.figId)) {
      // a missing fig: marker is added silently; only a new value counts as an update
      a.entries[i] = { ...old, code: e.code, trail: e.trail || old.trail, figId: e.figId ?? old.figId };
      if (changed) updated.push(e.name);
    }
  }
  let text = a.entries.map((e) => render(e)).join('') + a.tail;
  text = text.replace(/\s+$/, '') + '\n';
  if (fresh.length) {
    // keep the group comments (// Collection) of the new formulas, drop the file header
    const body = fresh
      .map((e) => render({ ...e, lead: e.lead.replace(/\/\/ Design tokens generated[^\n]*\n?/, '') }))
      .join('')
      .replace(/^\s+/, '');
    text += '\n// Added from Figma\n' + body.replace(/\s+$/, '') + '\n';
  }
  return { text, added: fresh.map((e) => e.name), updated };
}
