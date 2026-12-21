/**
 * Reads a simple table from an Excel file (.xlsx), a CSV file, or text pasted from Excel, in the
 * browser, without a library: .xlsx is a zip of XML files, unpacked with DecompressionStream.
 * Only the first sheet's cell values are read; formulas read as their last saved value.
 */

export class SheetError extends Error {}

export async function readSheetFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls')) {
    throw new SheetError('קובץ אקסל ישן (xls). שמרו אותו כ־xlsx או כ־CSV ונסו שוב.');
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) return readXlsx(buf);
  return parseDelimited(decodeText(buf));
}

/** Text pasted from Excel arrives tab-separated, one row per line. */
export function readPasted(text: string): string[][] {
  return parseDelimited(text);
}

// ---------------------------------------------------------------------------
// Picking the name and phone columns.
// ---------------------------------------------------------------------------

export interface ListRow {
  name: string;
  phone: string;
}

const looksLikePhone = (v: string) => {
  const d = v.replace(/\D/g, '');
  return d.length >= 8 && d.length <= 13 && /^[\d\s+\-().]+$/.test(v.trim());
};

/**
 * Finds the name and phone columns: by their headers when the first row has them ("שם",
 * "טלפון", "נייד", "name", "phone"...), otherwise the column that looks most like phone numbers
 * and the first other column with text. "First name" and "last name" columns are joined.
 */
export function pickNameAndPhone(table: string[][]): ListRow[] {
  const rows = table.filter((r) => r.some((c) => c.trim() !== ''));
  if (rows.length === 0) return [];
  const width = Math.max(...rows.map((r) => r.length));
  const head = (rows[0] ?? []).map((c) => c.trim().toLowerCase());

  const find = (...words: string[]) => head.findIndex((h) => words.some((w) => h.includes(w)));
  let phoneCol = find('טלפון', 'נייד', 'פלאפון', 'סלולרי', 'phone', 'mobile', 'tel');
  const firstCol = find('שם פרטי', 'first');
  const lastCol = find('שם משפחה', 'משפחה', 'last');
  let nameCol = find('שם', 'name');
  const hasHeader = phoneCol >= 0 || nameCol >= 0;
  const body = hasHeader ? rows.slice(1) : rows;

  if (phoneCol < 0) {
    let best = -1;
    let bestScore = 0;
    for (let c = 0; c < width; c++) {
      const score = body.filter((r) => looksLikePhone(r[c] ?? '')).length;
      if (score > bestScore) [best, bestScore] = [c, score];
    }
    phoneCol = best;
  }
  if (phoneCol < 0) return [];
  if (nameCol < 0 || nameCol === phoneCol) {
    nameCol = -1;
    for (let c = 0; c < width && nameCol < 0; c++) {
      if (c !== phoneCol && body.some((r) => /\p{L}/u.test(r[c] ?? ''))) nameCol = c;
    }
  }

  return body
    .map((r) => {
      const joined =
        firstCol >= 0 && lastCol >= 0 && firstCol !== lastCol
          ? `${r[firstCol] ?? ''} ${r[lastCol] ?? ''}`
          : nameCol >= 0
            ? (r[nameCol] ?? '')
            : '';
      return {
        name: joined.replace(/\s+/g, ' ').trim().slice(0, 40),
        phone: (r[phoneCol] ?? '').trim(),
      };
    })
    .filter((r) => r.phone !== '' && r.name !== '');
}

// ---------------------------------------------------------------------------
// CSV / pasted text.
// ---------------------------------------------------------------------------

/** UTF-8 when it decodes cleanly, otherwise the Hebrew Windows code page Excel often uses. */
function decodeText(buf: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('\uFFFD')) return utf8.replace(/^\uFEFF/, '');
  return new TextDecoder('windows-1255').decode(buf);
}

