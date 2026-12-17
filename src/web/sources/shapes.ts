import { emptyAssets, topFrames, frameNameMap, type Assets, type VariablesMeta } from '../../core';
import { thumbnail } from '../thumb';
import type { FileApi, FrameInfo } from '../figma';

export type J = any;

export type SourceKind = 'figma' | 'penpot' | 'sketch' | 'excalidraw' | 'snapshot' | 'figma-json';

export interface Loaded {
  file: J;
  assets: Assets;
  variables: VariablesMeta | null;
  api: FileApi | null;
  missingPictures?: string;
}

export interface Design {
  source: SourceKind;
  id: string;
  name: string;
  detail?: string;
  pages: { name: string; frames: FrameInfo[] }[];
  thumbs: Record<string, string>;
  preview?(id: string): string | null;
  load(ids: string[], log: (s: string) => void): Promise<Loaded>;
}

export interface RGBA { r: number; g: number; b: number; a: number }

export function color(input: string | null | undefined): RGBA | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return null;
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: (p[0] ?? 0) / 255, g: (p[1] ?? 0) / 255, b: (p[2] ?? 0) / 255, a: p[3] ?? 1 };
  }
  return null;
}

export function solid(c: RGBA | null, opacity = 1): J[] {
  return c ? [{ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b, a: 1 }, opacity: c.a * opacity }] : [];
}

export const bbox = (x: number, y: number, width: number, height: number) => ({ x, y, width: Math.max(0, width), height: Math.max(0, height) });

export function frameNode(id: string, name: string, x: number, y: number, w: number, h: number, fills: J[], children: J[]): J {
  return { id, name, type: 'FRAME', absoluteBoundingBox: bbox(x, y, w, h), fills, strokes: [], clipsContent: true, children };
}

export function textNode(id: string, name: string, b: J, text: string, style: J, fills: J[]): J {
  return {
    id, name, type: 'TEXT', absoluteBoundingBox: b, characters: text, fills,
    style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: 'NONE', ...style },
  };
}

export function fileOf(name: string, pages: { name: string; frames: J[] }[]): J {
  return {
    name,
    document: { children: pages.map((p) => ({ name: p.name, type: 'CANVAS', children: p.frames })) },
    components: {},
    componentSets: {},
    frameNames: Object.fromEntries(pages.flatMap((p) => p.frames.map((f) => [f.id, f.name]))),
  };
}

export function outlineOf(file: J): { name: string; frames: FrameInfo[] }[] {
  const pages = new Map<string, FrameInfo[]>();
  for (const p of file.document?.children ?? []) pages.set(p.name, []);
  for (const f of topFrames(file)) {
    const bb = f.node.absoluteBoundingBox ?? {};
    pages.get(f.page)?.push({ id: f.id, name: f.name, page: f.page, width: Math.round(bb.width ?? 0), height: Math.round(bb.height ?? 0) });
  }
  return [...pages].filter(([, frames]) => frames.length).map(([name, frames]) => ({ name, frames }));
}

export function svgUri(svg: string): string {
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
}

export function bytesToDataUri(bytes: Uint8Array, mime: string): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

export function mimeOf(name: string): string {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : ext === 'svg' ? 'image/svg+xml' : 'application/octet-stream';
}

export function inMemory(source: SourceKind, name: string, file: J, assets = emptyAssets(), variables: VariablesMeta | null = null, thumbs: Record<string, string> = {}, missingPictures?: string): Design {
  return {
    source,
    id: `${source}:${name}`,
    name,
    pages: outlineOf(file),
    thumbs,
    preview(id) {
      const f = topFrames(file).find((x) => x.id === id);
      return f ? thumbnail(f.node, assets) : null;
    },
    async load(ids) {
      const keep = new Set(ids);
      const pages = new Map<string, J[]>();
      for (const f of topFrames(file)) if (keep.has(f.id)) pages.set(f.page, [...(pages.get(f.page) ?? []), f.node]);
      const children = [...pages].map(([name, frames]) => ({ name, type: 'CANVAS', children: frames }));
      return { file: { ...file, frameNames: file.frameNames ?? frameNameMap(file), document: { ...file.document, children } }, assets, variables, api: null, missingPictures };
    },
  };
}
