// Figma plugin main thread: serialises the selection into the REST shape, exports icons and
// images, runs the shared converter and sends the Power Apps YAML to the UI.

import { contextIds, buildContext, indexInstances, variantsFromJson, contextAssetRoots, type DesignContext, type IRNode } from '../core';
import { themeOnStart, fromRest, planAssets, convertFrame, defaultOptions, SNAPSHOT_FORMAT, type Snapshot, emptyAssets, dataUri, screensYaml, buildVariables, appYaml, planScreenNames, mergeFormulas, buildMsapp, groupBreakpoints, planGroupScreenNames, convertBreakpointScreen, formulaNamesById, designCheck, groupIssues, dataChecklist, type ConvertOptions, type ScreenResult, type MediaFile, type VariablesMeta } from '../core';
import { controlYaml } from '../core/yaml';
import { pickLayouts, resolveLayout, layoutConvertOptions, fitFrameToLayout, layoutSteps, SIZE_PRESETS, type AppLayout, appSettingsProps, appSettingsSteps, type AppSettings, parseLinkLines, addListSteps, withLogicFormulas, logicSteps } from '../core';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

figma.showUI(__html__, { width: 460, height: 760, themeColors: true });

const mixed = (v: unknown) => v === figma.mixed;

// Variable ids seen while serialising (bindings), so library variables can be fetched too.
const seenVarIds = new Set<string>();
function noteAliases(x: J) {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) return x.forEach(noteAliases);
  if (x.type === 'VARIABLE_ALIAS' && typeof x.id === 'string') seenVarIds.add(x.id);
  else Object.values(x).forEach(noteAliases);
}

/** REST-style gradient handles (start, end, width) in 0..1 layer space from the plugin's gradientTransform,
 *  which maps layer space to gradient space where the handles sit at (0, .5), (1, .5) and (0, 1). */
function gradientHandles(t: Transform | undefined): { x: number; y: number }[] | undefined {
  if (!t) return undefined;
  const [[a, b, c], [d, e, f]] = t;
  const det = a * e - b * d;
  if (Math.abs(det) < 1e-9) return undefined;
  const inv = (u: number, v: number) => ({ x: (e * (u - c) - b * (v - f)) / det, y: (a * (v - f) - d * (u - c)) / det });
  return [inv(0, 0.5), inv(1, 0.5), inv(0, 1)];
}

function paint(p: Paint): J {
  const bv = (p as J).boundVariables;
  if (bv) noteAliases(bv);
  const base = { type: p.type, visible: p.visible !== false, opacity: p.opacity ?? 1, boundVariables: bv };
  if (p.type === 'SOLID') return { ...base, color: { ...p.color, a: 1 } };
  if (p.type === 'IMAGE') return { ...base, imageRef: p.imageHash, scaleMode: p.scaleMode };
  if (p.type.startsWith('GRADIENT')) {
    const g = p as GradientPaint;
    return { ...base, gradientStops: g.gradientStops, gradientHandlePositions: gradientHandles(g.gradientTransform) };
  }
  return { ...base, type: 'OTHER' };
}

const paints = (v: J) => (Array.isArray(v) ? (v as Paint[]).map(paint) : []);

function lineHeightPx(lh: LineHeight, size: number): { lineHeightPx?: number; lineHeightUnit: string } {
  if (lh.unit === 'PIXELS') return { lineHeightPx: lh.value, lineHeightUnit: 'PIXELS' };
  if (lh.unit === 'PERCENT') return { lineHeightPx: (lh.value / 100) * size, lineHeightUnit: 'PIXELS' };
  return { lineHeightUnit: 'AUTO' };
}

