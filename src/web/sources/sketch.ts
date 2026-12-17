import { emptyAssets } from '../../core';
import { bbox, bytesToDataUri, fileOf, inMemory, mimeOf, svgUri, textNode, type Design, type J, type RGBA } from './shapes';
import { unzip } from './unzip';

const WEIGHTS: [RegExp, number][] = [[/thin|hairline/i, 100], [/extralight|ultralight/i, 200], [/light/i, 300], [/medium/i, 500], [/semibold|demibold/i, 600], [/extrabold|ultrabold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]];
const ALIGN = ['LEFT', 'RIGHT', 'CENTER', 'JUSTIFIED'];

const rgba = (c: J): RGBA => ({ r: c?.red ?? 0, g: c?.green ?? 0, b: c?.blue ?? 0, a: c?.alpha ?? 1 });
const paint = (c: RGBA, opacity = 1) => ({ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b, a: 1 }, opacity: c.a * opacity });
const pt = (s: string): [number, number] => {
  const m = String(s ?? '').match(/\{\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*\}/);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};

export async function fromSketch(data: Uint8Array, fileName: string): Promise<Design> {
  const zip = await unzip(data);
  const dec = new TextDecoder();
  const json = (path: string): J => JSON.parse(dec.decode(zip.get(path)!));
  if (!zip.has('document.json')) throw new Error('This .sketch file has no document. Save it again from Sketch 43 or later.');
  const assets = emptyAssets();
  const pages: J[] = [...zip.keys()].filter((k) => /^pages\/.+\.json$/.test(k)).map(json);
  const doc = json('document.json');
  const order: string[] = (doc.pages ?? []).map((p: J) => p._ref?.replace(/^pages\//, ''));
  pages.sort((a, b) => order.indexOf(a.do_objectID) - order.indexOf(b.do_objectID));

  const masters = new Map<string, J>();
  const collect = (l: J) => {
    if (l._class === 'symbolMaster') masters.set(l.symbolID, l);
    (l.layers ?? []).forEach(collect);
  };
  pages.forEach(collect);
  for (const s of doc.foreignSymbols ?? []) if (s.symbolMaster) masters.set(s.symbolMaster.symbolID, s.symbolMaster);
  const components: Record<string, { name: string }> = {};

  const image = (ref: string | undefined): string | null => {
    if (!ref) return null;
    const bytes = zip.get(ref) ?? zip.get(`${ref}.png`);
    if (!bytes) return null;
    if (!assets.imageFills.has(ref)) assets.imageFills.set(ref, bytesToDataUri(bytes, mimeOf(zip.has(ref) ? ref : `${ref}.png`)));
    return ref;
  };

  const style = (l: J) => {
    const st = l.style ?? {};
    const opacity = st.contextSettings?.opacity ?? 1;
    const fills: J[] = [];
    for (const f of st.fills ?? []) {
      if (f.isEnabled === false) continue;
      if (f.fillType === 4 || f.fillType === 5) {
        const ref = image(f.image?._ref);
        if (ref) fills.push({ type: 'IMAGE', imageRef: ref, scaleMode: 'FILL' });
      } else if (f.fillType === 1 && f.gradient?.stops?.length) fills.push(paint(rgba(f.gradient.stops[0].color), f.contextSettings?.opacity ?? 1));
      else fills.push(paint(rgba(f.color), f.contextSettings?.opacity ?? 1));
    }
    const border = (st.borders ?? []).find((b: J) => b.isEnabled !== false);
    const shadow = (st.shadows ?? []).find((s: J) => s.isEnabled !== false);
    return {
      opacity,
      fills,
      strokes: border ? [paint(rgba(border.color))] : [],
      strokeWeight: border?.thickness ?? 0,
      strokeDashes: st.borderOptions?.dashPattern?.length ? st.borderOptions.dashPattern : undefined,
      effects: shadow ? [{ type: 'DROP_SHADOW', visible: true, color: rgba(shadow.color), offset: { x: shadow.offsetX ?? 0, y: shadow.offsetY ?? 0 }, radius: shadow.blurRadius ?? 0 }] : [],
    };
  };

  const pathSvg = (l: J, w: number, h: number, st: J): string => {
    const shapes: J[] = l._class === 'shapeGroup' ? (l.layers ?? []) : [l];
    const d = shapes.map((s) => {
      const pts: J[] = s.points ?? [];
      if (!pts.length) return '';
      const inGroup = l._class === 'shapeGroup';
      const sx = inGroup ? (s.frame?.width ?? w) : w, sy = inGroup ? (s.frame?.height ?? h) : h;
      const fx = inGroup ? (s.frame?.x ?? 0) : 0, fy = inGroup ? (s.frame?.y ?? 0) : 0;
      const P = (v: string) => { const [x, y] = pt(v); return `${fx + x * sx} ${fy + y * sy}`; };
      let out = `M${P(pts[0].point)}`;
      const n = s.isClosed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        out += a.hasCurveFrom || b.hasCurveTo || a.curveMode > 1 || b.curveMode > 1 ? ` C${P(a.curveFrom)} ${P(b.curveTo)} ${P(b.point)}` : ` L${P(b.point)}`;
      }
      return out + (s.isClosed ? ' Z' : '');
    }).join(' ');
    const f = st.fills.find((x: J) => x.type === 'SOLID');
    const s = st.strokes[0];
    const css = (p: J) => (p ? `rgba(${Math.round(p.color.r * 255)},${Math.round(p.color.g * 255)},${Math.round(p.color.b * 255)},${p.opacity})` : 'none');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible"><path d="${d}" fill="${css(f)}" stroke="${css(s)}" stroke-width="${st.strokeWeight || 0}" fill-rule="evenodd"/></svg>`;
  };

  const layer = (l: J, ox: number, oy: number, depth = 0): J | null => {
    if (l.isVisible === false || depth > 40) return null;
    const x = ox + (l.frame?.x ?? 0), y = oy + (l.frame?.y ?? 0);
    const w = l.frame?.width ?? 0, h = l.frame?.height ?? 0;
    const b = bbox(x, y, w, h);
    const st = style(l);
    const base = { id: l.do_objectID, name: l.name ?? l._class, absoluteBoundingBox: b, opacity: st.opacity, effects: st.effects };
    switch (l._class) {
      case 'group':
        return { ...base, type: 'GROUP', fills: [], strokes: [], children: kids(l, x, y, depth) };
      case 'rectangle': {
        const r = l.fixedRadius ?? l.points?.[0]?.cornerRadius ?? 0;
        return { ...base, type: 'RECTANGLE', fills: st.fills, strokes: st.strokes, strokeWeight: st.strokeWeight, strokeDashes: st.strokeDashes, cornerRadius: r };
      }
      case 'oval':
        return { ...base, type: 'ELLIPSE', fills: st.fills, strokes: st.strokes, strokeWeight: st.strokeWeight };
      case 'bitmap': {
        const ref = image(l.image?._ref);
        return { ...base, type: 'RECTANGLE', fills: ref ? [{ type: 'IMAGE', imageRef: ref, scaleMode: 'FILL' }] : [], strokes: [] };
      }
      case 'text': {
        const as = l.attributedString ?? {};
        const run = as.attributes?.[0]?.attributes ?? {};
        const font = run.MSAttributedStringFontAttribute?.attributes ?? {};
        const fontName: string = font.name ?? 'Segoe UI';
        const family = fontName.split('-')[0].replace(/([a-z])([A-Z])/g, '$1 $2');
        const weight = WEIGHTS.find(([re]) => re.test(fontName.split('-')[1] ?? ''))?.[1] ?? 400;
        const col = run.MSAttributedStringColorAttribute ? rgba(run.MSAttributedStringColorAttribute) : st.fills[0] ? null : { r: 0, g: 0, b: 0, a: 1 };
        return textNode(l.do_objectID, l.name ?? 'Text', b, as.string ?? '', {
          fontFamily: family, fontWeight: weight, fontSize: font.size ?? 14, italic: /italic/i.test(fontName),
          textAlignHorizontal: ALIGN[run.paragraphStyle?.alignment ?? 0] ?? 'LEFT',
          lineHeightPx: run.paragraphStyle?.maximumLineHeight || undefined,
          letterSpacing: run.kerning ?? 0,
        }, col ? [paint(col, st.opacity)] : st.fills);
      }
      case 'symbolInstance': {
        const m = masters.get(l.symbolID);
        if (m) components[l.symbolID] = { name: m.name };
        return { ...base, type: 'INSTANCE', componentId: l.symbolID, componentName: m?.name, fills: m ? style(m).fills : [], strokes: [], clipsContent: true, children: m ? kids(m, x, y, depth) : [] };
      }
      case 'shapeGroup':
      case 'shapePath':
      case 'triangle':
      case 'star':
      case 'polygon': {
        if (l._class === 'shapeGroup' && (l.layers ?? []).length === 1 && l.layers[0]._class === 'rectangle') {
          const r = layer({ ...l.layers[0], style: l.style, frame: { ...l.layers[0].frame, x: l.frame.x + l.layers[0].frame.x, y: l.frame.y + l.layers[0].frame.y } }, ox, oy, depth + 1);
          return r ? { ...r, name: l.name } : null;
        }
        assets.nodes.set(l.do_objectID, svgUri(pathSvg(l, w, h, st)));
        return { ...base, type: 'VECTOR', fills: st.fills, strokes: st.strokes, strokeWeight: st.strokeWeight };
      }
      default:
        return null;
    }
  };
  const kids = (l: J, x: number, y: number, depth: number): J[] => (l.layers ?? []).map((c: J) => layer(c, x, y, depth + 1)).filter(Boolean);

  const outPages = pages.map((p) => ({
    name: p.name ?? 'Page',
    frames: (p.layers ?? []).filter((l: J) => l._class === 'artboard' && l.isVisible !== false).map((a: J) => {
      const bg = a.hasBackgroundColor ? [paint(rgba(a.backgroundColor))] : [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }];
      return { id: a.do_objectID, name: a.name, type: 'FRAME', absoluteBoundingBox: bbox(a.frame.x, a.frame.y, a.frame.width, a.frame.height), fills: bg, strokes: [], clipsContent: true, children: kids(a, a.frame.x, a.frame.y, 0) };
    }),
  })).filter((p) => p.frames.length);
  if (!outPages.length) throw new Error('This Sketch file has no artboards. Put each screen on an artboard, then open it again.');
  const name = fileName.replace(/\.sketch$/i, '');
  const file = fileOf(name, outPages);
  file.components = components;
  return inMemory('sketch', name, file, assets);
}
