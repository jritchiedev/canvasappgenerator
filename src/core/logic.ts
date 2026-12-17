import { flowSteps, type FlowUse } from './flows';
// App logic from tags in Figma layer names: a message after a click, a "are you sure?" dialog
// before it, layers only some people see, and fields that must be filled in before a button
// works. The tags sit in square brackets after the layer's name, like `Delete [confirm: Delete
// this order?]`, and come off the name before anything else reads it, so control names and
// screen reader labels stay clean.
//
//   [notify: Saved]                  Notify("Saved", NotificationType.Success) after the click
//   [notify error: Could not save]   ... with NotificationType.Error (also success, warning, info)
//   [confirm: Delete this order?]    a dialog asks first; its confirm button runs the click
//   [role: Finance Admins]           visible only to members of that Microsoft 365 group
//                                    (by name, email or id; several with commas or |)
//   [required]                       the screen's submit buttons stay disabled until it is filled
//   [email] [number] [phone]         the text must look like one (red border when it does not)
//   [submit]                         this button waits for the screen's checked fields
//   [flow: Send approval]            the click runs a Power Automate flow (see flows.ts)

import type { IRNode } from './ir';

export type NotifyKind = 'success' | 'error' | 'warning' | 'info';

export interface FlowCall {
  /** The flow's display name as written in the tag. */
  name: string;
  /** Layer names the designer listed as inputs: `[flow: Send approval (Title, Amount)]`. */
  args: string[] | null;
}

export interface LogicTags {
  notify: { text: string; kind: NotifyKind }[];
  confirm: string | null;
  roles: string[];
  required: boolean;
  format: 'email' | 'number' | 'phone' | null;
  submit: boolean;
  flow: FlowCall | null;
}

const KEYS = 'notify(?:\\s+(?:success|error|warning|info))?|confirm|role|roles|flow|required|optional|email|number|phone|submit';
const TAG = new RegExp(`\\[\\s*(${KEYS})\\s*(?::\\s*([^\\]]*?))?\\s*\\]`, 'gi');

/** The logic tags in a layer name, and the name without them (null when there are none). */
export function parseLogicTags(name: string): { tags: LogicTags; name: string } | null {
  const tags: LogicTags = { notify: [], confirm: null, roles: [], required: false, format: null, submit: false, flow: null };
  let found = false;
  const clean = name.replace(TAG, (_m, rawKey: string, rawVal?: string) => {
    found = true;
    const key = rawKey.toLowerCase().replace(/\s+/g, ' ');
    const val = (rawVal ?? '').trim();
    if (key.startsWith('notify')) {
      if (val) tags.notify.push({ text: val, kind: (key.split(' ')[1] as NotifyKind) ?? 'success' });
    } else if (key === 'confirm') tags.confirm = val || 'Are you sure?';
    else if (key === 'role' || key === 'roles') tags.roles.push(...val.split(/[,|]/).map((s) => s.trim()).filter(Boolean));
    else if (key === 'required') tags.required = true;
    else if (key === 'email' || key === 'number' || key === 'phone') tags.format = key;
    else if (key === 'submit') tags.submit = true;
    else if (key === 'flow' && val) {
      const m = val.match(/^(.*?)\s*(?:\(([^)]*)\))?$/)!;
      tags.flow = { name: m[1].trim(), args: m[2] != null ? m[2].split(',').map((s) => s.trim()).filter(Boolean) : null };
    }
    return ' ';
  });
  if (!found) return null;
  return { tags, name: clean.replace(/\s{2,}/g, ' ').trim() };
}

/** Moves logic tags from layer names onto `node.logic`, for a tree and everything under it.
 *  Running it twice is harmless: the second time there are no tags left in the names. */
export function liftLogicTags(root: IRNode) {
  const walk = (n: IRNode) => {
    const p = parseLogicTags(n.name);
    if (p) {
      n.logic = mergeTags(n.logic, p.tags);
      n.name = p.name || n.name.replace(TAG, '').trim() || n.type.toLowerCase();
    }
    n.children.forEach(walk);
  };
  walk(root);
}

function mergeTags(a: LogicTags | undefined, b: LogicTags): LogicTags {
  if (!a) return b;
  return {
    notify: [...a.notify, ...b.notify],
    confirm: b.confirm ?? a.confirm,
    roles: [...a.roles, ...b.roles],
    required: a.required || b.required,
    format: b.format ?? a.format,
    submit: a.submit || b.submit,
    flow: b.flow ?? a.flow,
  };
}

const fxStr = (s: string) => `"${s.replace(/"/g, '""')}"`;

const NOTIFY_TYPE: Record<NotifyKind, string> = {
  success: 'NotificationType.Success',
  error: 'NotificationType.Error',
  warning: 'NotificationType.Warning',
  info: 'NotificationType.Information',
};

export function notifyFx(n: { text: string; kind: NotifyKind }): string {
  return `Notify(${fxStr(n.text)}, ${NOTIFY_TYPE[n.kind]})`;
}

