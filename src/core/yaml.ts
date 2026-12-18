// Writes controls in the Power Apps source code YAML format (pa.yaml schema v3),
// the same format Studio's "View code" / "Copy code" / "Paste code" uses.

import type { ComponentDef, Control, ScreenResult } from './convert';

const pad = (n: number) => ' '.repeat(n);

/** Studio's YAML reader (YAML 1.1) also breaks lines at CR, NEL, U+2028 and U+2029. Figma text uses
 *  U+2028 for Shift+Enter, so turn all of them into \n and drop other control characters. */
export const yamlText = (s: string) =>
  s.replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/g, '');

const yamlString = (s: string) => JSON.stringify(yamlText(s));

/** A name (control, screen, component, property): written as is when it is a plain identifier, else quoted. */
const key = (k: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : yamlString(k));

/** Formula value: plain `=expr` when safe, otherwise a `|-` block so the YAML parser never sees `: `, `#` or braces. */
export function formula(k: string, expr: string, indent: number): string {
  expr = yamlText(expr);
  const v = '=' + expr;
  // Plain only for printable ASCII with nothing YAML could read as structure; everything else goes in a
  // |- block, which YAML never reinterprets (its only special character, the line break, is normalised above).
  const unsafe = /[^\x20-\x7e]|[:#{}[\]]|^\s|\s$|^[|>]/.test(expr);
  if (!unsafe) return `${pad(indent)}${key(k)}: ${v}\n`;
  const lines = v.split('\n').map((l) => pad(indent + 2) + l);
  return `${pad(indent)}${key(k)}: |-\n${lines.join('\n')}\n`;
}

function props(p: Record<string, string>, indent: number): string {
  const keys = Object.keys(p).sort((a, b) => a.localeCompare(b));
  if (keys.length === 0) return '';
  return `${pad(indent)}Properties:\n` + keys.map((k) => formula(k, p[k], indent + 2)).join('');
}

export function controlYaml(c: Control, indent: number): string {
  let out = `${pad(indent)}- ${key(c.name)}:\n`;
  const inner = indent + 4;
  out += `${pad(inner)}Control: ${c.control}\n`;
  if (c.componentName) out += `${pad(inner)}ComponentName: ${key(c.componentName)}\n`;
  else if (c.variant) out += `${pad(inner)}Variant: ${key(c.variant)}\n`;
  if (c.layout) out += `${pad(inner)}Layout: ${key(c.layout)}\n`;
  if (c.metadataKey) out += `${pad(inner)}MetadataKey: ${key(c.metadataKey)}\n`;
  if (c.locked) out += `${pad(inner)}IsLocked: true\n`;
  out += props(c.props, inner);
  if (c.children.length) {
    out += `${pad(inner)}Children:\n`;
    for (const ch of c.children) out += controlYaml(ch, inner + 2);
  }
  return out;
}


/** One canvas component definition, as an entry of the ComponentDefinitions map. */
export function componentDefYaml(d: ComponentDef, indent = 2): string {
  const i = indent;
  let out = `${pad(i)}${key(d.name)}:\n`;
  out += `${pad(i + 2)}DefinitionType: CanvasComponent\n`;
  out += `${pad(i + 2)}Description: ${yamlString(d.description)}\n`;
  // Lets the component read App.Formulas (Figma variables) and app colors.
  out += `${pad(i + 2)}AccessAppScope: true\n`;
  if (d.customProps.length) {
    out += `${pad(i + 2)}CustomProperties:\n`;
    for (const p of d.customProps) {
      out += `${pad(i + 4)}${key(p.name)}:\n`;
      out += `${pad(i + 6)}PropertyKind: Input\n`;
      if (p.description) out += `${pad(i + 6)}Description: ${yamlString(p.description)}\n`;
      out += `${pad(i + 6)}DataType: ${p.dataType}\n`;
      out += formula('Default', p.default, i + 6);
    }
  }
  out += props(d.props, i + 2);
  if (d.children.length) {
    out += `${pad(i + 2)}Children:\n`;
    for (const c of d.children) out += controlYaml(c, i + 4);
  }
  return out;
}

/** The ComponentDefinitions section for the components these screens use (each once). */
export function componentsYaml(results: ScreenResult[]): string {
  const seen = new Map<string, ComponentDef>();
  for (const r of results) for (const d of r.components ?? []) seen.set(d.name, d);
  if (!seen.size) return '';
  return 'ComponentDefinitions:\n' + [...seen.values()].map((d) => componentDefYaml(d)).join('');
}

const header = (r: ScreenResult) =>
  `# Generated from Figma by figma-to-powerapps. Design size ${Math.round(r.width)} x ${Math.round(r.height)}.\n`;

/** YAML for Studio: a whole screen (paste on the Tree view) or a single container (paste on any screen). */
export function toYaml(r: ScreenResult, withHeader = true): string {
  let out = withHeader ? header(r) : '';
  if (r.kind === 'container') {
    for (const c of r.controls) out += controlYaml(c, 0);
    return out;
  }
  out += componentsYaml([r]);
  out += `Screens:\n  ${key(r.name)}:\n`;
  out += props(r.screenProps, 4);
  if (r.controls.length) {
    out += `    Children:\n`;
    for (const c of r.controls) out += controlYaml(c, 6);
  }
  return out;
}

/** Several screens in one source file (e.g. for a full app). */
export function screensYaml(results: ScreenResult[]): string {
  let out = componentsYaml(results) + 'Screens:\n';
  for (const r of results) {
    out += `  ${key(r.name)}:\n` + props(r.screenProps, 4);
    if (r.controls.length) {
      out += `    Children:\n`;
      for (const c of r.controls) out += controlYaml(c, 6);
    }
  }
  return out;
}
