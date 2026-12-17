import { emptyAssets } from '../../core';
import { bbox, color, fileOf, frameNode, inMemory, solid, svgUri, textNode, type Design, type J } from './shapes';

const FONTS: Record<number, string> = { 3: 'Consolas', 8: 'Consolas' };

export function isExcalidraw(json: J): boolean {
  return json?.type === 'excalidraw' && Array.isArray(json.elements);
}

export function fromExcalidraw(json: J, fileName: string): Design {
  const elements: J[] = (json.elements ?? []).filter((e: J) => !e.isDeleted);
  const files: Record<string, J> = json.files ?? {};
  const assets = emptyAssets();
  const bg = color(json.appState?.viewBackgroundColor) ?? { r: 1, g: 1, b: 1, a: 1 };
  const frames = elements.filter((e) => e.type === 'frame' || e.type === 'magicframe');
  const byId = new Map(elements.map((e) => [e.id, e]));
  const boundText = new Set(elements.filter((e) => e.type === 'text' && e.containerId).map((e) => e.id));

  const shape = (e: J): J[] => {
    const b = bbox(e.x, e.y, e.width, e.height);
    const opacity = (e.opacity ?? 100) / 100;
    const stroke = color(e.strokeColor);
    const fill = e.fillStyle === 'solid' || e.fillStyle === 'hachure' || e.fillStyle === 'cross-hatch' ? color(e.backgroundColor) : null;
    const strokes = stroke && e.strokeWidth > 0 ? solid(stroke) : [];
    const name = e.customData?.name ?? e.type;
    const out: J[] = [];
    if (e.type === 'rectangle' || e.type === 'ellipse') {
      const r = e.roundness ? Math.min(e.width, e.height) * 0.25 : 0;
      out.push({ id: e.id, name: name === 'rectangle' ? 'Rectangle' : 'Ellipse', type: e.type === 'rectangle' ? 'RECTANGLE' : 'ELLIPSE', absoluteBoundingBox: b, fills: solid(fill), strokes, strokeWeight: e.strokeWidth ?? 1, strokeDashes: e.strokeStyle && e.strokeStyle !== 'solid' ? [4, 4] : undefined, cornerRadius: e.type === 'rectangle' ? r : 0, opacity });
    } else if (e.type === 'text') {
      if (boundText.has(e.id)) return out;
      out.push(textOf(e, b, opacity));
    } else if (e.type === 'image') {
      const f = files[e.fileId];
      if (f?.dataURL) assets.imageFills.set(e.fileId, f.dataURL);
      out.push({ id: e.id, name: 'Image', type: 'RECTANGLE', absoluteBoundingBox: b, fills: [{ type: 'IMAGE', imageRef: e.fileId, scaleMode: 'FILL' }], strokes: [], opacity });
    } else if (['diamond', 'line', 'arrow', 'freedraw'].includes(e.type)) {
      assets.nodes.set(e.id, svgUri(vectorSvg(e)));
      out.push({ id: e.id, name: e.type === 'diamond' ? 'Diamond' : e.type === 'arrow' ? 'Arrow' : 'Line', type: 'VECTOR', absoluteBoundingBox: b, fills: solid(fill), strokes, strokeWeight: e.strokeWidth ?? 1, opacity });
    }
    for (const t of e.boundElements ?? []) {
      const te = byId.get(t.id);
      if (te?.type === 'text') out.push(textOf(te, bbox(te.x, te.y, te.width, te.height), opacity));
    }
    return out;
  };

  const textOf = (e: J, b: J, opacity: number): J =>
    textNode(e.id, (e.text ?? '').slice(0, 40) || 'Text', b, e.text ?? e.originalText ?? '', {
      fontFamily: FONTS[e.fontFamily] ?? 'Segoe UI', fontSize: e.fontSize ?? 20,
      textAlignHorizontal: (e.textAlign ?? 'left').toUpperCase(), textAlignVertical: e.verticalAlign === 'middle' ? 'CENTER' : 'TOP',
      lineHeightPx: e.lineHeight ? e.lineHeight * (e.fontSize ?? 20) : undefined,
    }, solid(color(e.strokeColor) ?? { r: 0, g: 0, b: 0, a: 1 }, opacity));

  const screens: J[] = [];
  if (frames.length) {
    frames.forEach((f, i) => {
      const kids = elements.filter((e) => e.frameId === f.id).flatMap(shape);
      screens.push(frameNode(f.id, f.name || `Frame ${i + 1}`, f.x, f.y, f.width, f.height, solid(bg), kids));
    });
  } else if (elements.length) {
    const xs = elements.flatMap((e) => [e.x, e.x + e.width]);
    const ys = elements.flatMap((e) => [e.y, e.y + e.height]);
    const x = Math.min(...xs) - 20, y = Math.min(...ys) - 20;
    screens.push(frameNode('excalidraw-scene', 'Sketch', x, y, Math.max(...xs) - x + 20, Math.max(...ys) - y + 20, solid(bg), elements.flatMap(shape)));
  }
  const name = fileName.replace(/\.(excalidraw|json)$/i, '');
  return inMemory('excalidraw', name, fileOf(name, [{ name: 'Sketch', frames: screens }]), assets);
}

function vectorSvg(e: J): string {
  const w = Math.max(1, e.width), h = Math.max(1, e.height);
  const sw = e.strokeWidth ?? 1;
  const stroke = e.strokeColor && e.strokeColor !== 'transparent' ? e.strokeColor : 'none';
  const fill = e.backgroundColor && e.backgroundColor !== 'transparent' && e.fillStyle !== 'none' ? e.backgroundColor : 'none';
  let body = '';
  if (e.type === 'diamond') body = `<polygon points="${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  else {
    const pts: number[][] = e.points ?? [];
    const minX = Math.min(0, ...pts.map((p) => p[0])), minY = Math.min(0, ...pts.map((p) => p[1]));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0] - minX} ${p[1] - minY}`).join(' ');
    body = `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (e.type === 'arrow' && pts.length > 1) {
      const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const L = 10 + sw * 2;
      const tip = [b[0] - minX, b[1] - minY];
      const wing = (s: number) => `${tip[0] - L * Math.cos(ang + s)} ${tip[1] - L * Math.sin(ang + s)}`;
      body += `<path d="M${wing(0.45)} L${tip[0]} ${tip[1]} L${wing(-0.45)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-sw} ${-sw} ${w + sw * 2} ${h + sw * 2}" overflow="visible">${body}</svg>`;
}
