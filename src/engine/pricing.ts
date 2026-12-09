import type {
  CatalogEdgingItem,
  CatalogMdfItem,
  Material2D,
  MaterialCutResult,
  PricingCatalog,
  ProjectHardwareUsage,
} from '../types/models';

export interface SheetBillingLine {
  sheetIndex: number;
  type: 'SHEET' | 'REMNANT';
  utilizationPct: number;
  billableFraction: number; // 1.0 for full sheets, utilizationPct/100 for partial last sheet
  cost: number;
}

export interface EdgingBillingLine {
  edgeTypeId: number;
  name: string;
  thickness: number;
  color: string;
  totalMeters: number; // exact meters used (with overhang if configured)
  netMeters: number;
  rollLengthM: number; // e.g. 20m
  rollsNeeded: number; // Math.ceil(totalMeters / rollLengthM) — ALWAYS integer rolls!
  pricePerRoll: number;
  totalCost: number; // rollsNeeded * pricePerRoll (integral!)
}

export interface MaterialCostSummary {
  materialId: string;
  materialName: string;
  roomName: string;
  furnitureName: string;
  thickness: number;
  pricePerSheet: number;
  sheetsCount: number; // integer physical sheets touched
  billableSheetsEquivalent: number; // e.g. 1.50 when 2nd sheet is 50% used
  sheetLines: SheetBillingLine[];
  mdfCost: number;
  edgingLines: EdgingBillingLine[];
  edgingCost: number;
  totalMetersEdging: number;
  totalRollsEdging: number;
}

export interface FurnitureBudgetSummary {
  roomName: string;
  furnitureName: string;
  materials: MaterialCostSummary[];
  hardware: ProjectHardwareUsage[];
  totalPhysicalSheets: number;
  totalBillableSheets: number;
  mdfCost: number;
  edgingMeters: number;
  edgingRolls: number;
  edgingCost: number;
  hardwareCost: number;
  grandTotal: number;
}

export interface RoomBudgetSummary {
  roomName: string;
  furnitures: FurnitureBudgetSummary[];
  totalPhysicalSheets: number;
  mdfCost: number;
  edgingMeters: number;
  edgingRolls: number;
  edgingCost: number;
  hardwareCost: number;
  grandTotal: number;
}

export interface ProjectBudgetSummary {
  rooms: RoomBudgetSummary[];
  totalPhysicalSheets: number;
  totalBillableSheets: number;
  mdfCost: number;
  edgingMeters: number;
  edgingRolls: number;
  edgingCost: number;
  hardwareCost: number;
  grandTotal: number;
}

export function matchMdfPrice(
  material: Material2D,
  catalogMdf: CatalogMdfItem[]
): number {
  if (typeof material.pricePerSheet === 'number' && material.pricePerSheet > 0) {
    return material.pricePerSheet;
  }
  const lower = material.name.toLowerCase();
  const exact = catalogMdf.find(
    (c) => c.name.toLowerCase() === lower && Math.abs(c.thickness - material.thickness) < 0.5
  );
  if (exact) return exact.pricePerSheet;

  const byKeywordAndThick = catalogMdf.find(
    (c) =>
      Math.abs(c.thickness - material.thickness) < 0.5 &&
      (lower.includes(c.name.toLowerCase().split(' ')[0]) ||
        c.name.toLowerCase().includes(lower.split(' ')[0]))
  );
  if (byKeywordAndThick) return byKeywordAndThick.pricePerSheet;

  const byThick = catalogMdf.find((c) => Math.abs(c.thickness - material.thickness) < 0.5);
  if (byThick) return byThick.pricePerSheet;

  return catalogMdf[0]?.pricePerSheet ?? 280;
}

export function matchEdgingCatalog(
  name: string,
  thickness: number,
  catalogEdging: CatalogEdgingItem[],
  fallbackRollLength = 20,
  fallbackPrice = 45
): { rollLengthM: number; pricePerRoll: number } {
  const lower = name.toLowerCase();
  const exact = catalogEdging.find(
    (e) =>
      e.name.toLowerCase() === lower || Math.abs(e.thickness - thickness) < 0.25
  );
  if (exact) {
    return {
      rollLengthM: exact.rollLengthM > 0 ? exact.rollLengthM : fallbackRollLength,
      pricePerRoll: Math.max(0, exact.pricePerRoll),
    };
  }
  return { rollLengthM: fallbackRollLength, pricePerRoll: fallbackPrice };
}

