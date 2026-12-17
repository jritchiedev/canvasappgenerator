// Design check: a pre-flight scan of the selected frames before converting. It runs the converter
// without exporting pictures, so every warning a conversion would give shows up here with the
// layer it is about, plus a few checks that only matter to the designer (lists without auto
// layout, text that will not reflow, huge pictures, unnamed controls).

import type { IRNode } from './ir';
import { emptyAssets } from './ir';
import { classify, findRepeatRun, isContainer, signature, textDescendants, type Role } from './classify';
import { planAssets } from './assets';
import { Converter, defaultOptions, guessConstraint, isGenericName, type ConvertOptions, type Issue } from './convert';

export interface FindingLayer {
  id: string;
  name: string;
}

export interface Finding {
  /** Rule key, stable across runs (font, list-without-auto-layout, …). */
  rule: string;
  severity: 'warning' | 'info';
  message: string;
  fix?: string;
  /** Layers this finding is about; the plugin selects and zooms to them. */
  layers: FindingLayer[];
}

export interface DesignCheckInput {
  roots: IRNode[];
  options?: Partial<ConvertOptions>;
  /** Pixel size of each image fill (by image ref), if the adapter can read it. */
  imageSizes?: Map<string, { width: number; height: number }>;
}

/** Longest side, in pixels, above which a picture is flagged as too big for an app. */
export const HUGE_IMAGE_PX = 3000;

const INTERACTIVE: Role[] = ['button', 'input', 'dropdown', 'toggle', 'checkbox', 'datepicker'];
const ROLE_NAME: Partial<Record<Role, string>> = {
  button: 'button',
  input: 'text input',
  dropdown: 'dropdown',
  toggle: 'toggle',
  checkbox: 'check box',
  datepicker: 'date picker',
};

