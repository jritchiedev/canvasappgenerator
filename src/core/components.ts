// Figma components and their variants: interaction states (hover, pressed, disabled), selected
// items in tab bars and nav lists, and the helpers that turn instances into Power Apps components.

import type { IRNode, Paint, RGBA } from './ir';
import { descendants, textDescendants } from './classify';
import type { DesignContext } from './context';

/** Node id of the main component layer an instance sublayer comes from ("I1:2;3:4" -> "3:4"). */
export const sid = (id: string) => id.slice(id.lastIndexOf(';') + 1);

export const pascal = (s: string, fallback = 'Item') => {
  let p = s
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 _/-]/g, '')
    .split(/[\s_/-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')
    .slice(0, 32);
  if (!p) p = fallback;
  if (/^[0-9]/.test(p)) p = '_' + p;
  return p;
};

/** "Selected, Large" for { State: 'Selected', Size: 'Large' }; the value a component's Variant property takes. */
export function variantLabel(v: Record<string, string> | undefined): string {
  const vals = Object.values(v ?? {}).map((x) => x.trim()).filter(Boolean);
  return vals.length ? vals.join(', ') : 'Default';
}

// ---------- looks ----------

export interface Look {
  fill: RGBA | null;
  color: RGBA | null;
  border: RGBA | null;
}

const solidOf = (ps: Paint[]): RGBA | null => {
  const s = [...ps].reverse().find((p) => p.kind === 'solid') as Extract<Paint, { kind: 'solid' }> | undefined;
  return s ? s.color : null;
};

/** Background, text and border colors of a button-like layer (background may be a full-size rectangle inside). */
export function lookOf(n: IRNode): Look {
  const bgRect = descendants(n).find((d) => d.type === 'RECTANGLE' && d.width >= n.width - 1 && d.height >= n.height - 1);
  const bg = n.fills.length || n.strokes.length || !bgRect ? n : bgRect;
  const t = textDescendants(n)[0];
  return {
    fill: solidOf(bg.fills),
    color: t?.text?.style.color ?? null,
    border: bg.strokeWeight > 0 ? solidOf(bg.strokes) : null,
  };
}

/** A translucent black or white layer that, laid over `from`, looks about like `to` (for overlay buttons). */
export function tintBetween(from: RGBA | null, to: RGBA | null): RGBA | null {
  if (!to) return null;
  const f = from ?? { r: 255, g: 255, b: 255, a: 1 };
  const lum = (c: RGBA) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  const lf = lum(f);
  const lt = lum(to);
  if (Math.abs(lf - lt) < 2) return null;
  if (lt < lf) return { r: 0, g: 0, b: 0, a: Math.min(0.6, Math.round(((lf - lt) / Math.max(lf, 1)) * 1000) / 1000) };
  return { r: 255, g: 255, b: 255, a: Math.min(0.6, Math.round(((lt - lf) / Math.max(255 - lf, 1)) * 1000) / 1000) };
}

// ---------- interaction states ----------

const STATE_AXIS = /^(state|states|status|interaction|mode|type)$/i;
export const STATE_WORDS = {
  hover: /^(hover|hovered|hovering|mouse ?over)$/i,
  pressed: /^(press|pressed|pressing|down|clicked|click|tap|tapped)$/i,
  disabled: /^(disabled|inactive)$/i,
  default: /^(default|rest|resting|enabled|normal|idle|base|primary)$/i,
};
export const SELECTED_WORD = /^(selected|active|on|current|true|yes|checked|open|focused)$/i;

export type StateName = 'default' | 'hover' | 'pressed' | 'disabled';

export interface StateLooks {
  /** Which state this instance shows. */
  self: StateName;
  looks: Partial<Record<StateName, Look>>;
}

const stateOf = (v: string): StateName | null => {
  for (const k of ['hover', 'pressed', 'disabled', 'default'] as StateName[]) if (STATE_WORDS[k].test(v)) return k;
  return null;
};

/** The state axis of a variant map: an axis whose value is a state word, preferring one named State. */
function stateAxis(v: Record<string, string>): string | null {
  const keys = Object.keys(v);
  return keys.find((k) => STATE_AXIS.test(k) && stateOf(v[k])) ?? keys.find((k) => stateOf(v[k]) && stateOf(v[k]) !== 'default') ?? keys.find((k) => STATE_AXIS.test(k)) ?? null;
}

/** Looks of the instance's sibling variants (same values on every other axis) for each interaction state. */
export function stateLooksOf(n: IRNode, ctx: DesignContext): StateLooks | null {
  const c = n.component;
  if (!c || !Object.keys(c.variant).length) return null;
  const axis = stateAxis(c.variant);
  if (!axis) return null;
  const self = stateOf(c.variant[axis]);
  if (!self) return null;
  const pool: IRNode[] = [...(c.setId ? ctx.variantSets.get(c.setId) ?? [] : []), ...(ctx.instances.get(c.key) ?? [])];
  const looks: StateLooks['looks'] = {};
  for (const v of pool) {
    const vv = v.component?.variant;
    if (!vv || vv[axis] == null) continue;
    if (Object.keys(c.variant).some((k) => k !== axis && vv[k] !== c.variant[k])) continue;
    const st = stateOf(vv[axis]);
    if (st && !looks[st]) looks[st] = v.id === n.id ? lookOf(n) : lookOf(v);
  }
  looks[self] = lookOf(n);
  return Object.keys(looks).length > 1 ? { self, looks } : null;
}

// ---------- selected items (tabs, nav lists, segmented buttons) ----------

export interface SelectionGroup {
  /** Context variable holding the selected item's key. */
  variable: string;
  key: string;
  defaultKey: string;
  /** Formula: true while this item is the selected one. */
  condition: string;
  selectedNode: IRNode;
  otherNode: IRNode;
  selectedLook: Look;
  otherLook: Look;
}

const fxString = (s: string) => `"${s.replace(/"/g, '""')}"`;

/**
 * Sibling instances of one component where exactly one shows a selected variant
 * (State=Selected, Active=True, ...) and the rest share an unselected one.
 * Returns the group info per sibling id; `nameVar` makes the context variable name.
 */
export function findSelectionGroups(kids: IRNode[], nameVar: () => string): Map<string, SelectionGroup> {
  const out = new Map<string, SelectionGroup>();
  const byKey = new Map<string, IRNode[]>();
  for (const k of kids) {
    if (k.type !== 'INSTANCE' || !k.component || !Object.keys(k.component.variant).length) continue;
    const l = byKey.get(k.component.key) ?? [];
    l.push(k);
    byKey.set(k.component.key, l);
  }
  for (const g of byKey.values()) {
    if (g.length < 2) continue;
    const axes = new Set(g.flatMap((k) => Object.keys(k.component!.variant)));
    for (const axis of axes) {
      const vals = g.map((k) => k.component!.variant[axis] ?? '');
      const sel = g.filter((_, i) => SELECTED_WORD.test(vals[i]));
      if (sel.length !== 1) continue;
      const others = g.filter((k) => k !== sel[0]);
      if (new Set(others.map((k) => k.component!.variant[axis])).size !== 1) continue;
      const variable = nameVar();
      const keys = new Set<string>();
      const keyOf = (k: IRNode, i: number) => {
        const t = textDescendants(k)[0]?.text?.characters.trim().replace(/\s+/g, ' ').slice(0, 40);
        let key = t || `${k.name} ${i + 1}`;
        if (keys.has(key)) key = `${key} ${i + 1}`;
        keys.add(key);
        return key;
      };
      const itemKeys = g.map(keyOf);
      const defaultKey = itemKeys[g.indexOf(sel[0])];
      g.forEach((k, i) => {
        out.set(k.id, {
          variable,
          key: itemKeys[i],
          defaultKey,
          condition: `Coalesce(${variable}, ${fxString(defaultKey)}) = ${fxString(itemKeys[i])}`,
          selectedNode: sel[0],
          otherNode: others[0],
          selectedLook: lookOf(sel[0]),
          otherLook: lookOf(others[0]),
        });
      });
      break;
    }
  }
  return out;
}

/** For repeated items that became a gallery: which row is selected, if they are tabs or nav items. */
export function selectedRow(items: IRNode[], parentName: string): number {
  const named = /\b(nav|navigation|tab|tabs|menu|segment|segmented|pill|chip|sidebar|side ?bar)\b/i;
  const sel = items.map((k) => Object.values(k.component?.variant ?? {}).some((v) => SELECTED_WORD.test(v)));
  if (sel.filter(Boolean).length === 1) return sel.indexOf(true);
  if (!named.test(`${parentName} ${items[0].name} ${items[0].component?.name ?? ''}`)) return -1;
  // Name says nav/tabs: the one row whose background differs from all the others.
  const fills = items.map((k) => JSON.stringify(lookOf(k).fill));
  const counts = new Map<string, number>();
  for (const f of fills) counts.set(f, (counts.get(f) ?? 0) + 1);
  if (counts.size !== 2) return -1;
  const once = [...counts].find(([, c]) => c === 1);
  return once ? fills.indexOf(once[0]) : -1;
}
