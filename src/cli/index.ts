// Command line converter: Figma file (REST API) -> Power Apps .pa.yaml files.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { themeOnStart, fromRest, topFrames, frameNameMap, planAssets, convertFrame, emptyAssets, dataUri, defaultOptions, buildVariables, appYaml, planScreenNames, mergeFormulas, buildMsapp, groupBreakpoints, planGroupScreenNames, convertBreakpointScreen, toYaml, formulaNamesById, screensYaml, designCheck, dataChecklist, type Finding, type ScreenResult, type ConvertOptions, type Assets, type MediaFile, type VariablesMeta, contextFromRest, contextAssetRoots, pickLayouts, resolveLayout, layoutConvertOptions, fitFrameToLayout, layoutSteps, layoutSummary, SIZE_PRESETS, type AppLayout, appSettingsProps, appSettingsSteps, hexToRgba, cleanLocale, type AppSettings, parseLinks, addListSteps, type SpLinks, buildSolution, solutionPlan, solutionErrors, solutionSteps, deploymentSettings, type SolutionInfo, flowDefinitions, withLogicFormulas, logicSteps } from '../core';

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const PRESETS = Object.values(SIZE_PRESETS).flat().map((p) => p.id).join(', ');

const HELP = `figma2pa: convert Figma frames into Power Apps canvas YAML

Usage
  figma2pa <figma file URL or key> [options]
  figma2pa --input file.json [options]        (offline, from a saved GET /v1/files response)

Options
  --token <t>          Figma personal access token (or set FIGMA_TOKEN)
  --frames "A,B"       Only these top-level frames (by name). Default: all, or the node in the URL
  --page "Name"        Only frames on this page
  --out <dir>          Output folder (default ./powerapps)
  --output screen|container
                       screen (default): Screens: files for the Tree view / source control
                       container: one container per frame to paste on any screen
  --font-scale <n>     px to pt factor for font sizes (default 0.75)
  --no-autolayout      Use fixed X/Y everywhere instead of AutoLayout containers
  --no-components      Do not detect buttons, inputs, toggles, dropdowns
  --no-galleries       Do not turn repeated items into galleries
  --include-hidden     Include hidden layers
  --images inline|media
                       inline (default): pictures embedded in the YAML, work straight after paste
                       media: pictures written to <out>/media; upload them in Studio (Media > Upload)
  --variables <file>   Figma variables JSON (GET /v1/files/:key/variables/local response) when the
                       API endpoint is not available on your plan
  --no-variables       Do not generate App.Formulas
  --formulas <file>    Your app's current App.Formulas (copied from Studio) to merge with. Without it,
                       an App.Formulas.txt already in --out is merged with, so runs add up.
  --responsive smart|constraints|off
                       How layouts follow the device size (default smart: Figma constraints plus
                       sensible guesses; constraints: only what Figma sets; off: fixed pixels)
  --device any|phone|tablet|desktop
                       Kind of app (default any). phone: only phone layouts are kept, the app is
                       sized for a phone and portrait is locked; tablet and desktop likewise.
  --fit responsive|fixed
                       responsive (default): screens fill the device (Scale to fit off).
                       fixed: the design keeps its size and the app scales to fit (same as
                       --responsive off); frames of another width are scaled to the app's width.
  --size design|<preset>|<W>x<H>
                       App size. design (default): the frames' size. Presets:
                       ${PRESETS}
  --orientation auto|portrait|landscape
  --lock-orientation auto|on|off
                       auto (default): on for phone and fixed apps
  --modern             Use modern (Fluent) input controls instead of classic ones
  --builtin-icons      Icons named like a Power Apps icon ("Search", "ic_close") become the built-in
                       Icon control (recolourable, pressable) instead of a picture of the layer
  --no-breakpoints     Keep Mobile/Tablet/Desktop versions of a screen as separate screens instead
                       of one screen that switches layout by width
  --app-name <name>    Name of the generated app file (default: the Figma file name). With Screen
                       output and embedded images, <name>.msapp is written: in Power Apps, Apps >
                       Import app > From file opens the whole app.
  --no-app             Do not write the .msapp app file
  --description <text> App description, shown on the Apps list
  --app-color <#hex>   Tile colour of the app on the Apps list (default Power Apps blue)
  --locale <tag>       Language and region of the app, e.g. en-GB (default en-US)
  --report-errors      App.OnError records unhandled errors with Trace (Monitor, Application
                       Insights) and shows a plain message
  --confirm-exit       Ask before the user leaves the app
  --sharepoint <file>  Link {Source} names in Figma to SharePoint lists or Dataverse tables (JSON, see README:
                       [{"source": "Orders", "list": "Order Requests", "fields": {"Status": "choice"}}]).
                       Add "kind": "dataverse" and "table" for a Dataverse table. Galleries then read
                       the data; add each list or table once in Studio (Data > Add data)
  --solution           Also write a Power Platform solution (.zip) holding the app, with an environment
                       variable per SharePoint site and list, connection references, and
                       deploymentSettings.<dev|test|prod>.json for pac solution import
  --solution-name <n>  Solution unique name (default: the app name without spaces)
  --solution-version <v>  Solution version, e.g. 1.0.0.0
  --publisher <name>   Solution publisher unique name (default FigmaToPowerApps); use your own
  --prefix <prefix>    Publisher customization prefix, 2 to 8 letters (default fig)
  --no-theme-switch    Keep variable modes fixed instead of following gblThemeMode at run time
  --no-accessibility   Skip screen reader labels, keyboard focus and contrast checks
  --check              Design check only: list what will not convert the way it looks in Figma,
                       per layer with a fix, and write <out>/design-check.md
  --list               List frames and exit
`;

