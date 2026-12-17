// Turns Figma variables into Power Apps named formulas (App.Formulas) and gives the
// converter a variable id -> formula name map so bound properties reference them.

import { appPropsYaml } from './appsettings';
import type { VariablesMeta } from './ir';
import { yamlText } from './yaml';

export interface VariableRef {
  name: string; // Power Fx named formula
  type: 'COLOR' | 'FLOAT' | 'STRING' | 'BOOLEAN';
}

/** Light/Dark (or other) theme modes that switch while the app runs. */
export interface ThemeInfo {
  /** Global variable holding the mode name; set it with Set() to switch the theme. */
  variable: string;
  modes: string[];
  /** Mode used until the variable is set (the collection's default mode). */
  initial: string;
  /** The dark mode's name, if there is one. */
  dark: string | null;
}

export const THEME_VAR = 'gblThemeMode';

export interface VariableOptions {
  /** Collections with a Dark (or Light) mode follow gblThemeMode at run time. Default true.
   *  Off: the mode is a fixed named formula you edit in App.Formulas. */
  themeSwitch?: boolean;
}

export interface VariableTable {
  byId: Map<string, VariableRef>;
  /** Run-time theme switch, when a collection has Light/Dark modes. */
  theme?: ThemeInfo | null;
  /** Text for the App.Formulas property (paste into the formula bar). */
  formulas: string;
  count: number;
}

// Names that would clash with Power Fx functions, enums or app properties.
const RESERVED = new Set(
  'Color Font Text Value Align Icon Self Parent ThisItem App Screen Theme Width Height Size Fill Border Today Now Blank If Switch Table Record true false Left Right Mid Len Sum Max Min Abs Round Char Back Navigate Launch Set Collect Patch Filter Sort Search Lookup LookUp First Last Index Concat Concatenate Date Time Year Month Day Hour Minute Second Weekday Language User Param Host Notify Reset Select Visible Error Errors Not And Or Mod Power Sqrt Pi Rand Int Trunc Upper Lower Proper Trim Substitute Replace Split Find IsBlank IsEmpty Coalesce With Sequence Shuffle Distinct GroupBy Ungroup AddColumns DropColumns RenameColumns ShowColumns ColorValue ColorFade RGBA FontWeight Transparent DropShadow BorderStyle LayoutDirection ImagePosition TextMode VerticalAlign DisplayMode ScreenTransition DesignWidth DesignHeight ActiveScreen MinScreenHeight MinScreenWidth SizeBreakpoints StudioVersion Testing'.split(' ').map((s) => s.toLowerCase()),
);

const pascal = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

const fxStr = (s: string) => `"${s.replace(/"/g, '""')}"`;

function literal(type: string, v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === 'object' && (v as { type?: string }).type === 'VARIABLE_ALIAS') return null;
  switch (type) {
    case 'COLOR': {
      const c = v as { r: number; g: number; b: number; a?: number };
      return `RGBA(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${Math.round((c.a ?? 1) * 1000) / 1000})`;
    }
    case 'FLOAT':
      return String(Math.round(Number(v) * 1000) / 1000);
    case 'STRING':
      return fxStr(String(v));
    case 'BOOLEAN':
      return v ? 'true' : 'false';
  }
  return null;
}

/**
 * @param preferred Names already used in the app for some variable ids (from `// fig:` markers in
 * its App.Formulas), kept so earlier screens keep working when new variables arrive.
 */
