import React, { useState } from 'react';
import type {
  CutAlgorithm,
  DimensionUnit,
  Material2D,
  Part2D,
  PartSides,
  PricingCatalog,
  StartCorner,
  StripesSorting,
} from '../types/models';
import { PART_PALETTE, SHEET_PRESETS } from '../data/defaults';
import { formatDim, fromMm, getPartCutSize, parseDimensionToMm, unitLabel } from '../utils/units';
import {
  Plus,
  Trash2,
  Copy,
  RotateCw,
  Lock,
  Upload,
  Layers,
  Scissors,
  SlidersHorizontal,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  mapRowsToParts,
  parseSpreadsheetPreview,
  type ColumnMapping,
  type SpreadsheetPreview,
} from '../exporters/excelCutxExporter';

interface PartsPanelProps {
  materials: Material2D[];
  activeMaterialIndex: number;
  catalog: PricingCatalog;
  unit: DimensionUnit;
  numberOfSets: number;
  onSelectMaterial: (idx: number) => void;
  onAddMaterial: () => void;
  onDeleteMaterial: (idx: number) => void;
  onUpdateMaterial: (mat: Material2D) => void;
  onUpdateSets: (sets: number) => void;
  onOptimize: () => void;
  onLoadSample?: () => void;
}

export const PartsPanel: React.FC<PartsPanelProps> = ({
  materials,
  activeMaterialIndex,
  catalog,
  unit,
  numberOfSets,
  onSelectMaterial,
  onAddMaterial,
  onDeleteMaterial,
  onUpdateMaterial,
  onUpdateSets,
  onOptimize,
  onLoadSample,
}) => {
  const mat = materials[activeMaterialIndex];
  const uLabel = unitLabel(unit);

  // Quick-add form state (starts clean/empty)
  const [newL, setNewL] = useState('');
  const [newW, setNewW] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newName, setNewName] = useState('');
  const [newRot, setNewRot] = useState(true);
  const [mobileParamsOpen, setMobileParamsOpen] = useState(false);

  // Edging/Grooving modal for a specific part
  const [editingPartId, setEditingPartId] = useState<number | null>(null);
  const editingPart = mat.parts.find((p) => p.id === editingPartId) || null;

  // Spreadsheet import modal state
  const [importPreview, setImportPreview] = useState<SpreadsheetPreview | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    lengthCol: 0,
    widthCol: 1,
    qtyCol: 2,
    nameCol: 3,
    rotateCol: -1,
    edgeL1Col: -1,
    edgeL2Col: -1,
    edgeW1Col: -1,
    edgeW2Col: -1,
    skipFirstRow: true,
  });

  const handleAddPart = (e: React.FormEvent) => {
    e.preventDefault();
    const length = parseDimensionToMm(newL, unit);
    const width = parseDimensionToMm(newW, unit);
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    if (length <= 0 || width <= 0) return;

    const nextId = mat.parts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const part: Part2D = {
      id: nextId,
      length,
      width,
      qty,
      allowRotate: newRot,
      name: newName.trim() || `Peça #${nextId}`,
      barcode: `P-${String(nextId).padStart(3, '0')}`,
      color: PART_PALETTE[(nextId - 1) % PART_PALETTE.length],
      edging: { l1: 0, l2: 0, w1: 0, w2: 0 },
      grooving: { l1: 0, l2: 0, w1: 0, w2: 0 },
      additionalProcessing: false,
    };

    onUpdateMaterial({ ...mat, parts: [...mat.parts, part] });
    setNewL('');
    setNewW('');
    setNewQty('1');
    setNewName('');
  };

  const updatePart = (id: number, patch: Partial<Part2D>) => {
    onUpdateMaterial({
      ...mat,
      parts: mat.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const duplicatePart = (part: Part2D) => {
    const nextId = mat.parts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const copy: Part2D = {
      ...structuredClone(part),
      id: nextId,
      barcode: `P-${String(nextId).padStart(3, '0')}`,
      color: PART_PALETTE[(nextId - 1) % PART_PALETTE.length],
    };
    onUpdateMaterial({ ...mat, parts: [...mat.parts, copy] });
  };

  const deletePart = (id: number) => {
    onUpdateMaterial({
      ...mat,
      parts: mat.parts.filter((p) => p.id !== id),
    });
  };

  const cycleSide = (
    part: Part2D,
    kind: 'edging' | 'grooving',
    side: keyof PartSides
  ) => {
    const types = kind === 'edging' ? mat.edgingTypes : mat.groovingTypes;
    const ids = [0, ...types.map((t) => t.id)];
    const cur = part[kind][side];
    const next = ids[(ids.indexOf(cur) + 1) % ids.length];
    updatePart(part.id, {
      [kind]: { ...part[kind], [side]: next },
    });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const preview = await parseSpreadsheetPreview(file);
    setImportFile(file);
    setImportPreview(preview);
    e.target.value = '';
  };

  const confirmSpreadsheetImport = (replaceExisting: boolean) => {
    if (!importPreview) return;
    const startId = replaceExisting
      ? 1
      : mat.parts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const imported = mapRowsToParts(importPreview.rows, mapping, startId);
    onUpdateMaterial({
      ...mat,
      parts: replaceExisting ? imported : [...mat.parts, ...imported],
    });
    setImportPreview(null);
    setImportFile(null);
  };

  const renderSideBadges = (sides: PartSides, kind: 'edging' | 'grooving') => {
    const list = kind === 'edging' ? mat.edgingTypes : mat.groovingTypes;
    const colorOf = (id: number) => list.find((t) => t.id === id)?.color || '#334155';
    return (
      <div className="flex items-center gap-0.5">
        {(['l1', 'l2', 'w1', 'w2'] as const).map((s) => {
          const val = sides[s];
          return (
            <span
              key={s}
              style={{
                backgroundColor: val ? colorOf(val) : 'transparent',
                borderColor: val ? colorOf(val) : '#334155',
              }}
              className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center border ${
                val ? 'text-white' : 'text-slate-600'
              }`}
              title={`${s.toUpperCase()}: ${val ? list.find((t) => t.id === val)?.name : 'Nenhum'}`}
            >
              {s.toUpperCase()}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* LEFT SIDEBAR: Sheet & Cutting Parameters */}
      <div className="xl:col-span-4 space-y-4">
        {/* Material Tabs */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-600" />
              Materiais do Pedido
            </h2>
            <button
              type="button"
              onClick={onAddMaterial}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-600 font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Novo
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {materials.map((mItem, idx) => (
              <div
                key={mItem.id}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs border transition ${
                  idx === activeMaterialIndex
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800'
                }`}
              >
                <button type="button" onClick={() => onSelectMaterial(idx)}>
                  {mItem.name} ({mItem.thickness}mm)
                </button>
                {materials.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteMaterial(idx)}
                    className="ml-1 text-slate-500 hover:text-rose-600"
                    title="Remover material"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Nome do Material</label>
              <input
                type="text"
                list="parts-catalog-mdf"
                value={mat.name}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = catalog.mdf.find((c) => c.name === val);
                  onUpdateMaterial(
                    match
                      ? {
                          ...mat,
                          name: match.name,
                          thickness: match.thickness,
                          sheetLength: match.sheetLength,
                          sheetWidth: match.sheetWidth,
                          pricePerSheet: match.pricePerSheet,
                        }
                      : { ...mat, name: val }
                  );
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 outline-none"
              />
              <datalist id="parts-catalog-mdf">
                {catalog.mdf.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Espess. (mm)</label>
              <input
                type="number"
                step="0.5"
                value={mat.thickness}
                onChange={(e) =>
                  onUpdateMaterial({ ...mat, thickness: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Ambiente</label>
              <input
                type="text"
                value={mat.roomName || ''}
                placeholder="Ex: Cozinha"
                onChange={(e) => onUpdateMaterial({ ...mat, roomName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Móvel</label>
              <input
                type="text"
                value={mat.furnitureName || ''}
                placeholder="Ex: Armário"
                onChange={(e) => onUpdateMaterial({ ...mat, furnitureName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Chapa (R$)</label>
              <input
                type="number"
                step="1"
                value={mat.pricePerSheet ?? ''}
                placeholder="Catálogo"
                onChange={(e) =>
                  onUpdateMaterial({
                    ...mat,
                    pricePerSheet: e.target.value ? parseFloat(e.target.value) : undefined,
                  })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Sheet Size & Margins (collapsible on mobile for faster part entry) */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileParamsOpen((o) => !o)}
              className="flex items-center gap-2 text-sm font-semibold text-slate-900 xl:cursor-default"
            >
              <SlidersHorizontal className="w-4 h-4 text-amber-600" />
              <span>Parâmetros da Chapa & Corte</span>
              <span className="xl:hidden text-slate-500">
                {mobileParamsOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>
            <span className="text-[11px] text-slate-500 font-mono shrink-0">
              {formatDim(mat.sheetLength, unit)}×{formatDim(mat.sheetWidth, unit)} {uLabel}
            </span>
          </div>

          <div className={`${mobileParamsOpen ? 'block' : 'hidden xl:block'} space-y-3`}>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Predefinição de Chapa</label>
            <select
              value=""
              onChange={(e) => {
                const preset = SHEET_PRESETS[Number(e.target.value)];
                if (preset) {
                  onUpdateMaterial({
                    ...mat,
                    sheetLength: preset.length,
                    sheetWidth: preset.width,
                  });
                }
              }}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:border-amber-500 outline-none"
            >
              <option value="">Selecionar chapa padrão...</option>
              {SHEET_PRESETS.map((pr, idx) => (
                <option key={pr.label} value={idx}>
                  {pr.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Comprimento Chapa ({uLabel})
              </label>
              <input
                type="number"
                step="any"
                value={Math.round(fromMm(mat.sheetLength, unit) * 100) / 100}
                onChange={(e) =>
                  onUpdateMaterial({
                    ...mat,
                    sheetLength: parseDimensionToMm(e.target.value, unit),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Largura Chapa ({uLabel})
              </label>
              <input
                type="number"
                step="any"
                value={Math.round(fromMm(mat.sheetWidth, unit) * 100) / 100}
                onChange={(e) =>
                  onUpdateMaterial({
                    ...mat,
                    sheetWidth: parseDimensionToMm(e.target.value, unit),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Serra / Kerf ({uLabel})
              </label>
              <input
                type="number"
                step="0.1"
                value={Math.round(fromMm(mat.blade, unit) * 100) / 100}
                onChange={(e) =>
                  onUpdateMaterial({
                    ...mat,
                    blade: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Conjuntos (×N)</label>
              <input
                type="number"
                min={1}
                value={numberOfSets}
                onChange={(e) => onUpdateSets(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
          </div>

          {/* Trim Margins */}
          <div className="pt-1 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-700 font-medium">Refilo / Margens ({uLabel})</label>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mat.margins.allTheSame}
                  onChange={(e) =>
                    onUpdateMaterial({
                      ...mat,
                      margins: { ...mat.margins, allTheSame: e.target.checked },
                    })
                  }
                  className="accent-amber-500"
                />
                Iguais nos 4 lados
              </label>
            </div>
            {mat.margins.allTheSame ? (
              <input
                type="number"
                step="any"
                value={Math.round(fromMm(mat.margins.margin, unit) * 100) / 100}
                onChange={(e) => {
                  const v = Math.max(0, parseDimensionToMm(e.target.value, unit));
                  onUpdateMaterial({
                    ...mat,
                    margins: { ...mat.margins, margin: v, l1: v, l2: v, w1: v, w2: v },
                  });
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            ) : (
              <div className="grid grid-cols-4 gap-1.5">
                {(['l1', 'l2', 'w1', 'w2'] as const).map((k) => (
                  <div key={k}>
                    <label className="block text-[10px] text-slate-500 uppercase">{k}</label>
                    <input
                      type="number"
                      step="any"
                      value={Math.round(fromMm(mat.margins[k], unit) * 100) / 100}
                      onChange={(e) =>
                        onUpdateMaterial({
                          ...mat,
                          margins: {
                            ...mat.margins,
                            [k]: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                          },
                        })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs font-mono text-slate-900"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Algorithm, Stripes Sorting, Start Corner */}
          <div className="pt-1 border-t border-slate-200 space-y-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Algoritmo de Otimização</label>
              <select
                value={mat.algorithm}
                onChange={(e) =>
                  onUpdateMaterial({ ...mat, algorithm: e.target.value as CutAlgorithm })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 outline-none"
              >
                <option value="OPTIMAL">Ótimo (Automático — Melhor Aproveitamento)</option>
                <option value="LENGTH">Por Comprimento (Faixas Horizontais)</option>
                <option value="WIDTH">Por Largura (Faixas Verticais)</option>
                <option value="LITE_LENGTH">Simples Comprimento (2 estágios)</option>
                <option value="LITE_WIDTH">Simples Largura (2 estágios)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Ordenação de Faixas</label>
                <select
                  value={mat.stripesSorting}
                  onChange={(e) =>
                    onUpdateMaterial({
                      ...mat,
                      stripesSorting: e.target.value as StripesSorting,
                    })
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900"
                >
                  <option value="BIG_TO_SMALL">Maior → Menor</option>
                  <option value="SMALL_TO_BIG">Menor → Maior</option>
                  <option value="BIG_INSIDE">Maior no Centro</option>
                  <option value="SMALL_INSIDE">Menor no Centro</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Canto Inicial</label>
                <select
                  value={mat.startCorner}
                  onChange={(e) =>
                    onUpdateMaterial({ ...mat, startCorner: e.target.value as StartCorner })
                  }
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs text-slate-900"
                >
                  <option value="LEFT_TOP">Superior Esquerdo</option>
                  <option value="LEFT_BOTTOM">Inferior Esquerdo</option>
                  <option value="RIGHT_TOP">Superior Direito</option>
                  <option value="RIGHT_BOTTOM">Inferior Direito</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={mat.snipsCutFirst}
                onChange={(e) =>
                  onUpdateMaterial({ ...mat, snipsCutFirst: e.target.checked })
                }
                className="accent-amber-500"
              />
              Usar retalhos em estoque antes de abrir chapas novas ({mat.remnants.length})
            </label>
          </div>

          <button
            type="button"
            onClick={onOptimize}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer"
          >
            <Scissors className="w-4 h-4" />
            Otimizar Plano de Corte
          </button>
          </div>
        </div>
      </div>

      {/* RIGHT MAIN: Parts Quick-Add & Interactive Table */}
      <div className="xl:col-span-8 space-y-4">
        {/* Quick Add Form */}
        <form
          onSubmit={handleAddPart}
          className="bg-white border border-slate-200 rounded-xl p-4"
        >
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Lista de Peças ({mat.parts.length} itens •{' '}
              {mat.parts.reduce((a, p) => a + p.qty * numberOfSets, 0)} peças totais)
            </h2>
            <label className="cursor-pointer text-xs px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 border border-slate-300">
              <Upload className="w-3.5 h-3.5 text-amber-600" />
              Importar XLSX / CSV
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.cutx"
                onChange={handleFileImport}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Comp. ({uLabel})</label>
              <input
                type="text"
                value={newL}
                onChange={(e) => setNewL(e.target.value)}
                placeholder="800"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Larg. ({uLabel})</label>
              <input
                type="text"
                value={newW}
                onChange={(e) => setNewW(e.target.value)}
                placeholder="500"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[11px] text-slate-500 mb-1">Qtd</label>
              <input
                type="number"
                min={1}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 text-sm font-mono text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div className="col-span-2 sm:col-span-4">
              <label className="block text-[11px] text-slate-500 mb-1">Descrição</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Lateral, Porta, Prateleira..."
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm text-slate-900 focus:border-amber-500 outline-none"
              />
            </div>
            <div className="sm:col-span-1 flex flex-col items-center">
              <label className="block text-[11px] text-slate-500 mb-1">Girar</label>
              <button
                type="button"
                onClick={() => setNewRot((r) => !r)}
                className={`w-full py-2 rounded-lg border flex items-center justify-center ${
                  newRot
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-600'
                    : 'bg-slate-50 border-slate-300 text-slate-500'
                }`}
                title={newRot ? 'Rotação livre (sem veio)' : 'Rotação travada (respeita veio)'}
              >
                {newRot ? <RotateCw className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              </button>
            </div>
            <div className="col-span-2 sm:col-span-2">
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Adicionar
              </button>
            </div>
          </div>
        </form>

        {/* Parts Data Table (Desktop) + Touch Cards (Mobile) */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Touch Cards */}
          <div className="md:hidden divide-y divide-slate-200">
            {mat.parts.map((p) => {
              const cs = getPartCutSize(p, mat.edgingTypes);
              const cutDiffers =
                Math.abs(cs.cutLength - p.length) > 0.05 ||
                Math.abs(cs.cutWidth - p.width) > 0.05;
              return (
                <div key={p.id} className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-mono text-xs text-slate-500">#{p.id}</span>
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => updatePart(p.id, { name: e.target.value })}
                        className="min-w-0 flex-1 bg-transparent border-b border-transparent focus:border-amber-500 text-sm font-semibold text-slate-900 outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updatePart(p.id, { allowRotate: !p.allowRotate })}
                        className={`p-2 rounded-lg border ${
                          p.allowRotate
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
                            : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                        }`}
                        title={p.allowRotate ? 'Girar livre' : 'Veio travado'}
                      >
                        {p.allowRotate ? <RotateCw className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicatePart(p)}
                        className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700"
                        title="Duplicar"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePart(p.id)}
                        className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-rose-600"
                        title="Excluir"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Comp. ({uLabel})</label>
                      <input
                        type="number"
                        step="any"
                        value={Math.round(fromMm(p.length, unit) * 100) / 100}
                        onChange={(e) =>
                          updatePart(p.id, { length: parseDimensionToMm(e.target.value, unit) })
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Larg. ({uLabel})</label>
                      <input
                        type="number"
                        step="any"
                        value={Math.round(fromMm(p.width, unit) * 100) / 100}
                        onChange={(e) =>
                          updatePart(p.id, { width: parseDimensionToMm(e.target.value, unit) })
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">Qtd</label>
                      <input
                        type="number"
                        min={1}
                        value={p.qty}
                        onChange={(e) =>
                          updatePart(p.id, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })
                        }
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900 text-center"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className={`text-[11px] font-mono ${cutDiffers ? 'text-amber-600' : 'text-slate-500'}`}>
                      Corte: {formatDim(cs.cutLength, unit)}×{formatDim(cs.cutWidth, unit)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingPartId(p.id)}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700"
                    >
                      <span>Borda/Rasgo</span>
                      {renderSideBadges(p.edging, 'edging')}
                    </button>
                  </div>
                </div>
              );
            })}
            {mat.parts.length === 0 && (
              <div className="px-4 py-10 text-center space-y-2.5 text-xs text-slate-500">
                <p>Nenhuma peça cadastrada. Digite as medidas acima ou importe uma planilha XLSX/CSV.</p>
                {onLoadSample && (
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-700 border border-slate-300 text-xs font-medium cursor-pointer"
                  >
                    Carregar projeto exemplo
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 w-10">#</th>
                  <th className="px-2 py-2.5">Comp. ({uLabel})</th>
                  <th className="px-2 py-2.5">Larg. ({uLabel})</th>
                  <th className="px-2 py-2.5 text-slate-500">Corte</th>
                  <th className="px-2 py-2.5 w-16">Qtd</th>
                  <th className="px-2 py-2.5 w-12 text-center">Veio</th>
                  <th className="px-2 py-2.5">Descrição</th>
                  <th className="px-2 py-2.5">Fita Borda</th>
                  <th className="px-2 py-2.5">Rasgo</th>
                  <th className="px-2 py-2.5 text-right w-20">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {mat.parts.map((p) => {
                  const cs = getPartCutSize(p, mat.edgingTypes);
                  const cutDiffers =
                    Math.abs(cs.cutLength - p.length) > 0.05 ||
                    Math.abs(cs.cutWidth - p.width) > 0.05;
                  return (
                    <tr key={p.id} className="hover:bg-slate-100/70 transition">
                      <td className="px-3 py-2 font-mono text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: p.color }}
                          />
                          {p.id}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="any"
                          value={Math.round(fromMm(p.length, unit) * 100) / 100}
                          onChange={(e) =>
                            updatePart(p.id, {
                              length: parseDimensionToMm(e.target.value, unit),
                            })
                          }
                          className="w-20 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900 focus:border-amber-500 outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          step="any"
                          value={Math.round(fromMm(p.width, unit) * 100) / 100}
                          onChange={(e) =>
                            updatePart(p.id, {
                              width: parseDimensionToMm(e.target.value, unit),
                            })
                          }
                          className="w-20 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900 focus:border-amber-500 outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[11px] whitespace-nowrap">
                        <span className={cutDiffers ? 'text-amber-600' : 'text-slate-500'}>
                          {formatDim(cs.cutLength, unit)}×{formatDim(cs.cutWidth, unit)}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={1}
                          value={p.qty}
                          onChange={(e) =>
                            updatePart(p.id, {
                              qty: Math.max(1, parseInt(e.target.value, 10) || 1),
                            })
                          }
                          className="w-14 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900 text-center"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => updatePart(p.id, { allowRotate: !p.allowRotate })}
                          className={`p-1.5 rounded border ${
                            p.allowRotate
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600'
                              : 'border-amber-500/40 bg-amber-500/10 text-amber-600'
                          }`}
                          title={
                            p.allowRotate
                              ? 'Rotação permitida (clique para travar veio)'
                              : 'Veio travado (clique para permitir girar)'
                          }
                        >
                          {p.allowRotate ? (
                            <RotateCw className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) => updatePart(p.id, { name: e.target.value })}
                          className="w-full min-w-[130px] bg-transparent border border-transparent hover:border-slate-300 focus:border-amber-500 focus:bg-slate-50 rounded px-2 py-1 text-slate-900 outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingPartId(p.id)}
                          className="hover:opacity-80 cursor-pointer"
                          title="Clique para editar Fita de Borda e Rasgos"
                        >
                          {renderSideBadges(p.edging, 'edging')}
                        </button>
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingPartId(p.id)}
                          className="hover:opacity-80 cursor-pointer"
                          title="Clique para editar Rasgos"
                        >
                          {renderSideBadges(p.grooving, 'grooving')}
                        </button>
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => duplicatePart(p)}
                          className="p-1.5 text-slate-500 hover:text-sky-600"
                          title="Duplicar peça"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePart(p.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-600"
                          title="Excluir peça"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {mat.parts.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                      <div className="space-y-2.5">
                        <p>Nenhuma peça cadastrada. Digite as medidas acima ou importe uma planilha XLSX/CSV.</p>
                        {onLoadSample && (
                          <button
                            type="button"
                            onClick={onLoadSample}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-700 border border-slate-300 text-xs font-medium cursor-pointer"
                          >
                            Carregar projeto exemplo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* VISUAL 4-SIDE EDGING & GROOVING MODAL */}
      {editingPart && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingPartId(null)}
        >
          <div
            className="bg-white border border-slate-300 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Fita de Borda & Rasgos — #{editingPart.id} {editingPart.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Final: {formatDim(editingPart.length, unit)} × {formatDim(editingPart.width, unit, true)} •
                  Corte:{' '}
                  {(() => {
                    const cs = getPartCutSize(editingPart, mat.edgingTypes);
                    return `${formatDim(cs.cutLength, unit)} × ${formatDim(cs.cutWidth, unit, true)}`;
                  })()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPartId(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Interactive Part Diagram */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col items-center gap-3">
              {/* L1 Top */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => cycleSide(editingPart, 'edging', 'l1')}
                  className="px-3 py-1 rounded-lg text-xs font-semibold border border-slate-300 hover:border-amber-400 bg-white text-slate-900"
                >
                  L1 Borda:{' '}
                  {editingPart.edging.l1
                    ? mat.edgingTypes.find((e) => e.id === editingPart.edging.l1)?.name
                    : 'Nenhuma'}
                </button>
                <button
                  type="button"
                  onClick={() => cycleSide(editingPart, 'grooving', 'l1')}
                  className="px-2.5 py-1 rounded-lg text-xs border border-slate-300 hover:border-amber-400 bg-white text-amber-700"
                >
                  Rasgo: {editingPart.grooving.l1 ? `#${editingPart.grooving.l1}` : 'Não'}
                </button>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 w-full justify-center">
                {/* W1 Left */}
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleSide(editingPart, 'edging', 'w1')}
                    className="px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border border-slate-300 hover:border-amber-400 bg-white text-slate-900"
                  >
                    W1: {editingPart.edging.w1 ? `T${editingPart.edging.w1}` : '-'}
                  </button>
                  <button
                    type="button"
                    onClick={() => cycleSide(editingPart, 'grooving', 'w1')}
                    className="px-2 sm:px-2.5 py-1 rounded-lg text-[11px] border border-slate-300 text-amber-700 bg-white"
                  >
                    R: {editingPart.grooving.w1 || '-'}
                  </button>
                </div>

                {/* Center Visual Box */}
                <div className="relative flex-1 max-w-52 h-24 sm:h-28 bg-white rounded flex items-center justify-center text-xs font-mono text-slate-700 border border-slate-300">
                  {editingPart.edging.l1 > 0 && (
                    <div
                      className="absolute top-0 left-0 right-0 h-1.5 rounded-t"
                      style={{
                        backgroundColor: mat.edgingTypes.find((e) => e.id === editingPart.edging.l1)
                          ?.color,
                      }}
                    />
                  )}
                  {editingPart.edging.l2 > 0 && (
                    <div
                      className="absolute bottom-0 left-0 right-0 h-1.5 rounded-b"
                      style={{
                        backgroundColor: mat.edgingTypes.find((e) => e.id === editingPart.edging.l2)
                          ?.color,
                      }}
                    />
                  )}
                  {editingPart.edging.w1 > 0 && (
                    <div
                      className="absolute top-0 bottom-0 left-0 w-1.5 rounded-l"
                      style={{
                        backgroundColor: mat.edgingTypes.find((e) => e.id === editingPart.edging.w1)
                          ?.color,
                      }}
                    />
                  )}
                  {editingPart.edging.w2 > 0 && (
                    <div
                      className="absolute top-0 bottom-0 right-0 w-1.5 rounded-r"
                      style={{
                        backgroundColor: mat.edgingTypes.find((e) => e.id === editingPart.edging.w2)
                          ?.color,
                      }}
                    />
                  )}
                  {editingPart.grooving.l1 > 0 && (
                    <div className="absolute top-3 left-2 right-2 border-t-2 border-dashed border-amber-400" />
                  )}
                  {editingPart.grooving.l2 > 0 && (
                    <div className="absolute bottom-3 left-2 right-2 border-t-2 border-dashed border-amber-400" />
                  )}
                  {editingPart.grooving.w1 > 0 && (
                    <div className="absolute left-3 top-2 bottom-2 border-l-2 border-dashed border-amber-400" />
                  )}
                  {editingPart.grooving.w2 > 0 && (
                    <div className="absolute right-3 top-2 bottom-2 border-l-2 border-dashed border-amber-400" />
                  )}
                  <span>
                    {formatDim(editingPart.length, unit)} × {formatDim(editingPart.width, unit)}
                  </span>
                </div>

                {/* W2 Right */}
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => cycleSide(editingPart, 'edging', 'w2')}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 hover:border-amber-400 bg-white text-slate-900"
                  >
                    W2: {editingPart.edging.w2 ? `T${editingPart.edging.w2}` : '-'}
                  </button>
                  <button
                    type="button"
                    onClick={() => cycleSide(editingPart, 'grooving', 'w2')}
                    className="px-2.5 py-1 rounded-lg text-[11px] border border-slate-300 text-amber-700 bg-white"
                  >
                    R: {editingPart.grooving.w2 || '-'}
                  </button>
                </div>
              </div>

              {/* L2 Bottom */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => cycleSide(editingPart, 'edging', 'l2')}
                  className="px-3 py-1 rounded-lg text-xs font-semibold border border-slate-300 hover:border-amber-400 bg-white text-slate-900"
                >
                  L2 Borda:{' '}
                  {editingPart.edging.l2
                    ? mat.edgingTypes.find((e) => e.id === editingPart.edging.l2)?.name
                    : 'Nenhuma'}
                </button>
                <button
                  type="button"
                  onClick={() => cycleSide(editingPart, 'grooving', 'l2')}
                  className="px-2.5 py-1 rounded-lg text-xs border border-slate-300 hover:border-amber-400 bg-white text-amber-700"
                >
                  Rasgo: {editingPart.grooving.l2 ? `#${editingPart.grooving.l2}` : 'Não'}
                </button>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  updatePart(editingPart.id, { edging: { l1: 1, l2: 1, w1: 1, w2: 1 } })
                }
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800"
              >
                4 Lados (Tipo 1)
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePart(editingPart.id, { edging: { l1: 2, l2: 2, w1: 2, w2: 2 } })
                }
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800"
              >
                4 Lados (Tipo 2)
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePart(editingPart.id, {
                    edging: { l1: 0, l2: 0, w1: 0, w2: 0 },
                    grooving: { l1: 0, l2: 0, w1: 0, w2: 0 },
                  })
                }
                className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-rose-700"
              >
                Limpar Tudo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SPREADSHEET COLUMN MAPPING IMPORT MODAL */}
      {importPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setImportPreview(null)}
        >
          <div
            className="bg-white border border-slate-300 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Importar Planilha — {importFile?.name}
              </h3>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {(
                [
                  ['lengthCol', 'Comprimento'],
                  ['widthCol', 'Largura'],
                  ['qtyCol', 'Quantidade'],
                  ['nameCol', 'Descrição'],
                  ['rotateCol', 'Rotação'],
                ] as const
              ).map(([key, label]) => {
                const maxCols = Math.max(1, ...(importPreview.rows.slice(0, 5).map((r) => r.length)));
                return (
                  <div key={key}>
                    <label className="block text-[11px] text-slate-500 mb-1">{label}</label>
                    <select
                      value={mapping[key]}
                      onChange={(e) =>
                        setMapping({ ...mapping, [key]: Number(e.target.value) })
                      }
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-slate-900"
                    >
                      {(key === 'nameCol' || key === 'rotateCol') && (
                        <option value={-1}>Não importar</option>
                      )}
                      {Array.from({ length: maxCols }).map((_, idx) => (
                        <option key={idx} value={idx}>
                          Col {idx + 1} ({importPreview.rows[0]?.[idx]?.slice(0, 12) || '-'})
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={mapping.skipFirstRow}
                onChange={(e) => setMapping({ ...mapping, skipFirstRow: e.target.checked })}
                className="accent-amber-500"
              />
              Ignorar primeira linha (cabeçalho)
            </label>

            <div className="flex-1 overflow-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <tbody>
                  {importPreview.rows.slice(0, 15).map((r, ri) => (
                    <tr
                      key={ri}
                      className={
                        ri === 0 && mapping.skipFirstRow
                          ? 'bg-slate-100 text-slate-500 font-semibold'
                          : 'border-t border-slate-200'
                      }
                    >
                      {r.slice(0, 8).map((cell, ci) => (
                        <td key={ci} className="px-2.5 py-1.5 font-mono">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => confirmSpreadsheetImport(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold"
              >
                Adicionar às Peças Atuais
              </button>
              <button
                type="button"
                onClick={() => confirmSpreadsheetImport(true)}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
              >
                Substituir Lista
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
