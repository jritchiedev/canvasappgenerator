// Modern (Fluent) controls: an option that swaps input controls for their modern versions.
// The converter always builds classic controls; this pass rewrites the ones that have a modern
// counterpart. Control names and versions are what Studio wrote for freshly inserted modern
// controls (2026-12-17), and property names are the ones Studio lists for each of them.

import type { Control } from './convert';

export const MODERN = {
  button: 'ModernButton@1.0.0',
  input: 'ModernTextInput@1.1.4',
  toggle: 'ModernToggle@1.0.1',
  checkbox: 'ModernCheckbox@1.0.2',
  dropdown: 'ModernDropdown@1.0.4',
  datepicker: 'ModernDatePicker@1.0.2',
  combobox: 'ModernCombobox@1.1.3',
  radio: 'ModernRadio@1.0.2',
  slider: 'ModernSlider@1.0.2',
  rating: 'ModernRating@1.1.0',
  number: 'ModernNumberInput@1.1.3',
  progress: 'ModernProgressBar@1.0.0',
  spinner: 'ModernSpinner@1.1.0',
  link: 'ModernLink@1.0.1',
  attachments: 'ModernAttachments@1.5.0',
};

const PLACE = ['X', 'Y', 'Width', 'Height', 'Visible', 'DisplayMode', 'AccessibleLabel', 'AlignInContainer', 'FillPortions', 'LayoutMinWidth', 'LayoutMinHeight', 'LayoutMaxWidth', 'LayoutMaxHeight'];
const TEXT = ['Font', 'FontWeight', 'Size', 'Color'];
const BOX = ['Fill', 'BorderColor', 'BorderStyle', 'BorderThickness', 'RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomLeft', 'RadiusBottomRight', 'PaddingTop', 'PaddingBottom', 'PaddingLeft', 'PaddingRight'];

function keep(p: Record<string, string>, names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of names) if (p[k] != null) out[k] = p[k];
  return out;
}

const RGBA = /^RGBA\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/;
/** A colour that reads as a brand colour: opaque enough and not white. */
function brand(c: string | undefined): string | undefined {
  const m = c?.match(RGBA);
  if (!m) return undefined;
  const [r, g, b, a] = m.slice(1).map(Number);
  if (a < 0.5 || (r > 240 && g > 240 && b > 240)) return undefined;
  return c;
}

/** A text link that opens a web page: the classic version is a transparent button with underlined
 *  text whose OnSelect is Launch("..."). */
function link(c: Control): Control | null {
  const p = c.props;
  const url = p.OnSelect?.match(/^Launch\(("(?:[^"]|"")*")\)$/)?.[1];
  if (!url || p.Underline !== 'true' || !/^RGBA\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test(p.Fill ?? '')) return null;
  // Studio (ModernLink@1.0.1) knows URL, not the Url the docs show, and has no Tooltip.
  const out = keep(p, [...PLACE, ...TEXT, 'Text', 'Align', 'VerticalAlign', 'Italic']);
  out.URL = url;
  // The design's text box has no inner space; the Fluent link pads by 5 and would clip the text.
  for (const side of ['PaddingTop', 'PaddingBottom', 'PaddingLeft', 'PaddingRight']) out[side] = '0';
  out.Underline = 'true';
  return { ...c, control: MODERN.link, props: out };
}

function button(c: Control): Control | null {
  const p = c.props;
  const asLink = link(c);
  if (asLink) return asLink;
  // Transparent click layers stay classic: a modern button always paints a background. The
  // accessibility pass gives them invisible text (fully transparent Color), so check that too.
  if (!p.Text || p.Text === '""' || /^RGBA\(\d+,\s*\d+,\s*\d+,\s*0\)$/.test(p.Color ?? '')) return null;
  const out = keep(p, [...PLACE, ...TEXT, 'Tooltip', 'Text', 'OnSelect', 'BorderColor', 'BorderStyle', 'BorderThickness', 'RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomLeft', 'RadiusBottomRight', 'Align', 'VerticalAlign', 'PaddingTop', 'PaddingBottom', 'PaddingLeft', 'PaddingRight']);
  const fill = brand(p.Fill);
  const alpha = Number(p.Fill?.match(RGBA)?.[4] ?? 0);
  if (fill) {
    out.Appearance = 'ButtonAppearance.Primary';
    out.BasePaletteColor = fill;
  } else if (alpha >= 0.5) {
    // A white or light grey button: Fluent's secondary button (light surface, grey outline).
    out.Appearance = 'ButtonAppearance.Secondary';
  } else {
    // No fill: an outline button when it has a border, otherwise a text-only (subtle) one.
    out.Appearance = p.BorderStyle && p.BorderStyle !== 'BorderStyle.None' ? 'ButtonAppearance.Outline' : 'ButtonAppearance.Subtle';
    const edge = brand(p.BorderColor) ?? brand(p.Color);
    if (edge) out.BasePaletteColor = edge;
  }
  return { ...c, control: MODERN.button, props: out };
}

function numberInput(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, ...BOX, 'OnChange', 'Align']);
  if (p.Default && /^-?\d+(\.\d+)?$/.test(p.Default)) out.Default = p.Default;
  if (p.HintText) out.HintText = p.HintText;
  out.Appearance = 'Appearance.Outline';
  return { ...c, control: MODERN.number, props: out };
}

