export type DimensionUnit = 'MM' | 'CM' | 'IN_DEC' | 'IN_FRAC';

export type CutAlgorithm =
  | 'OPTIMAL'
  | 'LENGTH'
  | 'WIDTH'
  | 'LITE_LENGTH'
  | 'LITE_WIDTH';

export type StripesSorting =
  | 'BIG_TO_SMALL'
  | 'SMALL_TO_BIG'
  | 'BIG_INSIDE'
  | 'SMALL_INSIDE';

export type StartCorner =
  | 'LEFT_TOP'
  | 'LEFT_BOTTOM'
  | 'RIGHT_TOP'
  | 'RIGHT_BOTTOM';

export type LayoutColorMode = 'COLORED' | 'GRAYSCALE' | 'WHITE';

export type PageFormat = 'A4' | 'LETTER';

export type LanguageCode = 'pt-BR' | 'en' | 'es';

export interface PanelMargins {
  allTheSame: boolean;
  margin: number; // mm
  l1: number; // top edge (along length)
  l2: number; // bottom edge (along length)
  w1: number; // left edge (along width)
  w2: number; // right edge (along width)
}

export interface EdgeType {
  id: number; // 1, 2, 3... (0 = none)
  name: string;
  thickness: number; // mm (e.g. 0.45, 1.0, 2.0)
  color: string;
  lineStyle: 'solid' | 'dashed' | 'double';
  preMilling: boolean; // deduct thickness / apply extra processing to cut size
  preMillingValue: number; // mm (if > 0, replaces or adjusts cut size)
  overHang: boolean; // add overhang allowance for tape length calculation
  overHangValue: number; // mm per edge or per end
  overHangTwoEnds: boolean;
  rollLengthM?: number; // meters per roll (default 20m)
  pricePerRoll?: number; // BRL per full roll
}

export interface GrooveType {
  id: number; // 1, 2... (0 = none)
  name: string;
  width: number; // mm (e.g. 6)
  depth: number; // mm (e.g. 8)
  offset: number; // mm from edge (e.g. 15)
  color: string;
}

export interface PartSides {
  l1: number; // EdgeType/GrooveType id (0 = none) — Top (Length side 1)
  l2: number; // Bottom (Length side 2)
  w1: number; // Left (Width side 1)
  w2: number; // Right (Width side 2)
}

export interface Part2D {
  id: number;
  length: number; // mm (finished / nominal)
  width: number; // mm (finished / nominal)
  qty: number;
  allowRotate: boolean;
  name: string;
  barcode: string;
  color: string;
  edging: PartSides;
  grooving: PartSides;
  additionalProcessing: boolean;
}

export interface Remnant2D {
  id: number;
  length: number; // mm
  width: number; // mm
  qty: number;
  margins: PanelMargins;
  label?: string;
}

export interface Material2D {
  id: string;
  name: string;
  roomName?: string; // e.g. "Cozinha", "Quarto Casal"
  furnitureName?: string; // e.g. "Armário Aéreo 4 Portas"
  pricePerSheet?: number; // BRL per full sheet
  thickness: number; // mm
  density: number; // kg/m³ (e.g. 720 for MDF)
  sheetLength: number; // mm
  sheetWidth: number; // mm
  margins: PanelMargins;
  blade: number; // kerf in mm
  algorithm: CutAlgorithm;
  stripesSorting: StripesSorting;
  startCorner: StartCorner;
  snipsCutFirst: boolean;
  sable: boolean; // head-cut / trim constraint
  sableSize: number; // mm
  minOffcutLength: number; // mm for reusable remnant
  minOffcutWidth: number; // mm
  minOffcutAreaSqM: number; // m² threshold (NSnips_SQ_Limit)
  parts: Part2D[];
  remnants: Remnant2D[];
  edgingTypes: EdgeType[];
  groovingTypes: GrooveType[];
}

export interface OrderInfo {
  orderId: string;
  client: string;
  manager: string;
  dateOfOrder: string;
  dateOfReady: string;
  info: string;
  numberOfSets: number;
}