export function buildVariables(meta: VariablesMeta | null | undefined, preferred?: Map<string, string>, opts: VariableOptions = {}): VariableTable {
  const byId = new Map<string, VariableRef>();
  if (!meta || !meta.variables) return { byId, formulas: '', count: 0, theme: null };
  let theme: ThemeInfo | null = null;
  const vars = Object.values(meta.variables);
  const cols = meta.variableCollections ?? {};

  // 1. Names. Prefer the variable path alone; add the collection name when two collide.
  const base = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const v of vars) {
    let n = pascal(v.name) || 'Token';
    if (/^[0-9]/.test(n)) n = 'T' + n;
    base.set(v.id, n);
    seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) ?? 0) + 1);
  }
  const used = new Set<string>();
  const keep = new Map<string, string>();
  for (const v of vars) {
    const p = preferred?.get(v.id);
    if (p && /^[A-Za-z_][A-Za-z0-9_]*$/.test(p) && !used.has(p.toLowerCase())) {
      keep.set(v.id, p);
      used.add(p.toLowerCase());
    }
  }
  for (const v of vars) {
    if (keep.has(v.id)) {
      byId.set(v.id, { name: keep.get(v.id)!, type: v.resolvedType });
      continue;
    }
    let n = base.get(v.id)!;
    if (seen.get(n.toLowerCase())! > 1) n = pascal(cols[v.variableCollectionId]?.name ?? '') + n;
    if (RESERVED.has(n.toLowerCase())) n = n + 'Token';
    let u = n;
    let i = 2;
    while (used.has(u.toLowerCase())) u = n + i++;
    used.add(u.toLowerCase());
    byId.set(v.id, { name: u, type: v.resolvedType });
  }

  // 2. Values, grouped by collection. Collections with several modes get a mode selector.
  const valueFx = (v: (typeof vars)[number], modeId: string): string => {
    const raw = v.valuesByMode[modeId] ?? Object.values(v.valuesByMode)[0];
    if (raw && typeof raw === 'object' && (raw as { type?: string }).type === 'VARIABLE_ALIAS') {
      const target = byId.get((raw as { id: string }).id);
      return target ? target.name : 'Blank() /* linked to a library variable that was not available */';
    }
    return literal(v.resolvedType, raw) ?? 'Blank()';
  };

  const lines: string[] = ['// Design tokens generated from Figma variables by figma-to-powerapps.'];
  const byCol = new Map<string, typeof vars>();
  for (const v of vars) {
    const k = v.variableCollectionId;
    if (!byCol.has(k)) byCol.set(k, []);
    byCol.get(k)!.push(v);
  }
  for (const [colId, list] of byCol) {
    const col = cols[colId];
    const modes = col?.modes ?? [];
    const def = col?.defaultModeId ?? modes[0]?.modeId ?? Object.keys(list[0].valuesByMode)[0];
    lines.push('', `// ${col?.name ?? 'Library variables'}`);
    let modeVar: string | null = null;
    if (modes.length > 1) {
      modeVar = pascal(col!.name) + 'Mode';
      while (used.has(modeVar.toLowerCase())) modeVar += '_';
      used.add(modeVar.toLowerCase());
      const defName = modes.find((m) => m.modeId === def)?.name ?? modes[0].name;
      const themed = opts.themeSwitch !== false && modes.some((m) => /\b(dark|light)\b/i.test(m.name));
      if (themed) {
        const dark = modes.find((m) => /dark/i.test(m.name))?.name ?? null;
        theme ??= { variable: THEME_VAR, modes: modes.map((m) => m.name), initial: defName, dark };
        lines.push(`// Modes: ${modes.map((m) => m.name).join(', ')}. Switch the theme while the app runs with`);
        lines.push(`// Set(${THEME_VAR}, ${fxStr(dark ?? modes.find((m) => m.name !== defName)!.name)}); App.OnStart sets it to ${fxStr(defName)}.`);
        lines.push(`${modeVar} = Coalesce(${THEME_VAR}, ${fxStr(defName)});`);
      } else {
        lines.push(`// Modes: ${modes.map((m) => m.name).join(', ')}. Change ${modeVar} to switch every value below.`);
        lines.push(`${modeVar} = ${fxStr(defName)};`);
      }
    }
    for (const v of list) {
      const name = byId.get(v.id)!.name;
      const dv = valueFx(v, def);
      const mark = ` // fig:${v.id}`;
      if (!modeVar) {
        lines.push(`${name} = ${dv};${mark}`);
        continue;
      }
      const others = modes.filter((m) => m.modeId !== def).map((m) => [m.name, valueFx(v, m.modeId)] as const).filter(([, x]) => x !== dv);
      lines.push((others.length ? `${name} = Switch(${modeVar}, ${others.map(([m, x]) => `${fxStr(m)}, ${x}`).join(', ')}, ${dv});` : `${name} = ${dv};`) + mark);
    }
  }
  return { byId, formulas: lines.join('\n') + '\n', count: vars.length, theme };
}

/**
 * App.OnStart for formulas that follow the run-time theme: it creates gblThemeMode with the
 * starting mode (named formulas can read a global variable but only Set can create one).
 */
export function themeOnStart(formulas: string | null | undefined): string | null {
  const m = (formulas ?? '').match(new RegExp(`Coalesce\\(${THEME_VAR}, ("(?:[^"]|"")*")\\)`));
  return m ? `Set(${THEME_VAR}, ${m[1]})` : null;
}

/** App.pa.yaml with the named formulas, for source control or the CLI. */
export function appYaml(formulas: string, extra: Record<string, string> = {}): string {
  const body = yamlText(formulas)
    .trimEnd()
    .split('\n')
    .map((l, i) => '      ' + (i === 0 ? '=' : '') + l)
    .join('\n');
  const start = themeOnStart(formulas);
  return 'App:\n  Properties:\n' + (formulas.trim() ? `    Formulas: |-\n${body}\n` : '') + (start ? `    OnStart: =${start}\n` : '') + appPropsYaml(extra);
}
