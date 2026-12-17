// A Figma REST file with the less common controls (Phase 6): a named icon, a countdown timer, a
// progress bar, a loading spinner, a list box, a rich text editor, a number field and a web link.
const c = (hex, a = 1) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255, a });
const solid = (hex) => ({ type: 'SOLID', color: c(hex) });
const box = (x, y, w, h) => ({ absoluteBoundingBox: { x, y, width: w, height: h } });
const node = (id, type, name, x, y, w, h, extra = {}, children = []) => ({ id, name, type, ...box(x, y, w, h), fills: [], strokes: [], effects: [], ...extra, children });
const style = (extra = {}) => ({ fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 20, lineHeightUnit: 'PIXELS', textAutoResize: 'NONE', ...extra });
const text = (id, name, chars, x, y, w, h, color = '#111827', extra = {}, st = {}) =>
  node(id, 'TEXT', name, x, y, w, h, { characters: chars, fills: [solid(color)], style: style(st), ...extra });

export function buildPhase6Fixture() {
  const kids = [
    // A 24 px icon named after a Power Apps icon, drawn in one colour.
    node('2:1', 'FRAME', 'Icon / Search', 40, 40, 24, 24, {}, [node('2:2', 'VECTOR', 'Vector', 43, 43, 18, 18, { fills: [solid('#374151')] })]),
    // An icon with no Power Apps match stays a picture even with built-in icons on.
    node('2:3', 'FRAME', 'Icon / Rocket', 80, 40, 24, 24, {}, [node('2:4', 'VECTOR', 'Vector', 83, 43, 18, 18, { fills: [solid('#374151')] })]),
    // A countdown: a rounded box with the time left.
    node('3:1', 'FRAME', 'Session timer', 40, 100, 120, 40, { fills: [solid('#111827')], cornerRadius: 8 }, [
      text('3:2', 'Time', '05:00', 40, 100, 120, 40, '#FFFFFF', {}, { fontWeight: 600, fontSize: 18, textAlignHorizontal: 'CENTER' }),
    ]),
    // 60% done: a grey track with a blue bar.
    node('4:1', 'FRAME', 'Upload progress', 40, 170, 300, 8, { fills: [solid('#E5E7EB')], cornerRadius: 4 }, [
      node('4:2', 'RECTANGLE', 'Value', 40, 170, 180, 8, { fills: [solid('#2563EB')], cornerRadius: 4 }),
    ]),
    node('5:1', 'FRAME', 'Loading spinner', 360, 160, 32, 32, {}, [node('5:2', 'VECTOR', 'Arc', 360, 160, 32, 32, { fills: [solid('#2563EB')] })]),
    // A list box with Banana selected (its row is highlighted).
    node('6:1', 'FRAME', 'Fruit list box', 40, 210, 200, 96, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1 }, [
      node('6:2', 'FRAME', 'Row', 40, 210, 200, 32, {}, [text('6:3', 'Item', 'Apple', 52, 216, 160, 20)]),
      node('6:4', 'FRAME', 'Row', 40, 242, 200, 32, { fills: [solid('#DBEAFE')] }, [text('6:5', 'Item', 'Banana', 52, 248, 160, 20, '#1E3A8A')]),
      node('6:6', 'FRAME', 'Row', 40, 274, 200, 32, {}, [text('6:7', 'Item', 'Cherry', 52, 280, 160, 20)]),
    ]),
    node('7:1', 'FRAME', 'Notes rich text editor', 280, 210, 400, 160, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1 }, [
      text('7:2', 'Body', 'Write your notes here.', 292, 250, 376, 100, '#6B7280'),
    ]),
    node('8:1', 'FRAME', 'Quantity', 40, 330, 120, 40, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 4 }, [
      text('8:2', 'Value', '2', 52, 340, 60, 20),
    ]),
    // A text link that opens a web page.
    text('9:1', 'Privacy link', 'Privacy policy', 40, 400, 120, 20, '#2563EB', {
      reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'URL', url: 'https://example.com/privacy' }] }],
    }, { textDecoration: 'UNDERLINE', textAutoResize: 'WIDTH_AND_HEIGHT' }),
  ];
  const frame = node('1:1', 'FRAME', 'More controls', 0, 0, 720, 480, { fills: [solid('#F9FAFB')], clipsContent: true }, kids);
  return {
    name: 'Phase 6 fixture',
    document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Screens', children: [frame] }] },
    components: {},
    componentSets: {},
  };
}

