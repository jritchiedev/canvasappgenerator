// Builds a realistic Figma REST API file response (GET /v1/files/:key) for tests.
let id = 0;
const nid = () => `1:${++id}`;
const c = (hex, a = 1) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255, a });
const solid = (hex, opacity) => ({ type: 'SOLID', color: c(hex), ...(opacity != null ? { opacity } : {}) });

function node(type, name, x, y, w, h, extra = {}, children = []) {
  return { id: nid(), name, type, absoluteBoundingBox: { x, y, width: w, height: h }, fills: [], strokes: [], effects: [], ...extra, children };
}
const text = (name, chars, x, y, w, h, style = {}, extra = {}) =>
  node('TEXT', name, x, y, w, h, {
    characters: chars,
    fills: [solid(style.color ?? '#1F2937')],
    style: { fontFamily: 'Inter', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 20, lineHeightUnit: 'PIXELS', textAutoResize: 'WIDTH_AND_HEIGHT', ...style },
    ...extra,
  });
const icon = (name, x, y, s = 20, color = '#6B7280') =>
  node('FRAME', name, x, y, s, s, { clipsContent: true }, [node('VECTOR', 'Vector', x + 2, y + 2, s - 4, s - 4, { fills: [solid(color)] })]);

export function buildFixture() {
  id = 0;
  // ---- Header (horizontal auto layout, space between)
  const header = node('FRAME', 'Header', 0, 0, 1366, 64, {
    fills: [solid('#FFFFFF')], strokes: [solid('#E5E7EB')], strokeWeight: 1,
    layoutMode: 'HORIZONTAL', itemSpacing: 12, paddingLeft: 24, paddingRight: 24, paddingTop: 12, paddingBottom: 12,
    primaryAxisAlignItems: 'SPACE_BETWEEN', counterAxisAlignItems: 'CENTER', layoutAlign: 'STRETCH',
  }, [
    node('FRAME', 'Brand', 24, 16, 160, 32, { layoutMode: 'HORIZONTAL', itemSpacing: 8, counterAxisAlignItems: 'CENTER' }, [
      icon('Logo', 24, 18, 28, '#2563EB'),
      text('App name', 'Contoso Approvals', 60, 22, 124, 20, { fontWeight: 700, fontSize: 16 }),
    ]),
    node('ELLIPSE', 'Avatar', 1306, 16, 36, 36, { fills: [solid('#DBEAFE')] }),
  ]);

  // ---- Sidebar with repeated nav items (gallery candidate)
  const navItem = (label, y, active) =>
    node('INSTANCE', 'Nav item', 16, y, 208, 40, {
      componentId: '9:1', fills: active ? [solid('#EFF6FF')] : [], cornerRadius: 8,
      layoutMode: 'HORIZONTAL', itemSpacing: 12, paddingLeft: 12, paddingRight: 12, counterAxisAlignItems: 'CENTER', layoutAlign: 'STRETCH',
    }, [icon('Icon', 28, y + 10, 20), text('Label', label, 60, y + 10, 120, 20, { color: '#374151' })]);
  const sidebar = node('FRAME', 'Sidebar', 0, 64, 240, 704, {
    fills: [solid('#F9FAFB')], layoutMode: 'VERTICAL', itemSpacing: 4, paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 16,
  }, [navItem('Dashboard', 80, true), navItem('Requests', 124), navItem('Approvals', 168), navItem('Settings', 212)]);

  // ---- Sign-in card (manual layout)
  const cx = 563, cy = 184;
  const card = node('FRAME', 'Sign in card', cx, cy, 480, 440, {
    fills: [solid('#FFFFFF')], cornerRadius: 16, strokes: [solid('#E5E7EB')], strokeWeight: 1, clipsContent: true,
    effects: [{ type: 'DROP_SHADOW', visible: true, radius: 24, offset: { x: 0, y: 8 }, color: c('#000000', 0.08) }],
  }, [
    text('Title', 'Welcome back', cx + 32, cy + 32, 416, 32, { fontWeight: 700, fontSize: 24, lineHeightPx: 32 }, { style: undefined }),
    text('Subtitle', 'Sign in to review your pending approvals.', cx + 32, cy + 68, 416, 20, { color: '#6B7280' }),
    node('FRAME', 'Email input', cx + 32, cy + 112, 416, 44, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 8 }, [
      text('Placeholder', 'you@contoso.com', cx + 48, cy + 124, 200, 20, { color: '#9CA3AF' }),
    ]),
    node('FRAME', 'Password input', cx + 32, cy + 168, 416, 44, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 8 }, [
      text('Placeholder', 'Password', cx + 48, cy + 180, 200, 20, { color: '#9CA3AF' }),
      icon('Eye icon', cx + 412, cy + 180, 20),
    ]),
    node('FRAME', 'Remember toggle', cx + 32, cy + 228, 40, 22, { fills: [solid('#2563EB')], cornerRadius: 11 }, [
      node('ELLIPSE', 'Knob', cx + 52, cy + 230, 18, 18, { fills: [solid('#FFFFFF')] }),
    ]),
    text('Remember', 'Keep me signed in', cx + 84, cy + 229, 200, 20, {}),
    node('INSTANCE', 'Button/Primary', cx + 32, cy + 274, 416, 44, {
      componentId: '9:2', fills: [solid('#2563EB')], cornerRadius: 8,
      layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
    }, [text('Label', 'Sign in', cx + 214, cy + 286, 52, 20, { color: '#FFFFFF', fontWeight: 600, textAlignHorizontal: 'CENTER' })]),
    node('LINE', 'Divider', cx + 32, cy + 342, 416, 0, { strokes: [solid('#E5E7EB')], strokeWeight: 1 }),
    {
      ...text('Help', 'Need help? Contact IT support', cx + 32, cy + 362, 416, 20, { color: '#6B7280', textAlignHorizontal: 'CENTER' }),
      characterStyleOverrides: [...Array(11).fill(0), ...Array(18).fill(1)],
      styleOverrideTable: { 1: { fontWeight: 600, fills: [solid('#2563EB')], textDecoration: 'UNDERLINE' } },
    },
    node('RECTANGLE', 'Hero image', cx + 32, cy + 396, 64, 32, { fills: [{ type: 'IMAGE', imageRef: 'abc123', scaleMode: 'FILL' }], cornerRadius: 4 }),
  ]);
  // fix title (style override removed above)
  card.children[0].style = { fontFamily: 'Inter', fontWeight: 700, fontSize: 24, textAlignHorizontal: 'LEFT', textAlignVertical: 'TOP', lineHeightPx: 32, lineHeightUnit: 'PIXELS', textAutoResize: 'HEIGHT' };

  const main = node('FRAME', 'Content', 240, 64, 1126, 704, { fills: [solid('#F3F4F6')], clipsContent: true }, [card]);
  const body = node('FRAME', 'Body', 0, 64, 1366, 704, { layoutMode: 'HORIZONTAL', layoutGrow: 1, layoutAlign: 'STRETCH', counterAxisAlignItems: 'MIN' }, [sidebar, main]);
  sidebar.layoutAlign = 'STRETCH';
  main.layoutGrow = 1;
  main.layoutAlign = 'STRETCH';

  const root = node('FRAME', 'Sign in', 0, 0, 1366, 768, { fills: [solid('#FFFFFF')], layoutMode: 'VERTICAL', clipsContent: true }, [header, body]);

  // ---- Variable bindings and prototype links
  const alias = (id) => ({ type: 'VARIABLE_ALIAS', id });
  const btn = card.children.find((n) => n.name === 'Button/Primary');
  btn.fills[0].boundVariables = { color: alias('V:primary') };
  btn.reactions = [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: '5:1', navigation: 'NAVIGATE' }] }];
  card.fills[0].boundVariables = { color: alias('V:surface') };
  card.boundVariables = { topLeftRadius: alias('V:radius'), topRightRadius: alias('V:radius'), bottomLeftRadius: alias('V:radius'), bottomRightRadius: alias('V:radius') };
  sidebar.boundVariables = { paddingLeft: alias('V:space'), paddingRight: alias('V:space') };
  const title = card.children[0];
  title.fills[0].boundVariables = { color: alias('V:text') };
  title.boundVariables = { characters: alias('V:welcome') };
  const help = card.children.find((n) => n.name === 'Help');
  help.reactions = [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'URL', url: 'https://support.contoso.com' }] }];
  const brand = header.children[0];
  brand.reactions = [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'BACK' }] }];

  const variables = {
    variableCollections: {
      'C:prim': { id: 'C:prim', name: 'Primitives', modes: [{ modeId: 'm0', name: 'Value' }], defaultModeId: 'm0' },
      'C:theme': { id: 'C:theme', name: 'Theme', modes: [{ modeId: 'm1', name: 'Light' }, { modeId: 'm2', name: 'Dark' }], defaultModeId: 'm1' },
      'C:size': { id: 'C:size', name: 'Sizes', modes: [{ modeId: 'm3', name: 'Default' }], defaultModeId: 'm3' },
    },
    variables: {
      'V:blue600': { id: 'V:blue600', name: 'blue/600', variableCollectionId: 'C:prim', resolvedType: 'COLOR', valuesByMode: { m0: c('#2563EB') } },
      'V:primary': { id: 'V:primary', name: 'color/primary', variableCollectionId: 'C:theme', resolvedType: 'COLOR', valuesByMode: { m1: alias('V:blue600'), m2: c('#3B82F6') } },
      'V:surface': { id: 'V:surface', name: 'color/surface', variableCollectionId: 'C:theme', resolvedType: 'COLOR', valuesByMode: { m1: c('#FFFFFF'), m2: c('#111827') } },
      'V:text': { id: 'V:text', name: 'color/text', variableCollectionId: 'C:theme', resolvedType: 'COLOR', valuesByMode: { m1: c('#1F2937'), m2: c('#F9FAFB') } },
      'V:space': { id: 'V:space', name: 'space/md', variableCollectionId: 'C:size', resolvedType: 'FLOAT', valuesByMode: { m3: 16 } },
      'V:radius': { id: 'V:radius', name: 'radius/lg', variableCollectionId: 'C:size', resolvedType: 'FLOAT', valuesByMode: { m3: 16 } },
      'V:welcome': { id: 'V:welcome', name: 'copy/welcome "title"', variableCollectionId: 'C:size', resolvedType: 'STRING', valuesByMode: { m3: 'Welcome back' } },
      'V:width': { id: 'V:width', name: 'Width', variableCollectionId: 'C:size', resolvedType: 'FLOAT', valuesByMode: { m3: 1366 } },
    },
  };

  return {
    name: 'Fixture',
    variables,
    frameNames: { '5:1': 'Dashboard' },
    document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Page 1', children: [root] }] },
    components: { '9:1': { name: 'Nav item' }, '9:2': { name: 'Primary', componentSetId: '9:0' } },
    componentSets: { '9:0': { name: 'Button' } },
  };
}
