// A Figma REST file with components, variants, a tab bar, button states, a modal overlay and an
// accordion (interactive component), for the components / states / overlays tests.
const c = (hex, a = 1) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255, a });
const solid = (hex, opacity) => ({ type: 'SOLID', color: c(hex), ...(opacity != null ? { opacity } : {}) });
const box = (x, y, w, h) => ({ absoluteBoundingBox: { x, y, width: w, height: h } });

const node = (id, type, name, x, y, w, h, extra = {}, children = []) => ({ id, name, type, ...box(x, y, w, h), fills: [], strokes: [], effects: [], ...extra, children });
const text = (id, name, chars, x, y, w, h, color = '#111827', extra = {}) =>
  node(id, 'TEXT', name, x, y, w, h, {
    characters: chars,
    fills: [solid(color)],
    style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'LEFT', textAlignVertical: 'CENTER', lineHeightPx: 20, lineHeightUnit: 'PIXELS', textAutoResize: 'NONE' },
    ...extra,
  });
const vector = (id, x, y, s, color) => node(id, 'FRAME', 'Status icon', x, y, s, s, { clipsContent: true }, [node(id + 'v', 'VECTOR', 'Vector', x + 2, y + 2, s - 4, s - 4, { fills: [solid(color)] })]);

// Instance sublayer ids follow Figma: "I<instance id>;<main component layer id>".
function card(inst, x, y, title, status, statusColor, iconColor) {
  return node(inst, 'INSTANCE', 'Order card', x, y, 280, 120, {
    componentId: '20:1', fills: [solid('#FFFFFF')], cornerRadius: 8, strokes: [solid('#E5E7EB')], strokeWeight: 1,
  }, [
    text(`I${inst};21:2`, 'Title', title, x + 16, y + 16, 200, 24, '#111827', { componentPropertyReferences: { characters: 'Title#21:0' } }),
    text(`I${inst};21:3`, 'Status', status, x + 16, y + 48, 200, 20, statusColor),
    vector(`I${inst};21:4`, x + 240, y + 16, 24, iconColor),
  ]);
}

function tab(inst, x, label, selected) {
  return node(inst, 'INSTANCE', 'Tab', x, 200, 120, 40, {
    componentId: selected ? '40:1' : '40:2',
    componentProperties: { State: { type: 'VARIANT', value: selected ? 'Selected' : 'Default' }, 'Label#41:0': { type: 'TEXT', value: label } },
    fills: [solid(selected ? '#EFF6FF' : '#FFFFFF')],
  }, [
    text(`I${inst};${selected ? '42:1' : '43:1'}`, 'Label', label, x + 16, 210, 88, 20, selected ? '#2563EB' : '#374151', { componentPropertyReferences: { characters: 'Label#41:0' } }),
    ...(selected ? [node(`I${inst};42:2`, 'RECTANGLE', 'Indicator', x, 238, 120, 2, { fills: [solid('#2563EB')] })] : []),
  ]);
}

