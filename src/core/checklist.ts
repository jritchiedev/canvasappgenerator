// Data checklist: every control in the converted app that still needs a data formula, so the
// maker's remaining work is a list to tick off (DataChecklist.md).

import { CONTROL, type Control, type ScreenResult } from './convert';
import { addListSteps, type SpLinks } from './sharepoint';
import { logicSteps } from './logic';

export interface ChecklistItem {
  screen: string;
  control: string;
  /** Plain kind: Gallery, Text input, Button, … */
  kind: string;
  property: string;
  /** What to put there, in one sentence. */
  todo: string;
  /** Already has a working formula from the design (a navigation, say). */
  done: boolean;
  /** Inside a gallery: the formula runs per row and can use ThisItem. */
  inGallery?: string;
}

const KIND: Record<string, string> = {
  [CONTROL.gallery]: 'Gallery',
  [CONTROL.input]: 'Text input',
  [CONTROL.dropdown]: 'Dropdown',
  [CONTROL.datepicker]: 'Date picker',
  [CONTROL.checkbox]: 'Check box',
  [CONTROL.toggle]: 'Toggle',
  [CONTROL.button]: 'Button',
  [CONTROL.label]: 'Label',
};

/** Literal text that looks like sample data: amounts, counts, percentages, dates, times, lorem ipsum. */
const SAMPLE = [
  /^[-+]?[$€£¥]\s?\d[\d,.]*(\s?[kKmM])?$/, // $1,240.00
  /^[-+]?\d[\d,.]*\s?(%|[kKmM]|USD|EUR|GBP)?$/, // 1,240 / 12% / 3.4k
  /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/, // 12/31/2026
  /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(, \d{4})?$/i, // Dec 17, 2026
  /^\d{1,2}:\d{2}(\s?[ap]m)?$/i, // 9:30 AM
  /lorem ipsum/i,
];

/** The literal text of a Text formula ("Hello" & Char(10) & "x" counts as not literal). */
function literal(fx: string | undefined): string | null {
  if (!fx) return null;
  const m = fx.match(/^"((?:[^"]|"")*)"$/);
  return m ? m[1].replace(/""/g, '"').trim() : null;
}

