import { emptyAssets } from '../../core';
import { bbox, bytesToDataUri, color, fileOf, inMemory, svgUri, textNode, type Design, type J, type RGBA } from './shapes';

const ROOT = '00000000-0000-0000-0000-000000000000';
const camel = (k: string) => k.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const g = (o: J, k: string): J => (o == null ? undefined : o[camel(k)] ?? o[k]);
const num = (v: J, d = 0) => (v == null || v === '' || isNaN(Number(v)) ? d : Number(v));

export class Penpot {
  readonly base: string;
  constructor(base: string, private token: string) {
    this.base = (base || 'https://design.penpot.app').replace(/\/+$/, '');
  }

  async rpc(command: string, params: J = {}): Promise<J> {
    let res: Response;
    try {
      res = await fetch(`${this.base}/api/rpc/command/${command}`, {
        method: 'POST',
        headers: { Authorization: `Token ${this.token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    } catch {
      throw new Error(`Penpot at ${this.base} could not be reached from this page. Your Penpot server may not allow requests from other sites. Export the screens from Penpot as SVG or use the Figma route instead.`);
    }
    if (res.status === 401 || res.status === 403) throw new Error('Penpot did not accept this access token. Make a new one in Penpot under Your account, Access tokens.');
    if (!res.ok) throw new Error(`Penpot answered with an error (${res.status}).`);
    return res.json();
  }

  async me(): Promise<string> {
    const p = await this.rpc('get-profile');
    return g(p, 'fullname') ?? g(p, 'email') ?? 'Penpot user';
  }
  async teams(): Promise<{ id: string; name: string }[]> {
    return (await this.rpc('get-teams')).map((t: J) => ({ id: t.id, name: g(t, 'is-default') ? 'Your projects' : t.name }));
  }
  async projects(teamId: string): Promise<{ id: string; name: string }[]> {
    return (await this.rpc('get-projects', { teamId })).map((p: J) => ({ id: p.id, name: g(p, 'is-default') ? 'Drafts' : p.name }));
  }
  async files(projectId: string): Promise<{ key: string; name: string; modified?: string }[]> {
    return (await this.rpc('get-project-files', { projectId })).map((f: J) => ({ key: f.id, name: f.name, modified: g(f, 'modified-at') }));
  }

  async design(fileId: string): Promise<Design> {
    const f = await this.rpc('get-file', { id: fileId });
    const data = f.data ?? {};
    const index = g(data, 'pages-index') ?? {};
    const order: string[] = data.pages ?? Object.keys(index);
    const assets = emptyAssets();
    const images = new Map<string, string>();
    const pages = order.map((pid) => {
      const page = index[pid] ?? {};
      const objects: Record<string, J> = page.objects ?? {};
      const top: string[] = objects[ROOT]?.shapes ?? [];
      return { name: page.name ?? 'Page', frames: top.map((id) => objects[id]).filter((s) => s?.type === 'frame' && !s.hidden).map((s) => shape(s, objects, assets, images, 0)) };
    }).filter((p) => p.frames.length);
    if (!pages.length) throw new Error('This Penpot file has no boards on its pages.');
    const design = inMemory('penpot', f.name, fileOf(f.name, pages), assets);
    const load = design.load;
    design.id = `penpot:${fileId}`;
    design.load = async (ids, log) => {
      if (images.size) {
        log('Loading pictures from Penpot');
        await Promise.all([...images].map(async ([ref, url]) => {
          if (assets.imageFills.has(ref)) return;
          try {
            const r = await fetch(url, { headers: { Authorization: `Token ${this.token}` } });
            if (r.ok) assets.imageFills.set(ref, bytesToDataUri(new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type') ?? 'image/png'));
          } catch {
            return;
          }
        }));
      }
      const out = await load(ids, log);
      const missing = [...images.keys()].filter((k) => !assets.imageFills.has(k)).length;
      if (missing) out.missingPictures = `${missing} ${missing === 1 ? 'picture' : 'pictures'} did not download from Penpot and show as grey boxes.`;
      return out;
    };
    for (const [ref] of images) images.set(ref, `${this.base}/assets/by-file-media-id/${ref}`);
    return design;
  }
}

function paintOf(c: string | undefined, opacity: J): J[] {
  const rgb = color(c);
  return rgb ? [{ type: 'SOLID', color: { r: rgb.r, g: rgb.g, b: rgb.b, a: 1 }, opacity: num(opacity, 1) }] : [];
}

function fillsOf(s: J, images: Map<string, string>): J[] {
  const out: J[] = [];
  for (const f of s.fills ?? []) {
    const img = g(f, 'fill-image');
    if (img?.id) {
      images.set(img.id, '');
      out.push({ type: 'IMAGE', imageRef: img.id, scaleMode: 'FILL' });
    } else out.push(...paintOf(g(f, 'fill-color'), g(f, 'fill-opacity')));
  }
  return out;
}

const JUSTIFY: Record<string, string> = { start: 'MIN', center: 'CENTER', end: 'MAX', 'space-between': 'SPACE_BETWEEN', 'space-around': 'SPACE_BETWEEN', 'space-evenly': 'SPACE_BETWEEN' };
const ALIGN: Record<string, string> = { start: 'MIN', center: 'CENTER', end: 'MAX', stretch: 'MIN' };

function shape(s: J, objects: Record<string, J>, assets: J, images: Map<string, string>, depth: number): J {
  const b = bbox(num(s.x), num(s.y), num(s.width), num(s.height));
  const strokes = (s.strokes ?? []).filter((x: J) => num(g(x, 'stroke-width'), 1) > 0);
  const st = strokes[0];
  const shadow = (s.shadow ?? []).find((x: J) => !x.hidden && g(x, 'style') !== 'inner-shadow');
  const sc: RGBA | null = shadow ? color(shadow.color?.color) : null;
  const base: J = {
    id: s.id,
    name: s.name ?? s.type,
    absoluteBoundingBox: b,
    opacity: num(s.opacity, 1),
    visible: !s.hidden,
    strokes: st ? paintOf(g(st, 'stroke-color'), g(st, 'stroke-opacity')) : [],
    strokeWeight: st ? num(g(st, 'stroke-width'), 1) : 0,
    strokeDashes: st && ['dashed', 'dotted'].includes(g(st, 'stroke-style')) ? [4, 4] : undefined,
    effects: shadow && sc ? [{ type: 'DROP_SHADOW', visible: true, color: { ...sc, a: num(shadow.color?.opacity, 0.2) }, offset: { x: num(g(shadow, 'offset-x')), y: num(g(shadow, 'offset-y')) }, radius: num(shadow.blur) }] : [],
    rectangleCornerRadii: [num(s.r1 ?? s.rx), num(s.r2 ?? s.rx), num(s.r3 ?? s.rx), num(s.r4 ?? s.rx)],
    layoutSizingHorizontal: g(s, 'layout-item-h-sizing') === 'fill' ? 'FILL' : undefined,
    layoutSizingVertical: g(s, 'layout-item-v-sizing') === 'fill' ? 'FILL' : undefined,
    layoutPositioning: g(s, 'layout-item-absolute') ? 'ABSOLUTE' : undefined,
  };
  const kids = () => (depth > 40 ? [] : (s.shapes ?? []).map((id: string) => objects[id]).filter((c: J) => c && !c.hidden).map((c: J) => shape(c, objects, assets, images, depth + 1)));
  switch (s.type) {
    case 'frame': {
      const flex = s.layout === 'flex';
      const dir = g(s, 'layout-flex-dir') ?? 'row';
      const gap = g(s, 'layout-gap') ?? {};
      const pad = g(s, 'layout-padding') ?? {};
      const row = dir === 'row' || dir === 'row-reverse';
      const children = kids();
      return {
        ...base, type: 'FRAME', fills: fillsOf(s, images), clipsContent: g(s, 'show-content') !== true, children: flex && dir.endsWith('reverse') ? children.reverse() : children,
        ...(flex ? {
          layoutMode: row ? 'HORIZONTAL' : 'VERTICAL', itemSpacing: num(row ? g(gap, 'column-gap') : g(gap, 'row-gap')),
          paddingTop: num(pad.p1), paddingRight: num(pad.p2), paddingBottom: num(pad.p3), paddingLeft: num(pad.p4),
          primaryAxisAlignItems: JUSTIFY[g(s, 'layout-justify-content')] ?? 'MIN', counterAxisAlignItems: ALIGN[g(s, 'layout-align-items')] ?? 'MIN',
          layoutWrap: g(s, 'layout-wrap-type') === 'wrap' ? 'WRAP' : 'NO_WRAP',
        } : {}),
      };
    }
    case 'group':
    case 'bool':
      return { ...base, type: 'GROUP', fills: [], children: kids() };
    case 'rect':
      return { ...base, type: 'RECTANGLE', fills: fillsOf(s, images) };
    case 'circle':
      return { ...base, type: 'ELLIPSE', fills: fillsOf(s, images) };
    case 'image': {
      const id = s.metadata?.id;
      if (id) images.set(id, '');
      return { ...base, type: 'RECTANGLE', fills: id ? [{ type: 'IMAGE', imageRef: id, scaleMode: 'FILL' }] : [] };
    }
    case 'text': {
      const paras: J[] = [];
      const walk = (n: J) => {
        if (n?.type === 'paragraph') paras.push(n);
        else (n?.children ?? []).forEach(walk);
      };
      walk(s.content);
      const leaves = paras.flatMap((p) => p.children ?? []);
      const first = leaves[0] ?? {};
      const text = paras.map((p) => (p.children ?? []).map((l: J) => l.text ?? '').join('')).join('\n');
      const size = num(g(first, 'font-size'), 14);
      const lh = num(g(first, 'line-height'), 0);
      const transform = g(first, 'text-transform');
      return textNode(s.id, s.name ?? 'Text', b, text, {
        fontFamily: g(first, 'font-family') ?? 'Segoe UI', fontWeight: num(g(first, 'font-weight'), 400), fontSize: size,
        italic: g(first, 'font-style') === 'italic',
        textDecoration: g(first, 'text-decoration') === 'underline' ? 'UNDERLINE' : g(first, 'text-decoration') === 'line-through' ? 'STRIKETHROUGH' : undefined,
        textCase: transform === 'uppercase' ? 'UPPER' : transform === 'lowercase' ? 'LOWER' : undefined,
        letterSpacing: num(g(first, 'letter-spacing')),
        lineHeightPx: lh ? lh * size : undefined,
        textAlignHorizontal: String(g(paras[0] ?? {}, 'text-align') ?? 'left').toUpperCase().replace('JUSTIFY', 'JUSTIFIED'),
        textAlignVertical: g(s, 'vertical-align') === 'center' ? 'CENTER' : g(s, 'vertical-align') === 'bottom' ? 'BOTTOM' : 'TOP',
        textAutoResize: g(s, 'grow-type') === 'auto-width' ? 'WIDTH_AND_HEIGHT' : g(s, 'grow-type') === 'auto-height' ? 'HEIGHT' : 'NONE',
      }, paintOf(g(first, 'fill-color') ?? '#000000', g(first, 'fill-opacity')));
    }
    case 'path': {
      const svg = pathSvg(s, b);
      if (svg) assets.nodes.set(s.id, svgUri(svg));
      return { ...base, type: 'VECTOR', fills: fillsOf(s, images) };
    }
    default:
      return { ...base, type: 'RECTANGLE', fills: fillsOf(s, images) };
  }
}

function pathSvg(s: J, b: J): string | null {
  const segs: J[] = Array.isArray(s.content) ? s.content : [];
  if (!segs.length) return null;
  const P = (x: J, y: J) => `${num(x) - b.x} ${num(y) - b.y}`;
  const d = segs.map((c) => {
    const p = c.params ?? {};
    const cmd = c.command;
    if (cmd === 'move-to') return `M${P(p.x, p.y)}`;
    if (cmd === 'line-to') return `L${P(p.x, p.y)}`;
    if (cmd === 'curve-to') return `C${P(p.c1x, p.c1y)} ${P(p.c2x, p.c2y)} ${P(p.x, p.y)}`;
    if (cmd === 'close-path') return 'Z';
    return '';
  }).join(' ');
  const fill = (s.fills ?? [])[0];
  const st = (s.strokes ?? [])[0];
  const fc = fill ? g(fill, 'fill-color') ?? 'none' : 'none';
  const sc = st ? g(st, 'stroke-color') ?? 'none' : 'none';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${b.width}" height="${b.height}" viewBox="0 0 ${b.width} ${b.height}" overflow="visible"><path d="${d}" fill="${fc}" fill-opacity="${num(fill && g(fill, 'fill-opacity'), 1)}" stroke="${sc}" stroke-width="${st ? num(g(st, 'stroke-width'), 1) : 0}"/></svg>`;
}
