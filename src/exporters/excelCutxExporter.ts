import * as XLSX from 'xlsx';
import type {
  Material2D,
  MaterialCutResult,
  Order2D,
  Part2D,
  Remnant2D,
} from '../types/models';
import { PART_PALETTE, createMaterial } from '../data/defaults';
import { getPartCutSize } from '../utils/units';

export interface SpreadsheetPreview {
  sheetNames: string[];
  activeSheet: string;
  rows: string[][];
}

export interface ColumnMapping {
  lengthCol: number;
  widthCol: number;
  qtyCol: number;
  nameCol: number; // -1 if none
  rotateCol: number; // -1 if none
  edgeL1Col: number; // -1 if none
  edgeL2Col: number;
  edgeW1Col: number;
  edgeW2Col: number;
  skipFirstRow: boolean;
}

/**
 * Export full project in SketchCut .cutx (XLSX multi-sheet workbook format discovered via REA CutxSaver).
 */
export function exportProjectCutxWorkbook(
  order: Order2D,
  material: Material2D,
  result: MaterialCutResult | null,
  extension: 'cutx' | 'xlsx' = 'cutx'
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Parameters (matches CutxReader.LoadParameters_from_XLSX)
  const paramRows = [
    ['Key', 'Value'],
    ['Order_ID', order.info.orderId],
    ['Client', order.info.client],
    ['Manager', order.info.manager],
    ['Date_of_Order', order.info.dateOfOrder],
    ['Date_of_Ready', order.info.dateOfReady],
    ['Info', order.info.info],
    ['Number_of_Sets', order.info.numberOfSets],
    ['Units', order.units],
    ['Material', material.name],
    ['Thickness', material.thickness],
    ['SheetLength', material.sheetLength],
    ['SheetWidth', material.sheetWidth],
    ['Blade', material.blade],
    ['Margin', material.margins.margin],
    ['Margin_L1', material.margins.l1],
    ['Margin_L2', material.margins.l2],
    ['Margin_W1', material.margins.w1],
    ['Margin_W2', material.margins.w2],
    ['Algorithm', material.algorithm],
    ['StripesSorting', material.stripesSorting],
    ['StartCorner', material.startCorner],
    ['SnipsCutFirst', material.snipsCutFirst ? 'YES' : 'NO'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(paramRows), 'Parameters');

  // Sheet 2: Parts (matches CutxReader.LoadParts)
  const partHeader = [
    'ID',
    'Length',
    'Width',
    'CutLength',
    'CutWidth',
    'Qty',
    'Rotate',
    'Name',
    'BarCode',
    'Edge_L1',
    'Edge_L2',
    'Edge_W1',
    'Edge_W2',
    'Groove_L1',
    'Groove_L2',
    'Groove_W1',
    'Groove_W2',
  ];
  const partRows = [
    partHeader,
    ...material.parts.map((p) => {
      const cs = getPartCutSize(p, material.edgingTypes);
      return [
        p.id,
        p.length,
        p.width,
        cs.cutLength,
        cs.cutWidth,
        p.qty,
        p.allowRotate ? 1 : 0,
        p.name,
        p.barcode,
        p.edging.l1,
        p.edging.l2,
        p.edging.w1,
        p.edging.w2,
        p.grooving.l1,
        p.grooving.l2,
        p.grooving.w1,
        p.grooving.w2,
      ];
    }),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(partRows), 'Parts');

  // Sheet 3: Snips / Remnants (matches CutxReader.LoadSnips)
  const snipRows = [
    ['ID', 'Length', 'Width', 'Qty', 'Label'],
    ...material.remnants.map((r) => [r.id, r.length, r.width, r.qty, r.label || '']),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(snipRows), 'Snips');

  // Sheet 4: Results & Coords (if computed)
  if (result) {
    const resRows = [
      ['Metric', 'Value'],
      ['SheetsCount', result.stats.sheetsCount],
      ['UsedRemnantsCount', result.stats.usedRemnantsCount],
      ['PartsPlaced', result.stats.totalPartsPlaced],
      ['UtilizationPct', Number(result.stats.utilizationPct.toFixed(2))],
      ['WastePct', Number(result.stats.wastePct.toFixed(2))],
      ['TotalCutLengthM', Number(result.stats.totalCutsLengthM.toFixed(2))],
      ['TotalCutsCount', result.stats.totalCutsCount],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resRows), 'Results');

    const coordRows = [
      ['SheetIndex', 'SheetType', 'PartID', 'Name', 'X', 'Y', 'Length', 'Width', 'Rotated'],
      ...result.sheets.flatMap((s) =>
        s.parts.map((p) => [
          s.index,
          s.type,
          p.partId,
          p.name,
          p.x,
          p.y,
          p.length,
          p.width,
          p.rotated ? 1 : 0,
        ])
      ),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(coordRows), 'Coords');
  }

  const safeName = (order.info.orderId || 'projeto').replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `${safeName}.${extension}`, { bookType: 'xlsx' });
}