function textFields(n: TextNode): J {
  let segs = n.getStyledTextSegments(['fontName', 'fontSize', 'fontWeight', 'fills', 'textDecoration', 'textCase', 'lineHeight', 'letterSpacing']);
  // An empty text layer has no segments; describe it with the layer's own (unmixed) style.
  if (!segs.length) {
    const pick = <T,>(v: T | typeof figma.mixed, d: T): T => (v === figma.mixed ? d : (v as T));
    segs = [{
      characters: '', start: 0, end: 0,
      fontName: pick(n.fontName, { family: 'Inter', style: 'Regular' }),
      fontSize: pick(n.fontSize, 14),
      fontWeight: pick(n.fontWeight, 400),
      fills: pick(n.fills, []),
      textDecoration: pick(n.textDecoration, 'NONE'),
      textCase: pick(n.textCase, 'ORIGINAL'),
      lineHeight: pick(n.lineHeight, { unit: 'AUTO' } as LineHeight),
      letterSpacing: pick(n.letterSpacing, { unit: 'PIXELS', value: 0 } as LetterSpacing),
    }] as unknown as typeof segs;
  }
  const styleOf = (s: (typeof segs)[number]) => ({
    fontFamily: s.fontName.family,
    fontWeight: s.fontWeight,
    fontSize: s.fontSize,
    italic: /italic|oblique/i.test(s.fontName.style),
    textDecoration: s.textDecoration,
    textCase: s.textCase,
    letterSpacing: s.letterSpacing.unit === 'PERCENT' ? (s.letterSpacing.value / 100) * s.fontSize : s.letterSpacing.value,
    ...lineHeightPx(s.lineHeight, s.fontSize),
    fills: paints(s.fills),
  });
  const longest = segs.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a), segs[0]);
  const base = styleOf(longest);
  const baseKey = JSON.stringify(base);
  const overrides: number[] = [];
  const table: Record<string, J> = {};
  segs.forEach((s, i) => {
    const st = styleOf(s);
    const id = JSON.stringify(st) === baseKey ? 0 : i + 1;
    if (id) table[String(id)] = st;
    for (let k = s.start; k < s.end; k++) overrides[k] = id;
  });
  const { fills, ...style } = base;
  return {
    characters: n.characters,
    fills,
    style: {
      ...style,
      textAlignHorizontal: n.textAlignHorizontal,
      textAlignVertical: n.textAlignVertical,
      textAutoResize: n.textAutoResize,
    },
    characterStyleOverrides: Object.keys(table).length ? overrides : [],
    styleOverrideTable: table,
  };
}

