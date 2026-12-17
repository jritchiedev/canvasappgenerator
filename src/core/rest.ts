// Builds the IR from Figma REST API JSON (GET /v1/files/:key). The Figma plugin serialises
// its nodes into the same shape, so one builder serves both front ends.

import type { IRNode, Paint, RGBA, TextStyle, TextSegment, NodeType, VarSlot, Reaction, Constraint, ComponentRef, OverlaySettings } from './ir';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

export interface ComponentNames {
  components?: Record<string, { name: string; componentSetId?: string; description?: string }>;
  componentSets?: Record<string, { name: string }>;
  /** Node id -> name for prototype destinations (top-level frames). */
  frameNames?: Record<string, string>;
}

const aliasId = (x: J): string | undefined => {
  if (!x) return undefined;
  if (Array.isArray(x)) return aliasId(x[0]);
  return typeof x.id === 'string' ? x.id : undefined;
};

/** Reads variable bindings from node.boundVariables and from the top fill / stroke paint. */
function boundVars(n: J): Partial<Record<VarSlot, string>> {
  const b: J = n.boundVariables ?? {};
  const out: Partial<Record<VarSlot, string>> = {};
  const set = (slot: VarSlot, v: J) => {
    const id = aliasId(v);
    if (id) out[slot] = id;
  };
  const visibleTop = (list: J[] | undefined) => {
    const vis = (list ?? []).filter((p: J) => p.visible !== false);
    return vis[vis.length - 1];
  };
  const fill = visibleTop(n.fills);
  const stroke = visibleTop(n.strokes);
  set(n.type === 'TEXT' ? 'textColor' : 'fill', fill?.boundVariables?.color);
  set('stroke', stroke?.boundVariables?.color);
  set('strokeWeight', b.strokeWeight ?? b.strokeTopWeight);
  set('gap', b.itemSpacing);
  set('paddingTop', b.paddingTop);
  set('paddingRight', b.paddingRight);
  set('paddingBottom', b.paddingBottom);
  set('paddingLeft', b.paddingLeft);
  set('radiusTL', b.topLeftRadius ?? b.cornerRadius);
  set('radiusTR', b.topRightRadius ?? b.cornerRadius);
  set('radiusBR', b.bottomRightRadius ?? b.cornerRadius);
  set('radiusBL', b.bottomLeftRadius ?? b.cornerRadius);
  set('fontSize', b.fontSize);
  set('fontFamily', b.fontFamily);
  set('characters', b.characters);
  set('visible', b.visible);
  set('width', b.width);
  set('height', b.height);
  return out;
}

function reactionsOf(n: J, names: ComponentNames): Reaction[] {
  const out: Reaction[] = [];
  for (const r of n.reactions ?? []) {
    const trig = r.trigger?.type;
    if (trig && !['ON_CLICK', 'ON_PRESS'].includes(trig)) continue;
    const actions: J[] = r.actions ?? (r.action ? [r.action] : []);
    for (const a of actions) {
      if (!a) continue;
      if (a.type === 'BACK') out.push({ kind: 'back' });
      else if (a.type === 'CLOSE') out.push({ kind: 'close' });
      else if (a.type === 'URL' && a.url) out.push({ kind: 'url', url: a.url });
      else if (a.type === 'NODE' && a.destinationId) {
        const targetName = a.destinationName ?? names.frameNames?.[a.destinationId] ?? null;
        const nav = a.navigation ?? 'NAVIGATE';
        if (nav === 'OVERLAY' || nav === 'SWAP') out.push({ kind: 'overlay', targetId: a.destinationId, targetName, swap: nav === 'SWAP' });
        else if (nav === 'CHANGE_TO') out.push({ kind: 'changeTo', targetId: a.destinationId });
        else if (nav === 'SCROLL_TO') out.push({ kind: 'scrollTo', targetId: a.destinationId });
        else out.push({ kind: 'navigate', targetId: a.destinationId, targetName });
      }
    }
  }
  return out;
}