// Media and capture controls (Phase 6, part 2): each is a frame named for what it does, with at most
// a caption or placeholder inside, plus a "Video card" that must stay a card.
export function buildPhase6MediaFixture() {
  const kids = [
    node('11:1', 'FRAME', 'Camera preview', 40, 40, 240, 180, { fills: [solid('#111827')], cornerRadius: 8 }, [
      text('11:2', 'Hint', 'Point at the receipt', 60, 120, 200, 20, '#FFFFFF', {}, { textAlignHorizontal: 'CENTER' }),
    ]),
    node('12:1', 'FRAME', 'Scan barcode button', 300, 40, 160, 40, { fills: [solid('#2563EB')], cornerRadius: 20 }, [
      text('12:2', 'Label', 'Scan barcode', 300, 50, 160, 20, '#FFFFFF', {}, { fontWeight: 600, textAlignHorizontal: 'CENTER' }),
    ]),
    node('13:1', 'FRAME', 'Signature pad', 480, 40, 220, 120, { fills: [solid('#FFFFFF')], strokes: [solid('#9CA3AF')], strokeWeight: 1, strokeDashes: [4, 4] }, [
      text('13:2', 'Hint', 'Sign here', 490, 130, 100, 20, '#1F2937'),
    ]),
    node('14:1', 'FRAME', 'Upload photo', 40, 240, 120, 120, { fills: [solid('#F3F4F6')], strokes: [solid('#9CA3AF')], strokeWeight: 1, cornerRadius: 60 }, [
      node('14:2', 'VECTOR', 'Camera icon', 88, 270, 24, 24, { fills: [solid('#6B7280')] }),
      text('14:3', 'Label', 'Add photo', 50, 300, 100, 20, '#374151', {}, { textAlignHorizontal: 'CENTER' }),
    ]),
    node('15:1', 'FRAME', 'Attachments drop zone', 180, 240, 280, 80, { fills: [solid('#FFFFFF')], strokes: [solid('#9CA3AF')], strokeWeight: 1, strokeDashes: [4, 4], cornerRadius: 8 }, [
      text('15:2', 'Hint', 'Drop files here or browse', 200, 270, 240, 20, '#6B7280', {}, { textAlignHorizontal: 'CENTER' }),
    ]),
    node('16:1', 'FRAME', 'Audio player', 480, 180, 220, 48, { fills: [solid('#F3F4F6')], cornerRadius: 24 }, []),
    node('17:1', 'FRAME', 'Video player', 40, 380, 240, 135, { fills: [solid('#000000')] }, [
      node('17:2', 'VECTOR', 'Play', 148, 435, 24, 24, { fills: [solid('#FFFFFF')] }),
    ]),
    node('18:1', 'FRAME', 'Record voice note', 300, 340, 160, 40, { fills: [solid('#DC2626')], cornerRadius: 20 }, [
      text('18:2', 'Label', 'Record', 300, 350, 160, 20, '#FFFFFF', {}, { textAlignHorizontal: 'CENTER' }),
    ]),
    node('19:1', 'FRAME', 'PDF viewer', 480, 250, 220, 160, { fills: [solid('#E5E7EB')] }, []),
    node('20:1', 'FRAME', 'Store map', 720, 40, 240, 180, { fills: [solid('#D1FAE5')], cornerRadius: 12 }, []),
    node('21:1', 'FRAME', 'Address search', 720, 240, 240, 40, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 4 }, [
      text('21:2', 'Placeholder', 'Start typing an address', 732, 250, 200, 20, '#9CA3AF'),
    ]),
    // A card about a video, with a title and a description: still a card.
    node('22:1', 'FRAME', 'Video card', 720, 300, 240, 120, { fills: [solid('#FFFFFF')], cornerRadius: 8 }, [
      text('22:2', 'Title', 'Getting started', 732, 312, 200, 20),
      text('22:3', 'Body', 'A two minute tour of the app.', 732, 340, 200, 20, '#6B7280'),
      text('22:4', 'Meta', '2:14', 732, 380, 200, 20, '#6B7280'),
    ]),
  ];
  const frame = node('10:1', 'FRAME', 'Media controls', 0, 0, 1000, 540, { fills: [solid('#F9FAFB')], clipsContent: true }, kids);
  return {
    name: 'Phase 6 media fixture',
    document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Screens', children: [frame] }] },
    components: {},
    componentSets: {},
  };
}

