// Builds the synthetic corpus files (dashboard.json, mobile-form.json) in the Figma REST shape.
// Layouts are described the way a designer sets them in Figma (fixed / hug / fill sizes, auto
// layout padding, gap and alignment); a small solver computes each layer's absoluteBoundingBox the
// way Figma does, so the fidelity test can check that Power Apps puts every control in the same place.
//   node test/corpus/synthetic.mjs   (rewrites the two files)
import { writeFileSync } from 'node:fs';

let ids = 0;
const hex = (h, a = 1) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a });
const solid = (h) => [{ type: 'SOLID', color: hex(h) }];

/** Spec helpers. w/h: number (fixed), 'hug' or 'fill'. */
const frame = (name, o, children = []) => ({ kind: 'FRAME', name, w: 'hug', h: 'hug', ...o, children });
const auto = (mode, name, o, children) => frame(name, { ...o, layout: { mode, gap: 0, pad: [0, 0, 0, 0], primary: 'MIN', counter: 'MIN', ...o.layout } }, children);
const row = (name, o, children) => auto('HORIZONTAL', name, o, children);
const col = (name, o, children) => auto('VERTICAL', name, o, children);
const text = (name, chars, w, h, style = {}, o = {}) => ({ kind: 'TEXT', name, chars, w, h, style, ...o });
const rect = (name, w, h, o = {}) => ({ kind: 'RECTANGLE', name, w, h, ...o });
const ellipse = (name, s, o = {}) => ({ kind: 'ELLIPSE', name, w: s, h: s, ...o });

const PRIMARY = { HORIZONTAL: 'w', VERTICAL: 'h' };
const COUNTER = { HORIZONTAL: 'h', VERTICAL: 'w' };

/** Figma auto layout: hug sizes bottom-up, then fill sizes and positions top-down. */
function hugSize(n, axis) {
  const v = n[axis];
  if (typeof v === 'number') return v;
  if (v === 'fill') return null; // decided by parent
  const L = n.layout;
  const kids = (n.children ?? []).filter((c) => !c.absolute);
  if (!L) return Math.max(0, ...kids.map((c) => (c[axis === 'w' ? 'x' : 'y'] ?? 0) + (hugSize(c, axis) ?? 0)));
  const [pt, pr, pb, pl] = L.pad;
  const padSum = axis === 'w' ? pl + pr : pt + pb;
  const sizes = kids.map((c) => hugSize(c, axis) ?? 0);
  if (PRIMARY[L.mode] === axis) return padSum + sizes.reduce((a, b) => a + b, 0) + Math.max(0, kids.length - 1) * L.gap;
  return padSum + Math.max(0, ...sizes);
}

function place(n, x, y, w, h) {
  n.box = { x, y, width: w, height: h };
  const L = n.layout;
  const kids = n.children ?? [];
  if (!L) {
    for (const c of kids) place(c, x + (c.x ?? 0), y + (c.y ?? 0), hugSize(c, 'w') ?? w, hugSize(c, 'h') ?? h);
    return;
  }
  const [pt, pr, pb, pl] = L.pad;
  const P = PRIMARY[L.mode], C = COUNTER[L.mode];
  const innerP = (P === 'w' ? w - pl - pr : h - pt - pb);
  const innerC = (C === 'w' ? w - pl - pr : h - pt - pb);
  const flow = kids.filter((c) => !c.absolute);
  const fixed = flow.map((c) => (c[P] === 'fill' ? 0 : hugSize(c, P)));
  const fills = flow.filter((c) => c[P] === 'fill').length;
  const free = innerP - fixed.reduce((a, b) => a + b, 0) - Math.max(0, flow.length - 1) * L.gap;
  const sizesP = flow.map((c, i) => (c[P] === 'fill' ? Math.max(0, free / fills) : fixed[i]));
  const used = sizesP.reduce((a, b) => a + b, 0) + Math.max(0, flow.length - 1) * L.gap;
  let gap = L.gap;
  let pos = 0;
  if (L.primary === 'CENTER') pos = (innerP - used) / 2;
  if (L.primary === 'MAX') pos = innerP - used;
  if (L.primary === 'SPACE_BETWEEN' && flow.length > 1) gap = (innerP - (used - (flow.length - 1) * L.gap)) / (flow.length - 1);
  flow.forEach((c, i) => {
    const sc = c[C] === 'fill' || c.stretch ? innerC : hugSize(c, C);
    let off = 0;
    if (L.counter === 'CENTER') off = (innerC - sc) / 2;
    if (L.counter === 'MAX') off = innerC - sc;
    const cx = P === 'w' ? x + pl + pos : x + pl + off;
    const cy = P === 'w' ? y + pt + off : y + pt + pos;
    place(c, cx, cy, P === 'w' ? sizesP[i] : sc, P === 'w' ? sc : sizesP[i]);
    pos += sizesP[i] + gap;
  });
  for (const c of kids.filter((k) => k.absolute)) place(c, x + c.x, y + c.y, hugSize(c, 'w'), hugSize(c, 'h'));
}

