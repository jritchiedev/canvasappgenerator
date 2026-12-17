import { readPieChart } from './charts';
import type { IRNode } from './ir';
import { classify, type ClassifyOptions } from './classify';

export interface AssetPlan {
  svgNodes: string[]; // node ids to export as SVG
  imageRefs: string[]; // image fill refs to fetch
}

/** Walks the tree with the same rules as the converter and lists what must be exported from Figma. */
export function planAssets(root: IRNode, o: ClassifyOptions): AssetPlan {
  const svg = new Set<string>();
  const refs = new Set<string>();
  const walk = (n: IRNode, isRoot: boolean) => {
    const role = isRoot ? 'container' : classify(n, o);
    if (role === 'skip') return;
    if (role === 'vector' || role === 'spinner') {
      svg.add(n.id);
      return;
    }
    for (const p of n.fills) if (p.kind === 'image') refs.add(p.ref);
    // Native input controls draw themselves; nothing inside them is exported.
    if (role === 'piechart') {
      // The drawn pie becomes the chart control; the title and legend stay as drawn.
      const pie = readPieChart(n)?.pie;
      n.children.forEach((c) => c !== pie && walk(c, false));
      return;
    }
    if (role === 'columnchart') return;
    if (['combobox', 'radio', 'slider', 'rating', 'icon', 'timer', 'progress', 'listbox', 'richeditor', 'camera', 'barcode', 'pen', 'addpicture', 'audio', 'video', 'microphone', 'pdf', 'map', 'address'].includes(role)) return;
    n.children.forEach((c) => walk(c, false));
  };
  walk(root, true);
  return { svgNodes: [...svg], imageRefs: [...refs] };
}

export function toBase64(bytes: Uint8Array): string {
  const B = (globalThis as any).Buffer;
  if (B) return B.from(bytes).toString('base64');
  // Browser / Figma sandbox
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + chars[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + '=';
  }
  return out;
}

export function sniffMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return 'image/gif';
  if (bytes[0] === 0x52 && bytes[1] === 0x49) return 'image/webp';
  if (bytes[0] === 0x3c) return 'image/svg+xml';
  return 'image/png';
}

export const dataUri = (bytes: Uint8Array, mime = sniffMime(bytes)) => `data:${mime};base64,${toBase64(bytes)}`;
