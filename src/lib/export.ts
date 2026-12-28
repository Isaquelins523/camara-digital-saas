import zlib from "node:zlib";

export type ExportFormat = "csv" | "xlsx" | "json" | "pdf";

export interface ExportColumn {
  key: string;
  header: string;
  width?: number;
}

export interface ExportDatasetInput {
  format: ExportFormat;
  title: string;
  chamberName: string;
  updatedAtLabel: string;
  columns: ExportColumn[];
  rows: Array<Record<string, unknown>>;
  filtersSummary?: string;
}

export interface ExportDatasetResult {
  buffer: Buffer;
  contentType: string;
  extension: ExportFormat;
}

export interface ParsedSpreadsheetResult {
  headers: string[];
  rows: Array<Record<string, string>>;
}

function stringifyCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const asObj = value as { toString?: () => string };
    if (typeof asObj.toString === "function" && asObj.toString !== Object.prototype.toString) {
      return asObj.toString();
    }
    return JSON.stringify(value);
  }
  return String(value);
}

// ============================================================================
// CSV (UTF-8 BOM + ponto e vírgula)
// ============================================================================

export function escapeCsvCell(raw: string): string {
  const hasFormulaTrigger =
    /^[=+\-@\t\r]/.test(raw) || /^[=+\-@\t\r]/.test(raw.trimStart());
  const isPureNegativeNumber =
    !/^[ \t\r]*[\t\r]/.test(raw) && /^-\d+(?:\.\d+)?$/.test(raw.trim());

  const safe = hasFormulaTrigger && !isPureNegativeNumber ? `'${raw}` : raw;

  if (/[;"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildCsvBuffer(input: ExportDatasetInput): Buffer {
  const lines: string[] = [];
  lines.push(input.columns.map((c) => escapeCsvCell(c.header)).join(";"));
  for (const row of input.rows) {
    lines.push(
      input.columns.map((c) => escapeCsvCell(stringifyCell(row[c.key]))).join(";")
    );
  }
  return Buffer.from(`\uFEFF${lines.join("\r\n")}`, "utf8");
}

// ============================================================================
// JSON (Dados Abertos estruturados)
// ============================================================================

function buildJsonBuffer(input: ExportDatasetInput): Buffer {
  const payload = {
    chamber: input.chamberName,
    title: input.title,
    lastRealUpdatedAt: input.updatedAtLabel,
    filters: input.filtersSummary ?? null,
    exportedAt: new Date().toISOString(),
    count: input.rows.length,
    columns: input.columns.map((c) => ({ key: c.key, header: c.header })),
    data: input.rows,
  };
  return Buffer.from(JSON.stringify(payload, null, 2), "utf8");
}

// ============================================================================
// ZIP (CRC32 + Deflate via node:zlib) para OOXML .xlsx (Writer + Reader)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  data: Buffer;
}

function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawData = entry.data;
    const compressed = zlib.deflateRawSync(rawData);
    const crc = crc32(rawData);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(8, 8); // Compression method: deflate
    localHeader.writeUInt16LE(0, 10); // Mod time
    localHeader.writeUInt16LE(0x5421, 12); // Mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra length

    localChunks.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    centralHeader.writeUInt16LE(20, 4); // Version made by
    centralHeader.writeUInt16LE(20, 6); // Version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(8, 10); // Deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra
    centralHeader.writeUInt16LE(0, 32); // Comment
    centralHeader.writeUInt16LE(0, 34); // Disk start
    centralHeader.writeUInt16LE(0, 36); // Internal attrs
    centralHeader.writeUInt32LE(0, 38); // External attrs
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  const result = new Map<string, Buffer>();

  // Localiza EOCD (0x06054b50) buscando do fim para o início
  let eocdOffset = -1;
  const minSearch = Math.max(0, buffer.length - 65558);
  for (let i = buffer.length - 22; i >= minSearch; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset !== -1) {
    const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    let cursor = cdOffset;

    for (let idx = 0; idx < totalEntries && cursor + 46 <= buffer.length; idx++) {
      if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;
      const method = buffer.readUInt16LE(cursor + 10);
      const compressedSize = buffer.readUInt32LE(cursor + 20);
      const nameLen = buffer.readUInt16LE(cursor + 28);
      const extraLen = buffer.readUInt16LE(cursor + 30);
      const commentLen = buffer.readUInt16LE(cursor + 32);
      const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
      const entryName = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLen);

      if (localHeaderOffset + 30 <= buffer.length && buffer.readUInt32LE(localHeaderOffset) === 0x04034b50) {
        const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
        const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

        if (method === 0) {
          result.set(entryName, Buffer.from(compressedData));
        } else if (method === 8) {
          result.set(entryName, zlib.inflateRawSync(compressedData));
        }
      }

      cursor += 46 + nameLen + extraLen + commentLen;
    }

    if (result.size > 0) return result;
  }

  // Fallback para ZIPs sem EOCD padrão: leitura sequencial de headers locais
  let cursor = 0;
  while (cursor + 30 <= buffer.length && buffer.readUInt32LE(cursor) === 0x04034b50) {
    const method = buffer.readUInt16LE(cursor + 8);
    const compressedSize = buffer.readUInt32LE(cursor + 18);
    const nameLen = buffer.readUInt16LE(cursor + 26);
    const extraLen = buffer.readUInt16LE(cursor + 28);
    const entryName = buffer.toString("utf8", cursor + 30, cursor + 30 + nameLen);
    const dataStart = cursor + 30 + nameLen + extraLen;
    const compressedData = buffer.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      result.set(entryName, Buffer.from(compressedData));
    } else if (method === 8) {
      result.set(entryName, zlib.inflateRawSync(compressedData));
    }
    cursor = dataStart + compressedSize;
  }

  return result;
}

