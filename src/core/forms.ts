// Forms that save: a screen whose fields are {Orders.Field} layers linked to a SharePoint list or
// Dataverse table, with a Save button, writes the fields back with Patch. The fields show the item
// being edited (a screen variable a gallery passes when it opens the screen), and a new item when
// there is none. The design keeps its own look, because the fields stay the controls it drew.

import { fieldColumn, listIdent, splitLookup, type SpLink } from './sharepoint';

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