function input(c: Control): Control {
  const p = c.props;
  if (p.Format === 'TextFormat.Number') return numberInput(c);
  const out = keep(p, [...PLACE, ...TEXT, ...BOX, 'Default', 'OnChange', 'Align']);
  if (p.HintText) out.Placeholder = p.HintText;
  if (p.Mode === 'TextMode.Password') out.Type = 'TextInputType.Password';
  else if (p.Mode === 'TextMode.MultiLine') out.Type = 'TextInputType.Multiline';
  out.Appearance = 'Appearance.Outline';
  return { ...c, control: MODERN.input, props: out };
}

function toggle(c: Control): Control {
  const p = c.props;
  // Studio's modern toggle has no OnSelect and takes its state from Default (not Checked).
  const out = keep(p, [...PLACE, ...TEXT, 'Tooltip', 'Default', 'OnCheck', 'OnUncheck']);
  out.Label = p.ShowLabel === 'false' ? '""' : p.Text ?? '""';
  if (brand(p.TrueFill)) out.BasePaletteColor = p.TrueFill;
  return { ...c, control: MODERN.toggle, props: out };
}

function checkbox(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, 'Tooltip', 'Default', 'OnCheck', 'OnUncheck']);
  out.Label = p.Text ?? '""';
  const tint = brand(p.CheckmarkFill) ?? brand(p.CheckboxBorderColor);
  if (tint) out.BasePaletteColor = tint;
  return { ...c, control: MODERN.checkbox, props: out };
}

function dropdown(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, ...BOX, 'Items', 'OnChange']);
  if (p.Default) out.Default = `{Value: ${p.Default}}`;
  // Without this Studio shows ThisItem.Value1, a column our single-column tables don't have.
  out.ItemDisplayText = 'ThisItem.Value';
  out.Appearance = 'Appearance.Outline';
  return { ...c, control: MODERN.dropdown, props: out };
}

function datepicker(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, ...BOX, 'DefaultDate', 'OnChange']);
  if (p.InputTextPlaceholder) out.Placeholder = p.InputTextPlaceholder;
  out.Appearance = 'Appearance.Outline';
  return { ...c, control: MODERN.datepicker, props: out };
}

function combobox(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, ...BOX, 'Items', 'InputTextPlaceholder', 'SelectMultiple', 'OnChange']);
  out.ItemDisplayText = 'ThisItem.Value';
  out.Appearance = 'Appearance.Outline';
  return { ...c, control: MODERN.combobox, props: out };
}

function radio(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, ...TEXT, 'Fill', 'Items', 'Default', 'RadioSize', 'RadioSelectionFill', 'OnChange', 'PaddingTop', 'PaddingBottom', 'PaddingLeft', 'PaddingRight']);
  if (p.Layout) out.Layout = p.Layout.replace(/^Layout\./, 'OptionLayout.');
  out.ItemDisplayText = 'ThisItem.Value';
  // Fluent radio items are about 40 px tall; a shorter box clips the list behind a scroll bar.
  const items = (p.Items?.match(/^\[(.*)\]$/s)?.[1].match(/"(?:[^"]|"")*"/g) ?? []).length;
  const h = Number(p.Height);
  if (items && !(p.Layout ?? '').endsWith('Horizontal') && Number.isFinite(h)) out.Height = String(Math.max(h, items * 40 + 16));
  if (brand(p.RadioSelectionFill)) out.BasePaletteColor = p.RadioSelectionFill;
  return { ...c, control: MODERN.radio, props: out };
}

function slider(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, 'Tooltip', 'Min', 'Max', 'Default', 'OnChange']);
  if (p.Layout) out.LayoutDirection = p.Layout.replace(/^Layout\./, 'LayoutDirection.');
  const tint = brand(p.ValueFill) ?? brand(p.HandleFill);
  if (tint) out.BasePaletteColor = tint;
  return { ...c, control: MODERN.slider, props: out };
}