// ============================================================================
// OOXML (.xlsx) Writer
// ============================================================================

function escapeXml(raw: string): string {
  // Remove caracteres de controle XML 1.0 inválidos preservando \t, \n, \r
  const sanitized = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  return sanitized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function indexToExcelCol(colIndex: number): string {
  let n = colIndex + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function excelColToIndex(colLetters: string): number {
  let idx = 0;
  const upper = colLetters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function buildXlsxBuffer(input: ExportDatasetInput): Buffer {
  const sharedStrings: string[] = [];
  const sharedStringIndex = new Map<string, number>();

  function internString(str: string): number {
    const existing = sharedStringIndex.get(str);
    if (existing !== undefined) return existing;
    const idx = sharedStrings.length;
    sharedStrings.push(str);
    sharedStringIndex.set(str, idx);
    return idx;
  }

  // Sheet 1: Dados (linha 1 = cabeçalhos; linhas 2..N+1 = registros)
  const colDefsXml = input.columns
    .map((col, idx) => {
      const width = col.width ?? Math.min(48, Math.max(14, col.header.length + 4));
      return `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");

  const sheet1Rows: string[] = [];
  const headerCells = input.columns
    .map((col, colIdx) => {
      const ref = `${indexToExcelCol(colIdx)}1`;
      const sIdx = internString(col.header);
      return `<c r="${ref}" t="s" s="1"><v>${sIdx}</v></c>`;
    })
    .join("");
  sheet1Rows.push(`<row r="1">${headerCells}</row>`);

  input.rows.forEach((row, rIdx) => {
    const rowNum = rIdx + 2;
    const cellsXml = input.columns
      .map((col, colIdx) => {
        const ref = `${indexToExcelCol(colIdx)}${rowNum}`;
        const raw = row[col.key];
        if (typeof raw === "number" && Number.isFinite(raw)) {
          return `<c r="${ref}" t="n"><v>${raw}</v></c>`;
        }
        const str = stringifyCell(raw);
        const sIdx = internString(str);
        return `<c r="${ref}" t="s"><v>${sIdx}</v></c>`;
      })
      .join("");
    sheet1Rows.push(`<row r="${rowNum}">${cellsXml}</row>`);
  });

  const lastColLetter = indexToExcelCol(Math.max(0, input.columns.length - 1));
  const lastRowNum = Math.max(1, input.rows.length + 1);
  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastColLetter}${lastRowNum}"/>
  <sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${colDefsXml}</cols>
  <sheetData>${sheet1Rows.join("")}</sheetData>
</worksheet>`;

  // Sheet 2: Metadados (Câmara, Título, Atualização Real, Filtros)
  const metaPairs: Array<[string, string]> = [
    ["Campo", "Valor"],
    ["Câmara Municipal", input.chamberName],
    ["Relatório / Conjunto", input.title],
    ["Última Atualização Real", input.updatedAtLabel],
    ["Filtros Ativos", input.filtersSummary || "Nenhum filtro aplicado"],
    ["Total de Registros", String(input.rows.length)],
    ["Exportado em", new Date().toISOString()],
  ];
  const sheet2Rows = metaPairs
    .map(([k, v], idx) => {
      const rNum = idx + 1;
      const style = idx === 0 ? ' s="1"' : "";
      const kIdx = internString(k);
      const vIdx = internString(v);
      return `<row r="${rNum}"><c r="A${rNum}" t="s"${style}><v>${kIdx}</v></c><c r="B${rNum}" t="s"${style}><v>${vIdx}</v></c></row>`;
    })
    .join("");

  const sheet2Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="2" width="68" customWidth="1"/></cols>
  <sheetData>${sheet2Rows}</sheetData>
</worksheet>`;

  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
${sharedStrings
  .map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`)
  .join("")}
</sst>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Dados" sheetId="1" r:id="rId1"/>
    <sheet name="Metadados" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F2A4A"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  return buildZipBuffer([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRelsXml, "utf8") },
    { name: "xl/styles.xml", data: Buffer.from(stylesXml, "utf8") },
    { name: "xl/sharedStrings.xml", data: Buffer.from(sharedStringsXml, "utf8") },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from(sheet1Xml, "utf8") },
    { name: "xl/worksheets/sheet2.xml", data: Buffer.from(sheet2Xml, "utf8") },
  ]);
}

