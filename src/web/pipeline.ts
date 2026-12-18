import {
  fromRest, topFrames, frameNameMap, planAssets, convertFrame, emptyAssets, dataUri, defaultOptions,
  buildVariables, themeOnStart, appYaml, mergeFormulas, groupBreakpoints, planGroupScreenNames, convertBreakpointScreen,
  toYaml, formulaNamesById, screensYaml, buildMsapp, buildSolution, solutionPlan, deploymentSettings, flowDefinitions, dataChecklist, type ScreenResult, type ConvertOptions, type Assets, type MediaFile,
  type VariablesMeta, contextFromRest, contextAssetRoots,
  pickLayouts, resolveLayout, layoutConvertOptions, fitFrameToLayout, layoutSteps, type AppLayout,
  appSettingsProps, appSettingsSteps, type AppSettings, addListSteps, type SpLinks, withLogicFormulas, logicSteps,
} from '../core';
import type { FileApi } from './figma';

type J = any;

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
  /** Icons named like Power Apps icons become the built-in Icon control. */
  builtinIcons?: boolean;
  /** Device, size and orientation of the app. Without it, responsive 'off' means a fixed app. */
  layout?: Partial<AppLayout>;
  /** Description, tile colour, language, error handling and exit prompt of the app. */
  appSettings?: AppSettings;
  /** {Source} names in the design linked to SharePoint lists. */
  sharePoint?: SpLinks;
}

export interface OutFile { name: string; kind: 'screen' | 'all' | 'formulas' | 'report'; text: string; label: string; warnings: string[] }
export interface Step { text: string; copy?: string; media?: boolean }
export interface Output { files: OutFile[]; media: MediaFile[]; steps: Step[]; variableCount: number; app?: { name: string; bytes: Uint8Array };
  /** The app in a Power Platform solution, and its deployment settings (see docs/SOLUTIONS.md). */
  solution?: { name: string; bytes: Uint8Array; settings: string }; layout?: import('../core').ResolvedLayout }

export interface ConvertInput {
  file: J;
  frames: Frame[];
  options: WebOptions;
  api: FileApi | null;
  existingFormulas: string;
  variables: VariablesMeta | null;
  assets?: Assets;
  missingPictures?: string;
}