// Charts (Phase 6, part 3): a column chart with numbers over the bars, one read from its y axis,
// a pie with a legend, and a chart whose values can't be read (it stays a drawing).
export function buildPhase6ChartFixture() {
  const bars = (prefix, x0, base, heights, labels, color, overNumbers) => heights.flatMap((h, i) => {
    const x = x0 + i * 48;
    const out = [
      node(`${prefix}:b${i}`, 'RECTANGLE', 'Bar', x, base - h, 28, h, { fills: [solid(color)], cornerRadius: 4 }),
      text(`${prefix}:l${i}`, 'Month', labels[i], x - 6, base + 6, 40, 16, '#6B7280', {}, { fontSize: 12, textAlignHorizontal: 'CENTER' }),
    ];
    if (overNumbers) out.push(text(`${prefix}:v${i}`, 'Value', String(overNumbers[i]), x - 6, base - h - 20, 40, 16, '#111827', {}, { fontSize: 12, textAlignHorizontal: 'CENTER' }));
    return out;
  });
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May'];
  const kids = [
    node('41:1', 'FRAME', 'Revenue chart', 20, 20, 300, 240, { fills: [solid('#FFFFFF')], cornerRadius: 12 }, [
      text('41:2', 'Title', 'Revenue', 36, 32, 200, 24, '#111827', {}, { fontWeight: 600, fontSize: 16 }),
      ...bars('41', 56, 220, [60, 90, 120, 75, 140], months, '#2563EB', [12, 18, 24, 15, 28]),
    ]),
    node('42:1', 'FRAME', 'Signups chart', 340, 20, 300, 240, { fills: [solid('#FFFFFF')], cornerRadius: 12 }, [
      text('42:2', 'Title', 'Signups', 356, 32, 200, 24, '#111827', {}, { fontWeight: 600, fontSize: 16 }),
      text('42:y0', 'Tick', '0', 344, 212, 24, 16, '#9CA3AF', {}, { fontSize: 11 }),
      text('42:y1', 'Tick', '100', 344, 112, 24, 16, '#9CA3AF', {}, { fontSize: 11 }),
      ...bars('42', 380, 220, [50, 100, 25, 75, 100], months, '#10B981'),
    ]),
    node('43:1', 'FRAME', 'Traffic sources chart', 20, 280, 340, 200, { fills: [solid('#FFFFFF')], cornerRadius: 12 }, [
      text('43:2', 'Title', 'Traffic sources', 36, 292, 200, 24, '#111827', {}, { fontWeight: 600, fontSize: 16 }),
      node('43:3', 'GROUP', 'Pie', 36, 330, 128, 128, {}, [
        node('43:4', 'ELLIPSE', 'Direct', 36, 330, 128, 128, { fills: [solid('#2563EB')] }),
        node('43:5', 'ELLIPSE', 'Search', 36, 330, 128, 128, { fills: [solid('#F59E0B')] }),
        node('43:6', 'ELLIPSE', 'Social', 36, 330, 128, 128, { fills: [solid('#10B981')] }),
      ]),
      node('43:7', 'ELLIPSE', 'Swatch', 190, 350, 10, 10, { fills: [solid('#2563EB')] }),
      text('43:8', 'Name', 'Direct', 208, 347, 80, 16, '#374151', {}, { fontSize: 12 }),
      text('43:9', 'Share', '45%', 300, 347, 40, 16, '#111827', {}, { fontSize: 12 }),
      node('43:10', 'ELLIPSE', 'Swatch', 190, 380, 10, 10, { fills: [solid('#F59E0B')] }),
      text('43:11', 'Name', 'Search', 208, 377, 80, 16, '#374151', {}, { fontSize: 12 }),
      text('43:12', 'Share', '35%', 300, 377, 40, 16, '#111827', {}, { fontSize: 12 }),
      node('43:13', 'ELLIPSE', 'Swatch', 190, 410, 10, 10, { fills: [solid('#10B981')] }),
      text('43:14', 'Name', 'Social', 208, 407, 80, 16, '#374151', {}, { fontSize: 12 }),
      text('43:15', 'Share', '20%', 300, 407, 40, 16, '#111827', {}, { fontSize: 12 }),
    ]),
    // A line chart is a path: its values can't be read, so it stays a drawing.
    node('44:1', 'FRAME', 'Visits chart', 380, 280, 260, 200, { fills: [solid('#FFFFFF')], cornerRadius: 12 }, [
      text('44:2', 'Title', 'Visits', 396, 292, 200, 24, '#111827', {}, { fontWeight: 600, fontSize: 16 }),
      node('44:3', 'VECTOR', 'Line', 396, 330, 220, 120, { strokes: [solid('#2563EB')], strokeWeight: 2 }),
    ]),
  ];
  const frame = node('40:1', 'FRAME', 'Charts', 0, 0, 660, 500, { fills: [solid('#F3F4F6')], clipsContent: true }, kids);
  return {
    name: 'Phase 6 chart fixture',
    document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Screens', children: [frame] }] },
    components: {},
    componentSets: {},
  };
}