async function serialize(n: SceneNode): Promise<J> {
  const a: J = n;
  const bb = n.absoluteBoundingBox ?? { x: n.absoluteTransform[0][2], y: n.absoluteTransform[1][2], width: n.width, height: n.height };
  const o: J = {
    id: n.id,
    name: n.name,
    type: n.type,
    visible: n.visible,
    absoluteBoundingBox: bb,
    size: { x: n.width, y: n.height },
    relativeTransform: n.relativeTransform,
    opacity: a.opacity ?? 1,
    isMask: !!a.isMask,
    clipsContent: a.clipsContent,
    blendMode: a.blendMode,
  };
  if ('fills' in n && n.type !== 'TEXT' && !mixed(a.fills)) o.fills = paints(a.fills);
  if ('strokes' in n) {
    o.strokes = paints(a.strokes);
    o.strokeWeight = mixed(a.strokeWeight) ? a.strokeTopWeight ?? 1 : a.strokeWeight;
    o.strokeDashes = a.dashPattern ?? [];
  }
  if ('cornerRadius' in n) {
    o.rectangleCornerRadii = mixed(a.cornerRadius) || 'topLeftRadius' in a
      ? [a.topLeftRadius ?? 0, a.topRightRadius ?? 0, a.bottomRightRadius ?? 0, a.bottomLeftRadius ?? 0]
      : [a.cornerRadius, a.cornerRadius, a.cornerRadius, a.cornerRadius];
  }
  if ('effects' in n) {
    o.effects = (a.effects as Effect[]).map((e) =>
      e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW'
        ? { type: e.type, visible: e.visible, radius: e.radius, offset: e.offset, color: e.color }
        : { type: e.type, visible: e.visible },
    );
  }
  if ('layoutMode' in n) {
    Object.assign(o, {
      layoutMode: a.layoutMode,
      itemSpacing: a.itemSpacing,
      paddingTop: a.paddingTop,
      paddingRight: a.paddingRight,
      paddingBottom: a.paddingBottom,
      paddingLeft: a.paddingLeft,
      primaryAxisAlignItems: a.primaryAxisAlignItems,
      counterAxisAlignItems: a.counterAxisAlignItems,
      layoutWrap: a.layoutWrap,
    });
  }
  if ('constraints' in n && a.constraints) {
    const H: J = { MIN: 'LEFT', MAX: 'RIGHT', CENTER: 'CENTER', STRETCH: 'LEFT_RIGHT', SCALE: 'SCALE' };
    const V: J = { MIN: 'TOP', MAX: 'BOTTOM', CENTER: 'CENTER', STRETCH: 'TOP_BOTTOM', SCALE: 'SCALE' };
    o.constraints = { horizontal: H[a.constraints.horizontal] ?? 'LEFT', vertical: V[a.constraints.vertical] ?? 'TOP' };
  }
  if ('layoutGrow' in n) {
    Object.assign(o, {
      layoutGrow: a.layoutGrow,
      layoutAlign: a.layoutAlign,
      layoutPositioning: a.layoutPositioning,
      layoutSizingHorizontal: a.layoutSizingHorizontal,
      layoutSizingVertical: a.layoutSizingVertical,
    });
  }
  if (n.type === 'TEXT') Object.assign(o, textFields(n));
  if (a.boundVariables && Object.keys(a.boundVariables).length) {
    o.boundVariables = a.boundVariables;
    noteAliases(a.boundVariables);
  }
  if (Array.isArray(a.reactions) && a.reactions.length) {
    o.reactions = [];
    for (const r of a.reactions as J[]) {
      const actions: J[] = r.actions ?? (r.action ? [r.action] : []);
      const out: J[] = [];
      for (const act of actions) {
        if (act?.type === 'NODE' && act.destinationId) {
          const dest = await figma.getNodeByIdAsync(act.destinationId);
          out.push({ ...act, destinationName: dest?.name ?? null });
        } else if (act) out.push(act);
      }
      o.reactions.push({ trigger: r.trigger, actions: out });
    }
  }
  if (n.type === 'INSTANCE') {
    const main = await n.getMainComponentAsync();
    if (main) {
      const set = main.parent?.type === 'COMPONENT_SET' ? main.parent : null;
      o.componentName = set ? set.name : main.name;
      o.componentId = main.id;
      o.mainComponentName = main.name;
      if (set) {
        o.componentSetId = set.id;
        o.componentSetName = set.name;
      }
      if (main.description) o.description = main.description;
    }
    try {
      // Only types and values are read; instance-swap preferredValues can list hundreds of icons.
      o.componentProperties = Object.fromEntries(Object.entries(a.componentProperties as Record<string, J>).map(([k, v]) => [k, { type: v.type, value: v.value }]));
    } catch {
      /* not readable on some instances */
    }
  }
  if (a.componentPropertyReferences) o.componentPropertyReferences = a.componentPropertyReferences;
  if (a.overlayPositionType) {
    o.overlayPositionType = a.overlayPositionType;
    o.overlayBackground = a.overlayBackground;
    o.overlayBackgroundInteraction = a.overlayBackgroundInteraction;
  }
  if (n.type === 'COMPONENT' && n.description) o.description = n.description;
  if ('children' in n) o.children = await Promise.all((n.children as SceneNode[]).map(serialize));
  return o;
}

const FRAMEISH = new Set(['FRAME', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'GROUP', 'SECTION']);