export interface PlacedPart {
  uid: string;
  partId: number;
  instanceIndex: number; // 1..qty
  name: string;
  barcode: string;
  x: number; // mm from sheet left
  y: number; // mm from sheet top
  length: number; // rendered width along X (cut size)
  width: number; // rendered height along Y (cut size)
  nominalLength: number;
  nominalWidth: number;
  cutLength: number;
  cutWidth: number;
  rotated: boolean;
  allowRotate: boolean;
  color: string;
  edging: PartSides; // in part's unrotated local frame
  grooving: PartSides;
  cutDone: boolean; // Workshop Cutting Mode status
}

export interface CutLineSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  direction: 'H' | 'V';
  level: number; // guillotine level (1 = primary strip, 2 = cross cut, 3+ = subcut)
  isTrim?: boolean;
}

export interface OffcutRect {
  id: string;
  x: number;
  y: number;
  length: number;
  width: number;
  areaSqM: number;
  usable: boolean; // meets minOffcutLength/Width/Area
  savedToStock?: boolean;
}

export interface CutSheetResult {
  id: string;
  index: number; // 1-based sheet index
  type: 'SHEET' | 'REMNANT';
  remnantId?: number;
  length: number;
  width: number;
  margins: PanelMargins;
  algorithmUsed: CutAlgorithm;
  parts: PlacedPart[];
  cuts: CutLineSegment[];
  offcuts: OffcutRect[];
  usedAreaSqM: number;
  totalAreaSqM: number;
  usableOffcutAreaSqM: number;
  wasteAreaSqM: number;
  utilizationPct: number;
  totalCutLengthM: number;
  groupKey: string; // identical layouts share key for ×N grouping
}

export interface EdgingSummaryItem {
  edgeTypeId: number;
  name: string;
  thickness: number;
  color: string;
  count: number;
  netLengthM: number;
  withOverhangLengthM: number;
}

export interface GroovingSummaryItem {
  grooveTypeId: number;
  name: string;
  width: number;
  depth: number;
  offset: number;
  color: string;
  count: number;
  totalLengthM: number;
}

export interface CutStatistics {
  sheetsCount: number;
  usedRemnantsCount: number;
  totalPartsRequested: number;
  totalPartsPlaced: number;
  unplacedParts: { partId: number; name: string; missingQty: number; reason: string }[];
  sheetsAreaSqM: number;
  usedRemnantsAreaSqM: number;
  totalStockAreaSqM: number;
  partsAreaSqM: number;
  partsCutAreaSqM: number;
  usableOffcutsAreaSqM: number;
  usableOffcutsCount: number;
  wasteAreaSqM: number;
  wastePct: number;
  utilizationPct: number;
  totalCutsCount: number;
  totalCutsLengthM: number;
  edgingSummary: EdgingSummaryItem[];
  groovingSummary: GroovingSummaryItem[];
  estimatedWeightKg: number;
}

export interface MaterialCutResult {
  materialId: string;
  computedAt: number;
  sheets: CutSheetResult[];
  stats: CutStatistics;
}

// ---------- 1D Linear Cutting ----------
export interface LinearStockBar {
  id: string;
  length: number; // mm
  qty: number; // 0 = unlimited for primary bar
  isRemnant: boolean;
  label: string;
}

export interface LinearPart1D {
  id: number;
  length: number; // mm
  qty: number;
  name: string;
  angleLeft?: number; // degrees, default 90
  angleRight?: number;
  color: string;
}

export interface LinearPlacedPiece {
  uid: string;
  partId: number;
  name: string;
  x: number;
  length: number;
  color: string;
  cutDone: boolean;
}

export interface LinearBarResult {
  id: string;
  index: number;
  stockLength: number;
  isRemnant: boolean;
  trimStart: number;
  trimEnd: number;
  pieces: LinearPlacedPiece[];
  remainder: number;
  usableRemainder: boolean;
  utilizationPct: number;
  groupKey: string;
}

export interface LinearOrder1D {
  name: string;
  blade: number; // kerf mm
  trimStart: number;
  trimEnd: number;
  minRemnant: number;
  remnantsFirst: boolean;
  stocks: LinearStockBar[];
  parts: LinearPart1D[];
}

export interface LinearCutResult {
  bars: LinearBarResult[];
  totalBarsUsed: number;
  totalRemnantsUsed: number;
  totalStockLengthM: number;
  totalPartsLengthM: number;
  totalRemainderM: number;
  usableRemainderM: number;
  wastePct: number;
  utilizationPct: number;
  totalCuts: number;
  unplaced: { partId: number; name: string; missingQty: number }[];
}

