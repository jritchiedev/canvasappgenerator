// What the converter needs to know beyond one frame: every instance of each component across the
// frames converted together (so a component used on several screens becomes one Power Apps
// component), the frames prototype links open as overlays, and the variants of component sets
// (hover, pressed, disabled and selected looks; targets of interactive-component clicks).

import type { IRNode } from './ir';
import { fromRest, parseVariantName, type ComponentNames } from './rest';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

export interface DesignContext {
  /** Component key -> every instance in the frames being converted. */
  instances: Map<string, IRNode[]>;
  /** Overlay frame id -> its tree. */
  overlays: Map<string, IRNode>;
  /** Component set id -> its variants (main components). */
  variantSets: Map<string, IRNode[]>;
  /** Power Apps component definitions built so far, shared by every screen (see components.ts). */
  definitions: Map<string, unknown>;
}

export function emptyContext(): DesignContext {
  return { instances: new Map(), overlays: new Map(), variantSets: new Map(), definitions: new Map() };
}

function walk(n: IRNode, f: (n: IRNode) => void) {
  f(n);
  for (const c of n.children) walk(c, f);
}

/** Ids of the extra Figma nodes a front end should fetch for these frames (and for overlays found so far). */
export function contextIds(irs: IRNode[], ctx?: DesignContext): { overlayIds: string[]; setIds: string[] } {
  const overlayIds = new Set<string>();
  const setIds = new Set<string>();
  const roots = [...irs, ...(ctx ? [...ctx.overlays.values()] : [])];
  for (const r of roots)
    walk(r, (n) => {
      for (const a of n.reactions ?? []) if (a.kind === 'overlay' && !ctx?.overlays.has(a.targetId)) overlayIds.add(a.targetId);
      if (n.type === 'INSTANCE' && n.component?.setId && !ctx?.variantSets.has(n.component.setId)) setIds.add(n.component.setId);
    });
  return { overlayIds: [...overlayIds], setIds: [...setIds] };
}

/** Counts instances per component across the frames (and overlays) converted together. */
export function indexInstances(ctx: DesignContext, roots: IRNode[]) {
  ctx.instances.clear();
  const seen = new Set<string>();
  for (const r of [...roots, ...ctx.overlays.values()])
    walk(r, (n) => {
      if (n.type !== 'INSTANCE' || !n.component || seen.has(n.id)) return;
      seen.add(n.id);
      const list = ctx.instances.get(n.component.key) ?? [];
      list.push(n);
      ctx.instances.set(n.component.key, list);
    });
}

/** Builds the context from the variant and overlay trees a front end fetched. */
export function buildContext(irs: IRNode[], overlays: IRNode[] = [], variantSets: Map<string, IRNode[]> = new Map()): DesignContext {
  const ctx = emptyContext();
  for (const o of overlays) ctx.overlays.set(o.id, o);
  for (const [k, v] of variantSets) ctx.variantSets.set(k, v);
  indexInstances(ctx, irs);
  return ctx;
}

/** IR for a component set's variants, given the set's JSON (REST or plugin-serialised). */
export function variantsFromJson(set: J, names: ComponentNames = {}): IRNode[] {
  return (set?.children ?? [])
    .filter((c: J) => c.type === 'COMPONENT')
    .map((c: J) => {
      const ir = fromRest({ ...c, componentSetId: set.id, componentSetName: set.name }, names);
      // Top-level trees are placed at 0,0 like a converted frame.
      if (ir.component && !Object.keys(ir.component.variant).length) ir.component.variant = parseVariantName(c.name ?? '');
      return ir;
    });
}

/** For REST files (command line, web page): finds overlay frames and component sets in the whole document. */
export function contextFromRest(file: J, irs: IRNode[]): DesignContext {
  const byId = new Map<string, J>();
  const index = (n: J) => {
    if (!n || typeof n !== 'object') return;
    if (n.id) byId.set(n.id, n);
    (n.children ?? []).forEach(index);
  };
  index(file?.document);
  const names: ComponentNames = file ?? {};
  const ctx = buildContext(irs);
  for (let round = 0; round < 5; round++) {
    const { overlayIds, setIds } = contextIds(irs, ctx);
    let added = 0;
    for (const id of overlayIds) {
      const j = byId.get(id);
      if (j) {
        ctx.overlays.set(id, fromRest(j, names));
        added++;
      }
    }
    for (const id of setIds) {
      const j = byId.get(id);
      ctx.variantSets.set(id, j ? variantsFromJson(j, names) : []);
    }
    if (!added) break;
  }
  indexInstances(ctx, irs);
  return ctx;
}

/** Trees whose pictures and icons must be exported too: overlays, and variants that clicks switch to. */
export function contextAssetRoots(ctx: DesignContext): IRNode[] {
  const roots: IRNode[] = [...ctx.overlays.values()];
  const targets = new Set<string>();
  const all = [...ctx.instances.values()].flat();
  for (const set of ctx.variantSets.values()) all.push(...set);
  for (const n of all) for (const r of n.reactions ?? []) if (r.kind === 'changeTo') targets.add(r.targetId);
  for (const set of ctx.variantSets.values()) for (const v of set) if (targets.has(v.id)) roots.push(v);
  return roots;
}