function layoutFromArgs(a: Record<string, string | boolean>, fixed: boolean): Partial<AppLayout> {
  const l: Partial<AppLayout> = { fit: a.fit === 'fixed' || (fixed && a.fit !== 'responsive') ? 'fixed' : 'responsive' };
  if (typeof a.device === 'string') l.device = a.device as AppLayout['device'];
  if (typeof a.orientation === 'string') l.orientation = a.orientation as AppLayout['orientation'];
  if (typeof a['lock-orientation'] === 'string') l.lockOrientation = a['lock-orientation'] as AppLayout['lockOrientation'];
  if (typeof a.size === 'string') {
    const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(a.size);
    if (m) Object.assign(l, { size: 'custom', width: +m[1], height: +m[2] });
    else if (a.size === 'design' || Object.values(SIZE_PRESETS).flat().some((p) => p.id === a.size)) l.size = a.size;
    else throw new Error(`Unknown --size ${a.size}. Use design, WxH or one of: ${PRESETS}`);
  }
  return l;
}

function args(argv: string[]) {
  const a: Record<string, string | boolean> = {};
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v.startsWith('--')) {
      const k = v.slice(2);
      const next = argv[i + 1];
      if (['token', 'frames', 'page', 'out', 'output', 'font-scale', 'input', 'images', 'variables', 'formulas', 'responsive', 'app-name', 'device', 'fit', 'size', 'orientation', 'lock-orientation', 'description', 'app-color', 'locale', 'sharepoint', 'solution-name', 'publisher', 'prefix', 'solution-version'].includes(k) && next !== undefined) {
        a[k] = next;
        i++;
      } else a[k] = true;
    } else pos.push(v);
  }
  return { a, pos };
}

export function parseFigmaUrl(s: string): { key: string; nodeId: string | null } {
  const m = s.match(/figma\.com\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/);
  const key = m ? m[1] : s;
  const n = s.match(/[?&]node-id=([^&]+)/);
  return { key, nodeId: n ? decodeURIComponent(n[1]).replace('-', ':') : null };
}