/** Spec -> Figma REST node. */
function rest(n, parentMode) {
  const out = {
    id: `1:${++ids}`, name: n.name, type: n.kind, visible: true,
    absoluteBoundingBox: n.box,
    fills: n.fill ? solid(n.fill) : [], strokes: n.stroke ? solid(n.stroke) : [], strokeWeight: n.stroke ? 1 : 0, effects: [],
    ...(n.radius ? { cornerRadius: n.radius } : {}),
    ...(n.shadow ? { effects: [{ type: 'DROP_SHADOW', visible: true, radius: n.shadow[0], offset: { x: 0, y: n.shadow[1] }, color: hex('#000000', n.shadow[2]) }] } : {}),
    constraints: { horizontal: n.ch ?? 'LEFT', vertical: n.cv ?? 'TOP' },
  };
  if (parentMode) {
    const P = PRIMARY[parentMode];
    out.layoutGrow = n[P] === 'fill' ? 1 : 0;
    out.layoutAlign = n[COUNTER[parentMode]] === 'fill' || n.stretch ? 'STRETCH' : 'INHERIT';
    out.layoutSizingHorizontal = n.w === 'fill' ? 'FILL' : n.w === 'hug' ? 'HUG' : 'FIXED';
    out.layoutSizingVertical = n.h === 'fill' ? 'FILL' : n.h === 'hug' ? 'HUG' : 'FIXED';
    if (n.absolute) out.layoutPositioning = 'ABSOLUTE';
  }
  if (n.kind === 'FRAME') {
    out.clipsContent = n.clip ?? true;
    if (n.layout) Object.assign(out, {
      layoutMode: n.layout.mode, itemSpacing: n.layout.gap,
      paddingTop: n.layout.pad[0], paddingRight: n.layout.pad[1], paddingBottom: n.layout.pad[2], paddingLeft: n.layout.pad[3],
      primaryAxisAlignItems: n.layout.primary, counterAxisAlignItems: n.layout.counter,
    });
    if (n.instance) { out.type = 'INSTANCE'; out.componentId = n.instance; }
    out.children = (n.children ?? []).map((c) => rest(c, n.layout?.mode));
  }
  if (n.kind === 'TEXT') {
    out.characters = n.chars;
    out.fills = solid(n.style.color ?? '#111827');
    out.style = {
      fontFamily: 'Inter', fontWeight: 400, fontSize: 14, lineHeightPx: 20, lineHeightUnit: 'PIXELS',
      textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', textAutoResize: n.w === 'fill' || typeof n.w === 'number' ? 'HEIGHT' : 'WIDTH_AND_HEIGHT', ...n.style,
    };
    delete out.style.color;
  }
  return out;
}

