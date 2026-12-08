import type {
  CutSheetResult,
  KdtExportOptions,
  Material2D,
  OrderInfo,
} from '../types/models';
import { resolveMargins } from '../utils/units';

function escXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates KDT / KS828 Beam-Saw CNC Post-Processor XML.
 * Mirrors the exact tag & attribute contract discovered via REA in KDT_PostProcessor & KS828_OPT:
 * PROJECT, PANEL, NO, NUM, MATERIAL, THICKNESS, SAW, MCODE, PART, CUT, TYPE, ID, CODE, PRINT_CODE, LAYER, TRIM, XE, YE, LE, WE.
 */
export function generateKdtXml(
  sheets: CutSheetResult[],
  material: Material2D,
  orderInfo: OrderInfo,
  options: KdtExportOptions
): string {
  const filtered = sheets.filter((s) =>
    s.type === 'SHEET' ? options.exportSheets : options.exportRemnants
  );

  // Group identical layouts to output NUM (stack quantity) like KDT beam saws expect
  const grouped = new Map<string, { sheet: CutSheetResult; count: number }>();
  for (const s of filtered) {
    const existing = grouped.get(s.groupKey);
    if (existing) existing.count++;
    else grouped.set(s.groupKey, { sheet: s, count: 1 });
  }

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<PROJECT FORMAT="${options.format}" ORDER="${escXml(orderInfo.orderId)}" CLIENT="${escXml(orderInfo.client)}" DATE="${escXml(orderInfo.dateOfOrder)}">`
  );

  let panelSeq = 0;
  for (const { sheet, count } of grouped.values()) {
    panelSeq++;
    const m = resolveMargins(sheet.margins);
    const mcode = `${material.id}_${material.thickness}`;
    lines.push(
      `  <PANEL ID="${panelSeq}" NUM="${count}" TYPE="${sheet.type}" MATERIAL="${escXml(material.name)}" THICKNESS="${material.thickness}" SAW="${material.blade}" MCODE="${escXml(mcode)}" LE="${sheet.length.toFixed(1)}" WE="${sheet.width.toFixed(1)}" TRIM_L1="${m.l1}" TRIM_L2="${m.l2}" TRIM_W1="${m.w1}" TRIM_W2="${m.w2}">`
    );

    // Emit cut sequence (<CUT> nodes ordered by guillotine level)
    const sortedCuts = [...sheet.cuts].sort((a, b) => a.level - b.level);
    let cutNo = 0;
    for (const c of sortedCuts) {
      cutNo++;
      const isHorz = c.direction === 'H';
      const cutPos = isHorz ? c.y1 : c.x1;
      const cutSpan = isHorz ? Math.abs(c.x2 - c.x1) : Math.abs(c.y2 - c.y1);
      lines.push(
        `    <CUT NO="${cutNo}" LAYER="${c.level}" DIR="${isHorz ? 'HORZ' : 'VERT'}" TRIM="${c.isTrim ? 1 : 0}" POS="${cutPos.toFixed(1)}" SPAN="${cutSpan.toFixed(1)}" XE="${c.x1.toFixed(1)}" YE="${c.y1.toFixed(1)}" />`
      );
    }

    // Emit part placements (<NO> / <PART> blocks)
    let partSeq = 0;
    for (const p of sheet.parts) {
      partSeq++;
      const printCode = options.labelParts
        ? `${orderInfo.orderId}-P${p.partId}-${p.instanceIndex}`
        : '';
      lines.push(
        `    <PART NO="${partSeq}" ID="${p.partId}" TYPE="1" CODE="${escXml(p.barcode || `P${p.partId}`)}" PRINT_CODE="${escXml(printCode)}" NAME="${escXml(p.name)}" XE="${p.x.toFixed(1)}" YE="${p.y.toFixed(1)}" LE="${p.length.toFixed(1)}" WE="${p.width.toFixed(1)}" ROTATED="${p.rotated ? 1 : 0}" EDGING="${p.edging.l1},${p.edging.l2},${p.edging.w1},${p.edging.w2}" GROOVING="${p.grooving.l1},${p.grooving.l2},${p.grooving.w1},${p.grooving.w2}" />`
      );
    }

    // Emit usable remnants (<NO TYPE="0"> blocks meeting Length_Limit / Width_Limit)
    let restSeq = 0;
    for (const o of sheet.offcuts) {
      if (
        Math.max(o.length, o.width) < options.minRestLength ||
        Math.min(o.length, o.width) < options.minRestWidth
      ) {
        continue;
      }
      restSeq++;
      const printCode = options.labelRemnants
        ? `${orderInfo.orderId}-R${panelSeq}-${restSeq}`
        : '';
      lines.push(
        `    <NO NO="${restSeq}" TYPE="0" CODE="REST_${panelSeq}_${restSeq}" PRINT_CODE="${escXml(printCode)}" XE="${o.x.toFixed(1)}" YE="${o.y.toFixed(1)}" LE="${o.length.toFixed(1)}" WE="${o.width.toFixed(1)}" />`
      );
    }

    lines.push('  </PANEL>');
  }

  lines.push('</PROJECT>');
  return lines.join('\n');
}
