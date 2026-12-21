import { deflateRawSync, inflateRawSync } from 'node:zlib';

const MAX_ZIP_ENTRIES = 100;
const MAX_UNCOMPRESSED_TOTAL = 15 * 1024 * 1024; // 15 MiB

// ──────────────────────────────────────────────────────────────
// CRC-32 (IEEE 802.3)
// ──────────────────────────────────────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = (CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// ──────────────────────────────────────────────────────────────
// Minimal ZIP Reader & Writer (stored = 0, deflate = 8)
// ──────────────────────────────────────────────────────────────
function unzipEntries(zipBuf: Buffer): Map<string, Buffer> {
  if (zipBuf.length < 22) {
    throw new Error('ملف Excel (.xlsx) غير صالح أو تالف');
  }

  // Locate End of Central Directory (0x06054b50) searching backwards
  const maxCommentSearch = Math.min(zipBuf.length, 22 + 65535);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= zipBuf.length - maxCommentSearch; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('تعذّر قراءة بنية ملف Excel (.xlsx) — تأكد أنه ملف .xlsx صالح');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`عدد الملفات الداخلية في Excel يتجاوز الحد المسموح (${MAX_ZIP_ENTRIES})`);
  }

  const entries = new Map<string, Buffer>();
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (pos + 46 > zipBuf.length || zipBuf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error('ملف Excel (.xlsx) يحتوي على فهرس مركزي غير صالح');
    }
    const method = zipBuf.readUInt16LE(pos + 10);
    const compressedSize = zipBuf.readUInt32LE(pos + 20);
    const uncompressedSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(pos + 42);

    const name = zipBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;

    if (localHeaderOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error('ملف Excel (.xlsx) يحتوي على ترويسة ملف غير صالحة');
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_TOTAL) {
      throw new Error('حجم ملف Excel بعد فك الضغط يتجاوز الحد المسموح (15MB)');
    }

    const lfhNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuf.length) {
      throw new Error('ملف Excel (.xlsx) غير مكتمل أو مقطوع');
    }

    const compressedData = zipBuf.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compressedData);
    } else if (method === 8) {
      data = inflateRawSync(compressedData, { maxOutputLength: MAX_UNCOMPRESSED_TOTAL });
    } else {
      throw new Error(`طريقة الضغط داخل Excel غير مدعومة (method=${method})`);
    }

    entries.set(name, data);
  }

  return entries;
}

function zipEntries(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const uncompressed = file.data;
    const compressed = deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0, 12); // mod date
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(uncompressed.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra len
    nameBuf.copy(lfh, 30);

    localParts.push(lfh, compressed);

    // Central Directory Header (46 bytes + name)
    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(8, 10); // deflate
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(uncompressed.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra
    cdh.writeUInt16LE(0, 32); // comment
    cdh.writeUInt16LE(0, 34); // disk start
    cdh.writeUInt16LE(0, 36); // internal attrs
    cdh.writeUInt32LE(0, 38); // external attrs
    cdh.writeUInt32LE(offset, 42); // relative offset of local header
    nameBuf.copy(cdh, 46);

    cdParts.push(cdh);
    offset += lfh.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // cd disk
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

// ──────────────────────────────────────────────────────────────
// XML & Cell Reference Helpers
// ──────────────────────────────────────────────────────────────
function decodeXmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent.startsWith('#x')) {
      const code = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _m;
    }
    if (ent.startsWith('#')) {
      const code = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _m;
    }
    return _m;
  });
}

function encodeXmlEntities(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, '').toUpperCase();
  if (!letters) return -1;
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function indexToColLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function extractTagText(xml: string): string {
  const parts: string[] = [];
  const tRegex = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let match: RegExpExecArray | null;
  while ((match = tRegex.exec(xml)) !== null) {
    parts.push(decodeXmlEntities(match[1] ?? ''));
  }
  return parts.join('');
}

