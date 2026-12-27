export interface CsvRow {
  /** Line in the file, for messages. */
  line: number;
  cells: string[];
}

export interface CsvTable {
  header: string[];
  rows: CsvRow[];
}

const DELIMITERS = [',', ';', '\t', '|'];

/** Reads CSV with quoted fields. The delimiter is the one that splits the first line most. */
export function parseCsv(input: string): CsvTable {
  let text = input.replace(/^\uFEFF/, '');
  let line = 1;
  // Excel's hint about the delimiter.
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) {
    text = text.slice(hint[0].length);
    line = 2;
  }
  const [first = ''] = text.split(/\r?\n/, 1);
  const unquoted = first.replace(/"[^"]*"/g, '');
  const count = (delimiter: string) => unquoted.split(delimiter).length;
  const delimiter = hint?.[1] ?? DELIMITERS.toSorted((a, b) => count(b) - count(a))[0];

  const rows: CsvRow[] = [];
  let row: CsvRow = { line, cells: [] };
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.cells.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.cells.some((value) => value !== '')) rows.push(row);
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\n') line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === delimiter) endCell();
    else if (char === '\n' || (char === '\r' && text[index + 1] !== '\n')) {
      endRow();
      row = { line, cells: [] };
    } else if (char !== '\r') cell += char;
  }
  endRow();
  const [header, ...body] = rows;
  return { header: header?.cells ?? [], rows: body };
}