// ----- roles -----

/** Named formula listing the signed-in user's Microsoft 365 groups (ones they belong to or own). */
export const MY_GROUPS = 'MyGroups';
export const GROUPS_CONNECTOR = 'Office 365 Groups';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Named formula name for a group: IsFinanceAdmins. */
export function roleFormulaName(group: string): string {
  const base = GUID.test(group) ? 'Group' + group.slice(0, 8) : group.includes('@') ? group.split('@')[0] : group;
  const words = base.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  let pascal = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('').slice(0, 40) || 'Role';
  if (/^[0-9]/.test(pascal)) pascal = '_' + pascal;
  return 'Is' + pascal;
}

/** `IsFinanceAdmins = ...;` for a group given by display name, email or id. */
export function roleFormula(group: string): string {
  const col = GUID.test(group) ? 'id' : group.includes('@') ? 'mail' : 'displayName';
  return `${roleFormulaName(group)} = !IsBlank(LookUp(${MY_GROUPS}, ${col} = ${fxStr(group)}));`;
}

/** App.Formulas text for the roles used in a design ('' when none). */
export function rolesFormulas(groups: Iterable<string>): string {
  const list = [...new Set(groups)].sort((a, b) => a.localeCompare(b));
  if (!list.length) return '';
  return (
    `// Roles: Microsoft 365 groups the signed-in user belongs to (needs the ${GROUPS_CONNECTOR} connector).\n` +
    `${MY_GROUPS} = Office365Groups.ListOwnedGroupsV3().value;\n` +
    list.map(roleFormula).join('\n') +
    '\n'
  );
}

/** Visible condition for a layer with roles: any of the groups. */
export function roleCondition(groups: string[]): string {
  return [...new Set(groups)].map(roleFormulaName).join(' || ');
}

// ----- validation -----

export type InputKind = 'input' | 'dropdown' | 'combobox' | 'checkbox' | 'toggle' | 'datepicker' | 'radio';

/** Power Fx for "this field has a value", per control kind, for classic and modern controls. */
export function filledFx(name: string, kind: InputKind, modern: boolean): string {
  switch (kind) {
    case 'input':
      return `!IsBlank(${name}.Text)`; // classic and modern text inputs both output Text
    case 'dropdown':
    case 'radio':
      return `!IsBlank(${name}.Selected)`;
    case 'combobox':
      return `!IsEmpty(${name}.SelectedItems)`;
    case 'checkbox':
    case 'toggle':
      return `${name}.${modern ? 'Checked' : 'Value'}`;
    case 'datepicker':
      return `!IsBlank(${name}.SelectedDate)`;
  }
}

const PHONE_RE = '^\\+?[0-9 ()./-]{7,20}$';

/** Power Fx for "this text looks like an email / number / phone number". */
export function formatFx(text: string, format: 'email' | 'number' | 'phone'): string {
  if (format === 'email') return `IsMatch(${text}, Match.Email)`;
  if (format === 'number') return `IsNumeric(${text})`;
  return `IsMatch(${text}, ${fxStr(PHONE_RE)})`;
}

/** The whole check for one field: filled in when required, the right shape when it has a format. */
export function fieldValidFx(name: string, kind: InputKind, modern: boolean, required: boolean, format: LogicTags['format']): string | null {
  const parts: string[] = [];
  const text = `${name}.Text`;
  if (format && kind === 'input') parts.push(required ? formatFx(text, format) : `(IsBlank(${text}) || ${formatFx(text, format)})`);
  if (required && !(format && kind === 'input')) parts.push(filledFx(name, kind, modern));
  return parts.length ? parts.join(' && ') : null;
}

/** Button words that submit what the screen asks for. */
export const SUBMIT_WORDS = /^\s*(save|submit|send|continue|next|sign ?in|log ?in|sign ?up|register|create|confirm|apply|book|request|place order|pay|finish|done|update|add)\b/i;

// ----- app level -----

/** Variable formulas plus the named formulas the screens' logic needs (roles), as one App.Formulas text. */
export function withLogicFormulas(formulas: string, results: { roles?: string[] }[]): string {
  const roles = rolesFormulas(results.flatMap((r) => r.roles ?? []));
  if (!roles) return formulas;
  return formulas.trim() ? formulas.replace(/\s+$/, '') + '\n\n' + roles : roles;
}

/** What the maker does once in Studio for the logic to work (add connectors). */
export function logicSteps(results: { roles?: string[]; flows?: FlowUse[] }[]): string[] {
  const roles = [...new Set(results.flatMap((r) => r.roles ?? []))];
  return [
    ...(roles.length
      ? [`Add the ${GROUPS_CONNECTOR} connector (Data > Add data > ${GROUPS_CONNECTOR}). Layers tagged [role: …] show only to members of ${roles.map((g) => `"${g}"`).join(', ')}; until it is added they stay hidden.`]
      : []),
    ...flowSteps(results),
  ];
}
