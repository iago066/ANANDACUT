import React, { useState } from 'react';
import type {
  DimensionUnit,
  LayoutColorMode,
  Material2D,
  MaterialCutResult,
} from '../types/models';
import { SheetCanvas } from './SheetCanvas';
import { formatDim } from '../utils/units';
import { CheckCircle2, RotateCcw, Scissors } from 'lucide-react';

interface CuttingModePanelProps {
  material: Material2D;
  result: MaterialCutResult | null;
  unit: DimensionUnit;
  colorMode: LayoutColorMode;
  onUpdateResult: (res: MaterialCutResult) => void;
}

export const CuttingModePanel: React.FC<CuttingModePanelProps> = ({
  material,
  result,
  unit,
  colorMode,
  onUpdateResult,
}) => {
  const [sheetIdx, setSheetIdx] = useState(0);

  if (!result || result.sheets.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400">
        Calcule o plano de corte primeiro para usar o Modo Corte na marcenaria.
      </div>
    );
  }

  const safeIdx = Math.min(sheetIdx, result.sheets.length - 1);
  const sheet = result.sheets[safeIdx];

  const totalPartsAll = result.sheets.reduce((a, s) => a + s.parts.length, 0);
  const totalCutAll = result.sheets.reduce(
    (a, s) => a + s.parts.filter((p) => p.cutDone).length,
    0
  );
  const overallPct = totalPartsAll > 0 ? (totalCutAll / totalPartsAll) * 100 : 0;

  const togglePart = (uid: string) => {
    const nextSheets = result.sheets.map((s, idx) =>
      idx !== safeIdx
        ? s
        : {
            ...s,
            parts: s.parts.map((p) => (p.uid === uid ? { ...p, cutDone: !p.cutDone } : p)),
          }
    );
    onUpdateResult({ ...result, sheets: nextSheets });
  };

  const setAllOnSheet = (val: boolean) => {
    const nextSheets = result.sheets.map((s, idx) =>
      idx !== safeIdx
        ? s
        : { ...s, parts: s.parts.map((p) => ({ ...p, cutDone: val })) }
    );
    onUpdateResult({ ...result, sheets: nextSheets });
  };

  return (
    <div className="space-y-4">
      {/* Global Progress Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 flex-1 min-w-[260px]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white flex items-center gap-2">
              <Scissors className="w-4 h-4 text-emerald-400" />
              Modo Corte (Chão de Fábrica) — {material.name}
            </span>
            <span className="font-mono text-emerald-400 font-bold">
              {totalCutAll} / {totalPartsAll} peças ({overallPct.toFixed(0)}%)
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${overallPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAllOnSheet(true)}
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" /> Marcar Chapa Cortada
          </button>
          <button
            type="button"
            onClick={() => setAllOnSheet(false)}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Limpar
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Sheet selector + Checklist (second on mobile so touch map appears first) */}
        <div className="order-2 xl:order-1 xl:col-span-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {result.sheets.map((s, idx) => {
              const done = s.parts.filter((p) => p.cutDone).length;
              const allDone = done === s.parts.length && s.parts.length > 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSheetIdx(idx)}
                  className={`px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    idx === safeIdx
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : allDone
                        ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  #{s.index} ({done}/{s.parts.length})
                </button>
              );
            })}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-1.5 max-h-[420px] xl:max-h-[520px] overflow-auto">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-2">
              Toque na peça no mapa ou na lista para marcar como cortada
            </div>
            {sheet.parts.map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => togglePart(p.uid)}
                className={`w-full text-left px-3 py-2.5 sm:py-2 rounded-lg border text-xs flex items-center justify-between transition cursor-pointer ${
                  p.cutDone
                    ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200 line-through opacity-80'
                    : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-amber-500/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.cutDone ? '#22c55e' : p.color }}
                  />
                  <span className="font-semibold">
                    #{p.partId} {p.name}
                  </span>
                </div>
                <span className="font-mono text-[11px]">
                  {formatDim(p.cutLength, unit)}×{formatDim(p.cutWidth, unit)}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Click-to-Cut Canvas (first on mobile) */}
        <div className="order-1 xl:order-2 xl:col-span-8 h-[380px] sm:h-[490px] xl:h-[580px]">
          <SheetCanvas
            sheet={sheet}
            unit={unit}
            colorMode={colorMode}
            blade={material.blade}
            edgingTypes={material.edgingTypes}
            groovingTypes={material.groovingTypes}
            mode="cutting"
            showCuts={true}
            showRests={true}
            onTogglePartCut={togglePart}
          />
        </div>
      </div>
    </div>
  );
};