// ============================================================================
// PDF 1.4 Pesquisável (Helvetica / WinAnsiEncoding, Tabela Paginada, xref válido)
// ============================================================================

const WINANSI_SPECIAL: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85, // …
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

function toWinAnsiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0x3f;
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code);
    } else if (code >= 0xa0 && code <= 0xff) {
      bytes.push(code);
    } else if (code in WINANSI_SPECIAL) {
      bytes.push(WINANSI_SPECIAL[code]);
    } else if (code === 0x09 || code === 0x0a || code === 0x0d) {
      bytes.push(0x20);
    } else {
      bytes.push(0x3f); // '?'
    }
  }
  return bytes;
}

function encodePdfLiteral(text: string): string {
  const bytes = toWinAnsiBytes(text);
  let out = "(";
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += `\\${String.fromCharCode(b)}`;
    } else if (b >= 0x80) {
      out += `\\${b.toString(8).padStart(3, "0")}`;
    } else {
      out += String.fromCharCode(b);
    }
  }
  out += ")";
  return out;
}

function wrapTextToLines(text: string, maxChars: number, maxLines: number): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [""];
  const safeMax = Math.max(4, maxChars);
  const words = normalized.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > safeMax) {
      if (current) {
        lines.push(current);
        current = "";
        if (lines.length >= maxLines) break;
      }
      let remaining = word;
      while (remaining.length > safeMax && lines.length < maxLines) {
        lines.push(remaining.slice(0, safeMax));
        remaining = remaining.slice(safeMax);
      }
      current = remaining;
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= safeMax) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines) {
    const joinedLength = lines.join(" ").length;
    if (joinedLength < normalized.length && lines[maxLines - 1].length >= 3) {
      lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, safeMax - 3)}...`;
    }
  }

  return lines.length > 0 ? lines : [""];
}

function buildPdfBuffer(input: ExportDatasetInput): Buffer {
  // Paisagem A4: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 30;
  const usableWidth = pageWidth - margin * 2;

  const cols = input.columns.length > 0 ? input.columns : [{ key: "info", header: "Informação" }];
  const requestedWeights = cols.map((c) => c.width ?? Math.max(12, Math.min(36, c.header.length + 4)));
  const totalWeight = requestedWeights.reduce((acc, w) => acc + w, 0) || 1;
  const colWidths = requestedWeights.map((w) => (w / totalWeight) * usableWidth);

  const headerBandTop = pageHeight - margin;
  const tableTopY = pageHeight - 118;
  const footerLimitY = margin + 20;
  const tableHeaderHeight = 24;
  const lineLeading = 10;

  interface PageRowLayout {
    cells: string[][];
    height: number;
  }

  const rowLayouts: PageRowLayout[] = input.rows.map((row) => {
    const cells = cols.map((col, idx) => {
      const approxMaxChars = Math.floor((colWidths[idx] - 8) / 4.3);
      return wrapTextToLines(stringifyCell(row[col.key]), approxMaxChars, 3);
    });
    const maxLines = Math.max(1, ...cells.map((c) => c.length));
    return {
      cells,
      height: Math.max(20, maxLines * lineLeading + 8),
    };
  });

  // Pagina linhas conforme altura disponível
  const pagesRows: PageRowLayout[][] = [];
  let currentBatch: PageRowLayout[] = [];
  let cursorY = tableTopY - tableHeaderHeight;

  for (const layout of rowLayouts) {
    if (cursorY - layout.height < footerLimitY && currentBatch.length > 0) {
      pagesRows.push(currentBatch);
      currentBatch = [];
      cursorY = tableTopY - tableHeaderHeight;
    }
    currentBatch.push(layout);
    cursorY -= layout.height;
  }
  pagesRows.push(currentBatch); // Pelo menos 1 página mesmo quando vazio

  const totalPages = pagesRows.length;
  const pageStreams: string[] = pagesRows.map((batch, pageIndex) => {
    const ops: string[] = [];

    // Cabeçalho institucional
    ops.push("0.059 0.165 0.290 rg"); // #0f2a4a
    ops.push(`${margin} ${headerBandTop - 44} ${usableWidth} 44 re f`);

    ops.push("1 1 1 rg");
    ops.push(`BT /F2 12 Tf ${margin + 12} ${headerBandTop - 19} Td ${encodePdfLiteral(input.chamberName)} Tj ET`);
    ops.push(`BT /F1 10 Tf ${margin + 12} ${headerBandTop - 35} Td ${encodePdfLiteral(input.title)} Tj ET`);

    // Metadados (Atualização real e filtros)
    ops.push("0.15 0.18 0.22 rg");
    ops.push(
      `BT /F2 8 Tf ${margin} ${headerBandTop - 60} Td ${encodePdfLiteral(
        `Atualização real: ${input.updatedAtLabel}`
      )} Tj ET`
    );
    ops.push(
      `BT /F1 8 Tf ${margin} ${headerBandTop - 72} Td ${encodePdfLiteral(
        `Filtros: ${input.filtersSummary || "Todos os registros"}`
      )} Tj ET`
    );
    ops.push(
      `BT /F1 8 Tf ${pageWidth - margin - 95} ${headerBandTop - 60} Td ${encodePdfLiteral(
        `Página ${pageIndex + 1} de ${totalPages}`
      )} Tj ET`
    );

    // Cabeçalho da tabela
    ops.push("0.886 0.910 0.941 rg"); // #e2e8f0
    ops.push(`${margin} ${tableTopY - tableHeaderHeight} ${usableWidth} ${tableHeaderHeight} re f`);
    ops.push("0.75 0.79 0.84 RG 0.5 w");
    ops.push(`${margin} ${tableTopY - tableHeaderHeight} ${usableWidth} ${tableHeaderHeight} re S`);

    let colX = margin;
    ops.push("0.06 0.12 0.20 rg");
    cols.forEach((col, idx) => {
      const w = colWidths[idx];
      const maxHeaderChars = Math.floor((w - 8) / 4.8);
      const headerLine = wrapTextToLines(col.header, maxHeaderChars, 1)[0];
      ops.push(
        `BT /F2 8.5 Tf ${colX + 4} ${tableTopY - 15} Td ${encodePdfLiteral(headerLine)} Tj ET`
      );
      colX += w;
    });

    // Linhas de dados
    let y = tableTopY - tableHeaderHeight;
    if (batch.length === 0) {
      ops.push("0.35 0.40 0.46 rg");
      ops.push(
        `BT /F1 9 Tf ${margin + 8} ${y - 18} Td ${encodePdfLiteral(
          "Nenhum registro encontrado para os filtros selecionados."
        )} Tj ET`
      );
    } else {
      batch.forEach((rowLayout, rIdx) => {
        const rowBottom = y - rowLayout.height;
        if (rIdx % 2 === 1) {
          ops.push("0.972 0.980 0.988 rg"); // #f8fafc
          ops.push(`${margin} ${rowBottom} ${usableWidth} ${rowLayout.height} re f`);
        }
        ops.push("0.84 0.87 0.91 RG 0.4 w");
        ops.push(`${margin} ${rowBottom} ${usableWidth} ${rowLayout.height} re S`);

        let x = margin;
        ops.push("0.08 0.10 0.14 rg");
        rowLayout.cells.forEach((lines, cIdx) => {
          lines.forEach((line, lIdx) => {
            const textY = y - 12 - lIdx * lineLeading;
            ops.push(
              `BT /F1 8 Tf ${x + 4} ${textY.toFixed(2)} Td ${encodePdfLiteral(line)} Tj ET`
            );
          });
          x += colWidths[cIdx];
        });

        y = rowBottom;
      });
    }

    // Rodapé institucional
    ops.push("0.40 0.45 0.52 rg");
    ops.push(
      `BT /F1 7.5 Tf ${margin} ${margin - 4} Td ${encodePdfLiteral(
        `Portal da Transparência — Dados Abertos PNTP 2026 • Total de registros: ${input.rows.length}`
      )} Tj ET`
    );

    return ops.join("\n");
  });

  // Montagem dos objetos PDF com tabela xref exata
  const objects: string[] = [];
  const pageObjNumbers: number[] = [];
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica, Obj 4: Helvetica-Bold
  const firstPageObj = 5;
  for (let i = 0; i < pageStreams.length; i++) {
    pageObjNumbers.push(firstPageObj + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNumbers
      .map((n) => `${n} 0 R`)
      .join(" ")}] /Count ${pageObjNumbers.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
  );

  pageStreams.forEach((stream, i) => {
    const pageObjNum = firstPageObj + i * 2;
    const contentObjNum = pageObjNum + 1;
    const streamLen = Buffer.byteLength(stream, "latin1");

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const chunks: Buffer[] = [];
  const header = Buffer.from("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n", "latin1");
  chunks.push(header);
  let byteOffset = header.length;

  const xrefOffsets: number[] = [0];
  for (const objStr of objects) {
    xrefOffsets.push(byteOffset);
    const objBuf = Buffer.from(objStr, "latin1");
    chunks.push(objBuf);
    byteOffset += objBuf.length;
  }

  const startXref = byteOffset;
  const xrefLines = [`xref\n0 ${xrefOffsets.length}\n`, `0000000000 65535 f \n`];
  for (let i = 1; i < xrefOffsets.length; i++) {
    xrefLines.push(`${String(xrefOffsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${xrefOffsets.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

  chunks.push(Buffer.from(xrefLines.join("") + trailer, "latin1"));
  return Buffer.concat(chunks);
}

// ============================================================================
// API PÚBLICA: exportDataset
// ============================================================================

export function exportDataset(input: ExportDatasetInput): ExportDatasetResult {
  switch (input.format) {
    case "csv":
      return {
        buffer: buildCsvBuffer(input),
        contentType: "text/csv; charset=utf-8",
        extension: "csv",
      };
    case "xlsx":
      return {
        buffer: buildXlsxBuffer(input),
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extension: "xlsx",
      };
    case "json":
      return {
        buffer: buildJsonBuffer(input),
        contentType: "application/json; charset=utf-8",
        extension: "json",
      };
    case "pdf":
      return {
        buffer: buildPdfBuffer(input),
        contentType: "application/pdf",
        extension: "pdf",
      };
  }
}

// ============================================================================
// PARSER DE PLANILHAS (CSV & XLSX via node:zlib)
// ============================================================================

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseSharedStringsXml(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1].replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, "");
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let text = "";
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      text += decodeXmlEntities(tMatch[1]);
    }
    strings.push(text);
  }
  return strings;
}