// ---------- Export & Label Settings ----------
export interface PdfSettings {
  pageFormat: PageFormat;
  colorMode: LayoutColorMode;
  resultsPage: boolean;
  remnantsList: boolean;
  partsList: boolean;
  partsListEdging: boolean;
  partsListGrooves: boolean;
  cutSizePartsList: boolean;
  cuttingLayouts: boolean;
  cuttingLayoutsEdging: boolean;
  cuttingLayoutsGrooves: boolean;
  cuttingLayoutsDescription: boolean;
  cuttingLayoutsRests: boolean;
  cuttingLayoutsRestsSizes: boolean;
  groupIdenticalSheets: boolean;
}

export interface DxfOptions {
  contour: boolean;
  parts: boolean;
  cuts: boolean;
  rests: boolean;
  texts: boolean;
  grooves: boolean;
  colored: boolean;
  optimizeCuts: boolean;
  startPoint: StartCorner;
  direction: 'HORZ' | 'VERT';
}

export interface KdtExportOptions {
  format: 'KDT' | 'KS828';
  exportSheets: boolean;
  exportRemnants: boolean;
  labelParts: boolean;
  labelRemnants: boolean;
  minRestLength: number;
  minRestWidth: number;
}

export type LabelElementType =
  | 'Text'
  | 'Rectangle'
  | 'Line'
  | 'EdgingLine'
  | 'SlotLine'
  | 'BarCode';

export type LabelTextField =
  | 'Order_Customer'
  | 'Order_Order'
  | 'Order_Manager'
  | 'Order_Material'
  | 'Order_Material_Thick'
  | 'Order_Date'
  | 'Order_Ready_Date'
  | 'Part_ID'
  | 'Part_Qty'
  | 'Part_Size'
  | 'Part_Size_with_processing'
  | 'Part_Description'
  | 'Edging_Summary'
  | 'Users_Text';

export interface LabelElement {
  id: string;
  type: LabelElementType;
  x: number; // mm
  y: number; // mm
  width: number; // mm
  height: number; // mm
  rotation: number; // 0 | 90
  color: string;
  filled?: boolean;
  strokeWidth?: number;
  text?: string;
  field?: LabelTextField;
  fontSize?: number; // pt
  alignH?: 'left' | 'center' | 'right';
  side?: 'L1' | 'L2' | 'W1' | 'W2';
}

export interface LabelTemplate {
  name: string;
  widthMm: number;
  heightMm: number;
  dpi: number;
  columns: number;
  rows: number;
  elements: LabelElement[];
}

// ---------- Catalog & Budgeting ----------
export type HardwareCategory =
  | 'puxador'
  | 'corredica'
  | 'dobradica'
  | 'sapata'
  | 'outros';

export interface CatalogMdfItem {
  id: string;
  name: string;
  thickness: number; // mm
  sheetLength: number; // mm
  sheetWidth: number; // mm
  pricePerSheet: number; // R$
}

export interface CatalogEdgingItem {
  id: string;
  name: string;
  thickness: number; // mm
  rollLengthM: number; // meters per roll (default 20)
  pricePerRoll: number; // R$ per full roll
  color: string;
}

export interface CatalogHardwareItem {
  id: string;
  category: HardwareCategory;
  name: string;
  unit: string; // 'un', 'par', 'kit', 'm'
  unitPrice: number; // R$
}

export interface ProjectHardwareUsage {
  id: string;
  catalogItemId?: string;
  category: HardwareCategory;
  name: string;
  roomName: string;
  furnitureName: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

export interface PricingCatalog {
  mdf: CatalogMdfItem[];
  edging: CatalogEdgingItem[];
  hardware: CatalogHardwareItem[];
}

export interface Order2D {
  version: string;
  units: DimensionUnit;
  language: LanguageCode;
  layoutColorMode: LayoutColorMode;
  info: OrderInfo;
  activeMaterialIndex: number;
  materials: Material2D[];
  catalog: PricingCatalog;
  hardwareUsage: ProjectHardwareUsage[];
  linear1D: LinearOrder1D;
  pdfSettings: PdfSettings;
  dxfOptions: DxfOptions;
  kdtOptions: KdtExportOptions;
  labelTemplate: LabelTemplate;
}
