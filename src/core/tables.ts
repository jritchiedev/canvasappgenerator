// Tables read back from their drawing: a header row above three or more rows whose cells are text
// and line up under the header's titles. In modern mode these become a Data Grid
// (ModernDataGrid@1.8.0); classic apps keep the gallery, since Studio no longer offers a classic
// data table.

import type { IRNode } from './ir';

export interface TableCell {
  node: IRNode;
  /** Left edge in the row's own coordinates. */
  x: number;
}

export interface TableData {
  header: IRNode;
  rows: IRNode[];
  columns: { title: string; titleNode: IRNode; x: number; width: number; field: string }[];
  /** Cell text per row, in column order. */
  values: string[][];
  /** A text cell of the first row, for the grid's font. */
  sample: IRNode;
}

const NO_CELL = new Set(['VECTOR', 'ELLIPSE', 'STAR', 'POLYGON', 'BOOLEAN_OPERATION']);

/** Text leaves of a row with their x in the row, or null when the row holds anything but text,
 *  plain boxes and lines (pictures, icons, controls). */
function cells(row: IRNode): TableCell[] | null {
  const out: TableCell[] = [];
  let ok = true;
  const walk = (n: IRNode, dx: number) => {
    for (const c of n.children) {
      if (!c.visible) continue;
      if (c.fills.some((f) => f.kind === 'image') || NO_CELL.has(c.type)) ok = false;
      if (c.type === 'TEXT') {
        if (c.text?.characters.trim()) out.push({ node: c, x: dx + c.x });
      } else walk(c, dx + c.x);
    }
  };
  walk(row, 0);
  return ok ? out.sort((a, b) => a.x - b.x) : null;
}

const fieldOf = (title: string, used: Set<string>) => {
  let b = title.replace(/[^A-Za-z0-9]/g, '') || 'Column';
  if (/^[0-9]/.test(b)) b = 'F' + b;
  let name = b;
  for (let i = 2; used.has(name.toLowerCase()); i++) name = b + i;
  used.add(name.toLowerCase());
  return name;
};

/**
 * Reads `header` + `rows` (siblings in a vertical auto layout, header first) as a table. Each row
 * needs the same number of text cells (two or more) as the header, every cell starting inside its
 * header title's column, and nothing else but boxes and lines. `sameShape`: the header is drawn
 * like the rows (same frame structure).
 */
export function readTable(header: IRNode | undefined, rows: IRNode[], sameShape = false): TableData | null {
  if (!header || rows.length < 3) return null;
  const head = cells(header);
  if (!head || head.length < 2) return null;
  const body = rows.map(cells);
  if (body.some((r) => !r || r.length !== head.length)) return null;
  // Each cell starts inside its header title's column (a status pill or a right-aligned amount may
  // not start exactly under the title).
  const tol = 8;
  for (let r = 0; r < rows.length; r++)
    for (let i = 0; i < head.length; i++) {
      const x = rows[r].x + body[r]![i].x - header.x;
      const end = i + 1 < head.length ? head[i + 1].x : header.width;
      if (x < head[i].x - tol || x >= end - tol) return null;
    }
  const used = new Set<string>();
  const columns = head.map((h, i) => {
    const next = i + 1 < head.length ? head[i + 1].x : header.width;
    const title = h.node.text!.characters.trim();
    return { title, titleNode: h.node, x: h.x, width: Math.max(40, next - (i === 0 ? 0 : h.x)), field: fieldOf(title, used) };
  });
  // The header looks different from the rows: bolder, another colour, case or background.
  // A header drawn like the rows (one of the repeated frames) must differ in its text, since rows
  // themselves often alternate backgrounds.
  const look = (r: IRNode, c: TableCell) => {
    const st = c.node.text!.style;
    const fill = r.fills.find((f) => f.kind === 'solid');
    return JSON.stringify([st.fontWeight, st.color, st.textCase, !sameShape && fill && fill.kind === 'solid' ? fill.color : null]);
  };
  if (look(header, head[0]) === look(rows[0], body[0]![0])) return null;
  const values = body.map((r) => r!.map((c) => c.node.text!.characters.trim()));
  // A "header" that reads like another row is not a header.
  if (values.some((v) => v.every((s, i) => s === columns[i].title))) return null;
  return { header, rows, columns, values, sample: body[0]![0].node };
}