function extractAttr(attrs: string, name: string): string | null {
  const regex = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = attrs.match(regex);
  if (!match) return null;
  return match[1] ?? match[2] ?? null;
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowBody = rowMatch[1];
    const rowCells: string[] = [];
    let nextImplicitCol = 0;

    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1];
      const cellInner = cellMatch[2] ?? "";
      const refAttr = extractAttr(attrs, "r");
      const typeAttr = extractAttr(attrs, "t");

      let colIdx = nextImplicitCol;
      if (refAttr) {
        const colMatch = refAttr.match(/^([A-Za-z]+)\d+$/);
        if (colMatch) {
          colIdx = excelColToIndex(colMatch[1]);
        }
      }
      nextImplicitCol = colIdx + 1;

      let value = "";
      if (typeAttr === "inlineStr") {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(cellInner)) !== null) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = cellInner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        if (typeAttr === "s") {
          const sIdx = Number(rawV);
          value = Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length
            ? sharedStrings[sIdx]
            : "";
        } else if (typeAttr === "b") {
          value = rawV === "1" ? "TRUE" : "FALSE";
        } else {
          value = rawV;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push("");
      }
      rowCells[colIdx] = value;
    }

    if (rowCells.some((c) => c.trim().length > 0)) {
      matrix.push(rowCells);
    }
  }

  return matrix;
}