/** Phase 6, part 4: drawn tables (header row + text rows in a vertical auto layout). */
export function buildPhase6TableFixture() {
  const rowFrame = (id, name, y, cellsText, header) => node(id, 'FRAME', name, 40, y, 520, 40,
    { fills: [solid(header ? '#F3F4F6' : '#FFFFFF')], layoutMode: 'HORIZONTAL', itemSpacing: 0, counterAxisAlignItems: 'CENTER', paddingLeft: 16 },
    cellsText.map((t, i) => text(`${id}:${i}`, header ? 'Heading' : 'Cell', t, 56 + [0, 200, 320][i], y + 10, [200, 120, 184][i], 20,
      header ? '#374151' : '#111827', {}, { fontSize: 14, fontWeight: header ? 600 : 400 })));
  const orders = [['Ann Lee', '3', 'Open'], ['Bob Ray', '5', 'Closed'], ['Cy Moss', '2', 'Open'], ['Di Fox', '8', 'Pending']];
  const table = node('51:1', 'FRAME', 'Orders table', 20, 20, 560, 280,
    { fills: [solid('#FFFFFF')], cornerRadius: 8, strokes: [solid('#E5E7EB')], strokeWeight: 1, layoutMode: 'VERTICAL', itemSpacing: 0, paddingLeft: 20, paddingTop: 20 }, [
      text('51:2', 'Title', 'Recent orders', 40, 40, 300, 24, '#111827', {}, { fontWeight: 600, fontSize: 16 }),
      rowFrame('51:3', 'Header', 80, ['Customer', 'Qty', 'Status'], true),
      ...orders.map((o, i) => rowFrame(`51:r${i}`, 'Row', 120 + i * 40, o, false)),
    ]);
  // A list of contacts with an avatar in each row is a list, not a table.
  const avatarRow = (id, y, who) => node(id, 'FRAME', 'Contact', 620, y, 300, 48, { layoutMode: 'HORIZONTAL', itemSpacing: 12 }, [
    node(`${id}:a`, 'ELLIPSE', 'Avatar', 620, y + 8, 32, 32, { fills: [solid('#93C5FD')] }),
    text(`${id}:n`, 'Name', who, 664, y + 14, 120, 20),
    text(`${id}:e`, 'Email', who.toLowerCase() + '@x.test', 796, y + 14, 120, 20),
  ]);
  const contacts = node('52:1', 'FRAME', 'Contacts', 600, 20, 340, 260, { layoutMode: 'VERTICAL', itemSpacing: 0 }, [
    node('52:h', 'FRAME', 'Header', 620, 20, 300, 32, { layoutMode: 'HORIZONTAL' }, [
      text('52:h1', 'H', 'Name', 664, 26, 120, 20), text('52:h2', 'H', 'Email', 796, 26, 120, 20)]),
    avatarRow('52:r1', 52, 'Ann'), avatarRow('52:r2', 100, 'Bob'), avatarRow('52:r3', 148, 'Cy'),
  ]);
  const frame = node('50:1', 'FRAME', 'Tables', 0, 0, 960, 320, { fills: [solid('#F9FAFB')], clipsContent: true }, [table, contacts]);
  return {
    name: 'Phase 6 table fixture',
    document: { id: '0:0', type: 'DOCUMENT', children: [{ id: '0:1', type: 'CANVAS', name: 'Screens', children: [frame] }] },
    components: {},
    componentSets: {},
  };
}