/**
 * Computes exact cost for a MaterialCutResult following the user's business rules:
 * 1. MDF Sheets:
 *    - Full sheets (1 .. N-1) are billed at 100% of pricePerSheet.
 *    - The last (least-utilized) sheet is billed PROPORTIONALLY to its used % (e.g., 50% used -> 0.5 * pricePerSheet).
 * 2. Edgebanding (Fita de Borda):
 *    - Always measured in exact METERS (not percentages).
 *    - Rolls needed = Math.ceil(totalMeters / rollLengthM) (default 20m/roll; e.g. 26m -> 2 rolls).
 *    - Billed at FULL ROLL value (rollsNeeded * pricePerRoll).
 */
export function computeMaterialCost(
  material: Material2D,
  result: MaterialCutResult,
  catalog: PricingCatalog
): MaterialCostSummary {
  const pricePerSheet = matchMdfPrice(material, catalog.mdf);
  const fullSheets = result.sheets.filter((s) => s.type === 'SHEET');

  // Identify the least-utilized full sheet as the partial/last sheet for proportional billing
  let partialSheetIdx = -1;
  if (fullSheets.length > 0) {
    let minUtil = Infinity;
    for (let i = 0; i < fullSheets.length; i++) {
      if (fullSheets[i].utilizationPct < minUtil) {
        minUtil = fullSheets[i].utilizationPct;
        partialSheetIdx = i;
      }
    }
  }

  const sheetLines: SheetBillingLine[] = fullSheets.map((s, idx) => {
    const isLastPartial = idx === partialSheetIdx;
    const rawFrac = Math.max(0, Math.min(1, s.utilizationPct / 100));
    // Full sheets before the last partial sheet are billed 100%; the partial last sheet is billed proportionally to usage!
    const billableFraction = isLastPartial ? rawFrac : 1;
    const cost = Math.round(billableFraction * pricePerSheet * 100) / 100;
    return {
      sheetIndex: s.index,
      type: s.type,
      utilizationPct: s.utilizationPct,
      billableFraction,
      cost,
    };
  });

  const billableSheetsEquivalent = sheetLines.reduce((a, l) => a + l.billableFraction, 0);
  const mdfCost = Math.round(sheetLines.reduce((a, l) => a + l.cost, 0) * 100) / 100;

  // Edging: exact meters -> ceiling integer rolls -> FULL roll price!
  const edgeTypeById = new Map(material.edgingTypes.map((e) => [e.id, e]));
  const edgingLines: EdgingBillingLine[] = result.stats.edgingSummary.map((es) => {
    const et = edgeTypeById.get(es.edgeTypeId);
    const matched = matchEdgingCatalog(es.name, es.thickness, catalog.edging);
    const rollLengthM = et?.rollLengthM && et.rollLengthM > 0 ? et.rollLengthM : matched.rollLengthM;
    const pricePerRoll =
      typeof et?.pricePerRoll === 'number' && et.pricePerRoll > 0
        ? et.pricePerRoll
        : matched.pricePerRoll;

    const totalMeters = es.withOverhangLengthM;
    const rollsNeeded = totalMeters > 0 ? Math.ceil(totalMeters / rollLengthM) : 0;
    const totalCost = Math.round(rollsNeeded * pricePerRoll * 100) / 100;

    return {
      edgeTypeId: es.edgeTypeId,
      name: es.name,
      thickness: es.thickness,
      color: es.color,
      totalMeters,
      netMeters: es.netLengthM,
      rollLengthM,
      rollsNeeded,
      pricePerRoll,
      totalCost,
    };
  });

  const edgingCost = Math.round(edgingLines.reduce((a, e) => a + e.totalCost, 0) * 100) / 100;
  const totalMetersEdging = edgingLines.reduce((a, e) => a + e.totalMeters, 0);
  const totalRollsEdging = edgingLines.reduce((a, e) => a + e.rollsNeeded, 0);

  return {
    materialId: material.id,
    materialName: material.name,
    roomName: material.roomName?.trim() || 'Ambiente Geral',
    furnitureName: material.furnitureName?.trim() || material.name,
    thickness: material.thickness,
    pricePerSheet,
    sheetsCount: fullSheets.length,
    billableSheetsEquivalent,
    sheetLines,
    mdfCost,
    edgingLines,
    edgingCost,
    totalMetersEdging,
    totalRollsEdging,
  };
}

