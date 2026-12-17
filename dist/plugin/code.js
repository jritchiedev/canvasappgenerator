"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
  var __objRest = (source, exclude) => {
    var target = {};
    for (var prop in source)
      if (__hasOwnProp.call(source, prop) && exclude.indexOf(prop) < 0)
        target[prop] = source[prop];
    if (source != null && __getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(source)) {
        if (exclude.indexOf(prop) < 0 && __propIsEnum.call(source, prop))
          target[prop] = source[prop];
      }
    return target;
  };

  // src/core/ir.ts
  var emptyAssets = () => ({ nodes: /* @__PURE__ */ new Map(), imageFills: /* @__PURE__ */ new Map() });

  // src/core/classify.ts
  var CONTAINER_TYPES = /* @__PURE__ */ new Set(["FRAME", "GROUP", "COMPONENT", "INSTANCE", "SECTION"]);
  var VECTORISH = /* @__PURE__ */ new Set(["VECTOR", "ELLIPSE", "LINE", "RECTANGLE", "OTHER"]);
  var isContainer = (n) => CONTAINER_TYPES.has(n.type);
  var label = (n) => {
    var _a;
    return `${n.name} ${(_a = n.componentName) != null ? _a : ""}`.toLowerCase();
  };
  var visibleChildren = (n, o) => n.children.filter((c) => o.includeHidden || c.visible);
  function descendants(n) {
    const out = [];
    const walk = (x) => x.children.forEach((c) => {
      if (c.visible) {
        out.push(c);
        walk(c);
      }
    });
    walk(n);
    return out;
  }
  var textDescendants = (n) => descendants(n).filter((d) => d.type === "TEXT");
  var hasPaint = (n, kind) => n.fills.some((p) => p.kind === kind);
  var hasVisibleBox = (n) => n.fills.some((p) => p.kind !== "solid" || p.color.a > 0) || n.strokes.length > 0 && n.strokeWeight > 0;
  function isIconLike(n) {
    if (!isContainer(n)) return false;
    const ds = descendants(n);
    if (ds.length === 0) return false;
    if (ds.some((d) => d.type === "TEXT")) return false;
    const leaves = ds.filter((d) => d.children.length === 0);
    if (!leaves.every((l) => VECTORISH.has(l.type) && !hasPaint(l, "image"))) return false;
    const named = /(^|[\s/_-])(icon|ic|logo|glyph|symbol|avatar-placeholder)([\s/_-]|$)|icon/i.test(label(n));
    const hasVector = leaves.some((l) => l.type === "VECTOR");
    return named || hasVector && Math.max(n.width, n.height) <= 64;
  }
  function matches(n, re) {
    return re.test(n.name) || n.componentName != null && re.test(n.componentName);
  }
  function looksLikeButton(n) {
    const texts = textDescendants(n);
    if (texts.length !== 1) return false;
    if (n.height > 88 || n.height < 16) return false;
    if (matches(n, /\b(button|btn|cta)\b|button/i)) return true;
    const onlyText = visibleChildren(n, { detectComponents: true, includeHidden: false }).every((c) => c.type === "TEXT");
    return onlyText && n.layout != null && hasVisibleBox(n) && Math.max(...n.radii) > 0 && texts[0].text.characters.length <= 30 && !texts[0].text.characters.includes("\n");
  }
  function looksLikeInput(n) {
    const texts = textDescendants(n);
    if (texts.length !== 1 || n.height < 28 || n.height > 64 || n.width < 3 * n.height) return false;
    const stroke = n.strokes.some((p) => p.kind === "solid" && p.color.a > 0) && n.strokeWeight > 0;
    const fill = n.fills.find((p) => p.kind === "solid");
    const light = !fill || fill.kind === "solid" && (fill.color.r + fill.color.g + fill.color.b) / 3 > 230;
    const t = texts[0].text;
    const c = t.style.color;
    const lum = c ? (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255 : 0;
    const placeholder = lum > 0.45 && lum < 0.85;
    return stroke && light && t.alignH === "LEFT" && placeholder && !t.characters.includes("\n");
  }
  function classify(n, o) {
    if (!o.includeHidden && !n.visible) return "skip";
    if (n.width <= 0 && n.height <= 0) return "skip";
    if (n.type === "TEXT") {
      const t = n.text;
      const distinct = new Set(t.segments.map((s) => styleKey(s.style)));
      return distinct.size > 1 ? "richtext" : "label";
    }
    const rotated = Math.abs(n.rotation) > 0.5 && Math.abs(Math.abs(n.rotation) - 180) > 0.5;
    if (n.type === "VECTOR" || n.type === "OTHER") return "vector";
    if (n.type === "LINE") return rotated && Math.abs(Math.abs(n.rotation) - 90) > 0.5 ? "vector" : "line";
    if (n.type === "ELLIPSE") {
      const circle = Math.abs(n.width - n.height) < 0.5;
      const plain = n.fills.every((p) => p.kind === "solid");
      return circle && plain && !n.strokeDashed ? "shape" : "vector";
    }
    if (n.type === "RECTANGLE") {
      if (rotated) return "vector";
      if (hasPaint(n, "image")) return "image";
      if (hasPaint(n, "gradient")) return "vector";
      return "shape";
    }
    if (rotated || n.blurred || n.children.some((c) => c.isMask)) return "vector";
    if (isIconLike(n)) return "vector";
    if (o.detectComponents) {
      const texts = textDescendants(n);
      if (matches(n, /date ?picker|datepicker|calendar input/i) && n.height <= 72) return "datepicker";
      if (matches(n, /dropdown|drop-down|select(or)?\b|combo ?box/i) && n.height <= 72 && texts.length <= 2) return "dropdown";
      if (matches(n, /toggle|switch/i) && n.height <= 48 && n.width <= 300) return "toggle";
      if (matches(n, /check ?box/i) && n.height <= 48) return "checkbox";
      if (matches(n, /input|text ?field|textbox|text box|^search$|search ?(bar|box|field|input)|email field|password/i) && n.height <= 72 && texts.length <= 2)
        return "input";
      if (looksLikeInput(n)) return "input";
      if (looksLikeButton(n)) return "button";
    }
    if (hasPaint(n, "image") && n.children.length === 0) return "image";
    return "container";
  }
  function styleKey(s) {
    return JSON.stringify([s.fontFamily, s.fontWeight, s.fontSize, s.italic, s.underline, s.strike, s.color]);
  }
  function signature(n) {
    var _a;
    const kids = n.children.filter((c) => c.visible).map(signature).join(",");
    return `${n.type}:${(_a = n.componentName) != null ? _a : ""}:${Math.round(n.width)}x${Math.round(n.height)}[${kids}]`;
  }
  function findRepeatRun(n, o) {
    if (!n.layout || n.layout.wrap) return null;
    const kids = visibleChildren(n, o);
    if (kids.length < 3 || kids.some((k) => k.child.absolute)) return null;
    let best = null;
    let i = 0;
    while (i < kids.length) {
      const sig = signature(kids[i]);
      let j = i + 1;
      while (j < kids.length && signature(kids[j]) === sig) j++;
      const len = j - i;
      const interesting = isContainer(kids[i]) && textDescendants(kids[i]).length > 0;
      if (len >= 3 && interesting && (!best || len > best.end - best.start)) best = { start: i, end: j };
      i = j;
    }
    return best;
  }

  // src/core/assets.ts
  function planAssets(root, o) {
    const svg = /* @__PURE__ */ new Set();
    const refs = /* @__PURE__ */ new Set();
    const walk = (n, isRoot) => {
      const role = isRoot ? "container" : classify(n, o);
      if (role === "skip") return;
      if (role === "vector") {
        svg.add(n.id);
        return;
      }
      for (const p of n.fills) if (p.kind === "image") refs.add(p.ref);
      n.children.forEach((c) => walk(c, false));
    };
    walk(root, true);
    return { svgNodes: [...svg], imageRefs: [...refs] };
  }
  function toBase64(bytes) {
    const B = globalThis.Buffer;
    if (B) return B.from(bytes).toString("base64");
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "";
    let i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      const n = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
      out += chars[n >> 18 & 63] + chars[n >> 12 & 63] + chars[n >> 6 & 63] + chars[n & 63];
    }
    const rem = bytes.length - i;
    if (rem === 1) {
      const n = bytes[i] << 16;
      out += chars[n >> 18 & 63] + chars[n >> 12 & 63] + "==";
    } else if (rem === 2) {
      const n = bytes[i] << 16 | bytes[i + 1] << 8;
      out += chars[n >> 18 & 63] + chars[n >> 12 & 63] + chars[n >> 6 & 63] + "=";
    }
    return out;
  }
  function sniffMime(bytes) {
    if (bytes[0] === 137 && bytes[1] === 80) return "image/png";
    if (bytes[0] === 255 && bytes[1] === 216) return "image/jpeg";
    if (bytes[0] === 71 && bytes[1] === 73) return "image/gif";
    if (bytes[0] === 82 && bytes[1] === 73) return "image/webp";
    if (bytes[0] === 60) return "image/svg+xml";
    return "image/png";
  }
  var dataUri = (bytes, mime = sniffMime(bytes)) => `data:${mime};base64,${toBase64(bytes)}`;

  // src/core/databind.ts
  var PART = String.raw`[A-Za-z_][A-Za-z0-9_ ]*?`;
  var REF = new RegExp(String.raw`\{\s*(${PART})\s*(?:\.\s*(${PART})\s*)?\}`);
  function parseDataName(name) {
    var _a;
    if (!name) return null;
    const m = name.match(REF);
    if (!m) return null;
    return { source: m[1].trim(), field: ((_a = m[2]) == null ? void 0 : _a.trim()) || null };
  }
  function stripDataName(name) {
    return name.replace(new RegExp(REF.source, "g"), " ").replace(/\s+/g, " ").trim();
  }
  function fxIdent(s) {
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
  }
  var fxComment = (s) => `/* ${s.replace(/\*\//g, "* /")} */`;

  // src/core/a11y.ts
  var FOCUS_COLOR = "RGBA(0, 120, 212, 1)";
  var GENERIC = /^(frame|group|rectangle|ellipse|vector|line|text|container|component|instance|union|subtract|intersect|exclude|polygon|star|image|auto layout|section|layer|shape|icon|ic|button|btn|mask)\s*\d*$/i;
  var fxStr = (s) => `"${s.replace(/"/g, '""')}"`;
  function humanize(name) {
    var _a;
    if (!name) return "";
    const parts = stripDataName(name).split("/").map((p) => p.replace(/\b\w+\s*=\s*[^,]+,?/g, "").trim()).map((p) => p.replace(/^(ic|icon|img|image|btn|button)[\s_-]+/i, "").replace(/[_-]+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s+/g, " ")).filter((p) => p && !GENERIC.test(p));
    const last = (_a = parts[parts.length - 1]) != null ? _a : "";
    if (!last) return "";
    const s = last.replace(/([a-z])([A-Z])/g, "$1 $2");
    return s[0].toUpperCase() + s.slice(1).toLowerCase();
  }
  function firstText(n) {
    const walk = (x) => {
      var _a, _b;
      if (!x.visible) return "";
      if (x.type === "TEXT") return (_b = (_a = x.text) == null ? void 0 : _a.characters.replace(/\s+/g, " ").trim()) != null ? _b : "";
      for (const c of x.children) {
        const t = walk(c);
        if (t) return t;
      }
      return "";
    };
    return walk(n).slice(0, 80);
  }
  function labelFor(n, prefer = "name") {
    var _a, _b;
    if (!n) return "";
    if ((_a = n.description) == null ? void 0 : _a.trim()) return n.description.trim().split("\n")[0].slice(0, 120);
    const ref = parseDataName(n.name);
    const text = firstText(n);
    const name = humanize(n.name) || (ref ? humanize((_b = ref.field) != null ? _b : ref.source) : "") || humanize(n.componentName);
    return prefer === "text" ? text || name : name || text;
  }
  var isType = (c, t) => c.control.startsWith(t + "@");
  var num = (s) => s != null && /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  function focusRing(p) {
    const t = p.FocusedBorderThickness;
    const n = num(t);
    if (t == null || n != null) p.FocusedBorderThickness = String(Math.max(2, n != null ? n : 0));
    else p.FocusedBorderThickness = `Max(2, ${t})`;
    p.FocusedBorderColor = FOCUS_COLOR;
  }
  function applyAccessibility(controls, nodeOf) {
    const visit = (c, inGallery) => {
      var _a;
      const n = nodeOf.get(c.name);
      const p = c.props;
      const clickable = p.OnSelect != null;
      if (isType(c, "Classic/Button")) {
        if (p.Text === '""') {
          const words2 = labelFor(n, "text") || "Button";
          p.Text = fxStr(words2);
          p.Color = p.HoverColor = p.PressedColor = p.DisabledColor = "RGBA(0, 0, 0, 0)";
          p.Size = "1";
        }
        focusRing(p);
        p.TabIndex = "0";
      } else if (isType(c, "Classic/TextInput")) {
        const words2 = labelFor(n);
        p.AccessibleLabel = words2 ? fxStr(words2) : p.HintText ? "Self.HintText" : '"Text input"';
        focusRing(p);
      } else if (isType(c, "Classic/DropDown") || isType(c, "Classic/DatePicker") || isType(c, "Classic/Toggle")) {
        p.AccessibleLabel = fxStr(labelFor(n, "text") || (isType(c, "Classic/Toggle") ? "Switch" : isType(c, "Classic/DatePicker") ? "Date" : "Choose an option"));
        p.TabIndex = "0";
        (_a = p.FocusedBorderThickness) != null ? _a : p.FocusedBorderThickness = "2";
      } else if (isType(c, "Classic/CheckBox")) {
        if (p.Text === '""') p.Text = fxStr(labelFor(n, "text") || "Check box");
        p.TabIndex = "0";
      } else if (isType(c, "Gallery")) {
        const ref = parseDataName(n == null ? void 0 : n.name);
        p.AccessibleLabel = fxStr(labelFor(n) || (ref ? humanize(ref.source) : "") || "List");
      } else if (isType(c, "Image")) {
        const words2 = labelFor(n);
        if (clickable) {
          p.AccessibleLabel = fxStr(words2 || "Image button");
          p.TabIndex = "0";
          focusRing(p);
        } else p.AccessibleLabel = words2 && !inGallery ? fxStr(words2) : '""';
      } else if (isType(c, "Label") || isType(c, "Rectangle")) {
        if (clickable) {
          p.TabIndex = "0";
          focusRing(p);
          if (isType(c, "Rectangle")) p.AccessibleLabel = fxStr(labelFor(n) || "Button");
        }
      }
      const g = inGallery || isType(c, "Gallery");
      c.children.forEach((k) => visit(k, g));
    };
    controls.forEach((c) => visit(c, false));
  }
  var lin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  var luminance = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  function contrastRatio(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }
  var over = (c, alpha, bg) => ({
    r: c.r * alpha + bg.r * (1 - alpha),
    g: c.g * alpha + bg.g * (1 - alpha),
    b: c.b * alpha + bg.b * (1 - alpha),
    a: 1
  });
  function paint(n, behind, op) {
    const top = n.fills[n.fills.length - 1];
    if (!top) return "same";
    if (top.kind !== "solid") return null;
    if (!behind) return top.color.a * op >= 0.99 ? __spreadProps(__spreadValues({}, top.color), { a: 1 }) : null;
    return over(top.color, top.color.a * op, behind);
  }
  function contrastIssues(root, skip) {
    const out = [];
    const white = { r: 255, g: 255, b: 255, a: 1 };
    const walk = (n, behind, op) => {
      if (!n.visible || (skip == null ? void 0 : skip(n))) return;
      const o = op * n.opacity;
      if (n.type === "TEXT" && n.text) {
        const st = n.text.style;
        const col2 = st.color;
        if (!behind || !col2 || col2.a * o < 0.05) return;
        const fg = over(col2, col2.a * o, behind);
        const large = st.fontSize >= 24 || st.fontSize >= 18.66 && st.fontWeight >= 700;
        const needed = large ? 3 : 4.5;
        const ratio = contrastRatio(fg, behind);
        if (ratio < needed - 0.01) out.push({ node: n, ratio: Math.round(ratio * 100) / 100, needed });
        return;
      }
      const p = paint(n, behind, o);
      const mine = p === "same" ? behind : p;
      const kids = n.children;
      kids.forEach((k, i) => {
        let bg = mine;
        for (let j = 0; j < i; j++) {
          const s = kids[j];
          if (!s.visible || s.type === "TEXT") continue;
          if (n.layout && !s.child.absolute) continue;
          const covers = s.x <= k.x + 0.5 && s.y <= k.y + 0.5 && s.x + s.width >= k.x + k.width - 0.5 && s.y + s.height >= k.y + k.height - 0.5;
          if (!covers) continue;
          const sp = paint(s, bg, o * s.opacity);
          if (sp !== "same") bg = sp;
        }
        walk(k, bg, o);
      });
    };
    walk(root, white, 1);
    return out;
  }

  // src/core/convert.ts
  var defaultOptions = {
    output: "container",
    fontScale: 0.75,
    detectComponents: true,
    detectGalleries: true,
    preserveAutoLayout: true,
    includeHidden: false,
    imageMode: "inline",
    responsive: "smart",
    mergeBreakpoints: true
  };
  function screenNameFor(frameName) {
    let n = frameName.normalize("NFKD").replace(/[^A-Za-z0-9 _/-]/g, "").split(/[\s_/-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 40);
    if (!n) n = "Untitled";
    if (/^[0-9]/.test(n)) n = "S" + n;
    return /screen$/i.test(n) ? n : n + "Screen";
  }
  function planScreenNames(frames, taken = /* @__PURE__ */ new Set()) {
    var _a, _b;
    const out = /* @__PURE__ */ new Map();
    const counts = /* @__PURE__ */ new Map();
    for (const f of frames) {
      const k = screenNameFor(f.name).toLowerCase();
      counts.set(k, ((_a = counts.get(k)) != null ? _a : 0) + 1);
    }
    const used = new Set(taken);
    for (const f of frames) {
      let n = screenNameFor(f.name);
      if (((_b = counts.get(n.toLowerCase())) != null ? _b : 0) > 1 || used.has(n.toLowerCase())) {
        if (f.context) n = screenNameFor(`${f.context} ${f.name}`);
      }
      let u = n;
      for (let i = 2; used.has(u.toLowerCase()); i++) u = n.replace(/Screen$/, "") + i + "Screen";
      used.add(u.toLowerCase());
      out.set(f.id, u);
    }
    return out;
  }
  var CONTROL = {
    container: "GroupContainer@1.5.0",
    label: "Label@2.5.1",
    html: "HtmlViewer@2.1.0",
    button: "Classic/Button@2.2.0",
    input: "Classic/TextInput@2.3.2",
    rect: "Rectangle@2.3.0",
    image: "Image@2.2.3",
    gallery: "Gallery@2.15.0",
    dropdown: "Classic/DropDown@2.3.1",
    toggle: "Classic/Toggle@2.1.0",
    checkbox: "Classic/CheckBox@2.1.0",
    datepicker: "Classic/DatePicker@2.5.0"
  };
  var num2 = (v) => {
    const r = Math.round(v * 100) / 100;
    return Object.is(r, -0) ? "0" : String(r);
  };
  function rgba(c, opacity = 1) {
    if (!c) return "RGBA(0, 0, 0, 0)";
    const a = Math.round(c.a * opacity * 1e3) / 1e3;
    return `RGBA(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
  }
  var fxString = (s) => {
    const parts = s.split("\n").map((p) => `"${p.replace(/"/g, '""')}"`);
    return parts.join(" & Char(10) & ");
  };
  var KNOWN_FONTS = {
    "open sans": "Font.'Open Sans'",
    "segoe ui": "Font.'Segoe UI'",
    arial: "Font.Arial",
    georgia: "Font.Georgia",
    verdana: "Font.Verdana",
    lato: "Font.Lato",
    "courier new": "Font.'Courier New'",
    "dancing script": "Font.'Dancing Script'",
    "gill sans mt": "Font.'Gill Sans MT'",
    "lucida console": "Font.'Lucida Console'",
    "lucida sans unicode": "Font.'Lucida Sans Unicode'",
    "trebuchet ms": "Font.'Trebuchet MS'",
    "times new roman": "Font.'Times New Roman'"
  };
  function fontWeight(w) {
    if (w >= 700) return "FontWeight.Bold";
    if (w >= 600) return "FontWeight.Semibold";
    if (w <= 300) return "FontWeight.Lighter";
    return "FontWeight.Normal";
  }
  function applyCase(s, c) {
    if (c === "UPPER") return s.toUpperCase();
    if (c === "LOWER") return s.toLowerCase();
    if (c === "TITLE") return s.replace(/\b\w/g, (m) => m.toUpperCase());
    return s;
  }
  var escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;").replace(/"/g, "&quot;");
  var cssColor = (c, op) => c ? `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${Math.round(c.a * op * 1e3) / 1e3})` : "inherit";
  var GENERIC2 = /^(frame|group|rectangle|ellipse|vector|line|text|container|component|instance|union|subtract|intersect|exclude|polygon|star|image|auto layout|section)\s*\d*$/i;
  var Converter = class {
    constructor(assets, o, usedNames, mediaPool) {
      this.assets = assets;
      this.o = o;
      this.mediaPool = mediaPool;
      this.sources = {};
      this.warnings = /* @__PURE__ */ new Set();
      this.issues = /* @__PURE__ */ new Map();
      this.stats = {};
      this.media = /* @__PURE__ */ new Map();
      // data URI -> media file
      /** Control name -> the layer it was made from, for accessibility labels. */
      this.nodeOf = /* @__PURE__ */ new Map();
      this.data = [];
      this.navTargets = /* @__PURE__ */ new Set();
      this.names = usedNames != null ? usedNames : /* @__PURE__ */ new Set();
      if (mediaPool) this.media = mediaPool;
    }
    /** Name of the App.Formulas entry bound to a node property, if any. */
    v(n, slot) {
      var _a, _b, _c;
      const id = (_a = n.vars) == null ? void 0 : _a[slot];
      if (!id) return void 0;
      return (_c = (_b = this.o.variables) == null ? void 0 : _b.byId.get(id)) == null ? void 0 : _c.name;
    }
    /** Power Fx for a picture: a data URI string, or a media name when exporting files for Media. */
    img(src, label2) {
      if (this.o.imageMode !== "media") return `"${src}"`;
      let m = this.media.get(src);
      if (!m) {
        const name = this.makeName("asset", null, label2);
        const ext = src.startsWith("data:image/svg") ? "svg" : src.startsWith("data:image/jpeg") ? "jpg" : src.startsWith("data:image/gif") ? "gif" : "png";
        m = { name, fileName: `${name}.${ext}`, dataUri: src };
        this.media.set(src, m);
      }
      return m.name;
    }
    onSelect(n) {
      var _a, _b, _c, _d, _e;
      const parts = [];
      for (const r of (_a = n.reactions) != null ? _a : []) {
        if (r.kind === "back") parts.push("Back()");
        else if (r.kind === "url") parts.push(`Launch(${fxString(r.url)})`);
        else if (r.kind === "navigate") {
          if (!r.targetName && !((_b = this.o.screenNames) == null ? void 0 : _b.has(r.targetId))) {
            this.warn(`"${n.name}": its prototype link points at a frame that was not found; the click does nothing.`, n, "Link it to a frame in this file, or remove the interaction.");
            continue;
          }
          const target = (_e = (_c = this.o.screenNames) == null ? void 0 : _c.get(r.targetId)) != null ? _e : screenNameFor((_d = r.targetName) != null ? _d : "");
          parts.push(`Navigate(${target}, ScreenTransition.None)`);
          this.navTargets.add(target);
        } else this.warn(`"${n.name}": prototype overlays are not converted; add the popup logic in Power Apps.`, n, "Build the popup as a frame on the screen; show it with a variable in Power Apps.");
      }
      return parts.length ? parts.join("; ") : null;
    }
    /** A {Source.Field} layer outside a list: keep the sample value, note the field it should show. */
    loneData(c, ref) {
      var _a;
      const target = c.control === CONTROL.container && c.name.startsWith("grp") && c.children[0] ? c.children[0] : c;
      const prop = {
        [CONTROL.label]: "Text",
        [CONTROL.button]: "Text",
        [CONTROL.input]: "Default",
        [CONTROL.dropdown]: "Items",
        [CONTROL.image]: "Image",
        [CONTROL.toggle]: "Default",
        [CONTROL.checkbox]: "Default",
        [CONTROL.datepicker]: "DefaultDate",
        [CONTROL.html]: "HtmlText"
      }[target.control];
      if (!prop) return;
      const path = ref.field ? `${ref.source}.${ref.field}` : ref.source;
      if (target.props[prop] != null) target.props[prop] = `${target.props[prop]} ${fxComment(`Data: ${path}`)}`;
      this.data.push({
        control: target.name,
        property: prop,
        source: ref.source,
        field: ref.field,
        todo: `Show the ${ref.field} field of the ${ref.source} record this screen is about, for example Gallery.Selected.${fxIdent((_a = ref.field) != null ? _a : "")}.`
      });
    }
    warn(msg, n, fix, severity = "warning") {
      var _a;
      this.warnings.add(msg);
      const key = msg + "\0" + ((_a = n == null ? void 0 : n.id) != null ? _a : "");
      if (!this.issues.has(key)) this.issues.set(key, { message: msg, fix, severity, nodeId: n == null ? void 0 : n.id, nodeName: n == null ? void 0 : n.name });
    }
    /** Effects and blending that Power Apps cannot draw. */
    effectWarnings(n, role) {
      if (n.innerShadow) this.warn(`"${n.name}": inner shadows are not supported and were dropped.`, n, "Remove the inner shadow, or use a border instead.");
      if (n.blendMode && !["NORMAL", "PASS_THROUGH"].includes(n.blendMode))
        this.warn(`"${n.name}": blend mode ${n.blendMode.toLowerCase().replace(/_/g, " ")} is not supported; the layer shows with normal blending.`, n, "Set the blend mode to Normal, or flatten the layer into an image.");
      if (n.blurred) {
        if (role === "vector") this.warn(`"${n.name}": the blur is kept by exporting the layer as a picture, so its contents cannot be edited in Power Apps.`, n, "Remove the blur to get editable controls.", "info");
        else this.warn(`"${n.name}": blur effects are not supported and were dropped.`, n, "Remove the blur, or flatten the layer into an image.");
      }
    }
    count(kind) {
      var _a;
      this.stats[kind] = ((_a = this.stats[kind]) != null ? _a : 0) + 1;
    }
    makeName(prefix, n, fallback = "") {
      const ref = n ? parseDataName(n.name) : null;
      const src = n && ref ? __spreadProps(__spreadValues({}, n), { name: stripDataName(n.name) || ref.field || ref.source }) : n;
      const name = controlName(prefix, src, fallback);
      let out = name;
      for (let i = 2; this.names.has(out.toLowerCase()); i++) out = `${name}${i}`;
      this.names.add(out.toLowerCase());
      if (n) this.nodeOf.set(out, n);
      if (n) this.sources[out] = n.id;
      return out;
    }
    // ----- entry point -----
    convertFrame(root) {
      var _a, _b;
      const kind = this.o.output;
      const op = root.opacity;
      let name;
      let controls;
      const screenProps = {};
      if (kind === "screen") {
        name = this.o.name ? screenNameFor(this.o.name) : (_b = (_a = this.o.screenNames) == null ? void 0 : _a.get(root.id)) != null ? _b : screenNameFor(root.name);
        this.names.add(name.toLowerCase());
        const fill = this.solidFill(root, op);
        screenProps.Fill = fill != null ? fill : "RGBA(255, 255, 255, 1)";
        if (root.layout && this.o.preserveAutoLayout) {
          const c = this.container(root, { kind: "root" }, op, /* @__PURE__ */ new Map());
          c.props.Width = "Parent.Width";
          c.props.Height = "Parent.Height";
          controls = [c];
        } else {
          controls = this.children(root, null, op, /* @__PURE__ */ new Map());
          const bg = this.backgroundImage(root, op);
          if (bg) controls.unshift(bg);
        }
      } else {
        const c = this.container(root, { kind: "root" }, op, /* @__PURE__ */ new Map(), this.o.name);
        name = c.name;
        controls = [c];
      }
      if (this.o.accessibility !== false) {
        applyAccessibility(controls, this.nodeOf);
        for (const i of contrastIssues(root, (n) => n !== root && classify(n, this.o) === "input"))
          this.warn(`Accessibility: "${i.node.name}" text has ${i.ratio}:1 contrast with its background; WCAG AA needs ${i.needed}:1.`, i.node, "Darken the text or lighten its background (or the reverse) until the contrast passes.");
      }
      const missing = [...this.navTargets].filter((t) => {
        var _a2, _b2;
        return t !== name && ![...(_b2 = (_a2 = this.o.screenNames) == null ? void 0 : _a2.values()) != null ? _b2 : []].includes(t);
      }).map((t) => `Clicks navigate to ${t}; convert and paste that frame too (or rename an existing screen to ${t}).`);
      return {
        kind,
        name,
        width: root.width,
        height: root.height,
        screenProps,
        controls,
        warnings: [...this.warnings, ...missing],
        issues: [...this.issues.values(), ...missing.map((m) => ({ message: m, fix: "Select that frame too and convert them together.", severity: "warning" }))],
        stats: this.stats,
        media: [...this.media.values()],
        data: this.data,
        sources: this.sources
      };
    }
    // ----- generic node dispatch -----
    node(n, place, op, bind) {
      const c = this.nodeInner(n, place, op, bind);
      if (!c) return c;
      const ref = parseDataName(n.name);
      if ((ref == null ? void 0 : ref.field) && bind.size === 0) this.loneData(c, ref);
      const vis = this.v(n, "visible");
      if (vis) c.props.Visible = vis;
      const action = this.onSelect(n);
      if (!action) return c;
      const SELECTABLE = [CONTROL.button, CONTROL.label, CONTROL.image, CONTROL.rect];
      if (SELECTABLE.includes(c.control)) {
        c.props.OnSelect = action;
        return c;
      }
      const last = c.children[c.children.length - 1];
      if (c.control === CONTROL.container && (last == null ? void 0 : last.control) === CONTROL.button && last.props.Text === '""') {
        last.props.OnSelect = action;
        return c;
      }
      if (c.control !== CONTROL.input) {
        const overlay = this.overlayButton(n, c);
        overlay.props.OnSelect = action;
        const vis2 = c.props.Visible;
        const w = this.wrap(n, place, [this.reposition(c), overlay]);
        if (vis2) w.props.Visible = vis2;
        return w;
      }
      this.warn(`"${n.name}": a click action on this kind of control was not added.`, n, "Put the interaction on the frame around this layer instead.");
      return c;
    }
    nodeInner(n, place, op, bind) {
      const role = classify(n, this.o);
      if (role !== "skip") this.effectWarnings(n, role);
      const eff = op * n.opacity;
      switch (role) {
        case "skip":
          return null;
        case "label":
          return this.label(n, place, eff, bind);
        case "richtext":
          return this.richText(n, place, eff, bind);
        case "shape":
          return this.shape(n, place, eff, bind);
        case "line":
          return this.line(n, place, eff);
        case "image":
          return this.imageFill(n, place, eff, bind);
        case "vector":
          return this.vector(n, place, eff, bind);
        case "button":
          return this.button(n, place, eff, bind);
        case "input":
          return this.input(n, place, eff, bind);
        case "dropdown":
        case "toggle":
        case "checkbox":
        case "datepicker":
          return this.formControl(role, n, place, eff, bind);
        default:
          return this.container(n, place, eff, bind);
      }
    }
    children(n, layout, op, bind) {
      const kids = n.children.filter((c) => this.o.includeHidden || c.visible);
      const out = [];
      const listRef = parseDataName(n.name);
      const named = !!listRef && !listRef.field && bind.size === 0;
      let run = layout && (this.o.detectGalleries || named) && bind.size === 0 ? findRepeatRun(n, this.o) : null;
      if (!run && named && layout && !layout.wrap && !kids.some((k) => k.child.absolute)) run = dataRun(kids);
      if (named && !run) this.warn(`"${n.name}": a {Source} list needs auto layout and at least one row frame to become a gallery.`, n, "Turn on auto layout for the list and keep each row as its own frame.");
      for (let i = 0; i < kids.length; i++) {
        if (run && i === run.start) {
          out.push(this.gallery(n, kids.slice(run.start, run.end), op));
          i = run.end - 1;
          continue;
        }
        const k = slackForHugText(kids, i, layout);
        const k2 = layout ? this.smartAutoChild(n, kids, k, layout) : k;
        const place = layout ? { kind: "auto", parent: layout } : { kind: "manual", x: k.x, y: k.y, pw: n.width, ph: n.height };
        const c = this.node(k2, place, op, bind);
        if (c) out.push(c);
      }
      return out;
    }
    // ----- placement and shared styling -----
    place(p, n, place) {
      p.Width = num2(n.width);
      p.Height = num2(n.height);
      if (place.kind === "manual") {
        [p.X, p.Width] = this.axis(n, "h", place.x, n.width, place.pw);
        [p.Y, p.Height] = this.axis(n, "v", place.y, n.height, place.ph);
      } else if (place.kind === "root") {
        p.X = "0";
        p.Y = "0";
        if (this.responsive && isScreenLike(n)) {
          p.Width = "Parent.Width";
          p.Height = "Parent.Height";
        }
      } else {
        p.LayoutMinWidth = "0";
        p.LayoutMinHeight = "0";
        p.FillPortions = n.child.grow > 0 ? num2(n.child.grow) : "0";
        p.AlignInContainer = n.child.stretch ? "AlignInContainer.Stretch" : "AlignInContainer.SetByContainer";
      }
    }
    get responsive() {
      var _a;
      return ((_a = this.o.responsive) != null ? _a : "smart") !== "off";
    }
    /** Position and size along one axis as Power Fx, following the layer's constraint. */
    axis(n, dir, pos, size, parent) {
      var _a, _b, _c, _d, _e;
      if (!this.responsive || parent == null) return [num2(pos), num2(size)];
      let c = dir === "h" ? (_b = (_a = n.constraints) == null ? void 0 : _a.h) != null ? _b : "MIN" : (_d = (_c = n.constraints) == null ? void 0 : _c.v) != null ? _d : "MIN";
      if (c === "MIN" && ((_e = this.o.responsive) != null ? _e : "smart") === "smart") c = guessConstraint(dir, pos, size, parent);
      const P = dir === "h" ? "Parent.Width" : "Parent.Height";
      const minus = (v) => Math.abs(v) < 0.5 ? P : v < 0 ? `${P} + ${num2(-v)}` : `${P} - ${num2(v)}`;
      switch (c) {
        case "MAX":
          return [minus(parent - pos), num2(size)];
        case "CENTER": {
          const d = pos - (parent - size) / 2;
          const off = Math.abs(d) < 0.5 ? "" : d < 0 ? ` - ${num2(-d)}` : ` + ${num2(d)}`;
          return [`(${P} - ${num2(size)}) / 2${off}`, num2(size)];
        }
        case "STRETCH":
          return [num2(pos), minus(parent - size)];
        case "SCALE": {
          const r = (v) => String(Math.round(v / parent * 1e4) / 1e4);
          return [pos ? `${P} * ${r(pos)}` : "0", `${P} * ${r(size)}`];
        }
        default:
          return [num2(pos), num2(size)];
      }
    }
    /** In 'smart' mode, makes auto layout children that fill the parent's width in the design fill it on any device. */
    smartAutoChild(parent, kids, k, layout) {
      var _a;
      if (((_a = this.o.responsive) != null ? _a : "smart") !== "smart" || k.child.absolute) return k;
      const pad2 = layout.padding;
      const innerW = parent.width - pad2.left - pad2.right;
      const innerH = parent.height - pad2.top - pad2.bottom;
      const hug = !!k.text && k.text.autoResize === "WIDTH_AND_HEIGHT";
      let child = k.child;
      if (layout.mode === "VERTICAL" && !child.stretch && !hug && Math.abs(k.width - innerW) <= 1) child = __spreadProps(__spreadValues({}, child), { stretch: true });
      if (layout.mode === "HORIZONTAL" && !layout.wrap && child.grow === 0 && layout.primary !== "SPACE_BETWEEN") {
        const flow = kids.filter((c) => !c.child.absolute);
        const total = flow.reduce((s, c) => s + c.width, 0) + layout.gap * (flow.length - 1);
        const equal = flow.length > 1 && flow.every((c) => Math.abs(c.width - flow[0].width) <= 1 && !c.text && c.child.grow === 0);
        if (equal && Math.abs(total - innerW) <= 2) child = __spreadProps(__spreadValues({}, child), { grow: 1 });
      }
      return child === k.child ? k : __spreadProps(__spreadValues({}, k), { child });
    }
    /** The frame's solid fill as Power Fx, if it has one. */
    solidFillOf(n) {
      return this.solidFill(n, n.opacity);
    }
    solidFill(n, op) {
      var _a;
      const bound = this.v(n, "fill");
      if (bound) return bound;
      const fills = n.fills;
      if (fills.length === 0) return null;
      if (fills.length > 1) this.warn(`"${n.name}": several fills are stacked; only the top one was kept.`, n, "Merge the fills into one color, or move the extra fill onto its own layer.");
      const top = fills[fills.length - 1];
      if (top.kind === "solid") return rgba(top.color, op);
      if (top.kind === "gradient") {
        this.warn(`"${n.name}": gradient fill on a container was approximated with its first color.`, n, "Use a solid fill, or put the gradient on a rectangle inside the frame (it is exported as a picture).");
        return rgba((_a = top.stops[0]) == null ? void 0 : _a.color, op);
      }
      return null;
    }
    border(p, n, op) {
      var _a, _b;
      const s = n.strokes.find((x) => x.kind === "solid");
      if (s && n.strokeWeight > 0) {
        p.BorderColor = (_a = this.v(n, "stroke")) != null ? _a : rgba(s.color, op);
        p.BorderThickness = (_b = this.v(n, "strokeWeight")) != null ? _b : num2(n.strokeWeight);
        p.BorderStyle = n.strokeDashed ? "BorderStyle.Dashed" : "BorderStyle.Solid";
      } else {
        p.BorderThickness = "0";
        p.BorderStyle = "BorderStyle.None";
      }
    }
    radius(p, n) {
      var _a, _b, _c, _d;
      const max = Math.min(n.width, n.height) / 2;
      const [tl, tr, br, bl] = n.radii.map((r) => Math.min(r, max));
      p.RadiusTopLeft = (_a = this.v(n, "radiusTL")) != null ? _a : num2(tl);
      p.RadiusTopRight = (_b = this.v(n, "radiusTR")) != null ? _b : num2(tr);
      p.RadiusBottomRight = (_c = this.v(n, "radiusBR")) != null ? _c : num2(br);
      p.RadiusBottomLeft = (_d = this.v(n, "radiusBL")) != null ? _d : num2(bl);
    }
    shadow(p, n) {
      if (!n.shadow) {
        p.DropShadow = "DropShadow.None";
        return;
      }
      p.DropShadow = shadowPreset(n.shadow.radius, n.shadow.color.a);
      this.warn(`"${n.name}": drop shadows map to the nearest of Power Apps' fixed shadow presets.`, n, "Nothing to do; check the shadow strength in Studio.", "info");
    }
    textProps(p, s, op, n) {
      var _a;
      const fam = s.fontFamily.toLowerCase();
      const famVar = n && this.v(n, "fontFamily");
      if (famVar) p.Font = famVar;
      else if (KNOWN_FONTS[fam]) p.Font = KNOWN_FONTS[fam];
      else {
        p.Font = fxString(s.fontFamily);
        this.warn(`Font "${s.fontFamily}" is not built into Power Apps; it shows only where the font is installed.`, n, "Use a built-in font such as Segoe UI, Open Sans, Lato or Arial.");
      }
      p.FontWeight = fontWeight(s.fontWeight);
      const sizeVar = n && this.v(n, "fontSize");
      p.Size = sizeVar ? `${sizeVar} * ${this.o.fontScale}` : num2(s.fontSize * this.o.fontScale);
      p.Color = (_a = n && this.v(n, "textColor")) != null ? _a : rgba(s.color, op);
      if (s.italic) p.Italic = "true";
      if (s.underline) p.Underline = "true";
      if (s.strike) p.Strikethrough = "true";
      if (s.letterSpacing && Math.abs(s.letterSpacing) > 0.2) this.warn("Letter spacing is not supported in Power Apps and was dropped.", n, "Set letter spacing to 0 to see the real look.");
    }
    zeroPadding(p) {
      p.PaddingTop = "0";
      p.PaddingBottom = "0";
      p.PaddingLeft = "0";
      p.PaddingRight = "0";
    }
    // ----- controls -----
    label(n, place, op, bind) {
      var _a, _b;
      this.count("label");
      const t = n.text;
      const p = {};
      this.place(p, n, place);
      p.Text = (_b = (_a = bind.get(n.id)) != null ? _a : this.v(n, "characters")) != null ? _b : fxString(applyCase(t.characters, t.style.textCase));
      this.textProps(p, t.style, op, n);
      p.Align = { LEFT: "Align.Left", CENTER: "Align.Center", RIGHT: "Align.Right", JUSTIFIED: "Align.Justify" }[t.alignH];
      p.VerticalAlign = { TOP: "VerticalAlign.Top", CENTER: "VerticalAlign.Middle", BOTTOM: "VerticalAlign.Bottom" }[t.alignV];
      if (t.style.lineHeightPx) p.LineHeight = num2(t.style.lineHeightPx / t.style.fontSize);
      if (t.autoResize === "WIDTH_AND_HEIGHT" || t.autoResize === "TRUNCATE") p.Wrap = "false";
      const line = t.style.lineHeightPx || t.style.fontSize * 1.25;
      if (this.o.responsive !== "off" && n.height < line * 1.6 && !t.characters.includes("\n")) p.Wrap = "false";
      this.zeroPadding(p);
      return { name: this.makeName("lbl", n, "Text"), control: CONTROL.label, props: p, children: [] };
    }
    richText(n, place, op, bind) {
      var _a;
      this.count("richtext");
      const t = n.text;
      const p = {};
      this.place(p, n, place);
      const lh = t.style.lineHeightPx ? `line-height:${num2(t.style.lineHeightPx)}px;` : "";
      const spans = t.segments.map((s) => {
        const st = s.style;
        const deco = [st.underline && "underline", st.strike && "line-through"].filter(Boolean).join(" ");
        const css = `font-family:${cssFontStack(st.fontFamily)};font-size:${num2(st.fontSize)}px;font-weight:${st.fontWeight};color:${cssColor(st.color, op)};` + (st.italic ? "font-style:italic;" : "") + (deco ? `text-decoration:${deco};` : "") + (st.lineHeightPx ? `line-height:${num2(st.lineHeightPx)}px;` : "");
        return `<span style='${css}'>${escHtml(applyCase(s.characters, st.textCase)).replace(/\n/g, "<br>")}</span>`;
      }).join("");
      const align = { LEFT: "left", CENTER: "center", RIGHT: "right", JUSTIFIED: "justify" }[t.alignH];
      const html = `<div style='margin:0 0 -8px 0;height:${num2(n.height)}px;overflow:hidden;text-align:${align};${lh}'>${spans}</div>`;
      p.HtmlText = (_a = bind.get(n.id)) != null ? _a : `"${html.replace(/"/g, '""')}"`;
      this.zeroPadding(p);
      if (t.alignV !== "TOP") this.warn(`"${n.name}": mixed-style text is top aligned in an HTML text control.`, n, "Nothing to do, or split it into one text layer per style to keep the alignment.", "info");
      return { name: this.makeName("htm", n, "RichText"), control: CONTROL.html, props: p, children: [] };
    }
    shape(n, place, op, bind) {
      var _a, _b;
      const fill = (_b = (_a = bind.get(n.id + "#fill")) != null ? _a : this.solidFill(n, op)) != null ? _b : "RGBA(0, 0, 0, 0)";
      const rounded = n.type === "ELLIPSE" || n.radii.some((r) => r > 0);
      const p = {};
      this.place(p, n, place);
      p.Fill = fill;
      this.border(p, n, op);
      if (!rounded && !n.shadow) {
        this.count("rectangle");
        return { name: this.makeName("rec", n, "Shape"), control: CONTROL.rect, props: p, children: [] };
      }
      this.count("shape");
      if (n.type === "ELLIPSE") n = __spreadProps(__spreadValues({}, n), { radii: [n.width, n.width, n.width, n.width] });
      this.radius(p, n);
      this.shadow(p, n);
      return { name: this.makeName(n.type === "ELLIPSE" ? "cir" : "shp", n, "Shape"), control: CONTROL.container, variant: "ManualLayout", props: p, children: [] };
    }
    line(n, place, op) {
      var _a;
      this.count("line");
      const s = n.strokes.find((x) => x.kind === "solid");
      const w = Math.max(n.strokeWeight, 1);
      const vertical = Math.abs(Math.abs(n.rotation) - 90) < 0.5 || n.width < 0.5 && n.height > 0;
      const ln = vertical ? __spreadProps(__spreadValues({}, n), { width: w, height: Math.max(n.height, n.width) }) : __spreadProps(__spreadValues({}, n), { width: Math.max(n.width, n.height), height: w });
      const p = {};
      this.place(p, ln, place);
      p.Fill = rgba((_a = s == null ? void 0 : s.color) != null ? _a : null, op);
      p.BorderThickness = "0";
      return { name: this.makeName("lin", n, "Divider"), control: CONTROL.rect, props: p, children: [] };
    }
    imageProps(p, n, src, position) {
      if (src) p.Image = this.img(src, n.name);
      else {
        p.Image = "SampleImage";
        this.warn(`"${n.name}": the image could not be exported, so a sample image stands in.`, n, "Check that the image shows in Figma, then convert again.");
      }
      p.ImagePosition = position;
      p.Fill = "RGBA(0, 0, 0, 0)";
    }
    imageFill(n, place, op, bind) {
      this.count("image");
      const f = n.fills.find((x) => x.kind === "image");
      const p = {};
      this.place(p, n, place);
      const pos = { FILL: "ImagePosition.Fill", CROP: "ImagePosition.Fill", FIT: "ImagePosition.Fit", TILE: "ImagePosition.Tile", STRETCH: "ImagePosition.Stretch" }[f.scaleMode];
      this.imageProps(p, n, this.assets.imageFills.get(f.ref), pos);
      const bound = bind == null ? void 0 : bind.get(n.id);
      if (bound) p.Image = bound;
      if (f.scaleMode === "CROP") this.warn(`"${n.name}": cropped image fills are shown as Fill; adjust the crop in Power Apps if needed.`, n, "Set the image fill to Fill or Fit, or export the cropped picture as its own image.");
      this.border(p, n, op);
      this.radius(p, n);
      if (op < 0.99) this.warn(`"${n.name}": image opacity is not supported and was ignored.`, n, "Set the layer to 100% opacity, or bake the fade into the picture.");
      return { name: this.makeName("img", n, "Image"), control: CONTROL.image, props: p, children: [] };
    }
    vector(n, place, op, bind) {
      this.count("vector");
      const p = {};
      this.place(p, n, place);
      const bound = bind.get(n.id);
      if (bound) {
        p.Image = bound;
        p.ImagePosition = "ImagePosition.Fit";
        p.Fill = "RGBA(0, 0, 0, 0)";
      } else this.imageProps(p, n, this.assets.nodes.get(n.id), "ImagePosition.Fit");
      p.BorderThickness = "0";
      this.zeroPadding(p);
      return { name: this.makeName(isContainer(n) ? "ico" : "vec", n, "Graphic"), control: CONTROL.image, props: p, children: [] };
    }
    backgroundImage(n, op) {
      const f = n.fills.find((x) => x.kind === "image");
      if (!f) return null;
      return this.imageFill(__spreadProps(__spreadValues({}, n), { name: n.name + " background", x: 0, y: 0, strokes: [], fills: [f], radii: n.radii }), { kind: "manual", x: 0, y: 0 }, op);
    }
    container(n, place, op, bind, forcedName) {
      var _a, _b, _c, _d, _e, _f, _g, _h;
      this.count("container");
      const kids = n.children.filter((c) => this.o.includeHidden || c.visible);
      const hasAbsolute = kids.some((k) => k.child.absolute);
      const auto = this.o.preserveAutoLayout && n.layout != null && !hasAbsolute ? n.layout : null;
      if (n.layout && hasAbsolute && this.o.preserveAutoLayout)
        this.warn(`"${n.name}": auto layout with absolutely positioned children was converted to fixed positions.`, n, "Fine if intended; otherwise turn off Absolute position on those children.", "info");
      if (((_a = n.layout) == null ? void 0 : _a.counter) === "BASELINE") this.warn(`"${n.name}": baseline alignment is not available; items are top aligned.`, n, "Align the items to Top or Center.");
      const p = {};
      this.place(p, n, place);
      const fill = this.solidFill(n, op);
      p.Fill = (_c = (_b = bind.get(n.id + "#fill")) != null ? _b : fill) != null ? _c : "RGBA(0, 0, 0, 0)";
      this.border(p, n, op);
      this.radius(p, n);
      this.shadow(p, n);
      if (!n.clips && n.type !== "GROUP" && kids.some((k) => k.x < 0 || k.y < 0 || k.x + k.width > n.width + 0.5 || k.y + k.height > n.height + 0.5))
        this.warn(`"${n.name}": content overflows its frame; Power Apps containers always clip.`, n, "Turn on Clip content to preview the Power Apps result, or make the frame big enough.");
      let variant = "ManualLayout";
      if (auto) {
        variant = "AutoLayout";
        p.LayoutDirection = auto.mode === "HORIZONTAL" ? "LayoutDirection.Horizontal" : "LayoutDirection.Vertical";
        p.LayoutGap = auto.primary === "SPACE_BETWEEN" ? "0" : (_d = this.v(n, "gap")) != null ? _d : num2(auto.gap);
        p.PaddingTop = (_e = this.v(n, "paddingTop")) != null ? _e : num2(auto.padding.top);
        p.PaddingRight = (_f = this.v(n, "paddingRight")) != null ? _f : num2(auto.padding.right);
        p.PaddingBottom = (_g = this.v(n, "paddingBottom")) != null ? _g : num2(auto.padding.bottom);
        p.PaddingLeft = (_h = this.v(n, "paddingLeft")) != null ? _h : num2(auto.padding.left);
        p.LayoutJustifyContent = {
          MIN: "LayoutJustifyContent.Start",
          CENTER: "LayoutJustifyContent.Center",
          MAX: "LayoutJustifyContent.End",
          SPACE_BETWEEN: "LayoutJustifyContent.SpaceBetween"
        }[auto.primary];
        p.LayoutAlignItems = {
          MIN: "LayoutAlignItems.Start",
          CENTER: "LayoutAlignItems.Center",
          MAX: "LayoutAlignItems.End",
          BASELINE: "LayoutAlignItems.Start"
        }[auto.counter];
        if (auto.wrap) p.LayoutWrap = "true";
        if (place.kind === "root" && auto.mode === "VERTICAL" && this.responsive && isScreenLike(n)) p.LayoutOverflowY = "LayoutOverflow.Scroll";
      }
      const children = this.children(n, auto, op, bind);
      const self = {
        name: forcedName ? this.makeName("", null, forcedName) : this.makeName("con", n, "Container"),
        control: CONTROL.container,
        variant,
        props: p,
        children
      };
      const bgFill = n.fills.find((x) => x.kind === "image");
      if (bgFill && !auto) self.children.unshift(this.backgroundImage(n, op));
      if (bgFill && auto) {
        return this.wrap(n, place, [this.backgroundImage(n, op), this.reposition(self)]);
      }
      return self;
    }
    /** A ManualLayout container with the node's box that stacks several full-size layers. */
    wrap(n, place, layers) {
      const p = {};
      this.place(p, n, place);
      p.Fill = "RGBA(0, 0, 0, 0)";
      p.BorderThickness = "0";
      p.BorderStyle = "BorderStyle.None";
      p.DropShadow = "DropShadow.None";
      p.RadiusTopLeft = p.RadiusTopRight = p.RadiusBottomLeft = p.RadiusBottomRight = "0";
      return { name: this.makeName("grp", n, "Group"), control: CONTROL.container, variant: "ManualLayout", props: p, children: layers };
    }
    /** Moves a control to 0,0 of a wrapper, dropping auto layout child properties. */
    reposition(c) {
      for (const k of ["LayoutMinWidth", "LayoutMinHeight", "FillPortions", "AlignInContainer"]) delete c.props[k];
      c.props.X = "0";
      c.props.Y = "0";
      c.props.Width = "Parent.Width";
      c.props.Height = "Parent.Height";
      return c;
    }
    overlayButton(n, radiusFrom) {
      const p = {
        X: "0",
        Y: "0",
        Width: "Parent.Width",
        Height: "Parent.Height",
        Text: '""',
        Fill: "RGBA(0, 0, 0, 0)",
        HoverFill: "RGBA(0, 0, 0, 0.04)",
        PressedFill: "RGBA(0, 0, 0, 0.08)",
        BorderStyle: "BorderStyle.None",
        BorderThickness: "0",
        FocusedBorderThickness: "0"
      };
      for (const k of ["RadiusTopLeft", "RadiusTopRight", "RadiusBottomLeft", "RadiusBottomRight"])
        if (radiusFrom.props[k]) p[k] = radiusFrom.props[k];
      return { name: this.makeName("btn", n, "Button"), control: CONTROL.button, props: p, children: [] };
    }
    button(n, place, op, bind) {
      var _a, _b, _c;
      const t = textDescendants(n)[0];
      const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && d.type !== "TEXT" && classify(d, this.o) !== "skip");
      const hasExtras = others.some((d) => !(d.type === "RECTANGLE" && d.width >= n.width - 1 && d.height >= n.height - 1));
      if (hasExtras) {
        this.count("button");
        const visual = this.container(n, { kind: "manual", x: 0, y: 0 }, op, bind);
        this.reposition(visual);
        return this.wrap(n, place, [visual, this.overlayButton(n, visual)]);
      }
      this.count("button");
      const s = t.text.style;
      const p = {};
      this.place(p, n, place);
      p.Text = (_b = (_a = bind.get(t.id)) != null ? _a : this.v(t, "characters")) != null ? _b : fxString(applyCase(t.text.characters, s.textCase));
      this.textProps(p, s, op, t);
      const bgRect = descendants(n).find((d) => d.type === "RECTANGLE" && d.width >= n.width - 1 && d.height >= n.height - 1);
      const bgNode = n.fills.length || !bgRect ? n : __spreadProps(__spreadValues({}, n), { fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii });
      p.Fill = (_c = this.solidFill(bgNode, op)) != null ? _c : "RGBA(0, 0, 0, 0)";
      this.border(p, bgNode, op);
      this.radius(p, bgNode);
      const tx = this.offsetIn(n, t);
      const textCenter = tx.x + t.width / 2;
      const centered = Math.abs(textCenter - n.width / 2) <= 3 || t.text.alignH === "CENTER" && Math.abs(t.width - n.width) < 2;
      if (centered) {
        p.Align = "Align.Center";
        p.PaddingLeft = "0";
        p.PaddingRight = "0";
      } else if (tx.x + t.width / 2 < n.width / 2) {
        p.Align = "Align.Left";
        p.PaddingLeft = num2(tx.x);
        p.PaddingRight = "0";
      } else {
        p.Align = "Align.Right";
        p.PaddingLeft = "0";
        p.PaddingRight = num2(n.width - tx.x - t.width);
      }
      p.PaddingTop = "0";
      p.PaddingBottom = "0";
      p.VerticalAlign = "VerticalAlign.Middle";
      p.HoverFill = "ColorFade(Self.Fill, -10%)";
      p.PressedFill = "ColorFade(Self.Fill, -20%)";
      p.HoverColor = "Self.Color";
      p.PressedColor = "Self.Color";
      p.HoverBorderColor = "Self.BorderColor";
      p.PressedBorderColor = "Self.BorderColor";
      p.FocusedBorderThickness = p.BorderThickness;
      if (n.shadow) this.warn(`"${n.name}": buttons cannot have drop shadows in Power Apps; the shadow was dropped.`, n, "Remove the shadow, or put the button in a frame that has the shadow.");
      return { name: this.makeName("btn", n, "Button"), control: CONTROL.button, props: p, children: [] };
    }
    /** Position of a descendant relative to an ancestor. */
    offsetIn(ancestor, target) {
      const path = [];
      const find = (n) => {
        if (n === target) return true;
        for (const c of n.children) if (find(c)) {
          path.push(c);
          return true;
        }
        return false;
      };
      find(ancestor);
      return path.reduce((acc, n) => ({ x: acc.x + n.x, y: acc.y + n.y }), { x: 0, y: 0 });
    }
    input(n, place, op, bind) {
      var _a, _b, _c;
      this.count("input");
      const texts = textDescendants(n);
      const t = texts[0];
      const p = {};
      this.place(p, n, place);
      const bgRect = descendants(n).find((d) => d.type === "RECTANGLE" && d.width >= n.width - 1 && d.height >= n.height - 1);
      const bgNode = n.fills.length || n.strokes.length || !bgRect ? n : __spreadProps(__spreadValues({}, n), { fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii });
      p.Fill = (_a = this.solidFill(bgNode, op)) != null ? _a : "RGBA(255, 255, 255, 1)";
      this.border(p, bgNode, op);
      this.radius(p, bgNode);
      p.FocusedBorderColor = "Self.BorderColor";
      p.FocusedBorderThickness = "Self.BorderThickness";
      p.HoverBorderColor = "Self.BorderColor";
      p.Default = '""';
      if (t) {
        p.HintText = (_c = (_b = bind.get(t.id)) != null ? _b : this.v(t, "characters")) != null ? _c : fxString(t.text.characters);
        this.textProps(p, t.text.style, op, t);
        p.Color = `ColorFade(${rgba(t.text.style.color, op)}, -55%)`;
        p.PaddingLeft = num2(this.offsetIn(n, t).x);
      } else p.PaddingLeft = "12";
      p.PaddingRight = "8";
      p.PaddingTop = "0";
      p.PaddingBottom = "0";
      if (/password/i.test(n.name)) p.Mode = "TextMode.Password";
      const input = { name: this.makeName("txt", n, "Input"), control: CONTROL.input, props: p, children: [] };
      const icons = descendants(n).filter((d) => classify(d, this.o) === "vector" && !descendants(n).some((a) => a !== d && classify(a, this.o) === "vector" && descendants(a).includes(d)));
      if (icons.length === 0) return input;
      const layers = [this.reposition(input)];
      for (const ic of icons) {
        const off = this.offsetIn(n, ic);
        layers.push(this.vector(ic, { kind: "manual", x: off.x, y: off.y }, op * ic.opacity, bind));
      }
      return this.wrap(n, place, layers);
    }
    formControl(role, n, place, op, bind) {
      var _a, _b, _c, _d, _e, _f, _g;
      this.count(role);
      const t = textDescendants(n)[0];
      const p = {};
      this.place(p, n, place);
      if (t && role !== "toggle") this.textProps(p, t.text.style, op, t);
      const fill = this.solidFill(n, op);
      if (role === "dropdown") {
        const txt = t ? t.text.characters : "Option 1";
        p.Items = `[${fxString(txt)}]`;
        if (fill) p.Fill = fill;
        this.border(p, n, op);
        return { name: this.makeName("drp", n, "Dropdown"), control: CONTROL.dropdown, props: p, children: [] };
      }
      if (role === "datepicker") {
        if (fill) p.Fill = fill;
        this.border(p, n, op);
        return { name: this.makeName("dte", n, "DatePicker"), control: CONTROL.datepicker, props: p, children: [] };
      }
      if (role === "checkbox") {
        p.Text = t ? (_a = bind.get(t.id)) != null ? _a : fxString(t.text.characters) : '""';
        this.zeroPadding(p);
        return { name: this.makeName("chk", n, "Checkbox"), control: CONTROL.checkbox, props: p, children: [] };
      }
      const track = [n, ...descendants(n)].find((d) => d.fills.some((f) => f.kind === "solid") && d.radii.some((r) => r >= d.height / 2 - 1));
      if (track) p.TrueFill = (_b = this.solidFill(track, op)) != null ? _b : "RGBA(0, 120, 212, 1)";
      p.ShowLabel = "false";
      if (toggleIsOn(n)) p.Default = "true";
      const theme = (_c = this.o.variables) == null ? void 0 : _c.theme;
      if (theme && /theme|dark|light|appearance/i.test(`${stripDataName(n.name)} ${(_d = n.componentName) != null ? _d : ""}`)) {
        const on = (_f = (_e = theme.dark) != null ? _e : theme.modes.find((m) => m !== theme.initial)) != null ? _f : theme.initial;
        const off = on === theme.initial ? (_g = theme.modes.find((m) => m !== on)) != null ? _g : on : theme.initial;
        p.Default = `${theme.variable} = ${fxString(on)}`;
        p.OnChange = `Set(${theme.variable}, If(Self.Value, ${fxString(on)}, ${fxString(off)}))`;
        this.count("themeToggle");
      }
      return { name: this.makeName("tgl", n, "Toggle"), control: CONTROL.toggle, props: p, children: [] };
    }
    // ----- galleries -----
    /** Per-row colors: point the control drawn for each varying layer (or, when the layer was
     *  folded into a parent control such as a button's label, that parent) at its Items column. */
    bindRowStyles(item, template, fields) {
      var _a;
      if (!fields.length) return;
      const controlOf = /* @__PURE__ */ new Map();
      const walkC = (c) => {
        const id = this.sources[c.name];
        if (id && !controlOf.has(id)) controlOf.set(id, c);
        c.children.forEach(walkC);
      };
      walkC(item);
      const parentOf = /* @__PURE__ */ new Map();
      const walkN = (n) => n.children.forEach((k) => {
        parentOf.set(k.id, n);
        walkN(k);
      });
      walkN(template);
      for (const f of fields) {
        let id = f.id;
        while (id && !controlOf.has(id)) id = (_a = parentOf.get(id)) == null ? void 0 : _a.id;
        const c = id ? controlOf.get(id) : void 0;
        if (!c) continue;
        const prop = f.kind === "color" ? "Color" : "Fill";
        if (f.kind === "fill" && id !== f.id) continue;
        if (prop in c.props && !c.props[prop].startsWith("ThisItem.")) c.props[prop] = `ThisItem.${f.name}`;
      }
    }
    gallery(parent, items, op) {
      var _a, _b, _c;
      this.count("gallery");
      const layout = parent.layout;
      const vertical = layout.mode === "VERTICAL";
      const template = items[0];
      const flat = (n) => [n, ...descendants(n)];
      const per = items.map(flat);
      const tFlat = per[0];
      const fields = [];
      const used = /* @__PURE__ */ new Set();
      const listRef = (_a = parseDataName(parent.name)) != null ? _a : parseDataName(template.name);
      const sources = /* @__PURE__ */ new Set();
      const named = /* @__PURE__ */ new Set();
      tFlat.forEach((node, idx) => {
        const ref = parseDataName(node.name);
        if (!(ref == null ? void 0 : ref.field) || idx === 0) return;
        if (tFlat.some((a, j) => named.has(j) && descendants(a).includes(node))) return;
        const role = classify(node, this.o);
        const kind = node.type === "TEXT" ? "text" : role === "vector" ? "image" : role === "image" ? "imagefill" : "fill";
        let name = ref.field;
        for (let i = 2; used.has(name.toLowerCase()); i++) name = ref.field + i;
        used.add(name.toLowerCase());
        fields.push({ name, kind, idx });
        named.add(idx);
        sources.add(ref.source);
      });
      const source = (_c = (_b = listRef == null ? void 0 : listRef.source) != null ? _b : [...sources][0]) != null ? _c : null;
      if (sources.size > 1 || listRef && sources.size && !sources.has(listRef.source))
        this.warn(`"${parent.name}": its rows name fields of several sources (${[...new Set([listRef == null ? void 0 : listRef.source, ...sources].filter(Boolean))].join(", ")}); the gallery lists ${source}, so look the others up (LookUp) in Power Apps.`, parent, "Name every field in a row after the same source.");
      const fieldName = (n, fb) => {
        let b = (GENERIC2.test(n.name) ? fb : n.name).replace(/[^A-Za-z0-9]/g, "") || fb;
        if (/^[0-9]/.test(b)) b = "F" + b;
        let name = b;
        let i = 2;
        while (used.has(name.toLowerCase())) name = b + i++;
        used.add(name.toLowerCase());
        return name;
      };
      tFlat.forEach((node, idx) => {
        var _a2;
        const own = named.has(idx) ? fields.find((f) => f.idx === idx) : void 0;
        if (own && node.type !== "TEXT" || tFlat.some((a, j) => named.has(j) && a !== node && descendants(a).includes(node))) return;
        if (node.type === "TEXT") {
          let base = (_a2 = own == null ? void 0 : own.name) != null ? _a2 : null;
          const once = () => base != null ? base : base = fieldName(node, "Text");
          const vals = per.map((f) => {
            var _a3, _b2, _c2;
            return (_c2 = (_b2 = (_a3 = f[idx]) == null ? void 0 : _a3.text) == null ? void 0 : _b2.characters) != null ? _c2 : "";
          });
          if (!own && new Set(vals).size > 1) fields.push({ name: once(), kind: "text", idx });
          const colors = per.map((f) => {
            var _a3, _b2;
            return rgba((_b2 = (_a3 = f[idx]) == null ? void 0 : _a3.text) == null ? void 0 : _b2.style.color, op);
          });
          if (new Set(colors).size > 1) fields.push({ name: once() + "Color", kind: "color", idx });
        } else if (classify(node, this.o) !== "vector") {
          const vals = per.map((f) => {
            var _a3;
            return f[idx] ? (_a3 = this.solidFill(f[idx], op)) != null ? _a3 : "RGBA(0, 0, 0, 0)" : "";
          });
          if (new Set(vals).size > 1) fields.push({ name: fieldName(node, "Item") + "Fill", kind: "fill", idx });
        }
        if (classify(node, this.o) === "vector") {
          const vals = per.map((f) => {
            var _a3, _b2;
            return (_b2 = this.assets.nodes.get((_a3 = f[idx]) == null ? void 0 : _a3.id)) != null ? _b2 : "";
          });
          if (new Set(vals).size > 1) fields.push({ name: fieldName(node, "Icon"), kind: "image", idx });
        }
      });
      const bind = /* @__PURE__ */ new Map();
      for (const f of fields) if (f.kind !== "color") bind.set(tFlat[f.idx].id + (f.kind === "fill" ? "#fill" : ""), `ThisItem.${fxIdent(f.name)}`);
      if (bind.size === 0) bind.set("__gallery__", "true");
      const rows = per.map((f) => {
        const cols2 = fields.map((fd) => {
          var _a2, _b2, _c2, _d;
          const node = f[fd.idx];
          const imgRef = (_a2 = node == null ? void 0 : node.fills.find((x) => x.kind === "image")) == null ? void 0 : _a2.ref;
          const v = !node ? '""' : fd.kind === "text" ? fxString(applyCase(node.text.characters, node.text.style.textCase)) : fd.kind === "fill" ? (_b2 = this.solidFill(node, op)) != null ? _b2 : "RGBA(0, 0, 0, 0)" : fd.kind === "color" ? rgba(node.text.style.color, op) : fd.kind === "imagefill" ? this.img((_c2 = imgRef && this.assets.imageFills.get(imgRef)) != null ? _c2 : "", node.name) : this.img((_d = this.assets.nodes.get(node.id)) != null ? _d : "", node.name);
          return `${fxIdent(fd.name)}: ${v}`;
        });
        return `{${cols2.length ? " " + cols2.join(", ") + " " : " Index: 0 "}}`;
      });
      let itemsFx = `Table(
${rows.map((r) => "  " + r).join(",\n")}
)`;
      if (source) itemsFx = `${fxComment(`Sample rows from Figma. For live data replace this with ${fxIdent(source)}`)}
${itemsFx}`;
      const span = vertical ? items.reduce((s, i) => s + i.height, 0) + layout.gap * (items.length - 1) : items.reduce((s, i) => s + i.width, 0) + layout.gap * (items.length - 1);
      const cross = Math.max(...items.map((i) => vertical ? i.width : i.height));
      const box = __spreadProps(__spreadValues({}, template), { width: vertical ? cross : span, height: vertical ? span : cross, child: __spreadProps(__spreadValues({}, template.child), { grow: 0 }) });
      const p = {};
      this.place(p, box, { kind: "auto", parent: layout });
      p.Items = itemsFx;
      p.TemplateSize = num2((vertical ? template.height : template.width) + layout.gap);
      p.TemplatePadding = "0";
      p.ShowScrollbar = "false";
      p.ShowNavigation = "false";
      p.Fill = "RGBA(0, 0, 0, 0)";
      p.BorderThickness = "0";
      const item = this.node(template, { kind: "manual", x: 0, y: 0 }, op, bind);
      if (item) this.bindRowStyles(item, template, fields.filter((f) => f.kind === "color" || f.kind === "fill").map((f) => __spreadProps(__spreadValues({}, f), { id: tFlat[f.idx].id })));
      if (item && template.child.stretch) {
        if (vertical) item.props.Width = "Parent.TemplateWidth";
        else item.props.Height = "Parent.TemplateHeight";
      }
      if (this.o.responsive !== "off" && item) {
        const pad2 = layout.padding;
        const innerW = parent.width - pad2.left - pad2.right;
        if (vertical && cross >= innerW - 1) {
          p.AlignInContainer = "AlignInContainer.Stretch";
          item.props.Width = "Parent.TemplateWidth";
        } else if (!vertical && span >= innerW - 1 && items.length > 1) {
          p.FillPortions = "1";
          p.LayoutMinWidth = "0";
          p.TemplateSize = `(Self.Width + ${num2(layout.gap)}) / ${items.length}`;
          item.props.Width = `Parent.TemplateWidth - ${num2(layout.gap)}`;
        }
      }
      const galName = this.makeName("gal", parent, "List");
      const cols = fields.map((f) => f.name).join(", ");
      this.data.push({
        control: galName,
        property: "Items",
        source,
        field: null,
        todo: source ? `Set Items to ${fxIdent(source)}${cols ? ` (the rows show ${cols})` : ""}.` : `Set Items to your data source${cols ? ` and rename the columns ${cols} in the row controls to its fields` : ""}. Name the list {Source} in Figma to skip this.`
      });
      if (source) this.warn(`Data: ${galName} shows sample rows; set its Items to ${fxIdent(source)} for live data.`, parent, void 0, "info");
      return {
        name: galName,
        control: CONTROL.gallery,
        variant: vertical ? "Vertical" : "Horizontal",
        props: p,
        children: item ? [item] : []
      };
    }
  };
  function dataRun(kids) {
    let best = null;
    let i = 0;
    while (i < kids.length) {
      const sig = signature(kids[i]);
      let j = i + 1;
      while (j < kids.length && signature(kids[j]) === sig) j++;
      if (isContainer(kids[i]) && (!best || j - i > best.end - best.start)) best = { start: i, end: j };
      i = j;
    }
    return best;
  }
  function cssFontStack(family) {
    const f = family.replace(/['"]/g, "").trim();
    return /^segoe ui$/i.test(f) ? "Segoe UI,sans-serif" : `${f},Segoe UI,sans-serif`;
  }
  var SHADOW_PRESETS = [
    ["Light", 3.6, 0.13],
    ["Semilight", 7.2, 0.13],
    ["Regular", 14.4, 0.13],
    ["Semibold", 28.8, 0.18],
    ["Bold", 57.6, 0.22],
    ["ExtraBold", 80, 0.25]
  ];
  function shadowPreset(radius, alpha) {
    const strength = Math.max(radius, 0.5) * Math.max(alpha, 0.01);
    let best = SHADOW_PRESETS[0];
    for (const pr of SHADOW_PRESETS) if (Math.abs(Math.log(pr[1] * pr[2] / strength)) < Math.abs(Math.log(best[1] * best[2] / strength))) best = pr;
    return "DropShadow." + best[0];
  }
  function toggleIsOn(n) {
    var _a;
    const names = `${(_a = n.componentName) != null ? _a : ""} ${n.name}`;
    const m = names.match(/\b(?:state|value|checked|on|selected|toggle|status)\s*=\s*(\w+)/i);
    if (m) {
      if (/^(on|true|yes|checked|selected|active|enabled)$/i.test(m[1])) return true;
      if (/^(off|false|no|unchecked|unselected|inactive|disabled|default)$/i.test(m[1])) return false;
    }
    let best = null;
    const walk = (k, ox, oy) => {
      for (const c of k.children) {
        const x = ox + c.x;
        const round = c.type === "ELLIPSE" || c.radii.some((r) => r >= Math.min(c.width, c.height) / 2 - 1);
        if (round && c.width <= n.width * 0.65 && Math.abs(c.width - c.height) <= 2) {
          const area = c.width * c.height;
          if (!best || area < best.area) best = { cx: x + c.width / 2, area };
        }
        walk(c, x, oy + c.y);
      }
    };
    walk(n, 0, 0);
    return best !== null && best.cx > n.width / 2;
  }
  function slackForHugText(kids, i, layout) {
    const k = kids[i];
    if (!layout || layout.mode !== "HORIZONTAL" || layout.primary !== "SPACE_BETWEEN") return k;
    if (!k.text || k.text.autoResize !== "WIDTH_AND_HEIGHT" || k.child.grow > 0 || k.child.absolute) return k;
    const flow = kids.filter((c) => !c.child.absolute);
    if (flow.some((c) => c.child.grow > 0)) return k;
    const pos = flow.indexOf(k);
    if (pos > 0 && pos < flow.length - 1) return k;
    const alignH = pos === flow.length - 1 && flow.length > 1 ? "RIGHT" : k.text.alignH;
    return __spreadProps(__spreadValues({}, k), { child: __spreadProps(__spreadValues({}, k.child), { grow: 1 }), text: __spreadProps(__spreadValues({}, k.text), { alignH }) });
  }
  function isScreenLike(n) {
    return n.width >= 320 && n.height >= 480;
  }
  function guessConstraint(dir, pos, size, parent) {
    const start = pos;
    const end = parent - pos - size;
    if (size >= parent - 1 && Math.abs(pos) < 1) return "STRETCH";
    if (dir === "h") {
      if (Math.abs(start - end) <= 2) return size >= parent * 0.5 ? "STRETCH" : "CENTER";
      if (size >= parent * 0.5 && end <= parent * 0.15) return "STRETCH";
      if (end < start && end <= parent * 0.15) return "MAX";
      return "MIN";
    }
    if (end <= parent * 0.12 && start >= parent * 0.5 && size <= parent * 0.3) return "MAX";
    return "MIN";
  }
  var ROLE_WORDS = {
    btn: ["button", "btn", "cta"],
    txt: ["input", "textinput", "textfield", "textbox", "field", "txt"],
    lbl: ["label", "text", "lbl"],
    htm: ["text", "richtext", "htm"],
    gal: ["list", "gallery", "gal"],
    con: ["container", "frame", "wrapper", "con"],
    grp: ["group", "grp"],
    img: ["image", "img", "photo", "picture"],
    ico: ["icon", "ico"],
    vec: ["vector", "vec"],
    drp: ["dropdown", "select", "combobox", "drp"],
    chk: ["checkbox", "check", "chk"],
    tgl: ["toggle", "switch", "tgl"],
    dte: ["datepicker", "date", "picker", "dte"],
    rec: ["rectangle", "rect", "rec"],
    shp: ["shape", "shp"],
    cir: ["circle", "ellipse", "cir"],
    lin: ["line", "divider", "separator", "lin"]
  };
  var TEXT_NAMED = /* @__PURE__ */ new Set(["btn", "txt", "drp", "chk", "tgl", "dte"]);
  var isGenericName = (name) => name.trim() === "" || GENERIC2.test(name.trim());
  function words(s) {
    return s.normalize("NFKD").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\b\w+\s*=\s*/g, " ").replace(/[^A-Za-z0-9]+/g, " ").split(" ").filter(Boolean);
  }
  function textHint(n) {
    const t = n.type === "TEXT" ? n : textDescendants(n)[0];
    return (t == null ? void 0 : t.text) ? t.text.characters.split(/\s+/).slice(0, 3).join(" ") : "";
  }
  function controlName(prefix, n, fallback = "") {
    var _a;
    const drop = new Set((_a = ROLE_WORDS[prefix]) != null ? _a : []);
    const strip = (x) => words(x).filter((w) => !drop.has(w.toLowerCase()));
    let ws = [];
    if (n && !isGenericName(n.name)) ws = strip(n.name);
    else if (!n) ws = words(fallback);
    if (!ws.length && n && (n.type === "TEXT" || TEXT_NAMED.has(prefix))) ws = strip(textHint(n));
    if (!ws.length) ws = words(fallback);
    const shouted = ws.join("") === ws.join("").toUpperCase();
    let pascal2 = ws.map((w) => (shouted || w.length > 3) && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w).map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 32);
    if (/^[0-9]/.test(pascal2)) pascal2 = "_" + pascal2;
    return prefix + (pascal2 || "Item");
  }

  // src/core/yaml.ts
  var pad = (n) => " ".repeat(n);
  function formula(key, expr, indent) {
    const v = "=" + expr;
    const unsafe = /[:#{}[\]]|\n|^\s|\s$|^[|>]/.test(expr);
    if (!unsafe) return `${pad(indent)}${key}: ${v}
`;
    const lines = v.split("\n").map((l) => pad(indent + 2) + l);
    return `${pad(indent)}${key}: |-
${lines.join("\n")}
`;
  }
  function props(p, indent) {
    const keys = Object.keys(p).sort((a, b) => a.localeCompare(b));
    if (keys.length === 0) return "";
    return `${pad(indent)}Properties:
` + keys.map((k) => formula(k, p[k], indent + 2)).join("");
  }
  function controlYaml(c, indent) {
    let out = `${pad(indent)}- ${c.name}:
`;
    const inner = indent + 4;
    out += `${pad(inner)}Control: ${c.control}
`;
    if (c.variant) out += `${pad(inner)}Variant: ${c.variant}
`;
    out += props(c.props, inner);
    if (c.children.length) {
      out += `${pad(inner)}Children:
`;
      for (const ch of c.children) out += controlYaml(ch, inner + 2);
    }
    return out;
  }
  var header = (r) => `# Generated from Figma by figma-to-powerapps. Design size ${Math.round(r.width)} x ${Math.round(r.height)}.
`;
  function toYaml(r, withHeader = true) {
    let out = withHeader ? header(r) : "";
    if (r.kind === "container") {
      for (const c of r.controls) out += controlYaml(c, 0);
      return out;
    }
    out += `Screens:
  ${r.name}:
`;
    out += props(r.screenProps, 4);
    if (r.controls.length) {
      out += `    Children:
`;
      for (const c of r.controls) out += controlYaml(c, 6);
    }
    return out;
  }
  function screensYaml(results) {
    let out = "Screens:\n";
    for (const r of results) {
      out += `  ${r.name}:
` + props(r.screenProps, 4);
      if (r.controls.length) {
        out += `    Children:
`;
        for (const c of r.controls) out += controlYaml(c, 6);
      }
    }
    return out;
  }

  // src/core/rest.ts
  var aliasId = (x) => {
    if (!x) return void 0;
    if (Array.isArray(x)) return aliasId(x[0]);
    return typeof x.id === "string" ? x.id : void 0;
  };
  function boundVars(n) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const b = (_a = n.boundVariables) != null ? _a : {};
    const out = {};
    const set = (slot, v) => {
      const id = aliasId(v);
      if (id) out[slot] = id;
    };
    const visibleTop = (list) => {
      const vis = (list != null ? list : []).filter((p) => p.visible !== false);
      return vis[vis.length - 1];
    };
    const fill = visibleTop(n.fills);
    const stroke = visibleTop(n.strokes);
    set(n.type === "TEXT" ? "textColor" : "fill", (_b = fill == null ? void 0 : fill.boundVariables) == null ? void 0 : _b.color);
    set("stroke", (_c = stroke == null ? void 0 : stroke.boundVariables) == null ? void 0 : _c.color);
    set("strokeWeight", (_d = b.strokeWeight) != null ? _d : b.strokeTopWeight);
    set("gap", b.itemSpacing);
    set("paddingTop", b.paddingTop);
    set("paddingRight", b.paddingRight);
    set("paddingBottom", b.paddingBottom);
    set("paddingLeft", b.paddingLeft);
    set("radiusTL", (_e = b.topLeftRadius) != null ? _e : b.cornerRadius);
    set("radiusTR", (_f = b.topRightRadius) != null ? _f : b.cornerRadius);
    set("radiusBR", (_g = b.bottomRightRadius) != null ? _g : b.cornerRadius);
    set("radiusBL", (_h = b.bottomLeftRadius) != null ? _h : b.cornerRadius);
    set("fontSize", b.fontSize);
    set("fontFamily", b.fontFamily);
    set("characters", b.characters);
    set("visible", b.visible);
    set("width", b.width);
    set("height", b.height);
    return out;
  }
  function reactionsOf(n, names) {
    var _a, _b, _c, _d, _e, _f;
    const out = [];
    for (const r of (_a = n.reactions) != null ? _a : []) {
      const trig = (_b = r.trigger) == null ? void 0 : _b.type;
      if (trig && !["ON_CLICK", "ON_PRESS"].includes(trig)) continue;
      const actions = (_c = r.actions) != null ? _c : r.action ? [r.action] : [];
      for (const a of actions) {
        if (!a) continue;
        if (a.type === "BACK") out.push({ kind: "back" });
        else if (a.type === "URL" && a.url) out.push({ kind: "url", url: a.url });
        else if (a.type === "NODE" && a.destinationId) {
          const targetName = (_f = (_e = a.destinationName) != null ? _e : (_d = names.frameNames) == null ? void 0 : _d[a.destinationId]) != null ? _f : null;
          const kind = a.navigation === "OVERLAY" || a.navigation === "SWAP" ? "overlay" : a.navigation === "SCROLL_TO" || a.navigation === "CHANGE_TO" ? null : "navigate";
          if (kind) out.push({ kind, targetId: a.destinationId, targetName });
        }
      }
    }
    return out;
  }
  var col = (c, opacity = 1) => {
    var _a, _b, _c, _d;
    return {
      r: ((_a = c == null ? void 0 : c.r) != null ? _a : 0) * 255,
      g: ((_b = c == null ? void 0 : c.g) != null ? _b : 0) * 255,
      b: ((_c = c == null ? void 0 : c.b) != null ? _c : 0) * 255,
      a: ((_d = c == null ? void 0 : c.a) != null ? _d : 1) * opacity
    };
  };
  function paints(list) {
    var _a, _b, _c, _d;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const p of list) {
      if (p.visible === false) continue;
      const op = (_a = p.opacity) != null ? _a : 1;
      if (p.type === "SOLID") {
        if (op === 0) continue;
        out.push({ kind: "solid", color: col(p.color, op) });
      } else if (p.type === "IMAGE") {
        out.push({ kind: "image", ref: (_b = p.imageRef) != null ? _b : p.imageHash, scaleMode: (_c = p.scaleMode) != null ? _c : "FILL", opacity: op });
      } else if (typeof p.type === "string" && p.type.startsWith("GRADIENT")) {
        out.push({ kind: "gradient", stops: ((_d = p.gradientStops) != null ? _d : []).map((s) => ({ color: col(s.color, op), position: s.position })) });
      }
    }
    return out;
  }
  var TYPE_MAP = {
    FRAME: "FRAME",
    GROUP: "GROUP",
    COMPONENT: "COMPONENT",
    COMPONENT_SET: "FRAME",
    INSTANCE: "INSTANCE",
    SECTION: "SECTION",
    TEXT: "TEXT",
    RECTANGLE: "RECTANGLE",
    ELLIPSE: "ELLIPSE",
    LINE: "LINE",
    VECTOR: "VECTOR",
    BOOLEAN_OPERATION: "VECTOR",
    STAR: "VECTOR",
    REGULAR_POLYGON: "VECTOR"
  };
  function textStyle(s, fills) {
    var _a, _b, _c, _d;
    const solid = paints(fills).find((p) => p.kind === "solid");
    const auto = !s.lineHeightPx || s.lineHeightUnit === "INTRINSIC_%" || s.lineHeightUnit === "AUTO";
    return {
      fontFamily: (_a = s.fontFamily) != null ? _a : "Segoe UI",
      fontWeight: (_b = s.fontWeight) != null ? _b : 400,
      fontSize: (_c = s.fontSize) != null ? _c : 14,
      italic: !!s.italic,
      underline: s.textDecoration === "UNDERLINE",
      strike: s.textDecoration === "STRIKETHROUGH",
      color: solid ? solid.color : null,
      lineHeightPx: auto ? null : s.lineHeightPx,
      letterSpacing: (_d = s.letterSpacing) != null ? _d : 0,
      textCase: s.textCase === "UPPER" || s.textCase === "LOWER" || s.textCase === "TITLE" ? s.textCase : "ORIGINAL"
    };
  }
  function segments(n, base) {
    var _a, _b, _c, _d, _e;
    const chars = (_a = n.characters) != null ? _a : "";
    const overrides = (_b = n.characterStyleOverrides) != null ? _b : [];
    const table = (_c = n.styleOverrideTable) != null ? _c : {};
    if (!overrides.length || overrides.every((o) => !o)) return [{ characters: chars, style: base }];
    const segs = [];
    let start = 0;
    const idAt = (i) => {
      var _a2;
      return (_a2 = overrides[i]) != null ? _a2 : 0;
    };
    for (let i = 1; i <= chars.length; i++) {
      if (i === chars.length || idAt(i) !== idAt(start)) {
        const id = idAt(start);
        const ov = id ? (_d = table[String(id)]) != null ? _d : {} : {};
        const style = id ? textStyle(__spreadValues(__spreadValues({}, n.style), ov), (_e = ov.fills) != null ? _e : n.fills) : base;
        segs.push({ characters: chars.slice(start, i), style });
        start = i;
      }
    }
    return segs;
  }
  function rotationOf(n) {
    const m = n.relativeTransform;
    if (Array.isArray(m) && m.length >= 2) return Math.atan2(m[1][0], m[0][0]) * 180 / Math.PI;
    return typeof n.rotation === "number" ? n.rotation : 0;
  }
  var CONSTRAINTS = {
    LEFT: "MIN",
    TOP: "MIN",
    MIN: "MIN",
    RIGHT: "MAX",
    BOTTOM: "MAX",
    MAX: "MAX",
    CENTER: "CENTER",
    LEFT_RIGHT: "STRETCH",
    TOP_BOTTOM: "STRETCH",
    STRETCH: "STRETCH",
    SCALE: "SCALE"
  };
  var constraintOf = (c) => c && CONSTRAINTS[c] || "MIN";
  function fromRest(n, names = {}, parentBox, parentLayout) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _A, _B, _C, _D, _E, _F, _G, _H, _I, _J, _K, _L, _M, _N, _O, _P;
    const box = (_f = (_a = n.absoluteBoundingBox) != null ? _a : n.absoluteRenderBounds) != null ? _f : { x: 0, y: 0, width: (_c = (_b = n.size) == null ? void 0 : _b.x) != null ? _c : 0, height: (_e = (_d = n.size) == null ? void 0 : _d.y) != null ? _e : 0 };
    const type = (_g = TYPE_MAP[n.type]) != null ? _g : "OTHER";
    const strokes = paints(n.strokes);
    const effects = ((_h = n.effects) != null ? _h : []).filter((e) => e.visible !== false);
    const ds = effects.find((e) => e.type === "DROP_SHADOW");
    const r = (_i = n.cornerRadius) != null ? _i : 0;
    const radii = Array.isArray(n.rectangleCornerRadii) && n.rectangleCornerRadii.length === 4 ? [n.rectangleCornerRadii[0], n.rectangleCornerRadii[1], n.rectangleCornerRadii[2], n.rectangleCornerRadii[3]] : [r, r, r, r];
    const mode = n.layoutMode;
    const layout = mode === "HORIZONTAL" || mode === "VERTICAL" ? {
      mode,
      gap: (_j = n.itemSpacing) != null ? _j : 0,
      padding: { top: (_k = n.paddingTop) != null ? _k : 0, right: (_l = n.paddingRight) != null ? _l : 0, bottom: (_m = n.paddingBottom) != null ? _m : 0, left: (_n = n.paddingLeft) != null ? _n : 0 },
      primary: (_o = n.primaryAxisAlignItems) != null ? _o : "MIN",
      counter: (_p = n.counterAxisAlignItems) != null ? _p : "MIN",
      wrap: n.layoutWrap === "WRAP"
    } : null;
    const horizontalParent = parentLayout === "HORIZONTAL";
    const fillH = n.layoutSizingHorizontal === "FILL";
    const fillV = n.layoutSizingVertical === "FILL";
    const grow = n.layoutGrow === 1 || (horizontalParent ? fillH : fillV) ? 1 : 0;
    const stretch = n.layoutAlign === "STRETCH" || (horizontalParent ? fillV : fillH);
    let text = null;
    if (type === "TEXT") {
      const st = (_q = n.style) != null ? _q : {};
      const base = textStyle(st, n.fills);
      text = {
        characters: (_r = n.characters) != null ? _r : "",
        style: base,
        segments: segments(n, base),
        alignH: (_s = st.textAlignHorizontal) != null ? _s : "LEFT",
        alignV: (_t = st.textAlignVertical) != null ? _t : "TOP",
        autoResize: (_v = (_u = st.textAutoResize) != null ? _u : n.textAutoResize) != null ? _v : "NONE"
      };
    }
    let componentName = null;
    let description = typeof n.description === "string" && n.description ? n.description : void 0;
    if (n.type === "INSTANCE") {
      const c = (_w = names.components) == null ? void 0 : _w[n.componentId];
      if (c == null ? void 0 : c.description) description != null ? description : description = c.description;
      if (c) componentName = c.componentSetId && ((_y = (_x = names.componentSets) == null ? void 0 : _x[c.componentSetId]) == null ? void 0 : _y.name) || c.name;
      else if (n.componentName) componentName = n.componentName;
    } else if (n.type === "COMPONENT") componentName = n.name;
    const width = (_A = (_z = n.size) == null ? void 0 : _z.x) != null ? _A : box.width;
    const height = (_C = (_B = n.size) == null ? void 0 : _B.y) != null ? _C : box.height;
    const node = __spreadProps(__spreadValues({
      id: n.id,
      name: (_D = n.name) != null ? _D : "",
      type,
      x: parentBox ? box.x - parentBox.x : 0,
      y: parentBox ? box.y - parentBox.y : 0,
      width: Math.abs(rotationOf(n)) > 0.5 ? box.width : width,
      height: Math.abs(rotationOf(n)) > 0.5 ? box.height : height,
      rotation: rotationOf(n),
      visible: n.visible !== false,
      opacity: (_E = n.opacity) != null ? _E : 1,
      fills: type === "TEXT" ? [] : paints((_F = n.fills) != null ? _F : n.background),
      strokes,
      strokeWeight: strokes.length ? (_G = n.strokeWeight) != null ? _G : 1 : 0,
      strokeDashed: Array.isArray(n.strokeDashes) && n.strokeDashes.length > 0,
      radii,
      clips: (_H = n.clipsContent) != null ? _H : n.type !== "GROUP",
      isMask: !!n.isMask,
      shadow: ds ? { radius: (_I = ds.radius) != null ? _I : 0, offsetX: (_K = (_J = ds.offset) == null ? void 0 : _J.x) != null ? _K : 0, offsetY: (_M = (_L = ds.offset) == null ? void 0 : _L.y) != null ? _M : 0, color: col(ds.color) } : null,
      blurred: effects.some((e) => e.type === "LAYER_BLUR" || e.type === "BACKGROUND_BLUR"),
      innerShadow: effects.some((e) => e.type === "INNER_SHADOW"),
      blendMode: typeof n.blendMode === "string" ? n.blendMode : void 0,
      layout,
      child: { grow, stretch, absolute: n.layoutPositioning === "ABSOLUTE" },
      constraints: { h: constraintOf((_N = n.constraints) == null ? void 0 : _N.horizontal), v: constraintOf((_O = n.constraints) == null ? void 0 : _O.vertical) },
      text,
      componentName
    }, description ? { description } : {}), {
      vars: boundVars(n),
      reactions: reactionsOf(n, names),
      children: []
    });
    node.children = ((_P = n.children) != null ? _P : []).filter((c) => c.type !== "SLICE").map((c) => fromRest(c, names, box, layout == null ? void 0 : layout.mode));
    return node;
  }

  // src/core/variables.ts
  var THEME_VAR = "gblThemeMode";
  var RESERVED = new Set(
    "Color Font Text Value Align Icon Self Parent ThisItem App Screen Theme Width Height Size Fill Border Today Now Blank If Switch Table Record true false Left Right Mid Len Sum Max Min Abs Round Char Back Navigate Launch Set Collect Patch Filter Sort Search Lookup LookUp First Last Index Concat Concatenate Date Time Year Month Day Hour Minute Second Weekday Language User Param Host Notify Reset Select Visible Error Errors Not And Or Mod Power Sqrt Pi Rand Int Trunc Upper Lower Proper Trim Substitute Replace Split Find IsBlank IsEmpty Coalesce With Sequence Shuffle Distinct GroupBy Ungroup AddColumns DropColumns RenameColumns ShowColumns ColorValue ColorFade RGBA FontWeight Transparent DropShadow BorderStyle LayoutDirection ImagePosition TextMode VerticalAlign DisplayMode ScreenTransition DesignWidth DesignHeight ActiveScreen MinScreenHeight MinScreenWidth SizeBreakpoints StudioVersion Testing".split(" ").map((s) => s.toLowerCase())
  );
  var pascal = (s) => s.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  var fxStr2 = (s) => `"${s.replace(/"/g, '""')}"`;
  function literal(type, v) {
    var _a;
    if (v == null) return null;
    if (typeof v === "object" && v.type === "VARIABLE_ALIAS") return null;
    switch (type) {
      case "COLOR": {
        const c = v;
        return `RGBA(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${Math.round(((_a = c.a) != null ? _a : 1) * 1e3) / 1e3})`;
      }
      case "FLOAT":
        return String(Math.round(Number(v) * 1e3) / 1e3);
      case "STRING":
        return fxStr2(String(v));
      case "BOOLEAN":
        return v ? "true" : "false";
    }
    return null;
  }
  function buildVariables(meta, preferred, opts = {}) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
    const byId = /* @__PURE__ */ new Map();
    if (!meta || !meta.variables) return { byId, formulas: "", count: 0, theme: null };
    let theme = null;
    const vars = Object.values(meta.variables);
    const cols = (_a = meta.variableCollections) != null ? _a : {};
    const base = /* @__PURE__ */ new Map();
    const seen = /* @__PURE__ */ new Map();
    for (const v of vars) {
      let n = pascal(v.name) || "Token";
      if (/^[0-9]/.test(n)) n = "T" + n;
      base.set(v.id, n);
      seen.set(n.toLowerCase(), ((_b = seen.get(n.toLowerCase())) != null ? _b : 0) + 1);
    }
    const used = /* @__PURE__ */ new Set();
    const keep = /* @__PURE__ */ new Map();
    for (const v of vars) {
      const p = preferred == null ? void 0 : preferred.get(v.id);
      if (p && /^[A-Za-z_][A-Za-z0-9_]*$/.test(p) && !used.has(p.toLowerCase())) {
        keep.set(v.id, p);
        used.add(p.toLowerCase());
      }
    }
    for (const v of vars) {
      if (keep.has(v.id)) {
        byId.set(v.id, { name: keep.get(v.id), type: v.resolvedType });
        continue;
      }
      let n = base.get(v.id);
      if (seen.get(n.toLowerCase()) > 1) n = pascal((_d = (_c = cols[v.variableCollectionId]) == null ? void 0 : _c.name) != null ? _d : "") + n;
      if (RESERVED.has(n.toLowerCase())) n = n + "Token";
      let u = n;
      let i = 2;
      while (used.has(u.toLowerCase())) u = n + i++;
      used.add(u.toLowerCase());
      byId.set(v.id, { name: u, type: v.resolvedType });
    }
    const valueFx = (v, modeId) => {
      var _a2, _b2;
      const raw = (_a2 = v.valuesByMode[modeId]) != null ? _a2 : Object.values(v.valuesByMode)[0];
      if (raw && typeof raw === "object" && raw.type === "VARIABLE_ALIAS") {
        const target = byId.get(raw.id);
        return target ? target.name : "Blank() /* linked to a library variable that was not available */";
      }
      return (_b2 = literal(v.resolvedType, raw)) != null ? _b2 : "Blank()";
    };
    const lines = ["// Design tokens generated from Figma variables by figma-to-powerapps."];
    const byCol = /* @__PURE__ */ new Map();
    for (const v of vars) {
      const k = v.variableCollectionId;
      if (!byCol.has(k)) byCol.set(k, []);
      byCol.get(k).push(v);
    }
    for (const [colId, list] of byCol) {
      const col2 = cols[colId];
      const modes = (_e = col2 == null ? void 0 : col2.modes) != null ? _e : [];
      const def = (_h = (_g = col2 == null ? void 0 : col2.defaultModeId) != null ? _g : (_f = modes[0]) == null ? void 0 : _f.modeId) != null ? _h : Object.keys(list[0].valuesByMode)[0];
      lines.push("", `// ${(_i = col2 == null ? void 0 : col2.name) != null ? _i : "Library variables"}`);
      let modeVar = null;
      if (modes.length > 1) {
        modeVar = pascal(col2.name) + "Mode";
        while (used.has(modeVar.toLowerCase())) modeVar += "_";
        used.add(modeVar.toLowerCase());
        const defName = (_k = (_j = modes.find((m) => m.modeId === def)) == null ? void 0 : _j.name) != null ? _k : modes[0].name;
        const themed = opts.themeSwitch !== false && modes.some((m) => /\b(dark|light)\b/i.test(m.name));
        if (themed) {
          const dark = (_m = (_l = modes.find((m) => /dark/i.test(m.name))) == null ? void 0 : _l.name) != null ? _m : null;
          theme != null ? theme : theme = { variable: THEME_VAR, modes: modes.map((m) => m.name), initial: defName, dark };
          lines.push(`// Modes: ${modes.map((m) => m.name).join(", ")}. Switch the theme while the app runs with`);
          lines.push(`// Set(${THEME_VAR}, ${fxStr2(dark != null ? dark : modes.find((m) => m.name !== defName).name)}); App.OnStart sets it to ${fxStr2(defName)}.`);
          lines.push(`${modeVar} = Coalesce(${THEME_VAR}, ${fxStr2(defName)});`);
        } else {
          lines.push(`// Modes: ${modes.map((m) => m.name).join(", ")}. Change ${modeVar} to switch every value below.`);
          lines.push(`${modeVar} = ${fxStr2(defName)};`);
        }
      }
      for (const v of list) {
        const name = byId.get(v.id).name;
        const dv = valueFx(v, def);
        const mark = ` // fig:${v.id}`;
        if (!modeVar) {
          lines.push(`${name} = ${dv};${mark}`);
          continue;
        }
        const others = modes.filter((m) => m.modeId !== def).map((m) => [m.name, valueFx(v, m.modeId)]).filter(([, x]) => x !== dv);
        lines.push((others.length ? `${name} = Switch(${modeVar}, ${others.map(([m, x]) => `${fxStr2(m)}, ${x}`).join(", ")}, ${dv});` : `${name} = ${dv};`) + mark);
      }
    }
    return { byId, formulas: lines.join("\n") + "\n", count: vars.length, theme };
  }
  function themeOnStart(formulas) {
    const m = (formulas != null ? formulas : "").match(new RegExp(`Coalesce\\(${THEME_VAR}, ("(?:[^"]|"")*")\\)`));
    return m ? `Set(${THEME_VAR}, ${m[1]})` : null;
  }
  function appYaml(formulas) {
    const body = formulas.trimEnd().split("\n").map((l, i) => "      " + (i === 0 ? "=" : "") + l).join("\n");
    const start = themeOnStart(formulas);
    return `App:
  Properties:
    Formulas: |-
${body}
` + (start ? `    OnStart: =${start}
` : "");
  }

  // src/core/formulas.ts
  var NAME = /^\s*('[^']+'|[A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/;
  var FIG = /\/\/\s*fig:(\S+)/;
  function parseFormulas(text) {
    const s = text.replace(/^\s*=/, "");
    const entries = [];
    let lead = "";
    let code = "";
    let depth = 0;
    let i = 0;
    const flush = () => {
      var _a, _b;
      let j = i;
      while (j < s.length && (s[j] === " " || s[j] === "	")) j++;
      let trail = "";
      if (s.startsWith("//", j)) {
        const end = s.indexOf("\n", j);
        trail = s.slice(j, end < 0 ? s.length : end);
        i = end < 0 ? s.length : end;
      }
      const m = code.match(NAME);
      if (m) {
        entries.push({ name: m[1], lead, code: code.trim(), trail, figId: (_b = (_a = trail.match(FIG)) == null ? void 0 : _a[1]) != null ? _b : null });
        lead = "";
      } else lead += code + trail;
      code = "";
    };
    while (i < s.length) {
      const c = s[i];
      if (c === '"') {
        let j = i + 1;
        while (j < s.length && !(s[j] === '"' && s[j + 1] !== '"')) j += s[j] === '"' ? 2 : 1;
        code += s.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      if (s.startsWith("//", i) || s.startsWith("/*", i)) {
        const end = s.startsWith("//", i) ? s.indexOf("\n", i) : s.indexOf("*/", i) + 2;
        const stop = end <= 1 || end < 0 ? s.length : end;
        if (code.trim()) code += s.slice(i, stop);
        else lead += s.slice(i, stop);
        i = stop;
        continue;
      }
      if (c === "(" || c === "[" || c === "{") depth++;
      if (c === ")" || c === "]" || c === "}") depth = Math.max(0, depth - 1);
      if (c === ";" && depth === 0) {
        code += ";";
        i++;
        flush();
        continue;
      }
      if (!code.trim() && (c === "\n" || c === " " || c === "	" || c === "\r")) lead += c;
      else code += c;
      i++;
    }
    if (code.trim()) {
      code = code.trimEnd() + ";";
      flush();
    }
    return { entries, tail: lead };
  }
  var render = (e, withLead = true) => (withLead ? e.lead : "") + e.code + (e.trail ? " " + e.trail : "");
  function formulaNamesById(text) {
    const out = /* @__PURE__ */ new Map();
    for (const e of parseFormulas(text).entries) if (e.figId) out.set(e.figId, e.name);
    return out;
  }
  function mergeFormulas(existing, incoming) {
    var _a;
    if (!existing.trim()) return { text: incoming, added: parseFormulas(incoming).entries.map((e) => e.name), updated: [] };
    const a = parseFormulas(existing);
    const b = parseFormulas(incoming);
    const index = new Map(a.entries.map((e, i) => [e.name.toLowerCase(), i]));
    const updated = [];
    const fresh = [];
    for (const e of b.entries) {
      const i = index.get(e.name.toLowerCase());
      if (i === void 0) {
        fresh.push(e);
        continue;
      }
      const old = a.entries[i];
      const changed = old.code.replace(/\s+/g, " ") !== e.code.replace(/\s+/g, " ");
      if (changed || e.figId && old.figId !== e.figId) {
        a.entries[i] = __spreadProps(__spreadValues({}, old), { code: e.code, trail: e.trail || old.trail, figId: (_a = e.figId) != null ? _a : old.figId });
        if (changed) updated.push(e.name);
      }
    }
    let text = a.entries.map((e) => render(e)).join("") + a.tail;
    text = text.replace(/\s+$/, "") + "\n";
    if (fresh.length) {
      const body = fresh.map((e) => render(__spreadProps(__spreadValues({}, e), { lead: e.lead.replace(/\/\/ Design tokens generated[^\n]*\n?/, "") }))).join("").replace(/^\s+/, "");
      text += "\n// Added from Figma\n" + body.replace(/\s+$/, "") + "\n";
    }
    return { text, added: fresh.map((e) => e.name), updated };
  }

  // src/core/breakpoints.ts
  var DEVICE_WORDS = /\b(mobile|phone|iphone|android|tablet|ipad|desktop|web|laptop|pc|sm|md|lg|xl|xs|small|medium|large|portrait|landscape|breakpoint|bp)\b/gi;
  var SIZE_WORDS = /\b\d{3,4}(\s*[x×]\s*\d{3,4})?(px)?\b|\b\d{3,4}w\b/gi;
  function baseName(name) {
    return (name != null ? name : "").replace(DEVICE_WORDS, " ").replace(SIZE_WORDS, " ").replace(/[()[\]·•|–—_\-/:,.]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function deviceLabel(name, width) {
    const m = /\b(mobile|phone|iphone|android|tablet|ipad|desktop|web|laptop)\b/i.exec(name);
    if (m) {
      const w = m[1].toLowerCase();
      if (/mobile|phone|iphone|android/.test(w)) return "Phone";
      if (/tablet|ipad/.test(w)) return "Tablet";
      return "Desktop";
    }
    return width < 600 ? "Phone" : width < 1024 ? "Tablet" : "Desktop";
  }
  function groupBreakpoints(frames) {
    const byKey = /* @__PURE__ */ new Map();
    const order = [];
    for (const f of frames) {
      const base = baseName(f.name) || f.name.toLowerCase();
      const k = base + "|" + baseName(f.context);
      if (!byKey.has(k)) {
        byKey.set(k, []);
        order.push(k);
      }
      byKey.get(k).push(f);
    }
    const out = [];
    for (const k of order) {
      const g = byKey.get(k).slice().sort((a, b) => a.width - b.width);
      const distinct = g.every((f, i) => i === 0 || f.width - g[i - 1].width >= 100);
      if (g.length > 1 && distinct) out.push(g);
      else for (const f of g) out.push([f]);
    }
    return out;
  }
  function breakpointsFor(widths) {
    const s = widths.slice().sort((a, b) => a - b);
    return s.slice(1).map((w, i) => Math.round((s[i] + w) / 2));
  }
  function groupScreenSource(frames) {
    const n = frames[0].name;
    const cleaned = n.replace(DEVICE_WORDS, " ").replace(SIZE_WORDS, " ").replace(/[()[\]·•|–—_\-/:,.]+/g, " ").trim();
    return cleaned || n;
  }
  function convertBreakpointScreen(roots, assets, o, usedNames, mediaPool) {
    var _a, _b, _c;
    const sorted = roots.slice().sort((a, b) => a.width - b.width);
    const cuts = breakpointsFor(sorted.map((r) => r.width));
    const name = o.name ? screenNameFor(o.name) : (_b = (_a = o.screenNames) == null ? void 0 : _a.get(sorted[0].id)) != null ? _b : screenNameFor(groupScreenSource(sorted));
    const screenNames = new Map((_c = o.screenNames) != null ? _c : []);
    for (const r of sorted) screenNames.set(r.id, name);
    const base = name.replace(/Screen$/, "");
    const controls = [];
    const warnings = /* @__PURE__ */ new Set();
    const issues = [];
    const stats = {};
    let media = [];
    const data = [];
    let screenProps = {};
    const labels = /* @__PURE__ */ new Set();
    sorted.forEach((root, i) => {
      var _a2, _b2;
      const r = new Converter(assets, __spreadProps(__spreadValues({}, o), { output: "screen", name: void 0, screenNames, responsive: o.responsive === "off" ? "smart" : o.responsive }), usedNames, mediaPool).convertFrame(root);
      if (i === sorted.length - 1 || !Object.keys(screenProps).length) screenProps = r.screenProps;
      r.warnings.forEach((w) => warnings.add(w));
      issues.push(...r.issues);
      for (const [k, v] of Object.entries(r.stats)) stats[k] = ((_a2 = stats[k]) != null ? _a2 : 0) + v;
      media = r.media;
      data.push(...(_b2 = r.data) != null ? _b2 : []);
      let label2 = deviceLabel(root.name, root.width);
      if (labels.has(label2)) label2 += Math.round(root.width);
      labels.add(label2);
      let wrapName = `con${label2}${base}`;
      for (let n = 2; usedNames.has(wrapName.toLowerCase()); n++) wrapName = `con${label2}${base}${n}`;
      usedNames.add(wrapName.toLowerCase());
      const conds = [];
      if (i > 0) conds.push(`Parent.Width >= ${cuts[i - 1]}`);
      if (i < sorted.length - 1) conds.push(`Parent.Width < ${cuts[i]}`);
      controls.push({
        name: wrapName,
        control: "GroupContainer@1.5.0",
        variant: "ManualLayout",
        props: {
          X: "0",
          Y: "0",
          Width: "Parent.Width",
          Height: "Parent.Height",
          Visible: conds.join(" && ") || "true"
        },
        children: r.controls
      });
    });
    for (let i = 0; i < sorted.length; i++) {
      const fill = new Converter(assets, o).solidFillOf(sorted[i]);
      if (fill) controls[i].props.Fill = fill;
    }
    return {
      kind: "screen",
      name,
      width: sorted[sorted.length - 1].width,
      height: sorted[sorted.length - 1].height,
      screenProps,
      controls,
      warnings: [
        `${name} holds ${sorted.length} layouts (${sorted.map((r) => Math.round(r.width)).join(", ")} px wide) and switches at ${cuts.join(", ")} px. Set App layout to Responsive (Settings > Display; older Studio: turn off Scale to fit) so the app follows the device width.`,
        ...warnings
      ],
      issues,
      stats,
      media,
      data
    };
  }
  function planGroupScreenNames(groups, taken) {
    const m = planScreenNames(
      groups.map((g) => {
        var _a;
        return { id: g[0].id, name: g.length > 1 ? groupScreenSource(g) : g[0].name, context: (_a = g[0].context) != null ? _a : null };
      }),
      taken
    );
    for (const g of groups) for (const f of g) m.set(f.id, m.get(g[0].id));
    return m;
  }

  // src/core/msapp-template.ts
  var MSAPP_TEMPLATE = { "Header.json": '{"DocVersion":"1.349","MinVersionToLoad":"1.349","MSAppStructureVersion":"2.4.0","LastSavedDateTimeUTC":"12/17/2026 01:10:56","AnalysisOptions":{"DataflowAnalysisEnabled":true,"DataflowAnalysisFlagStateToggledByUser":false}}', "Properties.json": '{\r\n  "Author": "",\r\n  "Name": "RjJQQVRlbXBsYXRl.msapp",\r\n  "Id": "2ff39846-bb28-402c-9acd-bd3f87708931",\r\n  "FileID": "5eab2399-744c-41f8-ad67-6cfb155f5153",\r\n  "LocalConnectionReferences": "{}",\r\n  "LocalDatabaseReferences": "",\r\n  "LibraryDependencies": "[]",\r\n  "AppPreviewFlagsMap": {\r\n    "delayloadscreens": true,\r\n    "errorhandling": true,\r\n    "enableappembeddingux": false,\r\n    "blockmovingcontrol": true,\r\n    "projectionmapping": true,\r\n    "usedisplaynamemetadata": true,\r\n    "usenonblockingonstartrule": true,\r\n    "useguiddatatypes": true,\r\n    "useexperimentalcdsconnector": true,\r\n    "useenforcesavedatalimits": true,\r\n    "webbarcodescanner": false,\r\n    "datatablev2control": false,\r\n    "nativecdsexperimental": true,\r\n    "delaycontrolrendering": true,\r\n    "useexperimentalsqlconnector": true,\r\n    "formuladataprefetch": true,\r\n    "generatedebugpublishedapp": false,\r\n    "keeprecentscreensloaded": false,\r\n    "aibuilderserviceenrollment": false,\r\n    "dynamicschema": false,\r\n    "enablerowscopeonetonexpand": false,\r\n    "herocontrols": false,\r\n    "classiccontrols": false,\r\n    "fluentv9controls": false,\r\n    "fluentv9controlspreview": true,\r\n    "onegrid": false,\r\n    "enablepcfmoderndatasets": true,\r\n    "optimizedforteamsmeeting": false,\r\n    "behaviorpropertyui": true,\r\n    "autocreateenvironmentvariables": false,\r\n    "externalmessage": false,\r\n    "enableonstartnavigate": false,\r\n    "enableexcelonlinebusinessv2connector": true,\r\n    "enableonstart": true,\r\n    "exportimportcomponents2": true,\r\n    "copyandmerge": false,\r\n    "allowmultiplescreensincanvaspages": false,\r\n    "enablecomponentscopeoldbehavior": false,\r\n    "enablecomponentnamemaps": false,\r\n    "enablecreateaformula": true,\r\n    "enablesaveloadcleardataonweb": true,\r\n    "rtlsupport": false,\r\n    "improvedtabstopbehavior": false,\r\n    "rtlinstudiopreview": false,\r\n    "cdsdataformatting": false,\r\n    "enablerpawarecomponentdependency": true,\r\n    "expandedsavedatasupport": true,\r\n    "appinsightserrortracing": false,\r\n    "appinstrumentationcorrelationtracing": false,\r\n    "powerfxv1": false,\r\n    "zeroalltabindexes": true,\r\n    "dataverseactionsenabled": true,\r\n    "pdffunction": false,\r\n    "packagemodernruntime": false,\r\n    "enablecopilotcontrol": false,\r\n    "disablem365copilot": false,\r\n    "showm365copilot": false,\r\n    "enablecopilotknowledgesource": false,\r\n    "enablecopilotanswercontrol": false,\r\n    "disableruntimepolicies": false,\r\n    "enablelegacybarcodescanner": false,\r\n    "enabledataverseoffline": false,\r\n    "mobilenativerendering": false,\r\n    "smartemaildatacard": false,\r\n    "enableupdateifdelegation": true,\r\n    "dataflowanalysisenabled": true,\r\n    "showclassicthemes": false,\r\n    "userdefinedtypes": true,\r\n    "enableeditinmcs": true,\r\n    "disablebehaviorreturntypecheck": false,\r\n    "commentgeneratedformulasv2": true,\r\n    "enablecanvasappruntimecopilot": false,\r\n    "offlineprofilegenerationemitscolumns": false,\r\n    "proactivecontrolrename": true,\r\n    "sharepointselectsenabled": false,\r\n    "adaptivepaging": false,\r\n    "optimizestartscreenpublishedappload": true,\r\n    "loadcomponentdefinitionsondemand": true,\r\n    "tabledoesntwraprecords": true,\r\n    "consistentreturnschemafortabularfunctions": true,\r\n    "supportcolumnnamesasidentifiers": true,\r\n    "powerfxdecimal": false,\r\n    "reservedkeywords": false,\r\n    "isemptyrequirestableargument": true,\r\n    "primaryoutputpropertycoerciondeprecated": true\r\n  },\r\n  "DocumentLayoutWidth": 1366,\r\n  "DocumentLayoutHeight": 768,\r\n  "DocumentLayoutOrientation": "landscape",\r\n  "DocumentLayoutScaleToFit": true,\r\n  "DocumentLayoutMaintainAspectRatio": true,\r\n  "DocumentLayoutLockOrientation": false,\r\n  "ShowStatusBar": false,\r\n  "OriginatingVersion": "1.349",\r\n  "DocumentAppType": "DesktopOrTablet",\r\n  "DocumentType": "App",\r\n  "AppCreationSource": "AppFromScratch",\r\n  "AppDescription": "",\r\n  "ManualOfflineProfileId": null,\r\n  "DefaultConnectedDataSourceMaxGetRowsCount": 500,\r\n  "ContainsThirdPartyPcfControls": false,\r\n  "ParserErrorCount": 0,\r\n  "BindingErrorCount": 0,\r\n  "ConnectionString": "",\r\n  "EnableInstrumentation": false,\r\n  "ControlCount": {},\r\n  "AnalysisLoadTime": 0.0840478\r\n}', "Controls/4.json": '{\r\n  "TopParent": {\r\n    "Type": "ControlInfo",\r\n    "Name": "Screen1",\r\n    "Template": {\r\n      "Id": "http://microsoft.com/appmagic/screen",\r\n      "Version": "1.0",\r\n      "LastModifiedTimestamp": "0",\r\n      "Name": "screen",\r\n      "FirstParty": true,\r\n      "IsPremiumPcfControl": false,\r\n      "IsCustomGroupControlTemplate": false,\r\n      "CustomGroupControlTemplateName": "",\r\n      "IsComponentDefinition": false,\r\n      "OverridableProperties": {}\r\n    },\r\n    "Index": 0,\r\n    "PublishOrderIndex": 0,\r\n    "VariantName": "",\r\n    "LayoutName": "",\r\n    "MetaDataIDKey": "",\r\n    "PersistMetaDataIDKey": false,\r\n    "IsFromScreenLayout": false,\r\n    "StyleName": "defaultScreenStyle",\r\n    "Parent": "",\r\n    "IsDataControl": false,\r\n    "AllowAccessToGlobals": true,\r\n    "OptimizeForDevices": "Off",\r\n    "IsGroupControl": false,\r\n    "IsAutoGenerated": false,\r\n    "Rules": [\r\n      {\r\n        "Property": "CopilotContext",\r\n        "Category": "Data",\r\n        "InvariantScript": "{ ScreenName: Self.Name }",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "CopilotPromptSuggestions",\r\n        "Category": "Data",\r\n        "InvariantScript": "[]",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Fill",\r\n        "Category": "Design",\r\n        "InvariantScript": "Color.White",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "ImagePosition",\r\n        "Category": "Design",\r\n        "InvariantScript": "ImagePosition.Fit",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Height",\r\n        "Category": "Design",\r\n        "InvariantScript": "Max(App.Height, App.MinScreenHeight)",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Width",\r\n        "Category": "Design",\r\n        "InvariantScript": "Max(App.Width, App.MinScreenWidth)",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Size",\r\n        "Category": "Design",\r\n        "InvariantScript": "1 + CountRows(App.SizeBreakpoints) - CountIf(App.SizeBreakpoints, Value >= Self.Width)",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Orientation",\r\n        "Category": "Design",\r\n        "InvariantScript": "If(Self.Width < Self.Height, Layout.Vertical, Layout.Horizontal)",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "LoadingSpinner",\r\n        "Category": "Design",\r\n        "InvariantScript": "LoadingSpinner.None",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "LoadingSpinnerColor",\r\n        "Category": "Design",\r\n        "InvariantScript": "App.Theme.Colors.Primary",\r\n        "RuleProviderType": "Unknown"\r\n      }\r\n    ],\r\n    "ControlPropertyState": [\r\n      "Fill",\r\n      "ImagePosition",\r\n      "Height",\r\n      "Width",\r\n      "Size",\r\n      "Orientation",\r\n      "LoadingSpinner",\r\n      "LoadingSpinnerColor",\r\n      "CopilotContext",\r\n      "CopilotPromptSuggestions"\r\n    ],\r\n    "IsLocked": false,\r\n    "ControlUniqueId": "4",\r\n    "Children": []\r\n  }\r\n}', "Controls/1.json": '{\r\n  "TopParent": {\r\n    "Type": "ControlInfo",\r\n    "Name": "App",\r\n    "Template": {\r\n      "Id": "http://microsoft.com/appmagic/appinfo",\r\n      "Version": "1.0",\r\n      "LastModifiedTimestamp": "0",\r\n      "Name": "appinfo",\r\n      "FirstParty": true,\r\n      "IsPremiumPcfControl": false,\r\n      "IsCustomGroupControlTemplate": false,\r\n      "CustomGroupControlTemplateName": "",\r\n      "IsComponentDefinition": false,\r\n      "OverridableProperties": {}\r\n    },\r\n    "Index": 0,\r\n    "PublishOrderIndex": 0,\r\n    "VariantName": "",\r\n    "LayoutName": "",\r\n    "MetaDataIDKey": "",\r\n    "PersistMetaDataIDKey": false,\r\n    "IsFromScreenLayout": false,\r\n    "StyleName": "",\r\n    "Parent": "",\r\n    "IsDataControl": true,\r\n    "AllowAccessToGlobals": true,\r\n    "OptimizeForDevices": "Off",\r\n    "IsGroupControl": false,\r\n    "IsAutoGenerated": false,\r\n    "Rules": [\r\n      {\r\n        "Property": "ConfirmExit",\r\n        "Category": "Data",\r\n        "InvariantScript": "false",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "BackEnabled",\r\n        "Category": "Data",\r\n        "InvariantScript": "true",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "MinScreenHeight",\r\n        "Category": "Design",\r\n        "InvariantScript": "320",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "MinScreenWidth",\r\n        "Category": "Design",\r\n        "InvariantScript": "320",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "Theme",\r\n        "Category": "Design",\r\n        "InvariantScript": "PowerAppsTheme",\r\n        "RuleProviderType": "Unknown"\r\n      },\r\n      {\r\n        "Property": "SizeBreakpoints",\r\n        "Category": "ConstantData",\r\n        "InvariantScript": "[600, 900, 1200]",\r\n        "RuleProviderType": "Unknown"\r\n      }\r\n    ],\r\n    "ControlPropertyState": [\r\n      "MinScreenHeight",\r\n      "MinScreenWidth",\r\n      "ConfirmExit",\r\n      "SizeBreakpoints",\r\n      "BackEnabled",\r\n      "Theme"\r\n    ],\r\n    "IsLocked": false,\r\n    "ControlUniqueId": "1",\r\n    "Children": [\r\n      {\r\n        "Type": "ControlInfo",\r\n        "Name": "Host",\r\n        "HasDynamicProperties": false,\r\n        "Template": {\r\n          "Id": "http://microsoft.com/appmagic/hostcontrol",\r\n          "Version": "1.6.0",\r\n          "LastModifiedTimestamp": "0",\r\n          "Name": "hostControl",\r\n          "FirstParty": true,\r\n          "IsPremiumPcfControl": false,\r\n          "IsCustomGroupControlTemplate": false,\r\n          "CustomGroupControlTemplateName": "",\r\n          "IsComponentDefinition": false,\r\n          "HostType": "Default",\r\n          "OverridableProperties": {}\r\n        },\r\n        "Index": 0,\r\n        "PublishOrderIndex": 0,\r\n        "VariantName": "DefaultHostControlVariant",\r\n        "LayoutName": "",\r\n        "MetaDataIDKey": "",\r\n        "PersistMetaDataIDKey": false,\r\n        "IsFromScreenLayout": false,\r\n        "StyleName": "",\r\n        "Parent": "App",\r\n        "IsDataControl": true,\r\n        "AllowAccessToGlobals": true,\r\n        "OptimizeForDevices": "Off",\r\n        "IsGroupControl": false,\r\n        "IsAutoGenerated": false,\r\n        "Rules": [\r\n          {\r\n            "Property": "OnNew",\r\n            "Category": "Behavior",\r\n            "InvariantScript": "false",\r\n            "RuleProviderType": "Unknown"\r\n          },\r\n          {\r\n            "Property": "OnEdit",\r\n            "Category": "Behavior",\r\n            "InvariantScript": "false",\r\n            "RuleProviderType": "Unknown"\r\n          },\r\n          {\r\n            "Property": "OnView",\r\n            "Category": "Behavior",\r\n            "InvariantScript": "false",\r\n            "RuleProviderType": "Unknown"\r\n          },\r\n          {\r\n            "Property": "OnSave",\r\n            "Category": "Behavior",\r\n            "InvariantScript": "false",\r\n            "RuleProviderType": "Unknown"\r\n          },\r\n          {\r\n            "Property": "OnCancel",\r\n            "Category": "Behavior",\r\n            "InvariantScript": "false",\r\n            "RuleProviderType": "Unknown"\r\n          }\r\n        ],\r\n        "ControlPropertyState": [\r\n          "OnNew",\r\n          "OnEdit",\r\n          "OnView",\r\n          "OnSave",\r\n          "OnCancel"\r\n        ],\r\n        "IsLocked": false,\r\n        "ControlUniqueId": "3",\r\n        "Children": []\r\n      }\r\n    ]\r\n  }\r\n}', "References/Themes.json": `{\r
  "CurrentTheme": "modernesqueTheme",\r
  "CustomThemes": [\r
    {\r
      "name": "defaultTheme",\r
      "palette": [\r
        {\r
          "name": "ScreenBkgColor",\r
          "value": "%Color.RESERVED%.White",\r
          "type": "c"\r
        },\r
        {\r
          "name": "InvertedBkgColor",\r
          "value": "RGBA(56, 96, 178, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor1",\r
          "value": "RGBA(56, 96, 178, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor2",\r
          "value": "RGBA(0, 18, 107, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor3",\r
          "value": "RGBA(186, 202, 226, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor1Light",\r
          "value": "RGBA(56, 96, 178, .2)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor2Light",\r
          "value": "RGBA(0, 18, 107, .2)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor3Light",\r
          "value": "RGBA(186, 202, 226, .2)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "PrimaryColor3Fade",\r
          "value": "ColorFade(RGBA(186, 202, 226, 1), 70%)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "Transparency",\r
          "value": "RGBA(0, 0, 0, 0)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TextMainColor",\r
          "value": "RGBA(0, 0, 0, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TextMainColorInverted",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TextLinkColor",\r
          "value": "RGBA(0, 134, 208, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TextFooterFontColor",\r
          "value": "RGBA(117, 117, 117, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "InputBkgColor",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "InputTextColor",\r
          "value": "RGBA(0, 0, 0, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "InputBorderColor",\r
          "value": "RGBA(0, 18, 107, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "RailBkgColor",\r
          "value": "RGBA(128, 130, 133, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "HandleBkgColor",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "InnerCircleBkgColor",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DisabledBorderColor",\r
          "value": "RGBA(166, 166, 166, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DisabledTextMainColor",\r
          "value": "RGBA(166, 166, 166, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DisabledInputBkgColor",\r
          "value": "RGBA(244, 244, 244, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DisabledButtonBkgColor",\r
          "value": "RGBA(244, 244, 244, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "HoverButtonBkgColor",\r
          "value": "ColorFade(RGBA(56, 96, 178, 1), -20%)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "HoverCancelButtonBkgColor",\r
          "value": "ColorFade(RGBA(62, 96, 170, 1), 20%)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "HoverInputBkgColor",\r
          "value": "RGBA(186, 202, 226, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "OverlayBkgColor",\r
          "value": "RGBA(0, 0, 0, 0.4)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedInfoColor",\r
          "value": "RGBA(0, 134, 208, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedSuccessColor",\r
          "value": "RGBA(141, 198, 63, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedWarningColor",\r
          "value": "RGBA(252, 219, 2, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedErrorColor",\r
          "value": "RGBA(246, 88, 16, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedCriticalErrorColor",\r
          "value": "RGBA(168, 0, 0, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedDisabledStatusColor",\r
          "value": "RGBA(193, 193, 193, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedWhiteColor",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedGrayColor",\r
          "value": "RGBA(240, 240, 240, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedBlackColor",\r
          "value": "RGBA(47, 41, 43, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ReservedChartColorSet",\r
          "value": "[RGBA(49, 130, 93, 1),RGBA(48,166,103, 1), RGBA(94,193,108,1), RGBA(246,199,144,1), RGBA(247,199,114,1), RGBA(247,180,91,1), RGBA(246,143,100,1), RGBA(212,96,104,1), RGBA(148, 110, 176, 1), RGBA(118, 154, 204, 1), RGBA(96, 197, 234, 1)]",\r
          "type": "![]"\r
        },\r
        {\r
          "name": "TextBodyFontWeight",\r
          "value": "%FontWeight.RESERVED%.Normal",\r
          "type": "e"\r
        },\r
        {\r
          "name": "TextEmphasisFontWeight",\r
          "value": "%FontWeight.RESERVED%.Semibold",\r
          "type": "e"\r
        },\r
        {\r
          "name": "TextBodyFontFace",\r
          "value": "%Font.RESERVED%.'Open Sans'",\r
          "type": "e"\r
        },\r
        {\r
          "name": "InputBorderThickness",\r
          "value": "2",\r
          "type": "n"\r
        },\r
        {\r
          "name": "InputFocusedBorderThickness",\r
          "value": "4",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextHeaderFontSize",\r
          "value": "18",\r
          "phoneValue": "27",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextTitleFontSize",\r
          "value": "20",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextSubtitleFontSize",\r
          "value": "18",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextContentFontSize",\r
          "value": "16",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextTitleFontSize_galleryLayouts_ver5",\r
          "value": "14",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextSubtitleFontSize_galleryLayouts_ver5",\r
          "value": "12",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextContentFontSize_galleryLayouts_ver5",\r
          "value": "12",\r
          "type": "n"\r
        },\r
        {\r
          "name": "DividerColor2020",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TextTitleColor_galleryLayouts_ver5",\r
          "value": "RGBA(50, 49, 48, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "TableNameLabelPadding_copilotAppSinglePage",\r
          "value": "16",\r
          "type": "n"\r
        },\r
        {\r
          "name": "SearchContainerFill_copilotAppPage",\r
          "value": "RGBA(245, 245, 245, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "ContainerRadius",\r
          "value": "4",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextHeaderFontSize2020",\r
          "value": "16",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextEmphasisFontSize",\r
          "value": "15",\r
          "phoneValue": "24",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextBodyFontSize",\r
          "value": "13",\r
          "phoneValue": "21",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextFooterFontSize",\r
          "value": "11",\r
          "phoneValue": "18",\r
          "type": "n"\r
        },\r
        {\r
          "name": "TextMiniFontSize",\r
          "value": "9",\r
          "phoneValue": "15",\r
          "type": "n"\r
        },\r
        {\r
          "name": "IconFillColorInverted",\r
          "value": "RGBA(255, 255, 255, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "IconPressedFillColorInverted",\r
          "value": "RGBA(255, 255, 255, 0.3)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DatePickerSelectedColor",\r
          "value": "RGBA(37, 70, 148, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DatePickerHeaderColor",\r
          "value": "RGBA(68, 97, 165, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "NoAttachmentPaddingLeft",\r
          "value": "12",\r
          "phoneValue": "20",\r
          "type": "n"\r
        },\r
        {\r
          "name": "DefaultSize",\r
          "value": "14",\r
          "phoneValue": "24",\r
          "type": "n"\r
        },\r
        {\r
          "name": "DefaultSize2",\r
          "value": "13",\r
          "type": "n"\r
        },\r
        {\r
          "name": "DropTargetBorderColor",\r
          "value": "RGBA(0, 0, 0, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DropTargetBackgroundColor",\r
          "value": "RGBA(255, 255, 255, 0.8)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DropTargetTextColor",\r
          "value": "RGBA(0, 0, 0, 1)",\r
          "type": "c"\r
        },\r
        {\r
          "name": "DropTargetBorderThickness",\r
          "value": "2",\r
          "type": "n"\r
        }\r
      ],\r
      "styles": [\r
        {\r
          "name": "defaultScreenStyle",\r
          "controlTemplateName": "screen",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ScreenBkgColor%"\r
            },\r
            {\r
              "property": "LoadingSpinnerColor",\r
              "value": "%Palette.PrimaryColor1%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "LineHeight",\r
              "value": "1.2"\r
            },\r
            {\r
              "property": "Overflow",\r
              "value": "%Overflow.RESERVED%.Hidden"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "5"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "basicNoSizeLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "basicNoSizeInvertedBkgLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "basicNoSizeWeightColorLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "invertedBkgHeaderLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextHeaderFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "invertedBkgTitleLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextTitleFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "linkLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextLinkColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "headerLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextHeaderFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "subHeaderLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "titleLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextTitleFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "overlayTitleLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextTitleFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "subtitleLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextSubtitleFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "overlaySubtitleLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextSubtitleFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "contentLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextContentFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "titleLabelStyle_galleryLayouts_ver5",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextTitleColor_galleryLayouts_ver5%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextTitleFontSize_galleryLayouts_ver5%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "subtitleLabelStyle_galleryLayouts_ver5",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextSubtitleFontSize_galleryLayouts_ver5%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "contentLabelStyle_galleryLayouts_ver5",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextContentFontSize_galleryLayouts_ver5%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "dividerStyle2020",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.DividerColor2020%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "tableNameLabelStyle_copilotAppSinglePage",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedWhiteColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "%Palette.TableNameLabelPadding_copilotAppSinglePage%"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "%Palette.TableNameLabelPadding_copilotAppSinglePage%"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "%Palette.TableNameLabelPadding_copilotAppSinglePage%"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "%Palette.TableNameLabelPadding_copilotAppSinglePage%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "containerStyle_copilotAppPage",\r
          "controlTemplateName": "groupContainer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DropShadow",\r
              "value": "%DropShadow.RESERVED%.None"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "searchContainerStyle_copilotAppPage",\r
          "controlTemplateName": "groupContainer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.SearchContainerFill_copilotAppPage%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "searchInputStyle_copilotAppPage",\r
          "controlTemplateName": "text",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.None"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.Transparency%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.Transparency%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.Transparency%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "searchIconStyle_copilotAppPage",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.Transparency%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "headerIconStyle_copilotAppSinglePage",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedWhiteColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "accentLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "LineHeight",\r
              "value": "1.2"\r
            },\r
            {\r
              "property": "Overflow",\r
              "value": "%Overflow.RESERVED%.Hidden"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "5"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "pickerEmphasisLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "pickerEmphasisWithAccentLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "pickerEmphasisSecondaryLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextFooterFontColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "footerAccentLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextFooterFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "footerLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextFooterFontColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextFooterFontSize%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "LineHeight",\r
              "value": "1.2"\r
            },\r
            {\r
              "property": "Overflow",\r
              "value": "%Overflow.RESERVED%.Hidden"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "5"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "miniLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextMiniFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "miniInvertedBkgLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextMiniFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "disabledLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedDisabledStatusColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "infoLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextLinkColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "successLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedSuccessColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "warningLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedWarningColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "errorLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedErrorColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "criticalErrorLabelStyle",\r
          "controlTemplateName": "label",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedCriticalErrorColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "LineHeight",\r
              "value": "1.2"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "Overflow",\r
              "value": "%Overflow.RESERVED%.Hidden"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.DefaultSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultToggleSwitchStyle",\r
          "controlTemplateName": "toggleSwitch",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "HandleFill",\r
              "value": "%Palette.HandleBkgColor%"\r
            },\r
            {\r
              "property": "FalseFill",\r
              "value": "%Palette.RailBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "TrueFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "FalseHoverFill",\r
              "value": "ColorFade(Self.FalseFill, 15%)"\r
            },\r
            {\r
              "property": "TrueHoverFill",\r
              "value": "ColorFade(Self.TrueFill, 15%)"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -15%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultRatingStyle",\r
          "controlTemplateName": "rating",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "RatingFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultCheckboxStyle",\r
          "controlTemplateName": "checkbox",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "CheckboxBackgroundFill",\r
              "value": "%Palette.InnerCircleBkgColor%"\r
            },\r
            {\r
              "property": "CheckboxBorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "CheckmarkFill",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -30%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 30%)"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "RGBA(186, 186, 186, 1)"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "RGBA(70, 68, 64, 1)"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -30%)"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "ColorFade(Self.Fill, 30%)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "0"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultRadioStyle",\r
          "controlTemplateName": "radio",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "RadioBackgroundFill",\r
              "value": "%Palette.InnerCircleBkgColor%"\r
            },\r
            {\r
              "property": "RadioBorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "RadioSelectionFill",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "RGBA(186, 186, 186, 1)"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Align",\r
              "value": "%Align.RESERVED%.Left"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultListboxStyle",\r
          "controlTemplateName": "listbox",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledSelectionColor",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "DisabledSelectionFill",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "SelectionColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "SelectionFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "RGBA(186, 186, 186, 1)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(242, 242, 242, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.HoverBorderColor"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "0"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultDropdownStyle",\r
          "controlTemplateName": "dropdown",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "ChevronBackground",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "ChevronFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronHoverBackground",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "ChevronHoverFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronDisabledBackground",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ChevronDisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "SelectionColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "SelectionFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.HoverBorderColor"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "10"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultComboBoxStyle",\r
          "controlTemplateName": "combobox",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "ChevronBackground",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "ChevronFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronHoverBackground",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "ChevronHoverFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronDisabledBackground",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ChevronDisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "SelectionColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "SelectionFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.HoverBorderColor"\r
            },\r
            {\r
              "property": "MoreItemsButtonColor",\r
              "value": "Self.ChevronBackground"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultAttachmentsStyle",\r
          "controlTemplateName": "attachments",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "ItemColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ItemFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "ItemHoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "ItemHoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "ItemSpacing",\r
              "value": "0"\r
            },\r
            {\r
              "property": "NoAttachmentsColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "NoAttachmentsPaddingLeft",\r
              "value": "%Palette.NoAttachmentPaddingLeft%"\r
            },\r
            {\r
              "property": "DropTargetBorderThickness",\r
              "value": "%Palette.DropTargetBorderThickness%"\r
            },\r
            {\r
              "property": "DropTargetBorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Dotted"\r
            },\r
            {\r
              "property": "DropTargetBorderColor",\r
              "value": "%Palette.DropTargetBorderColor%"\r
            },\r
            {\r
              "property": "DropTargetBackgroundColor",\r
              "value": "%Palette.DropTargetBackgroundColor%"\r
            },\r
            {\r
              "property": "DropTargetTextColor",\r
              "value": "%Palette.DropTargetTextColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultDatePickerStyle",\r
          "controlTemplateName": "datepicker",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "IconFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "IconBackground",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "SelectedDateFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "HoverDateFill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "CalendarHeaderFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.DefaultSize%"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "12"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultLookupStyle",\r
          "controlTemplateName": "lookup",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "ChevronBackground",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "ChevronFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronHoverBackground",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "ChevronHoverFill",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "ChevronDisabledBackground",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ChevronDisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "SelectionColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "SelectionFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.HoverBorderColor"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "FooterSize",\r
              "value": "Self.Size - 3"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultTextStyle",\r
          "controlTemplateName": "text",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "5"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "5"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "5"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.HoverBorderColor"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Align",\r
              "value": "%Align.RESERVED%.Left"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "searchTextStyle",\r
          "controlTemplateName": "text",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.None"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "%Palette.InputBorderThickness%"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "%Palette.InputFocusedBorderThickness%"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultSliderStyle",\r
          "controlTemplateName": "slider",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "HandleFill",\r
              "value": "%Palette.HandleBkgColor%"\r
            },\r
            {\r
              "property": "RailFill",\r
              "value": "%Palette.RailBkgColor%"\r
            },\r
            {\r
              "property": "ValueFill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "HandleHoverFill",\r
              "value": "Self.HandleFill"\r
            },\r
            {\r
              "property": "HandleActiveFill",\r
              "value": "Self.HandleFill"\r
            },\r
            {\r
              "property": "RailHoverFill",\r
              "value": "ColorFade(Self.RailFill, 15%)"\r
            },\r
            {\r
              "property": "ValueHoverFill",\r
              "value": "ColorFade(Self.ValueFill, 15%)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -30%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 30%)"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultButtonStyle",\r
          "controlTemplateName": "button",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "4"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Align",\r
              "value": "%Align.RESERVED%.Center"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "cancelButtonStyle",\r
          "controlTemplateName": "button",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "rezervedOkButtonStyle",\r
          "controlTemplateName": "button",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedWhiteColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ReservedInfoColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "rezervedCancelButtonStyle",\r
          "controlTemplateName": "button",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.ReservedInfoColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ReservedWhiteColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultLineChartStyle",\r
          "controlTemplateName": "lineChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "%Palette.ReservedChartColorSet%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -30%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 30%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Font.RESERVED%.'Open Sans'"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "11"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "monochromeAccentLineChartStyle",\r
          "controlTemplateName": "lineChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "[%Palette.PrimaryColor1%]"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultPieChartStyle",\r
          "controlTemplateName": "pieChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "%Palette.ReservedChartColorSet%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -30%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 30%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Font.RESERVED%.'Open Sans'"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "10"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "monochromeAccentPieChartStyle",\r
          "controlTemplateName": "pieChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "[%Palette.PrimaryColor1%]"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultBarChartStyle",\r
          "controlTemplateName": "barChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "%Palette.ReservedChartColorSet%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -30%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 30%)"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "10"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Font.RESERVED%.'Open Sans'"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "monochromeAccentBarChartStyle",\r
          "controlTemplateName": "barChart",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "ItemColorSet",\r
              "value": "[%Palette.PrimaryColor1%]"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultLegendStyle",\r
          "controlTemplateName": "legend",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextFooterFontSize%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "RGBA(0, 0, 0, 1)"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.BorderColor"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "Self.BorderColor"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "separatorShapeStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultVideoPlaybackStyle",\r
          "controlTemplateName": "videoPlayback",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultTimerStyle",\r
          "controlTemplateName": "timer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 70%)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "4"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "ColorFade(Self.Fill, 90%)"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "ColorFade(Self.Fill, 70%)"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.DefaultSize2%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultTriangleStyle",\r
          "controlTemplateName": "triangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultStarStyle",\r
          "controlTemplateName": "star",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultPentagonStyle",\r
          "controlTemplateName": "pentagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultPartialCircleStyle",\r
          "controlTemplateName": "partialCircle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultOctagonStyle",\r
          "controlTemplateName": "octagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultHexagonStyle",\r
          "controlTemplateName": "hexagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary2HexagonStyle",\r
          "controlTemplateName": "hexagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3HexagonStyle",\r
          "controlTemplateName": "hexagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3FadeHexagonStyle",\r
          "controlTemplateName": "hexagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3Fade%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "screenHexagonStyle",\r
          "controlTemplateName": "hexagon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ScreenBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultCircleStyle",\r
          "controlTemplateName": "circle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary2CircleStyle",\r
          "controlTemplateName": "circle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3CircleStyle",\r
          "controlTemplateName": "circle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3FadeCircleStyle",\r
          "controlTemplateName": "circle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3Fade%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultArrowStyle",\r
          "controlTemplateName": "arrow",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultIconStyle",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "ColorFade(Self.Color, -20%)"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "ColorFade(Self.Color, 20%)"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -20%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary1IconStyle",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3IconStyle",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "invertedBkgHeaderIconStyle",\r
          "controlTemplateName": "icon",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.IconFillColorInverted%"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "%Palette.IconPressedFillColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultMicrophoneStyle",\r
          "controlTemplateName": "microphone",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "RGBA(186, 186, 186, 1)"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -15%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 15%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(119, 119, 119, 1)"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultBarcodeStyle",\r
          "controlTemplateName": "barcode",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultGroupContainerStyle",\r
          "controlTemplateName": "groupContainer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "%Palette.ContainerRadius%"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "%Palette.ContainerRadius%"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "%Palette.ContainerRadius%"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "%Palette.ContainerRadius%"\r
            },\r
            {\r
              "property": "DropShadow",\r
              "value": "%DropShadow.RESERVED%.Light"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultBarcodeScannerStyle",\r
          "controlTemplateName": "barcodeScanner",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "4"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Align",\r
              "value": "%Align.RESERVED%.Center"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultCameraStyle",\r
          "controlTemplateName": "camera",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultInkControlStyle",\r
          "controlTemplateName": "inkControl",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "2"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultImportStyle",\r
          "controlTemplateName": "import",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -20%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "4"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -20%)"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultImageStyle",\r
          "controlTemplateName": "image",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledButtonBkgColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "RGBA(0, 0, 0, 0)"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -20%)"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "ColorFade(Self.Fill, 20%)"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "0"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "0"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -20%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "PaddingTop",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingRight",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingBottom",\r
              "value": "0"\r
            },\r
            {\r
              "property": "PaddingLeft",\r
              "value": "0"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultHtmlViewerStyle",\r
          "controlTemplateName": "htmlviewer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "typedDataCardHtmlViewerStyle",\r
          "controlTemplateName": "htmlviewer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "%Palette.DisabledBorderColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextLinkColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultExportStyle",\r
          "controlTemplateName": "export",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextEmphasisFontWeight%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "%Palette.DisabledInputBkgColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.HoverButtonBkgColor%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextEmphasisFontSize%"\r
            },\r
            {\r
              "property": "RadiusTopLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusTopRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomLeft",\r
              "value": "10"\r
            },\r
            {\r
              "property": "RadiusBottomRight",\r
              "value": "10"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "ColorFade(Self.Fill, -15%)"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -20%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "4"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -20%)"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultAddMediaStyle",\r
          "controlTemplateName": "addMedia",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Color",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Font.RESERVED%.'Open Sans'"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "11"\r
            },\r
            {\r
              "property": "Italic",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Underline",\r
              "value": "false"\r
            },\r
            {\r
              "property": "Strikethrough",\r
              "value": "false"\r
            },\r
            {\r
              "property": "DisabledBorderColor",\r
              "value": "RGBA(56, 56, 56, 1)"\r
            },\r
            {\r
              "property": "PressedBorderColor",\r
              "value": "ColorFade(Self.BorderColor, -20%)"\r
            },\r
            {\r
              "property": "HoverBorderColor",\r
              "value": "ColorFade(Self.BorderColor, 20%)"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "RGBA(186, 186, 186, 1)"\r
            },\r
            {\r
              "property": "PressedColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "Self.Color"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "RGBA(119, 119, 119, 1)"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "ColorFade(Self.Fill, -20%)"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "ColorFade(Self.Fill, 20%)"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%FontWeight.RESERVED%.Semibold"\r
            },\r
            {\r
              "property": "Align",\r
              "value": "%Align.RESERVED%.Center"\r
            },\r
            {\r
              "property": "VerticalAlign",\r
              "value": "%VerticalAlign.RESERVED%.Middle"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultAudioPlaybackStyle",\r
          "controlTemplateName": "audioPlayback",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultRectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "DisabledFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "PressedFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "Self.Fill"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "FocusedBorderThickness",\r
              "value": "2"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary2RectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3RectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "primary3FadeRectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.PrimaryColor3Fade%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "grayRectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ReservedGrayColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "invertedBackgroundRectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.InvertedBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "overlayRectangleStyle",\r
          "controlTemplateName": "rectangle",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.OverlayBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultTypedDataCardStyle",\r
          "controlTemplateName": "typedDataCard",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultEntityFormStyle",\r
          "controlTemplateName": "entityForm",\r
          "propertyValuesMap": [\r
            {\r
              "property": "TextColor",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "InputTextColor",\r
              "value": "%Palette.InputTextColor%"\r
            },\r
            {\r
              "property": "DisabledTextColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "PrimaryColor1",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "PrimaryColor2",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "PrimaryColor3",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "InputBackgroundColor",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Font.RESERVED%.'Open Sans'"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%FontWeight.RESERVED%.Normal"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultDataGridStyle",\r
          "controlTemplateName": "dataGrid",\r
          "propertyValuesMap": [\r
            {\r
              "property": "LinkColor",\r
              "value": "%Palette.TextLinkColor%"\r
            },\r
            {\r
              "property": "PrimaryColor1",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "PrimaryColor2",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "PrimaryColor3",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "InvertedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "SelectedFill",\r
              "value": "%Palette.PrimaryColor1Light%"\r
            },\r
            {\r
              "property": "SelectedColor",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.PrimaryColor3Light%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "InputFill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "HeadingFont",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "HeadingFontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HeadingSize",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "HeadingColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "HeadingFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultPowerbiStyle",\r
          "controlTemplateName": "powerbi",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultMicrosoftStreamPlaybackStyle",\r
          "controlTemplateName": "microsoftStreamPlayback",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "BorderStyle",\r
              "value": "%BorderStyle.RESERVED%.Solid"\r
            },\r
            {\r
              "property": "BorderThickness",\r
              "value": "0"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ScreenBkgColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultFormStyle",\r
          "controlTemplateName": "form",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultFormViewerStyle",\r
          "controlTemplateName": "formViewer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultPdfViewerStyle",\r
          "controlTemplateName": "pdfViewer",\r
          "propertyValuesMap": [\r
            {\r
              "property": "Fill",\r
              "value": "%Palette.ScreenBkgColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultGalleryStyle",\r
          "controlTemplateName": "gallery",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultRichTextEditorStyle",\r
          "controlTemplateName": "richTextEditor",\r
          "propertyValuesMap": [\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            }\r
          ]\r
        },\r
        {\r
          "name": "defaultDataTableStyle",\r
          "controlTemplateName": "dataTable",\r
          "propertyValuesMap": [\r
            {\r
              "property": "LinkColor",\r
              "value": "%Palette.TextLinkColor%"\r
            },\r
            {\r
              "property": "PrimaryColor1",\r
              "value": "%Palette.PrimaryColor1%"\r
            },\r
            {\r
              "property": "PrimaryColor2",\r
              "value": "%Palette.PrimaryColor2%"\r
            },\r
            {\r
              "property": "PrimaryColor3",\r
              "value": "%Palette.PrimaryColor3%"\r
            },\r
            {\r
              "property": "Color",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "InvertedColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "DisabledColor",\r
              "value": "%Palette.DisabledTextMainColor%"\r
            },\r
            {\r
              "property": "SelectedFill",\r
              "value": "%Palette.PrimaryColor1Light%"\r
            },\r
            {\r
              "property": "SelectedColor",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "HoverFill",\r
              "value": "%Palette.PrimaryColor3Light%"\r
            },\r
            {\r
              "property": "HoverColor",\r
              "value": "%Palette.TextMainColor%"\r
            },\r
            {\r
              "property": "BorderColor",\r
              "value": "%Palette.InputBorderColor%"\r
            },\r
            {\r
              "property": "InputFill",\r
              "value": "%Palette.InputBkgColor%"\r
            },\r
            {\r
              "property": "Font",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "FontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "Size",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "HeadingFont",\r
              "value": "%Palette.TextBodyFontFace%"\r
            },\r
            {\r
              "property": "HeadingFontWeight",\r
              "value": "%Palette.TextBodyFontWeight%"\r
            },\r
            {\r
              "property": "HeadingSize",\r
              "value": "%Palette.TextBodyFontSize%"\r
            },\r
            {\r
              "property": "HeadingColor",\r
              "value": "%Palette.TextMainColorInverted%"\r
            },\r
            {\r
              "property": "HeadingFill",\r
              "value": "%Palette.PrimaryColor1%"\r
            }\r
          ]\r
        }\r
      ]\r
    }\r
  ]\r
}`, "References/DataSources.json": '{\r\n  "DataSources": []\r\n}', "References/ModernThemes.json": '{\r\n  "Themes": [\r\n    {\r\n      "EntityName": "PowerAppsTheme",\r\n      "ThemeName": "PowerAppsTheme"\r\n    }\r\n  ]\r\n}', "References/Resources.json": '{\r\n  "Resources": []\r\n}', "References/Templates.json": '{\r\n  "UsedTemplates": []\r\n}', "Resources/PublishInfo.json": '{"AppName":"F2PATemplate","BackgroundColor":"RGBA(0,176,240,1)","PublishTarget":"player","LogoFileName":"","IconColor":"RGBA(255,255,255,1)","IconName":"Edit","PublishResourcesLocally":false,"PublishDataLocally":false,"UserLocale":"en-US"}' };

  // src/core/msapp.ts
  var enc = {
    encode(s) {
      const out = [];
      for (let i = 0; i < s.length; i++) {
        let c = s.charCodeAt(i);
        if (c >= 55296 && c < 56320 && i + 1 < s.length) {
          const d = s.charCodeAt(i + 1);
          if (d >= 56320 && d < 57344) {
            c = 65536 + (c - 55296 << 10) + (d - 56320);
            i++;
          }
        }
        if (c < 128) out.push(c);
        else if (c < 2048) out.push(192 | c >> 6, 128 | c & 63);
        else if (c < 65536) out.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
        else out.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63);
      }
      return new Uint8Array(out);
    }
  };
  function uuid() {
    const c = globalThis.crypto;
    if (c == null ? void 0 : c.randomUUID) return c.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
      const r = Math.random() * 16 | 0;
      return (ch === "x" ? r : r & 3 | 8).toString(16);
    });
  }
  function b64(s) {
    var _a, _b;
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const b = enc.encode(s);
    let out = "";
    for (let i = 0; i < b.length; i += 3) {
      const n = b[i] << 16 | ((_a = b[i + 1]) != null ? _a : 0) << 8 | ((_b = b[i + 2]) != null ? _b : 0);
      out += A[n >> 18 & 63] + A[n >> 12 & 63] + (i + 1 < b.length ? A[n >> 6 & 63] : "=") + (i + 2 < b.length ? A[n & 63] : "=");
    }
    return out;
  }
  var SRC_HEADER = "# Generated from Figma by figma-to-powerapps.\n";
  function appSource(formulas, start) {
    let out = "App:\n  Properties:\n";
    const f = (formulas != null ? formulas : "").trimEnd();
    if (f) {
      out += "    Formulas: |-\n" + f.split("\n").map((l, i) => "      " + (i === 0 ? "=" : "") + l).join("\n") + "\n";
    }
    const onStart = themeOnStart(formulas);
    if (onStart) out += `    OnStart: =${onStart}
`;
    out += `    StartScreen: =${start}
`;
    out += "    Theme: =PowerAppsTheme\n";
    return SRC_HEADER + out;
  }
  function msappFiles(o) {
    var _a, _b, _c, _d;
    if (!o.screens.length) throw new Error("No screens to put in the app.");
    const screens = o.screens.filter((s) => s.kind === "screen");
    if (screens.length !== o.screens.length) throw new Error("A whole app needs Screen output, not Container.");
    const responsive = o.responsive !== false;
    const first = screens[0];
    const width = Math.round((_a = o.width) != null ? _a : first.width);
    const height = Math.round((_b = o.height) != null ? _b : first.height);
    const now = (_c = o.now) != null ? _c : /* @__PURE__ */ new Date();
    const ids = (_d = o.ids) != null ? _d : { app: uuid(), file: uuid() };
    const files = __spreadValues({}, MSAPP_TEMPLATE);
    const props2 = JSON.parse(files["Properties.json"]);
    props2.Name = b64(o.appName) + ".msapp";
    props2.Id = ids.app;
    props2.FileID = ids.file;
    props2.DocumentLayoutScaleToFit = !responsive;
    props2.DocumentLayoutMaintainAspectRatio = !responsive;
    if (!responsive) {
      props2.DocumentLayoutWidth = width;
      props2.DocumentLayoutHeight = height;
      props2.DocumentLayoutOrientation = width >= height ? "landscape" : "portrait";
    }
    props2.DocumentAppType = width < 600 && !responsive ? "Phone" : "DesktopOrTablet";
    props2.ControlCount = {};
    files["Properties.json"] = JSON.stringify(props2);
    const pub = JSON.parse(files["Resources/PublishInfo.json"]);
    pub.AppName = o.appName;
    files["Resources/PublishInfo.json"] = JSON.stringify(pub);
    for (const k of Object.keys(files)) if (k.startsWith("Controls/") && k !== "Controls/1.json") delete files[k];
    files["Src/App.pa.yaml"] = appSource(o.formulas, first.name);
    const known = new Set(screens.map((s) => s.name));
    const fixNav = (y) => y.replace(/Navigate\(([A-Za-z_][A-Za-z0-9_]*), ScreenTransition\.None\)/g, (m, t) => known.has(t) ? m : `Notify("Add the ${t} screen to make this work.", NotificationType.Information)`);
    for (const s of screens) files[`Src/${s.name}.pa.yaml`] = SRC_HEADER + fixNav(toYaml(s, false));
    files["Src/_EditorState.pa.yaml"] = SRC_HEADER + "EditorState:\n  ScreensOrder:\n" + screens.map((s) => `    - ${s.name}
`).join("");
    files["packed.json"] = JSON.stringify(
      {
        PackedStructureVersion: "0.1",
        LastPackedDateTimeUtc: now.toISOString().replace(/\.\d+Z$/, "Z"),
        PackingClient: { Name: "figma-to-powerapps", Version: "0.4.0" },
        LoadConfiguration: { LoadFromYaml: true }
      },
      null,
      2
    );
    return Object.entries(files).map(([name, text]) => ({ name, data: enc.encode(text) }));
  }
  function buildMsapp(o) {
    return zipStore(msappFiles(o), o.now);
  }
  var CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    let c = 4294967295;
    for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  function zipStore(files, when = /* @__PURE__ */ new Date()) {
    const dosTime = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1;
    const dosDate = when.getFullYear() - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = f.data;
      const crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 67324752, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 2048, true);
      h.setUint16(10, dosTime, true);
      h.setUint16(12, dosDate, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true);
      h.setUint32(22, data.length, true);
      h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 33639248, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 2048, true);
      c.setUint16(12, dosTime, true);
      c.setUint16(14, dosDate, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true);
      c.setUint32(24, data.length, true);
      c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const size = central.reduce((s, p) => s + p.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 101010256, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, size, true);
    e.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of all) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  // src/core/snapshot.ts
  var SNAPSHOT_FORMAT = "figma2pa-snapshot";

  // src/core/designcheck.ts
  var HUGE_IMAGE_PX = 3e3;
  var INTERACTIVE = ["button", "input", "dropdown", "toggle", "checkbox", "datepicker"];
  var ROLE_NAME = {
    button: "button",
    input: "text input",
    dropdown: "dropdown",
    toggle: "toggle",
    checkbox: "check box",
    datepicker: "date picker"
  };
  function ruleOf(message) {
    var _a, _b;
    const rules = [
      [/^Font "/, "font"],
      [/prototype link points/, "broken-link"],
      [/overlays are not converted/, "overlay"],
      [/click action on this kind/, "click-target"],
      [/several fills/, "stacked-fills"],
      [/gradient fill/, "gradient"],
      [/drop shadows map/, "shadow-preset"],
      [/buttons cannot have drop shadows/, "button-shadow"],
      [/inner shadows/, "inner-shadow"],
      [/blend mode/, "blend-mode"],
      [/blur/, "blur"],
      [/Letter spacing/, "letter-spacing"],
      [/mixed-style text/, "mixed-text"],
      [/could not be exported/, "image-export"],
      [/cropped image/, "image-crop"],
      [/image opacity/, "image-opacity"],
      [/absolutely positioned/, "absolute-children"],
      [/baseline alignment/, "baseline"],
      [/overflows its frame/, "overflow"],
      [/^Clicks navigate to/, "missing-screen"],
      [/holds \d+ layouts/, "breakpoints"]
    ];
    return (_b = (_a = rules.find(([re]) => re.test(message))) == null ? void 0 : _a[1]) != null ? _b : "other";
  }
  function designCheck(input) {
    const o = __spreadValues(__spreadProps(__spreadValues({}, defaultOptions), { output: "screen" }), input.options);
    const issues = [];
    for (const root of input.roots) {
      const assets = emptyAssets();
      const plan = planAssets(root, o);
      for (const id of plan.svgNodes) assets.nodes.set(id, "data:image/svg+xml;base64,");
      for (const ref of plan.imageRefs) assets.imageFills.set(ref, "data:image/png;base64,");
      issues.push(...new Converter(assets, o, /* @__PURE__ */ new Set()).convertFrame(root).issues);
    }
    for (const root of input.roots) issues.push(...designerChecks(root, o, input.imageSizes));
    return groupIssues(issues);
  }
  function groupIssues(issues) {
    var _a, _b, _c;
    const byKey = /* @__PURE__ */ new Map();
    for (const i of issues) {
      const generic = sentence(i.message.replace(/^"[^"]*": /, ""));
      const key = ((_a = i.rule) != null ? _a : "") + "|" + generic;
      let f = byKey.get(key);
      if (!f) byKey.set(key, f = { rule: (_b = i.rule) != null ? _b : ruleOf(i.message), severity: i.severity, message: i.message, fix: i.fix, layers: [], generic });
      if (i.nodeId && !f.layers.some((l) => l.id === i.nodeId)) f.layers.push({ id: i.nodeId, name: (_c = i.nodeName) != null ? _c : "" });
    }
    const order = (f) => f.severity === "warning" ? 0 : 1;
    return [...byKey.values()].map((_d) => {
      var _e = _d, { generic } = _e, f = __objRest(_e, ["generic"]);
      return f.layers.length > 1 ? __spreadProps(__spreadValues({}, f), { message: generic }) : f;
    }).sort((a, b) => order(a) - order(b));
  }
  var sentence = (s) => s[0].toUpperCase() + s.slice(1);
  function designerChecks(root, o, imageSizes2) {
    var _a, _b, _c, _d;
    const out = [];
    const add = (rule, n, message, fix, severity = "warning") => out.push({ rule, message, fix, severity, nodeId: n.id, nodeName: n.name });
    const namesByRole = /* @__PURE__ */ new Map();
    const responsive = ((_a = o.responsive) != null ? _a : "smart") !== "off";
    const walk = (n, parent) => {
      var _a2, _b2, _c2, _d2;
      if (!o.includeHidden && !n.visible) return;
      const role = classify(n, o);
      if (isContainer(n) && !n.layout && n.children.length >= 3 && o.detectGalleries) {
        const fake = __spreadProps(__spreadValues({}, n), { layout: { mode: "VERTICAL", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primary: "MIN", counter: "MIN", wrap: false } });
        const run = findRepeatRun(fake, o);
        if (run) {
          add(
            "list-without-auto-layout",
            n,
            `"${n.name}": ${run.end - run.start} repeated items are not in auto layout, so they stay separate controls instead of one gallery.`,
            "Select the items and press Shift+A to wrap them in auto layout."
          );
        }
      }
      if (responsive && n.type === "TEXT" && n.text && parent && !parent.layout) {
        const fixedWidth = n.text.autoResize === "NONE" || n.text.autoResize === "HEIGHT" || n.text.autoResize === "TRUNCATE";
        const smart = ((_a2 = o.responsive) != null ? _a2 : "smart") === "smart";
        const stays = n.constraints.h === "MIN" && (!smart || guessConstraint("h", n.x, n.width, parent.width) === "MIN");
        if (fixedWidth && stays && n.width >= parent.width * 0.4 && n.width >= 120) {
          add(
            "text-constraints",
            n,
            `"${n.name}": this text keeps its ${Math.round(n.width)} px width on every device, so it will not reflow on wider or narrower screens.`,
            "Set its horizontal constraint to Left & right, or put it in auto layout with Fill width."
          );
        }
      }
      for (const p of n.fills) {
        if (p.kind !== "image") continue;
        const size = imageSizes2 == null ? void 0 : imageSizes2.get(p.ref);
        if (size && Math.max(size.width, size.height) > HUGE_IMAGE_PX) {
          add(
            "huge-image",
            n,
            `"${n.name}": the picture is ${size.width} \xD7 ${size.height} px; it is shrunk when embedded, but very large pictures slow the app down.`,
            `Replace it with a picture under ${HUGE_IMAGE_PX} px on its longest side.`,
            "info"
          );
        }
      }
      if (INTERACTIVE.includes(role)) {
        const text = (_d2 = (_c2 = (_b2 = textDescendants(n)[0]) == null ? void 0 : _b2.text) == null ? void 0 : _c2.characters.trim()) != null ? _d2 : "";
        if (isGenericName(n.name) && !text) {
          add(
            "unnamed-control",
            n,
            `"${n.name}": this ${ROLE_NAME[role]} has no name or text, so its control gets a numbered name.`,
            'Rename the layer after what it does, such as "Submit" or "Search".',
            "info"
          );
        }
        const key = `${role}:${(isGenericName(n.name) ? text : n.name).toLowerCase()}`;
        if (!namesByRole.has(key)) namesByRole.set(key, []);
        namesByRole.get(key).push(n);
      }
      if (role === "container" || role === "skip") {
        const kids = n.children;
        const run = n.layout && o.detectGalleries ? findRepeatRun(n, o) : null;
        kids.forEach((k, i) => {
          if (run && i > run.start && i < run.end) return;
          walk(k, n);
        });
      }
    };
    walk(root, null);
    for (const [key, nodes] of namesByRole) {
      if (nodes.length < 2 || key.endsWith(":")) continue;
      const sig = new Set(nodes.map(signature));
      if (sig.size === 1) continue;
      const first = nodes[0];
      const label2 = isGenericName(first.name) ? (_d = (_c = (_b = textDescendants(first)[0]) == null ? void 0 : _b.text) == null ? void 0 : _c.characters.trim()) != null ? _d : "" : first.name;
      for (const n of nodes)
        add(
          "duplicate-name",
          n,
          `${nodes.length} different ${ROLE_NAME[key.split(":")[0]]}s are called "${label2}", so their controls get numbered names.`,
          "Give each one its own name in Figma.",
          "info"
        );
    }
    return out;
  }

  // src/core/checklist.ts
  var KIND = {
    [CONTROL.gallery]: "Gallery",
    [CONTROL.input]: "Text input",
    [CONTROL.dropdown]: "Dropdown",
    [CONTROL.datepicker]: "Date picker",
    [CONTROL.checkbox]: "Check box",
    [CONTROL.toggle]: "Toggle",
    [CONTROL.button]: "Button",
    [CONTROL.label]: "Label"
  };
  var SAMPLE = [
    /^[-+]?[$€£¥]\s?\d[\d,.]*(\s?[kKmM])?$/,
    // $1,240.00
    /^[-+]?\d[\d,.]*\s?(%|[kKmM]|USD|EUR|GBP)?$/,
    // 1,240 / 12% / 3.4k
    /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/,
    // 12/31/2026
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(, \d{4})?$/i,
    // Dec 17, 2026
    /^\d{1,2}:\d{2}(\s?[ap]m)?$/i,
    // 9:30 AM
    /lorem ipsum/i
  ];
  function literal2(fx) {
    if (!fx) return null;
    const m = fx.match(/^"((?:[^"]|"")*)"$/);
    return m ? m[1].replace(/""/g, '"').trim() : null;
  }
  function navTarget(onSelect) {
    const m = onSelect.match(/^Navigate\((\w+)/);
    if (m) return `goes to ${m[1]}`;
    if (/^Back\(\)/.test(onSelect)) return "goes back";
    if (/^Launch\(/.test(onSelect)) return "opens a link";
    return null;
  }
  function checklistItems(results) {
    const items = [];
    for (const r of results) {
      const screen = r.name;
      const visit = (c, gallery, parent) => {
        var _a, _b;
        const add = (property, todo, done = false) => {
          var _a2;
          return items.push(__spreadValues({ screen, control: c.name, kind: (_a2 = KIND[c.control]) != null ? _a2 : c.control, property, todo, done }, gallery ? { inGallery: gallery } : {}));
        };
        const p = c.props;
        const known = (_a = r.data) == null ? void 0 : _a.find((d) => d.control === c.name && (d.source || d.field));
        if (known && c.control !== CONTROL.gallery) {
          add(known.property, known.todo);
          const inner2 = gallery;
          c.children.forEach((k) => visit(k, inner2, c));
          return;
        }
        switch (c.control) {
          case CONTROL.gallery: {
            const cols = /* @__PURE__ */ new Set();
            const walk = (x) => {
              for (const v of Object.values(x.props)) for (const m of v.matchAll(/ThisItem\.(\w+)/g)) cols.add(m[1]);
              x.children.forEach(walk);
            };
            c.children.forEach(walk);
            const list = [...cols];
            add(
              "Items",
              (known == null ? void 0 : known.source) ? known.todo : list.length ? `Replace the sample Table with your data source. The rows read the columns ${list.join(", ")}: rename them in the labels (ThisItem.\u2026) to match your columns.` : "Replace the sample Table with your data source, then point the row controls at its columns with ThisItem."
            );
            break;
          }
          case CONTROL.input:
            add("Default", `Show the current value (for an edit screen, the record's field); read what was typed as ${c.name}.Text when you save.`);
            break;
          case CONTROL.dropdown:
            add("Items", "Replace the sample choices with your list, e.g. Choices(Source.Column) or a column of a table.");
            break;
          case CONTROL.datepicker:
            add("DefaultDate", `Show the current date value (Today() or the record's field); read it as ${c.name}.SelectedDate when you save.`);
            break;
          case CONTROL.checkbox:
          case CONTROL.toggle:
            add("Default", `Show the current yes/no value; read it as ${c.name}.Value when you save.`);
            break;
          case CONTROL.button: {
            const on = p.OnSelect;
            const nav = on ? navTarget(on) : null;
            const overlay = p.Text === '""' || p.Fill === "RGBA(0, 0, 0, 0)" && p.Color === "RGBA(0, 0, 0, 0)";
            const over2 = overlay && parent ? (_b = parent.children.find((s) => s !== c)) == null ? void 0 : _b.name : null;
            const what = over2 ? ` (the click area over ${over2})` : "";
            if (!on) add("OnSelect", `Say what the click does${what}: Patch or SubmitForm to save, Navigate to move, or Set/UpdateContext for state.`);
            else if (nav) add("OnSelect", `Already ${nav}${what}; add any save or data step before it.`, true);
            else add("OnSelect", `Already set from the design${what}; check it does what you want.`, true);
            break;
          }
          case CONTROL.label: {
            const t = literal2(p.Text);
            if (t && SAMPLE.some((re) => re.test(t)))
              add("Text", `Shows the sample value "${t}" from the design; replace it with a formula on your data${gallery ? " (ThisItem.\u2026)" : ""}.`);
            break;
          }
        }
        const inner = c.control === CONTROL.gallery ? c.name : gallery;
        c.children.forEach((k) => visit(k, inner, c));
      };
      r.controls.forEach((c) => visit(c, void 0, null));
    }
    return items;
  }
  function dataChecklist(results, appName = "the app") {
    const items = checklistItems(results);
    const open = items.filter((i) => !i.done).length;
    const lines = [
      `# Data checklist for ${appName}`,
      "",
      open ? `${open} control${open === 1 ? "" : "s"} still need${open === 1 ? "s" : ""} a data formula. Add your data sources first (Data > Add data), then work down the list. Ticked items already work from the Figma design.` : "Nothing left to wire up: no galleries, inputs or buttons need a data formula."
    ];
    for (const r of results) {
      const mine = items.filter((i) => i.screen === r.name);
      if (!mine.length) continue;
      lines.push("", `## ${r.name}`, "");
      for (const i of mine) {
        const where = i.inGallery ? `, in ${i.inGallery} (runs for each row)` : "";
        lines.push(`- [${i.done ? "x" : " "}] **${i.control}** (${i.kind}${where}) \xB7 ${i.property}: ${i.todo}`);
      }
    }
    return lines.join("\n") + "\n";
  }

  // src/core/index.ts
  function convertFrame(root, assets, options = {}, usedNames, mediaPool) {
    const o = __spreadValues(__spreadValues({}, defaultOptions), options);
    const result = new Converter(assets, o, usedNames, mediaPool).convertFrame(root);
    return { result, yaml: toYaml(result) };
  }

  // src/plugin/code.ts
  figma.showUI(__html__, { width: 460, height: 760, themeColors: true });
  var mixed = (v) => v === figma.mixed;
  var seenVarIds = /* @__PURE__ */ new Set();
  function noteAliases(x) {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach(noteAliases);
    if (x.type === "VARIABLE_ALIAS" && typeof x.id === "string") seenVarIds.add(x.id);
    else Object.values(x).forEach(noteAliases);
  }
  function paint2(p) {
    var _a;
    const bv = p.boundVariables;
    if (bv) noteAliases(bv);
    const base = { type: p.type, visible: p.visible !== false, opacity: (_a = p.opacity) != null ? _a : 1, boundVariables: bv };
    if (p.type === "SOLID") return __spreadProps(__spreadValues({}, base), { color: __spreadProps(__spreadValues({}, p.color), { a: 1 }) });
    if (p.type === "IMAGE") return __spreadProps(__spreadValues({}, base), { imageRef: p.imageHash, scaleMode: p.scaleMode });
    if (p.type.startsWith("GRADIENT")) return __spreadProps(__spreadValues({}, base), { gradientStops: p.gradientStops });
    return __spreadProps(__spreadValues({}, base), { type: "OTHER" });
  }
  var paints2 = (v) => Array.isArray(v) ? v.map(paint2) : [];
  function lineHeightPx(lh, size) {
    if (lh.unit === "PIXELS") return { lineHeightPx: lh.value, lineHeightUnit: "PIXELS" };
    if (lh.unit === "PERCENT") return { lineHeightPx: lh.value / 100 * size, lineHeightUnit: "PIXELS" };
    return { lineHeightUnit: "AUTO" };
  }
  function textFields(n) {
    const segs = n.getStyledTextSegments(["fontName", "fontSize", "fontWeight", "fills", "textDecoration", "textCase", "lineHeight", "letterSpacing"]);
    const styleOf = (s) => __spreadProps(__spreadValues({
      fontFamily: s.fontName.family,
      fontWeight: s.fontWeight,
      fontSize: s.fontSize,
      italic: /italic|oblique/i.test(s.fontName.style),
      textDecoration: s.textDecoration,
      textCase: s.textCase,
      letterSpacing: s.letterSpacing.unit === "PERCENT" ? s.letterSpacing.value / 100 * s.fontSize : s.letterSpacing.value
    }, lineHeightPx(s.lineHeight, s.fontSize)), {
      fills: paints2(s.fills)
    });
    const longest = segs.reduce((a, b) => b.end - b.start > a.end - a.start ? b : a, segs[0]);
    const base = styleOf(longest);
    const baseKey = JSON.stringify(base);
    const overrides = [];
    const table = {};
    segs.forEach((s, i) => {
      const st = styleOf(s);
      const id = JSON.stringify(st) === baseKey ? 0 : i + 1;
      if (id) table[String(id)] = st;
      for (let k = s.start; k < s.end; k++) overrides[k] = id;
    });
    const _a = base, { fills } = _a, style = __objRest(_a, ["fills"]);
    return {
      characters: n.characters,
      fills,
      style: __spreadProps(__spreadValues({}, style), {
        textAlignHorizontal: n.textAlignHorizontal,
        textAlignVertical: n.textAlignVertical,
        textAutoResize: n.textAutoResize
      }),
      characterStyleOverrides: Object.keys(table).length ? overrides : [],
      styleOverrideTable: table
    };
  }
  async function serialize(n) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
    const a = n;
    const bb = (_a = n.absoluteBoundingBox) != null ? _a : { x: n.absoluteTransform[0][2], y: n.absoluteTransform[1][2], width: n.width, height: n.height };
    const o = {
      id: n.id,
      name: n.name,
      type: n.type,
      visible: n.visible,
      absoluteBoundingBox: bb,
      size: { x: n.width, y: n.height },
      relativeTransform: n.relativeTransform,
      opacity: (_b = a.opacity) != null ? _b : 1,
      isMask: !!a.isMask,
      clipsContent: a.clipsContent,
      blendMode: a.blendMode
    };
    if ("fills" in n && n.type !== "TEXT" && !mixed(a.fills)) o.fills = paints2(a.fills);
    if ("strokes" in n) {
      o.strokes = paints2(a.strokes);
      o.strokeWeight = mixed(a.strokeWeight) ? (_c = a.strokeTopWeight) != null ? _c : 1 : a.strokeWeight;
      o.strokeDashes = (_d = a.dashPattern) != null ? _d : [];
    }
    if ("cornerRadius" in n) {
      o.rectangleCornerRadii = mixed(a.cornerRadius) || "topLeftRadius" in a ? [(_e = a.topLeftRadius) != null ? _e : 0, (_f = a.topRightRadius) != null ? _f : 0, (_g = a.bottomRightRadius) != null ? _g : 0, (_h = a.bottomLeftRadius) != null ? _h : 0] : [a.cornerRadius, a.cornerRadius, a.cornerRadius, a.cornerRadius];
    }
    if ("effects" in n) {
      o.effects = a.effects.map(
        (e) => e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW" ? { type: e.type, visible: e.visible, radius: e.radius, offset: e.offset, color: e.color } : { type: e.type, visible: e.visible }
      );
    }
    if ("layoutMode" in n) {
      Object.assign(o, {
        layoutMode: a.layoutMode,
        itemSpacing: a.itemSpacing,
        paddingTop: a.paddingTop,
        paddingRight: a.paddingRight,
        paddingBottom: a.paddingBottom,
        paddingLeft: a.paddingLeft,
        primaryAxisAlignItems: a.primaryAxisAlignItems,
        counterAxisAlignItems: a.counterAxisAlignItems,
        layoutWrap: a.layoutWrap
      });
    }
    if ("constraints" in n && a.constraints) {
      const H = { MIN: "LEFT", MAX: "RIGHT", CENTER: "CENTER", STRETCH: "LEFT_RIGHT", SCALE: "SCALE" };
      const V = { MIN: "TOP", MAX: "BOTTOM", CENTER: "CENTER", STRETCH: "TOP_BOTTOM", SCALE: "SCALE" };
      o.constraints = { horizontal: (_i = H[a.constraints.horizontal]) != null ? _i : "LEFT", vertical: (_j = V[a.constraints.vertical]) != null ? _j : "TOP" };
    }
    if ("layoutGrow" in n) {
      Object.assign(o, {
        layoutGrow: a.layoutGrow,
        layoutAlign: a.layoutAlign,
        layoutPositioning: a.layoutPositioning,
        layoutSizingHorizontal: a.layoutSizingHorizontal,
        layoutSizingVertical: a.layoutSizingVertical
      });
    }
    if (n.type === "TEXT") Object.assign(o, textFields(n));
    if (a.boundVariables && Object.keys(a.boundVariables).length) {
      o.boundVariables = a.boundVariables;
      noteAliases(a.boundVariables);
    }
    if (Array.isArray(a.reactions) && a.reactions.length) {
      o.reactions = [];
      for (const r of a.reactions) {
        const actions = (_k = r.actions) != null ? _k : r.action ? [r.action] : [];
        const out = [];
        for (const act of actions) {
          if ((act == null ? void 0 : act.type) === "NODE" && act.destinationId) {
            const dest = await figma.getNodeByIdAsync(act.destinationId);
            out.push(__spreadProps(__spreadValues({}, act), { destinationName: (_l = dest == null ? void 0 : dest.name) != null ? _l : null }));
          } else if (act) out.push(act);
        }
        o.reactions.push({ trigger: r.trigger, actions: out });
      }
    }
    if (n.type === "INSTANCE") {
      const main = await n.getMainComponentAsync();
      if (main) o.componentName = ((_m = main.parent) == null ? void 0 : _m.type) === "COMPONENT_SET" ? main.parent.name : main.name;
      if (main == null ? void 0 : main.description) o.description = main.description;
    } else if (n.type === "COMPONENT" && n.description) o.description = n.description;
    if ("children" in n) o.children = await Promise.all(n.children.map(serialize));
    return o;
  }
  var FRAMEISH = /* @__PURE__ */ new Set(["FRAME", "COMPONENT", "COMPONENT_SET", "INSTANCE", "GROUP", "SECTION"]);
  async function readVariables() {
    const meta = { variables: {}, variableCollections: {} };
    const addCollection = (c) => {
      meta.variableCollections[c.id] = { id: c.id, name: c.name, modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })), defaultModeId: c.defaultModeId };
    };
    const addVariable = (v) => {
      meta.variables[v.id] = { id: v.id, name: v.name, variableCollectionId: v.variableCollectionId, resolvedType: v.resolvedType, valuesByMode: v.valuesByMode, remote: v.remote };
      noteAliases(v.valuesByMode);
    };
    for (const c of await figma.variables.getLocalVariableCollectionsAsync()) addCollection(c);
    for (const v of await figma.variables.getLocalVariablesAsync()) addVariable(v);
    let pending = [...seenVarIds].filter((id) => !meta.variables[id]);
    while (pending.length) {
      for (const id of pending) {
        const v = await figma.variables.getVariableByIdAsync(id);
        if (!v) {
          seenVarIds.delete(id);
          continue;
        }
        addVariable(v);
        if (!meta.variableCollections[v.variableCollectionId]) {
          const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId);
          if (c) addCollection(c);
        }
      }
      pending = [...seenVarIds].filter((id) => !meta.variables[id]);
    }
    return meta;
  }
  var MAX_INLINE_IMAGE = 150 * 1024;
  async function downscale(root, ref) {
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      const fills = "fills" in n && Array.isArray(n.fills) ? n.fills : [];
      const hasRef = fills.some((f) => f.type === "IMAGE" && f.visible !== false && f.imageHash === ref);
      if (hasRef && !("children" in n && n.children.length)) {
        let best = null;
        for (const s of [2, 1.5, 1]) {
          const scale = Math.min(s, 2400 / Math.max(n.width, n.height, 1));
          const out = await n.exportAsync({ format: "JPG", constraint: { type: "SCALE", value: scale } });
          if (!best || out.length < best.length) best = out;
          if (out.length <= MAX_INLINE_IMAGE) break;
        }
        return best;
      }
      if ("children" in n) stack.push(...n.children);
    }
    return null;
  }
  function boardOf(n) {
    let p = n.parent;
    let top = null;
    while (p && p.type !== "PAGE" && p.type !== "DOCUMENT") {
      top = p;
      p = p.parent;
    }
    return top;
  }
  var formulasKey = () => "formulas:" + figma.root.name;
  function selectSimilar() {
    const ref = figma.currentPage.selection.find((n) => FRAMEISH.has(n.type) && n.type !== "SECTION" && n.type !== "GROUP");
    if (!ref) return 0;
    const w = Math.round(ref.width), h = Math.round(ref.height);
    const hits = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (!c.visible) continue;
        if ((c.type === "FRAME" || c.type === "COMPONENT" || c.type === "INSTANCE") && Math.abs(c.width - w) <= 1 && Math.abs(c.height - h) <= 1) {
          hits.push(c);
          continue;
        }
        if ("children" in c && c.type !== "INSTANCE") walk(c);
      }
    };
    walk(figma.currentPage);
    figma.currentPage.selection = hits;
    return hits.length;
  }
  async function imageSizes(irs) {
    const refs = /* @__PURE__ */ new Set();
    const walk = (n) => {
      for (const p of n.fills) if (p.kind === "image") refs.add(p.ref);
      n.children.forEach(walk);
    };
    irs.forEach(walk);
    const out = /* @__PURE__ */ new Map();
    for (const ref of refs) {
      try {
        const img = figma.getImageByHash(ref);
        if (img) out.set(ref, await img.getSizeAsync());
      } catch (e) {
        console.warn("Image size failed", ref, e);
      }
    }
    return out;
  }
  async function checkSelection(options) {
    const sel = figma.currentPage.selection.filter((n) => FRAMEISH.has(n.type));
    if (sel.length === 0) {
      figma.ui.postMessage({ type: "empty" });
      return;
    }
    const o = __spreadValues(__spreadValues({}, defaultOptions), options);
    const irs = [];
    for (const [i, node] of sel.entries()) {
      figma.ui.postMessage({ type: "progress", text: `Checking "${node.name}" (${i + 1}/${sel.length})\u2026` });
      irs.push(fromRest(await serialize(node)));
    }
    const findings = designCheck({ roots: irs, options: o, imageSizes: await imageSizes(irs) });
    figma.ui.postMessage({ type: "check", findings, frames: sel.map((n) => n.name) });
  }
  async function selectLayers(ids) {
    const nodes = [];
    for (const id of ids) {
      const n = await figma.getNodeByIdAsync(id);
      if (n && "visible" in n) nodes.push(n);
    }
    if (!nodes.length) {
      figma.notify("That layer is gone; run the check again.");
      return;
    }
    let page = nodes[0];
    while (page && page.type !== "PAGE") page = page.parent;
    if (page && page !== figma.currentPage) await figma.setCurrentPageAsync(page);
    figma.currentPage.selection = nodes.filter((n) => {
      let p = n;
      while (p && p.type !== "PAGE") p = p.parent;
      return p === figma.currentPage;
    });
    figma.viewport.scrollAndZoomIntoView(figma.currentPage.selection);
  }
  async function convertSelection(options, snapshot = false) {
    var _a, _b;
    const sel = figma.currentPage.selection.filter((n) => FRAMEISH.has(n.type));
    if (sel.length === 0) {
      figma.ui.postMessage({ type: "empty" });
      return;
    }
    const o = __spreadValues(__spreadValues({}, defaultOptions), options);
    const useVariables = options.useVariables !== false;
    const used = /* @__PURE__ */ new Set();
    const media = /* @__PURE__ */ new Map();
    const results = [];
    seenVarIds.clear();
    const jsons = [];
    for (const [i, node] of sel.entries()) {
      figma.ui.postMessage({ type: "progress", text: `Reading "${node.name}" (${i + 1}/${sel.length})\u2026` });
      jsons.push(await serialize(node));
    }
    const refs = sel.map((n, i) => {
      var _a2, _b2;
      return { id: n.id, name: n.name, width: n.width, context: (_b2 = (_a2 = boardOf(n)) == null ? void 0 : _a2.name) != null ? _b2 : null, i };
    });
    const groups = o.output === "screen" && o.mergeBreakpoints !== false ? groupBreakpoints(refs) : refs.map((r) => [r]);
    o.screenNames = planGroupScreenNames(groups);
    let formulas = "";
    let formulaNote = "";
    let varMeta = null;
    if (snapshot) varMeta = await readVariables();
    else if (useVariables) {
      figma.ui.postMessage({ type: "progress", text: "Reading variables\u2026" });
      const pasted = String((_a = options.existingFormulas) != null ? _a : "").trim();
      const existing = pasted || await figma.clientStorage.getAsync(formulasKey()) || "";
      const table = buildVariables(await readVariables(), formulaNamesById(existing));
      if (table.count || existing) {
        o.variables = table.count ? table : null;
        const merged = mergeFormulas(existing, table.count ? table.formulas : "");
        formulas = merged.text;
        if (existing) {
          formulaNote = merged.added.length || merged.updated.length ? `App.Formulas merged with ${pasted ? "the formulas you pasted" : "earlier conversions"}: ${merged.added.length} added, ${merged.updated.length} updated. Replace all of App.Formulas with it.` : `App.Formulas: nothing new since ${pasted ? "the formulas you pasted" : "earlier conversions"}.`;
        }
        await figma.clientStorage.setAsync(formulasKey(), formulas);
        const start = themeOnStart(formulas);
        if (start) formulaNote = `${formulaNote ? formulaNote + " " : ""}Light/Dark switch at run time: also set App.OnStart to ${start} when pasting (the app file already does).`;
      }
    }
    const assets = emptyAssets();
    const irs = [];
    for (const [i, node] of sel.entries()) {
      const json = jsons[i];
      const ir = fromRest(json);
      irs.push(ir);
      const plan = planAssets(ir, o);
      figma.ui.postMessage({ type: "progress", text: `Exporting ${plan.svgNodes.length} graphics and ${plan.imageRefs.length} images\u2026` });
      for (const id of plan.svgNodes) {
        const target = await figma.getNodeByIdAsync(id);
        if (!target || !("exportAsync" in target)) continue;
        try {
          const bytes = await target.exportAsync({ format: "SVG", svgOutlineText: true, svgIdAttribute: false });
          assets.nodes.set(id, dataUri(bytes, "image/svg+xml"));
        } catch (e) {
          console.warn("SVG export failed", id, e);
        }
      }
      for (const ref of plan.imageRefs) {
        const img = figma.getImageByHash(ref);
        if (!img) continue;
        try {
          let bytes = await img.getBytesAsync();
          if (bytes.length > MAX_INLINE_IMAGE) {
            const small = await downscale(node, ref);
            if (small && small.length < bytes.length) bytes = small;
          }
          assets.imageFills.set(ref, dataUri(bytes));
        } catch (e) {
          console.warn("Image read failed", ref, e);
        }
      }
    }
    if (snapshot) {
      const frames = [];
      for (const [i, node] of sel.entries()) {
        figma.ui.postMessage({ type: "progress", text: `Exporting "${node.name}" as PNG (${i + 1}/${sel.length})\u2026` });
        const png = await node.exportAsync({ format: "PNG", constraint: { type: "SCALE", value: 1 } });
        frames.push({ node: jsons[i], png: dataUri(png, "image/png") });
      }
      const snap = {
        format: SNAPSHOT_FORMAT,
        version: 1,
        file: figma.root.name,
        created: (/* @__PURE__ */ new Date()).toISOString(),
        frames,
        variables: varMeta,
        assets: { nodes: Object.fromEntries(assets.nodes), imageFills: Object.fromEntries(assets.imageFills) }
      };
      const base = (figma.root.name || "figma").replace(/[\\/:*?"<>|]+/g, " ").trim();
      figma.ui.postMessage({ type: "snapshot", json: JSON.stringify(snap), fileName: `${base}.snapshot.json` });
      return;
    }
    for (const g of groups) {
      if (g.length > 1) results.push(convertBreakpointScreen(g.map((r) => irs[r.i]), assets, o, used, media));
      else results.push(convertFrame(irs[g[0].i], assets, o, used, media).result);
    }
    let yaml;
    if (o.output === "screen") yaml = screensYaml(results);
    else yaml = results.map((r) => r.controls.map((c) => controlYaml(c, 0)).join("")).join("");
    let msapp = null;
    const appName = (figma.root.name || "Figma app").slice(0, 60);
    if (o.output === "screen" && o.imageMode !== "media") {
      try {
        msapp = buildMsapp({ appName, screens: results, formulas, responsive: o.responsive !== "off" });
      } catch (e) {
        console.warn("App file failed", e);
      }
    }
    const warnings = [...new Set(results.flatMap((r) => r.warnings))];
    const findings = groupIssues(results.flatMap((r) => r.issues));
    const checklist = dataChecklist(results, appName);
    const stats = {};
    for (const r of results) for (const [k, v] of Object.entries(r.stats)) stats[k] = ((_b = stats[k]) != null ? _b : 0) + v;
    figma.ui.postMessage({
      type: "result",
      yaml,
      formulas,
      appYaml: formulas ? appYaml(formulas) : "",
      media: [...media.values()],
      warnings,
      findings,
      checklist,
      formulaNote,
      stats,
      frames: results.map((r) => ({ name: r.name, width: Math.round(r.width), height: Math.round(r.height) })),
      fileName: (results.length === 1 ? results[0].name : "Screens") + ".pa.yaml",
      msapp,
      appFileName: appName.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".msapp"
    });
  }
  figma.ui.onmessage = async (msg) => {
    var _a, _c, _d, _e, _f, _g;
    if (msg.type === "convert") {
      const _b = (_a = msg.options) != null ? _a : {}, { existingFormulas: _ignored } = _b, keep = __objRest(_b, ["existingFormulas"]);
      await figma.clientStorage.setAsync("options", keep);
      try {
        await convertSelection(msg.options);
      } catch (e) {
        figma.ui.postMessage({ type: "error", text: String((_c = e == null ? void 0 : e.message) != null ? _c : e) });
      }
    } else if (msg.type === "snapshot") {
      try {
        await convertSelection(msg.options, true);
      } catch (e) {
        figma.ui.postMessage({ type: "error", text: String((_d = e == null ? void 0 : e.message) != null ? _d : e) });
      }
    } else if (msg.type === "check") {
      try {
        await checkSelection(msg.options);
      } catch (e) {
        figma.ui.postMessage({ type: "error", text: String((_e = e == null ? void 0 : e.message) != null ? _e : e) });
      }
    } else if (msg.type === "select") await selectLayers((_f = msg.ids) != null ? _f : []);
    else if (msg.type === "notify") figma.notify(msg.text);
    else if (msg.type === "selectSimilar") {
      const n = selectSimilar();
      figma.notify(n ? `Selected ${n} frames of the same size.` : "Select one screen frame first.");
    } else if (msg.type === "resetFormulas") {
      await figma.clientStorage.deleteAsync(formulasKey());
      figma.notify("Forgot the App.Formulas from earlier conversions of this file.");
    } else if (msg.type === "ready") {
      figma.ui.postMessage({ type: "options", options: (_g = await figma.clientStorage.getAsync("options")) != null ? _g : {} });
      figma.ui.postMessage({ type: "selection", count: figma.currentPage.selection.length });
    }
  };
  figma.on("selectionchange", () => figma.ui.postMessage({ type: "selection", count: figma.currentPage.selection.length }));
})();