function matrixToParsedResult(matrix: string[][]): ParsedSpreadsheetResult {
  if (matrix.length === 0) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = matrix[0];
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h, idx) => {
    const base = h.trim() || `Coluna_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r++) {
    const rowArr = matrix[r];
    if (!rowArr.some((cell) => cell.trim().length > 0)) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (rowArr[c] ?? "").trim();
    }
    rows.push(obj);
  }

  return { headers, rows };
}

function detectCsvDelimiter(text: string): string {
  const firstLineEnd = text.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? text : text.slice(0, firstLineEnd);
  let semicolons = 0;
  let commas = 0;
  let inQuotes = false;

  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ";") semicolons++;
      else if (ch === ",") commas++;
    }
  }
  return semicolons >= commas ? ";" : ",";
}

function parseCsvText(rawText: string): ParsedSpreadsheetResult {
  const text = rawText.replace(/^\uFEFF/, "");
  if (!text.trim()) {
    return { headers: [], rows: [] };
  }

  const delimiter = detectCsvDelimiter(text);
  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      currentRow.push(currentCell);
      if (currentRow.some((c) => c.trim().length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else if (ch === "\n") {
      currentRow.push(currentCell);
      if (currentRow.some((c) => c.trim().length > 0)) {
        matrix.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell);
  if (currentRow.some((c) => c.trim().length > 0)) {
    matrix.push(currentRow);
  }

  return matrixToParsedResult(matrix);
}

function resolveFirstSheetPath(entries: Map<string, Buffer>): string | null {
  const workbookBuf = entries.get("xl/workbook.xml");
  const relsBuf = entries.get("xl/_rels/workbook.xml.rels");
  if (workbookBuf && relsBuf) {
    const workbookXml = workbookBuf.toString("utf8");
    const relsXml = relsBuf.toString("utf8");
    const firstSheetMatch = workbookXml.match(/<sheet\b([^>]*)/);
    if (firstSheetMatch) {
      const rId = extractAttr(firstSheetMatch[1], "r:id");
      if (rId) {
        const relRegex = /<Relationship\b([^>]*)/g;
        let relMatch: RegExpExecArray | null;
        while ((relMatch = relRegex.exec(relsXml)) !== null) {
          if (extractAttr(relMatch[1], "Id") === rId) {
            const target = extractAttr(relMatch[1], "Target");
            if (target) {
              const normalized = target.replace(/^\/+/, "");
              return normalized.startsWith("xl/") ? normalized : `xl/${normalized}`;
            }
          }
        }
      }
    }
  }

  if (entries.has("xl/worksheets/sheet1.xml")) {
    return "xl/worksheets/sheet1.xml";
  }

  for (const key of entries.keys()) {
    if (key.startsWith("xl/worksheets/sheet") && key.endsWith(".xml")) {
      return key;
    }
  }
  return null;
}

export function parseSpreadsheetBuffer(
  buffer: Buffer,
  filename: string
): ParsedSpreadsheetResult {
  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  const isXlsx = filename.toLowerCase().endsWith(".xlsx") || isZipMagic;

  if (!isXlsx) {
    return parseCsvText(buffer.toString("utf8"));
  }

  const entries = readZipEntries(buffer);
  const sharedStringsBuf = entries.get("xl/sharedStrings.xml");
  const sharedStrings = sharedStringsBuf
    ? parseSharedStringsXml(sharedStringsBuf.toString("utf8"))
    : [];

  const sheetPath = resolveFirstSheetPath(entries);
  if (!sheetPath) {
    throw new Error("Planilha XLSX inválida: nenhuma aba encontrada.");
  }

  const sheetBuf = entries.get(sheetPath);
  if (!sheetBuf) {
    throw new Error(`Planilha XLSX inválida: aba ${sheetPath} ausente.`);
  }

  const matrix = parseWorksheetRows(sheetBuf.toString("utf8"), sharedStrings);
  return matrixToParsedResult(matrix);
}