function rowsMatrixToObjects(matrix: string[][]): Record<string, string>[] {
  const nonEmpty = matrix.filter((row) => row.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return [];

  const headerRow = nonEmpty[0]!.map((h) => h.replace(/^\uFEFF/, '').trim());
  const out: Record<string, string>[] = [];

  for (let r = 1; r < nonEmpty.length; r++) {
    const row = nonEmpty[r]!;
    const rec: Record<string, string> = {};
    let hasValue = false;
    for (let c = 0; c < headerRow.length; c++) {
      const header = headerRow[c];
      if (!header) continue;
      const val = (row[c] ?? '').trim();
      if (val !== '') hasValue = true;
      rec[header] = val;
    }
    if (hasValue) out.push(rec);
  }
  return out;
}

// ──────────────────────────────────────────────────────────────
// CSV Read / Write (RFC-4180)
// ──────────────────────────────────────────────────────────────
export function parseCsvText(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLineEnd = clean.search(/\r?\n/);
  const firstLine = firstLineEnd >= 0 ? clean.slice(0, firstLineEnd) : clean;
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else if (ch === '\n') {
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else {
      field += ch;
    }
  }

  currentRow.push(field);
  if (currentRow.some((c) => c !== '')) rows.push(currentRow);

  return rowsMatrixToObjects(rows);
}

export function buildCsvText(headers: string[], rows: string[][]): string {
  const esc = (v: string): string => {
    if (v.includes(',') || v.includes('"') || v.includes('\n') || v.includes('\r')) {
      return `"${v.replace(/"/g, '""')}"`;
    }
    return v;
  };
  const lines = [headers.map(esc).join(','), ...rows.map((r) => headers.map((_, i) => esc(r[i] ?? '')).join(','))];
  return '\uFEFF' + lines.join('\r\n');
}

// ──────────────────────────────────────────────────────────────
// XLSX Read / Write (OOXML)
// ──────────────────────────────────────────────────────────────
function parseSharedStrings(xml: string): string[] {
  const list: string[] = [];
  const siRegex = /<(?:\w+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    list.push(extractTagText(match[1] ?? ''));
  }
  return list;
}

function resolveFirstSheetPath(entries: Map<string, Buffer>): string {
  const wbXml = entries.get('xl/workbook.xml')?.toString('utf8');
  const relsXml = entries.get('xl/_rels/workbook.xml.rels')?.toString('utf8');

  if (wbXml && relsXml) {
    const sheetMatch = wbXml.match(/<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/);
    const rid = sheetMatch?.[1];
    if (rid) {
      const relRegex = /<(?:\w+:)?Relationship\b([^>]+?)\/?>/g;
      let relMatch: RegExpExecArray | null;
      while ((relMatch = relRegex.exec(relsXml)) !== null) {
        const attrs = relMatch[1] ?? '';
        const idMatch = attrs.match(/\bId="([^"]+)"/);
        if (idMatch?.[1] === rid) {
          const targetMatch = attrs.match(/\bTarget="([^"]+)"/);
          const rawTarget = targetMatch?.[1];
          if (rawTarget) {
            const normalized = rawTarget.replace(/^\/+/, '').replace(/^xl\//, '');
            const fullPath = `xl/${normalized}`;
            if (entries.has(fullPath)) return fullPath;
          }
        }
      }
    }
  }

  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) return key;
  }
  throw new Error('لم يتم العثور على ورقة عمل داخل ملف Excel (.xlsx)');
}

function getAttr(attrs: string, name: string): string | undefined {
  const match = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1];
}

export function parseXlsxBuffer(buf: Buffer): Record<string, string>[] {
  const entries = unzipEntries(buf);
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8');
  const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : [];
  const sheetPath = resolveFirstSheetPath(entries);
  const sheetXml = entries.get(sheetPath)?.toString('utf8') ?? '';

  const matrix: string[][] = [];
  const rowRegex = /<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1] ?? '';
    const cells: string[] = [];
    let fallbackCol = 0;

    const cellRegex = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const inner = cellMatch[2] ?? '';
      const ref = getAttr(attrs, 'r');
      const colType = getAttr(attrs, 't');
      const colIdx = ref ? colRefToIndex(ref) : fallbackCol;
      const targetIdx = colIdx >= 0 ? colIdx : fallbackCol;
      fallbackCol = targetIdx + 1;

      let value = '';
      if (colType === 's') {
        const vMatch = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/);
        const sIdx = vMatch?.[1] != null ? Number.parseInt(vMatch[1], 10) : -1;
        value = Number.isFinite(sIdx) && sIdx >= 0 ? (sharedStrings[sIdx] ?? '') : '';
      } else if (colType === 'inlineStr') {
        const isMatch = inner.match(/<(?:\w+:)?is(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?is>/);
        value = isMatch ? extractTagText(isMatch[1] ?? '') : extractTagText(inner);
      } else if (colType === 'b') {
        const vMatch = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/);
        value = vMatch?.[1] === '1' ? 'true' : vMatch?.[1] === '0' ? 'false' : '';
      } else {
        const vMatch = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/);
        value = vMatch?.[1] != null ? decodeXmlEntities(vMatch[1]) : '';
      }

      while (cells.length <= targetIdx) cells.push('');
      cells[targetIdx] = value;
    }

    if (cells.length > 0) matrix.push(cells);
  }

  return rowsMatrixToObjects(matrix);
}

export function buildXlsxBuffer(sheetName: string, headers: string[], rows: string[][]): Buffer {
  const safeSheetName = encodeXmlEntities(sheetName.slice(0, 31) || 'Questions');
  const allRows = [headers, ...rows];

  const rowsXml = allRows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = headers
        .map((_, cIdx) => {
          const val = row[cIdx] ?? '';
          const ref = `${indexToColLetter(cIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${encodeXmlEntities(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView rightToLeft="1" workbookViewId="0"/>
  </sheetViews>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  return zipEntries([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRelsXml, 'utf8') },
    { name: 'xl/workbook.xml', data: Buffer.from(workbookXml, 'utf8') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRelsXml, 'utf8') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(worksheetXml, 'utf8') }
  ]);
}