/** Local variables plus any library variables the selection uses, in the REST "meta" shape. */
async function readVariables(): Promise<VariablesMeta> {
  const meta: VariablesMeta = { variables: {}, variableCollections: {} };
  const addCollection = (c: VariableCollection) => {
    meta.variableCollections[c.id] = { id: c.id, name: c.name, modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })), defaultModeId: c.defaultModeId };
  };
  const addVariable = (v: Variable) => {
    meta.variables[v.id] = { id: v.id, name: v.name, variableCollectionId: v.variableCollectionId, resolvedType: v.resolvedType as J, valuesByMode: v.valuesByMode as J, remote: v.remote };
    noteAliases(v.valuesByMode);
  };
  for (const c of await figma.variables.getLocalVariableCollectionsAsync()) addCollection(c);
  for (const v of await figma.variables.getLocalVariablesAsync()) addVariable(v);
  // Library variables: follow bindings and aliases until nothing new turns up.
  let pending = [...seenVarIds].filter((id) => !meta.variables[id]);
  while (pending.length) {
    for (const id of pending) {
      const v = await figma.variables.getVariableByIdAsync(id);
      if (!v) {
        seenVarIds.delete(id); // not available (e.g. library not enabled); bound values stay literal
        continue;
      }
      addVariable(v);
      if (!meta.variableCollections[v.variableCollectionId]) {
        const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId);
        if (c) addCollection(c);
      }
    }
    pending = [...seenVarIds].filter((id) => !meta.variables[id]);
  }
  return meta;
}

const MAX_INLINE_IMAGE = 150 * 1024;

/**
 * Re-exports image `ref` smaller: the whole picture (not one layer's crop, and without that layer's
 * other fills or children), at up to 2x the largest size it is shown at under `root`. A temporary
 * rectangle filled with the picture is exported and removed again.
 */
async function downscale(root: SceneNode, ref: string): Promise<Uint8Array | null> {
  const img = figma.getImageByHash(ref);
  if (!img) return null;
  const size = await img.getSizeAsync();
  // Scale at which the picture covers its largest layer (Fill), so it stays sharp there.
  let need = 0;
  const stack: SceneNode[] = [root];
  while (stack.length) {
    const n = stack.pop()!;
    const fills = 'fills' in n && Array.isArray(n.fills) ? (n.fills as readonly Paint[]) : [];
    if (fills.some((f) => f.type === 'IMAGE' && f.visible !== false && f.imageHash === ref)) need = Math.max(need, n.width / size.width, n.height / size.height);
    if ('children' in n) stack.push(...(n.children as SceneNode[]));
  }
  if (!need) return null;
  let rect: RectangleNode | null = null;
  try {
    rect = figma.createRectangle();
    rect.resize(size.width, size.height);
    rect.fills = [{ type: 'IMAGE', imageHash: ref, scaleMode: 'FILL' }];
    // Figma's JPEG export is high quality, so step down from 2x until it fits.
    let best: Uint8Array | null = null;
    for (const s of [2, 1.5, 1]) {
      const scale = Math.min(need * s, 1, 2400 / Math.max(size.width, size.height));
      const out = await rect.exportAsync({ format: 'JPG', constraint: { type: 'SCALE', value: scale } });
      if (!best || out.length < best.length) best = out;
      if (out.length <= MAX_INLINE_IMAGE) break;
    }
    return best;
  } catch (e) {
    console.warn('Image downscale failed', ref, e);
    return null;
  } finally {
    rect?.remove();
  }
}

/** The top-level frame or section a frame sits in, if it is nested (a board of screens). */
function boardOf(n: BaseNode): BaseNode | null {
  let p = n.parent;
  let top: BaseNode | null = null;
  while (p && p.type !== 'PAGE' && p.type !== 'DOCUMENT') {
    top = p;
    p = p.parent;
  }
  return top;
}