function file(name, screens, components = {}) {
  ids = 0;
  const frames = screens.map((s) => {
    place(s, s.x ?? 0, s.y ?? 0, hugSize(s, 'w'), hugSize(s, 'h'));
    return rest(s);
  });
  return { name, document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Page 1', children: frames }] }, components, componentSets: {} };
}

// ---------- Dashboard (desktop): header with search, KPI cards sharing the width, table rows ----------
const kpi = (label, value, delta, good) => col('KPI card', { w: 'fill', h: 'hug', fill: '#FFFFFF', stroke: '#E5E7EB', radius: 12, layout: { gap: 8, pad: [20, 20, 20, 20] } }, [
  text('Label', label, 'fill', 20, { color: '#6B7280', fontSize: 14 }),
  text('Value', value, 'fill', 36, { fontSize: 28, fontWeight: 700, lineHeightPx: 36 }),
  row('Delta', { layout: { gap: 6, counter: 'CENTER' } }, [
    ellipse('Dot', 8, { fill: good ? '#16A34A' : '#DC2626' }),
    text('Delta text', delta, 120, 16, { fontSize: 12, lineHeightPx: 16, color: good ? '#16A34A' : '#DC2626' }),
  ]),
]);
const tableRow = (i, name, owner, status, amount) => row('Row', { w: 'fill', h: 48, fill: i % 2 ? '#F9FAFB' : '#FFFFFF', layout: { gap: 16, pad: [0, 20, 0, 20], counter: 'CENTER' } }, [
  text('Name', name, 'fill', 20, {}),
  text('Owner', owner, 160, 20, { color: '#4B5563' }),
  frame('Status', { w: 96, h: 24, fill: status === 'Approved' ? '#DCFCE7' : '#FEF3C7', radius: 12, layout: { mode: 'HORIZONTAL', gap: 0, pad: [0, 0, 0, 0], primary: 'CENTER', counter: 'CENTER' } }, [
    text('Status text', status, 72, 16, { fontSize: 12, lineHeightPx: 16, fontWeight: 600, textAlignHorizontal: 'CENTER', color: status === 'Approved' ? '#166534' : '#92400E' }),
  ]),
  text('Amount', amount, 100, 20, { textAlignHorizontal: 'RIGHT', fontWeight: 600 }),
]);
const dashboard = col('Dashboard', { w: 1440, h: 900, fill: '#F3F4F6', layout: { gap: 0 } }, [
  row('Top bar', { w: 'fill', h: 64, fill: '#FFFFFF', stroke: '#E5E7EB', layout: { gap: 16, pad: [0, 32, 0, 32], counter: 'CENTER', primary: 'SPACE_BETWEEN' } }, [
    text('Title', 'Spend overview', 240, 28, { fontSize: 20, fontWeight: 700, lineHeightPx: 28 }),
    row('Search', { w: 320, h: 40, fill: '#F9FAFB', stroke: '#D1D5DB', radius: 8, layout: { gap: 8, pad: [0, 12, 0, 12], counter: 'CENTER' } }, [
      text('Placeholder', 'Search requests', 'fill', 20, { color: '#9CA3AF' }),
    ]),
    ellipse('Avatar', 36, { fill: '#C7D2FE' }),
  ]),
  col('Content', { w: 'fill', h: 'fill', layout: { gap: 24, pad: [32, 32, 32, 32] } }, [
    row('KPIs', { w: 'fill', h: 'hug', layout: { gap: 24 } }, [
      kpi('Open requests', '128', '+12 this week', false),
      kpi('Approved', '$84,200', '+8.1% vs last month', true),
      kpi('Average time', '2.4 days', '-0.6 days', true),
      kpi('Over budget', '7', '+2 this week', false),
    ]),
    col('Table card', { w: 'fill', h: 'fill', fill: '#FFFFFF', stroke: '#E5E7EB', radius: 12, shadow: [12, 4, 0.06], layout: { gap: 0 } }, [
      row('Table header', { w: 'fill', h: 44, layout: { gap: 16, pad: [0, 20, 0, 20], counter: 'CENTER' } }, [
        text('H name', 'Request', 'fill', 16, { fontSize: 12, lineHeightPx: 16, fontWeight: 600, color: '#6B7280' }),
        text('H owner', 'Owner', 160, 16, { fontSize: 12, lineHeightPx: 16, fontWeight: 600, color: '#6B7280' }),
        text('H status', 'Status', 96, 16, { fontSize: 12, lineHeightPx: 16, fontWeight: 600, color: '#6B7280' }),
        text('H amount', 'Amount', 100, 16, { fontSize: 12, lineHeightPx: 16, fontWeight: 600, color: '#6B7280', textAlignHorizontal: 'RIGHT' }),
      ]),
      tableRow(0, 'Laptop refresh for design team', 'Priya Shah', 'Pending', '$12,400'),
      tableRow(1, 'Conference travel, Berlin', 'Tom Becker', 'Approved', '$3,180'),
      tableRow(2, 'Analytics software renewal', 'Ana Ruiz', 'Approved', '$9,900'),
      tableRow(3, 'Office chairs (12)', 'Lee Wong', 'Pending', '$4,560'),
      tableRow(4, 'Customer workshop catering', 'Sam Okafor', 'Approved', '$1,240'),
    ]),
  ]),
]);

// ---------- Mobile form: stacked inputs that stretch, a sticky bottom button, centered header ----------
const field = (label, hint) => col('Field', { w: 'fill', h: 'hug', layout: { gap: 6 } }, [
  text('Label', label, 'fill', 20, { fontWeight: 600, color: '#374151' }),
  row('Input', { w: 'fill', h: 48, fill: '#FFFFFF', stroke: '#D1D5DB', radius: 10, layout: { pad: [0, 14, 0, 14], counter: 'CENTER' } }, [
    text('Placeholder', hint, 'fill', 20, { fontSize: 16, lineHeightPx: 20, color: '#9CA3AF' }),
  ]),
]);
const mobile = frame('New request (Mobile)', { w: 390, h: 844, fill: '#FFFFFF' }, [
  Object.assign(row('Nav bar', { w: 390, h: 56, fill: '#FFFFFF', stroke: '#E5E7EB', layout: { pad: [0, 16, 0, 16], counter: 'CENTER', primary: 'CENTER' }, ch: 'LEFT_RIGHT' }, [
    text('Title', 'New request', 200, 24, { fontSize: 17, lineHeightPx: 24, fontWeight: 600, textAlignHorizontal: 'CENTER' }),
  ]), { x: 0, y: 0 }),
  Object.assign(col('Form', { w: 390, h: 'hug', layout: { gap: 20, pad: [24, 20, 24, 20] }, ch: 'LEFT_RIGHT' }, [
    text('Intro', 'Tell us what you need. Requests over $5,000 also need a manager approval.', 'fill', 40, { color: '#6B7280' }),
    field('Title', 'e.g. New laptop'),
    field('Amount', '$0.00'),
    field('Cost centre', 'Choose one'),
    col('Notes', { w: 'fill', h: 'hug', layout: { gap: 6 } }, [
      text('Label', 'Notes', 'fill', 20, { fontWeight: 600, color: '#374151' }),
      frame('Notes box', { w: 'fill', h: 120, fill: '#FFFFFF', stroke: '#D1D5DB', radius: 10 }, [
        Object.assign(text('Placeholder', 'Anything the approver should know', 300, 20, { fontSize: 16, lineHeightPx: 20, color: '#9CA3AF' }), { x: 14, y: 14 }),
      ]),
    ]),
  ]), { x: 0, y: 56 }),
  Object.assign(row('Bottom bar', { w: 390, h: 96, fill: '#FFFFFF', stroke: '#E5E7EB', layout: { pad: [16, 20, 32, 20] }, ch: 'LEFT_RIGHT', cv: 'BOTTOM' }, [
    row('Submit', { w: 'fill', h: 48, fill: '#4F46E5', radius: 12, layout: { primary: 'CENTER', counter: 'CENTER' }, instance: '7:1' }, [
      text('Label', 'Submit request', 140, 20, { fontSize: 16, fontWeight: 600, color: '#FFFFFF', textAlignHorizontal: 'CENTER' }),
    ]),
  ]), { x: 0, y: 748 }),
]);

const here = new URL('.', import.meta.url);
writeFileSync(new URL('dashboard.json', here), JSON.stringify(file('Synthetic dashboard', [dashboard]), null, 1) + '\n');
writeFileSync(new URL('mobile-form.json', here), JSON.stringify(file('Synthetic mobile form', [mobile], { '7:1': { name: 'Button' } }), null, 1) + '\n');
console.log('wrote dashboard.json, mobile-form.json');
