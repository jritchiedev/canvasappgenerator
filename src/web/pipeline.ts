// Browser version of the command line pipeline: Figma file JSON -> Power Apps YAML files in memory.

import {
  fromRest, topFrames, frameNameMap, planAssets, convertFrame, emptyAssets, dataUri, defaultOptions,
  buildVariables, themeOnStart, appYaml, mergeFormulas, groupBreakpoints, planGroupScreenNames, convertBreakpointScreen,
  toYaml, formulaNamesById, screensYaml, buildMsapp, dataChecklist, type ScreenResult, type ConvertOptions, type Assets, type MediaFile,
  type VariablesMeta, contextFromRest, contextAssetRoots,
} from '../core';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

export function parseFigmaUrl(s: string): { key: string; nodeId: string | null } {
  const m = s.match(/figma\.com\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/);
  const key = m ? m[1] : s.trim();
  const n = s.match(/[?&]node-id=([^&#]+)/);
  return { key, nodeId: n ? decodeURIComponent(n[1]).replace('-', ':') : null };
}

export class FigmaApi {
  constructor(private token: string, readonly key: string) {}
  async get(path: string): Promise<J> {
    let res: Response;
    try {
      res = await fetch(`https://api.figma.com${path}`, { headers: { 'X-Figma-Token': this.token } });
    } catch {
      throw new Error('Could not reach the Figma API. Check your connection, or use a saved JSON file instead.');
    }
    if (res.status === 403) throw new Error('Figma refused the token (403). Check it has file read access and that you can open this file.');
    if (res.status === 404) throw new Error('Figma could not find this file (404). Check the link.');
    if (!res.ok) throw new Error(`Figma API ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }
  async download(url: string): Promise<Uint8Array> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Image download failed (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** Loads a Figma file (or the one node a link points at) in the shape the converter reads. */
export async function loadFile(api: FigmaApi, nodeId: string | null, log: (s: string) => void): Promise<J> {
  let file: J;
  if (nodeId) {
    log(`Fetching node ${nodeId}…`);
    const r = await api.get(`/v1/files/${api.key}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`);
    const entry = r.nodes?.[nodeId];
    if (!entry) throw new Error(`Node ${nodeId} not found in this file.`);
    file = { name: r.name, document: { children: [{ name: 'Selection', children: [entry.document] }] }, components: entry.components, componentSets: entry.componentSets };
    try {
      file.frameNames = frameNameMap(await api.get(`/v1/files/${api.key}?depth=2`));
    } catch {
      /* prototype link names stay unknown; links get a warning */
    }
  } else {
    log('Fetching file…');
    file = await api.get(`/v1/files/${api.key}?geometry=paths`);
  }
  file.frameNames ??= frameNameMap(file);
  return file;
}

export interface Frame { id: string; name: string; page: string; node: J }
export const framesOf = (file: J): Frame[] => topFrames(file);

export interface WebOptions {
  output: 'screen' | 'container';
  imageMode: 'inline' | 'media';
  responsive: 'smart' | 'constraints' | 'off';
  mergeBreakpoints: boolean;
  preserveAutoLayout: boolean;
  detectComponents: boolean;
  detectGalleries: boolean;
  includeHidden: boolean;
  fontScale: number;
  useVariables: boolean;
  controlSet?: 'classic' | 'modern';
}

export interface OutFile { name: string; kind: 'screen' | 'all' | 'formulas' | 'report'; text: string; label: string; warnings: string[] }
export interface Output { files: OutFile[]; media: MediaFile[]; steps: string[]; variableCount: number; app?: { name: string; bytes: Uint8Array } }

export async function convert(
  file: J,
  frames: Frame[],
  w: WebOptions,
  api: FigmaApi | null,
  existingFormulas: string,
  variablesMeta: VariablesMeta | null,
  log: (s: string) => void,
): Promise<Output> {
  const variables = buildVariables(w.useVariables ? variablesMeta : null, formulaNamesById(existingFormulas));
  const o: ConvertOptions = {
    ...defaultOptions,
    output: w.output,
    fontScale: w.fontScale || 0.75,
    preserveAutoLayout: w.preserveAutoLayout,
    detectComponents: w.detectComponents,
    detectGalleries: w.detectGalleries,
    includeHidden: w.includeHidden,
    imageMode: w.imageMode,
    variables: variables.count ? variables : null,
    responsive: w.responsive,
    mergeBreakpoints: w.mergeBreakpoints,
    controlSet: w.controlSet ?? 'classic',
  };
  const refs = frames.map((f, i) => ({ id: f.id, name: f.name, width: f.node.absoluteBoundingBox?.width ?? 0, context: f.page, i }));
  const groups = o.output === 'screen' && o.mergeBreakpoints ? groupBreakpoints(refs) : refs.map((r) => [r]);
  o.screenNames = planGroupScreenNames(groups);

  const used = new Set<string>();
  const media = new Map<string, MediaFile>();
  let fillUrls: Record<string, string> | null = null;
  const results: ScreenResult[] = [];
  const files: OutFile[] = [];
  // Every frame's tree first, so components shared between screens become one component, and
  // overlays and component variants are found in the file.
  const allIrs = groups.map((g) => g.map((r) => fromRest(frames[r.i].node, file)));
  o.context = contextFromRest(file, allIrs.flat());
  const extraRoots = contextAssetRoots(o.context);

  // Pictures and icons for every frame first: a component shared by several screens is drawn once,
  // from whichever screen holds its instances.
  const assets: Assets = emptyAssets();
  let failed = 0;
  if (api) {
    for (const [gi, g] of groups.entries()) {
      const label = g.map((r) => frames[r.i].name).join(' + ');
      for (const ir of [...allIrs[gi], ...(gi === 0 ? extraRoots : [])]) {
        const plan = planAssets(ir, o);
        const svgs = plan.svgNodes.filter((id) => !assets.nodes.has(id));
        for (let i = 0; i < svgs.length; i += 50) {
          const ids = svgs.slice(i, i + 50);
          log(`Fetching ${ids.length} vector images for ${label}…`);
          const r = await api.get(`/v1/images/${api.key}?ids=${encodeURIComponent(ids.join(','))}&format=svg&svg_outline_text=true&svg_include_id=false`);
          await Promise.all(Object.entries(r.images as Record<string, string | null>).map(async ([id, url]) => {
            if (url) await api.download(url).then((b) => assets.nodes.set(id, dataUri(b, 'image/svg+xml')), () => failed++);
          }));
        }
        const refs = plan.imageRefs.filter((ref) => !assets.imageFills.has(ref));
        if (refs.length) {
          log(`Fetching ${refs.length} pictures for ${label}…`);
          fillUrls ??= (await api.get(`/v1/files/${api.key}/images`)).meta.images;
          await Promise.all(refs.map(async (ref) => {
            const url = fillUrls![ref];
            if (url) await api.download(url).then((b) => assets.imageFills.set(ref, dataUri(b)), () => failed++);
          }));
        }
      }
    }
  }

  for (const [gi, g] of groups.entries()) {
    const label = g.map((r) => frames[r.i].name).join(' + ');
    log(`Converting ${label}…`);
    const irs = allIrs[gi];
    const result = g.length > 1 ? convertBreakpointScreen(irs, assets, o, used, media) : convertFrame(irs[0], assets, o, used, media).result;
    results.push(result);
    const warnings = [...result.warnings];
    if (failed && gi === 0) warnings.unshift(`${failed} image(s) could not be downloaded from Figma and are left as placeholders. Try again, or use the Figma plugin.`);
    if (!api) warnings.unshift('Converted from a JSON file: vectors and pictures are left as placeholders. Use a Figma link and token to bring them along.');
    files.push({ name: `${result.name}.pa.yaml`, kind: 'screen', text: toYaml(result), label, warnings });
  }
  if (o.output === 'screen' && results.length > 1) {
    files.unshift({ name: 'AllScreens.pa.yaml', kind: 'all', text: screensYaml(results), label: `All ${results.length} screens`, warnings: [] });
  }
  if (variables.count || existingFormulas.trim()) {
    const merged = mergeFormulas(existingFormulas, variables.count ? variables.formulas : '');
    files.push({ name: 'App.Formulas.txt', kind: 'formulas', text: merged.text, label: 'App.Formulas', warnings: [] });
    files.push({ name: 'App.pa.yaml', kind: 'formulas', text: appYaml(merged.text), label: 'App.pa.yaml', warnings: [] });
  }
  if (o.output === 'screen' && results.length) {
    const appName = String(file?.name || 'the app');
    files.push({ name: 'DataChecklist.md', kind: 'report', text: dataChecklist(results, appName), label: 'Data checklist', warnings: [] });
  }
  // Whole app in one file: open it with Apps > Import app > From file. Pictures must be inline for that.
  let app: Output['app'];
  if (o.output === 'screen' && o.imageMode !== 'media' && results.length) {
    const name = String(file?.name || 'Figma app').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'Figma app';
    const merged = mergeFormulas(existingFormulas, variables.count ? variables.formulas : '');
    app = { name, bytes: buildMsapp({ appName: name, screens: results, formulas: merged.text, responsive: o.responsive !== 'off' }) };
  }
  const steps = [
    o.responsive === 'off'
      ? 'Set the screen size to the design size (Settings > Display > Size).'
      : 'Once per app: Settings > Display > App layout: Responsive (older Studio: turn off Scale to fit).',
  ];
  if (variables.count) steps.push('Copy App.Formulas, select App in the Tree view and paste it into the Formulas property, replacing what is there.');
  const start = themeOnStart(variables.formulas);
  if (start) steps.push(`Light/Dark theme: set App.OnStart to ${start}. Set(gblThemeMode, "Dark") anywhere then switches every themed color (the app file does this for you).`);
  if (media.size) steps.push(`Download the images zip and upload all ${media.size} files under Media > Upload, keeping the file names.`);
  if (o.output === 'container') steps.push('Copy a screen file, select a screen in Studio and press Ctrl+V on the canvas.');
  else if (results.length > 1) steps.push('Copy AllScreens.pa.yaml, then in the Tree view open a screen\'s "..." menu and choose Paste: every screen arrives at once.');
  else steps.push('Copy the screen file, then in the Tree view open a screen\'s "..." menu and choose Paste.');
  if (app) steps.unshift(`Fastest: Download app, then in Power Apps go to Apps > Import app > From file and pick ${app.name}.msapp. Every screen, App.Formulas and picture is already in it (pictures need a Figma link, not a JSON file). Or paste the files below into an app you have.`);
  return { files, media: [...media.values()], steps, variableCount: variables.count, app };
}