/** Fetches overlay frames and component sets referenced by the selection, following overlays that open more overlays. */
async function readContext(irs: IRNode[]): Promise<DesignContext> {
  const ctx = buildContext(irs);
  for (let round = 0; round < 5; round++) {
    const { overlayIds, setIds } = contextIds(irs, ctx);
    if (!overlayIds.length && !setIds.length) break;
    for (const id of overlayIds) {
      const n = (await figma.getNodeByIdAsync(id)) as SceneNode | null;
      if (n && 'children' in n) ctx.overlays.set(id, fromRest(await serialize(n)));
      else ctx.overlays.delete(id);
    }
    for (const id of setIds) {
      const n = (await figma.getNodeByIdAsync(id)) as SceneNode | null;
      ctx.variantSets.set(id, n && n.type === 'COMPONENT_SET' ? variantsFromJson(await serialize(n)) : []);
    }
    if (!overlayIds.length) break;
  }
  indexInstances(ctx, irs);
  return ctx;
}

const formulasKey = () => 'formulas:' + figma.root.name;

/** Selects every frame on the page with the same size as the selected one (all the screens of a design). */
function selectSimilar() {
  const ref = figma.currentPage.selection.find((n) => FRAMEISH.has(n.type) && n.type !== 'SECTION' && n.type !== 'GROUP');
  if (!ref) return 0;
  const w = Math.round(ref.width), h = Math.round(ref.height);
  const hits: SceneNode[] = [];
  const walk = (n: BaseNode & ChildrenMixin) => {
    for (const c of n.children) {
      if (!c.visible) continue;
      if ((c.type === 'FRAME' || c.type === 'COMPONENT' || c.type === 'INSTANCE') && Math.abs(c.width - w) <= 1 && Math.abs(c.height - h) <= 1) {
        hits.push(c);
        continue; // not inside a match
      }
      if ('children' in c && c.type !== 'INSTANCE') walk(c as BaseNode & ChildrenMixin);
    }
  };
  walk(figma.currentPage);
  figma.currentPage.selection = hits;
  return hits.length;
}

/** Pixel size of every image fill in the trees, for the huge-picture check. */
async function imageSizes(irs: ReturnType<typeof fromRest>[]): Promise<Map<string, { width: number; height: number }>> {
  const refs = new Set<string>();
  const walk = (n: ReturnType<typeof fromRest>) => {
    for (const p of n.fills) if (p.kind === 'image') refs.add(p.ref);
    n.children.forEach(walk);
  };
  irs.forEach(walk);
  const out = new Map<string, { width: number; height: number }>();
  for (const ref of refs) {
    try {
      const img = figma.getImageByHash(ref);
      if (img) out.set(ref, await img.getSizeAsync());
    } catch (e) {
      console.warn('Image size failed', ref, e);
    }
  }
  return out;
}

/** Design check: what the conversion would warn about, per layer, without exporting anything. */
async function checkSelection(options: Partial<ConvertOptions>) {
  const sel = figma.currentPage.selection.filter((n) => FRAMEISH.has(n.type));
  if (sel.length === 0) {
    figma.ui.postMessage({ type: 'empty' });
    return;
  }
  const o: ConvertOptions = { ...defaultOptions, ...options };
  const irs: ReturnType<typeof fromRest>[] = [];
  for (const [i, node] of sel.entries()) {
    figma.ui.postMessage({ type: 'progress', text: `Checking "${node.name}" (${i + 1}/${sel.length})…` });
    irs.push(fromRest(await serialize(node)));
  }
  const findings = designCheck({ roots: irs, options: o, imageSizes: await imageSizes(irs) });
  figma.ui.postMessage({ type: 'check', findings, frames: sel.map((n) => n.name) });
}