async function api(path: string, token: string): Promise<J> {
  const res = await fetch(`https://api.figma.com${path}`, { headers: { 'X-Figma-Token': token } });
  if (!res.ok) throw new Error(`Figma API ${res.status} on ${path}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function main() {
  const { a, pos } = args(process.argv.slice(2));
  if (a.help || (!pos[0] && !a.input)) {
    console.log(HELP);
    process.exit(a.help ? 0 : 1);
  }
  const token = (a.token as string) || process.env.FIGMA_TOKEN || '';
  const offline = typeof a.input === 'string';
  if (!offline && !token) throw new Error('Set FIGMA_TOKEN or pass --token (Figma > Settings > Security > Personal access tokens).');

  const { key, nodeId } = offline ? { key: '', nodeId: null } : parseFigmaUrl(pos[0]);
  let file: J;
  if (offline) file = JSON.parse(readFileSync(a.input as string, 'utf8'));
  else if (nodeId) {
    console.error(`Fetching node ${nodeId}…`);
    const r = await api(`/v1/files/${key}/nodes?ids=${encodeURIComponent(nodeId)}&geometry=paths`, token);
    const entry = r.nodes[nodeId];
    if (!entry) throw new Error(`Node ${nodeId} not found`);
    file = { document: { children: [{ name: 'Selection', children: [entry.document] }] }, components: entry.components, componentSets: entry.componentSets };
    // Prototype links point at other frames; fetch the page list for their names.
    try {
      const shallow = await api(`/v1/files/${key}?depth=2`, token);
      file.frameNames = frameNameMap(shallow);
    } catch {
      /* names stay unknown; links get a warning */
    }
  } else {
    console.error('Fetching file…');
    file = await api(`/v1/files/${key}?geometry=paths`, token);
  }

  file.frameNames ??= frameNameMap(file);

  // Figma variables -> App.Formulas
  let variablesMeta: VariablesMeta | null = null;
  if (!a['no-variables']) {
    if (typeof a.variables === 'string') {
      const raw = JSON.parse(readFileSync(a.variables, 'utf8'));
      variablesMeta = raw.meta ?? raw;
    } else if (offline) variablesMeta = file.variables ?? null;
    else {
      try {
        variablesMeta = (await api(`/v1/files/${key}/variables/local`, token)).meta;
      } catch (e) {
        console.error(`! Variables not read (${(e as Error).message.slice(0, 80)}). The Figma variables API needs an Enterprise plan;`);
        console.error('  use the Figma plugin for App.Formulas, or pass --variables with an exported file. Bound values are written as literals.');
      }
    }
  }
  const out = (a.out as string) || 'powerapps';
  const formulasPath = typeof a.formulas === 'string' ? a.formulas : join(out, 'App.Formulas.txt');
  const existingFormulas = existsSync(formulasPath) ? readFileSync(formulasPath, 'utf8') : '';
  const variables = buildVariables(variablesMeta, formulaNamesById(existingFormulas), { themeSwitch: !a['no-theme-switch'] });

  let frames = topFrames(file);
  if (a.page) frames = frames.filter((f) => f.page === a.page);
  if (typeof a.frames === 'string') {
    const want = new Set(a.frames.split(',').map((s) => s.trim().toLowerCase()));
    frames = frames.filter((f) => want.has(f.name.toLowerCase()));
  }
  if (a.list) {
    for (const f of frames) console.log(`${f.page} / ${f.name}  (${f.id})`);
    return;
  }
  if (!frames.length) throw new Error('No matching frames.');

  let sharePoint: SpLinks = [];
  if (typeof a.sharepoint === 'string') {
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(a.sharepoint, 'utf8'));
    } catch (e) {
      throw new Error(`--sharepoint ${a.sharepoint}: could not read it as JSON (${(e as Error).message}).`);
    }
    const parsed = parseLinks(json);
    if (parsed.errors.length) throw new Error(`--sharepoint ${a.sharepoint}:\n  ${parsed.errors.join('\n  ')}`);
    sharePoint = parsed.links;
  }
  const o: ConvertOptions = {
    ...defaultOptions,
    sharePoint,
    output: a.output === 'container' ? 'container' : 'screen',
    fontScale: a['font-scale'] ? parseFloat(a['font-scale'] as string) : 0.75,
    preserveAutoLayout: !a['no-autolayout'],
    detectComponents: !a['no-components'],
    detectGalleries: !a['no-galleries'],
    includeHidden: !!a['include-hidden'],
    imageMode: a.images === 'media' ? 'media' : 'inline',
    variables: variables.count ? variables : null,
    responsive: a.responsive === 'off' || a.responsive === 'constraints' ? a.responsive : 'smart',
    mergeBreakpoints: !a['no-breakpoints'],
    controlSet: a.modern ? 'modern' : 'classic',
    builtinIcons: !!a['builtin-icons'],
    accessibility: !a['no-accessibility'],
  };
  const refs = frames.map((f, i) => ({ id: f.id, name: f.name, width: f.node.absoluteBoundingBox?.width ?? 0, height: f.node.absoluteBoundingBox?.height ?? 0, context: f.page, i }));
  const layoutIn = layoutFromArgs(a, o.responsive === 'off');
  const picked = pickLayouts(o.output === 'screen' && o.mergeBreakpoints ? groupBreakpoints(refs) : refs.map((r) => [r]), layoutIn.device ?? 'any');
  const groups = picked.groups;
  const layout = resolveLayout(layoutIn, groups.flat());
  o.responsive = layoutConvertOptions(layout, o.responsive).responsive;
  for (const f of picked.dropped) console.error(`- left out ${f.name}: not drawn for this kind of device`);
  console.error(`App: ${layoutSummary(layout)}`);
  o.screenNames = planGroupScreenNames(groups);

  mkdirSync(out, { recursive: true });
  if (a.check) {
    const roots = frames.map((f) => fromRest(f.node, file));
    const findings = designCheck({ roots, options: o });
    const md = designCheckReport(findings, frames.map((f) => f.name));
    writeFileSync(join(out, 'design-check.md'), md);
    console.log(md);
    return;
  }
  const used = new Set<string>();
  const media = new Map<string, MediaFile>();
  let fillUrls: Record<string, string> | null = null;
  const report: string[] = ['# Figma to Power Apps conversion report', ''];
  const results: ScreenResult[] = [];

  // Every frame's tree first: components shared between screens become one component, and
  // overlays and component variants are looked up in the file.
  const allIrs = groups.map((g) => g.map((r) => fromRest(frames[r.i].node, file)));
  // A fixed-size app scales frames drawn at another width; layouts of one screen keep their size.
  const fitNotes = allIrs.map((g) => (g.length === 1 ? fitFrameToLayout(g[0], layout) : null));
  o.context = contextFromRest(file, allIrs.flat());
  const assets: Assets = emptyAssets();
  if (!offline) {
    for (const ir of [...allIrs.flat(), ...contextAssetRoots(o.context)]) {
      const plan = planAssets(ir, o);
      const svgs = plan.svgNodes.filter((id) => !assets.nodes.has(id));
      for (let i = 0; i < svgs.length; i += 50) {
        const ids = svgs.slice(i, i + 50);
        const r = await api(`/v1/images/${key}?ids=${encodeURIComponent(ids.join(','))}&format=svg&svg_outline_text=true&svg_include_id=false`, token);
        await Promise.all(
          Object.entries(r.images as Record<string, string | null>).map(async ([id, url]) => {
            if (url) assets.nodes.set(id, dataUri(await download(url), 'image/svg+xml'));
          }),
        );
      }
      const refs = plan.imageRefs.filter((ref) => !assets.imageFills.has(ref));
      if (refs.length) {
        fillUrls ??= (await api(`/v1/files/${key}/images`, token)).meta.images;
        await Promise.all(
          refs.map(async (ref) => {
            const url = fillUrls![ref];
            if (url) assets.imageFills.set(ref, dataUri(await download(url)));
          }),
        );
      }
    }
  }

  for (const [gi, g] of groups.entries()) {
    const irs = allIrs[gi];
    const result = g.length > 1 ? convertBreakpointScreen(irs, assets, o, used, media) : convertFrame(irs[0], assets, o, used, media).result;
    const yaml = toYaml(result);
    results.push(result);
    const path = join(out, `${result.name}.pa.yaml`);
    writeFileSync(path, yaml);
    const label = g.map((r) => frames[r.i].name).join(' + ');
    console.error(`✓ ${label} -> ${path} (${Math.round(yaml.length / 1024)} KB)`);
    report.push(`## ${label} -> ${result.name}`, '', `Size ${Math.round(result.width)} x ${Math.round(result.height)}. ` +
      Object.entries(result.stats).map(([k, v]) => `${v} ${k}`).join(', '), '');
    if (fitNotes[gi]) report.push(`- ${fitNotes[gi]}`);
    for (const w of result.warnings) report.push(`- ${w}`);
    report.push('');
  }
  if (o.output === 'screen' && results.length > 1) {
    const all = join(out, 'AllScreens.pa.yaml');
    writeFileSync(all, screensYaml(results));
    console.error(`✓ all ${results.length} screens -> ${all} (one paste in the Tree view)`);
  }
  let formulas = '';
  const settings: AppSettings = {
    description: a.description ? String(a.description) : undefined,
    color: a['app-color'] ? String(a['app-color']) : undefined,
    locale: a.locale ? String(a.locale) : undefined,
    errors: a['report-errors'] ? 'report' : 'default',
    confirmExit: !!a['confirm-exit'],
  };
  if (settings.color && !hexToRgba(settings.color)) throw new Error(`--app-color ${settings.color}: use a colour like #1F6FEB.`);
  if (settings.locale && !cleanLocale(settings.locale)) throw new Error(`--locale ${settings.locale}: use a language tag like en-GB.`);
  const settingProps = appSettingsProps(settings);
  const incoming = withLogicFormulas(variables.count ? variables.formulas : '', results);
  if (Object.keys(settingProps).length && !(incoming.trim() || existingFormulas)) writeFileSync(join(out, 'App.pa.yaml'), appYaml('', settingProps));
  if (incoming.trim() || existingFormulas) {
    const merged = mergeFormulas(existingFormulas, incoming);
    formulas = merged.text;
    writeFileSync(join(out, 'App.pa.yaml'), appYaml(formulas, settingProps));
    writeFileSync(join(out, 'App.Formulas.txt'), formulas);
    const how = existingFormulas ? ` (merged with ${formulasPath}: ${merged.added.length} added, ${merged.updated.length} updated)` : '';
    console.error(`✓ ${variables.count} variables${incoming !== (variables.count ? variables.formulas : '') ? ' and role checks' : ''} -> ${join(out, 'App.Formulas.txt')}${how} (paste into App > Formulas, replacing what is there)`);
    for (const t of logicSteps(results)) console.error(`  ${t}`);
  }
  let appFile = '';
  if (o.output === 'screen' && o.imageMode !== 'media' && !a['no-app']) {
    const appName = String(a['app-name'] || file.name || 'Figma app').slice(0, 60);
    appFile = join(out, appName.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.msapp');
    writeFileSync(appFile, buildMsapp({ appName, screens: results, formulas, layout, settings }));
    console.error(`✓ whole app -> ${appFile} (Power Apps: Apps > Import app > From file)`);
  }
  if (a.solution) {
    if (o.output !== 'screen' || o.imageMode === 'media') throw new Error('--solution needs Screen output with embedded images (the default).');
    const appName = String(a['app-name'] || file.name || 'Figma app').slice(0, 60);
    const info: SolutionInfo = {
      ...(a['solution-name'] ? { uniqueName: String(a['solution-name']) } : {}),
      ...(a['solution-version'] ? { version: String(a['solution-version']) } : {}),
      ...(a.publisher || a.prefix ? { publisher: { uniqueName: String(a.publisher || 'FigmaToPowerApps'), prefix: String(a.prefix || 'fig') } } : {}),
    };
    const errs = solutionErrors(info);
    if (errs.length) throw new Error(`--solution:\n  ${errs.join('\n  ')}`);
    const usedLists = sharePoint.filter((l) => results.some((r) => r.data?.some((d) => d.linked && d.source?.toLowerCase() === l.source.toLowerCase())));
    const so = { app: { appName, screens: results, formulas, layout, settings }, solution: info, sharePoint: usedLists, flows: flowDefinitions(results, appName) };
    const plan = solutionPlan(so);
    const zipName = `${plan.uniqueName}_${plan.version.replace(/\./g, '_')}.zip`;
    writeFileSync(join(out, zipName), buildSolution(so));
    for (const env of ['dev', 'test', 'prod']) writeFileSync(join(out, `deploymentSettings.${env}.json`), JSON.stringify(deploymentSettings(plan), null, 2) + '\n');
    console.error(`✓ solution -> ${join(out, zipName)} (environment variables: ${plan.envVars.length}, connection references: ${plan.connectionRefs.length}, flows: ${plan.flows.length}; settings per environment in deploymentSettings.*.json)`);
    report.push('## Solution', '', ...solutionSteps(plan, zipName).map((t, i) => `${i + 1}. ${t}`), '');
  }
  if (media.size) {
    mkdirSync(join(out, 'media'), { recursive: true });
    for (const m of media.values()) writeFileSync(join(out, 'media', m.fileName), Buffer.from(m.dataUri.split(',')[1], 'base64'));
    console.error(`✓ ${media.size} images -> ${join(out, 'media')} (upload in Studio: Media > Upload)`);
  }
  if (appFile) report.splice(2, 0, `Fastest: in Power Apps, Apps > Import app > From file (.msapp), pick ${appFile.split(/[\\/]/).pop()}. Studio opens the whole app. Or paste into an existing app:`, '');
  report.splice(appFile ? 4 : 2, 0, 'Steps in Power Apps Studio:', '',
    `1. App type: ${layoutSummary(layout)} ${layoutSteps(layout).join(' ')}`,
    formulas
      ? '2. Select App in the Tree view and replace its Formulas property with App.Formulas.txt.' +
        (themeOnStart(formulas) ? ` Light/Dark switch at run time: also set App.OnStart to ${themeOnStart(formulas)} (any Set(gblThemeMode, "Dark") then switches the theme).` : '')
      : '2. (No Figma variables were found.)',
    media.size ? '3. Upload every file in media/ (Media > Upload), keeping the file names.' : '3. Pictures are embedded in the YAML; nothing to upload.',
    results.length > 1 && o.output === 'screen'
      ? '4. Open AllScreens.pa.yaml, copy it, right-click in the Tree view and Paste: every screen arrives at once.'
      : '4. Paste each screen file: open it, copy, right-click in the Tree view, Paste.',
    ...[...appSettingsSteps(settings), ...addListSteps(sharePoint.filter((l) => results.some((r) => r.data?.some((d) => d.linked && d.source?.toLowerCase() === l.source.toLowerCase()))))].map((t, i) => `${5 + i}. ${t}`), '');
  writeFileSync(join(out, 'conversion-report.md'), report.join('\n'));
  if (o.output === 'screen') {
    writeFileSync(join(out, 'DataChecklist.md'), dataChecklist(results, String(a['app-name'] || file.name || 'the app'), sharePoint));
    console.error(`✓ what is left to wire up -> ${join(out, 'DataChecklist.md')}`);
  }
}

function designCheckReport(findings: Finding[], frames: string[]): string {
  const lines = [`# Design check: ${frames.join(', ')}`, ''];
  if (!findings.length) return lines.concat('Nothing to fix. Ready to convert.', '').join('\n');
  const warn = findings.filter((f) => f.severity === 'warning').length;
  lines.push(`${warn} to fix, ${findings.length - warn} to look at.`, '');
  for (const f of findings) {
    lines.push(`- ${f.severity === 'warning' ? '**Fix**' : 'Look'}: ${f.message}`);
    if (f.fix) lines.push(`  - ${f.fix}`);
    if (f.layers.length) lines.push(`  - Layers: ${f.layers.map((l) => `${l.name} (${l.id})`).join(', ')}`);
  }
  return lines.join('\n') + '\n';
}

main().catch((e) => {
  console.error('Error:', e.message);
  process.exit(1);
});