export async function convert(input: ConvertInput, log: (s: string) => void): Promise<Output> {
  const { file, frames, options: w, api, existingFormulas, variables: variablesMeta } = input;
  const variables = buildVariables(w.useVariables ? variablesMeta : null, formulaNamesById(existingFormulas));
  const o: ConvertOptions = {
    ...defaultOptions,
    output: w.output,
    sharePoint: w.sharePoint ?? [],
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
    builtinIcons: !!w.builtinIcons,
  };
  const refs = frames.map((f, i) => ({ id: f.id, name: f.name, width: f.node.absoluteBoundingBox?.width ?? 0, height: f.node.absoluteBoundingBox?.height ?? 0, context: f.page, i }));
  const layoutIn: Partial<AppLayout> = w.layout ?? { fit: w.responsive === 'off' ? 'fixed' : 'responsive' };
  const picked = pickLayouts(o.output === 'screen' && o.mergeBreakpoints ? groupBreakpoints(refs) : refs.map((r) => [r]), layoutIn.device ?? 'any');
  const groups = picked.groups;
  const layout = resolveLayout(layoutIn, groups.flat());
  o.responsive = layoutConvertOptions(layout, w.responsive).responsive;
  o.screenNames = planGroupScreenNames(groups);

  const used = new Set<string>();
  const media = new Map<string, MediaFile>();
  let fillUrls: Record<string, string> | null = null;
  const results: ScreenResult[] = [];
  const files: OutFile[] = [];
  const allIrs = groups.map((g) => g.map((r) => fromRest(frames[r.i].node, file)));
  // A fixed-size app scales frames drawn at another width; layouts of one screen keep their size.
  const fitNotes = allIrs.map((g) => (g.length === 1 ? fitFrameToLayout(g[0], layout) : null));
  if (picked.dropped.length) log(`Left out ${picked.dropped.map((f) => f.name).join(', ')}: not drawn for this kind of device.`);
  o.context = contextFromRest(file, allIrs.flat());
  const extraRoots = contextAssetRoots(o.context);

  const assets: Assets = emptyAssets();
  for (const [k, v] of input.assets?.nodes ?? []) assets.nodes.set(k, v);
  for (const [k, v] of input.assets?.imageFills ?? []) assets.imageFills.set(k, v);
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
    if (fitNotes[gi]) warnings.unshift(fitNotes[gi]!);
    if (picked.dropped.length && gi === 0) warnings.unshift(`Left out ${picked.dropped.map((f) => f.name).join(', ')}: they are not drawn for this kind of device.`);
    if (failed && gi === 0) warnings.unshift(`${failed} ${failed === 1 ? 'picture' : 'pictures'} did not download from Figma and show as grey boxes. Convert again to retry.`);
    if (!api && input.missingPictures && gi === 0) warnings.unshift(input.missingPictures);
    files.push({ name: `${result.name}.pa.yaml`, kind: 'screen', text: toYaml(result), label, warnings });
  }
  if (o.output === 'screen' && results.length > 1) {
    files.unshift({ name: 'AllScreens.pa.yaml', kind: 'all', text: screensYaml(results), label: 'All screens', warnings: [] });
  }
  const settingProps = appSettingsProps(w.appSettings);
  const incoming = withLogicFormulas(variables.count ? variables.formulas : '', results);
  if (incoming.trim() || existingFormulas.trim()) {
    const merged = mergeFormulas(existingFormulas, incoming);
    files.push({ name: 'App.Formulas.txt', kind: 'formulas', text: merged.text, label: 'App.Formulas', warnings: [] });
    files.push({ name: 'App.pa.yaml', kind: 'formulas', text: appYaml(merged.text, settingProps), label: 'App.pa.yaml', warnings: [] });
  } else if (Object.keys(settingProps).length) {
    files.push({ name: 'App.pa.yaml', kind: 'formulas', text: appYaml('', settingProps), label: 'App.pa.yaml', warnings: [] });
  }
  if (o.output === 'screen' && results.length) {
    const appName = String(file?.name || 'the app');
    files.push({ name: 'DataChecklist.md', kind: 'report', text: dataChecklist(results, appName, w.sharePoint ?? []), label: 'Data checklist', warnings: [] });
  }
  let app: Output['app'];
  let solution: Output['solution'];
  if (o.output === 'screen' && o.imageMode !== 'media' && results.length) {
    const name = String(file?.name || 'Figma app').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60) || 'Figma app';
    const merged = mergeFormulas(existingFormulas, incoming);
    app = { name, bytes: buildMsapp({ appName: name, screens: results, formulas: merged.text, layout, settings: w.appSettings }) };
    const so = { app: { appName: name, screens: results, formulas: merged.text, layout, settings: w.appSettings }, sharePoint: usedListsOf(w.sharePoint, results), flows: flowDefinitions(results, name) };
    const plan = solutionPlan(so);
    solution = { name: `${plan.uniqueName}_${plan.version.replace(/\./g, '_')}`, bytes: buildSolution(so), settings: JSON.stringify(deploymentSettings(plan), null, 2) + '\n' };
  }
  const steps: Step[] = [];
  for (const t of layoutSteps(layout)) steps.push({ text: t });
  for (const t of appSettingsSteps(w.appSettings)) steps.push({ text: t });
  const usedLists = usedListsOf(w.sharePoint, results);
  for (const t of addListSteps(usedLists)) steps.push({ text: t });
  for (const t of logicSteps(results)) steps.push({ text: t });
  if (incoming.trim()) steps.push({ text: 'Copy App.Formulas. In the Tree view select App, then paste into its Formulas property, replacing what is there.', copy: 'App.Formulas.txt' });
  const start = themeOnStart(variables.formulas);
  if (start) steps.push({ text: `For the light and dark theme, set App.OnStart to ${start}` });
  if (media.size) steps.push({ text: `Download the ${media.size} images and upload them under Media > Upload. Keep the file names.`, media: true });
  if (o.output === 'container') steps.push({ text: 'Copy a screen, select any screen in Studio and press Ctrl+V on the canvas.', copy: files.find((f) => f.kind === 'screen')?.name });
  else if (results.length > 1) steps.push({ text: 'Copy all screens. In the Tree view, open a screen\'s ... menu and choose Paste.', copy: 'AllScreens.pa.yaml' });
  else steps.push({ text: 'Copy the screen. In the Tree view, open a screen\'s ... menu and choose Paste.', copy: files.find((f) => f.kind === 'screen')?.name });
  return { files, media: [...media.values()], steps, variableCount: variables.count, app, solution, layout };
}

/** The linked lists some screen actually reads. */
function usedListsOf(links: SpLinks | undefined, results: ScreenResult[]): SpLinks {
  return (links ?? []).filter((l) => results.some((r) => r.data?.some((d) => d.linked && d.source?.toLowerCase() === l.source.toLowerCase())));
}
