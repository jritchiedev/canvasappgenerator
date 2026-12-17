// Writes controls in the Power Apps source code YAML format (pa.yaml schema v3),
// the same format Studio's "View code" / "Copy code" / "Paste code" uses.

import type { Control, ScreenResult } from './convert';

const pad = (n: number) => ' '.repeat(n);

/** Formula value: plain `=expr` when safe, otherwise a `|-` block so the YAML parser never sees `: `, `#` or braces. */
function formula(key: string, expr: string, indent: number): string {
  const v = '=' + expr;
  const unsafe = /[:#{}[\]]|\n|^\s|\s$|^[|>]/.test(expr);
  if (!unsafe) return `${pad(indent)}${key}: ${v}\n`;
  const lines = v.split('\n').map((l) => pad(indent + 2) + l);
  return `${pad(indent)}${key}: |-\n${lines.join('\n')}\n`;
}

function props(p: Record<string, string>, indent: number): string {
  const keys = Object.keys(p).sort((a, b) => a.localeCompare(b));
  if (keys.length === 0) return '';
  return `${pad(indent)}Properties:\n` + keys.map((k) => formula(k, p[k], indent + 2)).join('');
}

export function controlYaml(c: Control, indent: number): string {
  let out = `${pad(indent)}- ${c.name}:\n`;
  const inner = indent + 4;
  out += `${pad(inner)}Control: ${c.control}\n`;
  if (c.variant) out += `${pad(inner)}Variant: ${c.variant}\n`;
  out += props(c.props, inner);
  if (c.children.length) {
    out += `${pad(inner)}Children:\n`;
    for (const ch of c.children) out += controlYaml(ch, inner + 2);
  }
  return out;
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
  out += `Screens:\n  ${r.name}:\n`;
  out += props(r.screenProps, 4);
  if (r.controls.length) {
    out += `    Children:\n`;
    for (const c of r.controls) out += controlYaml(c, 6);
  }
  return out;
}

/** Several screens in one source file (e.g. for a full app). */
export function screensYaml(results: ScreenResult[]): string {
  let out = 'Screens:\n';
  for (const r of results) {
    out += `  ${r.name}:\n` + props(r.screenProps, 4);
    if (r.controls.length) {
      out += `    Children:\n`;
      for (const c of r.controls) out += controlYaml(c, 6);
    }
  }
  return out;
}