/** Export current material parts list as UTF-8 CSV (semicolon-separated for Brazilian Excel) */
export function exportPartsCsv(material: Material2D): string {
  const header = [
    'ID',
    'Comprimento_mm',
    'Largura_mm',
    'Qtd',
    'Girar',
    'Descricao',
    'Borda_L1',
    'Borda_L2',
    'Borda_W1',
    'Borda_W2',
    'Rasgo_L1',
    'Rasgo_L2',
    'Rasgo_W1',
    'Rasgo_W2',
  ].join(';');

  const rows = material.parts.map((p) =>
    [
      p.id,
      p.length,
      p.width,
      p.qty,
      p.allowRotate ? 'Sim' : 'Nao',
      `"${(p.name || '').replace(/"/g, '""')}"`,
      p.edging.l1,
      p.edging.l2,
      p.edging.w1,
      p.edging.w2,
      p.grooving.l1,
      p.grooving.l2,
      p.grooving.w1,
      p.grooving.w2,
    ].join(';')
  );

  return '\uFEFF' + [header, ...rows].join('\n');
}

/** Read an XLSX / XLS / CSV / CUTX file into a preview table for column mapping */
export async function parseSpreadsheetPreview(
  file: File,
  sheetName?: string
): Promise<SpreadsheetPreview> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const active = sheetName && wb.SheetNames.includes(sheetName) ? sheetName : wb.SheetNames[0];
  const ws = wb.Sheets[active];
  const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  const rows = raw.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []));
  return {
    sheetNames: wb.SheetNames,
    activeSheet: active,
    rows,
  };
}

