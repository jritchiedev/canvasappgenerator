import type { Assets } from '../core';

type J = any;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const css = (p: J) => `rgba(${Math.round((p.color?.r ?? 0) * 255)},${Math.round((p.color?.g ?? 0) * 255)},${Math.round((p.color?.b ?? 0) * 255)},${(p.color?.a ?? 1) * (p.opacity ?? 1)})`;

export function thumbnail(frame: J, assets: Assets, maxNodes = 1500): string {
  const ox = frame.absoluteBoundingBox?.x ?? 0;
  const oy = frame.absoluteBoundingBox?.y ?? 0;
  const W = Math.max(1, frame.absoluteBoundingBox?.width ?? 1);
  const H = Math.max(1, frame.absoluteBoundingBox?.height ?? 1);
  let count = 0;
  let clipId = 0;
  const defs: string[] = [];

  const draw = (n: J): string => {
    if (n.visible === false || count++ > maxNodes) return '';
    const b = n.absoluteBoundingBox;
    if (!b) return '';
    const x = b.x - ox, y = b.y - oy, w = b.width, h = b.height;
    const op = n.opacity ?? 1;
    const fills: J[] = (n.fills ?? []).filter((p: J) => p.visible !== false);
    const strokes: J[] = (n.strokes ?? []).filter((p: J) => p.visible !== false);
    const r = n.cornerRadius ?? (Array.isArray(n.rectangleCornerRadii) ? n.rectangleCornerRadii[0] : 0) ?? 0;
    const stroke = strokes[0]?.type === 'SOLID' ? ` stroke="${css(strokes[0])}" stroke-width="${n.strokeWeight ?? 1}"` : '';
    let out = '';
    const shape = (fill: string) => (n.type === 'ELLIPSE'
      ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${fill}"${stroke}/>`
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(r, w / 2, h / 2)}" fill="${fill}"${stroke}/>`);
    if (n.type === 'TEXT') {
      const s = n.style ?? {};
      const size = s.fontSize ?? 14;
      const lh = s.lineHeightPx ?? size * 1.25;
      const fill = fills[0]?.type === 'SOLID' ? css(fills[0]) : '#000';
      const anchor = s.textAlignHorizontal === 'CENTER' ? 'middle' : s.textAlignHorizontal === 'RIGHT' ? 'end' : 'start';
      const tx = anchor === 'middle' ? x + w / 2 : anchor === 'end' ? x + w : x;
      const lines = String(n.characters ?? '').split('\n').slice(0, 12);
      out = `<text x="${tx}" y="${y}" font-family="${esc(s.fontFamily ?? 'sans-serif')}, sans-serif" font-size="${size}" font-weight="${s.fontWeight ?? 400}" fill="${fill}" text-anchor="${anchor}">${lines.map((l, i) => `<tspan x="${tx}" dy="${i ? lh : size}">${esc(l)}</tspan>`).join('')}</text>`;
    } else if (n.type === 'VECTOR' || n.type === 'BOOLEAN_OPERATION' || n.type === 'STAR' || n.type === 'LINE' || n.type === 'REGULAR_POLYGON') {
      const uri = assets.nodes.get(n.id);
      out = uri ? `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}"/>` : fills[0]?.type === 'SOLID' ? shape(css(fills[0])) : '';
    } else {
      for (const p of fills) {
        if (p.type === 'SOLID') out += shape(css(p));
        else if (p.type === 'IMAGE') {
          const uri = assets.imageFills.get(p.imageRef);
          out += uri ? `<image href="${uri}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>` : shape('#D5DAE2');
        } else if (p.gradientStops?.length) out += shape(css({ color: p.gradientStops[0].color }));
      }
      if (!fills.length && stroke) out += shape('none');
      const kids = (n.children ?? []).map(draw).join('');
      if (kids) {
        if (n.clipsContent && n.type !== 'GROUP') {
          const id = `c${clipId++}`;
          defs.push(`<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>`);
          out += `<g clip-path="url(#${id})">${kids}</g>`;
        } else out += kids;
      }
    }
    return op < 1 ? `<g opacity="${op}">${out}</g>` : out;
  };
  const body = draw(frame);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>${defs.join('')}</defs>${body}</svg>`;
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
}