/** Selects layers from a design check finding and zooms to them. */
async function selectLayers(ids: string[]) {
  const nodes: SceneNode[] = [];
  for (const id of ids) {
    const n = await figma.getNodeByIdAsync(id);
    if (n && 'visible' in n) nodes.push(n as SceneNode);
  }
  if (!nodes.length) {
    figma.notify('That layer is gone; run the check again.');
    return;
  }
  // Layers can sit on another page; switch to it first.
  let page: BaseNode | null = nodes[0];
  while (page && page.type !== 'PAGE') page = page.parent;
  if (page && page !== figma.currentPage) await figma.setCurrentPageAsync(page as PageNode);
  figma.currentPage.selection = nodes.filter((n) => {
    let p: BaseNode | null = n;
    while (p && p.type !== 'PAGE') p = p.parent;
    return p === figma.currentPage;
  });
  figma.viewport.scrollAndZoomIntoView(figma.currentPage.selection);
}

async function convertSelection(options: Partial<ConvertOptions>, snapshot = false) {
  const sel = figma.currentPage.selection.filter((n) => FRAMEISH.has(n.type));
  if (sel.length === 0) {
    figma.ui.postMessage({ type: 'empty' });
    return;
  }
  const spParsed = parseLinkLines(String((options as J).sharePointText ?? ''));
  const o: ConvertOptions = { ...defaultOptions, ...options, sharePoint: spParsed.links };
  const useVariables = (options as J).useVariables !== false;
  const used = new Set<string>();
  const media = new Map<string, MediaFile>();
  const results: ScreenResult[] = [];
  seenVarIds.clear();
  const jsons: J[] = [];
  for (const [i, node] of sel.entries()) {
    figma.ui.postMessage({ type: 'progress', text: `Reading "${node.name}" (${i + 1}/${sel.length})…` });
    jsons.push(await serialize(node));
  }
  const refs = sel.map((n, i) => ({ id: n.id, name: n.name, width: (n as FrameNode).width, height: (n as FrameNode).height, context: boardOf(n)?.name ?? null, i }));
  const layoutIn: Partial<AppLayout> = (options as J).layout ?? { fit: o.responsive === 'off' ? 'fixed' : 'responsive' };
  const picked = pickLayouts(o.output === 'screen' && o.mergeBreakpoints !== false ? groupBreakpoints(refs) : refs.map((r) => [r]), layoutIn.device ?? 'any');
  const groups = picked.groups;
  const layout = resolveLayout(layoutIn, groups.flat());
  o.responsive = layoutConvertOptions(layout, o.responsive).responsive;
  o.screenNames = planGroupScreenNames(groups);
  let formulas = '';
  let formulaNote = '';
  let varMeta: VariablesMeta | null = null;
  if (snapshot) varMeta = await readVariables();
  else if (useVariables) {
    figma.ui.postMessage({ type: 'progress', text: 'Reading variables…' });
    // Formulas the app already has: pasted in the plugin, else what earlier conversions of this file produced.
    const pasted = String((options as J).existingFormulas ?? '').trim();
    const existing = pasted || ((await figma.clientStorage.getAsync(formulasKey())) as string | undefined) || '';
    const table = buildVariables(await readVariables(), formulaNamesById(existing));
    if (table.count || existing) {
      o.variables = table.count ? table : null;
      const merged = mergeFormulas(existing, table.count ? table.formulas : '');
      formulas = merged.text;
      if (existing) {
        formulaNote = merged.added.length || merged.updated.length
          ? `App.Formulas merged with ${pasted ? 'the formulas you pasted' : 'earlier conversions'}: ${merged.added.length} added, ${merged.updated.length} updated. Replace all of App.Formulas with it.`
          : `App.Formulas: nothing new since ${pasted ? 'the formulas you pasted' : 'earlier conversions'}.`;
      }
      await figma.clientStorage.setAsync(formulasKey(), formulas);
      const start = themeOnStart(formulas);
      if (start) formulaNote = `${formulaNote ? formulaNote + ' ' : ''}Light/Dark switch at run time: also set App.OnStart to ${start} when pasting (the app file already does).`;
    }
  }
  const assets = emptyAssets();
  const irs: ReturnType<typeof fromRest>[] = jsons.map((j) => fromRest(j));
  // Overlays the prototype opens and the variants of components in use (hover, pressed, selected...).
  figma.ui.postMessage({ type: 'progress', text: 'Reading overlays and component variants…' });
  const context = await readContext(irs);
  o.context = context;
  const exportRoots: { ir: IRNode; node: SceneNode }[] = sel.map((node, i) => ({ ir: irs[i], node }));
  for (const ir of contextAssetRoots(context)) {
    const node = (await figma.getNodeByIdAsync(ir.id)) as SceneNode | null;
    if (node) exportRoots.push({ ir, node });
  }
  for (const { ir, node } of exportRoots) {
    const plan = planAssets(ir, o);
    figma.ui.postMessage({ type: 'progress', text: `Exporting ${plan.svgNodes.length} graphics and ${plan.imageRefs.length} images…` });
    for (const id of plan.svgNodes) {
      const target = (await figma.getNodeByIdAsync(id)) as SceneNode | null;
      if (!target || !('exportAsync' in target)) continue;
      try {
        const bytes = await target.exportAsync({ format: 'SVG', svgOutlineText: true, svgIdAttribute: false });
        assets.nodes.set(id, dataUri(bytes, 'image/svg+xml'));
      } catch (e) {
        console.warn('SVG export failed', id, e);
      }
    }
    for (const ref of plan.imageRefs) {
      if (assets.imageFills.has(ref)) continue; // already exported for an earlier frame
      const img = figma.getImageByHash(ref);
      if (!img) continue;
      try {
        let bytes = await img.getBytesAsync();
        // Large photos would make the pasted YAML huge: re-export them at 2x their size on the canvas.
        if (bytes.length > MAX_INLINE_IMAGE) {
          const small = await downscale(node, ref);
          if (small && small.length < bytes.length) bytes = small;
        }
        assets.imageFills.set(ref, dataUri(bytes));
      } catch (e) {
        console.warn('Image read failed', ref, e);
      }
    }
  }
  if (snapshot) {
    // Fidelity test input: the layers as serialised, the exported assets and Figma's own picture.
    const frames: Snapshot['frames'] = [];
    for (const [i, node] of sel.entries()) {
      figma.ui.postMessage({ type: 'progress', text: `Exporting "${node.name}" as PNG (${i + 1}/${sel.length})…` });
      const png = await (node as FrameNode).exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 1 } });
      frames.push({ node: jsons[i], png: dataUri(png, 'image/png') });
    }
    const snap: Snapshot = {
      format: SNAPSHOT_FORMAT,
      version: 1,
      file: figma.root.name,
      created: new Date().toISOString(),
      frames,
      variables: varMeta,
      assets: { nodes: Object.fromEntries(assets.nodes), imageFills: Object.fromEntries(assets.imageFills) },
    };
    const base = (figma.root.name || 'figma').replace(/[\\/:*?"<>|]+/g, ' ').trim();
    figma.ui.postMessage({ type: 'snapshot', json: JSON.stringify(snap), fileName: `${base}.snapshot.json` });
    return;
  }
  const layoutNotes: string[] = [];
  if (picked.dropped.length) layoutNotes.push(`Left out ${picked.dropped.map((f) => f.name).join(', ')}: they are not drawn for this kind of device.`);
  for (const g of groups) {
    // A fixed-size app scales frames drawn at another width; layouts of one screen keep their size.
    if (g.length === 1) {
      const note = fitFrameToLayout(irs[g[0].i], layout);
      if (note) layoutNotes.push(note);
    }
    if (g.length > 1) results.push(convertBreakpointScreen(g.map((r) => irs[r.i]), assets, o, used, media));
    else results.push(convertFrame(irs[g[0].i], assets, o, used, media).result);
  }

  // Named formulas the screens' logic needs ([role: …] checks).
  const logicFx = withLogicFormulas('', results);
  if (logicFx) formulas = mergeFormulas(formulas, logicFx).text;
  let yaml: string;
  if (o.output === 'screen') yaml = screensYaml(results);
  else yaml = results.map((r) => r.controls.map((c) => controlYaml(c, 0)).join('')).join('');
  // A whole app file needs screens and embedded pictures (Media files would have to be uploaded).
  let msapp: Uint8Array | null = null;
  const appName = (figma.root.name || 'Figma app').slice(0, 60);
  const settings: AppSettings = (options as J).app ?? {};
  const settingProps = appSettingsProps(settings);
  if (o.output === 'screen' && o.imageMode !== 'media') {
    try {
      msapp = buildMsapp({ appName, screens: results, formulas, layout, settings });
    } catch (e) {
      console.warn('App file failed', e);
    }
  }
  const warnings = [...new Set([...spParsed.errors, ...layoutNotes, ...results.flatMap((r) => r.warnings)])];
  const findings = groupIssues(results.flatMap((r) => r.issues));
  const checklist = dataChecklist(results, appName, spParsed.links);
  const usedLists = spParsed.links.filter((l) => results.some((r) => r.data?.some((d) => d.linked && d.source?.toLowerCase() === l.source.toLowerCase())));
  const stats: Record<string, number> = {};
  for (const r of results) for (const [k, v] of Object.entries(r.stats)) stats[k] = (stats[k] ?? 0) + v;
  figma.ui.postMessage({
    type: 'result',
    yaml,
    formulas,
    appYaml: formulas || Object.keys(settingProps).length ? appYaml(formulas, settingProps) : '',
    media: [...media.values()],
    warnings,
    findings,
    checklist,
    formulaNote,
    stats,
    layout,
    layoutSteps: [...layoutSteps(layout), ...appSettingsSteps(settings), ...addListSteps(usedLists), ...logicSteps(results)],
    frames: results.map((r) => ({ name: r.name, width: Math.round(r.width), height: Math.round(r.height) })),
    fileName: (results.length === 1 ? results[0].name : 'Screens') + '.pa.yaml',
    msapp,
    appFileName: appName.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.msapp',
  });
}