/** Convert mapped spreadsheet rows into Part2D[] */
export function mapRowsToParts(
  rows: string[][],
  mapping: ColumnMapping,
  startId = 1
): Part2D[] {
  const start = mapping.skipFirstRow ? 1 : 0;
  const parts: Part2D[] = [];
  let nextId = startId;

  const num = (val?: string) => {
    if (!val) return 0;
    const n = parseFloat(val.replace(',', '.').replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  const edgeVal = (val?: string) => {
    if (!val) return 0;
    const s = val.trim().toLowerCase();
    if (s === '2' || s.includes('2mm') || s.includes('abs')) return 2;
    if (s === '1' || s === 'x' || s === 'sim' || s === 'yes' || s === 's' || s.includes('0.4')) return 1;
    const n = parseInt(s, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(2, n) : 0;
  };

  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;
    const length = num(r[mapping.lengthCol]);
    const width = num(r[mapping.widthCol]);
    const qty = Math.max(1, Math.round(num(r[mapping.qtyCol]) || 1));
    if (length <= 0 || width <= 0) continue;

    const name = mapping.nameCol >= 0 ? r[mapping.nameCol] || `Peça #${nextId}` : `Peça #${nextId}`;
    let allowRotate = true;
    if (mapping.rotateCol >= 0) {
      const rv = (r[mapping.rotateCol] || '').toLowerCase();
      if (rv === '0' || rv === 'nao' || rv === 'não' || rv === 'no' || rv === 'false' || rv === 'n') {
        allowRotate = false;
      }
    }

    parts.push({
      id: nextId,
      length,
      width,
      qty,
      allowRotate,
      name,
      barcode: `P-${String(nextId).padStart(3, '0')}`,
      color: PART_PALETTE[(nextId - 1) % PART_PALETTE.length],
      edging: {
        l1: mapping.edgeL1Col >= 0 ? edgeVal(r[mapping.edgeL1Col]) : 0,
        l2: mapping.edgeL2Col >= 0 ? edgeVal(r[mapping.edgeL2Col]) : 0,
        w1: mapping.edgeW1Col >= 0 ? edgeVal(r[mapping.edgeW1Col]) : 0,
        w2: mapping.edgeW2Col >= 0 ? edgeVal(r[mapping.edgeW2Col]) : 0,
      },
      grooving: { l1: 0, l2: 0, w1: 0, w2: 0 },
      additionalProcessing: false,
    });
    nextId++;
  }
  return parts;
}

/**
 * Attempt to directly import a SketchCut .cutx (XLSX) project workbook.
 */
export async function importCutxProject(
  file: File,
  fallbackOrder: Order2D
): Promise<Order2D> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });

  const order: Order2D = structuredClone(fallbackOrder);
  const mat = createMaterial('mat-imported', file.name.replace(/\.[^.]+$/, ''), 18, 2750, 1850);

  // Read Parameters sheet if present
  const paramSheetName = wb.SheetNames.find((n) =>
    n.toLowerCase().includes('param')
  );
  if (paramSheetName) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[paramSheetName], {
      header: 1,
    });
    const kv = new Map<string, string>();
    for (const r of rows) {
      if (Array.isArray(r) && r.length >= 2) {
        kv.set(String(r[0] ?? '').trim().toLowerCase(), String(r[1] ?? '').trim());
      }
    }
    if (kv.get('order_id')) order.info.orderId = kv.get('order_id')!;
    if (kv.get('client')) order.info.client = kv.get('client')!;
    if (kv.get('manager')) order.info.manager = kv.get('manager')!;
    if (kv.get('material')) mat.name = kv.get('material')!;
    if (kv.get('thickness')) mat.thickness = parseFloat(kv.get('thickness')!) || 18;
    if (kv.get('sheetlength')) mat.sheetLength = parseFloat(kv.get('sheetlength')!) || 2750;
    if (kv.get('sheetwidth')) mat.sheetWidth = parseFloat(kv.get('sheetwidth')!) || 1850;
    if (kv.get('blade')) mat.blade = parseFloat(kv.get('blade')!) || 4;
    if (kv.get('margin')) {
      const m = parseFloat(kv.get('margin')!) || 0;
      mat.margins = { allTheSame: true, margin: m, l1: m, l2: m, w1: m, w2: m };
    }
  }

  // Read Parts sheet
  const partsSheetName =
    wb.SheetNames.find((n) => n.toLowerCase().includes('part')) || wb.SheetNames[0];
  if (partsSheetName) {
    const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[partsSheetName], {
      header: 1,
      defval: '',
    });
    const rows = raw.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []));
    const header = (rows[0] || []).map((h) => h.toLowerCase());
    const findCol = (...keys: string[]) =>
      header.findIndex((h) => keys.some((k) => h.includes(k)));

    const lCol = findCol('length', 'comp', 'largo');
    const wCol = findCol('width', 'larg', 'ancho');
    const qCol = findCol('qty', 'qtd', 'amount', 'cant');
    const nCol = findCol('name', 'desc', 'peça', 'peca');
    const rCol = findCol('rot', 'gir', 'turn');

    mat.parts = mapRowsToParts(rows, {
      lengthCol: lCol >= 0 ? lCol : 1,
      widthCol: wCol >= 0 ? wCol : 2,
      qtyCol: qCol >= 0 ? qCol : 3,
      nameCol: nCol,
      rotateCol: rCol,
      edgeL1Col: findCol('edge_l1', 'borda_l1'),
      edgeL2Col: findCol('edge_l2', 'borda_l2'),
      edgeW1Col: findCol('edge_w1', 'borda_w1'),
      edgeW2Col: findCol('edge_w2', 'borda_w2'),
      skipFirstRow: lCol >= 0 || wCol >= 0,
    });
  }

  // Read Snips / Remnants sheet
  const snipsSheetName = wb.SheetNames.find(
    (n) => n.toLowerCase().includes('snip') || n.toLowerCase().includes('remnant')
  );
  if (snipsSheetName) {
    const raw = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[snipsSheetName], {
      header: 1,
      defval: '',
    });
    const remnants: Remnant2D[] = [];
    for (let i = 1; i < raw.length; i++) {
      const r = raw[i] as unknown[];
      if (!Array.isArray(r) || r.length < 3) continue;
      const length = parseFloat(String(r[1] ?? '0')) || 0;
      const width = parseFloat(String(r[2] ?? '0')) || 0;
      const qty = Math.max(1, parseInt(String(r[3] ?? '1'), 10) || 1);
      if (length > 0 && width > 0) {
        remnants.push({
          id: remnants.length + 1,
          length,
          width,
          qty,
          margins: { allTheSame: true, margin: 5, l1: 5, l2: 5, w1: 5, w2: 5 },
          label: String(r[4] ?? `Retalho #${remnants.length + 1}`),
        });
      }
    }
    mat.remnants = remnants;
  }

  order.materials = [mat];
  order.activeMaterialIndex = 0;
  return order;
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
