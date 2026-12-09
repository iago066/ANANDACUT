import React, { useState } from 'react';
import type {
  CutSheetResult,
  DimensionUnit,
  LayoutColorMode,
  Material2D,
  MaterialCutResult,
  PricingCatalog,
} from '../types/models';
import { computeMaterialCost, formatBRL } from '../engine/pricing';
import { formatArea, formatDim, formatLinearLength } from '../utils/units';
import { SheetCanvas } from './SheetCanvas';
import {
  AlertTriangle,
  Scissors,
  Layers,
  TrendingUp,
  Recycle,
  Ruler,
  Weight,
  Eye,
  PlusCircle,
} from 'lucide-react';

interface ResultsPanelProps {
  material: Material2D;
  catalog: PricingCatalog;
  result: MaterialCutResult | null;
  unit: DimensionUnit;
  colorMode: LayoutColorMode;
  onChangeColorMode: (mode: LayoutColorMode) => void;
  onOptimize: () => void;
  onSaveOffcutsToRemnants: () => void;
}

export const ResultsPanel: React.FC<ResultsPanelProps> = ({
  material,
  catalog,
  result,
  unit,
  colorMode,
  onChangeColorMode,
  onOptimize,
  onSaveOffcutsToRemnants,
}) => {
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [groupIdentical, setGroupIdentical] = useState(true);
  const [showCuts, setShowCuts] = useState(true);
  const [showRests, setShowRests] = useState(true);
  const [showEdging, setShowEdging] = useState(true);
  const [showGrooves, setShowGrooves] = useState(true);

  if (!result || result.sheets.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
        <Scissors className="w-12 h-12 text-amber-600 mx-auto opacity-80" />
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-slate-900">Nenhum Plano de Corte Calculado</h3>
          <p className="text-sm text-slate-500">
            Clique abaixo para executar o otimizador 2D para {material.name}.
          </p>
        </div>
        <button
          type="button"
          onClick={onOptimize}
          className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm cursor-pointer"
        >
          Otimizar Agora
        </button>
      </div>
    );
  }

  const st = result.stats;
  const matCost = computeMaterialCost(material, result, catalog);

  // Build grouped or flat sheet list
  const displayItems: { sheet: CutSheetResult; count: number; indices: number[] }[] = [];
  if (groupIdentical) {
    const map = new Map<string, { sheet: CutSheetResult; count: number; indices: number[] }>();
    for (const s of result.sheets) {
      const ex = map.get(s.groupKey);
      if (ex) {
        ex.count++;
        ex.indices.push(s.index);
      } else {
        const entry = { sheet: s, count: 1, indices: [s.index] };
        map.set(s.groupKey, entry);
        displayItems.push(entry);
      }
    }
  } else {
    for (const s of result.sheets) {
      displayItems.push({ sheet: s, count: 1, indices: [s.index] });
    }
  }

  const safeIdx = Math.min(activeSheetIdx, Math.max(0, displayItems.length - 1));
  const currentItem = displayItems[safeIdx];

  return (
    <div className="space-y-4">
      {/* Unplaced Warning Banner */}
      {st.unplacedParts.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-start gap-3 text-xs text-rose-800">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-rose-700 mb-1">
              Atenção: {st.unplacedParts.reduce((a, u) => a + u.missingQty, 0)} peça(s) não couberam na chapa
            </div>
            <div className="flex flex-wrap gap-2">
              {st.unplacedParts.map((u) => (
                <span key={u.partId} className="bg-rose-100 px-2 py-0.5 rounded">
                  #{u.partId} {u.name} (×{u.missingQty}) — {u.reason}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* KPI Dashboard Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Chapas / Retalhos</span>
            <Layers className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono">
            {st.sheetsCount}
            {st.usedRemnantsCount > 0 && (
              <span className="text-sm text-emerald-600 ml-1.5">+{st.usedRemnantsCount} ret.</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatArea(st.totalStockAreaSqM, unit)} total
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Aproveitamento</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-600 font-mono">
            {st.utilizationPct.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Perda: {st.wastePct.toFixed(1)}% ({formatArea(st.wasteAreaSqM, unit)})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Peças Alocadas</span>
            <Scissors className="w-3.5 h-3.5 text-sky-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono">
            {st.totalPartsPlaced}
            <span className="text-xs text-slate-500 font-normal">/{st.totalPartsRequested}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatArea(st.partsCutAreaSqM, unit)} em peças
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Sobras Úteis</span>
            <Recycle className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-700 font-mono">
            {st.usableOffcutsCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatArea(st.usableOffcutsAreaSqM, unit)} reaproveit.
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Comp. de Corte</span>
            <Ruler className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono">
            {formatLinearLength(st.totalCutsLengthM, unit)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{st.totalCutsCount} cortes de serra</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-slate-500 text-[11px]">
            <span>Peso Estimado</span>
            <Weight className="w-3.5 h-3.5 text-violet-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono">
            {st.estimatedWeightKg.toFixed(1)} kg
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {material.thickness}mm • {material.density} kg/m³
          </div>
        </div>
      </div>

      {/* Main Split: Sheet Selector & Edging/Groove Summary + Live SVG Viewer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-3 space-y-4">
          {/* Sheets list */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                Mapas de Corte
              </h3>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={groupIdentical}
                  onChange={(e) => {
                    setGroupIdentical(e.target.checked);
                    setActiveSheetIdx(0);
                  }}
                  className="accent-amber-500"
                />
                Agrupar idênticas
              </label>
            </div>

            <div className="space-y-1.5 max-h-[300px] overflow-auto pr-1">
              {displayItems.map((item, idx) => (
                <button
                  key={`${item.sheet.id}-${idx}`}
                  type="button"
                  onClick={() => setActiveSheetIdx(idx)}
                  className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer ${
                    idx === safeIdx
                      ? 'bg-amber-500/15 border-amber-500/60 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      {item.sheet.type === 'REMNANT' ? 'Retalho' : 'Chapa'} #
                      {item.indices.join(', #')}
                    </span>
                    {item.count > 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold">
                        ×{item.count}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                    <span>
                      {formatDim(item.sheet.length, unit)}×{formatDim(item.sheet.width, unit)}
                    </span>
                    <span className="text-emerald-600 font-mono">
                      {item.sheet.utilizationPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${Math.min(100, item.sheet.utilizationPct)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>

            {st.usableOffcutsCount > 0 && (
              <button
                type="button"
                onClick={onSaveOffcutsToRemnants}
                className="w-full py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Salvar {st.usableOffcutsCount} sobra(s) nos Retalhos
              </button>
            )}
          </div>

          {/* Edging (Meters + Whole Rolls) & Proportional MDF Cost Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 shadow-xs">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Fita de Borda (Metros & Rolos) & Custo
            </h3>

            {/* Proportional MDF Cost Box */}
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs space-y-1">
              <div className="flex justify-between font-bold text-amber-900">
                <span>MDF ({matCost.sheetsCount} folha(s)):</span>
                <span className="font-mono">{formatBRL(matCost.mdfCost)}</span>
              </div>
              {matCost.sheetLines.map((sl) => (
                <div key={sl.sheetIndex} className="flex justify-between text-[11px] text-amber-800 font-mono">
                  <span>
                    Chapa #{sl.sheetIndex} ({sl.billableFraction < 0.999 ? `${sl.utilizationPct.toFixed(0)}% prop.` : '100%'})
                  </span>
                  <span>{formatBRL(sl.cost)}</span>
                </div>
              ))}
            </div>

            {matCost.edgingLines.length === 0 && st.groovingSummary.length === 0 ? (
              <p className="text-xs text-slate-500">Nenhuma borda ou rasgo configurado.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {matCost.edgingLines.map((e) => (
                  <div
                    key={e.edgeTypeId}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1"
                  >
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: e.color }}
                      />
                      <span>{e.name}</span>
                      <span className="ml-auto font-mono text-rose-700">
                        {e.rollsNeeded} {e.rollsNeeded === 1 ? 'rolo' : 'rolos'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>
                        Total: <strong className="text-slate-900 font-mono">{e.totalMeters.toFixed(1)} m</strong> (rolo {e.rollLengthM}m)
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatBRL(e.totalCost)}
                      </span>
                    </div>
                  </div>
                ))}

                {st.groovingSummary.map((g) => (
                  <div
                    key={g.grooveTypeId}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-2.5"
                  >
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: g.color }}
                      />
                      <span>{g.name}</span>
                      <span className="ml-auto text-slate-500 font-mono">{g.count}×</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600 mt-1">
                      <span>
                        {g.width}×{g.depth}mm (dist. {g.offset}mm)
                      </span>
                      <span className="text-amber-700 font-semibold">
                        {formatLinearLength(g.totalLengthM, unit)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive SVG Sheet Canvas + Display Toggles */}
        <div className="xl:col-span-9 space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-slate-500 flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> Exibir:
              </span>
              {[
                ['Cortes', showCuts, setShowCuts],
                ['Sobras', showRests, setShowRests],
                ['Bordas', showEdging, setShowEdging],
                ['Rasgos', showGrooves, setShowGrooves],
              ].map(([label, val, setter]) => (
                <label key={label as string} className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={val as boolean}
                    onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                    className="accent-amber-500"
                  />
                  {label as string}
                </label>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-slate-50 p-0.5 rounded-lg border border-slate-200">
              {(
                [
                  ['COLORED', 'Colorido'],
                  ['GRAYSCALE', 'Cinza'],
                  ['WHITE', 'Branco'],
                ] as const
              ).map(([mVal, mLabel]) => (
                <button
                  key={mVal}
                  type="button"
                  onClick={() => onChangeColorMode(mVal)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    colorMode === mVal
                      ? 'bg-amber-500 text-white font-bold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {mLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[390px] sm:h-[490px] xl:h-[560px]">
            <SheetCanvas
              sheet={currentItem.sheet}
              unit={unit}
              colorMode={colorMode}
              blade={material.blade}
              edgingTypes={material.edgingTypes}
              groovingTypes={material.groovingTypes}
              mode="view"
              showCuts={showCuts}
              showRests={showRests}
              showEdging={showEdging}
              showGrooves={showGrooves}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