function parseDelimited(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = firstLine.includes('\t')
    ? '\t'
    : firstLine.includes(';') && !firstLine.includes(',')
      ? ';'
      : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// ---------------------------------------------------------------------------
// .xlsx: a zip with xl/sharedStrings.xml and xl/worksheets/sheetN.xml.
// ---------------------------------------------------------------------------

async function readXlsx(buf: Uint8Array): Promise<string[][]> {
  const files = listZip(buf);
  const text = async (path: string) => {
    const f = files.get(path);
    return f ? new TextDecoder('utf-8').decode(await unzipEntry(buf, f)) : null;
  };

  const sheetPath = (await firstSheetPath(text)) ?? 'xl/worksheets/sheet1.xml';
  const sheetXml = await text(sheetPath);
  if (!sheetXml) throw new SheetError('לא נמצא גיליון בקובץ האקסל.');

  const shared: string[] = [];
  const sharedXml = await text('xl/sharedStrings.xml');
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml');
    for (const si of Array.from(doc.getElementsByTagName('si'))) {
      shared.push(
        Array.from(si.getElementsByTagName('t'))
          .map((t) => t.textContent ?? '')
          .join(''),
      );
    }
  }

  const doc = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const out: string[][] = [];
  for (const rowEl of Array.from(doc.getElementsByTagName('row'))) {
    const r = Number(rowEl.getAttribute('r') ?? out.length + 1) - 1;
    const row: string[] = [];
    for (const c of Array.from(rowEl.getElementsByTagName('c'))) {
      const col = colIndex(c.getAttribute('r') ?? '') ?? row.length;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let value: string;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr')
        value = Array.from(c.getElementsByTagName('t'))
          .map((t) => t.textContent ?? '')
          .join('');
      else value = numberText(v);
      while (row.length < col) row.push('');
      row[col] = value;
    }
    out[r] = row;
  }
  return Array.from(out, (r) => r ?? []);
}

/** Numbers stored as 5.01234567E8 or 501234567.0 read back as plain digits. */
function numberText(v: string): string {
  if (/^-?\d+(\.0+)?$/.test(v)) return v.replace(/\.0+$/, '');
  if (/^-?\d+(\.\d+)?E\+?\d+$/i.test(v)) {
    const n = Number(v);
    if (Number.isInteger(n)) return String(n);
  }
  return v;
}

function colIndex(ref: string): number | null {
  const m = /^([A-Z]+)/.exec(ref);
  if (!m) return null;
  let n = 0;
  for (const ch of m[1]!) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** The workbook's first sheet, following its relationship to the sheet's file. */
async function firstSheetPath(text: (p: string) => Promise<string | null>): Promise<string | null> {
  const wb = await text('xl/workbook.xml');
  const rels = await text('xl/_rels/workbook.xml.rels');
  if (!wb || !rels) return null;
  const wbDoc = new DOMParser().parseFromString(wb, 'application/xml');
  const sheet = wbDoc.getElementsByTagName('sheet')[0];
  const rid =
    sheet?.getAttribute('r:id') ??
    sheet?.getAttributeNS(
      'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
      'id',
    );
  if (!rid) return null;
  const relDoc = new DOMParser().parseFromString(rels, 'application/xml');
  const rel = Array.from(relDoc.getElementsByTagName('Relationship')).find(
    (r) => r.getAttribute('Id') === rid,
  );
  const target = rel?.getAttribute('Target');
  if (!target) return null;
  return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
}

interface ZipEntry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

function listZip(buf: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new SheetError('הקובץ אינו קובץ אקסל תקין.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    files.set(name, { method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function unzipEntry(buf: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const nameLen = view.getUint16(e.localOffset + 26, true);
  const extraLen = view.getUint16(e.localOffset + 28, true);
  const start = e.localOffset + 30 + nameLen + extraLen;
  const data = buf.slice(start, start + e.compressedSize);
  if (e.method === 0) return data;
  if (e.method !== 8) throw new SheetError('קובץ האקסל דחוס בשיטה שאינה נתמכת.');
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
