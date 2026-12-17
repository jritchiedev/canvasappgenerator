// Approximate HTML renderer for generated Power Apps YAML, used to eyeball layout fidelity.
// Usage: node test/preview.mjs in.pa.yaml out.png
import { readFileSync, writeFileSync } from 'node:fs';
import YAML from 'yaml';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const [, , input, outPng] = process.argv;
const doc = YAML.parse(readFileSync(input, 'utf8'));
const screen = Object.values(doc.Screens)[0];

const fx = (v) => (v == null ? undefined : String(v).replace(/^=/, '').trim());
const color = (v) => {
  const m = fx(v)?.match(/RGBA\(([^)]+)\)/);
  return m ? `rgba(${m[1]})` : undefined;
};
const strVal = (v) => {
  const s = fx(v);
  if (!s) return '';
  if (s.startsWith('ThisItem.')) return null;
  return s.split(' & Char(10) & ').map((p) => p.replace(/^"|"$/g, '').replace(/""/g, '"')).join('\n');
};
const n = (v, d = 0) => {
  const s = fx(v);
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : d;
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function render(ctrl, parentAuto, item) {
  const [name, body] = Object.entries(ctrl)[0];
  const p = body.Properties ?? {};
  const type = body.Control.split('@')[0];
  const st = [];
  const w = fx(p.Width), h = fx(p.Height);
  if (w && !isNaN(+w)) st.push(`width:${w}px`); else st.push('width:100%');
  if (h && !isNaN(+h)) st.push(`height:${h}px`); else st.push('height:100%');
  if (parentAuto) {
    st.push(`flex:${n(p.FillPortions) > 0 ? '1 1 0' : '0 0 auto'}`);
    if (fx(p.AlignInContainer) === 'AlignInContainer.Stretch') st.push('align-self:stretch');
    st.push('position:relative');
  } else st.push(`position:absolute;left:${n(p.X)}px;top:${n(p.Y)}px`);
  const fill = fx(p.Fill)?.startsWith('ThisItem.') ? item?.[fx(p.Fill).slice(9)] : color(p.Fill);
  if (fill) st.push(`background:${typeof fill === 'string' && fill.startsWith('RGBA') ? 'rgba' + fill.slice(4) : fill}`);
  if (n(p.BorderThickness)) st.push(`border:${n(p.BorderThickness)}px solid ${color(p.BorderColor)};box-sizing:border-box`);
  const r = ['RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomRight', 'RadiusBottomLeft'].map((k) => n(p[k]) + 'px').join(' ');
  st.push(`border-radius:${r}`);
  if (fx(p.DropShadow) && fx(p.DropShadow) !== 'DropShadow.None') st.push('box-shadow:0 4px 16px rgba(0,0,0,.12)');
  const font = () => {
    st.push(`font-family:${(fx(p.Font) ?? '').replace(/^Font\.|"/g, '')},sans-serif;font-size:${n(p.Size, 13) / 0.75}px;color:${color(p.Color)}`);
    const fw = fx(p.FontWeight);
    st.push(`font-weight:${fw === 'FontWeight.Bold' ? 700 : fw === 'FontWeight.Semibold' ? 600 : 400}`);
  };
  let inner = '';
  const kids = body.Children ?? [];
  if (type === 'GroupContainer') {
    st.push('overflow:hidden');
    if (body.Variant === 'AutoLayout') {
      const dir = fx(p.LayoutDirection) === 'LayoutDirection.Horizontal' ? 'row' : 'column';
      const jc = { Start: 'flex-start', Center: 'center', End: 'flex-end', SpaceBetween: 'space-between' }[fx(p.LayoutJustifyContent)?.split('.')[1]] ?? 'flex-start';
      const ai = { Start: 'flex-start', Center: 'center', End: 'flex-end', Stretch: 'stretch' }[fx(p.LayoutAlignItems)?.split('.')[1]] ?? 'flex-start';
      st.push(`display:flex;flex-direction:${dir};justify-content:${jc};align-items:${ai};gap:${n(p.LayoutGap)}px;padding:${n(p.PaddingTop)}px ${n(p.PaddingRight)}px ${n(p.PaddingBottom)}px ${n(p.PaddingLeft)}px;box-sizing:border-box`);
      inner = kids.map((k) => render(k, true, item)).join('');
    } else inner = kids.map((k) => render(k, false, item)).join('');
  } else if (type === 'Label' || type === 'Classic/Button') {
    font();
    const va = { Top: 'flex-start', Middle: 'center', Bottom: 'flex-end' }[fx(p.VerticalAlign)?.split('.')[1]] ?? 'center';
    const ha = { Left: 'flex-start', Center: 'center', Right: 'flex-end' }[fx(p.Align)?.split('.')[1]] ?? 'flex-start';
    st.push(`display:flex;align-items:${va};justify-content:${ha};padding-left:${n(p.PaddingLeft)}px;white-space:pre;box-sizing:border-box;line-height:${n(p.LineHeight, 1.2)}`);
    const t = strVal(p.Text);
    inner = esc(t === null ? item?.[fx(p.Text).slice(9)] ?? '' : t);
  } else if (type === 'Classic/TextInput') {
    font();
    st.push(`display:flex;align-items:center;padding-left:${n(p.PaddingLeft)}px;box-sizing:border-box;color:#999`);
    inner = esc(strVal(p.HintText));
  } else if (type === 'Image') {
    const src = strVal(p.Image);
    inner = src && src.startsWith('data:image/svg') ? '' : '';
    st.push('background-image:repeating-linear-gradient(45deg,#ccd 0 4px,#eef 4px 8px)');
  } else if (type === 'HtmlViewer') {
    inner = strVal(p.HtmlText);
  } else if (type === 'Gallery') {
    const rows = [...fx(p.Items).matchAll(/\{([^}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/(\w+): ("(?:[^"]|"")*"|RGBA\([^)]*\))/g)].map((x) => [x[1], x[2].replace(/^"|"$/g, '')])));
    const ts = n(p.TemplateSize);
    inner = rows.map((row, i) => `<div style="position:absolute;left:0;top:${i * ts}px;width:100%;height:${ts}px">${kids.map((k) => render(k, false, row)).join('')}</div>`).join('');
  } else if (type === 'Classic/Toggle') {
    st.push(`background:${color(p.TrueFill)};border-radius:99px`);
  } else if (type === 'Rectangle') {
    // fill only
  }
  return `<div title="${name}" style="${st.join(';')}">${inner}</div>`;
}

const html = `<!doctype html><html><body style="margin:0"><div style="position:relative;width:1366px;height:768px;background:${color(screen.Properties?.Fill) ?? '#fff'};overflow:hidden">${(screen.Children ?? []).map((c) => render(c, false)).join('')}</div></body></html>`;
writeFileSync(outPng.replace(/\.png$/, '.html'), html);
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1366, height: 768 } });
await pg.setContent(html);
await pg.screenshot({ path: outPng });
await b.close();
console.log('wrote', outPng);