function navTarget(onSelect: string): string | null {
  const m = onSelect.match(/^Navigate\((\w+)/);
  if (m) return `goes to ${m[1]}`;
  if (/^Back\(\)/.test(onSelect)) return 'goes back';
  if (/^Launch\(/.test(onSelect)) return 'opens a link';
  return null;
}

/** Items for every screen, in tree order. */
export function checklistItems(results: ScreenResult[]): ChecklistItem[] {
  const items: ChecklistItem[] = [];
  for (const r of results) {
    const screen = r.name;
    const visit = (c: Control, gallery: string | undefined, parent: Control | null) => {
      const add = (property: string, todo: string, done = false) =>
        items.push({ screen, control: c.name, kind: KIND[c.control] ?? c.control, property, todo, done, ...(gallery ? { inGallery: gallery } : {}) });
      const p = c.props;
      // Layers named {Source.Field} in Figma already say which data they show.
      const known = r.data?.find((d) => d.control === c.name && (d.source || d.field));
      if (known && c.control !== CONTROL.gallery) {
        add(known.property, known.todo, !!known.done);
        const inner = gallery;
        c.children.forEach((k) => visit(k, inner, c));
        return;
      }
      switch (c.control) {
        case CONTROL.gallery: {
          const cols = new Set<string>();
          const walk = (x: Control) => {
            for (const v of Object.values(x.props)) for (const m of v.matchAll(/ThisItem\.(\w+)/g)) cols.add(m[1]);
            x.children.forEach(walk);
          };
          c.children.forEach(walk);
          const list = [...cols];
          add(
            'Items',
            known?.source
              ? known.todo
              : list.length
              ? `Replace the sample Table with your data source. The rows read the columns ${list.join(', ')}: rename them in the labels (ThisItem.…) to match your columns.`
              : 'Replace the sample Table with your data source, then point the row controls at its columns with ThisItem.',
            !!known?.done,
          );
          break;
        }
        case CONTROL.input:
          add('Default', `Show the current value (for an edit screen, the record's field); read what was typed as ${c.name}.Text when you save.`);
          break;
        case CONTROL.dropdown:
          add('Items', 'Replace the sample choices with your list, e.g. Choices(Source.Column) or a column of a table.');
          break;
        case CONTROL.datepicker:
          add('DefaultDate', `Show the current date value (Today() or the record's field); read it as ${c.name}.SelectedDate when you save.`);
          break;
        case CONTROL.checkbox:
        case CONTROL.toggle:
          add('Default', `Show the current yes/no value; read it as ${c.name}.Value when you save.`);
          break;
        case CONTROL.button: {
          const on = p.OnSelect;
          const nav = on ? navTarget(on) : null;
          // A transparent click layer over a drawn button or card: name what it sits on.
          const overlay = p.Text === '""' || (p.Fill === 'RGBA(0, 0, 0, 0)' && p.Color === 'RGBA(0, 0, 0, 0)');
          const over = overlay && parent ? parent.children.find((s) => s !== c)?.name : null;
          const what = over ? ` (the click area over ${over})` : '';
          if (!on) add('OnSelect', `Say what the click does${what}: Patch or SubmitForm to save, Navigate to move, or Set/UpdateContext for state.`);
          else if (nav) add('OnSelect', `Already ${nav}${what}; add any save or data step before it.`, true);
          else add('OnSelect', `Already set from the design${what}; check it does what you want.`, true);
          break;
        }
        case CONTROL.label: {
          const t = literal(p.Text);
          if (t && SAMPLE.some((re) => re.test(t)))
            add('Text', `Shows the sample value "${t}" from the design; replace it with a formula on your data${gallery ? ' (ThisItem.…)' : ''}.`);
          break;
        }
      }
      const inner = c.control === CONTROL.gallery ? c.name : gallery;
      c.children.forEach((k) => visit(k, inner, c));
    };
    r.controls.forEach((c) => visit(c, undefined, null));
  }
  return items;
}

/** DataChecklist.md: what is left to wire up after opening the converted app. */
export function dataChecklist(results: ScreenResult[], appName = 'the app', links: SpLinks = []): string {
  const items = checklistItems(results);
  const open = items.filter((i) => !i.done).length;
  const lines = [
    `# Data checklist for ${appName}`,
    '',
    open
      ? `${open} control${open === 1 ? '' : 's'} still need${open === 1 ? 's' : ''} a data formula. Add your data sources first (Data > Add data), then work down the list. Ticked items already work from the Figma design.`
      : 'Nothing left to wire up: no galleries, inputs or buttons need a data formula.',
  ];
  const used = links.filter((l) => results.some((r) => r.data?.some((d) => d.linked && d.source?.toLowerCase() === l.source.toLowerCase())));
  if (used.length) lines.push('', used.some((l) => l.kind === 'dataverse') ? '## First: add your data sources' : '## First: add your SharePoint lists', '', ...addListSteps(used).map((t) => `- [ ] ${t}`));
  const logic = logicSteps(results);
  if (logic.length) lines.push('', '## Connectors and flows the app logic uses', '', ...logic.map((t) => `- [ ] ${t}`));
  for (const r of results) {
    const mine = items.filter((i) => i.screen === r.name);
    if (!mine.length) continue;
    lines.push('', `## ${r.name}`, '');
    for (const i of mine) {
      const where = i.inGallery ? `, in ${i.inGallery} (runs for each row)` : '';
      lines.push(`- [${i.done ? 'x' : ' '}] **${i.control}** (${i.kind}${where}) · ${i.property}: ${i.todo}`);
    }
  }
  return lines.join('\n') + '\n';
}
