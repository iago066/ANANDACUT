import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { DEFAULT_CATALOG, createMaterial, createSampleOrder } from '../data/defaults';
import { computeMaterialCost, computeProjectBudget } from './pricing';
import { sanitizeAnalysis } from '../services/aiVision';
import type { MaterialCutResult } from '../types/models';
import {
  optimizeMaterial2D,
  checkPartCollision,
  snapPartPosition,
  recomputeSheetMetrics,
  computeMaterialStats,
} from './cutter2d';
import { optimizeLinear1D } from './cutter1d';
import { generateDxf } from '../exporters/dxfExporter';
import { generateKdtXml } from '../exporters/kdtXmlExporter';
import { exportPartsCsv, mapRowsToParts } from '../exporters/excelCutxExporter';
import { formatDim, getPartCutSize, parseDimensionToMm, resolveMargins } from '../utils/units';
import type { CutAlgorithm, StartCorner, StripesSorting } from '../types/models';

describe('AnandaCut PRO — Full Functional Verification Suite', () => {
  it('optimizes 2D sample order across all 5 algorithms, stripe sortings, and start corners without overlaps', () => {
    const order = createSampleOrder();
    const baseMat = order.materials[0];
    const algorithms: CutAlgorithm[] = [
      'OPTIMAL',
      'LENGTH',
      'WIDTH',
      'LITE_LENGTH',
      'LITE_WIDTH',
    ];
    const sortings: StripesSorting[] = [
      'BIG_TO_SMALL',
      'SMALL_TO_BIG',
      'BIG_INSIDE',
      'SMALL_INSIDE',
    ];
    const corners: StartCorner[] = [
      'LEFT_TOP',
      'LEFT_BOTTOM',
      'RIGHT_TOP',
      'RIGHT_BOTTOM',
    ];

    for (const alg of algorithms) {
      const mat = { ...baseMat, algorithm: alg };
      const res = optimizeMaterial2D(mat, 1);

      expect(res.stats.totalPartsPlaced).toBe(res.stats.totalPartsRequested);
      expect(res.stats.unplacedParts.length).toBe(0);
      expect(res.stats.sheetsCount).toBeGreaterThan(0);
      expect(res.stats.utilizationPct).toBeGreaterThan(20);
      expect(res.stats.totalCutsLengthM).toBeGreaterThan(0);

      for (const sheet of res.sheets) {
        for (const p of sheet.parts) {
          const check = checkPartCollision(
            sheet,
            p.uid,
            p.x,
            p.y,
            p.length,
            p.width,
            mat.blade
          );
          expect(check.valid, `Alg=${alg} Sheet=${sheet.index} Part=${p.uid}: ${check.reason}`).toBe(true);
          if (!p.allowRotate) expect(p.rotated).toBe(false);
        }
      }
    }

    for (const stripesSorting of sortings) {
      const res = optimizeMaterial2D({ ...baseMat, algorithm: 'LENGTH', stripesSorting }, 1);
      expect(res.stats.totalPartsPlaced).toBe(res.stats.totalPartsRequested);
    }

    for (const startCorner of corners) {
      const res = optimizeMaterial2D({ ...baseMat, startCorner }, 1);
      expect(res.stats.totalPartsPlaced).toBe(res.stats.totalPartsRequested);
      for (const sheet of res.sheets) {
        for (const p of sheet.parts) {
          expect(checkPartCollision(sheet, p.uid, p.x, p.y, p.length, p.width, baseMat.blade).valid).toBe(true);
        }
      }
    }
  });

  it('handles Number_of_Sets multiplier, oversize unplaced parts, and per-side margins', () => {
    const order = createSampleOrder();
    const mat = {
      ...order.materials[0],
      margins: { allTheSame: false, margin: 10, l1: 15, l2: 20, w1: 12, w2: 18 },
      parts: [
        ...order.materials[0].parts,
        {
          id: 99,
          length: 5000,
          width: 2000,
          qty: 2,
          allowRotate: true,
          name: 'Peça Gigante Inválida',
          barcode: 'BIG-99',
          color: '#ef4444',
          edging: { l1: 0, l2: 0, w1: 0, w2: 0 },
          grooving: { l1: 0, l2: 0, w1: 0, w2: 0 },
          additionalProcessing: false,
        },
      ],
    };

    const rm = resolveMargins(mat.margins);
    expect(rm).toEqual({ l1: 15, l2: 20, w1: 12, w2: 18 });

    const res = optimizeMaterial2D(mat, 2);
    expect(res.stats.unplacedParts.length).toBe(1);
    expect(res.stats.unplacedParts[0].partId).toBe(99);
    expect(res.stats.unplacedParts[0].missingQty).toBe(4);
    expect(res.stats.totalPartsPlaced).toBe(
      order.materials[0].parts.reduce((a, p) => a + p.qty * 2, 0)
    );
  });

  it('prioritizes stock remnants when snipsCutFirst is enabled and skips them when disabled', () => {
    const order = createSampleOrder();
    const resWith = optimizeMaterial2D({ ...order.materials[0], snipsCutFirst: true }, 1);
    expect(resWith.stats.usedRemnantsCount).toBeGreaterThanOrEqual(1);
    expect(resWith.sheets[0].type).toBe('REMNANT');

    const resWithout = optimizeMaterial2D({ ...order.materials[0], snipsCutFirst: false }, 1);
    expect(resWithout.stats.usedRemnantsCount).toBe(0);
    expect(resWithout.sheets.every((s) => s.type === 'SHEET')).toBe(true);
  });

  it('supports interactive editor snapping, collision detection, and metrics recomputation', () => {
    const order = createSampleOrder();
    const mat = order.materials[0];
    const res = optimizeMaterial2D(mat, 1);
    const sheet = res.sheets[1];
    expect(sheet.parts.length).toBeGreaterThan(1);

    const p0 = sheet.parts[0];
    const p1 = sheet.parts[1];

    // Moving p0 directly on top of p1 must report collision
    const bad = checkPartCollision(sheet, p0.uid, p1.x, p1.y, p0.length, p0.width, mat.blade);
    expect(bad.valid).toBe(false);

    // Snapping near margin clamps cleanly inside margins
    const snapped = snapPartPosition(sheet, p0.uid, 3, 2, p0.length, p0.width, mat.blade);
    expect(snapped.x).toBeGreaterThanOrEqual(mat.margins.margin);
    expect(snapped.y).toBeGreaterThanOrEqual(mat.margins.margin);

    // Recompute metrics & order stats after edit
    const updatedSheet = recomputeSheetMetrics(sheet, mat);
    expect(updatedSheet.utilizationPct).toBeCloseTo(sheet.utilizationPct, 3);
    const stats = computeMaterialStats(mat, res.sheets, 1, []);
    expect(stats.totalPartsPlaced).toBe(res.stats.totalPartsPlaced);
  });

  it('deducts edge thickness from cut size when preMilling is enabled and calculates overhang totals', () => {
    const order = createSampleOrder();
    const mat = order.materials[0];
    const door = mat.parts.find((p) => p.id === 4)!;
    const cs = getPartCutSize(door, mat.edgingTypes);
    expect(cs.cutLength).toBeCloseTo(door.length - 4, 1);
    expect(cs.cutWidth).toBeCloseTo(door.width - 4, 1);

    const res = optimizeMaterial2D(mat, 1);
    expect(res.stats.edgingSummary.length).toBe(2);
    for (const e of res.stats.edgingSummary) {
      expect(e.withOverhangLengthM).toBeGreaterThan(e.netLengthM);
    }
    expect(res.stats.groovingSummary.length).toBeGreaterThanOrEqual(1);
  });

  it('optimizes 1D linear bars with remnants, trim ends, kerf, and unplaced oversize detection', () => {
    const order = createSampleOrder();
    const res = optimizeLinear1D(order.linear1D);
    expect(res.unplaced.length).toBe(0);
    expect(res.totalRemnantsUsed).toBeGreaterThan(0);
    expect(res.utilizationPct).toBeGreaterThan(60);
    expect(res.totalCuts).toBeGreaterThan(0);

    // Verify no bar overflows stockLength - trimEnd
    for (const bar of res.bars) {
      for (const pc of bar.pieces) {
        expect(pc.x).toBeGreaterThanOrEqual(bar.trimStart - 0.1);
        expect(pc.x + pc.length).toBeLessThanOrEqual(bar.stockLength - bar.trimEnd + 0.1);
      }
    }

    // Oversize 1D piece should appear in unplaced
    const resOver = optimizeLinear1D({
      ...order.linear1D,
      parts: [
        ...order.linear1D.parts,
        { id: 88, length: 4500, qty: 2, name: 'Perfil Longo', color: '#fff' },
      ],
    });
    expect(resOver.unplaced.length).toBe(1);
    expect(resOver.unplaced[0].partId).toBe(88);
  });

  it('generates valid DXF ASCII across all corners and both KDT & KS828 CNC XML formats', () => {
    const order = createSampleOrder();
    const mat = order.materials[0];
    const res = optimizeMaterial2D(mat, 1);

    for (const corner of ['LEFT_TOP', 'LEFT_BOTTOM', 'RIGHT_TOP', 'RIGHT_BOTTOM'] as const) {
      const dxf = generateDxf(res.sheets, mat, { ...order.dxfOptions, startPoint: corner });
      expect(dxf).toContain('AC1015');
      expect(dxf).toContain('CONTOUR');
      expect(dxf).toContain('PARTS');
      expect(dxf).toContain('CUTS');
      expect(dxf).toContain('GROOVES');
      expect(dxf).toContain('LWPOLYLINE');
      expect(dxf.trim().endsWith('EOF')).toBe(true);
    }

    for (const fmt of ['KDT', 'KS828'] as const) {
      const xml = generateKdtXml(res.sheets, mat, order.info, {
        ...order.kdtOptions,
        format: fmt,
      });
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain(`<PROJECT FORMAT="${fmt}"`);
      expect(xml).toContain('<PANEL ');
      expect(xml).toContain('<PART ');
      expect(xml).toContain('<CUT ');
    }
  });

  it('round-trips CSV export and XLSX/spreadsheet column mapping cleanly', () => {
    const order = createSampleOrder();
    const mat = order.materials[0];

    const csv = exportPartsCsv(mat);
    const lines = csv.replace(/^\uFEFF/, '').split('\n');
    expect(lines.length).toBe(mat.parts.length + 1);

    // Parse CSV with SheetJS and map back to Part2D[]
    const wb = XLSX.read(csv, { type: 'string' });
    const rows = XLSX.utils
      .sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' })
      .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));

    const parsed = mapRowsToParts(rows, {
      lengthCol: 1,
      widthCol: 2,
      qtyCol: 3,
      rotateCol: 4,
      nameCol: 5,
      edgeL1Col: 6,
      edgeL2Col: 7,
      edgeW1Col: 8,
      edgeW2Col: 9,
      skipFirstRow: true,
    });

    expect(parsed.length).toBe(mat.parts.length);
    expect(parsed[0].length).toBe(mat.parts[0].length);
    expect(parsed[0].width).toBe(mat.parts[0].width);
    expect(parsed[0].qty).toBe(mat.parts[0].qty);
    expect(parsed[3].allowRotate).toBe(false);
    expect(parsed[3].edging).toEqual({ l1: 2, l2: 2, w1: 2, w2: 2 });
  });

  it('parses and formats fractional inches, decimal inches, cm, and mm accurately', () => {
    const mm = parseDimensionToMm('24 3/8', 'IN_FRAC');
    expect(mm).toBeCloseTo(24.375 * 25.4, 2);
    expect(formatDim(mm, 'IN_FRAC')).toBe('24 3/8');
    expect(formatDim(parseDimensionToMm('3/16', 'IN_FRAC'), 'IN_FRAC')).toBe('3/16');
    expect(formatDim(2750, 'CM')).toBe('275');
    expect(formatDim(25.4, 'IN_DEC')).toBe('1');
  });

  it('bills 2nd MDF sheet proportionally (50% used = half price) and edgebanding by FULL integer rolls (26m / 20m = 2 full rolls)', () => {
    const mat = createMaterial('mat-pricing', 'MDF Branco 18mm', 18, 2750, 1850);
    mat.roomName = 'Cozinha';
    mat.furnitureName = 'Balcão Pia';
    mat.pricePerSheet = 300;
    mat.edgingTypes[0] = {
      ...mat.edgingTypes[0],
      rollLengthM: 20,
      pricePerRoll: 40,
    };

    // Synthetic cut result: Sheet 1 at 92% used (full), Sheet 2 at 50% used (half), Edging = 26.0 meters
    const fakeResult: MaterialCutResult = {
      materialId: mat.id,
      computedAt: Date.now(),
      sheets: [
        {
          id: 's1',
          index: 1,
          type: 'SHEET',
          length: 2750,
          width: 1850,
          margins: mat.margins,
          algorithmUsed: 'OPTIMAL',
          parts: [],
          cuts: [],
          offcuts: [],
          usedAreaSqM: 4.68,
          totalAreaSqM: 5.0875,
          usableOffcutAreaSqM: 0,
          wasteAreaSqM: 0.4,
          utilizationPct: 92,
          totalCutLengthM: 20,
          groupKey: 's1',
        },
        {
          id: 's2',
          index: 2,
          type: 'SHEET',
          length: 2750,
          width: 1850,
          margins: mat.margins,
          algorithmUsed: 'OPTIMAL',
          parts: [],
          cuts: [],
          offcuts: [],
          usedAreaSqM: 2.54375,
          totalAreaSqM: 5.0875,
          usableOffcutAreaSqM: 0,
          wasteAreaSqM: 2.54375,
          utilizationPct: 50,
          totalCutLengthM: 12,
          groupKey: 's2',
        },
      ],
      stats: {
        sheetsCount: 2,
        usedRemnantsCount: 0,
        totalPartsRequested: 10,
        totalPartsPlaced: 10,
        unplacedParts: [],
        sheetsAreaSqM: 10.175,
        usedRemnantsAreaSqM: 0,
        totalStockAreaSqM: 10.175,
        partsAreaSqM: 7.22,
        partsCutAreaSqM: 7.22,
        usableOffcutsAreaSqM: 0,
        usableOffcutsCount: 0,
        wasteAreaSqM: 2.95,
        wastePct: 29,
        utilizationPct: 71,
        totalCutsCount: 15,
        totalCutsLengthM: 32,
        edgingSummary: [
          {
            edgeTypeId: 1,
            name: 'PVC 0.45mm',
            thickness: 0.45,
            color: '#ef4444',
            count: 20,
            netLengthM: 25.0,
            withOverhangLengthM: 26.0, // 26 meters -> must require 2 full rolls of 20m!
          },
        ],
        groovingSummary: [],
        estimatedWeightKg: 130,
      },
    };

    const cost = computeMaterialCost(mat, fakeResult, DEFAULT_CATALOG);
    // Sheet 1 = 100% (R$ 300) + Sheet 2 = 50% (R$ 150) => R$ 450
    expect(cost.sheetsCount).toBe(2);
    expect(cost.billableSheetsEquivalent).toBeCloseTo(1.5, 4);
    expect(cost.mdfCost).toBeCloseTo(450, 2);

    // Edging: 26m / 20m = 2 FULL rolls * R$ 40 = R$ 80 (integral!)
    expect(cost.totalMetersEdging).toBeCloseTo(26.0, 2);
    expect(cost.totalRollsEdging).toBe(2);
    expect(cost.edgingCost).toBeCloseTo(80, 2);

    // Project budget aggregation with hardware
    const budget = computeProjectBudget(
      [mat],
      { [mat.id]: fakeResult },
      DEFAULT_CATALOG,
      [
        {
          id: 'h1',
          category: 'dobradica',
          name: 'Dobradiça',
          roomName: 'Cozinha',
          furnitureName: 'Balcão Pia',
          qty: 6,
          unit: 'un',
          unitPrice: 10,
        },
      ]
    );
    expect(budget.rooms.length).toBe(1);
    expect(budget.rooms[0].roomName).toBe('Cozinha');
    expect(budget.rooms[0].furnitures[0].furnitureName).toBe('Balcão Pia');
    expect(budget.hardwareCost).toBeCloseTo(60, 2);
    expect(budget.grandTotal).toBeCloseTo(450 + 80 + 60, 2);
  });

  it('parses multi-room AI PDF/image JSON cleanly into separated rooms, furnitures, and hardware', () => {
    const parsed = sanitizeAnalysis({
      projectTitle: 'Apartamento Modelo',
      summary: 'Cozinha e Quarto separados',
      confidence: 'high',
      assumptions: ['MDF 18mm'],
      rooms: [
        {
          name: 'Cozinha',
          furnitures: [
            {
              name: 'Armário Aéreo',
              overallDimensions: { widthMm: 1600, heightMm: 700, depthMm: 350 },
              materials: [
                {
                  name: 'MDF Branco 18mm',
                  thickness: 18,
                  parts: [{ name: 'Lateral', length: 700, width: 350, qty: 2 }],
                },
              ],
              hardware: [{ category: 'dobradica', name: 'Dobradiça', qty: 8, unit: 'un' }],
            },
          ],
        },
        {
          name: 'Quarto Casal',
          furnitures: [
            {
              name: 'Guarda-Roupa',
              overallDimensions: { widthMm: 2200, heightMm: 2400, depthMm: 600 },
              materials: [
                {
                  name: 'MDF Freijó 18mm',
                  thickness: 18,
                  parts: [{ name: 'Lateral', length: 2400, width: 600, qty: 2 }],
                },
              ],
              hardware: [{ category: 'puxador', name: 'Puxador Perfil', qty: 4, unit: 'un' }],
            },
          ],
        },
      ],
    });

    expect(parsed.rooms.length).toBe(2);
    expect(parsed.rooms[0].name).toBe('Cozinha');
    expect(parsed.rooms[1].name).toBe('Quarto Casal');
    expect(parsed.rooms[0].furnitures[0].hardware[0].qty).toBe(8);
  });
});
