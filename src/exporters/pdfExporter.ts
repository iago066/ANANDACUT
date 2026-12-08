import { jsPDF } from 'jspdf';
import type {
  CutSheetResult,
  LabelElement,
  Material2D,
  MaterialCutResult,
  Order2D,
  Part2D,
  PlacedPart,
} from '../types/models';
import {
  formatArea,
  formatDim,
  formatLinearLength,
  getPartCutSize,
  resolveMargins,
} from '../utils/units';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [59, 130, 246];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function edgeCode(e: { l1: number; l2: number; w1: number; w2: number }): string {
  const arr = [
    e.l1 ? `L1:${e.l1}` : '',
    e.l2 ? `L2:${e.l2}` : '',
    e.w1 ? `W1:${e.w1}` : '',
    e.w2 ? `W2:${e.w2}` : '',
  ].filter(Boolean);
  return arr.length ? arr.join(' ') : '-';
}

/**
 * Generates the complete SketchCut PRO PDF Report:
 * - Page 1: Order & Optimization Results Summary
 * - Parts List (Nominal & Cut Size with Edging/Grooving)
 * - Usable Offcuts / Remnants Table
 * - Vector Cutting Layouts (with optional ×N grouping of identical sheets)
 */
export function generateCuttingPlanPdf(
  order: Order2D,
  material: Material2D,
  result: MaterialCutResult
): void {
  const cfg = order.pdfSettings;
  const unit = order.units;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: cfg.pageFormat === 'LETTER' ? 'letter' : 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  let firstPage = true;

  const ensureNewPage = () => {
    if (!firstPage) doc.addPage();
    firstPage = false;
  };

  const drawHeader = (subtitle: string) => {
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`AnandaCut PRO — ${subtitle}`, margin, 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Pedido: ${order.info.orderId || '-'} | Cliente: ${order.info.client || '-'} | Material: ${material.name} (${material.thickness}mm)`,
      margin,
      14
    );
    doc.setTextColor(15, 23, 42);
  };

  // ==================== 1. RESULTS SUMMARY PAGE ====================
  if (cfg.resultsPage) {
    ensureNewPage();
    drawHeader('Resumo do Plano de Corte');
    let y = 26;

    // Order Metadata Box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, pageW - margin * 2, 28, 2, 2, 'FD');
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Dados do Pedido', margin + 4, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.text(`Pedido: ${order.info.orderId || '-'}`, margin + 4, y + 12);
    doc.text(`Cliente: ${order.info.client || '-'}`, margin + 65, y + 12);
    doc.text(`Responsavel: ${order.info.manager || '-'}`, margin + 135, y + 12);
    doc.text(`Data: ${order.info.dateOfOrder || '-'}`, margin + 4, y + 18);
    doc.text(`Entrega: ${order.info.dateOfReady || '-'}`, margin + 65, y + 18);
    doc.text(`Conjuntos: x${order.info.numberOfSets}`, margin + 135, y + 18);
    doc.text(`Obs.: ${(order.info.info || '-').slice(0, 95)}`, margin + 4, y + 24);
    y += 34;

    // Sheet & Cut Parameters
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Parametros de Corte e Estatisticas', margin, y);
    y += 4;

    const st = result.stats;
    const m = resolveMargins(material.margins);
    const kvRows: [string, string, string, string][] = [
      [
        'Material',
        `${material.name} (${material.thickness}mm)`,
        'Chapas Inteiras',
        String(st.sheetsCount),
      ],
      [
        'Tamanho Chapa',
        `${formatDim(material.sheetLength, unit)} x ${formatDim(material.sheetWidth, unit)}`,
        'Retalhos Usados',
        String(st.usedRemnantsCount),
      ],
      [
        'Serra / Margens',
        `${formatDim(material.blade, unit, true)} / ${m.l1},${m.l2},${m.w1},${m.w2}mm`,
        'Pecas Alocadas',
        `${st.totalPartsPlaced} / ${st.totalPartsRequested}`,
      ],
      [
        'Algoritmo',
        material.algorithm,
        'Aproveitamento',
        `${st.utilizationPct.toFixed(1)}%`,
      ],
      [
        'Area Total Chapas',
        formatArea(st.totalStockAreaSqM, unit),
        'Perda / Refugo',
        `${st.wastePct.toFixed(1)}% (${formatArea(st.wasteAreaSqM, unit)})`,
      ],
      [
        'Area Pecas (Corte)',
        formatArea(st.partsCutAreaSqM, unit),
        'Sobras Uteis',
        `${st.usableOffcutsCount} (${formatArea(st.usableOffcutsAreaSqM, unit)})`,
      ],
      [
        'Total de Cortes',
        `${st.totalCutsCount} cortes`,
        'Comp. Total de Corte',
        formatLinearLength(st.totalCutsLengthM, unit),
      ],
      [
        'Peso Estimado',
        `${st.estimatedWeightKg.toFixed(1)} kg`,
        'Densidade',
        `${material.density} kg/m3`,
      ],
    ];

    doc.setFontSize(8.5);
    const colW = (pageW - margin * 2) / 4;
    for (let i = 0; i < kvRows.length; i++) {
      const row = kvRows[i];
      if (i % 2 === 0) {
        doc.setFillColor(241, 245, 249);
        doc.rect(margin, y, pageW - margin * 2, 7, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.text(row[0], margin + 2, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.text(row[1], margin + colW + 2, y + 4.8);
      doc.setFont('helvetica', 'bold');
      doc.text(row[2], margin + colW * 2 + 2, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.text(row[3], margin + colW * 3 + 2, y + 4.8);
      y += 7;
    }

    y += 8;

    // Edging Summary
    if (st.edgingSummary.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Resumo de Fita de Borda', margin, y);
      y += 5;
      doc.setFontSize(8.5);
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
      doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
      doc.text('Tipo de Fita', margin + 2, y + 4.5);
      doc.text('Espessura', margin + 65, y + 4.5);
      doc.text('Lados', margin + 95, y + 4.5);
      doc.text('Metragem Liquida', margin + 120, y + 4.5);
      doc.text('Com Sobra', margin + 158, y + 4.5);
      doc.setTextColor(15, 23, 42);
      y += 6.5;

      doc.setFont('helvetica', 'normal');
      for (const e of st.edgingSummary) {
        doc.text(e.name, margin + 2, y + 4.5);
        doc.text(`${e.thickness} mm`, margin + 65, y + 4.5);
        doc.text(String(e.count), margin + 95, y + 4.5);
        doc.text(formatLinearLength(e.netLengthM, unit), margin + 120, y + 4.5);
        doc.text(formatLinearLength(e.withOverhangLengthM, unit), margin + 158, y + 4.5);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + 6, pageW - margin, y + 6);
        y += 6.5;
      }
      y += 6;
    }

    // Grooving Summary
    if (st.groovingSummary.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Resumo de Rasgos / Canais', margin, y);
      y += 5;
      doc.setFontSize(8.5);
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
      doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
      doc.text('Tipo de Rasgo', margin + 2, y + 4.5);
      doc.text('Larg. x Prof. (Dist.)', margin + 65, y + 4.5);
      doc.text('Qtd Lados', margin + 120, y + 4.5);
      doc.text('Comp. Total', margin + 158, y + 4.5);
      doc.setTextColor(15, 23, 42);
      y += 6.5;

      doc.setFont('helvetica', 'normal');
      for (const g of st.groovingSummary) {
        doc.text(g.name, margin + 2, y + 4.5);
        doc.text(`${g.width}x${g.depth}mm (dist ${g.offset}mm)`, margin + 65, y + 4.5);
        doc.text(String(g.count), margin + 120, y + 4.5);
        doc.text(formatLinearLength(g.totalLengthM, unit), margin + 158, y + 4.5);
        y += 6.5;
      }
    }
  }

  // ==================== 2. PARTS LIST ====================
  if (cfg.partsList && material.parts.length > 0) {
    ensureNewPage();
    drawHeader('Lista de Pecas');
    let y = 26;

    const drawPartsHeader = () => {
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
      doc.text('#', margin + 2, y + 4.5);
      doc.text('Final (LxW)', margin + 10, y + 4.5);
      if (cfg.cutSizePartsList) doc.text('Corte (LxW)', margin + 40, y + 4.5);
      doc.text('Qtd', margin + 72, y + 4.5);
      doc.text('Gir', margin + 84, y + 4.5);
      if (cfg.partsListEdging) doc.text('Borda', margin + 94, y + 4.5);
      if (cfg.partsListGrooves) doc.text('Rasgo', margin + 128, y + 4.5);
      doc.text('Descricao', margin + 150, y + 4.5);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');
      y += 6.5;
    };

    drawPartsHeader();

    for (let i = 0; i < material.parts.length; i++) {
      if (y > pageH - 18) {
        doc.addPage();
        drawHeader('Lista de Pecas (cont.)');
        y = 26;
        drawPartsHeader();
      }
      const p = material.parts[i];
      const cs = getPartCutSize(p, material.edgingTypes);
      if (i % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageW - margin * 2, 6, 'F');
      }
      doc.setFontSize(8);
      doc.text(String(p.id), margin + 2, y + 4.2);
      doc.text(`${formatDim(p.length, unit)} x ${formatDim(p.width, unit)}`, margin + 10, y + 4.2);
      if (cfg.cutSizePartsList) {
        doc.text(`${formatDim(cs.cutLength, unit)} x ${formatDim(cs.cutWidth, unit)}`, margin + 40, y + 4.2);
      }
      doc.text(String(p.qty * order.info.numberOfSets), margin + 72, y + 4.2);
      doc.text(p.allowRotate ? 'Sim' : 'Nao', margin + 84, y + 4.2);
      if (cfg.partsListEdging) doc.text(edgeCode(p.edging), margin + 94, y + 4.2);
      if (cfg.partsListGrooves) doc.text(edgeCode(p.grooving), margin + 128, y + 4.2);
      doc.text((p.name || '').slice(0, 24), margin + 150, y + 4.2);
      y += 6;
    }
  }

  // ==================== 3. REMNANTS / OFFCUTS LIST ====================
  if (cfg.remnantsList) {
    const usableOffcuts = result.sheets.flatMap((s) =>
      s.offcuts
        .filter((o) => o.usable)
        .map((o) => ({ sheetIdx: s.index, ...o }))
    );
    if (usableOffcuts.length > 0) {
      ensureNewPage();
      drawHeader('Sobras Reaproveitaveis');
      let y = 26;
      doc.setFillColor(15, 23, 42);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.rect(margin, y, pageW - margin * 2, 6.5, 'F');
      doc.text('Chapa #', margin + 3, y + 4.5);
      doc.text('Comprimento', margin + 35, y + 4.5);
      doc.text('Largura', margin + 80, y + 4.5);
      doc.text('Area', margin + 125, y + 4.5);
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'normal');
      y += 7;

      for (const o of usableOffcuts) {
        if (y > pageH - 18) {
          doc.addPage();
          drawHeader('Sobras Reaproveitaveis (cont.)');
          y = 26;
        }
        doc.text(`#${o.sheetIdx}`, margin + 3, y + 4);
        doc.text(formatDim(o.length, unit, true), margin + 35, y + 4);
        doc.text(formatDim(o.width, unit, true), margin + 80, y + 4);
        doc.text(formatArea(o.areaSqM, unit), margin + 125, y + 4);
        y += 6;
      }
    }
  }

  // ==================== 4. VECTOR CUTTING LAYOUTS ====================
  if (cfg.cuttingLayouts && result.sheets.length > 0) {
    const items: { sheet: CutSheetResult; count: number; indices: number[] }[] = [];
    if (cfg.groupIdenticalSheets) {
      const map = new Map<string, { sheet: CutSheetResult; count: number; indices: number[] }>();
      for (const s of result.sheets) {
        const ex = map.get(s.groupKey);
        if (ex) {
          ex.count++;
          ex.indices.push(s.index);
        } else {
          const entry = { sheet: s, count: 1, indices: [s.index] };
          map.set(s.groupKey, entry);
          items.push(entry);
        }
      }
    } else {
      for (const s of result.sheets) {
        items.push({ sheet: s, count: 1, indices: [s.index] });
      }
    }

    const edgeById = new Map(material.edgingTypes.map((e) => [e.id, e]));
    const grooveById = new Map(material.groovingTypes.map((g) => [g.id, g]));

    for (const item of items) {
      const s = item.sheet;
      ensureNewPage();
      const titleSuffix =
        item.count > 1
          ? `${s.type === 'REMNANT' ? 'Retalho' : 'Chapa'} #${item.indices.join(', #')} (x${item.count})`
          : `${s.type === 'REMNANT' ? 'Retalho' : 'Chapa'} #${s.index}`;
      drawHeader(`Mapa de Corte — ${titleSuffix}`);

      // Sheet info bar
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.text(
        `${formatDim(s.length, unit)} x ${formatDim(s.width, unit)} | Aprov.: ${s.utilizationPct.toFixed(1)}% | Pecas: ${s.parts.length} | Comp. Corte: ${formatLinearLength(s.totalCutLengthM, unit)}`,
        margin,
        24
      );

      // Drawing area
      const drawTop = 30;
      const maxDrawW = pageW - margin * 2 - 12;
      const maxDrawH = 148;
      const scale = Math.min(maxDrawW / s.length, maxDrawH / s.width);
      const drawW = s.length * scale;
      const drawH = s.width * scale;
      const ox = margin + (pageW - margin * 2 - drawW) / 2;
      const oy = drawTop + 4;

      // Sheet background
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.45);
      doc.rect(ox, oy, drawW, drawH, 'FD');

      // Outer dimensions
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(formatDim(s.length, unit, true), ox + drawW / 2, oy - 1.5, { align: 'center' });
      doc.text(formatDim(s.width, unit, true), ox - 2, oy + drawH / 2, { angle: 90, align: 'center' });

      // Offcuts
      if (cfg.cuttingLayoutsRests) {
        for (const o of s.offcuts) {
          const rx = ox + o.x * scale;
          const ry = oy + o.y * scale;
          const rw = o.length * scale;
          const rh = o.width * scale;
          doc.setFillColor(o.usable ? 220 : 235, o.usable ? 252 : 235, o.usable ? 231 : 235);
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.2);
          doc.rect(rx, ry, rw, rh, 'FD');
          if (cfg.cuttingLayoutsRestsSizes && rw > 12 && rh > 6) {
            doc.setFontSize(6.5);
            doc.setTextColor(71, 85, 105);
            doc.text(
              `${formatDim(o.length, unit)}x${formatDim(o.width, unit)}`,
              rx + rw / 2,
              ry + rh / 2 + 1.2,
              { align: 'center' }
            );
            doc.setTextColor(15, 23, 42);
          }
        }
      }

      // Parts
      for (const p of s.parts) {
        const px = ox + p.x * scale;
        const py = oy + p.y * scale;
        const pw = p.length * scale;
        const ph = p.width * scale;

        if (cfg.colorMode === 'COLORED') {
          const [r, g, b] = hexToRgb(p.color);
          // Pastel tint for clear black text legibility on printed paper
          doc.setFillColor(
            Math.round(r * 0.25 + 255 * 0.75),
            Math.round(g * 0.25 + 255 * 0.75),
            Math.round(b * 0.25 + 255 * 0.75)
          );
        } else if (cfg.colorMode === 'GRAYSCALE') {
          doc.setFillColor(232, 234, 237);
        } else {
          doc.setFillColor(255, 255, 255);
        }

        doc.setDrawColor(30, 41, 59);
        doc.setLineWidth(0.3);
        doc.rect(px, py, pw, ph, 'FD');

        // Edging markers (mapped through rotation)
        if (cfg.cuttingLayoutsEdging) {
          const sides = p.rotated
            ? { top: p.edging.w1, bottom: p.edging.w2, left: p.edging.l2, right: p.edging.l1 }
            : { top: p.edging.l1, bottom: p.edging.l2, left: p.edging.w1, right: p.edging.w2 };
          const inset = 0.8;
          const drawEdge = (id: number, x1: number, y1: number, x2: number, y2: number) => {
            if (!id) return;
            const et = edgeById.get(id);
            const [r, g, b] = cfg.colorMode === 'COLORED' && et ? hexToRgb(et.color) : [15, 23, 42];
            doc.setDrawColor(r, g, b);
            doc.setLineWidth(et && et.thickness >= 1.5 ? 0.9 : 0.55);
            doc.line(x1, y1, x2, y2);
          };
          drawEdge(sides.top, px + inset, py + inset, px + pw - inset, py + inset);
          drawEdge(sides.bottom, px + inset, py + ph - inset, px + pw - inset, py + ph - inset);
          drawEdge(sides.left, px + inset, py + inset, px + inset, py + ph - inset);
          drawEdge(sides.right, px + pw - inset, py + inset, px + pw - inset, py + ph - inset);
        }

        // Grooving lines
        if (cfg.cuttingLayoutsGrooves) {
          const sides = p.rotated
            ? { top: p.grooving.w1, bottom: p.grooving.w2, left: p.grooving.l2, right: p.grooving.l1 }
            : { top: p.grooving.l1, bottom: p.grooving.l2, left: p.grooving.w1, right: p.grooving.w2 };
          const drawGr = (id: number, x1: number, y1: number, x2: number, y2: number) => {
            if (!id) return;
            const gt = grooveById.get(id);
            const [r, g, b] = cfg.colorMode === 'COLORED' && gt ? hexToRgb(gt.color) : [71, 85, 105];
            doc.setDrawColor(r, g, b);
            doc.setLineWidth(0.35);
            doc.line(x1, y1, x2, y2);
          };
          const off = 2.0;
          if (sides.top) drawGr(sides.top, px + 1, py + off, px + pw - 1, py + off);
          if (sides.bottom) drawGr(sides.bottom, px + 1, py + ph - off, px + pw - 1, py + ph - off);
          if (sides.left) drawGr(sides.left, px + off, py + 1, px + off, py + ph - 1);
          if (sides.right) drawGr(sides.right, px + pw - off, py + 1, px + pw - off, py + ph - 1);
        }

        // Text labels inside part
        doc.setTextColor(15, 23, 42);
        if (pw > 10 && ph > 6) {
          const fs = Math.max(5.5, Math.min(8.5, Math.min(pw, ph) * 0.25));
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(fs);
          const dimText = `${formatDim(p.length, unit)}x${formatDim(p.width, unit)}`;
          doc.text(dimText, px + pw / 2, py + ph / 2, { align: 'center' });
          if (cfg.cuttingLayoutsDescription && ph > 11) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(Math.max(5, fs - 1.2));
            doc.text(
              `#${p.partId} ${(p.name || '').slice(0, 14)}${p.rotated ? ' (R)' : ''}`,
              px + pw / 2,
              py + ph / 2 + fs * 0.45,
              { align: 'center' }
            );
          }
        }
      }

      // Per-sheet parts summary table below drawing
      let ty = oy + drawH + 10;
      const byPart = new Map<number, { part: PlacedPart; count: number }>();
      for (const p of s.parts) {
        const cur = byPart.get(p.partId);
        if (cur) cur.count++;
        else byPart.set(p.partId, { part: p, count: 1 });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text('Pecas nesta chapa:', margin, ty);
      ty += 4;
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, ty, pageW - margin * 2, 5.5, 'F');
      doc.setFontSize(7.5);
      doc.text('#', margin + 2, ty + 3.8);
      doc.text('Descricao', margin + 12, ty + 3.8);
      doc.text('Medida Corte', margin + 78, ty + 3.8);
      doc.text('Borda', margin + 118, ty + 3.8);
      doc.text('Qtd', margin + 162, ty + 3.8);
      ty += 5.5;
      doc.setFont('helvetica', 'normal');

      for (const { part, count } of byPart.values()) {
        if (ty > pageH - 12) break;
        doc.text(String(part.partId), margin + 2, ty + 3.8);
        doc.text((part.name || '').slice(0, 32), margin + 12, ty + 3.8);
        doc.text(`${formatDim(part.cutLength, unit)} x ${formatDim(part.cutWidth, unit)}`, margin + 78, ty + 3.8);
        doc.text(edgeCode(part.edging), margin + 118, ty + 3.8);
        doc.text(`${count}${item.count > 1 ? ` (x${item.count}=${count * item.count})` : ''}`, margin + 162, ty + 3.8);
        ty += 5;
      }
    }
  }

  const safeName = (order.info.orderId || 'plano_corte').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_${material.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

function resolveLabelField(
  el: LabelElement,
  order: Order2D,
  material: Material2D,
  part: Part2D,
  instanceIdx: number,
  totalQty: number
): string {
  const unit = order.units;
  const cs = getPartCutSize(part, material.edgingTypes);
  switch (el.field) {
    case 'Order_Customer':
      return order.info.client || 'Cliente';
    case 'Order_Order':
      return order.info.orderId || 'Pedido';
    case 'Order_Manager':
      return order.info.manager || '';
    case 'Order_Material':
      return material.name;
    case 'Order_Material_Thick':
      return `${material.thickness} mm`;
    case 'Order_Date':
      return order.info.dateOfOrder;
    case 'Order_Ready_Date':
      return order.info.dateOfReady;
    case 'Part_ID':
      return `#${part.id}`;
    case 'Part_Qty':
      return `${instanceIdx}/${totalQty}`;
    case 'Part_Size':
      return `${formatDim(part.length, unit)} × ${formatDim(part.width, unit)}`;
    case 'Part_Size_with_processing':
      return `Corte: ${formatDim(cs.cutLength, unit)}×${formatDim(cs.cutWidth, unit)}`;
    case 'Part_Description':
      return part.name || `Peça #${part.id}`;
    case 'Edging_Summary':
      return edgeCode(part.edging);
    case 'Users_Text':
    default:
      return el.text || '';
  }
}

/**
 * Generates printable PDF Label Sheet matching SketchCut's LabelTemplate / ipil_template.xml!
 */
export function generateLabelsPdf(order: Order2D, material: Material2D): void {
  const tpl = order.labelTemplate;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: order.pdfSettings.pageFormat === 'LETTER' ? 'letter' : 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cols = Math.max(1, tpl.columns || Math.floor((pageW - 10) / tpl.widthMm));
  const rows = Math.max(1, tpl.rows || Math.floor((pageH - 10) / tpl.heightMm));
  const gapX = Math.max(2, (pageW - cols * tpl.widthMm) / (cols + 1));
  const gapY = Math.max(2, (pageH - rows * tpl.heightMm) / (rows + 1));

  const edgeById = new Map(material.edgingTypes.map((e) => [e.id, e]));
  const grooveById = new Map(material.groovingTypes.map((g) => [g.id, g]));

  const sets = Math.max(1, order.info.numberOfSets || 1);
  const labelItems: { part: Part2D; idx: number; total: number }[] = [];
  for (const part of material.parts) {
    const total = part.qty * sets;
    for (let i = 1; i <= total; i++) {
      labelItems.push({ part, idx: i, total });
    }
  }

  let slot = 0;
  for (const item of labelItems) {
    const perPage = cols * rows;
    if (slot > 0 && slot % perPage === 0) doc.addPage();
    const posInPage = slot % perPage;
    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const lx = gapX + col * (tpl.widthMm + gapX);
    const ly = gapY + row * (tpl.heightMm + gapY);

    // Label outer dashed cut border
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.2);
    doc.rect(lx, ly, tpl.widthMm, tpl.heightMm, 'S');

    for (const el of tpl.elements) {
      const ex = lx + el.x;
      const ey = ly + el.y;

      if (el.type === 'EdgingLine' && el.side) {
        const sideKey = el.side.toLowerCase() as 'l1' | 'l2' | 'w1' | 'w2';
        const eid = item.part.edging[sideKey];
        if (!eid) continue;
        const et = edgeById.get(eid);
        const [r, g, b] = hexToRgb(et?.color || el.color);
        doc.setFillColor(r, g, b);
        doc.rect(ex, ey, el.width, el.height, 'F');
      } else if (el.type === 'SlotLine' && el.side) {
        const sideKey = el.side.toLowerCase() as 'l1' | 'l2' | 'w1' | 'w2';
        const gid = item.part.grooving[sideKey];
        if (!gid) continue;
        const gt = grooveById.get(gid);
        const [r, g, b] = hexToRgb(gt?.color || el.color);
        doc.setFillColor(r, g, b);
        doc.rect(ex, ey, el.width, el.height, 'F');
      } else if (el.type === 'Rectangle') {
        const [r, g, b] = hexToRgb(el.color);
        if (el.filled) {
          doc.setFillColor(r, g, b);
          doc.rect(ex, ey, el.width, el.height, 'F');
        } else {
          doc.setDrawColor(r, g, b);
          doc.setLineWidth(el.strokeWidth ?? 0.35);
          doc.rect(ex, ey, el.width, el.height, 'S');
        }
      } else if (el.type === 'BarCode') {
        const code = item.part.barcode || `${order.info.orderId}-${item.part.id}`;
        doc.setFillColor(15, 23, 42);
        const barsCount = Math.min(28, Math.max(14, code.length * 3));
        const barW = el.width / (barsCount * 1.8);
        for (let b = 0; b < barsCount; b++) {
          const ch = code.charCodeAt(b % code.length);
          const wMult = ((ch + b) % 3 === 0 ? 1.4 : 0.8);
          doc.rect(ex + b * barW * 1.8, ey, barW * wMult, el.height - 1.5, 'F');
        }
        doc.setFontSize(4.5);
        doc.setTextColor(15, 23, 42);
        doc.text(code.slice(0, 18), ex + el.width / 2, ey + el.height, { align: 'center' });
      } else if (el.type === 'Text') {
        const text = resolveLabelField(el, order, material, item.part, item.idx, item.total);
        const [r, g, b] = hexToRgb(el.color);
        doc.setTextColor(r, g, b);
        doc.setFont('helvetica', (el.fontSize ?? 9) >= 11 ? 'bold' : 'normal');
        doc.setFontSize(el.fontSize ?? 9);
        const align = el.alignH ?? 'left';
        const tx =
          align === 'center' ? ex + el.width / 2 : align === 'right' ? ex + el.width : ex;
        const ty = ey + el.height * 0.72;
        doc.text(text.slice(0, 36), tx, ty, { align });
      }
    }

    slot++;
  }

  const safeName = (order.info.orderId || 'etiquetas').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeName}_etiquetas.pdf`);
}
