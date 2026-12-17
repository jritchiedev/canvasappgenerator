// Browser-side approximation of how Power Apps Studio lays out and draws generated controls.
// It evaluates the Power Fx subset the converter writes (numbers, Parent/Self sizes, named
// formulas, RGBA/ColorFade/Switch/If, enums, ThisItem in galleries) and mirrors the
// GroupContainer AutoLayout rules with flexbox. Loaded into a page by test/fidelity.mjs:
//   window.renderPowerApps(root, screen, formulasText) -> { boxes, issues }
// Studio itself is the ground truth: screenshots saved from Studio can be diffed with Figma too.
(() => {
  // ---------- Power Fx subset ----------
  function tokenize(src) {
    const out = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '"') {
        let s = '';
        i++;
        while (i < src.length) {
          if (src[i] === '"' && src[i + 1] === '"') { s += '"'; i += 2; continue; }
          if (src[i] === '"') { i++; break; }
          s += src[i++];
        }
        out.push({ t: 'str', v: s });
        continue;
      }
      if (c === "'") {
        const j = src.indexOf("'", i + 1);
        out.push({ t: 'id', v: src.slice(i + 1, j) });
        i = j + 1;
        continue;
      }
      const num = /^\d+(\.\d+)?|^\.\d+/.exec(src.slice(i));
      if (num) { out.push({ t: 'num', v: parseFloat(num[0]) }); i += num[0].length; continue; }
      const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
      const op = /^(<=|>=|<>|&&|\|\||[-+*/&(),.=<>!;:{}\[\]%])/.exec(src.slice(i));
      if (op) { out.push({ t: 'op', v: op[0] }); i += op[0].length; continue; }
      throw new Error('bad char ' + c);
    }
    return out;
  }

  class Unknown extends Error {}

  function evaluate(src, env) {
    const toks = tokenize(src);
    let p = 0;
    const peek = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
    const eat = (v) => { if (!peek(v)) throw new Unknown('expected ' + v + ' in ' + src); p++; };
    const PREC = [['||', 'Or'], ['&&', 'And'], ['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/']];
    function bin(level) {
      if (level === PREC.length) return unary();
      let l = bin(level + 1);
      for (;;) {
        const t = toks[p];
        if (!t || !PREC[level].includes(t.v) || t.t === 'str' || t.t === 'num' || (t.t === 'id' && !['And', 'Or'].includes(t.v))) return l;
        p++;
        const r = bin(level + 1);
        l = apply(t.v, l, r);
      }
    }
    function apply(op, a, b) {
      switch (op) {
        case '+': return num(a) + num(b);
        case '-': return num(a) - num(b);
        case '*': return num(a) * num(b);
        case '/': return num(a) / num(b);
        case '&': return str(a) + str(b);
        case '=': return a === b || (a && b && a.r != null && JSON.stringify(a) === JSON.stringify(b));
        case '<>': return a !== b;
        case '<': return num(a) < num(b);
        case '>': return num(a) > num(b);
        case '<=': return num(a) <= num(b);
        case '>=': return num(a) >= num(b);
        case '&&': case 'And': return !!a && !!b;
        case '||': case 'Or': return !!a || !!b;
      }
      throw new Unknown(op);
    }
    function unary() {
      if (peek('-')) { p++; return -num(unary()); }
      if (peek('!')) { p++; return !unary(); }
      return postfix(primary());
    }
    function postfix(v) {
      while (peek('.') || peek('%')) {
        if (peek('%')) { p++; v = num(v) / 100; continue; }
        p++;
        const k = toks[p++].v;
        if (v && typeof v === 'object' && k in v) v = v[k];
        else if (v && v.__enum) v = v.__enum + '.' + k;
        else throw new Unknown('member ' + k);
      }
      return v;
    }
    function args() {
      eat('(');
      const list = [];
      if (!peek(')')) {
        for (;;) {
          const start = p;
          list.push(() => { const save = p; p = start; const v = bin(0); const end = p; p = save; return { v, end }; });
          skipExpr();
          if (peek(',')) { p++; continue; }
          break;
        }
      }
      eat(')');
      return list.map((f) => () => f().v);
    }
    function skipExpr() {
      let depth = 0;
      while (p < toks.length) {
        const t = toks[p];
        if (t.t === 'op' && (t.v === '(' || t.v === '{' || t.v === '[')) depth++;
        if (t.t === 'op' && (t.v === ')' || t.v === '}' || t.v === ']')) { if (!depth) return; depth--; }
        if (t.t === 'op' && t.v === ',' && !depth) return;
        p++;
      }
    }
    function primary() {
      const t = toks[p++];
      if (!t) throw new Unknown('end');
      if (t.t === 'num' || t.t === 'str') return t.v;
      if (t.t === 'op' && t.v === '(') { const v = bin(0); eat(')'); return v; }
      if (t.t === 'op' && t.v === '{') {
        const rec = {};
        while (!peek('}')) {
          const k = toks[p++].v;
          eat(':');
          rec[k] = bin(0);
          if (peek(',')) p++;
        }
        eat('}');
        return rec;
      }
      if (t.t === 'op' && t.v === '[') {
        const list = [];
        while (!peek(']')) { list.push({ Value: bin(0) }); if (peek(',')) p++; }
        eat(']');
        return list;
      }
      if (t.t === 'id') {
        if (peek('(')) return call(t.v, args());
        return ident(t.v);
      }
      throw new Unknown('token ' + t.v);
    }
    function ident(name) {
      if (name === 'true') return true;
      if (name === 'false') return false;
      if (name === 'Blank') return null;
      if (name === 'Parent') return env.parent;
      if (name === 'Self') return env.self;
      if (name === 'App') return env.app;
      if (name === 'ThisItem') { if (!env.item) throw new Unknown('ThisItem'); return env.item; }
      if (env.comp && Object.prototype.hasOwnProperty.call(env.comp, name)) return env.comp[name];
      if (name === 'Color') return new Proxy({}, { get: (_, k) => (typeof k === 'string' ? namedColor(k) : undefined), has: () => true });
      const f = env.formula(name);
      if (f !== undefined) return f;
      return { __enum: name };
    }
    function call(fn, a) {
      switch (fn) {
        case 'RGBA': { const [r, g, b, al] = a.map((f) => num(f())); return { r, g, b, a: al }; }
        case 'ColorValue': return hexColor(str(a[0]()));
        case 'ColorFade': { const c = a[0](); const f = num(a[1]()); return fade(c, f); }
        case 'Max': return Math.max(...a.map((f) => num(f())));
        case 'Min': return Math.min(...a.map((f) => num(f())));
        case 'RoundDown': return Math.floor(num(a[0]()));
        case 'RoundUp': return Math.ceil(num(a[0]()));
        case 'Round': return Math.round(num(a[0]()));
        case 'Char': return String.fromCharCode(num(a[0]()));
        case 'Text': return str(a[0]());
        case 'Value': return num(a[0]());
        case 'Not': return !a[0]();
        case 'And': return a.every((f) => !!f());
        case 'Or': return a.some((f) => !!f());
        case 'IsBlank': { const v = a[0](); return v == null || v === ''; }
        case 'If': {
          for (let i = 0; i + 1 < a.length; i += 2) if (a[i]()) return a[i + 1]();
          return a.length % 2 ? a[a.length - 1]() : null;
        }
        case 'Switch': {
          const v = a[0]();
          for (let i = 1; i + 1 < a.length; i += 2) if (a[i]() === v) return a[i + 1]();
          return a.length % 2 === 0 ? a[a.length - 1]() : null;
        }
        case 'Table': return a.map((f) => f());
        case 'Coalesce': for (const f of a) { const v = f(); if (v != null && v !== '') return v; } return null;
      }
      throw new Unknown('function ' + fn);
    }
    const v = bin(0);
    if (p < toks.length) throw new Unknown('trailing ' + toks[p].v);
    return v;
  }
  const num = (v) => (typeof v === 'number' ? v : typeof v === 'boolean' ? +v : v == null ? 0 : parseFloat(v));
  const str = (v) => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
  const hexColor = (h) => {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  };
  const NAMED = { White: '#ffffff', Black: '#000000', Transparent: '#00000000', Red: '#ff0000', Blue: '#0000ff', Green: '#008000', Gray: '#808080', LightGray: '#d3d3d3' };
  const namedColor = (k) => hexColor(NAMED[k] || '#000000');
  const fade = (c, f) => {
    if (!c || c.r == null) return c;
    const t = f >= 0 ? 255 : 0, k = Math.abs(f);
    return { r: c.r + (t - c.r) * k, g: c.g + (t - c.g) * k, b: c.b + (t - c.b) * k, a: c.a };
  };
  const css = (c) => (c && c.r != null ? `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${c.a})` : 'transparent');

  // ---------- named formulas (App.Formulas) ----------
  function formulaTable(text) {
    const defs = {};
    const s = (text || '').replace(/\/\/[^\n]*/g, '');
    let depth = 0, start = 0, inStr = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '"') inStr = !inStr;
      if (inStr) continue;
      if ('([{'.includes(c)) depth++;
      if (')]}'.includes(c)) depth--;
      if (c === ';' && !depth) {
        const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=([\s\S]*)$/.exec(s.slice(start, i));
        if (m) defs[m[1]] = m[2];
        start = i + 1;
      }
    }
    const cache = {};
    const formula = (name) => {
      if (!(name in defs)) return undefined;
      if (!(name in cache)) cache[name] = evaluate(defs[name], { formula, parent: {}, self: {}, app: {} });
      return cache[name];
    };
    return formula;
  }

  // ---------- controls ----------
  const DEFAULTS = {
    Label: { PaddingTop: 5, PaddingBottom: 5, PaddingLeft: 5, PaddingRight: 5, Size: 13, LineHeight: 1.2, Wrap: true, VerticalAlign: 'VerticalAlign.Middle', Align: 'Align.Left', Color: { r: 50, g: 49, b: 48, a: 1 } },
    'Classic/Button': { PaddingTop: 5, PaddingBottom: 5, PaddingLeft: 5, PaddingRight: 5, Size: 15, Fill: { r: 56, g: 96, b: 178, a: 1 }, Color: { r: 255, g: 255, b: 255, a: 1 }, RadiusTopLeft: 10, RadiusTopRight: 10, RadiusBottomLeft: 10, RadiusBottomRight: 10, BorderThickness: 2, Align: 'Align.Center', VerticalAlign: 'VerticalAlign.Middle' },
    'Classic/TextInput': { PaddingLeft: 5, PaddingRight: 5, Size: 13, BorderThickness: 2, Fill: { r: 255, g: 255, b: 255, a: 1 }, BorderColor: { r: 0, g: 18, b: 107, a: 1 }, RadiusTopLeft: 5, RadiusTopRight: 5, RadiusBottomLeft: 5, RadiusBottomRight: 5 },
    GroupContainer: {},
  };
  const FONT_FALLBACK = { 'Segoe UI': '"Segoe UI", "Open Sans", sans-serif' };

  function renderPowerApps(root, screen, formulasText) {
    const formula = formulaTable(formulasText);
    const issues = [];
    let boxes = {};
    // Custom property values of the component instances being drawn: cmpName -> {Prop: value}.
    const compScope = {};
    const defs = new Map((screen.components || []).map((d) => [d.name, d]));
    // Layout depends on sizes Power Apps knows only after layout (a flex child's width feeds its
    // children's Parent.Width), so draw a few times, each pass using the sizes the last one measured.
    let prev = {};
    let drawn = [];
    root.style.cssText = `position:relative;overflow:hidden;width:${screen.width}px;height:${screen.height}px`;
    const app = { Width: screen.width, Height: screen.height };
    const scr = { Width: screen.width, Height: screen.height };
    const fillProp = screen.screenProps && screen.screenProps.Fill;
    if (fillProp) root.style.background = css(safeEval(fillProp, { parent: app, self: scr }, 'screen.Fill'));
    else root.style.background = '#fff';

    function safeEval(src, ctx, where) {
      try {
        return evaluate(String(src), { formula, app, comp: compScope, ...ctx });
      } catch (e) {
        issues.push(`${where}: can't evaluate ${String(src).slice(0, 80)} (${e.message})`);
        return undefined;
      }
    }

    function draw(c, parentEl, parentCtx, item, inAuto, suffix = '') {
      const key = c.name + suffix;
      const type = c.control.split('@')[0];
      const props = { ...(DEFAULTS[type] || {}) };
      const raw = c.props || {};
      const self = {};
      const ctx = { parent: parentCtx, self, item };
      const get = (k, d) => {
        if (!(k in raw)) return k in props ? props[k] : d;
        const v = safeEval(raw[k], ctx, `${c.name}.${k}`);
        return v === undefined ? (k in props ? props[k] : d) : v;
      };
      // Self.* needs the plain values first (Self.Color, Self.BorderColor...)
      for (const k of ['Fill', 'Color', 'BorderColor', 'BorderThickness', 'Size']) self[k] = get(k);
      if (get('Visible', true) === false) return;

      const el = document.createElement('div');
      el.dataset.name = c.name;
      const st = el.style;
      st.boxSizing = 'border-box';
      const autoParent = inAuto;
      const W = get('Width', 100), H = get('Height', 40);
      if (autoParent) {
        const horiz = autoParent.dir === 'row';
        const fp = num(get('FillPortions', 0));
        const minW = get('LayoutMinWidth', undefined), minH = get('LayoutMinHeight', undefined);
        st.position = 'relative';
        st.flexShrink = '0';
        if (fp > 0) {
          st.flex = `${fp} 1 0`;
          if (horiz) { if (minW != null) st.minWidth = `${minW}px`; st.height = `${H}px`; }
          else { if (minH != null) st.minHeight = `${minH}px`; st.width = `${W}px`; }
        } else { st.width = `${W}px`; st.height = `${H}px`; }
        const aic = String(get('AlignInContainer', 'AlignInContainer.SetByContainer')).split('.')[1];
        const map = { Start: 'flex-start', Center: 'center', End: 'flex-end', Stretch: 'stretch' };
        if (aic && map[aic]) st.alignSelf = map[aic];
        if (st.alignSelf === 'stretch' || (aic === 'SetByContainer' && autoParent.align === 'stretch')) { if (horiz) st.height = 'auto'; else st.width = 'auto'; }
      } else {
        st.position = 'absolute';
        st.left = `${num(get('X', 0))}px`;
        st.top = `${num(get('Y', 0))}px`;
        st.width = `${W}px`;
        st.height = `${H}px`;
      }
      const fill = get('Fill');
      if (fill && fill.r != null) st.background = css(fill);
      const bt = num(get('BorderThickness', 0));
      const bs = String(get('BorderStyle', 'BorderStyle.Solid'));
      // Borders are drawn over the control's edge and don't move its content (assumed to match
      // Studio, where a container's border does not shift child X/Y); an overlay keeps that true.
      let border = null;
      if (bt > 0 && !bs.endsWith('None')) border = `${bt}px ${bs.endsWith('Dashed') ? 'dashed' : bs.endsWith('Dotted') ? 'dotted' : 'solid'} ${css(get('BorderColor'))}`;
      const r = ['RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomRight', 'RadiusBottomLeft'].map((k) => num(get(k, 0)) + 'px');
      st.borderRadius = r.join(' ');
      const ds = String(get('DropShadow', 'DropShadow.None')).split('.')[1];
      const SH = { Light: '0 1.6px 3.6px rgba(0,0,0,.13)', Semilight: '0 3.2px 7.2px rgba(0,0,0,.13)', Regular: '0 6.4px 14.4px rgba(0,0,0,.13)', Semibold: '0 12.8px 28.8px rgba(0,0,0,.18)', Bold: '0 25.6px 57.6px rgba(0,0,0,.22)', ExtraBold: '0 32px 80px rgba(0,0,0,.25)' }; // same numbers as SHADOW_PRESETS in convert.ts
      if (SH[ds]) st.boxShadow = SH[ds];
      parentEl.appendChild(el);

      // Now the element is laid out; its size is Self/Parent for what follows.
      const rect = () => ({ Width: el.clientWidth, Height: el.clientHeight });
      const size = prev[key] ? { Width: prev[key].Width, Height: prev[key].Height } : rect();
      Object.assign(self, size);
      const kids = c.children || [];
      const font = () => {
        const f = String(get('Font', '"Segoe UI"')).replace(/^Font\./, '').replace(/^"|"$/g, '').replace(/'/g, '');
        st.fontFamily = FONT_FALLBACK[f] || `"${f}", "Segoe UI", sans-serif`;
        st.fontSize = `${num(get('Size', 13)) / 0.75}px`;
        const fw = String(get('FontWeight', 'FontWeight.Normal')).split('.')[1];
        st.fontWeight = { Bold: 700, Semibold: 600, Normal: 400, Lighter: 300 }[fw] || 400;
        if (get('Italic', false) === true) st.fontStyle = 'italic';
        const deco = [get('Underline', false) === true && 'underline', get('Strikethrough', false) === true && 'line-through'].filter(Boolean).join(' ');
        if (deco) st.textDecoration = deco;
        st.color = css(get('Color'));
      };
      const pad = () => { st.padding = ['PaddingTop', 'PaddingRight', 'PaddingBottom', 'PaddingLeft'].map((k) => num(get(k, 0)) + 'px').join(' '); };
      const textBox = (text) => {
        const va = String(get('VerticalAlign', 'VerticalAlign.Middle')).split('.')[1];
        const ha = String(get('Align', 'Align.Left')).split('.')[1];
        st.display = 'flex';
        st.flexDirection = 'column';
        st.justifyContent = { Top: 'flex-start', Middle: 'center', Bottom: 'flex-end' }[va] || 'center';
        st.textAlign = { Left: 'left', Center: 'center', Right: 'right', Justify: 'justify' }[ha] || 'left';
        st.lineHeight = String(num(get('LineHeight', 1.2)));
        st.overflow = 'hidden';
        const span = document.createElement('span');
        span.style.whiteSpace = get('Wrap', true) === false ? 'pre' : 'pre-wrap';
        span.style.overflowWrap = 'break-word';
        span.textContent = text;
        el.appendChild(span);
      };

      if (type === 'GroupContainer') {
        st.overflow = 'hidden';
        if (c.variant === 'AutoLayout') {
          const dir = String(get('LayoutDirection', 'LayoutDirection.Horizontal')).endsWith('Vertical') ? 'column' : 'row';
          const jc = String(get('LayoutJustifyContent', 'LayoutJustifyContent.Start')).split('.')[1];
          const ai = String(get('LayoutAlignItems', 'LayoutAlignItems.Start')).split('.')[1];
          st.display = 'flex';
          st.flexDirection = dir;
          st.flexWrap = get('LayoutWrap', false) === true ? 'wrap' : 'nowrap';
          st.justifyContent = { Start: 'flex-start', Center: 'center', End: 'flex-end', SpaceBetween: 'space-between' }[jc] || 'flex-start';
          const align = { Start: 'flex-start', Center: 'center', End: 'flex-end', Stretch: 'stretch' }[ai] || 'flex-start';
          st.alignItems = align;
          st.gap = `${num(get('LayoutGap', 0))}px`;
          pad();
          const ov = (k) => String(get(k, 'LayoutOverflow.Hide')).endsWith('Scroll');
          if (ov('LayoutOverflowY')) st.overflowY = 'auto';
          if (ov('LayoutOverflowX')) st.overflowX = 'auto';
          const inner = prev[key] ? { Width: prev[key].iw, Height: prev[key].ih } : { Width: el.clientWidth, Height: el.clientHeight };
          for (const k of kids) draw(k, el, inner, item, { dir, align }, suffix);
        } else {
          const inner = prev[key] ? { Width: prev[key].iw, Height: prev[key].ih } : { Width: el.clientWidth, Height: el.clientHeight };
          for (const k of kids) draw(k, el, inner, item, null, suffix);
        }
      } else if (type === 'Label' || type === 'Classic/Button' || type === 'Timer') {
        font();
        pad();
        textBox(str(get('Text', '')));
      } else if (type === 'Classic/Icon') {
        // The built-in glyphs are not available here: a stroke in the icon's colour marks the spot.
        const col = css(get('Color', { r: 0, g: 0, b: 0, a: 1 }));
        el.innerHTML = `<div style="position:absolute;left:20%;top:20%;width:60%;height:60%;border:${Math.max(1, size.Width / 12)}px solid ${col};border-radius:20%"></div>`;
      } else if (type === 'ListBox') {
        font();
        const items = get('Items', []);
        const def = str(get('Default', ''));
        (Array.isArray(items) ? items : []).forEach((it) => {
          const v = it && typeof it === 'object' ? str(it.Value ?? '') : str(it);
          const row = document.createElement('div');
          row.style.cssText = `padding:2px ${num(get('ItemPaddingLeft', 10))}px;white-space:nowrap;overflow:hidden`;
          if (v === def) { const sf = get('SelectionFill'); const sc = get('SelectionColor'); if (sf) row.style.background = css(sf); if (sc) row.style.color = css(sc); }
          row.textContent = v;
          el.appendChild(row);
        });
      } else if (type === 'RichTextEditor') {
        st.border = '1px solid #c8c6c4';
        st.fontSize = '13px';
        el.innerHTML = '<div style="height:28px;border-bottom:1px solid #e1dfdd;background:#faf9f8"></div>';
        const body = document.createElement('div');
        body.style.cssText = 'padding:6px;white-space:pre-wrap';
        body.textContent = str(get('Default', '')).replace(/<[^>]+>/g, '');
        el.appendChild(body);
      } else if (['Camera', 'Video', 'Audio', 'Microphone', 'PDFViewer', 'Map', 'PenInput'].includes(type)) {
        // Run-time content (a stream, a recording, a document, tiles): a neutral stand-in.
        const look = { Camera: '#201f1e', Video: '#000', Audio: '#f3f2f1', Microphone: '#0078d4', PDFViewer: '#e1dfdd', Map: '#dfe9d8' }[type];
        if (look && !get('Fill')) st.background = look;
      } else if (type === 'BarcodeReader' || type === 'AddMedia') {
        font();
        if (type === 'BarcodeReader') { st.background = st.background || '#0f6cbd'; st.color = '#fff'; st.fontSize = `${num(get('FontSize', 14))}px`; st.borderRadius = `${num(get('BorderRadius', 4))}px`; }
        textBox(str(get('Text', '')));
        el.lastChild.style.textAlign = 'center';
      } else if (type === 'AddressInput') {
        st.border = st.border || '1px solid #8a8886';
        st.fontSize = `${num(get('FontSize', 14))}px`;
        st.paddingLeft = `${num(get('PaddingLeft', 8))}px`;
        textBox(str(get('HintText', '')));
        el.lastChild.style.color = 'rgba(96,94,92,1)';
      } else if (type === 'ModernAttachments') {
        st.border = st.border || '1px dashed #8a8886';
        textBox(str(get('DropZoneText', '')));
      } else if (type === 'ModernDataGrid') {
        // Studio shows the column children last to first; Size is in pixels.
        st.fontSize = `${num(get('Size', 14))}px`;
        st.color = css(get('Color', { r: 36, g: 36, b: 36, a: 1 }));
        const cols = [...(c.children || [])].reverse().map((k) => ({ title: str(safeEval(k.props.FieldDisplayName, ctx, k.name) ?? ''), field: String(k.props.Text || '').replace(/^ThisItem\./, ''), w: Number(k.props.Width || 150) }));
        const items = get('Items', []);
        const rowEl = (cells, bold) => `<div style="display:flex;height:40px;align-items:center;border-bottom:1px solid #e0e0e0${bold ? ';font-weight:600' : ''}">${cells.map((t, i) => `<div style="width:${cols[i].w}px;padding-left:8px;overflow:hidden;white-space:nowrap">${String(t).replace(/</g, '&lt;')}</div>`).join('')}</div>`;
        el.innerHTML = rowEl(cols.map((k) => k.title), true) + (Array.isArray(items) ? items : []).map((r) => rowEl(cols.map((k) => r?.[k.field] ?? ''), false)).join('');
      } else if (type === 'BarChart' || type === 'PieChart') {
        // Draw the data roughly as Power Apps does: columns from the baseline, or pie slices.
        const items = get('Items', []);
        const rows = Array.isArray(items) ? items : [];
        const vals = rows.map((r) => Number(r?.Value ?? 0));
        const cols = get('ItemColorSet', []);
        const colAt = (i) => css(Array.isArray(cols) && cols.length ? cols[i % cols.length] : { r: 0, g: 120, b: 212, a: 1 });
        const W = size.Width, H = size.Height;
        let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
        if (type === 'BarChart') {
          const max = Math.max(1, ...vals), bw = (W - 40) / Math.max(1, vals.length);
          vals.forEach((v, i) => { const h = (H - 30) * v / max; svg += `<rect x="${30 + i * bw + bw * 0.2}" y="${H - 20 - h}" width="${bw * 0.6}" height="${h}" fill="${colAt(0)}"/>`; });
        } else {
          const sum = vals.reduce((a, b) => a + b, 0) || 1, r = Math.min(W, H) / 2, c = [W / 2, H / 2];
          let a0 = -Math.PI / 2;
          vals.forEach((v, i) => { const a1 = a0 + 2 * Math.PI * v / sum; const big = a1 - a0 > Math.PI ? 1 : 0;
            svg += `<path d="M${c[0]},${c[1]} L${c[0] + r * Math.cos(a0)},${c[1] + r * Math.sin(a0)} A${r},${r} 0 ${big} 1 ${c[0] + r * Math.cos(a1)},${c[1] + r * Math.sin(a1)} Z" fill="${colAt(i)}"/>`; a0 = a1; });
        }
        el.innerHTML = svg + '</svg>';
      } else if (type === 'HtmlViewer') {
        font();
        pad();
        st.overflow = 'hidden';
        el.innerHTML = str(get('HtmlText', ''));
      } else if (type === 'Classic/TextInput') {
        font();
        pad();
        const v = str(get('Default', ''));
        const hint = str(get('HintText', ''));
        const isPass = String(get('Mode', '')).endsWith('Password');
        textBox(v ? (isPass ? '•'.repeat(v.length) : v) : hint);
        if (!v) el.lastChild.style.color = 'rgba(96,94,92,1)';
      } else if (type === 'Image') {
        const src = get('Image');
        pad();
        if (typeof src === 'string' && src.startsWith('data:')) {
          const pos = String(get('ImagePosition', 'ImagePosition.Fit')).split('.')[1];
          st.backgroundImage = `url("${src}")`;
          st.backgroundRepeat = pos === 'Tile' ? 'repeat' : 'no-repeat';
          st.backgroundPosition = 'center';
          st.backgroundSize = { Fit: 'contain', Fill: 'cover', Stretch: '100% 100%', Center: 'auto', Tile: 'auto' }[pos] || 'contain';
          st.backgroundOrigin = 'content-box';
          st.backgroundClip = 'content-box';
        } else if (src && src.__enum) {
          st.backgroundImage = 'repeating-linear-gradient(45deg,#d6d6e6 0 4px,#eeeef6 4px 8px)';
        } else if (src) {
          st.backgroundImage = 'repeating-linear-gradient(45deg,#d6d6e6 0 4px,#eeeef6 4px 8px)';
          issues.push(`${c.name}: picture ${str(src).slice(0, 40)} is not embedded (media mode)`);
        }
      } else if (type === 'Rectangle') {
        // fill and border only
      } else if (type === 'Gallery') {
        const rows = get('Items', []);
        const ts = num(get('TemplateSize', 40));
        const tp = num(get('TemplatePadding', 0));
        const horiz = c.variant && /Horizontal/.test(c.variant);
        st.overflow = 'hidden';
        const list = Array.isArray(rows) ? rows : [];
        if (!Array.isArray(rows)) issues.push(`${c.name}: Items is not a table the preview can read`);
        list.forEach((row, i) => {
          const t = document.createElement('div');
          t.style.cssText = `position:absolute;${horiz ? `left:${i * (ts + tp)}px;top:0;width:${ts}px;height:100%` : `left:0;top:${i * (ts + tp)}px;width:100%;height:${ts}px`}`;
          el.appendChild(t);
          const pctx = { Width: size.Width, Height: size.Height, TemplateWidth: horiz ? ts : size.Width, TemplateHeight: horiz ? size.Height : ts };
          for (const k of kids) draw(k, t, pctx, row, null, `${suffix}#${i}`);
        });
      } else if (type === 'Classic/Toggle') {
        const on = get('Default', false) === true;
        const track = css(on ? get('TrueFill', { r: 56, g: 96, b: 178, a: 1 }) : get('FalseFill', { r: 128, g: 128, b: 128, a: 1 }));
        const h = Math.min(size.Height, 0.5 * size.Width);
        el.innerHTML = `<div style="position:absolute;left:0;top:${(size.Height - h) / 2}px;width:${Math.min(size.Width, h * 2)}px;height:${h}px;border-radius:${h}px;background:${track}"><div style="position:absolute;top:${h * 0.15}px;${on ? 'right' : 'left'}:${h * 0.15}px;width:${h * 0.7}px;height:${h * 0.7}px;border-radius:50%;background:${css(get('HandleFill', { r: 255, g: 255, b: 255, a: 1 }))}"></div></div>`;
      } else if (type === 'Classic/CheckBox') {
        font();
        pad();
        textBox('☐ ' + str(get('Text', '')));
      } else if (type === 'Classic/DropDown' || type === 'Classic/DatePicker') {
        font();
        pad();
        textBox(str(get('Default', get('HintText', ''))) + '');
        const chev = document.createElement('div');
        chev.textContent = '⌄';
        chev.style.cssText = 'position:absolute;right:8px;top:50%;transform:translateY(-60%)';
        el.appendChild(chev);
      } else if (type === 'CanvasComponent') {
        const def = defs.get(c.componentName);
        if (!def) issues.push(`${c.name}: component ${c.componentName} is not defined on this screen`);
        else {
          const vals = {};
          for (const cp of def.customProps || []) {
            const src = cp.name in raw ? raw[cp.name] : cp.default;
            vals[cp.name] = safeEval(src, ctx, `${c.name}.${cp.name}`);
          }
          const dfill = def.props && def.props.Fill;
          if (!('Fill' in raw) && dfill) { const f = safeEval(dfill, ctx, `${def.name}.Fill`); if (f && f.r != null) st.background = css(f); }
          st.overflow = 'hidden';
          const saved = compScope[def.name];
          compScope[def.name] = vals;
          const inner = { Width: size.Width, Height: size.Height };
          for (const k of def.children || []) draw(k, el, inner, item, null, `${suffix}@${c.name}`);
          if (saved === undefined) delete compScope[def.name]; else compScope[def.name] = saved;
        }
      } else if (type === 'Classic/Radio') {
        font();
        const items = get('Items', []);
        const list = (Array.isArray(items) ? items : []).map((r) => str(r && typeof r === 'object' ? r.Value : r));
        const def = str(get('Default', ''));
        const rs = num(get('RadioSize', 20));
        const horiz = String(get('Layout', 'Layout.Vertical')).endsWith('Horizontal');
        const sel = css(get('RadioSelectionFill', { r: 0, g: 18, b: 107, a: 1 }));
        const ring = css(get('RadioBorderColor', get('Color', { r: 0, g: 0, b: 0, a: 1 })));
        st.display = 'flex';
        st.flexDirection = horiz ? 'row' : 'column';
        st.justifyContent = 'space-around';
        for (const t of list) {
          const row = document.createElement('div');
          row.style.cssText = `display:flex;align-items:center;gap:8px;${horiz ? 'flex:1' : ''}`;
          const on = t === def;
          row.innerHTML = `<span style="flex:none;box-sizing:border-box;width:${rs}px;height:${rs}px;border-radius:50%;border:1px solid ${ring};display:flex;align-items:center;justify-content:center">${on ? `<span style="width:${rs * 0.5}px;height:${rs * 0.5}px;border-radius:50%;background:${sel}"></span>` : ''}</span>`;
          const span = document.createElement('span');
          span.textContent = t;
          row.appendChild(span);
          el.appendChild(row);
        }
      } else if (type === 'Classic/Slider') {
        const min = num(get('Min', 0)), max = num(get('Max', 100));
        const v = Math.max(0, Math.min(1, (num(get('Default', 0)) - min) / (max - min || 1)));
        const vert = String(get('Layout', 'Layout.Horizontal')).endsWith('Vertical');
        const rail = css(get('RailFill', { r: 189, g: 189, b: 189, a: 1 }));
        const val = css(get('ValueFill', { r: 0, g: 18, b: 107, a: 1 }));
        const hnd = css(get('HandleFill', { r: 255, g: 255, b: 255, a: 1 }));
        const L = vert ? size.Height : size.Width, T = vert ? size.Width : size.Height;
        const bar = 4, k = Math.min(T, 20);
        const along = (a, b) => (vert ? `top:${L - b}px;height:${b - a}px;left:${(T - bar) / 2}px;width:${bar}px` : `left:${a}px;width:${b - a}px;top:${(T - bar) / 2}px;height:${bar}px`);
        const kp = v * (L - k);
        el.innerHTML = `<div style="position:absolute;${along(0, L)};background:${rail};border-radius:2px"></div><div style="position:absolute;${along(0, kp + k / 2)};background:${val};border-radius:2px"></div><div style="position:absolute;${vert ? `top:${L - kp - k}px;left:${(T - k) / 2}px` : `left:${kp}px;top:${(T - k) / 2}px`};width:${k}px;height:${k}px;border-radius:50%;background:${hnd};box-shadow:0 0 0 1px rgba(0,0,0,.2)"></div>`;
      } else if (type === 'Classic/ComboBox') {
        font();
        pad();
        textBox(str(get('InputTextPlaceholder', '')));
        el.lastChild.style.color = 'rgba(96,94,92,1)';
        const chev = document.createElement('div');
        chev.textContent = '⌄';
        chev.style.cssText = 'position:absolute;right:8px;top:50%;transform:translateY(-60%)';
        el.appendChild(chev);
      } else if (type === 'Rating') {
        const max = num(get('Max', 5)), v = num(get('Default', 0));
        const f = css(get('RatingFill', { r: 0, g: 18, b: 107, a: 1 }));
        const s = Math.min(size.Height, size.Width / Math.max(1, max));
        st.display = 'flex';
        st.alignItems = 'center';
        for (let i = 0; i < max; i++) {
          const star = document.createElement('span');
          star.style.cssText = `width:${s}px;height:${s}px;font-size:${s * 0.9}px;line-height:${s}px;text-align:center;color:${f}`;
          star.textContent = i < v ? '★' : '☆';
          el.appendChild(star);
        }
      } else {
        issues.push(`${c.name}: no preview for ${type}`);
      }
      if (border) {
        const ov = document.createElement('div');
        ov.dataset.border = '1';
        ov.style.cssText = `position:absolute;inset:0;border:${border};border-radius:inherit;pointer-events:none;box-sizing:border-box`;
        el.appendChild(ov);
      }
      drawn.push({ key, name: c.name, el, type });
    }

    for (let pass = 0; pass < 4; pass++) {
      root.innerHTML = '';
      drawn = [];
      issues.length = 0;
      for (const c of screen.controls) draw(c, root, scr, null, null);
      const o = root.getBoundingClientRect();
      const next = {};
      boxes = {};
      for (const d of drawn) {
        const b = d.el.getBoundingClientRect();
        next[d.key] = { Width: b.width, Height: b.height, iw: d.el.clientWidth, ih: d.el.clientHeight };
        if (!boxes[d.name]) boxes[d.name] = { x: b.left - o.left, y: b.top - o.top, width: b.width, height: b.height, type: d.type };
      }
      const stable = JSON.stringify(next) === JSON.stringify(prev);
      prev = next;
      if (stable) break;
    }
    return { boxes, issues };
  }

  window.renderPowerApps = renderPowerApps;
  window.__fx = { evaluate, formulaTable };
})();