/** Figma component property names carry a "#12:3" id suffix; Power Apps wants the plain name. */
export const cleanPropName = (s: string) => s.replace(/#[^#]*$/, '').trim();

/** "State=Hover, Size=Large" -> { State: 'Hover', Size: 'Large' } (empty for plain component names). */
export function parseVariantName(name: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!name.includes('=')) return out;
  for (const part of name.split(',')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function componentRefOf(n: J, names: ComponentNames): ComponentRef | null {
  if (n.type !== 'INSTANCE' && n.type !== 'COMPONENT') return null;
  const id: string | undefined = n.type === 'COMPONENT' ? n.id : n.componentId;
  if (!id) return null;
  const c = names.components?.[id];
  const setId: string | null = c?.componentSetId ?? n.componentSetId ?? null;
  const mainName: string = n.type === 'COMPONENT' ? n.name ?? '' : c?.name ?? n.mainComponentName ?? n.componentName ?? '';
  const setName: string | null = (setId && names.componentSets?.[setId]?.name) || n.componentSetName || null;
  const variant = parseVariantName(mainName);
  const props: Record<string, string | boolean> = {};
  for (const [k, v] of Object.entries((n.componentProperties ?? {}) as Record<string, J>)) {
    if (v?.type === 'VARIANT' && typeof v.value === 'string') variant[cleanPropName(k)] = v.value;
    else if ((v?.type === 'TEXT' && typeof v.value === 'string') || (v?.type === 'BOOLEAN' && typeof v.value === 'boolean')) props[cleanPropName(k)] = v.value;
  }
  const name = setName || (Object.keys(variant).length ? '' : mainName) || n.componentName || mainName || n.name || 'Component';
  return { id, setId, key: setId ?? id, name, variant, props };
}

const OVERLAY_POS = new Set(['CENTER', 'TOP_LEFT', 'TOP_CENTER', 'TOP_RIGHT', 'BOTTOM_LEFT', 'BOTTOM_CENTER', 'BOTTOM_RIGHT', 'MANUAL']);
function overlayOf(n: J): OverlaySettings | null {
  if (!n.overlayPositionType && !n.overlayBackground) return null;
  const bg = n.overlayBackground;
  return {
    position: OVERLAY_POS.has(n.overlayPositionType) ? n.overlayPositionType : 'CENTER',
    background: bg?.type === 'SOLID_COLOR' && bg.color ? col(bg.color) : null,
    closeOnOutside: n.overlayBackgroundInteraction === 'CLOSE_ON_CLICK_OUTSIDE',
  };
}

const col = (c: J, opacity = 1): RGBA => ({
  r: (c?.r ?? 0) * 255,
  g: (c?.g ?? 0) * 255,
  b: (c?.b ?? 0) * 255,
  a: (c?.a ?? 1) * opacity,
});

export function paints(list: J[] | undefined): Paint[] {
  if (!Array.isArray(list)) return [];
  const out: Paint[] = [];
  for (const p of list) {
    if (p.visible === false) continue;
    const op = p.opacity ?? 1;
    if (p.type === 'SOLID') {
      if (op === 0) continue;
      out.push({ kind: 'solid', color: col(p.color, op) });
    } else if (p.type === 'IMAGE') {
      out.push({ kind: 'image', ref: p.imageRef ?? p.imageHash, scaleMode: p.scaleMode ?? 'FILL', opacity: op });
    } else if (typeof p.type === 'string' && p.type.startsWith('GRADIENT')) {
      const handles = Array.isArray(p.gradientHandlePositions) ? p.gradientHandlePositions.map((h: J) => ({ x: h.x, y: h.y })) : undefined;
      out.push({ kind: 'gradient', type: p.type.slice('GRADIENT_'.length), handles, stops: (p.gradientStops ?? []).map((s: J) => ({ color: col(s.color, op), position: s.position })) });
    }
  }
  return out;
}

const TYPE_MAP: Record<string, NodeType> = {
  FRAME: 'FRAME',
  GROUP: 'GROUP',
  COMPONENT: 'COMPONENT',
  COMPONENT_SET: 'FRAME',
  INSTANCE: 'INSTANCE',
  SECTION: 'SECTION',
  TEXT: 'TEXT',
  RECTANGLE: 'RECTANGLE',
  ELLIPSE: 'ELLIPSE',
  LINE: 'LINE',
  VECTOR: 'VECTOR',
  BOOLEAN_OPERATION: 'VECTOR',
  STAR: 'VECTOR',
  REGULAR_POLYGON: 'VECTOR',
};

function textStyle(s: J, fills: J[] | undefined): TextStyle {
  const solid = paints(fills).find((p) => p.kind === 'solid') as Extract<Paint, { kind: 'solid' }> | undefined;
  const auto = !s.lineHeightPx || s.lineHeightUnit === 'INTRINSIC_%' || s.lineHeightUnit === 'AUTO';
  return {
    fontFamily: s.fontFamily ?? 'Segoe UI',
    fontWeight: s.fontWeight ?? 400,
    fontSize: s.fontSize ?? 14,
    italic: !!s.italic,
    underline: s.textDecoration === 'UNDERLINE',
    strike: s.textDecoration === 'STRIKETHROUGH',
    color: solid ? solid.color : null,
    lineHeightPx: auto ? null : s.lineHeightPx,
    letterSpacing: s.letterSpacing ?? 0,
    textCase: s.textCase === 'UPPER' || s.textCase === 'LOWER' || s.textCase === 'TITLE' ? s.textCase : 'ORIGINAL',
  };
}

function segments(n: J, base: TextStyle): TextSegment[] {
  const chars: string = n.characters ?? '';
  const overrides: number[] = n.characterStyleOverrides ?? [];
  const table: Record<string, J> = n.styleOverrideTable ?? {};
  if (!overrides.length || overrides.every((o) => !o)) return [{ characters: chars, style: base }];
  const segs: TextSegment[] = [];
  let start = 0;
  const idAt = (i: number) => overrides[i] ?? 0;
  for (let i = 1; i <= chars.length; i++) {
    if (i === chars.length || idAt(i) !== idAt(start)) {
      const id = idAt(start);
      const ov = id ? table[String(id)] ?? {} : {};
      const style = id ? textStyle({ ...n.style, ...ov }, ov.fills ?? n.fills) : base;
      segs.push({ characters: chars.slice(start, i), style });
      start = i;
    }
  }
  return segs;
}

function rotationOf(n: J): number {
  const m = n.relativeTransform;
  if (Array.isArray(m) && m.length >= 2) return (Math.atan2(m[1][0], m[0][0]) * 180) / Math.PI;
  return typeof n.rotation === 'number' ? n.rotation : 0;
}

const CONSTRAINTS: Record<string, Constraint> = {
  LEFT: 'MIN', TOP: 'MIN', MIN: 'MIN',
  RIGHT: 'MAX', BOTTOM: 'MAX', MAX: 'MAX',
  CENTER: 'CENTER',
  LEFT_RIGHT: 'STRETCH', TOP_BOTTOM: 'STRETCH', STRETCH: 'STRETCH',
  SCALE: 'SCALE',
};
const constraintOf = (c: string | undefined): Constraint => (c && CONSTRAINTS[c]) || 'MIN';

/** Converts one Figma node (frame) and its subtree to IR. `parentBox` is the parent's absolute box. */
export function fromRest(n: J, names: ComponentNames = {}, parentBox?: { x: number; y: number }, parentLayout?: string): IRNode {
  const box = n.absoluteBoundingBox ?? n.absoluteRenderBounds ?? { x: 0, y: 0, width: n.size?.x ?? 0, height: n.size?.y ?? 0 };
  const type: NodeType = TYPE_MAP[n.type] ?? 'OTHER';
  const strokes = paints(n.strokes);
  const effects: J[] = (n.effects ?? []).filter((e: J) => e.visible !== false);
  const ds = effects.find((e) => e.type === 'DROP_SHADOW');
  const r = n.cornerRadius ?? 0;
  const radii: [number, number, number, number] = Array.isArray(n.rectangleCornerRadii) && n.rectangleCornerRadii.length === 4
    ? [n.rectangleCornerRadii[0], n.rectangleCornerRadii[1], n.rectangleCornerRadii[2], n.rectangleCornerRadii[3]]
    : [r, r, r, r];

  // Auto layout
  const mode = n.layoutMode;
  const layout = mode === 'HORIZONTAL' || mode === 'VERTICAL'
    ? {
        mode,
        gap: n.itemSpacing ?? 0,
        padding: { top: n.paddingTop ?? 0, right: n.paddingRight ?? 0, bottom: n.paddingBottom ?? 0, left: n.paddingLeft ?? 0 },
        primary: n.primaryAxisAlignItems ?? 'MIN',
        counter: n.counterAxisAlignItems ?? 'MIN',
        wrap: n.layoutWrap === 'WRAP',
      } as IRNode['layout']
    : null;

  // How this node sits in its auto layout parent
  const horizontalParent = parentLayout === 'HORIZONTAL';
  const fillH = n.layoutSizingHorizontal === 'FILL';
  const fillV = n.layoutSizingVertical === 'FILL';
  const grow = n.layoutGrow === 1 || (horizontalParent ? fillH : fillV) ? 1 : 0;
  const stretch = n.layoutAlign === 'STRETCH' || (horizontalParent ? fillV : fillH);

  let text: IRNode['text'] = null;
  if (type === 'TEXT') {
    const st = n.style ?? {};
    const base = textStyle(st, n.fills);
    text = {
      characters: n.characters ?? '',
      style: base,
      segments: segments(n, base),
      alignH: st.textAlignHorizontal ?? 'LEFT',
      alignV: st.textAlignVertical ?? 'TOP',
      autoResize: st.textAutoResize ?? n.textAutoResize ?? 'NONE',
    };
  }

  let componentName: string | null = null;
  let description: string | undefined = typeof n.description === 'string' && n.description ? n.description : undefined;
  if (n.type === 'INSTANCE') {
    const c = names.components?.[n.componentId];
    if (c?.description) description ??= c.description;
    if (c) componentName = (c.componentSetId && names.componentSets?.[c.componentSetId]?.name) || c.name;
    else if (n.componentName) componentName = n.componentName;
  } else if (n.type === 'COMPONENT') componentName = n.name;

  const width = n.size?.x ?? box.width;
  const height = n.size?.y ?? box.height;
  const node: IRNode = {
    id: n.id,
    name: n.name ?? '',
    type,
    x: parentBox ? box.x - parentBox.x : 0,
    y: parentBox ? box.y - parentBox.y : 0,
    width: Math.abs(rotationOf(n)) > 0.5 ? box.width : width,
    height: Math.abs(rotationOf(n)) > 0.5 ? box.height : height,
    rotation: rotationOf(n),
    visible: n.visible !== false,
    opacity: n.opacity ?? 1,
    fills: type === 'TEXT' ? [] : paints(n.fills ?? n.background),
    strokes,
    strokeWeight: strokes.length ? n.strokeWeight ?? 1 : 0,
    strokeDashed: Array.isArray(n.strokeDashes) && n.strokeDashes.length > 0,
    radii,
    clips: n.clipsContent ?? n.type !== 'GROUP',
    isMask: !!n.isMask,
    shadow: ds ? { radius: ds.radius ?? 0, offsetX: ds.offset?.x ?? 0, offsetY: ds.offset?.y ?? 0, color: col(ds.color) } : null,
    blurred: effects.some((e) => e.type === 'LAYER_BLUR' || e.type === 'BACKGROUND_BLUR'),
    innerShadow: effects.some((e) => e.type === 'INNER_SHADOW'),
    blendMode: typeof n.blendMode === 'string' ? n.blendMode : undefined,
    layout,
    child: { grow, stretch, absolute: n.layoutPositioning === 'ABSOLUTE' },
    constraints: { h: constraintOf(n.constraints?.horizontal), v: constraintOf(n.constraints?.vertical) },
    text,
    componentName,
    ...(description ? { description } : {}),
    vars: boundVars(n),
    reactions: reactionsOf(n, names),
    children: [],
  };
  const comp = componentRefOf(n, names);
  if (comp) node.component = comp;
  const refs = n.componentPropertyReferences;
  if (refs && (refs.characters || refs.visible)) {
    node.propRefs = {};
    if (refs.characters) node.propRefs.characters = cleanPropName(refs.characters);
    if (refs.visible) node.propRefs.visible = cleanPropName(refs.visible);
  }
  const ov = overlayOf(n);
  if (ov) node.overlay = ov;
  node.children = (n.children ?? [])
    .filter((c: J) => c.type !== 'SLICE')
    .map((c: J) => fromRest(c, names, box, layout?.mode));
  return node;
}

/** Lists the top-level frames of every page, as {id, name, page}. */
export function frameNameMap(doc: J): Record<string, string> {
  const m: Record<string, string> = {};
  for (const f of topFrames(doc)) m[f.id] = f.name;
  return m;
}

export function topFrames(doc: J): { id: string; name: string; page: string; node: J }[] {
  const out: { id: string; name: string; page: string; node: J }[] = [];
  for (const page of doc?.document?.children ?? []) {
    const visit = (n: J) => {
      if (n.type === 'SECTION') (n.children ?? []).forEach(visit);
      else if (['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE'].includes(n.type)) out.push({ id: n.id, name: n.name, page: page.name, node: n });
    };
    (page.children ?? []).forEach(visit);
  }
  return out;
}