figma.ui.onmessage = async (msg: J) => {
  if (msg.type === 'convert') {
    const { existingFormulas: _ignored, ...keep } = msg.options ?? {};
    await figma.clientStorage.setAsync('options', keep);
    try {
      await convertSelection(msg.options);
    } catch (e) {
      figma.ui.postMessage({ type: 'error', text: String((e as Error)?.message ?? e) });
    }
  } else if (msg.type === 'snapshot') {
    try {
      await convertSelection(msg.options, true);
    } catch (e) {
      figma.ui.postMessage({ type: 'error', text: String((e as Error)?.message ?? e) });
    }
  } else if (msg.type === 'check') {
    try {
      await checkSelection(msg.options);
    } catch (e) {
      figma.ui.postMessage({ type: 'error', text: String((e as Error)?.message ?? e) });
    }
  } else if (msg.type === 'select') await selectLayers(msg.ids ?? []);
  else if (msg.type === 'notify') figma.notify(msg.text);
  else if (msg.type === 'selectSimilar') {
    const n = selectSimilar();
    figma.notify(n ? `Selected ${n} frames of the same size.` : 'Select one screen frame first.');
  } else if (msg.type === 'resetFormulas') {
    await figma.clientStorage.deleteAsync(formulasKey());
    figma.notify('Forgot the App.Formulas from earlier conversions of this file.');
  }
  else if (msg.type === 'ready') {
    figma.ui.postMessage({ type: 'presets', presets: SIZE_PRESETS });
    figma.ui.postMessage({ type: 'options', options: (await figma.clientStorage.getAsync('options')) ?? {} });
    figma.ui.postMessage({ type: 'selection', count: figma.currentPage.selection.length });
  }
};

figma.on('selectionchange', () => figma.ui.postMessage({ type: 'selection', count: figma.currentPage.selection.length }));