const buttonVariant = (id, state, fill, textColor) =>
  node(id, 'COMPONENT', `State=${state}`, 0, 0, 160, 40, {
    fills: [solid(fill)], cornerRadius: 6, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
  }, [text(id + 't', 'Label', 'Button', 50, 10, 60, 20, textColor, { style: { fontFamily: 'Segoe UI', fontWeight: 600, fontSize: 14, textAlignHorizontal: 'CENTER', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT' } })]);

function button(inst, x, y, label, state, fill, reactions = []) {
  return node(inst, 'INSTANCE', 'Button', x, y, 160, 40, {
    componentId: { Default: '50:1', Disabled: '50:4' }[state],
    componentProperties: { State: { type: 'VARIANT', value: state } },
    fills: [solid(fill)], cornerRadius: 6, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
    reactions,
  }, [text(`I${inst};50:1t`, 'Label', label, x + 50, y + 10, 60, 20, state === 'Disabled' ? '#9CA3AF' : '#FFFFFF', {
    style: { fontFamily: 'Segoe UI', fontWeight: 600, fontSize: 14, textAlignHorizontal: 'CENTER', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT' },
  })]);
}

const accordionVariant = (id, state, h, to) =>
  node(id, 'COMPONENT', `State=${state}`, 0, 0, 400, h, {
    fills: [solid('#F9FAFB')],
    reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: to, navigation: 'CHANGE_TO' }] }],
  }, [
    text(id + 'q', 'Question', 'How do refunds work?', 16, 14, 300, 20),
    ...(state === 'Expanded' ? [text(id + 'a', 'Answer', 'Refunds go back to the card used, within 5 days.', 16, 56, 360, 80, '#4B5563')] : []),
  ]);

export function buildPhase2Fixture() {
  const cards = [card('30:1', 40, 300, 'Order 1001', 'Shipped', '#059669', '#059669'), card('30:2', 340, 300, 'Order 1002', 'Late', '#DC2626', '#DC2626'), card('30:3', 640, 300, 'Order 1003', 'Shipped', '#059669', '#059669')];
  const tabs = node('31:0', 'FRAME', 'Tabs', 40, 200, 360, 40, { layoutMode: 'HORIZONTAL', itemSpacing: 0 }, [tab('32:1', 40, 'Overview', true), tab('32:2', 160, 'Details', false), tab('32:3', 280, 'History', false)]);
  const openDialog = [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: '60:1', navigation: 'OVERLAY' }] }];
  const save = button('33:1', 40, 460, 'Delete', 'Default', '#2563EB', openDialog);
  const disabled = button('33:2', 220, 460, 'Archive', 'Disabled', '#E5E7EB');
  const accordion = node('34:1', 'INSTANCE', 'FAQ', 40, 540, 400, 48, {
    componentId: '70:1', componentProperties: { State: { type: 'VARIANT', value: 'Collapsed' } }, fills: [solid('#F9FAFB')],
    reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'NODE', destinationId: '70:2', navigation: 'CHANGE_TO' }] }],
  }, [text('I34:1;70:1q', 'Question', 'How do refunds work?', 56, 554, 300, 20)]);

  const orders = node('10:1', 'FRAME', 'Orders', 0, 0, 1200, 800, { fills: [solid('#F3F4F6')], clipsContent: true }, [tabs, ...cards, save, disabled, accordion]);
  const ring = (id, x, y, on) => node(id, 'ELLIPSE', 'Ring', x, y, 20, 20, { fills: [solid('#FFFFFF')], strokes: [solid('#6B7280')], strokeWeight: 1 }, []);
  const radio = node('36:1', 'FRAME', 'Radio group', 1340, 200, 300, 72, { layoutMode: 'VERTICAL', itemSpacing: 12 }, [
    node('36:2', 'FRAME', 'Option', 1340, 200, 300, 20, {}, [ring('36:3', 1340, 200), text('36:4', 'Label', 'Standard delivery', 1370, 200, 200, 20)]),
    node('36:5', 'FRAME', 'Option', 1340, 232, 300, 20, {}, [ring('36:6', 1340, 232), node('36:7', 'ELLIPSE', 'Dot', 1345, 237, 10, 10, { fills: [solid('#2563EB')] }), text('36:8', 'Label', 'Express delivery', 1370, 232, 200, 20)]),
  ]);
  const slider = node('37:1', 'FRAME', 'Price slider', 1340, 300, 300, 20, {}, [
    node('37:2', 'RECTANGLE', 'Track', 1340, 308, 300, 4, { fills: [solid('#E5E7EB')], cornerRadius: 2 }),
    node('37:3', 'RECTANGLE', 'Fill', 1340, 308, 75, 4, { fills: [solid('#2563EB')], cornerRadius: 2 }),
    node('37:4', 'ELLIPSE', 'Knob', 1405, 300, 20, 20, { fills: [solid('#FFFFFF')] }),
  ]);
  const star = (id, x, color) => node(id, 'VECTOR', 'Star', x, 360, 24, 24, { fills: [solid(color)] });
  const rating = node('38:1', 'FRAME', 'Rating', 1340, 360, 136, 24, { layoutMode: 'HORIZONTAL', itemSpacing: 4 }, [
    star('38:2', 1340, '#F59E0B'), star('38:3', 1368, '#F59E0B'), star('38:4', 1396, '#F59E0B'), star('38:5', 1424, '#D1D5DB'), star('38:6', 1452, '#D1D5DB'),
  ]);
  const combo = node('39:1', 'FRAME', 'Assignee combo box', 1340, 420, 300, 40, { fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 6 }, [
    text('39:2', 'Placeholder', 'Find people', 1352, 430, 200, 20, '#9CA3AF'),
  ]);
  const archive = node('11:1', 'FRAME', 'Archive', 1300, 0, 1200, 800, { fills: [solid('#FFFFFF')], clipsContent: true }, [card('35:1', 1340, 40, 'Order 0999', 'Delivered', '#059669', '#2563EB'), radio, slider, rating, combo]);

  const dialog = node('60:1', 'FRAME', 'Confirm dialog', 3000, 0, 400, 200, {
    fills: [solid('#FFFFFF')], cornerRadius: 12,
    overlayPositionType: 'CENTER', overlayBackground: { type: 'SOLID_COLOR', color: c('#000000', 0.4) }, overlayBackgroundInteraction: 'CLOSE_ON_CLICK_OUTSIDE',
  }, [
    text('61:1', 'Title', 'Delete this order?', 3024, 24, 352, 28),
    node('61:2', 'FRAME', 'Cancel button', 3176, 136, 96, 40, {
      fills: [solid('#FFFFFF')], strokes: [solid('#D1D5DB')], strokeWeight: 1, cornerRadius: 6, layoutMode: 'HORIZONTAL', primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
      reactions: [{ trigger: { type: 'ON_CLICK' }, actions: [{ type: 'CLOSE' }] }],
    }, [text('61:3', 'Label', 'Cancel', 3200, 146, 48, 20, '#111827', { style: { fontFamily: 'Segoe UI', fontWeight: 400, fontSize: 14, textAlignHorizontal: 'CENTER', textAlignVertical: 'CENTER', textAutoResize: 'WIDTH_AND_HEIGHT' } })]),
  ]);

  const buttonSet = node('50:0', 'COMPONENT_SET', 'Button', 4000, 0, 200, 200, {}, [
    buttonVariant('50:1', 'Default', '#2563EB', '#FFFFFF'),
    buttonVariant('50:2', 'Hover', '#1D4ED8', '#FFFFFF'),
    buttonVariant('50:3', 'Pressed', '#1E40AF', '#E0E7FF'),
    buttonVariant('50:4', 'Disabled', '#E5E7EB', '#9CA3AF'),
  ]);
  const accordionSet = node('70:0', 'COMPONENT_SET', 'Accordion', 4300, 0, 400, 300, {}, [accordionVariant('70:1', 'Collapsed', 48, '70:2'), accordionVariant('70:2', 'Expanded', 160, '70:1')]);

  return {
    name: 'Phase 2 fixture',
    document: {
      id: '0:0', type: 'DOCUMENT', children: [
        { id: '0:1', type: 'CANVAS', name: 'Screens', children: [orders, archive] },
        { id: '0:2', type: 'CANVAS', name: 'Popups', children: [dialog] },
        { id: '0:3', type: 'CANVAS', name: 'Components', children: [buttonSet, accordionSet] },
      ],
    },
    components: {
      '20:1': { name: 'Order card' },
      '40:1': { name: 'State=Selected', componentSetId: '40:0' },
      '40:2': { name: 'State=Default', componentSetId: '40:0' },
      '50:1': { name: 'State=Default', componentSetId: '50:0' },
      '50:4': { name: 'State=Disabled', componentSetId: '50:0' },
      '70:1': { name: 'State=Collapsed', componentSetId: '70:0' },
      '70:2': { name: 'State=Expanded', componentSetId: '70:0' },
    },
    componentSets: { '40:0': { name: 'Tab' }, '50:0': { name: 'Button' }, '70:0': { name: 'Accordion' } },
  };
}