/** Rule key for a converter warning, from its wording. */
function ruleOf(message: string): string {
  const rules: [RegExp, string][] = [
    [/^Font "/, 'font'],
    [/prototype link points/, 'broken-link'],
    [/overlays are not converted/, 'overlay'],
    [/click action on this kind/, 'click-target'],
    [/several fills/, 'stacked-fills'],
    [/gradient fill/, 'gradient'],
    [/drop shadows map/, 'shadow-preset'],
    [/buttons cannot have drop shadows/, 'button-shadow'],
    [/inner shadows/, 'inner-shadow'],
    [/blend mode/, 'blend-mode'],
    [/blur/, 'blur'],
    [/Letter spacing/, 'letter-spacing'],
    [/mixed-style text/, 'mixed-text'],
    [/could not be exported/, 'image-export'],
    [/cropped image/, 'image-crop'],
    [/image opacity/, 'image-opacity'],
    [/absolutely positioned/, 'absolute-children'],
    [/baseline alignment/, 'baseline'],
    [/overflows its frame/, 'overflow'],
    [/^Clicks navigate to/, 'missing-screen'],
    [/holds \d+ layouts/, 'breakpoints'],
  ];
  return rules.find(([re]) => re.test(message))?.[1] ?? 'other';
}

/** Runs the converter in a dry run and the designer-only checks, and groups the results by message. */
export function designCheck(input: DesignCheckInput): Finding[] {
  const o: ConvertOptions = { ...defaultOptions, output: 'screen', ...input.options };
  const issues: Issue[] = [];
  // Placeholder pictures: the check must not report "could not be exported" for layers it never exported.
  for (const root of input.roots) {
    const assets = emptyAssets();
    const plan = planAssets(root, o);
    for (const id of plan.svgNodes) assets.nodes.set(id, 'data:image/svg+xml;base64,');
    for (const ref of plan.imageRefs) assets.imageFills.set(ref, 'data:image/png;base64,');
    issues.push(...new Converter(assets, o, new Set()).convertFrame(root).issues);
  }
  for (const root of input.roots) issues.push(...designerChecks(root, o, input.imageSizes));
  return groupIssues(issues);
}

/** Groups per-layer issues into findings: one per message, listing every layer it is about. */
export function groupIssues(issues: (Issue & { rule?: string })[]): Finding[] {
  const byKey = new Map<string, Finding & { generic: string }>();
  for (const i of issues) {
    // Per-layer messages start with the layer's name; group by the rest so ten layers share one finding.
    const generic = sentence(i.message.replace(/^"[^"]*": /, ''));
    const key = (i.rule ?? '') + '|' + generic;
    let f = byKey.get(key);
    if (!f) byKey.set(key, (f = { rule: i.rule ?? ruleOf(i.message), severity: i.severity, message: i.message, fix: i.fix, layers: [], generic }));
    if (i.nodeId && !f.layers.some((l) => l.id === i.nodeId)) f.layers.push({ id: i.nodeId, name: i.nodeName ?? '' });
  }
  const order = (f: Finding) => (f.severity === 'warning' ? 0 : 1);
  return [...byKey.values()]
    .map(({ generic, ...f }) => (f.layers.length > 1 ? { ...f, message: generic } : f))
    .sort((a, b) => order(a) - order(b));
}

const sentence = (s: string) => s[0].toUpperCase() + s.slice(1);

type Extra = Issue & { rule: string };

function designerChecks(root: IRNode, o: ConvertOptions, imageSizes?: Map<string, { width: number; height: number }>): Extra[] {
  const out: Extra[] = [];
  const add = (rule: string, n: IRNode, message: string, fix: string, severity: Issue['severity'] = 'warning') =>
    out.push({ rule, message, fix, severity, nodeId: n.id, nodeName: n.name });
  const namesByRole = new Map<string, IRNode[]>();
  const responsive = (o.responsive ?? 'smart') !== 'off';

  const walk = (n: IRNode, parent: IRNode | null) => {
    if (!o.includeHidden && !n.visible) return;
    const role = classify(n, o);

    // Lists drawn by hand: three or more identical items that are not in auto layout never become a gallery.
    if (isContainer(n) && !n.layout && n.children.length >= 3 && o.detectGalleries) {
      const fake: IRNode = { ...n, layout: { mode: 'VERTICAL', gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primary: 'MIN', counter: 'MIN', wrap: false } };
      const run = findRepeatRun(fake, o);
      if (run) {
        add(
          'list-without-auto-layout',
          n,
          `"${n.name}": ${run.end - run.start} repeated items are not in auto layout, so they stay separate controls instead of one gallery.`,
          'Select the items and press Shift+A to wrap them in auto layout.',
        );
      }
    }

    // Wide text at a fixed width that will not follow the screen size.
    if (responsive && n.type === 'TEXT' && n.text && parent && !parent.layout) {
      const fixedWidth = n.text.autoResize === 'NONE' || n.text.autoResize === 'HEIGHT' || n.text.autoResize === 'TRUNCATE';
      const smart = (o.responsive ?? 'smart') === 'smart';
      const stays = n.constraints.h === 'MIN' && (!smart || guessConstraint('h', n.x, n.width, parent.width) === 'MIN');
      if (fixedWidth && stays && n.width >= parent.width * 0.4 && n.width >= 120) {
        add(
          'text-constraints',
          n,
          `"${n.name}": this text keeps its ${Math.round(n.width)} px width on every device, so it will not reflow on wider or narrower screens.`,
          'Set its horizontal constraint to Left & right, or put it in auto layout with Fill width.',
        );
      }
    }

    // Huge pictures make the app slow to load and big to save.
    for (const p of n.fills) {
      if (p.kind !== 'image') continue;
      const size = imageSizes?.get(p.ref);
      if (size && Math.max(size.width, size.height) > HUGE_IMAGE_PX) {
        add(
          'huge-image',
          n,
          `"${n.name}": the picture is ${size.width} × ${size.height} px; it is shrunk when embedded, but very large pictures slow the app down.`,
          `Replace it with a picture under ${HUGE_IMAGE_PX} px on its longest side.`,
          'info',
        );
      }
    }

    // Controls people wire up need a clear name, or the app ends up with btnItem3.
    if (INTERACTIVE.includes(role)) {
      const text = textDescendants(n)[0]?.text?.characters.trim() ?? '';
      if (isGenericName(n.name) && !text) {
        add(
          'unnamed-control',
          n,
          `"${n.name}": this ${ROLE_NAME[role]} has no name or text, so its control gets a numbered name.`,
          'Rename the layer after what it does, such as "Submit" or "Search".',
          'info',
        );
      }
      const key = `${role}:${(isGenericName(n.name) ? text : n.name).toLowerCase()}`;
      if (!namesByRole.has(key)) namesByRole.set(key, []);
      namesByRole.get(key)!.push(n);
    }

    // Children of controls are part of the control; do not check them on their own.
    if (role === 'container' || role === 'skip') {
      const kids = n.children;
      // Galleries: only the first item is a template, the rest are copies.
      const run = n.layout && o.detectGalleries ? findRepeatRun(n, o) : null;
      kids.forEach((k, i) => {
        if (run && i > run.start && i < run.end) return;
        walk(k, n);
      });
    }
  };
  walk(root, null);

  for (const [key, nodes] of namesByRole) {
    if (nodes.length < 2 || key.endsWith(':')) continue;
    const sig = new Set(nodes.map(signature));
    // Identical copies (same look) are expected, e.g. "Edit" on every card; flag only different controls with one name.
    if (sig.size === 1) continue;
    const first = nodes[0];
    const label = isGenericName(first.name) ? textDescendants(first)[0]?.text?.characters.trim() ?? '' : first.name;
    for (const n of nodes)
      add(
        'duplicate-name',
        n,
        `${nodes.length} different ${ROLE_NAME[key.split(':')[0] as Role]}s are called "${label}", so their controls get numbered names.`,
        'Give each one its own name in Figma.',
        'info',
      );
  }
  return out;
}
