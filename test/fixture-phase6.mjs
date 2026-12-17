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
