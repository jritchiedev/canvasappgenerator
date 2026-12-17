// Browser-side reference drawing of a Figma frame from its REST JSON, used when a snapshot has no
// PNG exported by Figma (REST files, hand-made fixtures). It places every layer at its
// absoluteBoundingBox, so it shows where Figma puts things, independent of the converter.
//   window.renderFigma(root, frameNode, assets) -> void
(() => {
  const css = (c, op = 1) => (c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${(c.a ?? 1) * op})` : 'transparent');
  const visible = (p) => p && p.visible !== false;

  function background(n, assets) {
    const layers = [];
    for (const p of (n.fills || []).filter(visible).reverse()) {
      const op = p.opacity ?? 1;
      if (p.type === 'SOLID') layers.push(`linear-gradient(${css(p.color, op)},${css(p.color, op)})`);
      else if (p.type === 'GRADIENT_LINEAR' && p.gradientStops) layers.push(`linear-gradient(180deg,${p.gradientStops.map((s) => `${css(s.color, op)} ${s.position * 100}%`).join(',')})`);
      else if (p.type === 'IMAGE') {
        const uri = assets.imageFills[p.imageRef];
        layers.push(uri ? `url("${uri}")` : 'repeating-linear-gradient(45deg,#d6d6e6 0 4px,#eeeef6 4px 8px)');
      }
    }
    return layers.reverse();
  }

  function renderFigma(root, frame, assets) {
    const ox = frame.absoluteBoundingBox.x, oy = frame.absoluteBoundingBox.y;
    root.innerHTML = '';
    root.style.cssText = `position:relative;overflow:hidden;width:${frame.absoluteBoundingBox.width}px;height:${frame.absoluteBoundingBox.height}px;background:#fff`;
    function draw(n, parentEl, px, py, isRoot) {
      if (n.visible === false) return;
      const b = n.absoluteBoundingBox || { x: px, y: py, width: 0, height: 0 };
      const el = document.createElement('div');
      const st = el.style;
      st.position = 'absolute';
      st.left = `${b.x - px}px`;
      st.top = `${b.y - py}px`;
      st.width = `${b.width}px`;
      st.height = `${b.height}px`;
      st.boxSizing = 'border-box';
      if (n.opacity != null && n.opacity < 1) st.opacity = n.opacity;
      const svg = assets.nodes[n.id];
      if (svg && !isRoot) {
        st.background = `url("${svg}") center/100% 100% no-repeat`;
        parentEl.appendChild(el);
        return;
      }
      if (n.type !== 'TEXT') {
        const bg = background(n, assets);
        if (bg.length) {
          st.backgroundImage = bg.join(',');
          st.backgroundSize = 'cover';
          st.backgroundPosition = 'center';
        }
      }
      const strokes = (n.strokes || []).filter(visible);
      if (strokes.length && n.type !== 'TEXT' && n.type !== 'LINE') st.border = `${n.strokeWeight ?? 1}px ${n.strokeDashes?.length ? 'dashed' : 'solid'} ${css(strokes[0].color, strokes[0].opacity ?? 1)}`;
      if (n.type === 'LINE' && strokes.length) { st.borderTop = `${n.strokeWeight ?? 1}px solid ${css(strokes[0].color)}`; st.height = '0'; }
      const r = n.rectangleCornerRadii || [n.cornerRadius || 0, n.cornerRadius || 0, n.cornerRadius || 0, n.cornerRadius || 0];
      st.borderRadius = n.type === 'ELLIPSE' ? '50%' : r.map((x) => x + 'px').join(' ');
      const ds = (n.effects || []).find((e) => e.type === 'DROP_SHADOW' && e.visible !== false);
      if (ds) st.boxShadow = `${ds.offset?.x ?? 0}px ${ds.offset?.y ?? 0}px ${ds.radius ?? 0}px ${ds.spread ?? 0}px ${css(ds.color)}`;
      if (n.type === 'TEXT') {
        const s = n.style || {};
        const fill = (n.fills || []).find(visible);
        st.color = css(fill?.color, fill?.opacity ?? 1);
        st.fontFamily = `"${s.fontFamily || 'Inter'}", sans-serif`;
        st.fontSize = `${s.fontSize || 14}px`;
        st.fontWeight = s.fontWeight || 400;
        if (s.italic) st.fontStyle = 'italic';
        if (s.lineHeightPx && s.lineHeightUnit !== 'AUTO') st.lineHeight = `${s.lineHeightPx}px`;
        if (s.letterSpacing) st.letterSpacing = `${s.letterSpacing}px`;
        st.textAlign = { LEFT: 'left', CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' }[s.textAlignHorizontal] || 'left';
        st.display = 'flex';
        st.flexDirection = 'column';
        st.justifyContent = { TOP: 'flex-start', CENTER: 'center', BOTTOM: 'flex-end' }[s.textAlignVertical] || 'flex-start';
        st.whiteSpace = s.textAutoResize === 'WIDTH_AND_HEIGHT' ? 'pre' : 'pre-wrap';
        let t = n.characters || '';
        if (s.textCase === 'UPPER') t = t.toUpperCase();
        if (s.textCase === 'LOWER') t = t.toLowerCase();
        const span = document.createElement('span');
        span.textContent = t;
        el.appendChild(span);
      }
      const clips = n.clipsContent ?? (n.type !== 'GROUP');
      if (clips && n.type !== 'TEXT') st.overflow = 'hidden';
      parentEl.appendChild(el);
      const bw = strokes.length && n.type !== 'TEXT' && n.type !== 'LINE' ? (n.strokeWeight ?? 1) : 0;
      for (const c of n.children || []) if (!c.isMask) draw(c, el, b.x + bw, b.y + bw, false);
    }
    // The frame itself: draw its children relative to its origin.
    const bg = background(frame, assets);
    if (bg.length) root.style.backgroundImage = bg.join(',');
    for (const c of frame.children || []) if (!c.isMask) draw(c, root, ox, oy, false);
  }
  window.renderFigma = renderFigma;
})();
