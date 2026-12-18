"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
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

  // src/core/charts.ts
  var all = (n) => n.children.filter((c) => c.visible).flatMap((c) => [c, ...all(c)]);
  var solid = (n) => {
    const f = [...n.fills].reverse().find((p) => p.kind === "solid");
    return f && f.color.a > 0 ? f.color : null;
  };
  var cx = (n) => n.x + n.width / 2;
  var cy = (n) => n.y + n.height / 2;
  function chartNumber(s) {
    var _a, _b;
    const m = s.trim().match(/^[^\d-]{0,3}(-?\d[\d,]*(?:\.\d+)?)\s*([kKmMbB])?\s*%?$/);
    if (!m) return null;
    const v = Number(m[1].replace(/,/g, ""));
    const mult = (_b = { k: 1e3, m: 1e6, b: 1e9 }[((_a = m[2]) != null ? _a : "").toLowerCase()]) != null ? _b : 1;
    return Number.isFinite(v) ? v * mult : null;
  }
  function readColumnChart(n) {
    var _a, _b, _c;
    const nodes = all(n);
    const texts = nodes.filter((d) => {
      var _a2;
      return d.type === "TEXT" && ((_a2 = d.text) == null ? void 0 : _a2.characters.trim());
    });
    const boxes = nodes.filter((d) => d.type !== "TEXT" && d.children.length === 0 && solid(d) && d.width >= 4 && d.width < n.width * 0.4 && d.height >= 2);
    const bottom = (b) => b.y + b.height;
    const groups = [];
    for (const b of [...boxes].sort((a, z) => bottom(a) - bottom(z))) {
      const g = groups[groups.length - 1];
      if (g && bottom(b) - bottom(g[g.length - 1]) <= 2) g.push(b);
      else groups.push([b]);
    }
    const best = (_a = groups.sort((a, b) => b.length - a.length)[0]) != null ? _a : [];
    const bars = best.filter((b) => b.height < n.height * 0.95).sort((a, b) => a.x - b.x);
    if (bars.length < 3) return null;
    const widths = bars.map((b) => b.width);
    if (Math.max(...widths) > Math.min(...widths) * 1.6) return null;
    const heights = new Set(bars.map((b) => Math.round(b.height)));
    if (heights.size < 2) return null;
    const base = Math.max(...bars.map((b) => b.y + b.height));
    const top = Math.min(...bars.map((b) => b.y));
    const under = texts.filter((t) => t.y >= base - 2 && t.y <= base + 48);
    const label2 = (b) => under.filter((t) => Math.abs(cx(t) - cx(b)) <= Math.max(b.width, 24)).sort((a, z) => Math.abs(cx(a) - cx(b)) - Math.abs(cx(z) - cx(b)))[0];
    const cats = bars.map(label2);
    if (cats.filter(Boolean).length < bars.length) return null;
    const over2 = (b) => texts.find((t) => chartNumber(t.text.characters) != null && Math.abs(cx(t) - cx(b)) <= b.width && t.y + t.height <= b.y + 4 && t.y + t.height >= b.y - 32);
    const overs = bars.map(over2);
    let values;
    const valueLabels = overs.every(Boolean);
    if (valueLabels) values = overs.map((t) => chartNumber(t.text.characters));
    else {
      const left = Math.min(...bars.map((b) => b.x));
      const ticks = texts.filter((t) => t.x + t.width <= left + 2 && chartNumber(t.text.characters) != null && cy(t) >= top - 24 && cy(t) <= base + 12);
      const fit = ticks.length >= 2 ? ticks.map((t) => [cy(t), chartNumber(t.text.characters)]) : null;
      if (fit) {
        const [y1, v1] = fit.reduce((a, b) => b[0] > a[0] ? b : a);
        const [y2, v2] = fit.reduce((a, b) => b[0] < a[0] ? b : a);
        const per = y1 !== y2 ? (v2 - v1) / (y1 - y2) : 0;
        values = per > 0 ? bars.map((b) => Math.round((v1 + (y1 - b.y) * per) * 100) / 100) : bars.map((b) => Math.round(b.height));
      } else values = bars.map((b) => Math.round(b.height));
    }
    const used = new Set([...cats, ...overs].filter(Boolean));
    const title = (_b = texts.filter((t) => !used.has(t) && t.y + t.height <= top && chartNumber(t.text.characters) == null).sort((a, b) => a.y - b.y || a.x - b.x)[0]) != null ? _b : null;
    const colors = [];
    for (const b of bars) {
      const c = solid(b);
      if (!colors.some((k) => k.r === c.r && k.g === c.g && k.b === c.b)) colors.push(c);
    }
    const lines = nodes.filter((d) => d.type !== "TEXT" && d.height <= 2 && d.width >= (bars[bars.length - 1].x + bars[bars.length - 1].width - bars[0].x) * 0.8);
    return {
      title,
      bars: bars.map((node, i) => ({ node, label: cats[i].text.characters.trim(), value: values[i], color: solid(node) })),
      colors,
      axisText: (_c = cats[0]) != null ? _c : null,
      valueLabels,
      gridLines: lines.length >= 2
    };
  }
  function readPieChart(n) {
    var _a, _b;
    const nodes = all(n);
    const arcs = nodes.filter((d) => d.type === "ELLIPSE" && d.width >= 48 && Math.abs(d.width - d.height) <= 2);
    if (arcs.length < 2) return null;
    const ref = arcs[0];
    const same = arcs.filter((a) => Math.abs(a.x - ref.x) <= 2 && Math.abs(a.y - ref.y) <= 2 && Math.abs(a.width - ref.width) <= 2);
    if (same.length < 2) return null;
    const holds = (p) => same.every((a) => a === p || all(p).includes(a));
    const pie = (_a = [n, ...nodes].filter((p) => p !== n && p.type !== "ELLIPSE" && holds(p)).sort((a, b) => a.width * a.height - b.width * b.height)[0]) != null ? _a : null;
    if (!pie || pie.width > ref.width + 8 || pie.height > ref.height + 8) return null;
    const inPie = /* @__PURE__ */ new Set([pie, ...all(pie)]);
    const texts = nodes.filter((d) => {
      var _a2;
      return d.type === "TEXT" && !inPie.has(d) && ((_a2 = d.text) == null ? void 0 : _a2.characters.trim());
    });
    const swatches = nodes.filter((d) => !inPie.has(d) && d.type !== "TEXT" && d.children.length === 0 && solid(d) && d.width <= 24 && d.height <= 24);
    const rows = [];
    let legendText = null;
    for (const s of swatches.sort((a, b) => a.y - b.y)) {
      const line = texts.filter((t) => Math.abs(cy(t) - cy(s)) <= 8 && t.x >= s.x + s.width - 1).sort((a, b) => a.x - b.x);
      const name = line.find((t) => chartNumber(t.text.characters) == null);
      const num3 = line.find((t) => chartNumber(t.text.characters) != null);
      if (!name || !num3) continue;
      legendText != null ? legendText : legendText = name;
      rows.push({ label: name.text.characters.trim(), value: chartNumber(num3.text.characters), color: solid(s) });
    }
    if (rows.length < 2 || !legendText) return null;
    const top = pie.y;
    const usedTexts = new Set(texts.filter((t) => rows.some((r) => t.text.characters.trim() === r.label)));
    const title = (_b = texts.filter((t) => !usedTexts.has(t) && t.y + t.height <= top && chartNumber(t.text.characters) == null).sort((a, b) => a.y - b.y)[0]) != null ? _b : null;
    return { title, pie, slices: rows, legendText };
  }

  // src/core/icons.ts
  var BUILTIN_ICONS = [
    ["3D printing", "Printing3D"],
    ["Add", "Add"],
    ["Add document", "AddDocument"],
    ["Add library", "AddLibrary"],
    ["Add to calendar", "AddToCalendar"],
    ["Add user", "AddUser"],
    ["Airplane", "Airplane"],
    ["Alarm", "Alarm"],
    ["Arrow down", "ArrowDown"],
    ["Arrow left", "ArrowLeft"],
    ["Arrow right", "ArrowRight"],
    ["Arrow up", "ArrowUp"],
    ["Back arrow", "BackArrow"],
    ["Bell", "Bell"],
    ["Blocked", "Blocked"],
    ["Bookmark", "Bookmark"],
    ["Bookmark (filled)", "BookmarkFilled"],
    ["Bug", "Bug"],
    ["Bus", "Bus"],
    ["Calculator", "Calculator"],
    ["Calendar blank", "CalendarBlank"],
    ["Camera", "Camera"],
    ["Camera aperture focus", "CameraAperture"],
    ["Cancel", "Cancel"],
    ["Cancel (badge)", "CancelBadge"],
    ["Cars", "Cars"],
    ["Check", "Check"],
    ["Check (badge)", "CheckBadge"],
    ["Clear drawing", "ClearDrawing"],
    ["Clock", "Clock"],
    ["Collapse view", "CollapseView"],
    ["Color picker", "ColorPicker"],
    ["Compose", "Compose"],
    ["Computer desktop", "ComputerDesktop"],
    ["Controller", "Controller"],
    ["Copy", "Copy"],
    ["Crop", "Crop"],
    ["Currency", "Currency"],
    ["Cut", "Cut"],
    ["Data", "Database"],
    ["Detail list", "DetailList"],
    ["Devices", "Devices"],
    ["Diamond", "Diamond"],
    ["Dock left", "DockLeft"],
    ["Dock right", "DockRight"],
    ["Document", "Document"],
    ["Document with content", "DocumentWithContent"],
    ["Down", "ChevronDown"],
    ["Download", "Download"],
    ["Draw", "Draw"],
    ["Edit", "Edit"],
    ["Emoji - Frown", "EmojiFrown"],
    ["Emoji - Happy", "EmojiHappy"],
    ["Emoji - Neutral", "EmojiNeutral"],
    ["Emoji - Sad", "EmojiSad"],
    ["Emoji - Smile", "EmojiSmile"],
    ["Enhance", "Enhance"],
    ["Erase", "Erase"],
    ["Error", "Error"],
    ["Expand view", "ExpandView"],
    ["Export", "Export"],
    ["Filter", "Filter"],
    ["Flag", "Flag"],
    ["Flat filter", "FilterFlat"],
    ["Flat filter (filled)", "FilterFlatFilled"],
    ["Folder", "Folder"],
    ["Globe", "Globe"],
    ["Globe - Changes pending", "GlobeChangesPending"],
    ["Globe - Error", "GlobeError"],
    ["Globe - Not connected", "GlobeNotConnected"],
    ["Globe - Refresh", "GlobeRefresh"],
    ["Globe - Warning", "GlobeWarning"],
    ["Half filled circle", "HalfFilledCircle"],
    ["Hamburger menu", "Hamburger"],
    ["Hashtag", "TrendingHashtag"],
    ["Health", "Health"],
    ["Heart", "Heart"],
    ["Help", "Help"],
    ["Hide", "Hide"],
    ["History", "History"],
    ["Home", "Home"],
    ["Horizontal line", "HorizontalLine"],
    ["Hospital", "Hospital"],
    ["Import", "Import"],
    ["Information", "Information"],
    ["Items", "Items"],
    ["Journal", "Journal"],
    ["Key", "Key"],
    ["Laptop", "Laptop"],
    ["Layers", "LevelsLayersItems"],
    ["Leave", "Leave"],
    ["Left", "ChevronLeft"],
    ["Lightbulb", "Lightbulb"],
    ["Lightning bolt", "LightningBolt"],
    ["Like / Dislike", "LikeDislike"],
    ["Line weight", "LineWeight"],
    ["Link", "Link"],
    ["List reminder", "ListWatchlistRemind"],
    ["List scroll empty", "ListScrollEmpty"],
    ["List scroll watchlist", "ListScrollWatchlist"],
    ["Location", "Location"],
    ["Lock", "Lock"],
    ["Log journal", "LogJournal"],
    ["Mail", "Mail"],
    ["Manufacture", "Manufacture"],
    ["Medical", "Medical"],
    ["Message", "Message"],
    ["Microphone", "Microphone"],
    ["Mobile", "Mobile"],
    ["Money", "Money"],
    ["More", "More"],
    ["Newspaper", "Newspaper"],
    ["Next arrow", "NextArrow"],
    ["Note", "Note"],
    ["Notebook", "Notebook"],
    ["Office building", "OfficeBuilding"],
    ["Open in new window", "OpenInNewWindow"],
    ["Options list", "OptionsList"],
    ["Paper clip", "PaperClip"],
    ["Paste", "Paste"],
    ["PDF document", "DocumentPDF"],
    ["People", "People"],
    ["Person", "Person"],
    ["Phone", "Phone"],
    ["Phonebook", "Phonebook"],
    ["Picture frames", "PhotosPictures"],
    ["Pin", "Pin"],
    ["Post", "Post"],
    ["Print", "Print"],
    ["Publish", "Publish"],
    ["Question mark", "QuestionMark"],
    ["Radar", "RadarActivityMonitor"],
    ["Redo", "Redo"],
    ["Reload", "Reload"],
    ["Reset", "Reset"],
    ["Ribbon", "Ribbon"],
    ["Right", "ChevronRight"],
    ["Save", "Save"],
    ["Scan", "Scan"],
    ["Search", "Search"],
    ["Send", "Send"],
    ["Settings", "Settings"],
    ["Share", "Share"],
    ["Shirt", "Shirt"],
    ["Shop", "Shop"],
    ["Shopping cart", "ShoppingCart"],
    ["Signal", "Signal"],
    ["Sort", "Sort"],
    ["Support", "Support"],
    ["Sync", "Sync"],
    ["Tablet", "Tablet"],
    ["Tag", "Tag"],
    ["Text", "Text"],
    ["Thumbs down", "ThumbsDown"],
    ["Thumbs down (filled)", "ThumbsDownFilled"],
    ["Thumbs up", "ThumbsUp"],
    ["Thumbs up (filled)", "ThumbsUpFilled"],
    ["Tools", "Tools"],
    ["Tools wrench", "ToolsWrench"],
    ["Train", "Train"],
    ["Transportation", "Transportation"],
    ["Trash", "Trash"],
    ["Tray", "Tray"],
    ["Trending", "Trending"],
    ["Trending upward", "TrendingUpwards"],
    ["Undo", "Undo"],
    ["Unlock", "Unlock"],
    ["Up", "ChevronUp"],
    ["Vertical line", "VerticalLine"],
    ["Video", "Video"],
    ["View", "View"],
    ["Waffle menu", "Waffle"],
    ["Warning", "Warning"],
    ["Waypoint", "Waypoint"],
    ["Weather", "Weather"],
    ["Zoom in", "ZoomIn"],
    ["Zoom out", "ZoomOut"]
  ];
  var SYNONYMS = {
    close: "cancel",
    x: "cancel",
    dismiss: "cancel",
    xmark: "cancel",
    times: "cancel",
    clear: "cancel",
    closecircle: "cancelbadge",
    xcircle: "cancelbadge",
    plus: "add",
    new: "add",
    create: "add",
    delete: "trash",
    bin: "trash",
    remove: "trash",
    trashcan: "trash",
    trash2: "trash",
    magnifier: "search",
    magnifyingglass: "search",
    find: "search",
    loupe: "search",
    gear: "settings",
    cog: "settings",
    cogwheel: "settings",
    options: "settings",
    preferences: "settings",
    menu: "hamburger",
    hamburger: "hamburger",
    burger: "hamburger",
    bars: "hamburger",
    list: "detaillist",
    listview: "detaillist",
    user: "person",
    profile: "person",
    account: "person",
    usercircle: "person",
    personcircle: "person",
    users: "people",
    group: "people",
    team: "people",
    contacts: "people",
    adduser: "adduser",
    useradd: "adduser",
    personadd: "adduser",
    userplus: "adduser",
    notification: "bell",
    notifications: "bell",
    alert: "bell",
    alerts: "bell",
    email: "mail",
    envelope: "mail",
    inbox: "mail",
    message: "message",
    chat: "message",
    comment: "message",
    comments: "message",
    pencil: "edit",
    pen: "edit",
    write: "edit",
    modify: "edit",
    info: "information",
    infocircle: "information",
    about: "information",
    question: "help",
    questioncircle: "help",
    helpcircle: "help",
    support: "support",
    warning: "warning",
    warn: "warning",
    triangleexclamation: "warning",
    exclamationtriangle: "warning",
    alerttriangle: "warning",
    check: "check",
    tick: "check",
    done: "check",
    checkmark: "check",
    ok: "check",
    checkcircle: "checkbadge",
    circlecheck: "checkbadge",
    checkmarkcircle: "checkbadge",
    chevronright: "chevronright",
    caretright: "chevronright",
    angleright: "chevronright",
    navigatenext: "chevronright",
    chevronleft: "chevronleft",
    caretleft: "chevronleft",
    angleleft: "chevronleft",
    navigatebefore: "chevronleft",
    chevrondown: "chevrondown",
    caretdown: "chevrondown",
    angledown: "chevrondown",
    expandmore: "chevrondown",
    dropdown: "chevrondown",
    chevronup: "chevronup",
    caretup: "chevronup",
    angleup: "chevronup",
    expandless: "chevronup",
    back: "backarrow",
    arrowback: "backarrow",
    goback: "backarrow",
    forward: "nextarrow",
    arrowforward: "nextarrow",
    next: "nextarrow",
    calendar: "calendarblank",
    date: "calendarblank",
    event: "calendarblank",
    time: "clock",
    schedule: "clock",
    watch: "clock",
    call: "phone",
    telephone: "phone",
    pin: "location",
    mappin: "location",
    marker: "location",
    place: "location",
    locationpin: "location",
    mapmarker: "location",
    padlock: "lock",
    locked: "lock",
    unlocked: "unlock",
    eye: "view",
    visible: "view",
    show: "view",
    visibility: "view",
    preview: "view",
    eyeoff: "hide",
    hidden: "hide",
    eyeslash: "hide",
    visibilityoff: "hide",
    eyeclosed: "hide",
    refresh: "reload",
    rotate: "reload",
    rotatecw: "reload",
    funnel: "filter",
    attach: "paperclip",
    attachment: "paperclip",
    clip: "paperclip",
    cart: "shoppingcart",
    basket: "shoppingcart",
    bag: "shop",
    shoppingbag: "shop",
    store: "shop",
    like: "thumbsup",
    thumbup: "thumbsup",
    dislike: "thumbsdown",
    thumbdown: "thumbsdown",
    favorite: "heart",
    favourite: "heart",
    love: "heart",
    ellipsis: "more",
    dots: "more",
    morehorizontal: "more",
    morehoriz: "more",
    kebab: "more",
    meatballs: "more",
    dotshorizontal: "more",
    apps: "waffle",
    grid: "waffle",
    appgrid: "waffle",
    launcher: "waffle",
    logout: "leave",
    signout: "leave",
    exit: "leave",
    logoff: "leave",
    house: "home",
    dashboard: "home",
    image: "photospictures",
    photo: "photospictures",
    picture: "photospictures",
    photos: "photospictures",
    gallery: "photospictures",
    images: "photospictures",
    file: "document",
    doc: "document",
    page: "document",
    filetext: "documentwithcontent",
    pdf: "documentpdf",
    filepdf: "documentpdf",
    duplicate: "copy",
    clipboard: "paste",
    externallink: "openinnewwindow",
    openexternal: "openinnewwindow",
    launch: "openinnewwindow",
    openinnew: "openinnewwindow",
    newwindow: "openinnewwindow",
    mic: "microphone",
    videocamera: "video",
    movie: "video",
    web: "globe",
    world: "globe",
    language: "globe",
    internet: "globe",
    dollar: "currency",
    coin: "currency",
    wallet: "money",
    cash: "money",
    payment: "money",
    disk: "save",
    floppy: "save",
    printer: "print",
    idea: "lightbulb",
    bulb: "lightbulb",
    flash: "lightningbolt",
    bolt: "lightningbolt",
    zap: "lightningbolt",
    lightning: "lightningbolt",
    label: "tag",
    price: "tag",
    smartphone: "mobile",
    cellphone: "mobile",
    computer: "computerdesktop",
    desktop: "computerdesktop",
    monitor: "computerdesktop",
    plane: "airplane",
    flight: "airplane",
    car: "cars",
    vehicle: "cars",
    bookmarkfill: "bookmarkfilled",
    qrcode: "scan",
    qr: "scan",
    barcode: "scan",
    scanner: "scan",
    sliders: "filterflat",
    tune: "filterflat",
    sorting: "sort",
    arrowupdown: "sort",
    upload: "publish",
    cloudupload: "publish",
    clouddownload: "download",
    database: "database",
    data: "database",
    storage: "database",
    trending: "trending",
    chart: "trending",
    trendingup: "trendingupwards",
    hashtag: "trendinghashtag",
    hash: "trendinghashtag",
    layers: "levelslayersitems",
    stack: "levelslayersitems",
    reminder: "listwatchlistremind",
    building: "officebuilding",
    office: "officebuilding",
    hospital: "hospital",
    health: "health",
    medical: "medical",
    share2: "share",
    sharealt: "share",
    sync: "sync",
    key: "key",
    error: "error",
    errorcircle: "error",
    blocked: "blocked",
    block: "blocked",
    ban: "blocked",
    zoomin: "zoomin",
    zoomout: "zoomout",
    wrench: "toolswrench",
    tool: "tools",
    history: "history",
    recent: "history",
    location: "location",
    smile: "emojismile",
    happy: "emojihappy",
    sad: "emojisad",
    frown: "emojifrown",
    neutral: "emojineutral"
  };
  var squash = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  var BY_KEY = /* @__PURE__ */ new Map();
  for (const [display, name] of BUILTIN_ICONS) {
    BY_KEY.set(squash(name), name);
    BY_KEY.set(squash(display), name);
  }
  var NOISE = /\b(icons?|ic|ico|glyph|symbol|outlined?|filled|fill|regular|solid|line|light|bold|thin|duotone|sharp|rounded|round|two ?tone|size|px|\d+ ?px|\d+|mini|small|medium|large|default|normal|state|type|name|variant|style|property \d+|color|colour)\b/gi;
  function builtInIcon(...names) {
    var _a, _b;
    for (const raw of names) {
      if (!raw) continue;
      const parts = raw.split(/[\/,|]/).map((p) => p.replace(/^[^=]*=/, "")).reverse();
      for (const part of parts) {
        const words2 = part.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(NOISE, " ").trim();
        const key2 = squash(words2);
        if (!key2) continue;
        const hit = (_b = BY_KEY.get(key2)) != null ? _b : BY_KEY.get((_a = SYNONYMS[key2]) != null ? _a : "");
        if (hit) return hit;
      }
    }
    return null;
  }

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
    const walk2 = (x) => x.children.forEach((c) => {
      if (c.visible) {
        out.push(c);
        walk2(c);
      }
    });
    walk2(n);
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
  var hasClick = (n) => {
    var _a;
    return ((_a = n.reactions) != null ? _a : []).some((r) => r.kind !== "changeTo" && r.kind !== "scrollTo");
  };
  function backgroundOf(n) {
    var _a;
    if (hasVisibleBox(n)) return n;
    return (_a = descendants(n).find((d) => d.type !== "TEXT" && d.width >= n.width - 1 && d.height >= n.height - 1 && hasVisibleBox(d))) != null ? _a : null;
  }
  var DISPLAY_WORDS = /badge|\btag\b|chip|pill|status|avatar|label|caption|title|heading|counter|indicator|notification|price|amount|\bbar\b|header|toolbar|footer|banner|\bnav\b|navigation|card|\brow\b|\bcell\b/i;
  function looksLikeButton(n) {
    var _a;
    const texts = textDescendants(n);
    if (texts.length !== 1) return false;
    if (n.height > 88 || n.height < 16) return false;
    const t = texts[0].text;
    if (t.characters.includes("\n") || t.characters.trim().length > 40) return false;
    if (matches(n, /\b(button|btn|cta)\b|button/i)) return true;
    const bg = backgroundOf(n);
    const leaves = descendants(n).filter((d) => d.children.length === 0 && d.type !== "TEXT");
    const iconParts = leaves.filter((d) => d !== bg && !(d.width >= n.width - 1 && d.height >= n.height - 1));
    if (iconParts.some((d) => !VECTORISH.has(d.type) || hasPaint(d, "image") || Math.max(d.width, d.height) > 40)) return false;
    if (descendants(n).some((d) => isContainer(d) && /input|field|text ?box/i.test(d.name))) return false;
    if (hasClick(n)) return true;
    if (!bg || DISPLAY_WORDS.test(label(n))) return false;
    if (Math.max(...bg.radii) <= 0) return false;
    if (n.height < 32 && iconParts.length === 0) return false;
    if (iconParts.length === 0 && t.characters.trim().split(/\s+/).length > 3) return false;
    const tx = offsetIn(n, texts[0]);
    const sides = new Set(iconParts.map((d) => offsetIn(n, d).x + d.width / 2 < tx.x + texts[0].width / 2 ? "L" : "R"));
    if (sides.size > 1) return false;
    if (t.alignH === "LEFT" && t.autoResize !== "WIDTH_AND_HEIGHT" && texts[0].width > n.width * 0.5) return false;
    const centered = Math.abs(tx.x + texts[0].width / 2 - n.width / 2) <= n.width * 0.2 || ((_a = n.layout) == null ? void 0 : _a.primary) === "CENTER" || t.alignH === "CENTER";
    return centered && (n.layout != null || bg !== n || iconParts.length > 0);
  }
  function offsetIn(ancestor, target) {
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
  function isTextBox(n) {
    var _a, _b, _c;
    if (!isContainer(n)) return false;
    const kids = n.children.filter((c) => c.visible);
    if (kids.length !== 1 || kids[0].type !== "TEXT") return false;
    const t = kids[0];
    if (t.isMask || Math.abs(t.rotation) > 0.5 || t.opacity < 1 || t.blurred || t.shadow) return false;
    if (/^[\uE000-\uF8FF\s]+$/.test(t.text.characters)) return false;
    if (new Set(t.text.segments.map((s) => styleKey(s.style))).size > 1) return false;
    if (n.fills.some((p) => p.kind !== "solid") || n.shadow || n.blurred || n.innerShadow) return false;
    if (hasVisibleBox(n) && Math.max(...n.radii) > 0.5) return false;
    if (((_a = n.reactions) != null ? _a : []).some((r) => r.kind === "changeTo")) return false;
    if (Object.keys((_c = (_b = n.component) == null ? void 0 : _b.variant) != null ? _c : {}).some((k) => /state|select|active|current|checked|toggle|hover|press/i.test(k))) return false;
    return t.x >= -0.5 && t.y >= -0.5 && t.x + t.width <= n.width + 0.5 && t.y + t.height <= n.height + 0.5;
  }
  function hasCaption(n) {
    const ds = descendants(n);
    const box = ds.find((d) => isContainer(d) && backgroundOf(d) != null && d.width >= n.width * 0.6 && d.height <= n.height - 12);
    if (!box) return false;
    const inBox = new Set(descendants(box));
    const by = offsetIn(n, box).y;
    return ds.some((d) => d.type === "TEXT" && !inBox.has(d) && offsetIn(n, d).y + d.height <= by + 2);
  }
  var TAGS = {
    button: "button",
    btn: "button",
    label: "label",
    text: "label",
    input: "input",
    textinput: "input",
    field: "input",
    textbox: "input",
    dropdown: "dropdown",
    select: "dropdown",
    combobox: "combobox",
    checkbox: "checkbox",
    toggle: "toggle",
    switch: "toggle",
    radio: "radio",
    slider: "slider",
    rating: "rating",
    datepicker: "datepicker",
    date: "datepicker",
    image: "vector",
    picture: "vector",
    svg: "vector",
    icon: "icon",
    timer: "timer",
    countdown: "timer",
    progress: "progress",
    progressbar: "progress",
    spinner: "spinner",
    loader: "spinner",
    listbox: "listbox",
    list: "listbox",
    richtext: "richeditor",
    richtexteditor: "richeditor",
    editor: "richeditor",
    number: "number",
    numberinput: "number",
    numeric: "number",
    camera: "camera",
    barcode: "barcode",
    barcodereader: "barcode",
    scanner: "barcode",
    qr: "barcode",
    pen: "pen",
    peninput: "pen",
    signature: "pen",
    addpicture: "addpicture",
    addmedia: "addpicture",
    photoupload: "addpicture",
    attachments: "attachments",
    attachment: "attachments",
    fileupload: "attachments",
    audio: "audio",
    video: "video",
    microphone: "microphone",
    mic: "microphone",
    pdf: "pdf",
    pdfviewer: "pdf",
    map: "map",
    address: "address",
    addressinput: "address",
    chart: "columnchart",
    columnchart: "columnchart",
    barchart: "columnchart",
    piechart: "piechart",
    pie: "piechart",
    donut: "piechart",
    container: "container",
    group: "container"
  };
  var MEDIA_ROLES = /* @__PURE__ */ new Set(["camera", "barcode", "pen", "addpicture", "attachments", "audio", "video", "microphone", "pdf", "map", "address"]);
  var TAG_RE = /\s*\[\s*([a-z ]+?)\s*\]\s*/i;
  function forcedRole(n) {
    const m = TAG_RE.exec(n.name);
    if (!m) return null;
    const role = TAGS[m[1].replace(/\s+/g, "").toLowerCase()];
    if (!role) return null;
    if (role === "icon") return iconName(n) ? "icon" : "vector";
    if (n.type === "TEXT") return role === "button" || role === "vector" ? role : null;
    if (!isContainer(n)) return role === "vector" || role === "spinner" ? "vector" : MEDIA_ROLES.has(role) ? role : null;
    if (role === "label") return textDescendants(n).length === 1 ? "label" : null;
    if (role === "columnchart" || role === "piechart") return readPieChart(n) ? "piechart" : readColumnChart(n) ? "columnchart" : null;
    return role;
  }
  function looksLikeInput(n) {
    var _a;
    const texts = textDescendants(n);
    if (texts.length !== 1 || n.height < 28 || n.height > 64 || n.width < 3 * n.height) return false;
    const stroke = n.strokes.some((p) => p.kind === "solid" && p.color.a > 0) && n.strokeWeight > 0;
    const fill = n.fills.find((p) => p.kind === "solid");
    const light = !fill || fill.kind === "solid" && (fill.color.r + fill.color.g + fill.color.b) / 3 > 230;
    const t = texts[0].text;
    const c = t.style.color;
    const lum = c ? (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255 : 0;
    const placeholder = lum > 0.45 && lum < 0.85;
    const value = lum <= 0.45 && t.style.fontWeight < 600 && offsetIn(n, texts[0]).x < n.width * 0.4;
    if (((_a = n.layout) == null ? void 0 : _a.primary) === "CENTER" && n.layout.mode === "HORIZONTAL") return false;
    return stroke && light && t.alignH === "LEFT" && (placeholder || value) && !t.characters.includes("\n") && !hasClick(n);
  }
  var CONTROL_WORDS = [/date ?picker/i, /combo ?box/i, /drop-?down/i, /radio/i, /slider/i, /rating/i, /toggle|switch/i, /check ?box/i, /text ?input|text ?field|textbox|\binput\b/i];
  function isControlFamily(n) {
    const l = label(n);
    return CONTROL_WORDS.filter((re) => re.test(l)).length >= 2;
  }
  var iconName = (n) => builtInIcon(n.name.replace(TAG_RE, " "), n.componentName);
  function iconColor(n) {
    const leaves = n.children.length ? descendants(n).filter((d) => d.children.length === 0) : [n];
    const paints3 = leaves.flatMap((l) => [...l.fills, ...l.strokeWeight > 0 ? l.strokes : []]);
    if (!paints3.length || paints3.some((p) => p.kind !== "solid")) return null;
    const cs = paints3.map((p) => p.color).filter((c) => c.a > 0);
    if (!cs.length) return null;
    const same = cs.every((c) => Math.abs(c.r - cs[0].r) + Math.abs(c.g - cs[0].g) + Math.abs(c.b - cs[0].b) < 6);
    return same ? cs[0] : null;
  }
  function isBuiltinIcon(n) {
    if (n.type === "TEXT" || Math.max(n.width, n.height) > 96) return false;
    if (!(isIconLike(n) || n.type === "VECTOR")) return false;
    return iconName(n) != null && iconColor(n) != null;
  }
  function clockSeconds(s) {
    var _a;
    const m = s.trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return (Number((_a = m[1]) != null ? _a : 0) * 60 + Number(m[2])) * 60 + Number(m[3]);
  }
  function namedControl(n, texts) {
    var _a;
    return (_a = namedSimple(n, texts)) != null ? _a : namedMedia(n, texts);
  }
  function namedSimple(n, texts) {
    const kids = n.children.filter((c) => c.visible);
    const wide = n.width >= n.height * 3;
    if (matches(n, /\b(timer|countdown|stopwatch)\b/i) && texts.length >= 1 && texts.length <= 2 && n.height <= 120 && texts.some((t) => clockSeconds(t.text.characters) != null)) return "timer";
    if (matches(n, /progress|percent(age)? ?bar|completion ?bar/i) && texts.length === 0 && wide && n.height <= 32 && kids.length >= 1) return "progress";
    if (matches(n, /spinner|loader|loading|busy ?indicator|activity ?indicator/i) && texts.length === 0 && Math.abs(n.width - n.height) <= 4 && n.width <= 120) return "spinner";
    if (matches(n, /list ?box|listbox|select ?list|multi ?select ?list/i) && texts.length >= 2 && n.height > 48) return "listbox";
    if (matches(n, /rich ?text ?(editor|field|box|input|area)|wysiwyg|text ?editor/i) && n.height >= 60) return "richeditor";
    if (matches(n, /number ?(input|field|box|picker)|numeric ?(input|field)|quantity|\bqty\b|stepper|spin ?button|counter ?input/i) && n.height <= 72 && texts.length <= 3 && backgroundOf(n) != null) return "number";
    return null;
  }
  function namedMedia(n, texts) {
    if (matches(n, /\b(chart|graph)s?\b/i)) {
      if (readPieChart(n)) return "piechart";
      if (readColumnChart(n)) return "columnchart";
    }
    if (/\b(card|tile|thumb(nail)?|list|item|row|cell|icon|tab|nav|menu)s?\b/i.test(n.name)) return null;
    const big = n.width >= 120 && n.height >= 80;
    const few = texts.length <= 2;
    if (matches(n, /\b(camera|webcam|viewfinder)\b(?! ?(button|btn))/i) && big && few) return "camera";
    if (matches(n, /signature|sign here|pen ?input|drawing ?(pad|area|canvas|board)|sketch ?(pad|area)|ink ?(pad|area)/i) && big && few) return "pen";
    if (matches(n, /(pdf|document) ?(viewer|preview|reader)/i) && big && few) return "pdf";
    if (matches(n, /\b(map|map ?view|location ?map)\b/i) && !/\bmap ?(pin|marker)\b/i.test(n.name) && big && few) return "map";
    if (matches(n, /\bvideo ?(player|preview)?\b|youtube|vimeo|media ?player/i) && !/\b(button|btn|call)\b/i.test(n.name) && big && few) return "video";
    if (matches(n, /\baudio ?(player|clip)?\b|podcast ?player|music ?player|sound ?clip/i) && !/\b(button|btn)\b/i.test(n.name) && n.width >= 120 && n.height <= 120 && few) return "audio";
    if (matches(n, /(add|upload|choose|select|change) ?(a )?(picture|photo|image)|(picture|photo|image) ?(upload|picker)|add ?media/i) && n.width >= 48 && n.height >= 48 && few) return "addpicture";
    if (matches(n, /attachments?\b|file ?(upload|drop|picker)|upload ?files?|drop ?(zone|files?)|drag (and|&|n) ?drop/i) && n.width >= 120 && n.height >= 40 && texts.length <= 3) return "attachments";
    if (matches(n, /bar ?code|qr ?(code)? ?(scan|reader)|scan ?(a )?(bar ?code|qr|code)/i) && n.height <= 72 && few) return "barcode";
    if (matches(n, /microphone|\bmic\b|record ?(audio|voice|sound)|voice ?(recorder|note|memo)/i) && n.height <= 120 && few) return "microphone";
    if (matches(n, /address ?(input|field|search|lookup|autocomplete|finder)/i) && n.height <= 72 && few) return "address";
    return null;
  }
  function classify(n, o) {
    if (!o.includeHidden && !n.visible) return "skip";
    if (n.width <= 0 && n.height <= 0) return "skip";
    const forced = forcedRole(n);
    if (forced) return forced;
    if (n.type === "TEXT") {
      const t = n.text;
      if (/^[\uE000-\uF8FF\s]+$/.test(t.characters) && t.characters.trim()) return "vector";
      const distinct = new Set(t.segments.map((s) => styleKey(s.style)));
      if (distinct.size > 1) return "richtext";
      if (o.detectComponents && hasClick(n) && !t.characters.includes("\n") && t.characters.trim().length <= 40) return "button";
      return "label";
    }
    const rotated = Math.abs(n.rotation) > 0.5 && Math.abs(Math.abs(n.rotation) - 180) > 0.5;
    if (o.detectComponents && n.type === "VECTOR" && namedControl(n, []) === "spinner") return "spinner";
    if (o.builtinIcons && n.type === "VECTOR" && isBuiltinIcon(n)) return "icon";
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
    if (o.detectComponents) {
      const named = namedControl(n, textDescendants(n));
      if (named) return named;
    }
    if (o.builtinIcons && isBuiltinIcon(n)) return "icon";
    if (isIconLike(n)) return "vector";
    if (o.detectComponents && !isControlFamily(n)) {
      const texts = textDescendants(n);
      const field = backgroundOf(n) != null;
      const captioned = hasCaption(n);
      if (matches(n, /date ?picker|datepicker|calendar input/i) && n.height <= 72 && field && !captioned) return "datepicker";
      if (matches(n, /combo ?box|multi[ -]?select|auto-?complete|people ?picker|tag ?(input|picker)/i) && n.height <= 72 && texts.length <= 3 && field && !captioned) return "combobox";
      if (matches(n, /dropdown|drop-down|select(or)?\b/i) && n.height <= 72 && texts.length <= 2 && field && !captioned) return "dropdown";
      if (matches(n, /\bradio\b|radio ?(group|button|list)|option ?group|choice ?group|radio/i) && texts.length >= 1 && n.height <= 400) return "radio";
      if (matches(n, /\bslider\b|\brange\b|slider/i) && Math.min(n.width, n.height) <= 56 && texts.length === 0) return "slider";
      if (matches(n, /\brating\b|\bstars?\b|rating/i) && n.height <= 64 && texts.length === 0 && n.children.filter((c) => c.visible).length >= 3) return "rating";
      if (matches(n, /toggle|switch/i) && n.height <= 56 && n.width <= 300) return "toggle";
      if (matches(n, /check ?box/i) && (n.height <= 56 || n.height <= 100 && texts.length <= 1)) return "checkbox";
      if (matches(n, /input|text ?field|textbox|text box|^search$|search ?(bar|box|field|input)|email field|password/i) && n.height <= 72 && texts.length <= 2 && !captioned)
        return "input";
      if (looksLikeInput(n)) return "input";
      if (looksLikeButton(n)) return "button";
      if (isTextBox(n)) return "label";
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
    const walk2 = (n, isRoot) => {
      var _a;
      const role = isRoot ? "container" : classify(n, o);
      if (role === "skip") return;
      if (role === "vector" || role === "spinner") {
        svg.add(n.id);
        return;
      }
      for (const p of n.fills) if (p.kind === "image") refs.add(p.ref);
      if (role === "piechart") {
        const pie = (_a = readPieChart(n)) == null ? void 0 : _a.pie;
        n.children.forEach((c) => c !== pie && walk2(c, false));
        return;
      }
      if (role === "columnchart") return;
      if (["combobox", "radio", "slider", "rating", "icon", "timer", "progress", "listbox", "richeditor", "camera", "barcode", "pen", "addpicture", "audio", "video", "microphone", "pdf", "map", "address"].includes(role)) return;
      n.children.forEach((c) => walk2(c, false));
    };
    walk2(root, true);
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

  // src/core/modern.ts
  var MODERN = {
    button: "ModernButton@1.0.0",
    input: "ModernTextInput@1.1.4",
    toggle: "ModernToggle@1.0.1",
    checkbox: "ModernCheckbox@1.0.2",
    dropdown: "ModernDropdown@1.0.4",
    datepicker: "ModernDatePicker@1.0.2",
    combobox: "ModernCombobox@1.1.3",
    radio: "ModernRadio@1.0.2",
    slider: "ModernSlider@1.0.2",
    rating: "ModernRating@1.1.0",
    number: "ModernNumberInput@1.1.3",
    progress: "ModernProgressBar@1.0.0",
    spinner: "ModernSpinner@1.1.0",
    link: "ModernLink@1.0.1",
    attachments: "ModernAttachments@1.5.0"
  };
  var PLACE = ["X", "Y", "Width", "Height", "Visible", "DisplayMode", "AccessibleLabel", "AlignInContainer", "FillPortions", "LayoutMinWidth", "LayoutMinHeight", "LayoutMaxWidth", "LayoutMaxHeight"];
  var TEXT = ["Font", "FontWeight", "Size", "Color"];
  var BOX = ["Fill", "BorderColor", "BorderStyle", "BorderThickness", "RadiusTopLeft", "RadiusTopRight", "RadiusBottomLeft", "RadiusBottomRight", "PaddingTop", "PaddingBottom", "PaddingLeft", "PaddingRight"];
  function keep(p, names) {
    const out = {};
    for (const k of names) if (p[k] != null) out[k] = p[k];
    return out;
  }
  var RGBA = /^RGBA\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/;
  function brand(c) {
    const m = c == null ? void 0 : c.match(RGBA);
    if (!m) return void 0;
    const [r, g, b, a] = m.slice(1).map(Number);
    if (a < 0.5 || r > 240 && g > 240 && b > 240) return void 0;
    return c;
  }
  function link(c) {
    var _a, _b, _c;
    const p = c.props;
    const url = (_b = (_a = p.OnSelect) == null ? void 0 : _a.match(/^Launch\(("(?:[^"]|"")*")\)$/)) == null ? void 0 : _b[1];
    if (!url || p.Underline !== "true" || !/^RGBA\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test((_c = p.Fill) != null ? _c : "")) return null;
    const out = keep(p, [...PLACE, ...TEXT, "Text", "Align", "VerticalAlign", "Italic"]);
    out.URL = url;
    for (const side of ["PaddingTop", "PaddingBottom", "PaddingLeft", "PaddingRight"]) out[side] = "0";
    out.Underline = "true";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.link, props: out });
  }
  function button(c) {
    var _a, _b, _c, _d, _e;
    const p = c.props;
    const asLink = link(c);
    if (asLink) return asLink;
    if (!p.Text || p.Text === '""' || /^RGBA\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test((_a = p.Color) != null ? _a : "")) return null;
    const out = keep(p, [...PLACE, ...TEXT, "Tooltip", "Text", "OnSelect", "BorderColor", "BorderStyle", "BorderThickness", "RadiusTopLeft", "RadiusTopRight", "RadiusBottomLeft", "RadiusBottomRight", "Align", "VerticalAlign", "PaddingTop", "PaddingBottom", "PaddingLeft", "PaddingRight"]);
    const fill = brand(p.Fill);
    const alpha = Number((_d = (_c = (_b = p.Fill) == null ? void 0 : _b.match(RGBA)) == null ? void 0 : _c[4]) != null ? _d : 0);
    if (fill) {
      out.Appearance = "ButtonAppearance.Primary";
      out.BasePaletteColor = fill;
    } else if (alpha >= 0.5) {
      out.Appearance = "ButtonAppearance.Secondary";
    } else {
      out.Appearance = p.BorderStyle && p.BorderStyle !== "BorderStyle.None" ? "ButtonAppearance.Outline" : "ButtonAppearance.Subtle";
      const edge = (_e = brand(p.BorderColor)) != null ? _e : brand(p.Color);
      if (edge) out.BasePaletteColor = edge;
    }
    return __spreadProps(__spreadValues({}, c), { control: MODERN.button, props: out });
  }
  function numberInput(c) {
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, ...BOX, "OnChange", "Align"]);
    if (p.Default && /^-?\d+(\.\d+)?$/.test(p.Default)) out.Default = p.Default;
    if (p.HintText) out.HintText = p.HintText;
    out.Appearance = "Appearance.Outline";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.number, props: out });
  }
  function input(c) {
    const p = c.props;
    if (p.Format === "TextFormat.Number") return numberInput(c);
    const out = keep(p, [...PLACE, ...TEXT, ...BOX, "Default", "OnChange", "Align"]);
    if (p.HintText) out.Placeholder = p.HintText;
    if (p.Mode === "TextMode.Password") out.Type = "TextInputType.Password";
    else if (p.Mode === "TextMode.MultiLine") out.Type = "TextInputType.Multiline";
    out.Appearance = "Appearance.Outline";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.input, props: out });
  }
  function toggle(c) {
    var _a;
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, "Tooltip", "Default", "OnCheck", "OnUncheck"]);
    out.Label = p.ShowLabel === "false" ? '""' : (_a = p.Text) != null ? _a : '""';
    if (brand(p.TrueFill)) out.BasePaletteColor = p.TrueFill;
    return __spreadProps(__spreadValues({}, c), { control: MODERN.toggle, props: out });
  }
  function checkbox(c) {
    var _a, _b;
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, "Tooltip", "Default", "OnCheck", "OnUncheck"]);
    out.Label = (_a = p.Text) != null ? _a : '""';
    const tint = (_b = brand(p.CheckmarkFill)) != null ? _b : brand(p.CheckboxBorderColor);
    if (tint) out.BasePaletteColor = tint;
    return __spreadProps(__spreadValues({}, c), { control: MODERN.checkbox, props: out });
  }
  function dropdown(c) {
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, ...BOX, "Items", "OnChange"]);
    if (p.Default) out.Default = `{Value: ${p.Default}}`;
    out.ItemDisplayText = "ThisItem.Value";
    out.Appearance = "Appearance.Outline";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.dropdown, props: out });
  }
  function datepicker(c) {
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, ...BOX, "DefaultDate", "OnChange"]);
    if (p.InputTextPlaceholder) out.Placeholder = p.InputTextPlaceholder;
    out.Appearance = "Appearance.Outline";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.datepicker, props: out });
  }
  function combobox(c) {
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, ...BOX, "Items", "InputTextPlaceholder", "SelectMultiple", "OnChange"]);
    out.ItemDisplayText = "ThisItem.Value";
    out.Appearance = "Appearance.Outline";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.combobox, props: out });
  }
  function radio(c) {
    var _a, _b, _c, _d;
    const p = c.props;
    const out = keep(p, [...PLACE, ...TEXT, "Fill", "Items", "Default", "RadioSize", "RadioSelectionFill", "OnChange", "PaddingTop", "PaddingBottom", "PaddingLeft", "PaddingRight"]);
    if (p.Layout) out.Layout = p.Layout.replace(/^Layout\./, "OptionLayout.");
    out.ItemDisplayText = "ThisItem.Value";
    const items = ((_c = (_b = (_a = p.Items) == null ? void 0 : _a.match(new RegExp("^\\[(.*)\\]$", "s"))) == null ? void 0 : _b[1].match(/"(?:[^"]|"")*"/g)) != null ? _c : []).length;
    const h = Number(p.Height);
    if (items && !((_d = p.Layout) != null ? _d : "").endsWith("Horizontal") && Number.isFinite(h)) out.Height = String(Math.max(h, items * 40 + 16));
    if (brand(p.RadioSelectionFill)) out.BasePaletteColor = p.RadioSelectionFill;
    return __spreadProps(__spreadValues({}, c), { control: MODERN.radio, props: out });
  }
  function slider(c) {
    var _a;
    const p = c.props;
    const out = keep(p, [...PLACE, "Tooltip", "Min", "Max", "Default", "OnChange"]);
    if (p.Layout) out.LayoutDirection = p.Layout.replace(/^Layout\./, "LayoutDirection.");
    const tint = (_a = brand(p.ValueFill)) != null ? _a : brand(p.HandleFill);
    if (tint) out.BasePaletteColor = tint;
    return __spreadProps(__spreadValues({}, c), { control: MODERN.slider, props: out });
  }
  function rating(c) {
    const p = c.props;
    const out = keep(p, [...PLACE, "Tooltip", "Max", "Default", "OnChange"]);
    if (p.RatingFill) out.Color = p.RatingFill;
    return __spreadProps(__spreadValues({}, c), { control: MODERN.rating, props: out });
  }
  function progress(c) {
    var _a, _b, _c, _d;
    const share = Number((_d = (_c = (_b = (_a = c.children[0]) == null ? void 0 : _a.props.Width) == null ? void 0 : _b.match(/^Parent\.Width \* ([\d.]+)$/)) == null ? void 0 : _c[1]) != null ? _d : NaN);
    if (!Number.isFinite(share)) return null;
    const out = keep(c.props, PLACE);
    out.Value = String(Math.round(share * 100));
    out.Max = "100";
    out.Thickness = Number(c.props.Height) >= 6 ? "ProgressThickness.Large" : "ProgressThickness.Medium";
    out.AccessibleLabel = '"Progress"';
    return __spreadProps(__spreadValues({}, c), { control: MODERN.progress, variant: void 0, props: out, children: [], hint: void 0 });
  }
  function attachments(c) {
    var _a;
    const out = keep(c.props, [...PLACE, "Fill", "BorderColor", "BorderThickness", "RadiusTopLeft", "RadiusTopRight", "RadiusBottomLeft", "RadiusBottomRight"]);
    if (c.hintText) out.DropZoneText = `"${c.hintText.replace(/\s+/g, " ").replace(/"/g, `""`)}"`;
    (_a = out.AccessibleLabel) != null ? _a : out.AccessibleLabel = '"Attachments"';
    out.Items = "Table()";
    return __spreadProps(__spreadValues({}, c), { control: MODERN.attachments, variant: void 0, props: out, children: [], hint: void 0, hintText: void 0 });
  }
  function spinner(c) {
    const out = keep(c.props, PLACE);
    out.Label = '""';
    out.AccessibleLabel = '"Loading"';
    return __spreadProps(__spreadValues({}, c), { control: MODERN.spinner, props: out, hint: void 0 });
  }
  var BY_TYPE = {
    "Classic/Button": button,
    "Classic/TextInput": input,
    "Classic/Toggle": toggle,
    "Classic/CheckBox": checkbox,
    "Classic/DropDown": dropdown,
    "Classic/DatePicker": datepicker,
    "Classic/ComboBox": combobox,
    "Classic/Radio": radio,
    "Classic/Slider": slider,
    Rating: rating
  };
  function spoken(name) {
    const words2 = name.replace(/^[a-z]{2,4}(?=[A-Z])/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
    return (words2.charAt(0).toUpperCase() + words2.slice(1)).replace(/"/g, '""');
  }
  function fluentText(c) {
    const p = c.props;
    if (!p.AccessibleLabel || p.AccessibleLabel === '""') {
      const words2 = p.Text && p.Text !== '""' ? p.Text : p.Label && p.Label !== '""' ? p.Label : `"${spoken(c.name)}"`;
      p.AccessibleLabel = words2;
    }
    const pt = Number(p.Size);
    if (p.Size != null && Number.isFinite(pt)) p.Size = String(Math.round(pt * 4 / 3));
    if (p.Font != null && !p.Font.startsWith("Font.")) delete p.Font;
    return c;
  }
  function modernize(controls) {
    for (let i = 0; i < controls.length; i++) {
      const c = controls[i];
      if (c.children.length && !/^(Form|FormViewer)@/.test(c.control)) modernize(c.children);
      const f = c.hint === "progress" ? progress : c.hint === "spinner" ? spinner : c.hint === "attachments" ? attachments : BY_TYPE[c.control.split("@")[0]];
      const m = f == null ? void 0 : f(c);
      if (m) controls[i] = fluentText(m);
    }
    return controls;
  }

  // src/core/flows.ts
  function flowRunFx(name, args) {
    return `'${name.replace(/'/g, "''")}'.Run(${args.join(", ")})`;
  }
  function collectFlows(results) {
    const out = /* @__PURE__ */ new Map();
    for (const f of results.flatMap((r) => {
      var _a;
      return (_a = r.flows) != null ? _a : [];
    })) {
      const key2 = f.name.toLowerCase();
      if (!out.has(key2)) out.set(key2, f);
    }
    return [...out.values()];
  }
  function flowSteps(results) {
    return collectFlows(results).map((f) => {
      const ins = f.inputs.length ? ` with ${f.inputs.length === 1 ? "one input" : `${f.inputs.length} inputs`} (${f.inputs.map((i) => `${i.title}: ${i.type === "string" ? "text" : i.type === "boolean" ? "yes/no" : "number"}`).join(", ")})` : "";
      return `Add the flow "${f.name}" (Power Automate pane > Add flow). If it does not exist yet, create an instant flow with the Power Apps (V2) trigger${ins} and a "Respond to a Power App" step, or import it with the solution.`;
    });
  }

  // src/core/logic.ts
  var KEYS = "notify(?:\\s+(?:success|error|warning|info))?|confirm|role|roles|flow|required|optional|email|number|phone|submit";
  var TAG = new RegExp(`\\[\\s*(${KEYS})\\s*(?::\\s*([^\\]]*?))?\\s*\\]`, "gi");
  function parseLogicTags(name) {
    const tags = { notify: [], confirm: null, roles: [], required: false, format: null, submit: false, flow: null };
    let found = false;
    const clean = name.replace(TAG, (_m, rawKey, rawVal) => {
      var _a;
      found = true;
      const key2 = rawKey.toLowerCase().replace(/\s+/g, " ");
      const val = (rawVal != null ? rawVal : "").trim();
      if (key2.startsWith("notify")) {
        if (val) tags.notify.push({ text: val, kind: (_a = key2.split(" ")[1]) != null ? _a : "success" });
      } else if (key2 === "confirm") tags.confirm = val || "Are you sure?";
      else if (key2 === "role" || key2 === "roles") tags.roles.push(...val.split(/[,|]/).map((s) => s.trim()).filter(Boolean));
      else if (key2 === "required") tags.required = true;
      else if (key2 === "email" || key2 === "number" || key2 === "phone") tags.format = key2;
      else if (key2 === "submit") tags.submit = true;
      else if (key2 === "flow" && val) {
        const m = val.match(/^(.*?)\s*(?:\(([^)]*)\))?$/);
        tags.flow = { name: m[1].trim(), args: m[2] != null ? m[2].split(",").map((s) => s.trim()).filter(Boolean) : null };
      }
      return " ";
    });
    if (!found) return null;
    return { tags, name: clean.replace(/\s{2,}/g, " ").trim() };
  }
  function liftLogicTags(root) {
    const walk2 = (n) => {
      const p = parseLogicTags(n.name);
      if (p) {
        n.logic = mergeTags(n.logic, p.tags);
        n.name = p.name || n.name.replace(TAG, "").trim() || n.type.toLowerCase();
      }
      n.children.forEach(walk2);
    };
    walk2(root);
  }
  function mergeTags(a, b) {
    var _a, _b, _c;
    if (!a) return b;
    return {
      notify: [...a.notify, ...b.notify],
      confirm: (_a = b.confirm) != null ? _a : a.confirm,
      roles: [...a.roles, ...b.roles],
      required: a.required || b.required,
      format: (_b = b.format) != null ? _b : a.format,
      submit: a.submit || b.submit,
      flow: (_c = b.flow) != null ? _c : a.flow
    };
  }
  var fxStr = (s) => `"${s.replace(/"/g, '""')}"`;
  var NOTIFY_TYPE = {
    success: "NotificationType.Success",
    error: "NotificationType.Error",
    warning: "NotificationType.Warning",
    info: "NotificationType.Information"
  };
  function notifyFx(n) {
    return `Notify(${fxStr(n.text)}, ${NOTIFY_TYPE[n.kind]})`;
  }
  var MY_GROUPS = "MyGroups";
  var GROUPS_CONNECTOR = "Office 365 Groups";
  var GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function roleFormulaName(group) {
    const base = GUID.test(group) ? "Group" + group.slice(0, 8) : group.includes("@") ? group.split("@")[0] : group;
    const words2 = base.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
    let pascal3 = words2.map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 40) || "Role";
    if (/^[0-9]/.test(pascal3)) pascal3 = "_" + pascal3;
    return "Is" + pascal3;
  }
  function roleFormula(group) {
    const col2 = GUID.test(group) ? "id" : group.includes("@") ? "mail" : "displayName";
    return `${roleFormulaName(group)} = !IsBlank(LookUp(${MY_GROUPS}, ${col2} = ${fxStr(group)}));`;
  }
  function rolesFormulas(groups) {
    const list = [...new Set(groups)].sort((a, b) => a.localeCompare(b));
    if (!list.length) return "";
    return `// Roles: Microsoft 365 groups the signed-in user belongs to (needs the ${GROUPS_CONNECTOR} connector).
${MY_GROUPS} = Office365Groups.ListOwnedGroupsV3().value;
` + list.map(roleFormula).join("\n") + "\n";
  }
  function roleCondition(groups) {
    return [...new Set(groups)].map(roleFormulaName).join(" || ");
  }
  function filledFx(name, kind, modern) {
    switch (kind) {
      case "input":
        return `!IsBlank(${name}.Text)`;
      // classic and modern text inputs both output Text
      case "dropdown":
      case "radio":
        return `!IsBlank(${name}.Selected)`;
      case "combobox":
        return `!IsEmpty(${name}.SelectedItems)`;
      case "checkbox":
      case "toggle":
        return `${name}.${modern ? "Checked" : "Value"}`;
      case "datepicker":
        return `!IsBlank(${name}.SelectedDate)`;
    }
  }
  var PHONE_RE = "^\\+?[0-9 ()./-]{7,20}$";
  function formatFx(text, format) {
    if (format === "email") return `IsMatch(${text}, Match.Email)`;
    if (format === "number") return `IsNumeric(${text})`;
    return `IsMatch(${text}, ${fxStr(PHONE_RE)})`;
  }
  function fieldValidFx(name, kind, modern, required, format) {
    const parts = [];
    const text = `${name}.Text`;
    if (format && kind === "input") parts.push(required ? formatFx(text, format) : `(IsBlank(${text}) || ${formatFx(text, format)})`);
    if (required && !(format && kind === "input")) parts.push(filledFx(name, kind, modern));
    return parts.length ? parts.join(" && ") : null;
  }
  var SUBMIT_WORDS = /^\s*(save|submit|send|continue|next|sign ?in|log ?in|sign ?up|register|create|confirm|apply|book|request|place order|pay|finish|done|update|add)\b/i;
  function withLogicFormulas(formulas, results) {
    const roles = rolesFormulas(results.flatMap((r) => {
      var _a;
      return (_a = r.roles) != null ? _a : [];
    }));
    if (!roles) return formulas;
    return formulas.trim() ? formulas.replace(/\s+$/, "") + "\n\n" + roles : roles;
  }
  function logicSteps(results) {
    const roles = [...new Set(results.flatMap((r) => {
      var _a;
      return (_a = r.roles) != null ? _a : [];
    }))];
    return [
      ...roles.length ? [`Add the ${GROUPS_CONNECTOR} connector (Data > Add data > ${GROUPS_CONNECTOR}). Layers tagged [role: \u2026] show only to members of ${roles.map((g) => `"${g}"`).join(", ")}; until it is added they stay hidden.`] : [],
      ...flowSteps(results)
    ];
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
    var _a, _b, _c, _d, _e, _f, _g;
    const out = [];
    for (const r of (_a = n.reactions) != null ? _a : []) {
      const trig = (_b = r.trigger) == null ? void 0 : _b.type;
      if (trig && !["ON_CLICK", "ON_PRESS"].includes(trig)) continue;
      const actions = (_c = r.actions) != null ? _c : r.action ? [r.action] : [];
      for (const a of actions) {
        if (!a) continue;
        if (a.type === "BACK") out.push({ kind: "back" });
        else if (a.type === "CLOSE") out.push({ kind: "close" });
        else if (a.type === "URL" && a.url) out.push({ kind: "url", url: a.url });
        else if (a.type === "NODE" && a.destinationId) {
          const targetName = (_f = (_e = a.destinationName) != null ? _e : (_d = names.frameNames) == null ? void 0 : _d[a.destinationId]) != null ? _f : null;
          const nav = (_g = a.navigation) != null ? _g : "NAVIGATE";
          if (nav === "OVERLAY" || nav === "SWAP") out.push({ kind: "overlay", targetId: a.destinationId, targetName, swap: nav === "SWAP" });
          else if (nav === "CHANGE_TO") out.push({ kind: "changeTo", targetId: a.destinationId });
          else if (nav === "SCROLL_TO") out.push({ kind: "scrollTo", targetId: a.destinationId });
          else out.push({ kind: "navigate", targetId: a.destinationId, targetName });
        }
      }
    }
    return out;
  }
  var cleanPropName = (s) => s.replace(/#[^#]*$/, "").trim();
  function parseVariantName(name) {
    const out = {};
    if (!name.includes("=")) return out;
    for (const part of name.split(",")) {
      const i = part.indexOf("=");
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }
  function componentRefOf(n, names) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
    if (n.type !== "INSTANCE" && n.type !== "COMPONENT") return null;
    const id = n.type === "COMPONENT" ? n.id : n.componentId;
    if (!id) return null;
    const c = (_a = names.components) == null ? void 0 : _a[id];
    const setId = (_c = (_b = c == null ? void 0 : c.componentSetId) != null ? _b : n.componentSetId) != null ? _c : null;
    const mainName = n.type === "COMPONENT" ? (_d = n.name) != null ? _d : "" : (_g = (_f = (_e = c == null ? void 0 : c.name) != null ? _e : n.mainComponentName) != null ? _f : n.componentName) != null ? _g : "";
    const setName = setId && ((_i = (_h = names.componentSets) == null ? void 0 : _h[setId]) == null ? void 0 : _i.name) || n.componentSetName || null;
    const variant = parseVariantName(mainName);
    const props2 = {};
    for (const [k, v] of Object.entries((_j = n.componentProperties) != null ? _j : {})) {
      if ((v == null ? void 0 : v.type) === "VARIANT" && typeof v.value === "string") variant[cleanPropName(k)] = v.value;
      else if ((v == null ? void 0 : v.type) === "TEXT" && typeof v.value === "string" || (v == null ? void 0 : v.type) === "BOOLEAN" && typeof v.value === "boolean") props2[cleanPropName(k)] = v.value;
    }
    const name = setName || (Object.keys(variant).length ? "" : mainName) || n.componentName || mainName || n.name || "Component";
    return { id, setId, key: setId != null ? setId : id, name, variant, props: props2 };
  }
  var OVERLAY_POS = /* @__PURE__ */ new Set(["CENTER", "TOP_LEFT", "TOP_CENTER", "TOP_RIGHT", "BOTTOM_LEFT", "BOTTOM_CENTER", "BOTTOM_RIGHT", "MANUAL"]);
  function overlayOf(n) {
    if (!n.overlayPositionType && !n.overlayBackground) return null;
    const bg = n.overlayBackground;
    return {
      position: OVERLAY_POS.has(n.overlayPositionType) ? n.overlayPositionType : "CENTER",
      background: (bg == null ? void 0 : bg.type) === "SOLID_COLOR" && bg.color ? col(bg.color) : null,
      closeOnOutside: n.overlayBackgroundInteraction === "CLOSE_ON_CLICK_OUTSIDE"
    };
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
        const handles = Array.isArray(p.gradientHandlePositions) ? p.gradientHandlePositions.map((h) => ({ x: h.x, y: h.y })) : void 0;
        out.push({ kind: "gradient", type: p.type.slice("GRADIENT_".length), handles, stops: ((_d = p.gradientStops) != null ? _d : []).map((s) => ({ color: col(s.color, op), position: s.position })) });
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
    const solid2 = paints(fills).find((p) => p.kind === "solid");
    const auto = !s.lineHeightPx || s.lineHeightUnit === "INTRINSIC_%" || s.lineHeightUnit === "AUTO";
    return {
      fontFamily: (_a = s.fontFamily) != null ? _a : "Segoe UI",
      fontWeight: (_b = s.fontWeight) != null ? _b : 400,
      fontSize: (_c = s.fontSize) != null ? _c : 14,
      italic: !!s.italic,
      underline: s.textDecoration === "UNDERLINE",
      strike: s.textDecoration === "STRIKETHROUGH",
      color: solid2 ? solid2.color : null,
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
    const comp = componentRefOf(n, names);
    if (comp) node.component = comp;
    const refs = n.componentPropertyReferences;
    if (refs && (refs.characters || refs.visible)) {
      node.propRefs = {};
      if (refs.characters) node.propRefs.characters = cleanPropName(refs.characters);
      if (refs.visible) node.propRefs.visible = cleanPropName(refs.visible);
    }
    const ov = overlayOf(n);
    if (ov) node.overlay = ov;
    node.children = ((_P = n.children) != null ? _P : []).filter((c) => c.type !== "SLICE").map((c) => fromRest(c, names, box, layout == null ? void 0 : layout.mode));
    return node;
  }

  // src/core/context.ts
  function emptyContext() {
    return { instances: /* @__PURE__ */ new Map(), overlays: /* @__PURE__ */ new Map(), variantSets: /* @__PURE__ */ new Map(), definitions: /* @__PURE__ */ new Map() };
  }
  function walk(n, f) {
    f(n);
    for (const c of n.children) walk(c, f);
  }
  function contextIds(irs, ctx) {
    const overlayIds = /* @__PURE__ */ new Set();
    const setIds = /* @__PURE__ */ new Set();
    const roots = [...irs, ...ctx ? [...ctx.overlays.values()] : []];
    for (const r of roots)
      walk(r, (n) => {
        var _a, _b;
        for (const a of (_a = n.reactions) != null ? _a : []) if (a.kind === "overlay" && !(ctx == null ? void 0 : ctx.overlays.has(a.targetId))) overlayIds.add(a.targetId);
        if (n.type === "INSTANCE" && ((_b = n.component) == null ? void 0 : _b.setId) && !(ctx == null ? void 0 : ctx.variantSets.has(n.component.setId))) setIds.add(n.component.setId);
      });
    return { overlayIds: [...overlayIds], setIds: [...setIds] };
  }
  function indexInstances(ctx, roots) {
    ctx.instances.clear();
    const seen = /* @__PURE__ */ new Set();
    for (const r of [...roots, ...ctx.overlays.values()])
      walk(r, (n) => {
        var _a;
        if (n.type !== "INSTANCE" || !n.component || seen.has(n.id)) return;
        seen.add(n.id);
        const list = (_a = ctx.instances.get(n.component.key)) != null ? _a : [];
        list.push(n);
        ctx.instances.set(n.component.key, list);
      });
  }
  function buildContext(irs, overlays = [], variantSets = /* @__PURE__ */ new Map()) {
    const ctx = emptyContext();
    for (const o of overlays) ctx.overlays.set(o.id, o);
    for (const [k, v] of variantSets) ctx.variantSets.set(k, v);
    indexInstances(ctx, irs);
    return ctx;
  }
  function variantsFromJson(set, names = {}) {
    var _a;
    return ((_a = set == null ? void 0 : set.children) != null ? _a : []).filter((c) => c.type === "COMPONENT").map((c) => {
      var _a2;
      const ir = fromRest(__spreadProps(__spreadValues({}, c), { componentSetId: set.id, componentSetName: set.name }), names);
      if (ir.component && !Object.keys(ir.component.variant).length) ir.component.variant = parseVariantName((_a2 = c.name) != null ? _a2 : "");
      return ir;
    });
  }
  function contextAssetRoots(ctx) {
    var _a;
    const roots = [...ctx.overlays.values()];
    const targets = /* @__PURE__ */ new Set();
    const all2 = [...ctx.instances.values()].flat();
    for (const set of ctx.variantSets.values()) all2.push(...set);
    for (const n of all2) for (const r of (_a = n.reactions) != null ? _a : []) if (r.kind === "changeTo") targets.add(r.targetId);
    for (const set of ctx.variantSets.values()) for (const v of set) if (targets.has(v.id)) roots.push(v);
    return roots;
  }

  // src/core/components.ts
  var sid = (id) => id.slice(id.lastIndexOf(";") + 1);
  var pascal = (s, fallback = "Item") => {
    let p = s.normalize("NFKD").replace(/[^A-Za-z0-9 _/-]/g, "").split(/[\s_/-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 32);
    if (!p) p = fallback;
    if (/^[0-9]/.test(p)) p = "_" + p;
    return p;
  };
  function variantLabel(v) {
    const vals = Object.values(v != null ? v : {}).map((x) => x.trim()).filter(Boolean);
    return vals.length ? vals.join(", ") : "Default";
  }
  var solidOf = (ps) => {
    const s = [...ps].reverse().find((p) => p.kind === "solid");
    return s ? s.color : null;
  };
  function lookOf(n) {
    var _a, _b;
    const bgRect = descendants(n).find((d) => d.type === "RECTANGLE" && d.width >= n.width - 1 && d.height >= n.height - 1);
    const bg = n.fills.length || n.strokes.length || !bgRect ? n : bgRect;
    const t = textDescendants(n)[0];
    return {
      fill: solidOf(bg.fills),
      color: (_b = (_a = t == null ? void 0 : t.text) == null ? void 0 : _a.style.color) != null ? _b : null,
      border: bg.strokeWeight > 0 ? solidOf(bg.strokes) : null
    };
  }
  function tintBetween(from, to) {
    if (!to) return null;
    const f = from != null ? from : { r: 255, g: 255, b: 255, a: 1 };
    const lum = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    const lf = lum(f);
    const lt = lum(to);
    if (Math.abs(lf - lt) < 2) return null;
    if (lt < lf) return { r: 0, g: 0, b: 0, a: Math.min(0.6, Math.round((lf - lt) / Math.max(lf, 1) * 1e3) / 1e3) };
    return { r: 255, g: 255, b: 255, a: Math.min(0.6, Math.round((lt - lf) / Math.max(255 - lf, 1) * 1e3) / 1e3) };
  }
  var STATE_AXIS = /^(state|states|status|interaction|mode|type)$/i;
  var STATE_WORDS = {
    hover: /^(hover|hovered|hovering|mouse ?over)$/i,
    pressed: /^(press|pressed|pressing|down|clicked|click|tap|tapped)$/i,
    disabled: /^(disabled|inactive)$/i,
    default: /^(default|rest|resting|enabled|normal|idle|base|primary)$/i
  };
  var SELECTED_WORD = /^(selected|active|on|current|true|yes|checked|open|focused)$/i;
  var stateOf = (v) => {
    for (const k of ["hover", "pressed", "disabled", "default"]) if (STATE_WORDS[k].test(v)) return k;
    return null;
  };
  function stateAxis(v) {
    var _a, _b, _c;
    const keys = Object.keys(v);
    return (_c = (_b = (_a = keys.find((k) => STATE_AXIS.test(k) && stateOf(v[k]))) != null ? _a : keys.find((k) => stateOf(v[k]) && stateOf(v[k]) !== "default")) != null ? _b : keys.find((k) => STATE_AXIS.test(k))) != null ? _c : null;
  }
  function stateLooksOf(n, ctx) {
    var _a, _b, _c;
    const c = n.component;
    if (!c || !Object.keys(c.variant).length) return null;
    const axis = stateAxis(c.variant);
    if (!axis) return null;
    const self = stateOf(c.variant[axis]);
    if (!self) return null;
    const pool = [...c.setId ? (_a = ctx.variantSets.get(c.setId)) != null ? _a : [] : [], ...(_b = ctx.instances.get(c.key)) != null ? _b : []];
    const looks = {};
    for (const v of pool) {
      const vv = (_c = v.component) == null ? void 0 : _c.variant;
      if (!vv || vv[axis] == null) continue;
      if (Object.keys(c.variant).some((k) => k !== axis && vv[k] !== c.variant[k])) continue;
      const st = stateOf(vv[axis]);
      if (st && !looks[st]) looks[st] = v.id === n.id ? lookOf(n) : lookOf(v);
    }
    looks[self] = lookOf(n);
    return Object.keys(looks).length > 1 ? { self, looks } : null;
  }
  var fxString = (s) => `"${s.replace(/"/g, '""')}"`;
  function findSelectionGroups(kids, nameVar) {
    var _a;
    const out = /* @__PURE__ */ new Map();
    const byKey = /* @__PURE__ */ new Map();
    for (const k of kids) {
      if (k.type !== "INSTANCE" || !k.component || !Object.keys(k.component.variant).length) continue;
      const l = (_a = byKey.get(k.component.key)) != null ? _a : [];
      l.push(k);
      byKey.set(k.component.key, l);
    }
    for (const g of byKey.values()) {
      if (g.length < 2) continue;
      const axes = new Set(g.flatMap((k) => Object.keys(k.component.variant)));
      for (const axis of axes) {
        const vals = g.map((k) => {
          var _a2;
          return (_a2 = k.component.variant[axis]) != null ? _a2 : "";
        });
        const sel = g.filter((_, i) => SELECTED_WORD.test(vals[i]));
        if (sel.length !== 1) continue;
        const others = g.filter((k) => k !== sel[0]);
        if (new Set(others.map((k) => k.component.variant[axis])).size !== 1) continue;
        const variable = nameVar();
        const keys = /* @__PURE__ */ new Set();
        const keyOf = (k, i) => {
          var _a2, _b;
          const t = (_b = (_a2 = textDescendants(k)[0]) == null ? void 0 : _a2.text) == null ? void 0 : _b.characters.trim().replace(/\s+/g, " ").slice(0, 40);
          let key2 = t || `${k.name} ${i + 1}`;
          if (keys.has(key2)) key2 = `${key2} ${i + 1}`;
          keys.add(key2);
          return key2;
        };
        const itemKeys = g.map(keyOf);
        const defaultKey = itemKeys[g.indexOf(sel[0])];
        g.forEach((k, i) => {
          out.set(k.id, {
            variable,
            key: itemKeys[i],
            defaultKey,
            condition: `Coalesce(${variable}, ${fxString(defaultKey)}) = ${fxString(itemKeys[i])}`,
            selectedNode: sel[0],
            otherNode: others[0],
            selectedLook: lookOf(sel[0]),
            otherLook: lookOf(others[0])
          });
        });
        break;
      }
    }
    return out;
  }
  function selectedRow(items, parentName) {
    var _a, _b, _c;
    const named = /\b(nav|navigation|tab|tabs|menu|segment|segmented|pill|chip|sidebar|side ?bar)\b/i;
    const sel = items.map((k) => {
      var _a2, _b2;
      return Object.values((_b2 = (_a2 = k.component) == null ? void 0 : _a2.variant) != null ? _b2 : {}).some((v) => SELECTED_WORD.test(v));
    });
    if (sel.filter(Boolean).length === 1) return sel.indexOf(true);
    if (!named.test(`${parentName} ${items[0].name} ${(_b = (_a = items[0].component) == null ? void 0 : _a.name) != null ? _b : ""}`)) return -1;
    const fills = items.map((k) => JSON.stringify(lookOf(k).fill));
    const counts = /* @__PURE__ */ new Map();
    for (const f of fills) counts.set(f, ((_c = counts.get(f)) != null ? _c : 0) + 1);
    if (counts.size !== 2) return -1;
    const once = [...counts].find(([, c]) => c === 1);
    return once ? fills.indexOf(once[0]) : -1;
  }

  // src/core/sharepoint.ts
  var SP_COLUMN_LABELS = {
    text: "Single line of text",
    note: "Multiple lines of text",
    number: "Number",
    currency: "Currency",
    date: "Date",
    datetime: "Date and time",
    boolean: "Yes/No",
    choice: "Choice",
    person: "Person",
    lookup: "Lookup",
    hyperlink: "Hyperlink"
  };
  var SORTABLE = ["text", "number", "currency", "date", "datetime", "boolean"];
  var canSort = (type, kind = "sharepoint") => SORTABLE.includes(type) || kind === "dataverse" && type === "choice";
  function parseSort(text) {
    var _a;
    const m = text.trim().match(/^(.+?)[\s,]*(?:\b(desc|descending|newest first|newest|latest first|z-a|z to a|highest first|asc|ascending|oldest first|oldest|a-z|a to z|lowest first))?$/i);
    if (!m || !m[1].trim()) return null;
    const word = ((_a = m[2]) != null ? _a : "").toLowerCase();
    const descending = /desc|newest|latest|z-a|z to a|highest/.test(word);
    return __spreadValues({ column: m[1].trim() }, descending ? { descending } : {});
  }
  function pickFilterFx(l, field, dropdown2) {
    const { column, type } = fieldColumn(l, field);
    const pick = `${dropdown2}.Selected.Value`;
    if (l.kind === "dataverse") {
      if (type === "choice") return `IsBlank(${pick}) || ${ident(column)} = ${pick}`;
      if (type === "lookup" || type === "person") return null;
    } else if (type === "choice" || type === "lookup") return `IsBlank(${pick}) || ${ident(column)}.Value = ${pick}`;
    if (["text", "number", "currency", "boolean", "date", "datetime"].includes(type)) return `IsBlank(${pick}) || ${ident(column)} = ${pick}`;
    return null;
  }
  function findLink(links, source) {
    var _a;
    if (!links || !source) return null;
    const s = source.trim().toLowerCase();
    return (_a = links.find((l) => l.source.trim().toLowerCase() === s)) != null ? _a : null;
  }
  var listName = (l) => {
    var _a;
    return ((_a = l.list) == null ? void 0 : _a.trim()) || l.source.trim();
  };
  function fieldColumn(l, field) {
    var _a, _b, _c;
    const key2 = Object.keys((_a = l.fields) != null ? _a : {}).find((k) => k.toLowerCase() === field.toLowerCase());
    const f = key2 ? l.fields[key2] : void 0;
    return { column: ((_b = f == null ? void 0 : f.column) == null ? void 0 : _b.trim()) || field, type: (_c = f == null ? void 0 : f.type) != null ? _c : "text" };
  }
  function splitLookup(column, fallback) {
    const i = column.lastIndexOf(".");
    return i > 0 ? [column.slice(0, i).trim(), column.slice(i + 1).trim()] : [column, fallback];
  }
  var ident = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
  var listIdent = (l) => ident(listName(l));
  function displayFx(record, column, type, kind = "sharepoint") {
    const v = `${record}.${ident(column)}`;
    if (kind === "dataverse") {
      if (type === "choice") return `Text(${v})`;
      if (type === "lookup" || type === "person") {
        const [base, show] = splitLookup(column, type === "person" ? "Full Name" : "Name");
        return `${record}.${ident(base)}.${ident(show)}`;
      }
    }
    switch (type) {
      case "number":
        return `Text(${v})`;
      case "currency":
        return `Text(${v}, "#,##0.00")`;
      case "date":
        return `Text(${v}, DateTimeFormat.ShortDate)`;
      case "datetime":
        return `Text(${v}, DateTimeFormat.ShortDateTime)`;
      case "boolean":
        return `If(${v}, "Yes", "No")`;
      case "choice":
      case "lookup":
        return `${v}.Value`;
      case "person":
        return `${v}.DisplayName`;
      default:
        return v;
    }
  }
  function propertyFx(l, record, field, property) {
    var _a;
    const { column, type } = fieldColumn(l, field);
    const kind = (_a = l.kind) != null ? _a : "sharepoint";
    const raw = `${record}.${ident(column)}`;
    if (property === "Items") {
      if (type === "choice" || type === "lookup" || kind === "dataverse" && type === "person")
        return `Choices(${listIdent(l)}.${ident(kind === "dataverse" ? splitLookup(column, "")[0] : column)})`;
      return `Distinct(${listIdent(l)}, ${ident(column)})`;
    }
    if (property === "DefaultDate") return type === "date" || type === "datetime" ? raw : `DateValue(${displayFx(record, column, type, kind)})`;
    if (property === "Default" && type === "boolean") return raw;
    if (property === "Image") return type === "hyperlink" ? raw : displayFx(record, column, type, kind);
    return displayFx(record, column, type, kind);
  }
  function searchColumn(l, fields) {
    var _a, _b, _c;
    const cols = fields.map((f) => fieldColumn(l, f)).filter((c) => c.type === "text");
    return (_c = (_b = (_a = cols.find((c) => c.column.toLowerCase() === "title")) != null ? _a : cols[0]) == null ? void 0 : _b.column) != null ? _c : null;
  }
  function addListSteps(links) {
    return links.map((l) => {
      if (l.kind === "dataverse")
        return `Add the Dataverse table "${listName(l)}": in Studio open Data > Add data, find it under Tables and select it. The screens that use it show live data as soon as it is added.`;
      const where = l.site ? ` (${l.site})` : "";
      return `Add the SharePoint list "${listName(l)}": in Studio open Data > Add data > SharePoint, choose its site${where} and tick the list. The screens that use it show live data as soon as it is added.`;
    });
  }
  var TYPE_WORDS = {
    text: "text",
    "single line of text": "text",
    note: "note",
    "multiple lines of text": "note",
    number: "number",
    currency: "currency",
    date: "date",
    datetime: "datetime",
    "date and time": "datetime",
    boolean: "boolean",
    "yes/no": "boolean",
    yesno: "boolean",
    choice: "choice",
    person: "person",
    "person or group": "person",
    lookup: "lookup",
    hyperlink: "hyperlink",
    link: "hyperlink",
    url: "hyperlink"
  };
  function parseFieldList(text) {
    const fields = {};
    const errors = [];
    for (const part of text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)) {
      const m = part.match(/^([^:()[\]]+?)\s*:\s*([^()[\]]+?)\s*(?:\(\s*([^()]+?)\s*\))?\s*(?:\[\s*([^[\]]+?)\s*\])?$/);
      const type = m && TYPE_WORDS[m[2].trim().toLowerCase()];
      if (!m || !type) {
        errors.push(`"${part}": write it as Field: type, for example Status: Choice (types: ${Object.values(SP_COLUMN_LABELS).join(", ")}).`);
        continue;
      }
      fields[m[1].trim()] = __spreadValues(__spreadValues({ type }, m[3] ? { column: m[3].trim() } : {}), m[4] ? { name: m[4].trim() } : {});
    }
    return { fields, errors };
  }
  function parseLinkLines(text) {
    const links = [];
    const errors = [];
    for (const line of text.split("\n").map((s) => s.trim()).filter(Boolean)) {
      const parts = line.split("|");
      const head = parts[0];
      const sortPart = parts.slice(1).find((x) => /^\s*sort(ed)?( by)?\s*:/i.test(x));
      const types = parts.slice(1).filter((x) => x !== sortPart).join(",");
      const sort = sortPart ? parseSort(sortPart.replace(/^\s*sort(ed)?( by)?\s*:/i, "")) : null;
      const [src, rawList = ""] = head.split("=");
      const dv = /^\s*dataverse\b\s*:?\s*/i.exec(rawList);
      const list = dv ? rawList.slice(dv[0].length) : rawList.replace(/^\s*sharepoint\b\s*:?\s*/i, "");
      const source = src.trim().replace(/^\{|\}$/g, "").trim();
      if (!source) {
        errors.push(`"${line}": start with the {Source} name from Figma, for example Orders = Order Requests.`);
        continue;
      }
      const f = parseFieldList(types);
      errors.push(...f.errors.map((e) => `${source}: ${e}`));
      if (sortPart && !sort) errors.push(`${source}: write the sort as "sort: Modified desc".`);
      links.push(__spreadValues(__spreadValues(__spreadValues(__spreadValues({ source }, dv ? { kind: "dataverse" } : {}), list.trim() ? { list: list.trim() } : {}), Object.keys(f.fields).length ? { fields: f.fields } : {}), sort ? { sort } : {}));
    }
    return { links, errors };
  }

  // src/core/tables.ts
  var NO_CELL = /* @__PURE__ */ new Set(["VECTOR", "ELLIPSE", "STAR", "POLYGON", "BOOLEAN_OPERATION"]);
  function cells(row) {
    const out = [];
    let ok = true;
    const walk2 = (n, dx) => {
      var _a;
      for (const c of n.children) {
        if (!c.visible) continue;
        if (c.fills.some((f) => f.kind === "image") || NO_CELL.has(c.type)) ok = false;
        if (c.type === "TEXT") {
          if ((_a = c.text) == null ? void 0 : _a.characters.trim()) out.push({ node: c, x: dx + c.x });
        } else walk2(c, dx + c.x);
      }
    };
    walk2(row, 0);
    return ok ? out.sort((a, b) => a.x - b.x) : null;
  }
  var fieldOf = (title, used) => {
    let b = title.replace(/[^A-Za-z0-9]/g, "") || "Column";
    if (/^[0-9]/.test(b)) b = "F" + b;
    let name = b;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = b + i;
    used.add(name.toLowerCase());
    return name;
  };
  function readTable(header2, rows, sameShape = false) {
    if (!header2 || rows.length < 3) return null;
    const head = cells(header2);
    if (!head || head.length < 2) return null;
    const body = rows.map(cells);
    if (body.some((r) => !r || r.length !== head.length)) return null;
    const tol = 8;
    for (let r = 0; r < rows.length; r++)
      for (let i = 0; i < head.length; i++) {
        const x = rows[r].x + body[r][i].x - header2.x;
        const end = i + 1 < head.length ? head[i + 1].x : header2.width;
        if (x < head[i].x - tol || x >= end - tol) return null;
      }
    const used = /* @__PURE__ */ new Set();
    const columns = head.map((h, i) => {
      const next = i + 1 < head.length ? head[i + 1].x : header2.width;
      const title = h.node.text.characters.trim();
      return { title, titleNode: h.node, x: h.x, width: Math.max(40, next - (i === 0 ? 0 : h.x)), field: fieldOf(title, used) };
    });
    const look = (r, c) => {
      const st = c.node.text.style;
      const fill = r.fills.find((f) => f.kind === "solid");
      return JSON.stringify([st.fontWeight, st.color, st.textCase, !sameShape && fill && fill.kind === "solid" ? fill.color : null]);
    };
    if (look(header2, head[0]) === look(rows[0], body[0][0])) return null;
    const values = body.map((r) => r.map((c) => c.node.text.characters.trim()));
    if (values.some((v) => v.every((s, i) => s === columns[i].title))) return null;
    return { header: header2, rows, columns, values, sample: body[0][0].node };
  }

  // src/core/forms.ts
  var ident2 = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
  var fxStr2 = (s) => `"${s.replace(/"/g, '""')}"`;
  function itemVar(source) {
    const words2 = source.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
    return `loc${words2.map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Form"}Item`;
  }
  var SAVE_RE = /\b(save|submit|update)\b/i;
  var DELETE_RE = /\b(delete|remove)\b/i;
  var CANCEL_RE = /\b(cancel|discard)\b/i;
  var NEW_RE = /\b(new|add|create)\b/i;
  function patchColumn(l, field) {
    var _a;
    const { column, type } = fieldColumn(l, field);
    return ((_a = l.kind) != null ? _a : "sharepoint") === "dataverse" && (type === "lookup" || type === "person") ? splitLookup(column, "")[0] : column;
  }
  function fieldValueFx(l, field, control, name) {
    var _a;
    const { type } = fieldColumn(l, field);
    const dv = ((_a = l.kind) != null ? _a : "sharepoint") === "dataverse";
    switch (control) {
      case "input":
        if (type === "text" || type === "note" || type === "hyperlink") return `${name}.Text`;
        if (type === "number" || type === "currency") return `Value(${name}.Text)`;
        if (type === "date" || type === "datetime") return `DateValue(${name}.Text)`;
        if (type === "boolean") return `${name}.Text = "Yes"`;
        if (type === "choice" && !dv) return `{Value: ${name}.Text}`;
        return null;
      case "dropdown": {
        const pick = `${name}.Selected`;
        if (type === "choice") return dv ? `${pick}.Value` : pick;
        if (type === "lookup" || type === "person") return pick;
        if (type === "text" || type === "note") return `${pick}.Value`;
        return null;
      }
      case "datepicker":
        return type === "date" || type === "datetime" ? `${name}.SelectedDate` : type === "text" ? `Text(${name}.SelectedDate, DateTimeFormat.ShortDate)` : null;
      case "toggle":
      case "checkbox":
        return type === "boolean" ? `${name}.Value` : null;
    }
  }
  function fieldDefaultFx(l, field, control, record) {
    var _a;
    const { column, type } = fieldColumn(l, field);
    const dv = ((_a = l.kind) != null ? _a : "sharepoint") === "dataverse";
    const raw = `${record}.${ident2(column)}`;
    if (control === "datepicker") return { property: "DefaultDate", fx: type === "date" || type === "datetime" ? raw : `DateValue(${raw})` };
    if (control === "toggle" || control === "checkbox") return type === "boolean" ? { property: "Default", fx: raw } : null;
    if (control === "dropdown") {
      if (type === "choice") return { property: "Default", fx: dv ? `Text(${raw})` : `${raw}.Value` };
      if (type === "lookup" && !dv) return { property: "Default", fx: `${raw}.Value` };
      if (type === "text" || type === "note") return { property: "Default", fx: raw };
      return null;
    }
    return null;
  }
  function saveFx(l, v, values, then) {
    const list = listIdent(l);
    const rec = Object.entries(values).map(([col2, fx]) => `${ident2(col2)}: ${fx}`).join(", ");
    return [
      "IfError(",
      `    UpdateContext({${v}: Patch(${list}, If(IsBlank(${v}), Defaults(${list}), ${v}), {${rec}})}),`,
      `    Notify(${fxStr2("Could not save: ")} & FirstError.Message, NotificationType.Error),`,
      // A click that already says something (a [notify] tag) replaces the default message.
      (then == null ? void 0 : then.includes("Notify(")) ? `    ${then}` : `    Notify(${fxStr2("Saved")}, NotificationType.Success)${then ? `; ${then}` : ""}`,
      ")"
    ].join("\n");
  }
  function deleteFx(l, v, then) {
    return [
      "IfError(",
      `    Remove(${listIdent(l)}, ${v}),`,
      `    Notify(${fxStr2("Could not delete: ")} & FirstError.Message, NotificationType.Error),`,
      `    ${(then == null ? void 0 : then.includes("Notify(")) ? "" : `Notify(${fxStr2("Deleted")}, NotificationType.Success); `}UpdateContext({${v}: Blank()})${then ? `; ${then}` : ""}`,
      ")"
    ].join("\n");
  }
  function passItem(onSelect, v, value) {
    return onSelect.replace(/Navigate\(\s*([^,()]+?)\s*,\s*(ScreenTransition\.\w+)\s*\)/g, `Navigate($1, $2, {${v}: ${value}})`);
  }
  var FORM_CONTROL = "Form@2.4.4";
  var FORM_VIEWER = "FormViewer@2.3.4";
  var DATA_CARD = "TypedDataCard@1.0.8";
  function formKind(cleanName) {
    const s = cleanName.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
    if (/\b(display|view|read only|readonly)\s*form\b|\bdetails?\b/.test(s)) return "display";
    if (/\b(edit\s*)?form\b/.test(s) || /^frm\b/.test(s)) return "edit";
    return null;
  }
  function spInternalName(display) {
    return display.replace(/[^A-Za-z0-9_]/g, (ch) => `_x${ch.charCodeAt(0).toString(16).padStart(4, "0")}_`);
  }
  function internalName(l, field) {
    var _a, _b, _c, _d, _e, _f;
    const f = (_d = (_a = l.fields) == null ? void 0 : _a[field]) != null ? _d : (_c = Object.entries((_b = l.fields) != null ? _b : {}).find(([k]) => k.toLowerCase() === field.toLowerCase())) == null ? void 0 : _c[1];
    if ((_e = f == null ? void 0 : f.name) == null ? void 0 : _e.trim()) return { name: f.name.trim(), guessed: false };
    const dv = ((_f = l.kind) != null ? _f : "sharepoint") === "dataverse";
    const col2 = patchColumn(l, field);
    if (dv) return { name: col2.toLowerCase().replace(/[^a-z0-9_]/g, ""), guessed: true };
    if (/^title$/i.test(col2)) return { name: "Title", guessed: false };
    return { name: spInternalName(col2), guessed: true };
  }
  function editValue(l, field, v, internal) {
    var _a;
    const { type } = fieldColumn(l, field);
    const col2 = patchColumn(l, field);
    const dv = ((_a = l.kind) != null ? _a : "sharepoint") === "dataverse";
    const list = `[@${listIdent(l)}]`;
    const input2 = { DelayOutput: "true", MaxLength: "Parent.MaxLength", PaddingLeft: "5" };
    const combo = { DefaultSelectedItems: "Parent.Default", IsSearchable: "false", SelectMultiple: "false" };
    switch (type) {
      case "text":
      case "hyperlink":
        return { variant: "ClassicTextualEdit", control: "Classic/TextInput@2.3.2", props: __spreadValues({ Default: "Parent.Default" }, input2), update: `${v}.Text`, maxLength: true };
      case "note":
        return { variant: "ClassicTextualMultilineEdit", control: "Classic/TextInput@2.3.2", props: __spreadProps(__spreadValues({ Default: "Parent.Default" }, input2), { Height: "80", Mode: "TextMode.MultiLine" }), update: `${v}.Text`, maxLength: true };
      case "number":
      case "currency":
        return { variant: type === "currency" && dv ? "ClassicCurrencyEdit" : "ClassicNumberEdit", control: "Classic/TextInput@2.3.2", props: { Default: "Parent.Default", DelayOutput: "true", Format: "TextFormat.Number", PaddingLeft: "5" }, update: `Value(${v}.Text)` };
      case "date":
      case "datetime":
        return { variant: "ClassicDateEdit", control: "Classic/DatePicker@2.6.0", props: { DefaultDate: "Parent.Default" }, update: `${v}.SelectedDate` };
      case "choice":
        if (dv) return { variant: "ClassicComboBoxOptionSetSingleEdit", control: "Classic/ComboBox@2.4.0", props: __spreadProps(__spreadValues({}, combo), { DefaultSelectedItems: "[Parent.Default]", Items: `Choices(${ident2(`${col2} (${listName(l)})`)})` }), update: `${v}.Selected.Value` };
        return { variant: "ClassicComboBoxEdit", control: "Classic/ComboBox@2.4.0", props: __spreadProps(__spreadValues({}, combo), { DisplayFields: '["Value"]', Items: `Choices(${list}.${ident2(col2)})`, SearchFields: '["Value"]' }), update: `${v}.Selected` };
      case "boolean":
        if (dv) return { variant: "ClassicComboBoxOptionSetSingleEdit", control: "Classic/ComboBox@2.4.0", props: __spreadProps(__spreadValues({}, combo), { DefaultSelectedItems: "[Parent.Default]", Items: `Choices(${ident2(`${col2} (${listName(l)})`)})` }), update: `${v}.Selected.Value` };
        return null;
      case "lookup":
      case "person":
        if (dv) return { variant: "ClassicComboBoxEdit", control: "Classic/ComboBox@2.4.0", props: { DefaultSelectedItems: "Parent.Default", Items: `Choices(${list}.${ident2(internal)})`, SelectMultiple: "false" }, update: `${v}.Selected` };
        return null;
    }
  }
  function dataCard(l, field, mode, n, pos) {
    const { column, type } = fieldColumn(l, field);
    const internal = internalName(l, field).name;
    const list = `[@${listIdent(l)}]`;
    const col2 = patchColumn(l, field);
    const key2 = {
      name: n.key,
      control: "Label@2.5.1",
      metadataKey: "FieldName",
      props: { AutoHeight: "true", Height: "34", Text: "Parent.DisplayName", Width: "Parent.Width - 60", Wrap: "false", X: "30", Y: "10" },
      children: []
    };
    const card = (variant, props2, children) => ({
      name: n.card,
      control: DATA_CARD,
      variant,
      locked: true,
      props: __spreadValues({
        DataField: fxStr2(internal),
        DisplayName: `DataSourceInfo(${list}, DataSourceInfo.DisplayName, ${ident2(internal)})`,
        Required: `DataSourceInfo(${list}, DataSourceInfo.Required, ${ident2(internal)})`,
        Width: String(Math.round(pos.width)),
        X: String(pos.x),
        Y: String(pos.y)
      }, props2),
      children
    });
    const below = `${n.key}.Y + ${n.key}.Height + 5`;
    if (mode === "display") {
      const value2 = {
        name: n.value,
        control: "Label@2.5.1",
        metadataKey: "FieldValue",
        props: { AutoHeight: "true", DisplayMode: "Parent.DisplayMode", Height: "27", PaddingBottom: "0", PaddingLeft: "0", PaddingRight: "0", PaddingTop: "0", Text: "Parent.Default", Width: "Parent.Width - 60", X: "30", Y: below },
        children: []
      };
      return card("ClassicTextualView", { Default: displayFx("ThisItem", column, type, l.kind) }, [key2, value2]);
    }
    const spec = editValue(l, field, n.value, internal);
    if (!spec) return null;
    const value = {
      name: n.value,
      control: spec.control,
      metadataKey: "FieldValue",
      props: __spreadValues({
        BorderColor: "If(IsBlank(Parent.Error), Parent.BorderColor, Color.Red)",
        DisplayMode: "Parent.DisplayMode",
        Tooltip: "Parent.DisplayName",
        Width: "Parent.Width - 60",
        X: "30",
        Y: below
      }, spec.props),
      children: []
    };
    const error = {
      name: n.error,
      control: "Label@2.5.1",
      metadataKey: "ErrorMessage",
      props: {
        AutoHeight: "true",
        Color: "RGBA(168, 0, 0, 1)",
        FontWeight: "FontWeight.Semibold",
        Height: "10",
        Live: "Live.Assertive",
        PaddingBottom: "0",
        PaddingLeft: "0",
        PaddingRight: "0",
        PaddingTop: "0",
        Size: "14",
        Text: "Parent.Error",
        Visible: "Parent.DisplayMode = DisplayMode.Edit",
        Width: "Parent.Width - 60",
        X: "30",
        Y: `${n.value}.Y + ${n.value}.Height`
      },
      children: []
    };
    const star = {
      name: n.star,
      control: "Label@2.5.1",
      metadataKey: "FieldRequired",
      props: { Align: "Align.Center", Height: `${n.key}.Height`, Text: '"*"', Visible: "And(Parent.Required, Parent.DisplayMode = DisplayMode.Edit)", Width: "30", Wrap: "false", Y: `${n.key}.Y` },
      children: []
    };
    return card(
      spec.variant,
      __spreadProps(__spreadValues({
        Default: `ThisItem.${ident2(col2)}`
      }, spec.maxLength ? { MaxLength: `DataSourceInfo(${list}, DataSourceInfo.MaxLength, ${ident2(internal)})` } : {}), {
        Update: spec.update
      }),
      [key2, value, error, star]
    );
  }
  function cardGrid(points) {
    const cluster = (vals) => {
      const sorted = [...new Set(vals)].sort((a, b) => a - b);
      const starts = [];
      for (const v of sorted) if (!starts.length || v - starts[starts.length - 1] > 24) starts.push(v);
      return (v) => starts.filter((s) => s <= v + 24).length - 1;
    };
    const col2 = cluster(points.map((p) => p.x));
    const row = cluster(points.map((p) => p.y));
    const cells2 = points.map((p) => ({ x: Math.max(0, col2(p.x)), y: Math.max(0, row(p.y)) }));
    const columns = Math.min(4, Math.max(1, ...cells2.map((c) => c.x + 1)));
    return { cells: cells2.map((c) => ({ x: Math.min(c.x, columns - 1), y: c.y })), columns };
  }
  function formSuccessFx(v, then) {
    const keep2 = `UpdateContext({${v}: Self.LastSubmit})`;
    if (then == null ? void 0 : then.includes("Notify(")) return `${keep2}; ${then}`;
    return `${keep2}; Notify(${fxStr2("Saved")}, NotificationType.Success)${then ? `; ${then}` : ""}`;
  }
  var FORM_FAILURE_FX = `Notify(${fxStr2("Could not save: ")} & Self.Error, NotificationType.Error)`;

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
  var fxStr3 = (s) => `"${s.replace(/"/g, '""')}"`;
  function humanize(name) {
    var _a;
    if (!name) return "";
    const parts = stripDataName(name.replace(/\s*\[\s*[a-z ]+?\s*\]\s*/gi, " ").trim()).split("/").map((p) => p.replace(/\b\w+\s*=\s*[^,]+,?/g, "").trim()).map((p) => p.replace(/^(ic|icon|img|image|btn|button)[\s_-]+/i, "").replace(/[_-]+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s+/g, " ")).filter((p) => p && !GENERIC.test(p));
    const last = (_a = parts[parts.length - 1]) != null ? _a : "";
    if (!last) return "";
    const s = last.replace(/([a-z])([A-Z])/g, "$1 $2");
    return s[0].toUpperCase() + s.slice(1).toLowerCase();
  }
  function firstText(n) {
    const walk2 = (x) => {
      var _a, _b;
      if (!x.visible) return "";
      if (x.type === "TEXT") return (_b = (_a = x.text) == null ? void 0 : _a.characters.replace(/\s+/g, " ").trim()) != null ? _b : "";
      for (const c of x.children) {
        const t = walk2(c);
        if (t) return t;
      }
      return "";
    };
    return walk2(n).slice(0, 80);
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
      var _a, _b;
      const n = nodeOf.get(c.name);
      const p = c.props;
      const clickable = p.OnSelect != null;
      if (isType(c, "Classic/Button")) {
        if (p.Text === '""') {
          const words2 = labelFor(n, "text") || "Button";
          p.Text = fxStr3(words2);
          p.Color = p.HoverColor = p.PressedColor = p.DisabledColor = "RGBA(0, 0, 0, 0)";
          p.Size = "1";
        }
        focusRing(p);
        p.TabIndex = "0";
      } else if (isType(c, "Classic/TextInput")) {
        const words2 = labelFor(n);
        p.AccessibleLabel = words2 ? fxStr3(words2) : p.HintText ? "Self.HintText" : '"Text input"';
        focusRing(p);
      } else if (isType(c, "Classic/DropDown") || isType(c, "Classic/DatePicker") || isType(c, "Classic/Toggle")) {
        p.AccessibleLabel = fxStr3(labelFor(n, "text") || (isType(c, "Classic/Toggle") ? "Switch" : isType(c, "Classic/DatePicker") ? "Date" : "Choose an option"));
        p.TabIndex = "0";
        (_a = p.FocusedBorderThickness) != null ? _a : p.FocusedBorderThickness = "2";
      } else if (isType(c, "Classic/CheckBox")) {
        if (p.Text === '""') p.Text = fxStr3(labelFor(n, "text") || "Check box");
        p.TabIndex = "0";
      } else if (isType(c, "ListBox") || isType(c, "RichTextEditor")) {
        p.AccessibleLabel = fxStr3(labelFor(n) || (isType(c, "ListBox") ? "List" : "Text editor"));
        (_b = p.TabIndex) != null ? _b : p.TabIndex = "0";
      } else if (["Camera", "PenInput", "Audio", "Video", "Microphone"].some((t) => isType(c, t))) {
        const fallback = { Camera: "Camera", PenInput: "Signature", Audio: "Audio", Video: "Video", Microphone: "Microphone" }[c.control.split("@")[0]];
        p.AccessibleLabel = fxStr3(labelFor(n) || fallback);
      } else if (isType(c, "Classic/Icon")) {
        const words2 = labelFor(n);
        if (clickable) {
          p.AccessibleLabel = fxStr3(words2 || "Icon button");
          p.TabIndex = "0";
          focusRing(p);
        } else p.AccessibleLabel = '""';
      } else if (isType(c, "Gallery")) {
        const ref = parseDataName(n == null ? void 0 : n.name);
        p.AccessibleLabel = fxStr3(labelFor(n) || (ref ? humanize(ref.source) : "") || "List");
      } else if (isType(c, "Image")) {
        const words2 = labelFor(n);
        if (clickable) {
          p.AccessibleLabel = fxStr3(words2 || "Image button");
          p.TabIndex = "0";
          focusRing(p);
        } else p.AccessibleLabel = words2 && !inGallery ? fxStr3(words2) : '""';
      } else if (isType(c, "Label") || isType(c, "Rectangle")) {
        if (clickable) {
          p.TabIndex = "0";
          focusRing(p);
          if (isType(c, "Rectangle")) p.AccessibleLabel = fxStr3(labelFor(n) || "Button");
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
    const walk2 = (n, behind, op) => {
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
        walk2(k, bg, o);
      });
    };
    walk2(root, white, 1);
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
    datepicker: "Classic/DatePicker@2.6.0",
    combobox: "Classic/ComboBox@2.4.0",
    radio: "Classic/Radio@2.3.0",
    slider: "Classic/Slider@2.1.0",
    rating: "Rating@2.1.0",
    icon: "Classic/Icon@2.5.0",
    timer: "Timer@2.1.1",
    listbox: "ListBox@2.2.0",
    richeditor: "RichTextEditor@2.7.1",
    camera: "Camera@2.4.0",
    barcode: "BarcodeReader@1.0.25",
    pen: "PenInput@2.3.0",
    addmedia: "AddMedia@2.2.1",
    audio: "Audio@2.3.1",
    video: "Video@2.4.2",
    microphone: "Microphone@2.2.0",
    pdf: "PDFViewer@2.5.0",
    map: "Map@1.8.27",
    address: "AddressInput@1.3.21",
    columnchart: "BarChart@2.4.0",
    piechart: "PieChart@2.3.0",
    dataGrid: "ModernDataGrid@1.8.0",
    gridColumn: "ModernDataGridColumn@1.2.0"
  };
  var CANVAS_COMPONENT = "CanvasComponent";
  var allNodes = (n) => n.children.flatMap((c) => [c, ...allNodes(c)]);
  var lookFill = (n) => {
    const f = [...n.fills].reverse().find((p) => p.kind === "solid");
    return f ? rgba(f.color, n.opacity) : null;
  };
  var OVERLAY_VAR = "locOverlay";
  var num2 = (v) => {
    const r = Math.round(v * 100) / 100;
    return Object.is(r, -0) ? "0" : String(r);
  };
  function rgba(c, opacity = 1) {
    if (!c) return "RGBA(0, 0, 0, 0)";
    const a = Math.round(c.a * opacity * 1e3) / 1e3;
    return `RGBA(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a})`;
  }
  var fxString2 = (s) => {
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
  function gradientPicture(g, w, h, op = 1) {
    var _a;
    const r = (v) => Math.round(v * 1e3) / 1e3;
    const [a, b, c] = g.handles && g.handles.length >= 2 ? g.handles : [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 0 }];
    const stops = g.stops.map((s) => `<stop offset="${r(s.position)}" stop-color="rgb(${Math.round(s.color.r)},${Math.round(s.color.g)},${Math.round(s.color.b)})" stop-opacity="${r(s.color.a * op)}"/>`).join("");
    const type = (_a = g.type) != null ? _a : "LINEAR";
    let def;
    if (type === "LINEAR") {
      def = `<linearGradient id="g" gradientUnits="objectBoundingBox" x1="${r(a.x)}" y1="${r(a.y)}" x2="${r(b.x)}" y2="${r(b.y)}">${stops}</linearGradient>`;
    } else {
      const c2 = c != null ? c : { x: a.x - (b.y - a.y), y: a.y + (b.x - a.x) };
      const m = [b.x - a.x, b.y - a.y, c2.x - a.x, c2.y - a.y, a.x, a.y].map(r).join(" ");
      def = `<radialGradient id="g" gradientUnits="objectBoundingBox" cx="0" cy="0" r="1" gradientTransform="matrix(${m})">${stops}</radialGradient>`;
    }
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>${def}</defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`;
    const bytes = new Uint8Array(svg.length);
    for (let i = 0; i < svg.length; i++) bytes[i] = svg.charCodeAt(i);
    return dataUri(bytes, "image/svg+xml");
  }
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
      /** Roles decided from a layer's siblings rather than the layer alone (see sameKindAsSiblings). */
      this.roleOverride = /* @__PURE__ */ new Map();
      /** Drawn pies (by layer id) that become a pie chart control, with the data read from their legend. */
      this.pieCharts = /* @__PURE__ */ new Map();
      this.data = [];
      this.linkedGalleries = [];
      /** Studio Edit and Display forms on this screen ("Order form {Orders}" frames). */
      this.dataForms = [];
      /** > 0 while drawing a component definition: no nested components, overlays or screen variables there. */
      this.inDef = 0;
      /** Actions that run before a layer's own prototype actions (select a tab, switch a variant). */
      this.extraActions = /* @__PURE__ */ new Map();
      /** Layers whose "change to" click was turned into a variant switch. */
      this.changeHandled = /* @__PURE__ */ new Set();
      this.selection = /* @__PURE__ */ new Map();
      /** Overlay frame id -> name of its layer on the screen. */
      this.overlayNames = /* @__PURE__ */ new Map();
      this.usedDefs = /* @__PURE__ */ new Set();
      // ----- app logic from layer-name tags (logic.ts) -----
      this.dialogs = [];
      this.dialogFor = /* @__PURE__ */ new Map();
      this.roles = /* @__PURE__ */ new Set();
      this.flowCalls = [];
      this.flows = [];
      this.navTargets = /* @__PURE__ */ new Set();
      var _a;
      this.names = usedNames != null ? usedNames : /* @__PURE__ */ new Set();
      if (mediaPool) this.media = mediaPool;
      this.ctx = (_a = o.context) != null ? _a : buildContext([]);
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
      var _a, _b, _c, _d, _e, _f;
      const parts = [...(_a = this.extraActions.get(n.id)) != null ? _a : []];
      for (const r of (_b = n.reactions) != null ? _b : []) {
        if (r.kind === "back") parts.push("Back()");
        else if (r.kind === "overlay") {
          const ov = this.ctx.overlays.get(r.targetId);
          if (!ov || this.inDef) {
            this.warn(`"${n.name}": its prototype opens an overlay${r.targetName ? ` ("${r.targetName}")` : ""} that was not found; add the popup in Power Apps.`, n, "Include the overlay frame in the file (or the selection) you convert.");
            continue;
          }
          parts.push(`UpdateContext({${OVERLAY_VAR}: ${fxString2(this.overlayName(r.targetId))}})`);
        } else if (r.kind === "close") {
          if (this.inDef) continue;
          parts.push(`UpdateContext({${OVERLAY_VAR}: ""})`);
        } else if (r.kind === "changeTo") {
          if (!this.changeHandled.has(n.id) && !this.selection.has(n.id))
            this.warn(`"${n.name}": its click switches the component to another variant; that only converts when the variant is in the converted frames or its component set.`, n, "Convert the whole file, or include the component set.");
        } else if (r.kind === "scrollTo") this.warn(`"${n.name}": "scroll to" prototype links are not converted.`, n, "Use a gallery or a container with scrolling in Power Apps.", "info");
        else if (r.kind === "url") parts.push(`Launch(${fxString2(r.url)})`);
        else if (r.kind === "navigate") {
          if (!r.targetName && !((_c = this.o.screenNames) == null ? void 0 : _c.has(r.targetId))) {
            this.warn(`"${n.name}": its prototype link points at a frame that was not found; the click does nothing.`, n, "Link it to a frame in this file, or remove the interaction.");
            continue;
          }
          const target = (_f = (_d = this.o.screenNames) == null ? void 0 : _d.get(r.targetId)) != null ? _f : screenNameFor((_e = r.targetName) != null ? _e : "");
          parts.push(`Navigate(${target}, ScreenTransition.None)`);
          this.navTargets.add(target);
        }
      }
      return this.logicActions(n, parts);
    }
    /** The click's actions with the layer's [notify] messages after them; behind a dialog when it has [confirm]. */
    logicActions(n, parts) {
      var _a, _b, _c, _d, _e, _f, _g, _h, _i;
      const lg = n.logic;
      if (lg) {
        if (lg.flow && this.inDef) this.warn(`"${n.name}": [flow] inside a component is not converted; the click does not run the flow.`, n, "Put the tag on the component instance on the screen instead.");
        else if (lg.flow) {
          parts.push(`__FLOW_${this.flowCalls.length}__`);
          this.flowCalls.push({ name: lg.flow.name, args: (_a = lg.flow.args) != null ? _a : [], node: n });
          this.count("flow");
        }
        parts.push(...lg.notify.map(notifyFx));
        if (lg.confirm && this.inDef) this.warn(`"${n.name}": [confirm] inside a component is not converted; the click runs without asking.`, n, "Put the tag on the component instance on the screen instead.", "info");
        else if (lg.confirm) {
          if (!parts.length) {
            this.warn(`"${n.name}": [confirm] asks before a click that does nothing yet; the dialog's button only closes it.`, n, "Add a prototype link or another tag ([notify], [flow]) for the dialog to run.", "info");
          }
          let name = this.dialogFor.get(n.id);
          if (!name) {
            name = this.makeName("dlg", null, "Confirm " + n.name);
            this.dialogFor.set(n.id, name);
            const text = (_g = (_d = (_c = (_b = textDescendants(n)[0]) == null ? void 0 : _b.text) == null ? void 0 : _c.characters) == null ? void 0 : _d.trim()) != null ? _g : n.type === "TEXT" ? (_f = (_e = n.text) == null ? void 0 : _e.characters) == null ? void 0 : _f.trim() : "";
            const fill = lookFill(n);
            const solid2 = fill && !/, 0\)$/.test(fill) && !/RGBA\(25[0-5], 25[0-5], 25[0-5]/.test(fill) ? fill : "RGBA(0, 120, 212, 1)";
            const color = n.type !== "TEXT" && ((_i = (_h = textDescendants(n)[0]) == null ? void 0 : _h.text) == null ? void 0 : _i.style.color) && solid2 !== "RGBA(0, 120, 212, 1)" ? rgba(textDescendants(n)[0].text.style.color, 1) : "RGBA(255, 255, 255, 1)";
            this.dialogs.push({
              name,
              message: lg.confirm,
              actions: [`UpdateContext({${OVERLAY_VAR}: ""})`, ...parts].join("; "),
              confirmText: text && text.length <= 24 && !text.includes("\n") ? text : "Confirm",
              fill: solid2,
              color
            });
          }
          this.count("confirm");
          return `UpdateContext({${OVERLAY_VAR}: ${fxString2(name)}})`;
        }
      }
      return parts.length ? parts.join("; ") : null;
    }
    /** One full-screen layer per [confirm] dialog: a dimmed backdrop and a card with the question,
     *  Cancel and the confirm button (which closes the dialog, then runs the click). */
    dialogLayers() {
      const out = [];
      const radius = (r) => ({ RadiusTopLeft: r, RadiusTopRight: r, RadiusBottomLeft: r, RadiusBottomRight: r });
      for (const d of this.dialogs) {
        const close = `UpdateContext({${OVERLAY_VAR}: ""})`;
        const lines = Math.max(1, Math.ceil(d.message.length / 44));
        const msgH = lines * 22 + 8;
        const cardH = 24 + msgH + 20 + 40 + 24;
        const backdrop = {
          name: this.makeName("btn", null, d.name.replace(/^dlg/, "") + "Backdrop"),
          control: CONTROL.button,
          props: __spreadProps(__spreadValues({
            X: "0",
            Y: "0",
            Width: "Parent.Width",
            Height: "Parent.Height",
            Text: '""',
            Fill: "RGBA(0, 0, 0, 0.4)",
            HoverFill: "Self.Fill",
            PressedFill: "Self.Fill",
            BorderStyle: "BorderStyle.None",
            BorderThickness: "0",
            FocusedBorderThickness: "0",
            TabIndex: "-1"
          }, radius("0")), {
            OnSelect: close
          }),
          children: []
        };
        const message = {
          name: this.makeName("lbl", null, d.name.replace(/^dlg/, "") + "Message"),
          control: CONTROL.label,
          props: {
            X: "24",
            Y: "24",
            Width: "Parent.Width - 48",
            Height: String(msgH),
            Text: fxString2(d.message),
            Size: "12",
            Color: "RGBA(36, 36, 36, 1)",
            VerticalAlign: "VerticalAlign.Top"
          },
          children: []
        };
        const btn = (suffix, text, x, fill, color, border, onSelect) => ({
          name: this.makeName("btn", null, d.name.replace(/^dlg/, "") + suffix),
          control: CONTROL.button,
          props: __spreadProps(__spreadValues({
            X: x,
            Y: "Parent.Height - 64",
            Width: "120",
            Height: "40",
            Text: fxString2(text),
            Size: "11",
            Fill: fill,
            Color: color,
            HoverFill: "ColorFade(Self.Fill, -10%)",
            PressedFill: "ColorFade(Self.Fill, -20%)",
            HoverColor: "Self.Color",
            PressedColor: "Self.Color",
            BorderColor: border,
            BorderThickness: "1",
            BorderStyle: "BorderStyle.Solid"
          }, radius("4")), {
            OnSelect: onSelect
          }),
          children: []
        });
        const card = {
          name: this.makeName("con", null, d.name.replace(/^dlg/, "") + "Card"),
          control: CONTROL.container,
          variant: "ManualLayout",
          props: __spreadValues({
            X: "(Parent.Width - Self.Width) / 2",
            Y: "(Parent.Height - Self.Height) / 2",
            Width: "Min(400, Parent.Width - 32)",
            Height: String(cardH),
            Fill: "RGBA(255, 255, 255, 1)",
            BorderThickness: "0",
            BorderStyle: "BorderStyle.None",
            DropShadow: "DropShadow.Regular"
          }, radius("8")),
          children: [
            message,
            btn("Cancel", "Cancel", "Parent.Width - 280", "RGBA(255, 255, 255, 1)", "RGBA(36, 36, 36, 1)", "RGBA(209, 209, 209, 1)", close),
            btn("Confirm", d.confirmText, "Parent.Width - 144", d.fill, d.color, d.fill, d.actions)
          ]
        };
        out.push({
          name: d.name,
          control: CONTROL.container,
          variant: "ManualLayout",
          props: __spreadValues({
            X: "0",
            Y: "0",
            Width: "Parent.Width",
            Height: "Parent.Height",
            Visible: `${OVERLAY_VAR} = ${fxString2(d.name)}`,
            Fill: "RGBA(0, 0, 0, 0)",
            BorderThickness: "0",
            BorderStyle: "BorderStyle.None",
            DropShadow: "DropShadow.None"
          }, radius("0")),
          children: [backdrop, card]
        });
      }
      return out;
    }
    /** [role: Group]: the layer shows only for members of the group. */
    applyRoles(n, c) {
      var _a, _b;
      const groups = (_b = (_a = n.logic) == null ? void 0 : _a.roles) != null ? _b : [];
      if (!groups.length) return;
      if (this.inDef) {
        this.warn(`"${n.name}": [role] inside a component is not converted; the layer shows to everyone.`, n, "Put the tag on the component instance on the screen instead.");
        return;
      }
      groups.forEach((g) => this.roles.add(g));
      const cond = roleCondition(groups);
      c.props.Visible = c.props.Visible ? `(${c.props.Visible}) && (${cond})` : cond;
      this.count("role");
    }
    /** [required], [email], [number], [phone] fields: the screen's submit buttons stay disabled until
     *  they check out, and a field with a format gets a red border while its text does not fit. */
    /** [flow: Name (A, B)]: put `'Name'.Run(...)` in place of each click's marker, passing the values
     *  of the inputs named A and B (found by layer name anywhere on the screen). */
    applyFlows(controls) {
      if (!this.flowCalls.length) return;
      const modern = this.o.controlSet === "modern";
      const KIND2 = {
        [CONTROL.input]: "input",
        [CONTROL.dropdown]: "dropdown",
        [CONTROL.combobox]: "combobox",
        [CONTROL.checkbox]: "checkbox",
        [CONTROL.toggle]: "toggle",
        [CONTROL.datepicker]: "datepicker",
        [CONTROL.radio]: "radio"
      };
      const all2 = [];
      const walk2 = (cs) => cs.forEach((c) => (all2.push(c), c.control === CONTROL.gallery ? null : walk2(c.children)));
      walk2(controls);
      const firstInput = (c) => KIND2[c.control] ? c : c.children.reduce((f, k) => f != null ? f : firstInput(k), null);
      const byName = /* @__PURE__ */ new Map();
      for (const c of all2) {
        const n = this.nodeOf.get(c.name);
        if (!n) continue;
        const key2 = n.name.trim().toLowerCase();
        const input2 = firstInput(c);
        if (input2 && !byName.has(key2)) byName.set(key2, input2);
        if (!byName.has(c.name.toLowerCase()) && KIND2[c.control]) byName.set(c.name.toLowerCase(), c);
      }
      const value = (c, number) => {
        const x = c.name;
        switch (KIND2[c.control]) {
          case "input":
            return number ? { fx: `Value(${x}.Text)`, type: "number" } : { fx: `${x}.Text`, type: "string" };
          case "checkbox":
          case "toggle":
            return { fx: `${x}.${modern ? "Checked" : "Value"}`, type: "boolean" };
          case "dropdown":
          case "radio":
            return { fx: `${x}.Selected.Value`, type: "string" };
          case "combobox":
            return { fx: `Concat(${x}.SelectedItems, Value, ", ")`, type: "string" };
          case "datepicker":
            return { fx: `Text(${x}.SelectedDate, "yyyy-mm-dd")`, type: "string" };
        }
      };
      const runs = this.flowCalls.map((call) => {
        var _a, _b;
        const args = [];
        const inputs = [];
        for (const a of call.args) {
          const c = byName.get(a.toLowerCase());
          if (!c) {
            this.warn(`"${call.node.name}": [flow: ${call.name}] passes "${a}", but no input on the screen has that layer name; it is left out.`, call.node, "Name the input layer exactly as in the tag.");
            continue;
          }
          const v = value(c, ((_b = (_a = this.nodeOf.get(c.name)) == null ? void 0 : _a.logic) == null ? void 0 : _b.format) === "number");
          args.push(v.fx);
          inputs.push({ title: a, type: v.type });
        }
        const known = this.flows.find((f) => f.name.toLowerCase() === call.name.toLowerCase());
        if (!known) this.flows.push({ name: call.name, inputs });
        else if (known.inputs.map((i) => i.type).join() !== inputs.map((i) => i.type).join())
          this.warn(`"${call.node.name}": [flow: ${call.name}] passes different inputs than another use of the same flow.`, call.node, "Pass the same inputs, in the same order, everywhere the flow runs.");
        return flowRunFx(call.name, args);
      });
      const fill = (s) => s.replace(/__FLOW_(\d+)__/g, (_, i) => runs[+i]);
      const deep = (cs) => cs.forEach((c) => {
        for (const k of Object.keys(c.props)) if (c.props[k].includes("__FLOW_")) c.props[k] = fill(c.props[k]);
        deep(c.children);
      });
      deep(controls);
    }
    applyValidation(controls) {
      const modern = this.o.controlSet === "modern";
      const KIND2 = {
        [CONTROL.input]: "input",
        [CONTROL.dropdown]: "dropdown",
        [CONTROL.combobox]: "combobox",
        [CONTROL.checkbox]: "checkbox",
        [CONTROL.toggle]: "toggle",
        [CONTROL.datepicker]: "datepicker",
        [CONTROL.radio]: "radio"
      };
      const checks = [];
      const marked = [];
      const auto = [];
      const seen = /* @__PURE__ */ new Set();
      const firstInput = (c) => KIND2[c.control] ? c : c.children.reduce((f, k) => f != null ? f : firstInput(k), null);
      const clickOf = (c) => c.control === CONTROL.button ? c : c.children.reduce((f, k) => f != null ? f : clickOf(k), null);
      const visit = (c) => {
        var _a, _b, _c, _d, _e, _f, _g;
        if (c.control === CONTROL.gallery) return;
        const n = this.nodeOf.get(c.name);
        const lg = n == null ? void 0 : n.logic;
        if (n && lg && (lg.required || lg.format) && !seen.has(n.id + "#v")) {
          const input2 = firstInput(c);
          if (!input2) this.warn(`"${n.name}": [${lg.required ? "required" : lg.format}] is on a layer that is not an input; nothing is checked.`, n, "Put the tag on the text field, dropdown or check box itself.");
          else {
            seen.add(n.id + "#v");
            const fx = fieldValidFx(input2.name, KIND2[input2.control], modern, lg.required, lg.format);
            if (fx) checks.push(fx);
            if (lg.format && KIND2[input2.control] === "input") {
              const text = "Self.Text";
              const bad = `!IsBlank(${text}) && !${formatFx(text, lg.format)}`;
              input2.props.BorderColor = `If(${bad}, RGBA(209, 52, 56, 1), ${(_a = input2.props.BorderColor) != null ? _a : "RGBA(166, 166, 166, 1)"})`;
            }
            this.count("validated");
          }
        }
        if (n && (lg == null ? void 0 : lg.submit) && !seen.has(n.id + "#s")) {
          seen.add(n.id + "#s");
          const b = clickOf(c);
          if (b) marked.push(b);
        } else if (c.control === CONTROL.button && !((_b = n == null ? void 0 : n.logic) == null ? void 0 : _b.submit)) {
          const words2 = c.props.Text && c.props.Text !== '""' ? c.props.Text.replace(/^"|"$/g, "") : n ? (_g = (_d = (_c = textDescendants(n)[0]) == null ? void 0 : _c.text) == null ? void 0 : _d.characters) != null ? _g : (_f = (_e = n.text) == null ? void 0 : _e.characters) != null ? _f : "" : "";
          if (SUBMIT_WORDS.test(words2) && c.props.OnSelect !== `UpdateContext({${OVERLAY_VAR}: ""})`) auto.push(c);
        }
        c.children.forEach(visit);
      };
      controls.forEach(visit);
      if (!checks.length) return;
      const buttons = marked.length ? marked : auto;
      if (!buttons.length) {
        this.warn(`The screen checks ${checks.length} field${checks.length === 1 ? "" : "s"}, but no button submits them, so nothing waits for them.`, void 0, "Add [submit] to the layer name of the button that saves or sends the screen.");
        return;
      }
      const ok = checks.join(" && ");
      for (const b of buttons) {
        b.props.DisplayMode = b.props.DisplayMode ? `If(${ok}, ${b.props.DisplayMode}, DisplayMode.Disabled)` : `If(${ok}, DisplayMode.Edit, DisplayMode.Disabled)`;
      }
    }
    /** A {Source.Field} layer outside a list: keep the sample value, note the field it should show. */
    /** Galleries that read a SharePoint list: a search box on the screen filters them (StartsWith on
     *  a text column, which SharePoint runs on the server for any number of items), and a message
     *  shows when nothing matches. */
    wireLinkedGalleries(controls) {
      var _a, _b;
      if (!this.linkedGalleries.length) return;
      const all2 = [];
      const walk2 = (cs) => cs.forEach((c) => (all2.push(c), walk2(c.children)));
      walk2(controls);
      const search = all2.filter((c) => {
        var _a2;
        return c.control === CONTROL.input && (/search|find|filter/i.test(c.name) || /search|find/i.test((_a2 = c.props.HintText) != null ? _a2 : ""));
      });
      for (const g of this.linkedGalleries) {
        const gal = all2.find((c) => c.name === g.gallery);
        if (!gal) continue;
        const list = listIdent(g.link);
        const conds = [];
        const notes = [];
        const col2 = searchColumn(g.link, g.fields);
        if (search.length === 1 && col2) {
          conds.push(`StartsWith(${fxIdent(col2)}, ${search[0].name}.Text)`);
          notes.push(`${search[0].name} filters it by ${col2}.`);
          if (!this.data.some((x) => x.control === search[0].name))
            this.data.push({ control: search[0].name, property: "Default", source: g.link.source, field: null, todo: `Search box: filters ${gal.name} as the user types; starts empty.`, linked: true, done: true });
        } else if (search.length > 1) this.warn(`${gal.name} reads ${listName(g.link)}; the screen has several search boxes, so none was wired to it.`, void 0, `Set its Items to Filter(${list}, StartsWith(Title, YourSearchBox.Text)).`, "info");
        for (const d of this.data.filter((x) => {
          var _a2;
          return x.linked && x.property === "Items" && x.field && ((_a2 = x.source) != null ? _a2 : "").toLowerCase() === g.link.source.toLowerCase();
        })) {
          const dd = all2.find((c) => c.name === d.control);
          if (!dd || dd.control !== CONTROL.dropdown) continue;
          const cond = pickFilterFx(g.link, d.field, dd.name);
          if (!cond) continue;
          conds.push(cond);
          dd.props.AllowEmptySelection = "true";
          delete dd.props.Default;
          notes.push(`${dd.name} filters it by ${fieldColumn(g.link, d.field).column}; left empty it shows every row.`);
          d.todo += ` It filters ${gal.name}; left empty, ${gal.name} shows every row.`;
        }
        let items = conds.length ? `Filter(${list}, ${conds.join(", ")})` : list;
        const sortBtn = all2.find((c) => /sort/i.test(c.name) && [CONTROL.button, CONTROL.image, CONTROL.label].includes(c.control) && !c.props.OnSelect);
        const sortCol = g.link.sort ? fieldColumn(g.link, g.link.sort.column) : sortBtn && col2 ? { column: col2, type: "text" } : null;
        if (sortCol && !canSort(sortCol.type, g.link.kind)) {
          this.warn(`${gal.name}: ${g.link.kind === "dataverse" ? "Dataverse" : "SharePoint"} cannot sort ${listName(g.link)} by ${sortCol.column} (a ${sortCol.type} column) on the server, so it was left unsorted.`, void 0, "Sort by a text, number or date column instead.", "info");
        } else if (sortCol) {
          const first = ((_a = g.link.sort) == null ? void 0 : _a.descending) ? "SortOrder.Descending" : "SortOrder.Ascending";
          const other = ((_b = g.link.sort) == null ? void 0 : _b.descending) ? "SortOrder.Ascending" : "SortOrder.Descending";
          let order = first;
          if (sortBtn) {
            const v = this.makeName("loc", null, `${gal.name.replace(/^gal/, "")}SortFlipped`);
            sortBtn.props.OnSelect = `UpdateContext({${v}: !${v}})`;
            order = `If(${v}, ${other}, ${first})`;
            notes.push(`${sortBtn.name} flips the order.`);
            this.data.push({ control: sortBtn.name, property: "OnSelect", source: g.link.source, field: null, todo: `Sort button: flips the order of ${gal.name}.`, linked: true, done: true });
          }
          items = `Sort(${items}, ${fxIdent(sortCol.column)}, ${order})`;
          notes.push(`It is sorted by ${sortCol.column}.`);
        }
        gal.props.Items = items;
        gal.props.LoadingSpinner = "LoadingSpinner.Data";
        const gd = this.data.find((x) => x.control === gal.name);
        if (gd && notes.length) gd.todo += " " + notes.join(" ");
        const parent = all2.find((c) => c.children.includes(gal));
        const siblings = parent ? parent.children : controls;
        const emptyName = this.makeName("lbl", null, `${gal.name.replace(/^gal/, "")}Empty`);
        const gp = gal.props;
        const flow = !!(parent == null ? void 0 : parent.props.LayoutDirection);
        const props2 = {};
        for (const k of flow ? ["Width", "AlignInContainer", "LayoutMinWidth"] : ["X", "Y", "Width"]) if (gp[k] != null) props2[k] = gp[k];
        Object.assign(props2, {
          Height: "48",
          Text: fxString2(`No ${listName(g.link)} to show`),
          Align: "Align.Center",
          VerticalAlign: "VerticalAlign.Middle",
          Color: "RGBA(96, 94, 92, 1)",
          Size: "11",
          Visible: `IsEmpty(${gal.name}.AllItems)`
        });
        siblings.splice(siblings.indexOf(gal) + (flow ? 0 : 1), 0, { name: emptyName, control: CONTROL.label, props: props2, children: [] });
      }
    }
    /** Forms that save. A screen with fields linked to one list or table ({Orders.Title} inputs,
     *  dropdowns, date pickers, toggles) and a button named Save or Submit becomes an edit form: the
     *  fields show the item in a screen variable (blank for a new item), Save patches them back, and
     *  Delete and Cancel buttons do what they say. A linked gallery's click passes its row along. */
    wireForms(controls) {
      var _a, _b, _c, _d;
      const all2 = [];
      const walk2 = (cs) => cs.forEach((c) => (all2.push(c), walk2(c.children)));
      walk2(controls);
      const KIND2 = {
        [CONTROL.input]: "input",
        [CONTROL.dropdown]: "dropdown",
        [CONTROL.datepicker]: "datepicker",
        [CONTROL.toggle]: "toggle",
        [CONTROL.checkbox]: "checkbox"
      };
      const clickable = (c) => [CONTROL.button, CONTROL.image, CONTROL.label].includes(c.control);
      const says = (re, c) => re.test(c.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2"));
      const dialogNames = new Set(this.dialogs.map((d) => d.name));
      const inDialog = /* @__PURE__ */ new Set();
      const mark = (c) => (inDialog.add(c), c.children.forEach(mark));
      all2.filter((c) => dialogNames.has(c.name)).forEach(mark);
      const closeFx = `UpdateContext({${OVERLAY_VAR}: ""})`;
      const runsAt = (c) => {
        var _a2, _b2;
        const m = (_a2 = c.props.OnSelect) == null ? void 0 : _a2.match(new RegExp(`^UpdateContext\\(\\{${OVERLAY_VAR}: "(\\w+)"\\}\\)$`));
        const d = m && this.dialogs.find((x) => x.name === m[1]);
        const layer = d && all2.find((x) => x.name === d.name);
        const btns = [];
        const grab = (x) => (x.control === CONTROL.button && btns.push(x), x.children.forEach(grab));
        if (layer) grab(layer);
        const ok = btns.filter((x) => {
          var _a3;
          return (_a3 = x.props.OnSelect) == null ? void 0 : _a3.startsWith(closeFx);
        }).pop();
        if (!ok) return { target: c, then: (_b2 = c.props.OnSelect) != null ? _b2 : null, prefix: "" };
        const rest = ok.props.OnSelect.startsWith(closeFx) ? ok.props.OnSelect.slice(closeFx.length).replace(/^;\s*/, "") : ok.props.OnSelect;
        return { target: ok, then: rest || null, prefix: `${closeFx}; ` };
      };
      for (const g of this.linkedGalleries) {
        const gal = all2.find((c) => c.name === g.gallery);
        if (!gal) continue;
        const v2 = itemVar(g.link.source);
        const inRow = [];
        const rows = (cs) => cs.forEach((c) => (inRow.push(c), rows(c.children)));
        rows([gal]);
        for (const c of inRow) if ((_a = c.props.OnSelect) == null ? void 0 : _a.includes("Navigate(")) c.props.OnSelect = passItem(c.props.OnSelect, v2, "ThisItem");
        for (const c of all2) {
          if (inRow.includes(c) || !clickable(c) || !says(NEW_RE, c) || !((_b = c.props.OnSelect) == null ? void 0 : _b.includes("Navigate("))) continue;
          c.props.OnSelect = passItem(c.props.OnSelect, v2, "Blank()");
        }
      }
      const form = this.dataForms.find((f) => f.mode === "edit" && all2.some((c) => c.name === f.name));
      if (form) {
        const frm = all2.find((c) => c.name === form.name);
        const v2 = itemVar(form.link.source);
        const saves = all2.filter((c) => !inDialog.has(c) && clickable(c) && says(SAVE_RE, c));
        if (saves.length > 1) this.warn(`This screen has more than one Save button; only ${saves[0].name} submits ${form.name}.`, void 0, "Keep one Save button per form.", "info");
        if (saves[0]) {
          const sv2 = runsAt(saves[0]);
          sv2.target.props.OnSelect = `${sv2.prefix}SubmitForm(${form.name})`;
          frm.props.OnSuccess = formSuccessFx(v2, sv2.then);
          frm.props.OnFailure = FORM_FAILURE_FX;
          this.data.push({ control: saves[0].name, property: "OnSelect", source: form.link.source, field: null, todo: `Save: submits ${form.name}, which checks required fields and saves to ${listName(form.link)}. Shows a message either way.`, linked: true, done: true });
        }
        const del2 = all2.find((c) => !inDialog.has(c) && clickable(c) && says(DELETE_RE, c));
        if (del2) {
          const dl = runsAt(del2);
          dl.target.props.OnSelect = dl.prefix + deleteFx(form.link, v2, dl.then);
          del2.props.DisplayMode = `If(IsBlank(${v2}), DisplayMode.Disabled, ${(_c = del2.props.DisplayMode) != null ? _c : "DisplayMode.Edit"})`;
          this.data.push({ control: del2.name, property: "OnSelect", source: form.link.source, field: null, todo: `Delete: removes the item in ${form.name} from ${listName(form.link)}; disabled for a new item.`, linked: true, done: true });
        }
        const cancel2 = all2.find((c) => !inDialog.has(c) && clickable(c) && says(CANCEL_RE, c) && !c.props.OnSelect);
        if (cancel2) {
          cancel2.props.OnSelect = `ResetForm(${form.name}); Back()`;
          this.data.push({ control: cancel2.name, property: "OnSelect", source: form.link.source, field: null, todo: "Cancel: undoes the changes and goes back.", linked: true, done: true });
        }
        return;
      }
      const fields = this.data.filter((d) => d.linked && d.field && d.source && all2.some((c) => c.name === d.control && KIND2[c.control]));
      const sources = [...new Set(fields.map((f) => f.source.toLowerCase()))];
      const save = all2.filter((c) => !inDialog.has(c) && clickable(c) && says(SAVE_RE, c));
      if (!sources.length || !save.length) return;
      if (sources.length > 1 || save.length > 1) {
        this.warn(`This screen has ${sources.length > 1 ? "fields from more than one list or table" : "more than one Save button"}, so no form was wired to it.`, void 0, "Keep one form per screen: fields from one list and one Save button.", "info");
        return;
      }
      const link2 = findLink(this.o.sharePoint, fields[0].source);
      if (!link2) return;
      const v = itemVar(link2.source);
      const values = {};
      const used = [];
      for (const f of fields) {
        const c = all2.find((x) => x.name === f.control);
        const kind = KIND2[c.control];
        const value = fieldValueFx(link2, f.field, kind, c.name);
        const col2 = patchColumn(link2, f.field);
        if (!value) {
          this.warn(`${c.name} can't save ${col2} (a ${fieldColumn(link2, f.field).type} column); it was left out of the form.`, void 0, "Use a dropdown for choice, person and lookup columns, a date picker for dates and a toggle for Yes/No.", "info");
          continue;
        }
        values[col2] = value;
        used.push(c);
        if (kind === "dropdown") {
          const d = fieldDefaultFx(link2, f.field, kind, v);
          if (d) c.props[d.property] = d.fx;
          c.props.AllowEmptySelection = "true";
        } else {
          const d = kind === "input" ? { property: "Default", fx: propertyFx(link2, v, f.field, "Default") } : fieldDefaultFx(link2, f.field, kind, v);
          if (d) c.props[d.property] = d.fx;
        }
        f.todo = `Form field: shows ${col2} of the item being edited (${v}, blank for a new one) and saves it with ${save[0].name}.`;
        f.done = true;
      }
      if (!used.length) return;
      const btn = save[0];
      const sv = runsAt(btn);
      sv.target.props.OnSelect = sv.prefix + saveFx(link2, v, values, sv.then);
      this.data.push({ control: btn.name, property: "OnSelect", source: link2.source, field: null, todo: `Save: writes ${used.map((c) => c.name).join(", ")} to ${listName(link2)}, as a new item when ${v} is blank. Shows a message either way.`, linked: true, done: true });
      const del = all2.find((c) => !inDialog.has(c) && clickable(c) && says(DELETE_RE, c));
      if (del) {
        const dl = runsAt(del);
        dl.target.props.OnSelect = dl.prefix + deleteFx(link2, v, dl.then);
        del.props.DisplayMode = `If(IsBlank(${v}), DisplayMode.Disabled, ${(_d = del.props.DisplayMode) != null ? _d : "DisplayMode.Edit"})`;
        this.data.push({ control: del.name, property: "OnSelect", source: link2.source, field: null, todo: `Delete: removes the item being edited from ${listName(link2)}; disabled for a new item.`, linked: true, done: true });
      }
      const cancel = all2.find((c) => !inDialog.has(c) && clickable(c) && says(CANCEL_RE, c) && !c.props.OnSelect);
      if (cancel) {
        cancel.props.OnSelect = `${used.map((c) => `Reset(${c.name})`).join("; ")}; Back()`;
        this.data.push({ control: cancel.name, property: "OnSelect", source: link2.source, field: null, todo: "Cancel: undoes the changes and goes back.", linked: true, done: true });
      }
    }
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
      const link2 = findLink(this.o.sharePoint, ref.source);
      if (link2 && ref.field) {
        const col2 = fieldColumn(link2, ref.field).column;
        if (prop === "Items") {
          target.props.Items = propertyFx(link2, "", ref.field, prop);
          this.data.push({ control: target.name, property: prop, source: ref.source, field: ref.field, todo: `Lists the ${col2} values of ${listName(link2)}.`, linked: true, done: true });
          return;
        }
        target.props[prop] = `${fxComment(`${path}: shows the first item of ${listName(link2)}; point it at the item this screen is about`)}
${propertyFx(link2, `First(${listIdent(link2)})`, ref.field, prop)}`;
        this.data.push({
          control: target.name,
          property: prop,
          source: ref.source,
          field: ref.field,
          todo: `Shows ${col2} of the first item in ${listName(link2)}; replace First(${listIdent(link2)}) with the item this screen is about, such as a gallery's Selected item.`,
          linked: true
        });
        return;
      }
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
      const key2 = msg + "\0" + ((_a = n == null ? void 0 : n.id) != null ? _a : "");
      if (!this.issues.has(key2)) this.issues.set(key2, { message: msg, fix, severity, nodeId: n == null ? void 0 : n.id, nodeName: n == null ? void 0 : n.name });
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
      liftLogicTags(root);
      if (!this.o.context) this.ctx = buildContext([root]);
      for (const o of this.ctx.overlays.values()) liftLogicTags(o);
      for (const set of this.ctx.variantSets.values()) set.forEach(liftLogicTags);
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
          if (this.needsFillLayers(root)) {
            const { base, layers } = this.fillLayers(root, op);
            screenProps.Fill = base != null ? base : "RGBA(255, 255, 255, 1)";
            controls.unshift(...layers);
          } else {
            const bg = this.backgroundImage(root, op);
            if (bg) controls.unshift(bg);
          }
        }
      } else {
        const c = this.container(root, { kind: "root" }, op, /* @__PURE__ */ new Map(), this.o.name);
        name = c.name;
        controls = [c];
      }
      const overlays = [...this.overlayLayers(root), ...this.dialogLayers()];
      this.applyFlows([...controls, ...overlays]);
      this.applyValidation([...controls, ...overlays]);
      if (overlays.length) {
        screenProps.OnVisible = `UpdateContext({${OVERLAY_VAR}: ""})`;
        if (kind === "screen") controls.push(...overlays);
        else {
          const c = controls[0];
          const w = this.wrap(__spreadProps(__spreadValues({}, root), { name: root.name + " with popups" }), { kind: "root" }, [this.reposition(c), ...overlays]);
          w.props.Width = c.props.Width === "Parent.Width" ? "Parent.Width" : num2(root.width);
          w.props.Height = c.props.Height === "Parent.Height" ? "Parent.Height" : num2(root.height);
          controls = [w];
        }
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
      this.wireLinkedGalleries(controls);
      this.wireForms(controls);
      if (this.o.controlSet === "modern") modernize(controls);
      return __spreadValues(__spreadValues({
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
        components: [...this.usedDefs].map((k) => this.ctx.definitions.get(k).def),
        sources: this.sources
      }, this.roles.size ? { roles: [...this.roles] } : {}), this.flows.length ? { flows: this.flows } : {});
    }
    // ----- prototype overlays -----
    /** Name of an overlay's layer, which is also the value OVERLAY_VAR takes while it is open. */
    overlayName(id) {
      var _a;
      let n = this.overlayNames.get(id);
      if (!n) {
        n = this.makeName("ovl", (_a = this.ctx.overlays.get(id)) != null ? _a : null, "Popup");
        this.overlayNames.set(id, n);
      }
      return n;
    }
    /** One full-screen layer per overlay the screen opens: backdrop, then the overlay frame where Figma puts it. */
    overlayLayers(root) {
      var _a;
      const out = [];
      const done = /* @__PURE__ */ new Set();
      for (; ; ) {
        const next = [...this.overlayNames.keys()].find((id) => !done.has(id));
        if (!next) break;
        done.add(next);
        const ov = this.ctx.overlays.get(next);
        const s = (_a = ov.overlay) != null ? _a : { position: "CENTER", background: null, closeOnOutside: false };
        const name = this.overlayNames.get(next);
        this.count("overlay");
        const close = `UpdateContext({${OVERLAY_VAR}: ""})`;
        const backdrop = {
          name: this.makeName("btn", null, name.replace(/^ovl/, "") + "Backdrop"),
          control: CONTROL.button,
          props: __spreadValues({
            X: "0",
            Y: "0",
            Width: "Parent.Width",
            Height: "Parent.Height",
            Text: '""',
            Fill: rgba(s.background),
            HoverFill: "Self.Fill",
            PressedFill: "Self.Fill",
            BorderStyle: "BorderStyle.None",
            BorderThickness: "0",
            FocusedBorderThickness: "0",
            RadiusTopLeft: "0",
            RadiusTopRight: "0",
            RadiusBottomLeft: "0",
            RadiusBottomRight: "0"
          }, s.closeOnOutside ? { OnSelect: close } : {}),
          children: []
        };
        const content = this.node(__spreadProps(__spreadValues({}, ov), { x: 0, y: 0, reactions: [], visible: true, child: { grow: 0, stretch: false, absolute: false } }), { kind: "manual", x: 0, y: 0 }, 1, /* @__PURE__ */ new Map());
        const layers = [backdrop];
        if (content) {
          const W = num2(ov.width);
          const H = num2(ov.height);
          const pos = s.position;
          const fullW = ov.width >= root.width - 1;
          const fullH = ov.height >= root.height - 1;
          content.props.Width = fullW ? "Parent.Width" : W;
          content.props.Height = fullH ? "Parent.Height" : H;
          content.props.X = fullW || /LEFT$/.test(pos) ? "0" : /RIGHT$/.test(pos) ? `Parent.Width - ${W}` : `(Parent.Width - ${W}) / 2`;
          content.props.Y = fullH || /^TOP/.test(pos) ? "0" : /^BOTTOM/.test(pos) ? `Parent.Height - ${H}` : `(Parent.Height - ${H}) / 2`;
          if (pos === "MANUAL") this.warn(`"${ov.name}": overlays placed relative to the clicked layer open centered.`, ov, "Set the overlay position to Center or another fixed spot.", "info");
          layers.push(content);
        }
        out.push({
          name,
          control: CONTROL.container,
          variant: "ManualLayout",
          props: {
            X: "0",
            Y: "0",
            Width: "Parent.Width",
            Height: "Parent.Height",
            Visible: `${OVERLAY_VAR} = ${fxString2(name)}`,
            Fill: "RGBA(0, 0, 0, 0)",
            BorderThickness: "0",
            BorderStyle: "BorderStyle.None",
            DropShadow: "DropShadow.None",
            RadiusTopLeft: "0",
            RadiusTopRight: "0",
            RadiusBottomLeft: "0",
            RadiusBottomRight: "0"
          },
          children: layers
        });
      }
      return out;
    }
    // ----- selected items and interaction states -----
    /** Tabs and nav items: the look follows a screen variable that each item's click sets. */
    applySelection(n, c) {
      var _a, _b, _c;
      const g = this.selection.get(n.id);
      if (!g) return;
      this.count("selectable");
      const pick = (a, b) => a || b ? `If(${g.condition}, ${rgba(a)}, ${rgba(b)})` : null;
      if (c.control === CANVAS_COMPONENT) {
        c.props.Variant = `If(${g.condition}, ${fxString2(variantLabel((_a = g.selectedNode.component) == null ? void 0 : _a.variant))}, ${fxString2(variantLabel((_b = g.otherNode.component) == null ? void 0 : _b.variant))})`;
        return;
      }
      const target = c.control === CONTROL.button ? c : c.control === CONTROL.container && ((_c = c.children[0]) == null ? void 0 : _c.control) === CONTROL.container && c.name.startsWith("grp") ? c.children[0] : c;
      const fill = pick(g.selectedLook.fill, g.otherLook.fill);
      if (fill) target.props.Fill = fill;
      if (target.props.BorderColor && (g.selectedLook.border || g.otherLook.border)) target.props.BorderColor = pick(g.selectedLook.border, g.otherLook.border);
      if (target.control === CONTROL.button) {
        const col2 = pick(g.selectedLook.color, g.otherLook.color);
        if (col2) target.props.Color = col2;
        target.props.HoverFill = `ColorFade(Self.Fill, -10%)`;
      } else if (g.selectedLook.color && g.otherLook.color && JSON.stringify(g.selectedLook.color) !== JSON.stringify(g.otherLook.color)) {
        const walk2 = (x) => {
          if (x.control === CONTROL.label && x.props.Color === rgba(lookOf(n).color)) x.props.Color = pick(g.selectedLook.color, g.otherLook.color);
          x.children.forEach(walk2);
        };
        walk2(target);
      }
    }
    /** Hover, pressed and disabled looks from the component set's State variants. */
    applyStates(n, c) {
      var _a, _b, _c, _d, _e;
      if (this.selection.has(n.id)) return;
      const st = stateLooksOf(n, this.ctx);
      if (!st) return;
      const L = st.looks;
      const base = (_a = L.default) != null ? _a : L[st.self];
      if (c.control === CONTROL.button && c.props.Text !== '""') {
        this.count("states");
        const set = (prefix, look) => {
          if (!look) return;
          if (look.fill) c.props[prefix + "Fill"] = rgba(look.fill);
          if (look.color) c.props[prefix + "Color"] = rgba(look.color);
          if (look.border && c.props.BorderThickness !== "0") c.props[prefix + "BorderColor"] = rgba(look.border);
        };
        if (st.self !== "default" && L.default) {
          if (L.default.fill) c.props.Fill = rgba(L.default.fill);
          if (L.default.color) c.props.Color = rgba(L.default.color);
          if (L.default.border && c.props.BorderThickness !== "0") c.props.BorderColor = rgba(L.default.border);
        }
        set("Hover", L.hover);
        set("Pressed", L.pressed);
        set("Disabled", L.disabled);
        if (st.self === "disabled") c.props.DisplayMode = "DisplayMode.Disabled";
        return;
      }
      if (c.control === CONTROL.button) {
        this.count("states");
        const hover = tintBetween(base.fill, (_c = (_b = L.hover) == null ? void 0 : _b.fill) != null ? _c : null);
        const pressed = tintBetween(base.fill, (_e = (_d = L.pressed) == null ? void 0 : _d.fill) != null ? _e : null);
        if (hover) c.props.HoverFill = rgba(hover);
        if (pressed) c.props.PressedFill = rgba(pressed);
        if (st.self === "disabled") c.props.DisplayMode = "DisplayMode.Disabled";
      }
    }
    // ----- canvas components -----
    /** Whether an instance becomes a Power Apps component instance (rather than plain controls). */
    qualifies(n) {
      var _a, _b, _c, _d;
      if (((_a = this.o.components) != null ? _a : "auto") === "off" || this.o.output !== "screen" || this.inDef) return false;
      if (n.type !== "INSTANCE" || !n.component) return false;
      if (descendants(n).some((d) => {
        var _a2;
        return (_a2 = d.reactions) == null ? void 0 : _a2.length;
      })) return false;
      const uses = (_c = (_b = this.ctx.instances.get(n.component.key)) == null ? void 0 : _b.length) != null ? _c : 1;
      return uses >= 2 || this.selection.has(n.id) || ((_d = n.reactions) != null ? _d : []).some((r) => r.kind === "changeTo");
    }
    componentInstance(n, place) {
      var _a, _b, _c;
      const e = this.definitionFor(n);
      this.usedDefs.add(n.component.key);
      this.count("component");
      const p = {};
      this.place(p, n, place);
      const label2 = variantLabel(n.component.variant);
      if (e.variants.size > 1) p.Variant = fxString2(label2);
      for (const f of e.fields) p[f.name] = (_a = f.values.get(n.id)) != null ? _a : f.default;
      const name = this.uniqueName(e.def.name.replace(/^cmp/, "") + "_1", (b, i) => `${b.replace(/_1$/, "")}_${i}`);
      if (e.transitions.size && e.transitions.has(label2) && ((_b = n.reactions) != null ? _b : []).some((r) => r.kind === "changeTo")) {
        const v = this.makeName("loc", n, "Variant") + "Variant";
        const cur = `Coalesce(${v}, ${fxString2(label2)})`;
        p.Variant = cur;
        const sw = [...e.transitions].map(([a, b]) => `${fxString2(a)}, ${fxString2(b)}`).join(", ");
        this.extraActions.set(n.id, [...(_c = this.extraActions.get(n.id)) != null ? _c : [], `UpdateContext({${v}: Switch(${cur}, ${sw}, ${cur})})`]);
        this.changeHandled.add(n.id);
        const sizes = [...e.variants].filter(([l]) => l === label2 || [...e.transitions.values()].includes(l));
        if (new Set(sizes.map(([, s]) => s.height)).size > 1 && place.kind !== "root")
          p.Height = `Switch(${cur}, ${sizes.map(([l, s]) => `${fxString2(l)}, ${num2(s.height)}`).join(", ")}, ${p.Height})`;
      }
      return { name, control: CANVAS_COMPONENT, componentName: e.def.name, props: p, children: [] };
    }
    uniqueName(base, next) {
      let name = base;
      for (let i = 2; this.names.has(name.toLowerCase()); i++) name = next(base, i);
      this.names.add(name.toLowerCase());
      return name;
    }
    /** Builds (once per app) the component definition for an instance's component. */
    definitionFor(n) {
      var _a, _b, _c, _d, _e;
      const comp = n.component;
      const have = this.ctx.definitions.get(comp.key);
      if (have) return have;
      const insts = (_a = this.ctx.instances.get(comp.key)) != null ? _a : [n];
      if (!insts.includes(n)) insts.push(n);
      const defName = this.uniqueName("cmp" + pascal(comp.name, "Component"), (b, i) => b + i);
      const bases = /* @__PURE__ */ new Map();
      const of = /* @__PURE__ */ new Map();
      for (const i of [n, ...insts.filter((x) => x !== n)]) {
        const l = variantLabel(i.component.variant);
        if (!bases.has(l)) bases.set(l, i);
        of.set(l, [...(_b = of.get(l)) != null ? _b : [], i]);
      }
      const lib = comp.setId ? (_c = this.ctx.variantSets.get(comp.setId)) != null ? _c : [] : [];
      const transitions = /* @__PURE__ */ new Map();
      const labelOfId = (id) => {
        var _a2, _b2;
        const v = (_a2 = lib.find((x) => x.id === id)) != null ? _a2 : insts.find((x) => {
          var _a3;
          return ((_a3 = x.component) == null ? void 0 : _a3.id) === id;
        });
        return v ? variantLabel((_b2 = v.component) == null ? void 0 : _b2.variant) : null;
      };
      for (let round = 0; round < 8; round++) {
        let added = false;
        for (const [l, b] of [...bases]) {
          const r = ((_d = b.reactions) != null ? _d : []).find((x) => x.kind === "changeTo");
          if (!r || transitions.has(l)) continue;
          const to = labelOfId(r.targetId);
          if (!to) continue;
          transitions.set(l, to);
          if (!bases.has(to)) {
            const v = lib.find((x) => x.id === r.targetId);
            if (v && this.hasAssets(v)) {
              bases.set(to, v);
              added = true;
            }
          }
        }
        if (!added) break;
      }
      for (const [a, b] of [...transitions]) if (!bases.has(b) || !bases.has(a)) transitions.delete(a);
      const fields = /* @__PURE__ */ new Map();
      const bind = /* @__PURE__ */ new Map();
      const usedProp = /* @__PURE__ */ new Set(["variant", "width", "height", "fill", "x", "y", "visible"]);
      const field = (key2, kind, want, dflt) => {
        let f = fields.get(key2);
        if (!f) {
          let nm = pascal(want, "Value");
          for (let i = 2; usedProp.has(nm.toLowerCase()); i++) nm = pascal(want, "Value") + i;
          usedProp.add(nm.toLowerCase());
          f = { name: nm, kind, default: dflt, values: /* @__PURE__ */ new Map() };
          fields.set(key2, f);
        }
        return f;
      };
      const differs = /* @__PURE__ */ new Set();
      for (const [l, b] of bases) {
        const group = (_e = of.get(l)) != null ? _e : [];
        const maps = group.map((i) => {
          const m = /* @__PURE__ */ new Map();
          for (const d of [i, ...allNodes(i)]) m.set(sid(d.id), d);
          return { i, m };
        });
        const vk0 = bases.size > 1 ? l + "|" : "";
        const visit = (d, isRoot) => {
          var _a2, _b2, _c2, _d2, _e2, _f, _g, _h;
          const twin = (i) => i.m.get(sid(d.id));
          const label2 = GENERIC2.test(d.name.trim()) ? "" : d.name;
          if (d.type === "TEXT" && d.text) {
            const key2 = ((_a2 = d.propRefs) == null ? void 0 : _a2.characters) ? "p:" + d.propRefs.characters : "t:" + (label2 || sid(d.id));
            const f = field(key2, "text", (_c2 = (_b2 = d.propRefs) == null ? void 0 : _b2.characters) != null ? _c2 : label2 || "Text", fxString2(applyCase(d.text.characters, d.text.style.textCase)));
            if ((_d2 = d.propRefs) == null ? void 0 : _d2.characters) differs.add(key2);
            for (const x of maps) {
              const t = twin(x);
              if (!(t == null ? void 0 : t.text)) continue;
              const v = fxString2(applyCase(t.text.characters, t.text.style.textCase));
              f.values.set(x.i.id, v);
              if (v !== f.default) differs.add(key2);
            }
            bind.set(d.id, `${defName}.${f.name}`);
            const ck = vk0 + "c:" + (label2 || sid(d.id));
            const cf = field(ck, "color", (label2 || "Text") + " color", rgba(d.text.style.color));
            for (const x of maps) {
              const t = twin(x);
              if (!(t == null ? void 0 : t.text)) continue;
              const v = rgba(t.text.style.color, t.opacity);
              cf.values.set(x.i.id, v);
              if (v !== cf.default) differs.add(ck);
            }
            bind.set(d.id + "#color", `${defName}.${cf.name}`);
            for (const [suffix, want, read] of [
              ["size", "size", (t) => num2(t.text.style.fontSize * this.o.fontScale)],
              ["weight", "weight", (t) => String(t.text.style.fontWeight)]
            ]) {
              const k = vk0 + suffix + ":" + (label2 || sid(d.id));
              const sf = field(k, "number", `${label2 || "Text"} ${want}`, read(d));
              for (const x of maps) {
                const t = twin(x);
                if (!(t == null ? void 0 : t.text)) continue;
                const v = read(t);
                sf.values.set(x.i.id, v);
                if (v !== sf.default) differs.add(k);
              }
              bind.set(d.id + "#" + suffix, `${defName}.${sf.name}`);
            }
          } else if (!isRoot && classify(__spreadProps(__spreadValues({}, d), { visible: true }), this.o) === "vector") {
            const src = this.assets.nodes.get(d.id);
            const key2 = vk0 + "i:" + (label2 || sid(d.id));
            const f = field(key2, "image", (label2 || "Icon") + " image", src ? this.img(src, d.name) : '""');
            for (const x of maps) {
              const t = twin(x);
              const a = t && this.assets.nodes.get(t.id);
              if (!a) continue;
              const v = this.img(a, t.name);
              f.values.set(x.i.id, v);
              if (v !== f.default) differs.add(key2);
            }
            bind.set(d.id, `${defName}.${f.name}`);
          } else if (!isRoot || d.fills.length) {
            const fill = lookFill(d);
            if (fill !== null) {
              const key2 = vk0 + "f:" + (isRoot ? "@root" : label2 || sid(d.id));
              const f = field(key2, "fill", isRoot ? "Background" : (label2 || "Shape") + " fill", fill);
              for (const x of maps) {
                const t = twin(x);
                const v = t ? lookFill(t) : null;
                if (v === null) continue;
                f.values.set(x.i.id, v);
                if (v !== f.default) differs.add(key2);
              }
              bind.set(d.id + "#fill", `${defName}.${f.name}`);
            }
          }
          if (!isRoot) {
            const vk = ((_e2 = d.propRefs) == null ? void 0 : _e2.visible) ? "b:" + d.propRefs.visible : vk0 + "v:" + (label2 || sid(d.id));
            const f = field(vk, "bool", (_g = (_f = d.propRefs) == null ? void 0 : _f.visible) != null ? _g : "Show " + (label2 || "Layer"), d.visible ? "true" : "false");
            if ((_h = d.propRefs) == null ? void 0 : _h.visible) differs.add(vk);
            for (const x of maps) {
              const t = twin(x);
              const v = t ? t.visible ? "true" : "false" : "false";
              f.values.set(x.i.id, v);
              if (v !== f.default) differs.add(vk);
            }
            bind.set(d.id + "#visible", `${defName}.${f.name}`);
          }
          if (classify(__spreadProps(__spreadValues({}, d), { visible: true }), this.o) !== "vector" || isRoot) d.children.forEach((c) => visit(c, false));
        };
        visit(b, true);
      }
      const keep2 = [...fields].filter(([k]) => differs.has(k)).map(([, f]) => f);
      for (const [k, v] of [...bind]) if (!keep2.some((f) => v === `${defName}.${f.name}`)) bind.delete(k);
      this.inDef++;
      const children = [];
      const defaultLabel = variantLabel(n.component.variant) && bases.has(variantLabel(insts[0].component.variant)) ? variantLabel(insts[0].component.variant) : [...bases.keys()][0];
      const variants = /* @__PURE__ */ new Map();
      for (const [l, b] of bases) {
        variants.set(l, { width: b.width, height: b.height });
        const root = __spreadProps(__spreadValues({}, b), { x: 0, y: 0, reactions: [], opacity: 1, visible: true, child: { grow: 0, stretch: false, absolute: false } });
        const c = this.container(root, { kind: "manual", x: 0, y: 0 }, 1, bind);
        Object.assign(c.props, { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height" });
        if (bases.size > 1) c.props.Visible = `${defName}.Variant = ${fxString2(l)}`;
        children.push(c);
      }
      this.inDef--;
      if (this.o.accessibility !== false) applyAccessibility(children, this.nodeOf);
      const first = bases.get(defaultLabel);
      const customProps = [];
      if (bases.size > 1)
        customProps.push({ name: "Variant", dataType: "Text", default: fxString2(defaultLabel), description: `Which variant shows: ${[...bases.keys()].join(" | ")}` });
      const TYPE = { text: "Text", bool: "Boolean", image: "Image", fill: "Color", color: "Color", number: "Number" };
      for (const f of keep2) customProps.push({ name: f.name, dataType: TYPE[f.kind], default: f.default });
      const def = {
        name: defName,
        description: `From the Figma component "${comp.name}".`,
        width: first.width,
        height: first.height,
        customProps,
        props: { Width: num2(first.width), Height: num2(first.height), Fill: "RGBA(0, 0, 0, 0)" },
        children: this.o.controlSet === "modern" ? modernize(children) : children
      };
      const entry = { def, fields: keep2, variants, defaultLabel, transitions };
      this.ctx.definitions.set(comp.key, entry);
      this.names.add(defName.toLowerCase());
      return entry;
    }
    /** Whether a library variant's icons and pictures were exported (else drawing it would show placeholders). */
    hasAssets(v) {
      return allNodes(v).every((d) => classify(__spreadProps(__spreadValues({}, d), { visible: true }), this.o) !== "vector" || this.assets.nodes.has(d.id) || !d.visible);
    }
    // ----- generic node dispatch -----
    node(n, place, op, bind) {
      var _a, _b;
      const c = this.nodeInner(n, place, op, bind);
      if (!c) return c;
      const ref = parseDataName(n.name);
      if ((ref == null ? void 0 : ref.field) && bind.size === 0) this.loneData(c, ref);
      const vis = (_a = bind.get(n.id + "#visible")) != null ? _a : this.v(n, "visible");
      if (vis) c.props.Visible = vis;
      this.applyRoles(n, c);
      this.applySelection(n, c);
      this.applyStates(n, c);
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
        this.applyStates(n, overlay);
        const vis2 = c.props.Visible;
        const switchedHeight = ((_b = c.props.Height) == null ? void 0 : _b.startsWith("Switch(")) ? c.props.Height : null;
        const w = this.wrap(n, place, [this.reposition(c), overlay]);
        if (vis2) w.props.Visible = vis2;
        if (switchedHeight) w.props.Height = switchedHeight;
        return w;
      }
      this.warn(`"${n.name}": a click action on this kind of control was not added.`, n, "Put the interaction on the frame around this layer instead.");
      return c;
    }
    nodeInner(n, place, op, bind) {
      var _a, _b, _c, _d, _e;
      const pie = this.pieCharts.get(n.id);
      if (pie) return this.pieChart(n, pie, place, op * n.opacity);
      const role = (_a = this.roleOverride.get(n.id)) != null ? _a : classify(n, this.o);
      if (role !== "skip") this.effectWarnings(n, role);
      const eff = op * n.opacity;
      if (bind.size === 0 && !this.inDef && n.children.length) {
        const form = this.dataForm(n, place);
        if (form) return form;
      }
      const switches = ((_b = n.reactions) != null ? _b : []).some((r) => r.kind === "changeTo");
      if ((role === "container" || role === "button" && switches) && bind.size === 0 && this.qualifies(n)) return this.componentInstance(n, place);
      switch (role) {
        case "skip":
          return null;
        case "label":
          return n.type === "TEXT" ? this.label(n, place, eff, bind) : this.textBox(n, place, eff, bind);
        case "richtext":
          return this.richText(n, place, eff, bind);
        case "shape":
          return this.shape(n, place, eff, bind);
        case "line":
          return this.line(n, place, eff);
        case "image":
          if (this.needsFillLayers(n) && !bind.get(n.id)) {
            const { base, layers } = this.fillLayers(n, eff);
            const w = this.wrap(n, place, layers);
            if (base) w.props.Fill = base;
            this.radius(w.props, n);
            this.border(w.props, n, eff);
            return w;
          }
          return this.imageFill(n, place, eff, bind);
        case "vector":
          return this.vector(n, place, eff, bind);
        case "button":
          return this.button(n, place, eff, bind);
        case "input":
          return this.input(n, place, eff, bind);
        case "combobox":
        case "radio":
        case "slider":
        case "rating":
          return this.choiceControl(role, n, place, eff);
        case "dropdown":
        case "toggle":
        case "checkbox":
        case "datepicker":
          return this.formControl(role, n, place, eff, bind);
        case "icon":
          return this.builtinIcon(n, place, eff);
        case "timer":
          return this.timer(n, place, eff);
        case "progress":
          return this.progress(n, place, eff);
        case "spinner": {
          const c = this.vector(n, place, eff, bind);
          c.hint = "spinner";
          return c;
        }
        case "listbox":
          return this.listBox(n, place, eff);
        case "richeditor":
          return this.richEditor(n, place, eff);
        case "number": {
          const c = this.input(n, place, eff, bind);
          const field = c.control === CONTROL.input ? c : c.children.find((k) => k.control === CONTROL.input);
          if (field) {
            field.props.Format = "TextFormat.Number";
            const v = ((_e = (_d = (_c = textDescendants(n)[0]) == null ? void 0 : _c.text) == null ? void 0 : _d.characters) != null ? _e : "").trim().replace(/,/g, "");
            if (/^-?\d+(\.\d+)?$/.test(v)) {
              field.props.Default = v;
              delete field.props.HintText;
              field.props.Color = rgba(textDescendants(n)[0].text.style.color, eff);
            }
          }
          this.count("number");
          return c;
        }
        case "camera":
        case "pen":
        case "audio":
        case "video":
        case "microphone":
        case "pdf":
        case "map":
          return this.mediaControl(role, n, place, eff);
        case "barcode":
          return this.barcode(n, place, eff);
        case "address":
          return this.addressInput(n, place, eff);
        case "addpicture":
          return this.addPicture(n, place, eff);
        case "columnchart":
          return this.columnChart(n, place, eff);
        case "piechart": {
          const pc = readPieChart(n);
          this.pieCharts.set(pc.pie.id, pc);
          return this.container(n, place, eff, bind);
        }
        case "attachments": {
          this.count("attachments");
          const c = n.children.length ? this.container(n, place, eff, bind) : this.shape(n, place, eff, bind);
          c.hint = "attachments";
          c.hintText = textDescendants(n).map((t) => t.text.characters.trim()).filter(Boolean)[0];
          return c;
        }
        default:
          return this.container(n, place, eff, bind);
      }
    }
    /** Instances of one component side by side are one kind of control: when the selected option of a
     *  segmented control (Today | Yesterday | Other) reads as a button, the plain ones are buttons too. */
    sameKindAsSiblings(kids) {
      var _a, _b, _c, _d, _e, _f;
      if (!this.o.detectComponents) return;
      const groups = /* @__PURE__ */ new Map();
      for (const k of kids) {
        const name = (_a = k.componentName) != null ? _a : "";
        const key2 = (_e = (_b = k.component) == null ? void 0 : _b.setId) != null ? _e : name.includes("/") ? name.replace(/\s*\/[^/]*$/, "") : (_d = (_c = k.component) == null ? void 0 : _c.key) != null ? _d : name;
        if (key2 && k.type === "INSTANCE") groups.set(key2, [...(_f = groups.get(key2)) != null ? _f : [], k]);
      }
      for (const g of groups.values()) {
        if (g.length < 2) continue;
        const roles = g.map((k) => classify(k, this.o));
        if (!roles.includes("button")) continue;
        g.forEach((k, i) => {
          if ((roles[i] === "label" || roles[i] === "container") && textDescendants(k).length === 1 && Math.abs(k.height - g[roles.indexOf("button")].height) <= 2)
            this.roleOverride.set(k.id, "button");
        });
      }
    }
    children(n, layout, op, bind) {
      const kids = n.children.filter((c) => this.o.includeHidden || c.visible || bind.has(c.id + "#visible")).map((c) => c.visible ? c : __spreadProps(__spreadValues({}, c), { visible: true }));
      if (!this.inDef && bind.size === 0)
        for (const [id, g] of findSelectionGroups(kids, () => this.makeName("locSel", n, "Group"))) {
          this.selection.set(id, g);
          this.extraActions.set(id, [`UpdateContext({${g.variable}: ${fxString2(g.key)}})`]);
        }
      this.sameKindAsSiblings(kids);
      const out = [];
      const listRef = parseDataName(n.name);
      const named = !!listRef && !listRef.field && bind.size === 0;
      let run = layout && (this.o.detectGalleries || named) && bind.size === 0 ? findRepeatRun(n, this.o) : null;
      if (!run && named && layout && !layout.wrap && !kids.some((k) => k.child.absolute)) run = dataRun(kids);
      if (named && !run) this.warn(`"${n.name}": a {Source} list needs auto layout and at least one row frame to become a gallery.`, n, "Turn on auto layout for the list and keep each row as its own frame.");
      let table = null;
      let tableStart = -1;
      if (run && this.o.controlSet === "modern" && !named && !this.inDef && !kids.slice(Math.max(0, run.start - 1), run.end).some((k) => [k, ...descendants(k)].some((d) => parseDataName(d.name)))) {
        for (let h = 0; h <= run.start && !table; h++)
          if (table = readTable(kids[h], kids.slice(h + 1, run.end), h === run.start)) tableStart = h;
      }
      for (let i = 0; i < kids.length; i++) {
        if (table && run && i === tableStart) {
          out.push(this.dataGrid(n, table, layout, op));
          i = run.end - 1;
          continue;
        }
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
    /** A color variable bound to the layer, unless the layer or paint is see-through: Power Fx cannot
     *  make a named color transparent, so the literal color with its opacity is used instead. */
    colorVar(n, slot, op, paint3) {
      const name = this.v(n, slot);
      if (!name) return void 0;
      const alpha = (paint3 == null ? void 0 : paint3.kind) === "solid" ? paint3.color.a : 1;
      if (op * alpha < 0.99) {
        this.warn(`"${n.name}": the color variable ${name} is see-through here, so its color was written out instead.`, n, "Nothing to do; or make a variable with the transparent color and use it.", "info");
        return void 0;
      }
      return name;
    }
    solidFill(n, op) {
      var _a;
      const bound = this.colorVar(n, "fill", op, n.fills[n.fills.length - 1]);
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
        p.BorderColor = (_a = this.colorVar(n, "stroke", op, s)) != null ? _a : rgba(s.color, op);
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
        p.Font = fxString2(s.fontFamily);
        this.warn(`Font "${s.fontFamily}" is not built into Power Apps; it shows only where the font is installed.`, n, "Use a built-in font such as Segoe UI, Open Sans, Lato or Arial.");
      }
      p.FontWeight = fontWeight(s.fontWeight);
      const sizeVar = n && this.v(n, "fontSize");
      p.Size = sizeVar ? `${sizeVar} * ${this.o.fontScale}` : num2(s.fontSize * this.o.fontScale);
      p.Color = (_a = n && this.colorVar(n, "textColor", op, s.color ? { kind: "solid", color: s.color } : void 0)) != null ? _a : rgba(s.color, op);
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
      p.Text = (_b = (_a = bind.get(n.id)) != null ? _a : this.v(n, "characters")) != null ? _b : fxString2(applyCase(t.characters, t.style.textCase));
      this.textProps(p, t.style, op, n);
      const boundColor = bind.get(n.id + "#color");
      if (boundColor) p.Color = boundColor;
      const boundSize = bind.get(n.id + "#size");
      if (boundSize) p.Size = boundSize;
      const boundWeight = bind.get(n.id + "#weight");
      if (boundWeight) p.FontWeight = `If(${boundWeight} >= 700, FontWeight.Bold, ${boundWeight} >= 600, FontWeight.Semibold, ${boundWeight} <= 300, FontWeight.Lighter, FontWeight.Normal)`;
      p.Align = { LEFT: "Align.Left", CENTER: "Align.Center", RIGHT: "Align.Right", JUSTIFIED: "Align.Justify" }[t.alignH];
      p.VerticalAlign = { TOP: "VerticalAlign.Top", CENTER: "VerticalAlign.Middle", BOTTOM: "VerticalAlign.Bottom" }[t.alignV];
      if (t.style.lineHeightPx) p.LineHeight = num2(t.style.lineHeightPx / t.style.fontSize);
      if (t.autoResize === "WIDTH_AND_HEIGHT" || t.autoResize === "TRUNCATE") p.Wrap = "false";
      const line = t.style.lineHeightPx || t.style.fontSize * 1.25;
      if (this.o.responsive !== "off" && n.height < line * 1.6 && !t.characters.includes("\n")) p.Wrap = "false";
      this.zeroPadding(p);
      return { name: this.makeName("lbl", n, "Text"), control: CONTROL.label, props: p, children: [] };
    }
    /** A frame holding one run of text, drawn as a single Label: the frame gives the box (position,
     *  size, fill, border) and the text sits in it through padding, where Figma puts it. */
    textBox(n, place, op, bind) {
      var _a;
      const t = textDescendants(n)[0];
      const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && classify(d, this.o) !== "skip");
      if (others.length) this.warn(`"${n.name}": tagged [label], so only its text is kept; the other layers in it were left out.`, n, "Remove the [label] tag to keep every layer.");
      const off = this.offsetIn(n, t);
      const c = this.label(__spreadProps(__spreadValues({}, t), { x: n.x, y: n.y, width: n.width, height: n.height, child: n.child, constraints: n.constraints, name: t.name }), place, op * t.opacity, bind);
      this.names.delete(c.name.toLowerCase());
      this.nodeOf.delete(c.name);
      delete this.sources[c.name];
      const byText = isGenericName(n.name) || n.type === "INSTANCE";
      c.name = this.makeName("lbl", byText ? __spreadProps(__spreadValues({}, t), { name: "" }) : n, "Text");
      this.sources[c.name] = n.id;
      this.nodeOf.set(c.name, n);
      const p = c.props;
      p.Fill = (_a = this.solidFill(n, op)) != null ? _a : "RGBA(0, 0, 0, 0)";
      this.border(p, n, op);
      const hug = t.text.autoResize === "WIDTH_AND_HEIGHT";
      const midX = off.x + t.width / 2;
      if (Math.abs(midX - n.width / 2) <= 1 && (hug || t.text.alignH === "CENTER")) {
        p.Align = "Align.Center";
        p.PaddingLeft = p.PaddingRight = "0";
      } else {
        p.PaddingLeft = num2(off.x);
        p.PaddingRight = num2(Math.max(0, n.width - off.x - t.width));
        if (hug) p.Align = midX < n.width / 2 ? "Align.Left" : "Align.Right";
      }
      const midY = off.y + t.height / 2;
      if (Math.abs(midY - n.height / 2) <= 1) {
        p.VerticalAlign = "VerticalAlign.Middle";
        p.PaddingTop = p.PaddingBottom = "0";
      } else {
        p.VerticalAlign = { TOP: "VerticalAlign.Top", CENTER: "VerticalAlign.Middle", BOTTOM: "VerticalAlign.Bottom" }[t.text.alignV];
        p.PaddingTop = num2(off.y);
        p.PaddingBottom = num2(Math.max(0, n.height - off.y - t.height));
      }
      return c;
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
      p.ImagePosition = position;
      p.Fill = "RGBA(0, 0, 0, 0)";
      if (src) p.Image = this.img(src, n.name);
      else {
        p.Image = '""';
        p.Fill = "RGBA(229, 231, 235, 1)";
        this.warn(`"${n.name}": the image could not be exported, so a grey box stands in.`, n, "Check that the image shows in Figma, then convert again.");
      }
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
    /** Whether the layer's fills need stacked pictures: a gradient, or a picture with fills over it. */
    needsFillLayers(n) {
      if (this.colorVar(n, "fill", 1)) return false;
      const k = n.fills.findIndex((f) => f.kind !== "solid");
      return k >= 0 && (n.fills[k].kind === "gradient" || k < n.fills.length - 1);
    }
    /**
     * Power Apps controls have one solid Fill, so a layer whose fills stack a picture and gradients is
     * drawn as full-size layers: the solid color under the first picture or gradient (as `base`),
     * then one control per paint above it (pictures, gradients as SVG pictures, solid tints).
     */
    fillLayers(n, op) {
      const k = n.fills.findIndex((f) => f.kind !== "solid");
      const below = n.fills.slice(0, k).filter((f) => f.kind === "solid");
      const base = below.length ? rgba(below[below.length - 1].color, op) : null;
      const layers = [];
      const full = (c) => {
        Object.assign(c.props, { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height" });
        for (const key2 of ["LayoutMinWidth", "LayoutMinHeight", "FillPortions", "AlignInContainer"]) delete c.props[key2];
        return c;
      };
      for (const f of n.fills.slice(k)) {
        if (f.kind === "image") {
          layers.push(full(this.imageFill(__spreadProps(__spreadValues({}, n), { name: n.name + " background", x: 0, y: 0, strokes: [], fills: [f], radii: n.radii }), { kind: "manual", x: 0, y: 0 }, op)));
        } else if (f.kind === "gradient") {
          this.count("gradient");
          const p = {};
          this.imageProps(p, n, gradientPicture(f, n.width, n.height, op), "ImagePosition.Stretch");
          p.BorderThickness = "0";
          p.AccessibleLabel = '""';
          this.radius(p, n);
          this.zeroPadding(p);
          layers.push(full({ name: this.makeName("img", null, `${n.name} gradient`), control: CONTROL.image, props: p, children: [] }));
        } else {
          const p = { Fill: rgba(f.color, op), BorderThickness: "0", BorderStyle: "BorderStyle.None", DropShadow: "DropShadow.None" };
          this.radius(p, n);
          layers.push(full({ name: this.makeName("shp", null, `${n.name} tint`), control: CONTROL.container, variant: "ManualLayout", props: p, children: [] }));
        }
      }
      return { base, layers };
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
      const stacked = !bind.get(n.id + "#fill") && this.needsFillLayers(n) ? this.fillLayers(n, op) : null;
      const fill = stacked ? stacked.base : this.solidFill(n, op);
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
      if (stacked) {
        if (!auto) {
          self.children.unshift(...stacked.layers);
          return self;
        }
        const layers = [...stacked.layers];
        if (stacked.base) {
          const bp = { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height", Fill: stacked.base, BorderThickness: "0", BorderStyle: "BorderStyle.None", DropShadow: "DropShadow.None" };
          this.radius(bp, n);
          layers.unshift({ name: this.makeName("shp", null, `${n.name} fill`), control: CONTROL.container, variant: "ManualLayout", props: bp, children: [] });
        }
        self.props.Fill = "RGBA(0, 0, 0, 0)";
        return this.wrap(n, place, [...layers, this.reposition(self)]);
      }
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
      var _a, _b, _c, _d;
      if (n.type === "TEXT") return this.linkButton(n, place, op, bind);
      const t = textDescendants(n)[0];
      const others = descendants(n).filter((d) => d !== t && d.children.length === 0 && d.type !== "TEXT" && classify(d, this.o) !== "skip");
      const hasExtras = others.some((d) => !(d.type === "RECTANGLE" && d.width >= n.width - 1 && d.height >= n.height - 1));
      if (hasExtras || !t) {
        this.count("button");
        const visual = this.container(n, { kind: "manual", x: 0, y: 0 }, op, bind);
        this.reposition(visual);
        return this.wrap(n, place, [visual, this.overlayButton(n, visual)]);
      }
      this.count("button");
      const s = t.text.style;
      const p = {};
      this.place(p, n, place);
      p.Text = (_b = (_a = bind.get(t.id)) != null ? _a : this.v(t, "characters")) != null ? _b : fxString2(applyCase(t.text.characters, s.textCase));
      this.textProps(p, s, op, t);
      const bgRect = descendants(n).find((d) => d.type !== "TEXT" && d.fills.length > 0 && d.width >= n.width - 1 && d.height >= n.height - 1);
      const bgNode = n.fills.length || !bgRect ? n : __spreadProps(__spreadValues({}, n), { fills: bgRect.fills, strokes: bgRect.strokes, strokeWeight: bgRect.strokeWeight, radii: bgRect.radii, vars: bgRect.vars });
      const stacked = this.needsFillLayers(bgNode) ? this.fillLayers(bgNode, op) : null;
      p.Fill = stacked ? (_c = stacked.base) != null ? _c : "RGBA(0, 0, 0, 0)" : (_d = this.solidFill(bgNode, op)) != null ? _d : "RGBA(0, 0, 0, 0)";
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
      const btn = { name: this.makeName("btn", n, "Button"), control: CONTROL.button, props: p, children: [] };
      if (!stacked) return btn;
      if (stacked.base) {
        const bp = { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height", Fill: stacked.base, BorderThickness: "0", BorderStyle: "BorderStyle.None", DropShadow: "DropShadow.None" };
        this.radius(bp, bgNode);
        stacked.layers.unshift({ name: this.makeName("shp", null, `${n.name} fill`), control: CONTROL.container, variant: "ManualLayout", props: bp, children: [] });
      }
      p.Fill = "RGBA(0, 0, 0, 0)";
      p.HoverFill = "RGBA(255, 255, 255, 0.1)";
      p.PressedFill = "RGBA(0, 0, 0, 0.1)";
      return this.wrap(n, place, [...stacked.layers, this.reposition(btn)]);
    }
    /** A text layer with a click (a nav or footer link): a transparent button that looks like the text. */
    linkButton(n, place, op, bind) {
      var _a, _b;
      this.count("button");
      const t = n.text;
      const p = {};
      this.place(p, n, place);
      p.Text = (_b = (_a = bind.get(n.id)) != null ? _a : this.v(n, "characters")) != null ? _b : fxString2(applyCase(t.characters, t.style.textCase));
      this.textProps(p, t.style, op, n);
      p.Align = { LEFT: "Align.Left", CENTER: "Align.Center", RIGHT: "Align.Right", JUSTIFIED: "Align.Left" }[t.alignH];
      p.VerticalAlign = { TOP: "VerticalAlign.Top", CENTER: "VerticalAlign.Middle", BOTTOM: "VerticalAlign.Bottom" }[t.alignV];
      this.zeroPadding(p);
      p.Fill = "RGBA(0, 0, 0, 0)";
      p.HoverFill = "RGBA(0, 0, 0, 0)";
      p.PressedFill = "RGBA(0, 0, 0, 0)";
      p.HoverColor = "ColorFade(Self.Color, 25%)";
      p.PressedColor = "ColorFade(Self.Color, -20%)";
      p.BorderStyle = "BorderStyle.None";
      p.BorderThickness = "0";
      p.FocusedBorderThickness = "1";
      p.RadiusTopLeft = p.RadiusTopRight = p.RadiusBottomLeft = p.RadiusBottomRight = "0";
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
        p.HintText = (_c = (_b = bind.get(t.id)) != null ? _b : this.v(t, "characters")) != null ? _c : fxString2(t.text.characters);
        this.textProps(p, t.text.style, op, t);
        p.Color = `ColorFade(${rgba(t.text.style.color, op)}, -55%)`;
        p.PaddingLeft = num2(this.offsetIn(n, t).x);
      } else p.PaddingLeft = "12";
      p.PaddingRight = "8";
      p.PaddingTop = "0";
      p.PaddingBottom = "0";
      if (/password/i.test(n.name)) p.Mode = "TextMode.Password";
      const input2 = { name: this.makeName("txt", n, "Input"), control: CONTROL.input, props: p, children: [] };
      const icons = descendants(n).filter((d) => classify(d, this.o) === "vector" && !descendants(n).some((a) => a !== d && classify(a, this.o) === "vector" && descendants(a).includes(d)));
      if (icons.length === 0) return input2;
      const layers = [this.reposition(input2)];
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
        p.Items = `[${fxString2(txt)}]`;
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
        p.Text = t ? (_a = bind.get(t.id)) != null ? _a : fxString2(t.text.characters) : '""';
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
        p.Default = `${theme.variable} = ${fxString2(on)}`;
        p.OnChange = `Set(${theme.variable}, If(Self.Value, ${fxString2(on)}, ${fxString2(off)}))`;
        this.count("themeToggle");
      }
      return { name: this.makeName("tgl", n, "Toggle"), control: CONTROL.toggle, props: p, children: [] };
    }
    // ----- less common controls (Phase 6) -----
    /** A built-in Power Apps icon, coloured like the layer. */
    builtinIcon(n, place, op) {
      this.count("icon");
      const p = {};
      this.place(p, n, place);
      p.Icon = `Icon.${iconName(n)}`;
      p.Color = rgba(iconColor(n), op);
      p.Fill = "RGBA(0, 0, 0, 0)";
      this.zeroPadding(p);
      p.BorderThickness = "0";
      p.FocusedBorderThickness = "0";
      return { name: this.makeName("ico", n, "Icon"), control: CONTROL.icon, props: p, children: [] };
    }
    /** A countdown: the timer runs for the time the design shows and displays what is left. */
    timer(n, place, op) {
      this.count("timer");
      const t = textDescendants(n).find((d) => clockSeconds(d.text.characters) != null);
      const secs = clockSeconds(t.text.characters);
      const p = {};
      this.place(p, n, place);
      p.Duration = String(Math.max(1, secs) * 1e3);
      const fmt = secs >= 3600 ? "hh:mm:ss" : "mm:ss";
      p.Text = `Text(Time(0, 0, RoundUp((Self.Duration - Self.Value) / 1000, 0)), "${fmt}")`;
      p.AutoStart = "false";
      p.Repeat = "false";
      this.textProps(p, t.text.style, op, t);
      p.Align = { LEFT: "Align.Left", CENTER: "Align.Center", RIGHT: "Align.Right", JUSTIFIED: "Align.Left" }[t.text.alignH];
      const bg = this.solidFill(n, op);
      p.Fill = bg != null ? bg : "RGBA(0, 0, 0, 0)";
      p.HoverFill = bg ? `ColorFade(Self.Fill, -10%)` : "RGBA(0, 0, 0, 0)";
      p.PressedFill = p.HoverFill;
      p.HoverColor = "Self.Color";
      p.PressedColor = "Self.Color";
      this.border(p, n, op);
      this.radius(p, n);
      return { name: this.makeName("tmr", n, "Timer"), control: CONTROL.timer, props: p, children: [] };
    }
    /** A track with a shorter bar in it. The bar's width is a share of the track, so binding the
     *  share to data later is one formula. */
    progress(n, place, op) {
      var _a, _b, _c, _d, _e;
      this.count("progress");
      const all2 = [n, ...descendants(n)];
      const painted = all2.filter((d) => d.fills.some((f) => f.kind === "solid" && f.color.a > 0));
      const track = (_a = painted.find((d) => d.width >= n.width - 1)) != null ? _a : null;
      const bar = (_b = painted.filter((d) => d !== track && d.width < n.width - 1).sort((a, b) => b.width - a.width)[0]) != null ? _b : null;
      const share = bar ? Math.max(0, Math.min(1, bar.width / n.width)) : 0;
      const w = this.wrap(n, place, []);
      if (track) {
        w.props.Fill = (_c = this.solidFill(track, op)) != null ? _c : "RGBA(0, 0, 0, 0)";
        this.radius(w.props, track);
      }
      w.props.LayoutMinHeight = (_d = w.props.LayoutMinHeight) != null ? _d : "1";
      if (bar) {
        const bp = { X: "0", Y: "0", Height: "Parent.Height", Width: `Parent.Width * ${num2(Math.round(share * 1e3) / 1e3)}` };
        bp.Fill = (_e = this.solidFill(bar, op)) != null ? _e : "RGBA(0, 120, 212, 1)";
        this.radius(bp, bar);
        bp.BorderThickness = "0";
        w.children.push({ name: this.makeName("bar", bar, "ProgressValue"), control: CONTROL.container, variant: "ManualLayout", props: __spreadProps(__spreadValues({}, bp), { DropShadow: "DropShadow.None", BorderStyle: "BorderStyle.None" }), children: [] });
      }
      w.hint = "progress";
      return w;
    }
    /** A list of choices that stays open: one item per text line in the design. */
    listBox(n, place, op) {
      this.count("listbox");
      const texts = textDescendants(n);
      const p = {};
      this.place(p, n, place);
      p.Items = `[${texts.map((t) => fxString2(t.text.characters.trim())).join(", ")}]`;
      this.textProps(p, texts[0].text.style, op, texts[0]);
      const bg = this.solidFill(n, op);
      if (bg) p.Fill = bg;
      this.border(p, n, op);
      const rows = n.children.filter((c) => c.visible && textDescendants(c).length === 1);
      const sel = rows.find((r) => {
        const f = this.solidFill(r, op);
        return f != null && f !== bg && !/, 0\)$/.test(f);
      });
      if (sel) {
        const label2 = textDescendants(sel)[0];
        p.Default = fxString2(label2.text.characters.trim());
        p.SelectionFill = this.solidFill(sel, op);
        p.SelectionColor = rgba(label2.text.style.color, op);
      }
      const first = texts[0];
      p.ItemPaddingLeft = num2(Math.max(0, this.offsetIn(n, first).x));
      return { name: this.makeName("lst", n, "ListBox"), control: CONTROL.listbox, props: p, children: [] };
    }
    // ----- media and capture controls (Phase 6, part 2) -----
    // Property lists checked against Studio by pasting each control: these controls take fewer
    // properties than the classic ones (no corner radii on most, no AccessibleLabel on PDF and map).
    /** Box-shaped media controls that fill the layer: camera, pen input, audio, video, microphone,
     *  PDF viewer and map. Their content (a stream, a recording, a document) comes at run time. */
    mediaControl(role, n, place, op) {
      this.count(role);
      const p = {};
      this.place(p, n, place);
      this.border(p, n, op);
      const bg = this.solidFill(n, op);
      if (role === "pen" || role === "video" || role === "microphone" || role === "audio" || role === "pdf") {
        if (bg) p.Fill = bg;
      }
      if (role === "pen") {
        const t = textDescendants(n)[0];
        p.Color = t ? rgba(t.text.style.color, op) : "RGBA(0, 0, 0, 1)";
        p.Mode = "PenMode.Draw";
      }
      if (role === "microphone") {
        const t = textDescendants(n)[0];
        if (t) p.Color = rgba(t.text.style.color, op);
        if (bg) p.HoverFill = p.PressedFill = "ColorFade(Self.Fill, -10%)";
      }
      if (role === "map") {
        const r = Math.max(...n.radii);
        if (r > 0) p.BorderRadius = num2(Math.min(r, Math.min(n.width, n.height) / 2));
      }
      const prefix = { camera: "cam", pen: "pen", audio: "aud", video: "vid", microphone: "mic", pdf: "pdf", map: "map" }[role];
      const kind = { camera: "Camera", pen: "PenInput", audio: "Audio", video: "Video", microphone: "Microphone", pdf: "PdfViewer", map: "Map" }[role];
      return { name: this.makeName(prefix, n, kind), control: CONTROL[role], props: p, children: [] };
    }
    /** A button that opens the device's barcode scanner, with the design's text. */
    barcode(n, place, op) {
      this.count("barcode");
      const p = {};
      this.place(p, n, place);
      const t = textDescendants(n)[0];
      p.Text = fxString2((t == null ? void 0 : t.text.characters.trim()) || "Scan");
      if (t) {
        const tp = {};
        this.textProps(tp, t.text.style, op, t);
        p.Font = tp.Font;
        p.FontWeight = tp.FontWeight;
        p.FontSize = num2(t.text.style.fontSize);
      }
      const r = Math.max(0, ...n.radii);
      p.BorderRadius = num2(Math.min(r, n.height / 2));
      return { name: this.makeName("scn", n, "BarcodeReader"), control: CONTROL.barcode, props: p, children: [] };
    }
    /** An address search box (needs the geospatial features turned on for the environment). */
    addressInput(n, place, op) {
      this.count("address");
      const p = {};
      this.place(p, n, place);
      const t = textDescendants(n)[0];
      if (t) {
        p.HintText = fxString2(t.text.characters.trim());
        const tp = {};
        this.textProps(tp, t.text.style, op, t);
        p.Font = tp.Font;
        p.FontWeight = tp.FontWeight;
        p.FontSize = num2(t.text.style.fontSize);
        p.PaddingLeft = num2(Math.max(0, this.offsetIn(n, t).x));
      }
      const s = n.strokes.find((x) => x.kind === "solid");
      if (s && n.strokeWeight > 0) {
        p.BorderColor = rgba(s.color, op);
        p.BorderThickness = num2(n.strokeWeight);
      }
      const r = Math.max(0, ...n.radii);
      if (r > 0) p.BorderRadius = num2(Math.min(r, n.height / 2));
      return { name: this.makeName("adr", n, "Address"), control: CONTROL.address, props: p, children: [] };
    }
    /** Studio's Add picture: a picture that shows what was picked, under a see-through Add picture
     *  button with the design's words. The frame keeps the design's box. */
    addPicture(n, place, op) {
      this.count("addpicture");
      const w = this.wrap(n, place, []);
      const bg = this.solidFill(n, op);
      if (bg) w.props.Fill = bg;
      this.border(w.props, n, op);
      this.radius(w.props, n);
      const btnName = this.makeName("add", n, "AddPicture");
      const imgName = this.makeName("img", n, "Picture");
      w.children.push({
        name: imgName,
        control: CONTROL.image,
        props: { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height", Image: `${btnName}.Media`, ImagePosition: "ImagePosition.Fill", AccessibleLabel: '""', BorderThickness: "0" },
        children: []
      });
      const t = textDescendants(n)[0];
      const bp = { X: "0", Y: "0", Width: "Parent.Width", Height: "Parent.Height" };
      bp.Text = fxString2((t == null ? void 0 : t.text.characters.trim()) || "Add a picture");
      bp.ChangePictureText = '""';
      if (t) this.textProps(bp, t.text.style, op, t);
      delete bp.Italic;
      delete bp.Underline;
      delete bp.Strikethrough;
      bp.Fill = "RGBA(0, 0, 0, 0)";
      bp.HoverFill = "RGBA(0, 0, 0, 0.04)";
      bp.PressedFill = "RGBA(0, 0, 0, 0.08)";
      bp.BorderThickness = "0";
      bp.BorderStyle = "BorderStyle.None";
      bp.Align = "Align.Center";
      bp.VerticalAlign = "VerticalAlign.Middle";
      bp.AccessibleLabel = fxString2((t == null ? void 0 : t.text.characters.trim()) || "Add a picture");
      w.children.push({ name: btnName, control: CONTROL.addmedia, props: bp, children: [] });
      return w;
    }
    // ----- charts (Phase 6, part 3) -----
    /** A column chart read back from its bars: categories under the bars, values from the numbers
     *  over them, the y axis, or the bar heights. The frame keeps its box and title. */
    columnChart(n, place, op) {
      var _a, _b;
      this.count("columnchart");
      const ch = readColumnChart(n);
      const w = this.wrap(n, place, []);
      const bg = this.solidFill(n, op);
      if (bg) w.props.Fill = bg;
      this.border(w.props, n, op);
      this.radius(w.props, n);
      this.shadow(w.props, n);
      let top = 0;
      if (ch.title) {
        const off = this.offsetIn(n, ch.title);
        const t = this.label(__spreadProps(__spreadValues({}, ch.title), { x: off.x, y: off.y }), { kind: "manual", x: off.x, y: off.y, pw: n.width, ph: n.height }, op, /* @__PURE__ */ new Map());
        if (t) w.children.push(t);
        top = off.y + ch.title.height + 4;
      }
      const p = {};
      const pad2 = 8;
      p.X = num2(pad2);
      p.Y = num2(top || pad2);
      p.Width = `Parent.Width - ${num2(pad2 * 2)}`;
      p.Height = `Parent.Height - ${num2((top || pad2) + pad2)}`;
      p.Items = `Table(${ch.bars.map((b) => `{Label: ${fxString2(b.label)}, Value: ${num2(b.value)}}`).join(", ")})`;
      p["Items.Labels"] = "Label";
      p["Items.Series1"] = "Value";
      p.NumberOfSeries = "1";
      p.ItemColorSet = `[${ch.bars.map((b) => rgba(b.color, op)).join(", ")}]`;
      p.Markers = ch.valueLabels ? "true" : "false";
      p.GridStyle = ch.gridLines ? "GridStyle.All" : "GridStyle.None";
      const pitch = ch.bars.length > 1 ? (ch.bars[ch.bars.length - 1].node.x - ch.bars[0].node.x) / (ch.bars.length - 1) : 0;
      const gap = pitch - ch.bars[0].node.width;
      if (gap > 0) p.ItemsGap = num2(Math.round(gap));
      if (ch.bars.every((b) => b.label.length <= 8)) p.XLabelAngle = "0";
      if (ch.axisText) {
        const tp = {};
        this.textProps(tp, ch.axisText.text.style, op, ch.axisText);
        p.Font = tp.Font;
        p.Size = tp.Size;
        p.Color = tp.Color;
      }
      p.BorderThickness = "0";
      p.AccessibleLabel = fxString2(((_b = (_a = ch.title) == null ? void 0 : _a.text) == null ? void 0 : _b.characters.trim()) || "Chart");
      w.children.push({ name: this.makeName("cht", n, "ColumnChart"), control: CONTROL.columnchart, props: p, children: [] });
      return w;
    }
    /** The pie of a pie chart, with the slices its legend lists. */
    pieChart(n, pc, place, op) {
      this.count("piechart");
      const p = {};
      this.place(p, n, place);
      p.Items = `Table(${pc.slices.map((s) => `{Label: ${fxString2(s.label)}, Value: ${num2(s.value)}}`).join(", ")})`;
      p["Items.Labels"] = "Label";
      p["Items.Series"] = "Value";
      p.ItemColorSet = `[${pc.slices.map((s) => rgba(s.color, op)).join(", ")}]`;
      p.ShowLabels = "false";
      p.ItemBorderThickness = "0";
      p.BorderThickness = "0";
      const tp = {};
      this.textProps(tp, pc.legendText.text.style, op, pc.legendText);
      p.Font = tp.Font;
      p.Size = tp.Size;
      p.Color = tp.Color;
      return { name: this.makeName("pie", n, "PieChart"), control: CONTROL.piechart, props: p, children: [] };
    }
    /** A formatted text editor, starting with the text the design shows. */
    richEditor(n, place, op) {
      this.count("richeditor");
      const p = {};
      this.place(p, n, place);
      const body = textDescendants(n).filter((t) => t.height > 0).sort((a, b) => b.text.characters.length - a.text.characters.length)[0];
      p.Default = body ? fxString2(body.text.characters) : '""';
      return { name: this.makeName("rte", n, "RichText"), control: CONTROL.richeditor, props: p, children: [] };
    }
    // ----- more input controls -----
    /** Combo box, radio group, slider and rating, read from how the Figma layer is drawn. */
    choiceControl(role, n, place, op) {
      var _a, _b, _c, _d, _e, _f;
      this.count(role);
      const p = {};
      this.place(p, n, place);
      const texts = textDescendants(n);
      const all2 = descendants(n);
      const round = (d) => d.type === "ELLIPSE" || d.radii.some((r) => r >= Math.min(d.width, d.height) / 2 - 1) && Math.abs(d.width - d.height) <= 2;
      const solid2 = (d) => {
        var _a2, _b2;
        return (_b2 = (_a2 = d.fills.find((f) => f.kind === "solid")) == null ? void 0 : _a2.color) != null ? _b2 : null;
      };
      if (texts[0]) this.textProps(p, texts[0].text.style, op, texts[0]);
      if (role === "combobox") {
        const hint = (_c = (_b = (_a = texts[0]) == null ? void 0 : _a.text) == null ? void 0 : _b.characters) != null ? _c : "";
        const items = `[${fxString2(hint || "Option 1")}]`;
        p.Items = items;
        p.DisplayFields = '["Value"]';
        p.SearchFields = '["Value"]';
        p.SearchItems = `Search(${items}, Self.SearchText, Value)`;
        if (hint) p.InputTextPlaceholder = fxString2(hint);
        p.SelectMultiple = /multi/i.test(`${n.name} ${(_d = n.componentName) != null ? _d : ""}`) ? "true" : "false";
        const fill = this.solidFill(n, op);
        if (fill) p.Fill = fill;
        this.border(p, n, op);
        return { name: this.makeName("cmb", n, "ComboBox"), control: CONTROL.combobox, props: p, children: [] };
      }
      if (role === "radio") {
        const items = texts.map((t) => t.text.characters.trim()).filter(Boolean);
        p.Items = `[${items.map(fxString2).join(", ")}]`;
        const pos = (d) => this.offsetIn(n, d);
        const circles = all2.filter((d) => round(d) && d.width <= 32);
        const dots = circles.filter((c) => circles.some((o) => o !== c && o.width > c.width + 2 && Math.abs(pos(o).x + o.width / 2 - (pos(c).x + c.width / 2)) < 3 && Math.abs(pos(o).y + o.height / 2 - (pos(c).y + c.height / 2)) < 3));
        if (dots[0]) {
          const d = pos(dots[0]);
          const near = texts.slice().sort((a, b) => Math.hypot(pos(a).x - d.x, pos(a).y - d.y) - Math.hypot(pos(b).x - d.x, pos(b).y - d.y))[0];
          if (near) p.Default = fxString2(near.text.characters.trim());
          const c = solid2(dots[0]);
          if (c) p.RadioSelectionFill = rgba(c, op);
        }
        const xs = texts.map((t) => pos(t).x), ys = texts.map((t) => pos(t).y);
        const horizontal = texts.length > 1 && Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
        p.Layout = horizontal ? "Layout.Horizontal" : "Layout.Vertical";
        if (circles[0]) p.RadioSize = num2(Math.max(...circles.map((c) => c.width)));
        this.zeroPadding(p);
        return { name: this.makeName("rad", n, "Radio"), control: CONTROL.radio, props: p, children: [] };
      }
      if (role === "slider") {
        const vertical = n.height > n.width;
        const len = vertical ? n.height : n.width;
        const knob = all2.filter(round).sort((a, b) => b.width - a.width)[0];
        const bars = all2.filter((d) => d !== knob && solid2(d) && !round(d)).sort((a, b) => vertical ? b.height - a.height : b.width - a.width);
        const value2 = knob ? vertical ? 1 - (this.offsetIn(n, knob).y + knob.height / 2) / len : (this.offsetIn(n, knob).x + knob.width / 2) / len : 0.5;
        p.Min = "0";
        p.Max = "100";
        p.Default = num2(Math.round(Math.max(0, Math.min(1, value2)) * 100));
        p.Layout = vertical ? "Layout.Vertical" : "Layout.Horizontal";
        p.ShowValue = "false";
        if (bars[0]) p.RailFill = rgba(solid2(bars[0]), op);
        if (bars[1]) p.ValueFill = rgba(solid2(bars[1]), op);
        if (knob && solid2(knob)) p.HandleFill = rgba(solid2(knob), op);
        return { name: this.makeName("sld", n, "Slider"), control: CONTROL.slider, props: p, children: [] };
      }
      const stars = n.children.filter((c) => c.visible);
      const colorOf = (d) => {
        var _a2, _b2;
        return JSON.stringify((_b2 = solid2(d)) != null ? _b2 : solid2((_a2 = descendants(d).find((x) => solid2(x))) != null ? _a2 : d));
      };
      const first = colorOf(stars[0]);
      let value = 0;
      while (value < stars.length && colorOf(stars[value]) === first) value++;
      p.Max = String(stars.length);
      p.Default = String(value === stars.length && new Set(stars.map(colorOf)).size === 1 ? stars.length : value);
      p.ShowValue = "false";
      const fc = (_f = solid2(stars[0])) != null ? _f : solid2((_e = descendants(stars[0]).find((x) => solid2(x))) != null ? _e : stars[0]);
      if (fc) p.RatingFill = rgba(fc, op);
      return { name: this.makeName("rtg", n, "Rating"), control: CONTROL.rating, props: p, children: [] };
    }
    // ----- tables -----
    /** A modern Data Grid for a drawn table (header row + text rows). Checked in Studio 2026-12-17:
     *  an imported app shows the rows; the grid lists its column children last to first; the grid has
     *  no TabIndex, BorderRadius, FontWeight or header styling, columns have no Align. */
    /** "Order form {Orders}" (or "Order details {Orders}"): Studio's Edit (or Display) form for a
     *  linked list or table, with a data card for each {Orders.Field} layer, placed as drawn. */
    dataForm(n, place) {
      const ref = parseDataName(n.name);
      if (!ref || ref.field) return null;
      const mode = formKind(stripDataName(n.name).replace(TAG_RE, " "));
      if (!mode) return null;
      const link2 = findLink(this.o.sharePoint, ref.source);
      if (!link2) {
        this.warn(`"${n.name}" looks like a form, but {${ref.source}} is not linked to a SharePoint list or Dataverse table, so it was drawn as it is.`, n, "Link the source in Settings (Data) to get a working form.", "info");
        return null;
      }
      const found = [];
      const walk2 = (k, ox, oy) => {
        for (const c of k.children) {
          const r = parseDataName(c.name);
          if ((r == null ? void 0 : r.field) && r.source.toLowerCase() === ref.source.toLowerCase()) {
            if (!found.some((f) => f.field.toLowerCase() === r.field.toLowerCase())) found.push({ field: r.field, x: ox + c.x, y: oy + c.y });
          } else walk2(c, ox + c.x, oy + c.y);
        }
      };
      walk2(n, 0, 0);
      if (!found.length) {
        this.warn(`"${n.name}": a form needs {${ref.source}.Field} layers inside it for its fields; it was drawn as it is.`, n, `Name each field layer like {${ref.source}.Title}.`);
        return null;
      }
      found.sort((a, b) => a.y - b.y || a.x - b.x);
      const grid = cardGrid(found);
      const width = n.width / grid.columns;
      const v = itemVar(link2.source);
      const cards = [];
      const skipped = [];
      const guessed = [];
      found.forEach((f, i) => {
        const nm = (suffix, prefix) => this.makeName(prefix, null, `${f.field} ${suffix}`.trim());
        const names = { card: nm("Card", "crd"), key: nm("Name", "lbl"), value: nm(mode === "edit" ? "Value" : "Text", mode === "edit" ? "val" : "lbl"), error: nm("Error", "lbl"), star: nm("Required", "lbl") };
        const card = dataCard(link2, f.field, mode, names, __spreadProps(__spreadValues({}, grid.cells[i]), { width }));
        if (!card) return skipped.push(f.field);
        if (mode === "display") {
          card.children = card.children.filter((c) => c.metadataKey === "FieldName" || c.metadataKey === "FieldValue");
          [names.error, names.star].forEach((x) => this.names.delete(x.toLowerCase()));
        }
        const iname = internalName(link2, f.field);
        if (iname.guessed) guessed.push(`${fieldColumn(link2, f.field).column} = ${iname.name}`);
        cards.push(card);
      });
      if (!cards.length) return null;
      const name = this.makeName("frm", __spreadProps(__spreadValues({}, n), { name: stripDataName(n.name) || `${ref.source} form` }), "Form");
      const p = {};
      this.place(p, n, place);
      p.DataSource = listIdent(link2);
      p.Item = v;
      p.NumberOfColumns = String(grid.columns);
      if (mode === "edit") p.DefaultMode = `If(IsBlank(${v}), FormMode.New, FormMode.Edit)`;
      this.count(mode === "edit" ? "editform" : "displayform");
      this.dataForms.push({ name, link: link2, mode });
      if (skipped.length)
        this.warn(`${name}: ${skipped.join(", ")} ${skipped.length > 1 ? "are" : "is a"} ${skipped.map((f) => fieldColumn(link2, f).type).join("/")} column${skipped.length > 1 ? "s" : ""} this form can't add yet; ${skipped.length > 1 ? "they were" : "it was"} left out.`, n, `Add ${skipped.length > 1 ? "them" : "it"} in Studio: select the form, then Edit fields > Add field.`, "info");
      const what = mode === "edit" ? "Edit form" : "Display form";
      this.data.push({
        control: name,
        property: "Item",
        source: link2.source,
        field: null,
        todo: guessed.length ? `${what} for ${listName(link2)}: shows ${v} (${mode === "edit" ? "a new item when blank" : "the item a gallery opened"}). The internal column names were guessed (${guessed.join(", ")}); if a card shows no value or doesn't save, add the field again in Edit fields, or give its internal name in the link settings.` : `${what} for ${listName(link2)}: shows ${v} (${mode === "edit" ? "a new item when blank" : "the item a gallery opened"}).`,
        linked: true,
        done: !guessed.length
      });
      const control = { name, control: mode === "edit" ? FORM_CONTROL : FORM_VIEWER, props: p, children: cards, layout: "Vertical" };
      if (mode === "edit") control.variant = "Classic";
      return control;
    }
    dataGrid(parent, t, layout, op) {
      var _a, _b, _c;
      this.count("datagrid");
      const last = t.rows[t.rows.length - 1];
      const box = __spreadProps(__spreadValues({}, t.header), { height: last.y + last.height - t.header.y });
      const place = layout ? { kind: "auto", parent: layout } : { kind: "manual", x: box.x, y: box.y, pw: parent.width, ph: parent.height };
      const p = {};
      this.place(p, box, place);
      const row = (v) => "{" + t.columns.map((c, i) => `${fxIdent(c.field)}: ${fxString2(v[i])}`).join(", ") + "}";
      p.Items = `Table(${t.values.map(row).join(", ")})`;
      const s = t.sample.text.style;
      const tp = {};
      this.textProps(tp, s, op * t.sample.opacity, t.sample);
      if ((_a = tp.Font) == null ? void 0 : _a.startsWith("Font.")) p.Font = tp.Font;
      const pt = Number(tp.Size);
      if (Number.isFinite(pt)) p.Size = String(Math.round(pt * 4 / 3));
      p.Color = tp.Color;
      p.Fill = (_c = (_b = this.solidFill(t.rows[0], op)) != null ? _b : this.solidFill(parent, op)) != null ? _c : "RGBA(0, 0, 0, 0)";
      p.BorderThickness = "0";
      p.ShowSelector = "false";
      p.AccessibleLabel = fxString2(isGenericName(parent.name) ? "Table" : stripDataName(parent.name).replace(TAG_RE, "").trim() || "Table");
      const name = this.makeName("grd", parent, "Table");
      this.sources[name] = t.header.id;
      const columns = t.columns.map((c) => {
        const cn = this.makeName("col", __spreadProps(__spreadValues({}, c.titleNode), { name: c.title }), "Column");
        return {
          name: cn,
          control: CONTROL.gridColumn,
          variant: "Textual",
          props: {
            FieldDisplayName: fxString2(c.title),
            FieldName: fxString2(c.field),
            FieldVariantName: '"textualColumn"',
            Text: `ThisItem.${fxIdent(c.field)}`,
            Width: num2(c.width)
          },
          children: [],
          locked: true
        };
      });
      return { name, control: CONTROL.dataGrid, props: p, children: columns.reverse() };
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
      const link2 = findLink(this.o.sharePoint, source);
      if (link2) {
        const dropped = fields.filter((f) => !named.has(f.idx) || f.kind === "fill" || f.kind === "color" || f.kind !== "text" && fieldColumn(link2, f.name).type !== "hyperlink");
        if (dropped.length)
          this.warn(`"${parent.name}": rows read ${listName(link2)}, so ${dropped.map((f) => f.name).join(", ")} (different in each drawn row but not named {${source}.Field}) show the first row's look.`, parent, `Name those layers {${source}.Column} to show a column, or set them with a formula on ThisItem.`, "info");
        const keep2 = fields.filter((f) => !dropped.includes(f));
        fields.length = 0;
        fields.push(...keep2);
      }
      const bind = /* @__PURE__ */ new Map();
      for (const f of fields) if (f.kind !== "color") {
        const col2 = link2 ? fieldColumn(link2, f.name) : null;
        bind.set(tFlat[f.idx].id + (f.kind === "fill" ? "#fill" : ""), col2 ? f.kind === "text" ? displayFx("ThisItem", col2.column, col2.type, link2 == null ? void 0 : link2.kind) : `ThisItem.${fxIdent(col2.column)}` : `ThisItem.${fxIdent(f.name)}`);
      }
      const selIdx = link2 ? -1 : selectedRow(items, parent.name);
      for (const it of items) {
        this.selection.delete(it.id);
        this.extraActions.delete(it.id);
      }
      if (selIdx >= 0) {
        this.count("selectable");
        const other = selIdx === 0 ? 1 : 0;
        const variable = this.makeName("locSel", parent, "List");
        let keyField = fields.find((f) => f.kind === "text" && new Set(per.map((r) => {
          var _a2, _b2;
          return (_b2 = (_a2 = r[f.idx]) == null ? void 0 : _a2.text) == null ? void 0 : _b2.characters;
        })).size === items.length);
        if (!keyField) {
          keyField = { name: "Key", kind: "text", idx: -1 };
          fields.push(keyField);
        }
        const keyOf = (row) => keyField.idx < 0 ? String(row + 1) : applyCase(per[row][keyField.idx].text.characters, per[row][keyField.idx].text.style.textCase);
        const cond = `Coalesce(${variable}, ${fxString2(keyOf(selIdx))}) = ThisItem.${fxIdent(keyField.name)}`;
        tFlat.forEach((node, idx) => {
          var _a2, _b2;
          const a = per[selIdx][idx];
          const b = per[other][idx];
          if (!a || !b) return;
          if (node.type === "TEXT") {
            const ca = rgba(a.text.style.color, op), cb = rgba(b.text.style.color, op);
            if (ca !== cb) bind.set(node.id + "#color", `If(${cond}, ${ca}, ${cb})`);
          } else if (classify(node, this.o) !== "vector") {
            const fa = (_a2 = this.solidFill(a, op)) != null ? _a2 : "RGBA(0, 0, 0, 0)", fb = (_b2 = this.solidFill(b, op)) != null ? _b2 : "RGBA(0, 0, 0, 0)";
            if (fa !== fb) {
              bind.set(node.id + "#fill", `If(${cond}, ${fa}, ${fb})`);
              const i = fields.findIndex((f) => f.kind === "fill" && f.idx === idx);
              if (i >= 0) fields.splice(i, 1);
            }
          }
        });
        this.extraActions.set(template.id, [`UpdateContext({${variable}: ThisItem.${fxIdent(keyField.name)}})`]);
      }
      if (bind.size === 0) bind.set("__gallery__", "true");
      const rows = per.map((f, row) => {
        const cols2 = fields.map((fd) => {
          var _a2, _b2, _c2, _d;
          if (fd.idx < 0) return `${fd.name}: ${fxString2(String(row + 1))}`;
          const node = f[fd.idx];
          const imgRef = (_a2 = node == null ? void 0 : node.fills.find((x) => x.kind === "image")) == null ? void 0 : _a2.ref;
          const v = !node ? '""' : fd.kind === "text" ? fxString2(applyCase(node.text.characters, node.text.style.textCase)) : fd.kind === "fill" ? (_b2 = this.solidFill(node, op)) != null ? _b2 : "RGBA(0, 0, 0, 0)" : fd.kind === "color" ? rgba(node.text.style.color, op) : fd.kind === "imagefill" ? this.img((_c2 = imgRef && this.assets.imageFills.get(imgRef)) != null ? _c2 : "", node.name) : this.img((_d = this.assets.nodes.get(node.id)) != null ? _d : "", node.name);
          return `${fxIdent(fd.name)}: ${v}`;
        });
        return `{${cols2.length ? " " + cols2.join(", ") + " " : " Index: 0 "}}`;
      });
      let itemsFx = link2 ? listIdent(link2) : `Table(
${rows.map((r) => "  " + r).join(",\n")}
)`;
      if (source && !link2) itemsFx = `${fxComment(`Sample rows from Figma. For live data replace this with ${fxIdent(source)}`)}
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
      if (link2) {
        this.linkedGalleries.push({ gallery: galName, link: link2, fields: fields.filter((f) => f.kind === "text").map((f) => f.name) });
        this.data.push({ control: galName, property: "Items", source, field: null, todo: `Reads ${listName(link2)}${cols ? ` (the rows show ${cols})` : ""}.`, linked: true, done: true });
        return { name: galName, control: CONTROL.gallery, variant: vertical ? "Vertical" : "Horizontal", props: p, children: item ? [item] : [] };
      }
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
    const walk2 = (k, ox, oy) => {
      for (const c of k.children) {
        const x = ox + c.x;
        const round = c.type === "ELLIPSE" || c.radii.some((r) => r >= Math.min(c.width, c.height) / 2 - 1);
        if (round && c.width <= n.width * 0.65 && Math.abs(c.width - c.height) <= 2) {
          const area = c.width * c.height;
          if (!best || area < best.area) best = { cx: x + c.width / 2, area };
        }
        walk2(c, x, oy + c.y);
      }
    };
    walk2(n, 0, 0);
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
    if (n && TAG_RE.test(n.name)) n = __spreadProps(__spreadValues({}, n), { name: n.name.replace(TAG_RE, " ").trim() });
    const drop = new Set((_a = ROLE_WORDS[prefix]) != null ? _a : []);
    const strip = (x) => words(x).filter((w) => !drop.has(w.toLowerCase()));
    let ws = [];
    if (n && !isGenericName(n.name)) ws = strip(n.name);
    else if (!n) ws = words(fallback);
    if (!ws.length && n && (n.type === "TEXT" || TEXT_NAMED.has(prefix))) ws = strip(textHint(n));
    if (!ws.length) ws = words(fallback);
    const shouted = ws.join("") === ws.join("").toUpperCase();
    let pascal3 = ws.map((w) => (shouted || w.length > 3) && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w).map((w) => w[0].toUpperCase() + w.slice(1)).join("").slice(0, 32);
    if (/^[0-9]/.test(pascal3)) pascal3 = "_" + pascal3;
    return prefix + (pascal3 || "Item");
  }

  // src/core/yaml.ts
  var pad = (n) => " ".repeat(n);
  var yamlText = (s) => s.replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/g, "");
  var yamlString = (s) => JSON.stringify(yamlText(s));
  var key = (k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : yamlString(k);
  function formula(k, expr, indent) {
    expr = yamlText(expr);
    const v = "=" + expr;
    const unsafe = /[^\x20-\x7e]|[:#{}[\]]|^\s|\s$|^[|>]/.test(expr);
    if (!unsafe) return `${pad(indent)}${key(k)}: ${v}
`;
    const lines = v.split("\n").map((l) => pad(indent + 2) + l);
    return `${pad(indent)}${key(k)}: |-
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
    let out = `${pad(indent)}- ${key(c.name)}:
`;
    const inner = indent + 4;
    out += `${pad(inner)}Control: ${c.control}
`;
    if (c.componentName) out += `${pad(inner)}ComponentName: ${key(c.componentName)}
`;
    else if (c.variant) out += `${pad(inner)}Variant: ${key(c.variant)}
`;
    if (c.layout) out += `${pad(inner)}Layout: ${key(c.layout)}
`;
    if (c.metadataKey) out += `${pad(inner)}MetadataKey: ${key(c.metadataKey)}
`;
    if (c.locked) out += `${pad(inner)}IsLocked: true
`;
    out += props(c.props, inner);
    if (c.children.length) {
      out += `${pad(inner)}Children:
`;
      for (const ch of c.children) out += controlYaml(ch, inner + 2);
    }
    return out;
  }
  function componentDefYaml(d, indent = 2) {
    const i = indent;
    let out = `${pad(i)}${key(d.name)}:
`;
    out += `${pad(i + 2)}DefinitionType: CanvasComponent
`;
    out += `${pad(i + 2)}Description: ${yamlString(d.description)}
`;
    out += `${pad(i + 2)}AccessAppScope: true
`;
    if (d.customProps.length) {
      out += `${pad(i + 2)}CustomProperties:
`;
      for (const p of d.customProps) {
        out += `${pad(i + 4)}${key(p.name)}:
`;
        out += `${pad(i + 6)}PropertyKind: Input
`;
        if (p.description) out += `${pad(i + 6)}Description: ${yamlString(p.description)}
`;
        out += `${pad(i + 6)}DataType: ${p.dataType}
`;
        out += formula("Default", p.default, i + 6);
      }
    }
    out += props(d.props, i + 2);
    if (d.children.length) {
      out += `${pad(i + 2)}Children:
`;
      for (const c of d.children) out += controlYaml(c, i + 4);
    }
    return out;
  }
  function componentsYaml(results) {
    var _a;
    const seen = /* @__PURE__ */ new Map();
    for (const r of results) for (const d of (_a = r.components) != null ? _a : []) seen.set(d.name, d);
    if (!seen.size) return "";
    return "ComponentDefinitions:\n" + [...seen.values()].map((d) => componentDefYaml(d)).join("");
  }
  var header = (r) => `# Generated from Figma by figma-to-powerapps. Design size ${Math.round(r.width)} x ${Math.round(r.height)}.
`;
  function toYaml(r, withHeader = true) {
    let out = withHeader ? header(r) : "";
    if (r.kind === "container") {
      for (const c of r.controls) out += controlYaml(c, 0);
      return out;
    }
    out += componentsYaml([r]);
    out += `Screens:
  ${key(r.name)}:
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
    let out = componentsYaml(results) + "Screens:\n";
    for (const r of results) {
      out += `  ${key(r.name)}:
` + props(r.screenProps, 4);
      if (r.controls.length) {
        out += `    Children:
`;
        for (const c of r.controls) out += controlYaml(c, 6);
      }
    }
    return out;
  }

  // src/core/appsettings.ts
  function hexToRgba(hex) {
    const m = (hex != null ? hex : "").trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16);
    return `RGBA(${n >> 16 & 255},${n >> 8 & 255},${n & 255},1)`;
  }
  function cleanLocale(s) {
    const t = (s != null ? s : "").trim();
    return /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/.test(t) ? t : null;
  }
  var ON_ERROR_REPORT = 'Trace(\n    "Unhandled error: " & FirstError.Message,\n    TraceSeverity.Error,\n    {Source: FirstError.Source, Observed: FirstError.Observed}\n);\nNotify(\n    "Something went wrong. " & FirstError.Message,\n    NotificationType.Error\n)';
  function appSettingsProps(s) {
    const p = {};
    if ((s == null ? void 0 : s.errors) === "report") p.OnError = ON_ERROR_REPORT;
    if (s == null ? void 0 : s.confirmExit) p.ConfirmExit = "true";
    return p;
  }
  function appPropsYaml(p) {
    return Object.keys(p).sort((a, b) => a.localeCompare(b)).map((k) => formula(k, p[k].replace(/^=/, ""), 4)).join("");
  }
  function appSettingsSteps(s) {
    const out = [];
    if (s == null ? void 0 : s.description) out.push(`Settings > General > Description: ${s.description}`);
    if ((s == null ? void 0 : s.errors) === "report") out.push("Select App in the Tree view and set OnError to the formula in App.pa.yaml (it reports unhandled errors).");
    if (s == null ? void 0 : s.confirmExit) out.push("Select App and set ConfirmExit to true.");
    return out;
  }

  // src/core/variables.ts
  var THEME_VAR = "gblThemeMode";
  var RESERVED = new Set(
    "Color Font Text Value Align Icon Self Parent ThisItem App Screen Theme Width Height Size Fill Border Today Now Blank If Switch Table Record true false Left Right Mid Len Sum Max Min Abs Round Char Back Navigate Launch Set Collect Patch Filter Sort Search Lookup LookUp First Last Index Concat Concatenate Date Time Year Month Day Hour Minute Second Weekday Language User Param Host Notify Reset Select Visible Error Errors Not And Or Mod Power Sqrt Pi Rand Int Trunc Upper Lower Proper Trim Substitute Replace Split Find IsBlank IsEmpty Coalesce With Sequence Shuffle Distinct GroupBy Ungroup AddColumns DropColumns RenameColumns ShowColumns ColorValue ColorFade RGBA FontWeight Transparent DropShadow BorderStyle LayoutDirection ImagePosition TextMode VerticalAlign DisplayMode ScreenTransition DesignWidth DesignHeight ActiveScreen MinScreenHeight MinScreenWidth SizeBreakpoints StudioVersion Testing".split(" ").map((s) => s.toLowerCase())
  );
  var pascal2 = (s) => s.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  var fxStr4 = (s) => `"${s.replace(/"/g, '""')}"`;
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
        return fxStr4(String(v));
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
      let n = pascal2(v.name) || "Token";
      if (/^[0-9]/.test(n)) n = "T" + n;
      base.set(v.id, n);
      seen.set(n.toLowerCase(), ((_b = seen.get(n.toLowerCase())) != null ? _b : 0) + 1);
    }
    const used = /* @__PURE__ */ new Set();
    const keep2 = /* @__PURE__ */ new Map();
    for (const v of vars) {
      const p = preferred == null ? void 0 : preferred.get(v.id);
      if (p && /^[A-Za-z_][A-Za-z0-9_]*$/.test(p) && !used.has(p.toLowerCase())) {
        keep2.set(v.id, p);
        used.add(p.toLowerCase());
      }
    }
    for (const v of vars) {
      if (keep2.has(v.id)) {
        byId.set(v.id, { name: keep2.get(v.id), type: v.resolvedType });
        continue;
      }
      let n = base.get(v.id);
      if (seen.get(n.toLowerCase()) > 1) n = pascal2((_d = (_c = cols[v.variableCollectionId]) == null ? void 0 : _c.name) != null ? _d : "") + n;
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
        modeVar = pascal2(col2.name) + "Mode";
        while (used.has(modeVar.toLowerCase())) modeVar += "_";
        used.add(modeVar.toLowerCase());
        const defName = (_k = (_j = modes.find((m) => m.modeId === def)) == null ? void 0 : _j.name) != null ? _k : modes[0].name;
        const themed = opts.themeSwitch !== false && modes.some((m) => /\b(dark|light)\b/i.test(m.name));
        if (themed) {
          const dark = (_m = (_l = modes.find((m) => /dark/i.test(m.name))) == null ? void 0 : _l.name) != null ? _m : null;
          theme != null ? theme : theme = { variable: THEME_VAR, modes: modes.map((m) => m.name), initial: defName, dark };
          lines.push(`// Modes: ${modes.map((m) => m.name).join(", ")}. Switch the theme while the app runs with`);
          lines.push(`// Set(${THEME_VAR}, ${fxStr4(dark != null ? dark : modes.find((m) => m.name !== defName).name)}); App.OnStart sets it to ${fxStr4(defName)}.`);
          lines.push(`${modeVar} = Coalesce(${THEME_VAR}, ${fxStr4(defName)});`);
        } else {
          lines.push(`// Modes: ${modes.map((m) => m.name).join(", ")}. Change ${modeVar} to switch every value below.`);
          lines.push(`${modeVar} = ${fxStr4(defName)};`);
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
        lines.push((others.length ? `${name} = Switch(${modeVar}, ${others.map(([m, x]) => `${fxStr4(m)}, ${x}`).join(", ")}, ${dv});` : `${name} = ${dv};`) + mark);
      }
    }
    return { byId, formulas: lines.join("\n") + "\n", count: vars.length, theme };
  }
  function themeOnStart(formulas) {
    const m = (formulas != null ? formulas : "").match(new RegExp(`Coalesce\\(${THEME_VAR}, ("(?:[^"]|"")*")\\)`));
    return m ? `Set(${THEME_VAR}, ${m[1]})` : null;
  }
  function appYaml(formulas, extra = {}) {
    const body = yamlText(formulas).trimEnd().split("\n").map((l, i) => "      " + (i === 0 ? "=" : "") + l).join("\n");
    const start = themeOnStart(formulas);
    return "App:\n  Properties:\n" + (formulas.trim() ? `    Formulas: |-
${body}
` : "") + (start ? `    OnStart: =${start}
` : "") + appPropsYaml(extra);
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
    var _a, _b, _c, _d;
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
    const context = (_d = o.context) != null ? _d : buildContext(roots);
    const components = /* @__PURE__ */ new Map();
    sorted.forEach((root, i) => {
      var _a2, _b2, _c2;
      const r = new Converter(assets, __spreadProps(__spreadValues({}, o), { context, output: "screen", name: void 0, screenNames, responsive: o.responsive === "off" ? "smart" : o.responsive }), usedNames, mediaPool).convertFrame(root);
      if (i === sorted.length - 1 || !Object.keys(screenProps).length) screenProps = r.screenProps;
      r.warnings.forEach((w) => warnings.add(w));
      issues.push(...r.issues);
      for (const [k, v] of Object.entries(r.stats)) stats[k] = ((_a2 = stats[k]) != null ? _a2 : 0) + v;
      media = r.media;
      data.push(...(_b2 = r.data) != null ? _b2 : []);
      for (const d of (_c2 = r.components) != null ? _c2 : []) components.set(d.name, d);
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
      data,
      components: [...components.values()]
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

  // src/core/applayout.ts
  var defaultAppLayout = { device: "any", fit: "responsive", size: "design", orientation: "auto", lockOrientation: "auto" };
  var SIZE_PRESETS = {
    phone: [
      { id: "phone-390", label: "iPhone 12 to 14 (390 \xD7 844)", width: 390, height: 844 },
      { id: "phone-393", label: "iPhone 15, 16 and Pixel (393 \xD7 852)", width: 393, height: 852 },
      { id: "phone-402", label: "iPhone 16 Pro and 17 (402 \xD7 874)", width: 402, height: 874 },
      { id: "phone-430", label: "iPhone Plus and Pro Max (430 \xD7 932)", width: 430, height: 932 },
      { id: "phone-375", label: "iPhone SE and mini (375 \xD7 667)", width: 375, height: 667 },
      { id: "phone-360", label: "Android, compact (360 \xD7 800)", width: 360, height: 800 },
      { id: "phone-412", label: "Android, Galaxy and Pixel XL (412 \xD7 915)", width: 412, height: 915 }
    ],
    tablet: [
      { id: "tablet-820", label: "iPad (820 \xD7 1180)", width: 820, height: 1180 },
      { id: "tablet-744", label: "iPad mini (744 \xD7 1133)", width: 744, height: 1133 },
      { id: "tablet-834", label: 'iPad Air and Pro 11" (834 \xD7 1194)', width: 834, height: 1194 },
      { id: "tablet-1024", label: 'iPad Pro 13" (1024 \xD7 1366)', width: 1024, height: 1366 },
      { id: "tablet-800", label: "Android tablet (800 \xD7 1280)", width: 800, height: 1280 },
      { id: "tablet-768", label: "Power Apps 16:9 (768 \xD7 1366)", width: 768, height: 1366 },
      { id: "tablet-911", label: "Power Apps 3:2 (911 \xD7 1366)", width: 911, height: 1366 }
    ],
    desktop: [
      { id: "desktop-1366", label: "Laptop, Power Apps default (1366 \xD7 768)", width: 1366, height: 768 },
      { id: "desktop-1440", label: "Laptop (1440 \xD7 900)", width: 1440, height: 900 },
      { id: "desktop-1536", label: "Laptop at 125% (1536 \xD7 864)", width: 1536, height: 864 },
      { id: "desktop-1920", label: "Full HD (1920 \xD7 1080)", width: 1920, height: 1080 },
      { id: "desktop-1280", label: "Small window (1280 \xD7 720)", width: 1280, height: 720 }
    ]
  };
  var MIN_SIZE = {
    any: null,
    // Studio's own default
    phone: [320, 568],
    tablet: [600, 600],
    desktop: [1024, 600]
  };
  function presetById(id) {
    for (const list of Object.values(SIZE_PRESETS)) {
      const p = list.find((x) => x.id === id);
      if (p) return p;
    }
    return void 0;
  }
  function frameFitsDevice(device, name, width) {
    if (device === "any") return true;
    const d = deviceLabel(name, width);
    return device === "phone" ? d === "Phone" : device === "tablet" ? d === "Tablet" : d === "Desktop";
  }
  function normalizeLayout(l) {
    const v = __spreadValues(__spreadValues({}, defaultAppLayout), l != null ? l : {});
    if (!["any", "phone", "tablet", "desktop"].includes(v.device)) v.device = "any";
    if (v.fit !== "fixed") v.fit = "responsive";
    if (!["auto", "portrait", "landscape"].includes(v.orientation)) v.orientation = "auto";
    if (!["auto", "on", "off"].includes(v.lockOrientation)) v.lockOrientation = "auto";
    if (v.size !== "design" && v.size !== "custom" && !presetById(v.size)) v.size = "design";
    return v;
  }
  function resolveLayout(layout, frames) {
    var _a;
    const l = normalizeLayout(layout);
    let w;
    let h;
    const preset = presetById(l.size);
    if (l.size === "custom" && l.width && l.height) [w, h] = [l.width, l.height];
    else if (preset) [w, h] = [preset.width, preset.height];
    else {
      const f = (_a = frames.find((x) => frameFitsDevice(l.device, x.name, x.width))) != null ? _a : frames[0];
      if (f) [w, h] = [f.width, f.height];
      else {
        const p = l.device === "any" ? SIZE_PRESETS.desktop[0] : SIZE_PRESETS[l.device][0];
        [w, h] = [p.width, p.height];
      }
    }
    if (l.orientation === "portrait" && w > h || l.orientation === "landscape" && h > w) [w, h] = [h, w];
    w = Math.min(3840, Math.max(50, Math.round(w)));
    h = Math.min(3840, Math.max(50, Math.round(h)));
    const fixed = l.fit === "fixed";
    const min = fixed ? null : MIN_SIZE[l.device];
    return {
      device: l.device,
      fit: l.fit,
      width: w,
      height: h,
      orientation: w > h ? "landscape" : "portrait",
      scaleToFit: fixed,
      lockAspect: fixed,
      lockOrientation: l.lockOrientation === "on" || l.lockOrientation === "auto" && (fixed || l.device === "phone"),
      minWidth: min ? Math.min(min[0], w) : null,
      minHeight: min ? Math.min(min[1], h) : null
    };
  }
  function pickLayouts(groups, device) {
    if (device === "any") return { groups, dropped: [] };
    const dropped = [];
    const out = groups.map((g) => {
      if (g.length < 2) return g;
      let keep2 = g.filter((f) => frameFitsDevice(device, f.name, f.width));
      if (!keep2.length) keep2 = [device === "desktop" ? g[g.length - 1] : g[0]];
      if (keep2.length > 1) keep2 = [device === "desktop" ? keep2[keep2.length - 1] : keep2[0]];
      dropped.push(...g.filter((f) => !keep2.includes(f)));
      return keep2;
    });
    return { groups: out, dropped };
  }
  function layoutConvertOptions(r, sizing = "smart") {
    return { responsive: r.fit === "fixed" ? "off" : sizing === "off" ? "smart" : sizing };
  }
  function fitFrameToLayout(root, r) {
    const notes = [];
    if (r.fit === "fixed" && root.width > 0 && Math.abs(root.width - r.width) >= 1) {
      const k = r.width / root.width;
      scaleTree(root, k);
      root.x = 0;
      root.y = 0;
      notes.push(`"${root.name}" was drawn ${Math.round(root.width / k)} px wide and is scaled by ${Math.round(k * 100)}% to fill the ${r.width} px app.`);
    }
    if (r.fit === "fixed" && root.height > r.height + 1) {
      notes.push(`"${root.name}" is ${Math.round(root.height)} px tall but the app is ${r.height} px; content below ${r.height} px is cut off. Put long content in a scrolling container, or choose a taller size.`);
    }
    if (r.fit === "responsive" && r.device !== "any" && !frameFitsDevice(r.device, root.name, root.width)) {
      const what = r.device === "phone" ? "a phone" : r.device === "tablet" ? "a tablet" : "a desktop";
      notes.push(`"${root.name}" is ${Math.round(root.width)} px wide, which is not ${what} layout. It is resized to fit, but a frame drawn for ${what} will look better.`);
    }
    return notes.length ? notes.join(" ") : null;
  }
  function scaleTree(n, k) {
    const s = (v) => Math.round(v * k * 100) / 100;
    n.x = s(n.x);
    n.y = s(n.y);
    n.width = s(n.width);
    n.height = s(n.height);
    n.strokeWeight = s(n.strokeWeight);
    n.radii = n.radii.map(s);
    if (n.shadow) n.shadow = __spreadProps(__spreadValues({}, n.shadow), { radius: s(n.shadow.radius), offsetX: s(n.shadow.offsetX), offsetY: s(n.shadow.offsetY) });
    if (n.layout) {
      const p = n.layout.padding;
      n.layout = __spreadProps(__spreadValues({}, n.layout), { gap: s(n.layout.gap), padding: { top: s(p.top), right: s(p.right), bottom: s(p.bottom), left: s(p.left) } });
    }
    if (n.text) {
      const st = (t) => __spreadProps(__spreadValues({}, t), { fontSize: s(t.fontSize), lineHeightPx: t.lineHeightPx == null ? null : s(t.lineHeightPx), letterSpacing: s(t.letterSpacing) });
      n.text = __spreadProps(__spreadValues({}, n.text), { style: st(n.text.style), segments: n.text.segments.map((g) => __spreadProps(__spreadValues({}, g), { style: st(g.style) })) });
    }
    for (const c of n.children) scaleTree(c, k);
  }
  function layoutSteps(r) {
    const size = `Size: Custom, ${r.width} \xD7 ${r.height}`;
    const lock = `Lock orientation ${r.lockOrientation ? "on" : "off"}`;
    const steps = [
      r.fit === "fixed" ? `In Settings > Display, choose Orientation: ${cap(r.orientation)}, ${size}, App layout: Scale to fit (older Studio: Scale to fit on, Lock aspect ratio on), ${lock}.` : `In Settings > Display, choose Orientation: ${cap(r.orientation)}, ${size}, App layout: Responsive (older Studio: Scale to fit off), ${lock}.`
    ];
    if (r.minWidth != null) steps.push(`Select App in the Tree view and set MinScreenWidth to ${r.minWidth} and MinScreenHeight to ${r.minHeight}, so smaller windows scroll instead of squeezing the layout.`);
    return steps;
  }
  function layoutAppProps(r) {
    const p = {};
    if (r.minWidth != null) p.MinScreenWidth = `=${r.minWidth}`;
    if (r.minHeight != null) p.MinScreenHeight = `=${r.minHeight}`;
    return p;
  }
  var cap = (s) => s[0].toUpperCase() + s.slice(1);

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
  function appSource(formulas, start, extra = {}) {
    let out = "App:\n  Properties:\n";
    const f = (formulas != null ? formulas : "").trimEnd();
    if (f) {
      out += "    Formulas: |-\n" + yamlText(f).split("\n").map((l, i) => "      " + (i === 0 ? "=" : "") + l).join("\n") + "\n";
    }
    const onStart = themeOnStart(formulas);
    if (onStart) out += `    OnStart: =${onStart}
`;
    out += `    StartScreen: =${start}
`;
    out += "    Theme: =PowerAppsTheme\n";
    out += appPropsYaml(extra);
    return SRC_HEADER + out;
  }
  function msappFiles(o) {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!o.screens.length) throw new Error("No screens to put in the app.");
    const screens = o.screens.filter((s) => s.kind === "screen");
    if (screens.length !== o.screens.length) throw new Error("A whole app needs Screen output, not Container.");
    const first = screens[0];
    const layout = (_a = o.layout) != null ? _a : resolveLayout(
      {
        fit: o.responsive === false ? "fixed" : "responsive",
        size: o.width && o.height ? "custom" : "design",
        width: o.width,
        height: o.height
      },
      [{ name: first.name, width: first.width, height: first.height }]
    );
    const now = (_b = o.now) != null ? _b : /* @__PURE__ */ new Date();
    const ids = (_c = o.ids) != null ? _c : { app: uuid(), file: uuid() };
    const files = __spreadValues({}, MSAPP_TEMPLATE);
    const props2 = JSON.parse(files["Properties.json"]);
    props2.Name = b64(o.appName) + ".msapp";
    props2.Id = ids.app;
    props2.FileID = ids.file;
    props2.DocumentLayoutScaleToFit = layout.scaleToFit;
    props2.DocumentLayoutMaintainAspectRatio = layout.lockAspect;
    props2.DocumentLayoutLockOrientation = layout.lockOrientation;
    props2.DocumentLayoutWidth = layout.width;
    props2.DocumentLayoutHeight = layout.height;
    props2.DocumentLayoutOrientation = layout.orientation;
    props2.DocumentAppType = "DesktopOrTablet";
    props2.ControlCount = {};
    if ((_d = o.settings) == null ? void 0 : _d.description) props2.AppDescription = o.settings.description.slice(0, 2e3);
    files["Properties.json"] = JSON.stringify(props2);
    const pub = JSON.parse(files["Resources/PublishInfo.json"]);
    pub.AppName = o.appName;
    const tile = hexToRgba((_e = o.settings) == null ? void 0 : _e.color);
    if (tile) pub.BackgroundColor = tile;
    const locale = cleanLocale((_f = o.settings) == null ? void 0 : _f.locale);
    if (locale) pub.UserLocale = locale;
    files["Resources/PublishInfo.json"] = JSON.stringify(pub);
    for (const k of Object.keys(files)) if (k.startsWith("Controls/") && k !== "Controls/1.json") delete files[k];
    files["Src/App.pa.yaml"] = appSource(o.formulas, first.name, __spreadValues(__spreadValues({}, layoutAppProps(layout)), appSettingsProps(o.settings)));
    const known = new Set(screens.map((s) => s.name));
    const fixNav = (y) => y.replace(/Navigate\(([A-Za-z_][A-Za-z0-9_]*), ScreenTransition\.None\)/g, (m, t) => known.has(t) ? m : `Notify("Add the ${t} screen to make this work.", NotificationType.Information)`);
    const defs = /* @__PURE__ */ new Map();
    for (const s of screens) for (const d of (_g = s.components) != null ? _g : []) defs.set(d.name, d);
    for (const s of screens) files[`Src/${s.name}.pa.yaml`] = SRC_HEADER + fixNav(toYaml(__spreadProps(__spreadValues({}, s), { components: [] }), false));
    for (const d of defs.values()) files[`Src/Components/${d.name}.pa.yaml`] = SRC_HEADER + "ComponentDefinitions:\n" + fixNav(componentDefYaml(d));
    files["Src/_EditorState.pa.yaml"] = SRC_HEADER + "EditorState:\n  ScreensOrder:\n" + screens.map((s) => `    - ${s.name}
`).join("") + (defs.size ? "  ComponentDefinitionsOrder:\n" + [...defs.keys()].map((n) => `    - ${n}
`).join("") : "");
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
    const all2 = [...parts, ...central, new Uint8Array(e.buffer)];
    const out = new Uint8Array(all2.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of all2) {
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
  function designCheck(input2) {
    const o = __spreadValues(__spreadProps(__spreadValues({}, defaultOptions), { output: "screen" }), input2.options);
    const issues = [];
    for (const root of input2.roots) {
      const assets = emptyAssets();
      const plan = planAssets(root, o);
      for (const id of plan.svgNodes) assets.nodes.set(id, "data:image/svg+xml;base64,");
      for (const ref of plan.imageRefs) assets.imageFills.set(ref, "data:image/png;base64,");
      issues.push(...new Converter(assets, o, /* @__PURE__ */ new Set()).convertFrame(root).issues);
    }
    for (const root of input2.roots) issues.push(...designerChecks(root, o, input2.imageSizes));
    return groupIssues(issues);
  }
  function groupIssues(issues) {
    var _a, _b, _c;
    const byKey = /* @__PURE__ */ new Map();
    for (const i of issues) {
      const generic = sentence(i.message.replace(/^"[^"]*": /, ""));
      const key2 = ((_a = i.rule) != null ? _a : "") + "|" + generic;
      let f = byKey.get(key2);
      if (!f) byKey.set(key2, f = { rule: (_b = i.rule) != null ? _b : ruleOf(i.message), severity: i.severity, message: i.message, fix: i.fix, layers: [], generic });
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
    const walk2 = (n, parent) => {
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
        const key2 = `${role}:${(isGenericName(n.name) ? text : n.name).toLowerCase()}`;
        if (!namesByRole.has(key2)) namesByRole.set(key2, []);
        namesByRole.get(key2).push(n);
      }
      if (role === "container" || role === "skip") {
        const kids = n.children;
        const run = n.layout && o.detectGalleries ? findRepeatRun(n, o) : null;
        kids.forEach((k, i) => {
          if (run && i > run.start && i < run.end) return;
          walk2(k, n);
        });
      }
    };
    walk2(root, null);
    for (const [key2, nodes] of namesByRole) {
      if (nodes.length < 2 || key2.endsWith(":")) continue;
      const sig = new Set(nodes.map(signature));
      if (sig.size === 1) continue;
      const first = nodes[0];
      const label2 = isGenericName(first.name) ? (_d = (_c = (_b = textDescendants(first)[0]) == null ? void 0 : _b.text) == null ? void 0 : _c.characters.trim()) != null ? _d : "" : first.name;
      for (const n of nodes)
        add(
          "duplicate-name",
          n,
          `${nodes.length} different ${ROLE_NAME[key2.split(":")[0]]}s are called "${label2}", so their controls get numbered names.`,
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
          add(known.property, known.todo, !!known.done);
          const inner2 = gallery;
          c.children.forEach((k) => visit(k, inner2, c));
          return;
        }
        switch (c.control) {
          case CONTROL.gallery: {
            const cols = /* @__PURE__ */ new Set();
            const walk2 = (x) => {
              for (const v of Object.values(x.props)) for (const m of v.matchAll(/ThisItem\.(\w+)/g)) cols.add(m[1]);
              x.children.forEach(walk2);
            };
            c.children.forEach(walk2);
            const list = [...cols];
            add(
              "Items",
              (known == null ? void 0 : known.source) ? known.todo : list.length ? `Replace the sample Table with your data source. The rows read the columns ${list.join(", ")}: rename them in the labels (ThisItem.\u2026) to match your columns.` : "Replace the sample Table with your data source, then point the row controls at its columns with ThisItem.",
              !!(known == null ? void 0 : known.done)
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
  function dataChecklist(results, appName = "the app", links = []) {
    const items = checklistItems(results);
    const open = items.filter((i) => !i.done).length;
    const lines = [
      `# Data checklist for ${appName}`,
      "",
      open ? `${open} control${open === 1 ? "" : "s"} still need${open === 1 ? "s" : ""} a data formula. Add your data sources first (Data > Add data), then work down the list. Ticked items already work from the Figma design.` : "Nothing left to wire up: no galleries, inputs or buttons need a data formula."
    ];
    const used = links.filter((l) => results.some((r) => {
      var _a;
      return (_a = r.data) == null ? void 0 : _a.some((d) => {
        var _a2;
        return d.linked && ((_a2 = d.source) == null ? void 0 : _a2.toLowerCase()) === l.source.toLowerCase();
      });
    }));
    if (used.length) lines.push("", used.some((l) => l.kind === "dataverse") ? "## First: add your data sources" : "## First: add your SharePoint lists", "", ...addListSteps(used).map((t) => `- [ ] ${t}`));
    const logic = logicSteps(results);
    if (logic.length) lines.push("", "## Connectors and flows the app logic uses", "", ...logic.map((t) => `- [ ] ${t}`));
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
  function gradientHandles(t) {
    if (!t) return void 0;
    const [[a, b, c], [d, e, f]] = t;
    const det = a * e - b * d;
    if (Math.abs(det) < 1e-9) return void 0;
    const inv = (u, v) => ({ x: (e * (u - c) - b * (v - f)) / det, y: (a * (v - f) - d * (u - c)) / det });
    return [inv(0, 0.5), inv(1, 0.5), inv(0, 1)];
  }
  function paint2(p) {
    var _a;
    const bv = p.boundVariables;
    if (bv) noteAliases(bv);
    const base = { type: p.type, visible: p.visible !== false, opacity: (_a = p.opacity) != null ? _a : 1, boundVariables: bv };
    if (p.type === "SOLID") return __spreadProps(__spreadValues({}, base), { color: __spreadProps(__spreadValues({}, p.color), { a: 1 }) });
    if (p.type === "IMAGE") return __spreadProps(__spreadValues({}, base), { imageRef: p.imageHash, scaleMode: p.scaleMode });
    if (p.type.startsWith("GRADIENT")) {
      const g = p;
      return __spreadProps(__spreadValues({}, base), { gradientStops: g.gradientStops, gradientHandlePositions: gradientHandles(g.gradientTransform) });
    }
    return __spreadProps(__spreadValues({}, base), { type: "OTHER" });
  }
  var paints2 = (v) => Array.isArray(v) ? v.map(paint2) : [];
  function lineHeightPx(lh, size) {
    if (lh.unit === "PIXELS") return { lineHeightPx: lh.value, lineHeightUnit: "PIXELS" };
    if (lh.unit === "PERCENT") return { lineHeightPx: lh.value / 100 * size, lineHeightUnit: "PIXELS" };
    return { lineHeightUnit: "AUTO" };
  }
  function textFields(n) {
    let segs = n.getStyledTextSegments(["fontName", "fontSize", "fontWeight", "fills", "textDecoration", "textCase", "lineHeight", "letterSpacing"]);
    if (!segs.length) {
      const pick = (v, d) => v === figma.mixed ? d : v;
      segs = [{
        characters: "",
        start: 0,
        end: 0,
        fontName: pick(n.fontName, { family: "Inter", style: "Regular" }),
        fontSize: pick(n.fontSize, 14),
        fontWeight: pick(n.fontWeight, 400),
        fills: pick(n.fills, []),
        textDecoration: pick(n.textDecoration, "NONE"),
        textCase: pick(n.textCase, "ORIGINAL"),
        lineHeight: pick(n.lineHeight, { unit: "AUTO" }),
        letterSpacing: pick(n.letterSpacing, { unit: "PIXELS", value: 0 })
      }];
    }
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
      if (main) {
        const set = ((_m = main.parent) == null ? void 0 : _m.type) === "COMPONENT_SET" ? main.parent : null;
        o.componentName = set ? set.name : main.name;
        o.componentId = main.id;
        o.mainComponentName = main.name;
        if (set) {
          o.componentSetId = set.id;
          o.componentSetName = set.name;
        }
        if (main.description) o.description = main.description;
      }
      try {
        o.componentProperties = Object.fromEntries(Object.entries(a.componentProperties).map(([k, v]) => [k, { type: v.type, value: v.value }]));
      } catch (e) {
      }
    }
    if (a.componentPropertyReferences) o.componentPropertyReferences = a.componentPropertyReferences;
    if (a.overlayPositionType) {
      o.overlayPositionType = a.overlayPositionType;
      o.overlayBackground = a.overlayBackground;
      o.overlayBackgroundInteraction = a.overlayBackgroundInteraction;
    }
    if (n.type === "COMPONENT" && n.description) o.description = n.description;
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
    const img = figma.getImageByHash(ref);
    if (!img) return null;
    const size = await img.getSizeAsync();
    let need = 0;
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      const fills = "fills" in n && Array.isArray(n.fills) ? n.fills : [];
      if (fills.some((f) => f.type === "IMAGE" && f.visible !== false && f.imageHash === ref)) need = Math.max(need, n.width / size.width, n.height / size.height);
      if ("children" in n) stack.push(...n.children);
    }
    if (!need) return null;
    let rect = null;
    try {
      rect = figma.createRectangle();
      rect.resize(size.width, size.height);
      rect.fills = [{ type: "IMAGE", imageHash: ref, scaleMode: "FILL" }];
      let best = null;
      for (const s of [2, 1.5, 1]) {
        const scale = Math.min(need * s, 1, 2400 / Math.max(size.width, size.height));
        const out = await rect.exportAsync({ format: "JPG", constraint: { type: "SCALE", value: scale } });
        if (!best || out.length < best.length) best = out;
        if (out.length <= MAX_INLINE_IMAGE) break;
      }
      return best;
    } catch (e) {
      console.warn("Image downscale failed", ref, e);
      return null;
    } finally {
      rect == null ? void 0 : rect.remove();
    }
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
  async function readContext(irs) {
    const ctx = buildContext(irs);
    for (let round = 0; round < 5; round++) {
      const { overlayIds, setIds } = contextIds(irs, ctx);
      if (!overlayIds.length && !setIds.length) break;
      for (const id of overlayIds) {
        const n = await figma.getNodeByIdAsync(id);
        if (n && "children" in n) ctx.overlays.set(id, fromRest(await serialize(n)));
        else ctx.overlays.delete(id);
      }
      for (const id of setIds) {
        const n = await figma.getNodeByIdAsync(id);
        ctx.variantSets.set(id, n && n.type === "COMPONENT_SET" ? variantsFromJson(await serialize(n)) : []);
      }
      if (!overlayIds.length) break;
    }
    indexInstances(ctx, irs);
    return ctx;
  }
  var formulasKey = () => "formulas:" + figma.root.name;
  function selectSimilar() {
    const ref = figma.currentPage.selection.find((n) => FRAMEISH.has(n.type) && n.type !== "SECTION" && n.type !== "GROUP");
    if (!ref) return 0;
    const w = Math.round(ref.width), h = Math.round(ref.height);
    const hits = [];
    const walk2 = (n) => {
      for (const c of n.children) {
        if (!c.visible) continue;
        if ((c.type === "FRAME" || c.type === "COMPONENT" || c.type === "INSTANCE") && Math.abs(c.width - w) <= 1 && Math.abs(c.height - h) <= 1) {
          hits.push(c);
          continue;
        }
        if ("children" in c && c.type !== "INSTANCE") walk2(c);
      }
    };
    walk2(figma.currentPage);
    figma.currentPage.selection = hits;
    return hits.length;
  }
  async function imageSizes(irs) {
    const refs = /* @__PURE__ */ new Set();
    const walk2 = (n) => {
      for (const p of n.fills) if (p.kind === "image") refs.add(p.ref);
      n.children.forEach(walk2);
    };
    irs.forEach(walk2);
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
    var _a, _b, _c, _d, _e, _f;
    const sel = figma.currentPage.selection.filter((n) => FRAMEISH.has(n.type));
    if (sel.length === 0) {
      figma.ui.postMessage({ type: "empty" });
      return;
    }
    const spParsed = parseLinkLines(String((_a = options.sharePointText) != null ? _a : ""));
    const o = __spreadProps(__spreadValues(__spreadValues({}, defaultOptions), options), { sharePoint: spParsed.links });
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
      return { id: n.id, name: n.name, width: n.width, height: n.height, context: (_b2 = (_a2 = boardOf(n)) == null ? void 0 : _a2.name) != null ? _b2 : null, i };
    });
    const layoutIn = (_b = options.layout) != null ? _b : { fit: o.responsive === "off" ? "fixed" : "responsive" };
    const picked = pickLayouts(o.output === "screen" && o.mergeBreakpoints !== false ? groupBreakpoints(refs) : refs.map((r) => [r]), (_c = layoutIn.device) != null ? _c : "any");
    const groups = picked.groups;
    const layout = resolveLayout(layoutIn, groups.flat());
    o.responsive = layoutConvertOptions(layout, o.responsive).responsive;
    o.screenNames = planGroupScreenNames(groups);
    let formulas = "";
    let formulaNote = "";
    let varMeta = null;
    if (snapshot) varMeta = await readVariables();
    else if (useVariables) {
      figma.ui.postMessage({ type: "progress", text: "Reading variables\u2026" });
      const pasted = String((_d = options.existingFormulas) != null ? _d : "").trim();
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
    const irs = jsons.map((j) => fromRest(j));
    figma.ui.postMessage({ type: "progress", text: "Reading overlays and component variants\u2026" });
    const context = await readContext(irs);
    o.context = context;
    const exportRoots = sel.map((node, i) => ({ ir: irs[i], node }));
    for (const ir of contextAssetRoots(context)) {
      const node = await figma.getNodeByIdAsync(ir.id);
      if (node) exportRoots.push({ ir, node });
    }
    for (const { ir, node } of exportRoots) {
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
        if (assets.imageFills.has(ref)) continue;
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
    const layoutNotes = [];
    if (picked.dropped.length) layoutNotes.push(`Left out ${picked.dropped.map((f) => f.name).join(", ")}: they are not drawn for this kind of device.`);
    for (const g of groups) {
      if (g.length === 1) {
        const note = fitFrameToLayout(irs[g[0].i], layout);
        if (note) layoutNotes.push(note);
      }
      if (g.length > 1) results.push(convertBreakpointScreen(g.map((r) => irs[r.i]), assets, o, used, media));
      else results.push(convertFrame(irs[g[0].i], assets, o, used, media).result);
    }
    const logicFx = withLogicFormulas("", results);
    if (logicFx) formulas = mergeFormulas(formulas, logicFx).text;
    let yaml;
    if (o.output === "screen") yaml = screensYaml(results);
    else yaml = results.map((r) => r.controls.map((c) => controlYaml(c, 0)).join("")).join("");
    let msapp = null;
    const appName = (figma.root.name || "Figma app").slice(0, 60);
    const settings = (_e = options.app) != null ? _e : {};
    const settingProps = appSettingsProps(settings);
    if (o.output === "screen" && o.imageMode !== "media") {
      try {
        msapp = buildMsapp({ appName, screens: results, formulas, layout, settings });
      } catch (e) {
        console.warn("App file failed", e);
      }
    }
    const warnings = [.../* @__PURE__ */ new Set([...spParsed.errors, ...layoutNotes, ...results.flatMap((r) => r.warnings)])];
    const findings = groupIssues(results.flatMap((r) => r.issues));
    const checklist = dataChecklist(results, appName, spParsed.links);
    const usedLists = spParsed.links.filter((l) => results.some((r) => {
      var _a2;
      return (_a2 = r.data) == null ? void 0 : _a2.some((d) => {
        var _a3;
        return d.linked && ((_a3 = d.source) == null ? void 0 : _a3.toLowerCase()) === l.source.toLowerCase();
      });
    }));
    const stats = {};
    for (const r of results) for (const [k, v] of Object.entries(r.stats)) stats[k] = ((_f = stats[k]) != null ? _f : 0) + v;
    figma.ui.postMessage({
      type: "result",
      yaml,
      formulas,
      appYaml: formulas || Object.keys(settingProps).length ? appYaml(formulas, settingProps) : "",
      media: [...media.values()],
      warnings,
      findings,
      checklist,
      formulaNote,
      stats,
      layout,
      layoutSteps: [...layoutSteps(layout), ...appSettingsSteps(settings), ...addListSteps(usedLists), ...logicSteps(results)],
      frames: results.map((r) => ({ name: r.name, width: Math.round(r.width), height: Math.round(r.height) })),
      fileName: (results.length === 1 ? results[0].name : "Screens") + ".pa.yaml",
      msapp,
      appFileName: appName.replace(/[\\/:*?"<>|]+/g, " ").trim() + ".msapp"
    });
  }
  figma.ui.onmessage = async (msg) => {
    var _a, _c, _d, _e, _f, _g;
    if (msg.type === "convert") {
      const _b = (_a = msg.options) != null ? _a : {}, { existingFormulas: _ignored } = _b, keep2 = __objRest(_b, ["existingFormulas"]);
      await figma.clientStorage.setAsync("options", keep2);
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
      figma.ui.postMessage({ type: "presets", presets: SIZE_PRESETS });
      figma.ui.postMessage({ type: "options", options: (_g = await figma.clientStorage.getAsync("options")) != null ? _g : {} });
      figma.ui.postMessage({ type: "selection", count: figma.currentPage.selection.length });
    }
  };
  figma.on("selectionchange", () => figma.ui.postMessage({ type: "selection", count: figma.currentPage.selection.length }));
})();
