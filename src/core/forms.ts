// Forms that save: a screen whose fields are {Orders.Field} layers linked to a SharePoint list or
// Dataverse table, with a Save button, writes the fields back with Patch. The fields show the item
// being edited (a screen variable a gallery passes when it opens the screen), and a new item when
// there is none. The design keeps its own look, because the fields stay the controls it drew.

import { displayFx, fieldColumn, listIdent, listName, splitLookup, type SpLink } from './sharepoint';

export type FieldControl = 'input' | 'dropdown' | 'datepicker' | 'toggle' | 'checkbox';

const ident = (s: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`);
const fxStr = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** The screen variable holding the item a form edits: locOrdersItem. Blank means a new item. */
export function itemVar(source: string): string {
  const words = source.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  return `loc${words.map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Form'}Item`;
}

/** Button names that save, delete, cancel or start a new item. */
export const SAVE_RE = /\b(save|submit|update)\b/i;
export const DELETE_RE = /\b(delete|remove)\b/i;
export const CANCEL_RE = /\b(cancel|discard)\b/i;
export const NEW_RE = /\b(new|add|create)\b/i;

/** The column name a Patch record uses: the lookup column itself for "Primary Contact.Full Name". */
export function patchColumn(l: SpLink, field: string): string {
  const { column, type } = fieldColumn(l, field);
  return (l.kind ?? 'sharepoint') === 'dataverse' && (type === 'lookup' || type === 'person') ? splitLookup(column, '')[0] : column;
}

/** The value a field control gives for its column in a Patch, or null when the control can't hold
 *  that kind of column (a text box for a person, say). */
export function fieldValueFx(l: SpLink, field: string, control: FieldControl, name: string): string | null {
  const { type } = fieldColumn(l, field);
  const dv = (l.kind ?? 'sharepoint') === 'dataverse';
  switch (control) {
    case 'input':
      if (type === 'text' || type === 'note' || type === 'hyperlink') return `${name}.Text`;
      if (type === 'number' || type === 'currency') return `Value(${name}.Text)`;
      if (type === 'date' || type === 'datetime') return `DateValue(${name}.Text)`;
      if (type === 'boolean') return `${name}.Text = "Yes"`;
      if (type === 'choice' && !dv) return `{Value: ${name}.Text}`;
      return null;
    case 'dropdown': {
      const pick = `${name}.Selected`;
      if (type === 'choice') return dv ? `${pick}.Value` : pick;
      if (type === 'lookup' || type === 'person') return pick;
      if (type === 'text' || type === 'note') return `${pick}.Value`;
      return null;
    }
    case 'datepicker':
      return type === 'date' || type === 'datetime' ? `${name}.SelectedDate` : type === 'text' ? `Text(${name}.SelectedDate, DateTimeFormat.ShortDate)` : null;
    case 'toggle':
    case 'checkbox':
      return type === 'boolean' ? `${name}.Value` : null;
  }
}

/** What a field control starts with: the edited item's value. A dropdown matches it by its text. */
export function fieldDefaultFx(l: SpLink, field: string, control: FieldControl, record: string): { property: string; fx: string } | null {
  const { column, type } = fieldColumn(l, field);
  const dv = (l.kind ?? 'sharepoint') === 'dataverse';
  const raw = `${record}.${ident(column)}`;
  if (control === 'datepicker') return { property: 'DefaultDate', fx: type === 'date' || type === 'datetime' ? raw : `DateValue(${raw})` };
  if (control === 'toggle' || control === 'checkbox') return type === 'boolean' ? { property: 'Default', fx: raw } : null;
  if (control === 'dropdown') {
    if (type === 'choice') return { property: 'Default', fx: dv ? `Text(${raw})` : `${raw}.Value` };
    if (type === 'lookup' && !dv) return { property: 'Default', fx: `${raw}.Value` };
    if (type === 'text' || type === 'note') return { property: 'Default', fx: raw };
    return null;
  }
  return null;
}

/** Save: Patch the edited item (or a new one), keep the saved item, say whether it worked, and run
 *  the button's own click (a prototype link back, say) only when it did. */
export function saveFx(l: SpLink, v: string, values: Record<string, string>, then: string | null): string {
  const list = listIdent(l);
  const rec = Object.entries(values)
    .map(([col, fx]) => `${ident(col)}: ${fx}`)
    .join(', ');
  return [
    'IfError(',
    `    UpdateContext({${v}: Patch(${list}, If(IsBlank(${v}), Defaults(${list}), ${v}), {${rec}})}),`,
    `    Notify(${fxStr('Could not save: ')} & FirstError.Message, NotificationType.Error),`,
    // A click that already says something (a [notify] tag) replaces the default message.
    then?.includes('Notify(') ? `    ${then}` : `    Notify(${fxStr('Saved')}, NotificationType.Success)${then ? `; ${then}` : ''}`,
    ')',
  ].join('\n');
}

/** Delete: remove the edited item, clear the screen variable, then run the button's own click. */
export function deleteFx(l: SpLink, v: string, then: string | null): string {
  return [
    'IfError(',
    `    Remove(${listIdent(l)}, ${v}),`,
    `    Notify(${fxStr('Could not delete: ')} & FirstError.Message, NotificationType.Error),`,
    `    ${then?.includes('Notify(') ? '' : `Notify(${fxStr('Deleted')}, NotificationType.Success); `}UpdateContext({${v}: Blank()})${then ? `; ${then}` : ''}`,
    ')',
  ].join('\n');
}

/** Adds the item to a click's Navigate calls: Navigate(EditScreen, ScreenTransition.None, {locOrdersItem: ThisItem}). */
export function passItem(onSelect: string, v: string, value: string): string {
  return onSelect.replace(/Navigate\(\s*([^,()]+?)\s*,\s*(ScreenTransition\.\w+)\s*\)/g, `Navigate($1, $2, {${v}: ${value}})`);
}

// ----- Studio's own Edit and Display forms -----
// A frame named like "Order form {Orders}" becomes an Edit form (Form@2.4.4) and "Order details
// {Orders}" a Display form (FormViewer@2.3.4), with a data card for each {Orders.Field} layer in it.
// The cards copy what Studio writes when it adds a field in the form's Fields pane (read from Studio,
// December 2026), so they validate, show errors and save with SubmitForm. The design's own look of
// the fields is not kept: these are Studio's standard cards.

export const FORM_CONTROL = 'Form@2.4.4';
export const FORM_VIEWER = 'FormViewer@2.3.4';
export const DATA_CARD = 'TypedDataCard@1.0.8';

export type FormMode = 'edit' | 'display';

/** Edit or Display form, from a frame's name without its {Source} part; null when it is neither. */
export function formKind(cleanName: string): FormMode | null {
  const s = cleanName.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  if (/\b(display|view|read only|readonly)\s*form\b|\bdetails?\b/.test(s)) return 'display';
  if (/\b(edit\s*)?form\b/.test(s) || /^frm\b/.test(s)) return 'edit';
  return null;
}

/** SharePoint's internal name for a column created with this name: spaces and symbols become _xHHHH_. */
export function spInternalName(display: string): string {
  return display.replace(/[^A-Za-z0-9_]/g, (ch) => `_x${ch.charCodeAt(0).toString(16).padStart(4, '0')}_`);
}

/** The column's internal name, which a form card's DataField needs (a display name there shows the
 *  field but SubmitForm silently skips it). Taken from the link's "name", or guessed. */
export function internalName(l: SpLink, field: string): { name: string; guessed: boolean } {
  const f = l.fields?.[field] ?? Object.entries(l.fields ?? {}).find(([k]) => k.toLowerCase() === field.toLowerCase())?.[1];
  if (f?.name?.trim()) return { name: f.name.trim(), guessed: false };
  const dv = (l.kind ?? 'sharepoint') === 'dataverse';
  const col = patchColumn(l, field);
  if (dv) return { name: col.toLowerCase().replace(/[^a-z0-9_]/g, ''), guessed: true };
  if (/^title$/i.test(col)) return { name: 'Title', guessed: false };
  return { name: spInternalName(col), guessed: true };
}

/** Minimal control shape (the converter's Control) so this file stays free of the converter. */
export interface CardControl {
  name: string;
  control: string;
  variant?: string;
  metadataKey?: string;
  locked?: boolean;
  props: Record<string, string>;
  children: CardControl[];
}

export interface CardNames {
  card: string;
  key: string;
  value: string;
  error: string;
  star: string;
}

interface ValueSpec {
  variant: string;
  control: string;
  props: Record<string, string>;
  update: string;
  default?: string;
  maxLength?: boolean;
}

/** How an edit card shows and saves its column, or null for column types whose cards were not read
 *  from Studio yet (the maker adds those in the form's Fields pane). */
function editValue(l: SpLink, field: string, v: string, internal: string): ValueSpec | null {
  const { type } = fieldColumn(l, field);
  const col = patchColumn(l, field);
  const dv = (l.kind ?? 'sharepoint') === 'dataverse';
  const list = `[@${listIdent(l)}]`;
  const input = { DelayOutput: 'true', MaxLength: 'Parent.MaxLength', PaddingLeft: '5' };
  const combo = { DefaultSelectedItems: 'Parent.Default', IsSearchable: 'false', SelectMultiple: 'false' };
  switch (type) {
    case 'text':
    case 'hyperlink':
      return { variant: 'ClassicTextualEdit', control: 'Classic/TextInput@2.3.2', props: { Default: 'Parent.Default', ...input }, update: `${v}.Text`, maxLength: true };
    case 'note':
      return { variant: 'ClassicTextualMultilineEdit', control: 'Classic/TextInput@2.3.2', props: { Default: 'Parent.Default', ...input, Height: '80', Mode: 'TextMode.MultiLine' }, update: `${v}.Text`, maxLength: true };
    case 'number':
    case 'currency':
      return { variant: type === 'currency' && dv ? 'ClassicCurrencyEdit' : 'ClassicNumberEdit', control: 'Classic/TextInput@2.3.2', props: { Default: 'Parent.Default', DelayOutput: 'true', Format: 'TextFormat.Number', PaddingLeft: '5' }, update: `Value(${v}.Text)` };
    case 'date':
    case 'datetime':
      return { variant: 'ClassicDateEdit', control: 'Classic/DatePicker@2.6.0', props: { DefaultDate: 'Parent.Default' }, update: `${v}.SelectedDate` };
    case 'choice':
      if (dv) return { variant: 'ClassicComboBoxOptionSetSingleEdit', control: 'Classic/ComboBox@2.4.0', props: { ...combo, DefaultSelectedItems: '[Parent.Default]', Items: `Choices(${ident(`${col} (${listName(l)})`)})` }, update: `${v}.Selected.Value` };
      return { variant: 'ClassicComboBoxEdit', control: 'Classic/ComboBox@2.4.0', props: { ...combo, DisplayFields: '["Value"]', Items: `Choices(${list}.${ident(col)})`, SearchFields: '["Value"]' }, update: `${v}.Selected` };
    case 'boolean':
      if (dv) return { variant: 'ClassicComboBoxOptionSetSingleEdit', control: 'Classic/ComboBox@2.4.0', props: { ...combo, DefaultSelectedItems: '[Parent.Default]', Items: `Choices(${ident(`${col} (${listName(l)})`)})` }, update: `${v}.Selected.Value` };
      return null;
    case 'lookup':
    case 'person':
      if (dv) return { variant: 'ClassicComboBoxEdit', control: 'Classic/ComboBox@2.4.0', props: { DefaultSelectedItems: 'Parent.Default', Items: `Choices(${list}.${ident(internal)})`, SelectMultiple: 'false' }, update: `${v}.Selected` };
      return null;
  }
}

/** One data card, as Studio writes it. x and y are the card's column and row in the form. */
export function dataCard(l: SpLink, field: string, mode: FormMode, n: CardNames, pos: { x: number; y: number; width: number }): CardControl | null {
  const { column, type } = fieldColumn(l, field);
  const internal = internalName(l, field).name;
  const list = `[@${listIdent(l)}]`;
  const col = patchColumn(l, field);
  const key: CardControl = {
    name: n.key,
    control: 'Label@2.5.1',
    metadataKey: 'FieldName',
    props: { AutoHeight: 'true', Height: '34', Text: 'Parent.DisplayName', Width: 'Parent.Width - 60', Wrap: 'false', X: '30', Y: '10' },
    children: [],
  };
  const card = (variant: string, props: Record<string, string>, children: CardControl[]): CardControl => ({
    name: n.card,
    control: DATA_CARD,
    variant,
    locked: true,
    props: {
      DataField: fxStr(internal),
      DisplayName: `DataSourceInfo(${list}, DataSourceInfo.DisplayName, ${ident(internal)})`,
      Required: `DataSourceInfo(${list}, DataSourceInfo.Required, ${ident(internal)})`,
      Width: String(Math.round(pos.width)),
      X: String(pos.x),
      Y: String(pos.y),
      ...props,
    },
    children,
  });
  const below = `${n.key}.Y + ${n.key}.Height + 5`;
  if (mode === 'display') {
    const value: CardControl = {
      name: n.value,
      control: 'Label@2.5.1',
      metadataKey: 'FieldValue',
      props: { AutoHeight: 'true', DisplayMode: 'Parent.DisplayMode', Height: '27', PaddingBottom: '0', PaddingLeft: '0', PaddingRight: '0', PaddingTop: '0', Text: 'Parent.Default', Width: 'Parent.Width - 60', X: '30', Y: below },
      children: [],
    };
    // A display card shows text: choices, people and dates are written out the way lists show them.
    return card('ClassicTextualView', { Default: displayFx('ThisItem', column, type, l.kind) }, [key, value]);
  }
  const spec = editValue(l, field, n.value, internal);
  if (!spec) return null;
  const value: CardControl = {
    name: n.value,
    control: spec.control,
    metadataKey: 'FieldValue',
    props: {
      BorderColor: 'If(IsBlank(Parent.Error), Parent.BorderColor, Color.Red)',
      DisplayMode: 'Parent.DisplayMode',
      Tooltip: 'Parent.DisplayName',
      Width: 'Parent.Width - 60',
      X: '30',
      Y: below,
      ...spec.props,
    },
    children: [],
  };
  const error: CardControl = {
    name: n.error,
    control: 'Label@2.5.1',
    metadataKey: 'ErrorMessage',
    props: {
      AutoHeight: 'true', Color: 'RGBA(168, 0, 0, 1)', FontWeight: 'FontWeight.Semibold', Height: '10', Live: 'Live.Assertive',
      PaddingBottom: '0', PaddingLeft: '0', PaddingRight: '0', PaddingTop: '0', Size: '14', Text: 'Parent.Error',
      Visible: 'Parent.DisplayMode = DisplayMode.Edit', Width: 'Parent.Width - 60', X: '30', Y: `${n.value}.Y + ${n.value}.Height`,
    },
    children: [],
  };
  const star: CardControl = {
    name: n.star,
    control: 'Label@2.5.1',
    metadataKey: 'FieldRequired',
    props: { Align: 'Align.Center', Height: `${n.key}.Height`, Text: '"*"', Visible: 'And(Parent.Required, Parent.DisplayMode = DisplayMode.Edit)', Width: '30', Wrap: 'false', Y: `${n.key}.Y` },
    children: [],
  };
  return card(
    spec.variant,
    {
      Default: `ThisItem.${ident(col)}`,
      ...(spec.maxLength ? { MaxLength: `DataSourceInfo(${list}, DataSourceInfo.MaxLength, ${ident(internal)})` } : {}),
      Update: spec.update,
    },
    [key, value, error, star],
  );
}

/** Lays cards out the way the design placed the fields: columns from distinct left edges, rows
 *  from distinct tops (each within 24 px). Returns each field's column and row, and the columns. */
export function cardGrid(points: { x: number; y: number }[]): { cells: { x: number; y: number }[]; columns: number } {
  const cluster = (vals: number[]) => {
    const sorted = [...new Set(vals)].sort((a, b) => a - b);
    const starts: number[] = [];
    for (const v of sorted) if (!starts.length || v - starts[starts.length - 1] > 24) starts.push(v);
    return (v: number) => starts.filter((s) => s <= v + 24).length - 1;
  };
  const col = cluster(points.map((p) => p.x));
  const row = cluster(points.map((p) => p.y));
  const cells = points.map((p) => ({ x: Math.max(0, col(p.x)), y: Math.max(0, row(p.y)) }));
  const columns = Math.min(4, Math.max(1, ...cells.map((c) => c.x + 1)));
  return { cells: cells.map((c) => ({ x: Math.min(c.x, columns - 1), y: c.y })), columns };
}

/** What a form's OnSuccess runs after SubmitForm: keep the saved item, say so, then the Save
 *  button's own click (a link back, say). */
export function formSuccessFx(v: string, then: string | null): string {
  const keep = `UpdateContext({${v}: Self.LastSubmit})`;
  if (then?.includes('Notify(')) return `${keep}; ${then}`;
  return `${keep}; Notify(${fxStr('Saved')}, NotificationType.Success)${then ? `; ${then}` : ''}`;
}

export const FORM_FAILURE_FX = `Notify(${fxStr('Could not save: ')} & Self.Error, NotificationType.Error)`;