function rating(c: Control): Control {
  const p = c.props;
  const out = keep(p, [...PLACE, 'Tooltip', 'Max', 'Default', 'OnChange']);
  if (p.RatingFill) out.Color = p.RatingFill;
  return { ...c, control: MODERN.rating, props: out };
}

/** A track with a value bar inside (see progress() in convert.ts): Fluent's progress bar. */
function progress(c: Control): Control | null {
  const share = Number(c.children[0]?.props.Width?.match(/^Parent\.Width \* ([\d.]+)$/)?.[1] ?? NaN);
  if (!Number.isFinite(share)) return null;
  const out = keep(c.props, PLACE);
  out.Value = String(Math.round(share * 100));
  out.Max = '100';
  out.Thickness = Number(c.props.Height) >= 6 ? 'ProgressThickness.Large' : 'ProgressThickness.Medium';
  out.AccessibleLabel = '"Progress"';
  return { ...c, control: MODERN.progress, variant: undefined, props: out, children: [], hint: undefined };
}

/** The design's upload box becomes the Fluent attachments control (no classic one outside forms). */
function attachments(c: Control): Control {
  const out = keep(c.props, [...PLACE, 'Fill', 'BorderColor', 'BorderThickness', 'RadiusTopLeft', 'RadiusTopRight', 'RadiusBottomLeft', 'RadiusBottomRight']);
  // Studio checked: Font, DropZoneText, NoAttachmentsText and MaxAttachments exist; Text, Color and Size don't.
  if (c.hintText) out.DropZoneText = `"${c.hintText.replace(/\s+/g, " ").replace(/"/g, `""`)}"`;
  out.AccessibleLabel ??= '"Attachments"';
  out.Items = 'Table()';
  return { ...c, control: MODERN.attachments, variant: undefined, props: out, children: [], hint: undefined, hintText: undefined };
}

function spinner(c: Control): Control {
  const out = keep(c.props, PLACE);
  out.Label = '""';
  out.AccessibleLabel = '"Loading"';
  return { ...c, control: MODERN.spinner, props: out, hint: undefined };
}

const BY_TYPE: Record<string, (c: Control) => Control | null> = {
  'Classic/Button': button,
  'Classic/TextInput': input,
  'Classic/Toggle': toggle,
  'Classic/CheckBox': checkbox,
  'Classic/DropDown': dropdown,
  'Classic/DatePicker': datepicker,
  'Classic/ComboBox': combobox,
  'Classic/Radio': radio,
  'Classic/Slider': slider,
  Rating: rating,
};

/** "sldPriceSlider" -> "Price slider", "cmbAssigneeComboBox" -> "Assignee combo box". */
function spoken(name: string): string {
  const words = name.replace(/^[a-z]{2,4}(?=[A-Z])/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/"/g, '""');
}

/**
 * Classic Size is in points, modern Size in pixels. Fonts that aren't one of Power Apps' Font
 * values (a Figma font such as "Inter") are dropped so the Fluent theme font applies; a modern
 * control given an unknown font name falls back to a serif face.
 */
function fluentText(c: Control): Control {
  const p = c.props;
  // Modern controls are checked for AccessibleLabel (classic buttons were read by their Text).
  if (!p.AccessibleLabel || p.AccessibleLabel === '""') {
    const words = p.Text && p.Text !== '""' ? p.Text : p.Label && p.Label !== '""' ? p.Label : `"${spoken(c.name)}"`;
    p.AccessibleLabel = words;
  }
  const pt = Number(p.Size);
  if (p.Size != null && Number.isFinite(pt)) p.Size = String(Math.round((pt * 4) / 3));
  if (p.Font != null && !p.Font.startsWith('Font.')) delete p.Font;
  return c;
}

/** Rewrites classic input controls in a tree to modern ones (in place, returns the same array). */
export function modernize(controls: Control[]): Control[] {
  for (let i = 0; i < controls.length; i++) {
    const c = controls[i];
    // Edit and Display forms keep Studio's classic data cards.
    if (c.children.length && !/^(Form|FormViewer)@/.test(c.control)) modernize(c.children);
    const f = c.hint === 'progress' ? progress : c.hint === 'spinner' ? spinner : c.hint === 'attachments' ? attachments : BY_TYPE[c.control.split('@')[0]];
    const m = f?.(c);
    if (m) controls[i] = fluentText(m);
  }
  return controls;
}