/**
 * Aggregates costs by Room -> Furniture -> Grand Total across all materials and hardware!
 */
export function computeProjectBudget(
  materials: Material2D[],
  resultsByMat: Record<string, MaterialCutResult>,
  catalog: PricingCatalog,
  hardwareUsage: ProjectHardwareUsage[]
): ProjectBudgetSummary {
  const roomMap = new Map<string, Map<string, FurnitureBudgetSummary>>();

  const ensureFurniture = (room: string, furn: string): FurnitureBudgetSummary => {
    const rName = room.trim() || 'Ambiente Geral';
    const fName = furn.trim() || 'Móvel Geral';
    let furnMap = roomMap.get(rName);
    if (!furnMap) {
      furnMap = new Map();
      roomMap.set(rName, furnMap);
    }
    let f = furnMap.get(fName);
    if (!f) {
      f = {
        roomName: rName,
        furnitureName: fName,
        materials: [],
        hardware: [],
        totalPhysicalSheets: 0,
        totalBillableSheets: 0,
        mdfCost: 0,
        edgingMeters: 0,
        edgingRolls: 0,
        edgingCost: 0,
        hardwareCost: 0,
        grandTotal: 0,
      };
      furnMap.set(fName, f);
    }
    return f;
  };

  for (const mat of materials) {
    const res = resultsByMat[mat.id];
    if (!res) continue;
    const cost = computeMaterialCost(mat, res, catalog);
    const f = ensureFurniture(cost.roomName, cost.furnitureName);
    f.materials.push(cost);
    f.totalPhysicalSheets += cost.sheetsCount;
    f.totalBillableSheets += cost.billableSheetsEquivalent;
    f.mdfCost = Math.round((f.mdfCost + cost.mdfCost) * 100) / 100;
    f.edgingMeters += cost.totalMetersEdging;
    f.edgingRolls += cost.totalRollsEdging;
    f.edgingCost = Math.round((f.edgingCost + cost.edgingCost) * 100) / 100;
  }

  for (const hw of hardwareUsage) {
    if (hw.qty <= 0) continue;
    const f = ensureFurniture(hw.roomName, hw.furnitureName);
    f.hardware.push(hw);
    f.hardwareCost = Math.round((f.hardwareCost + hw.qty * hw.unitPrice) * 100) / 100;
  }

  const rooms: RoomBudgetSummary[] = [];
  for (const [roomName, furnMap] of roomMap.entries()) {
    const furnitures = Array.from(furnMap.values()).map((f) => ({
      ...f,
      grandTotal: Math.round((f.mdfCost + f.edgingCost + f.hardwareCost) * 100) / 100,
    }));
    rooms.push({
      roomName,
      furnitures,
      totalPhysicalSheets: furnitures.reduce((a, f) => a + f.totalPhysicalSheets, 0),
      mdfCost: Math.round(furnitures.reduce((a, f) => a + f.mdfCost, 0) * 100) / 100,
      edgingMeters: furnitures.reduce((a, f) => a + f.edgingMeters, 0),
      edgingRolls: furnitures.reduce((a, f) => a + f.edgingRolls, 0),
      edgingCost: Math.round(furnitures.reduce((a, f) => a + f.edgingCost, 0) * 100) / 100,
      hardwareCost: Math.round(furnitures.reduce((a, f) => a + f.hardwareCost, 0) * 100) / 100,
      grandTotal: Math.round(furnitures.reduce((a, f) => a + f.grandTotal, 0) * 100) / 100,
    });
  }

  return {
    rooms,
    totalPhysicalSheets: rooms.reduce((a, r) => a + r.totalPhysicalSheets, 0),
    totalBillableSheets: rooms.reduce(
      (a, r) => a + r.furnitures.reduce((b, f) => b + f.totalBillableSheets, 0),
      0
    ),
    mdfCost: Math.round(rooms.reduce((a, r) => a + r.mdfCost, 0) * 100) / 100,
    edgingMeters: rooms.reduce((a, r) => a + r.edgingMeters, 0),
    edgingRolls: rooms.reduce((a, r) => a + r.edgingRolls, 0),
    edgingCost: Math.round(rooms.reduce((a, r) => a + r.edgingCost, 0) * 100) / 100,
    hardwareCost: Math.round(rooms.reduce((a, r) => a + r.hardwareCost, 0) * 100) / 100,
    grandTotal: Math.round(rooms.reduce((a, r) => a + r.grandTotal, 0) * 100) / 100,
  };
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
