import React, { useEffect, useState } from 'react';
import type {
  DimensionUnit,
  LayoutColorMode,
  Material2D,
  MaterialCutResult,
} from '../types/models';
import { checkPartCollision, recomputeSheetMetrics, computeMaterialStats } from '../engine/cutter2d';
import { SheetCanvas } from './SheetCanvas';
import { formatDim } from '../utils/units';
import { RotateCw, ArrowRightLeft, RefreshCw, Move } from 'lucide-react';

interface EditorPanelProps {
  material: Material2D;
  result: MaterialCutResult | null;
  unit: DimensionUnit;
  colorMode: LayoutColorMode;
  numberOfSets: number;
  onUpdateResult: (res: MaterialCutResult) => void;
  onResetOptimize: () => void;
}

export const EditorPanel: React.FC<EditorPanelProps> = ({
  material,
  result,
  unit,
  colorMode,
  numberOfSets,
  onUpdateResult,
  onResetOptimize,
}) => {
  const [sheetIdx, setSheetIdx] = useState(0);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const safeIdx = result ? Math.min(sheetIdx, Math.max(0, result.sheets.length - 1)) : 0;
  const activeSheet = result?.sheets[safeIdx] ?? null;
  const selectedPart = activeSheet?.parts.find((p) => p.uid === selectedUid) ?? null;

  const commitSheets = (nextSheets: MaterialCutResult['sheets']) => {
    if (!result) return;
    const recomputed = nextSheets.map((s) => recomputeSheetMetrics(s, material));
    const stats = computeMaterialStats(
      material,
      recomputed,
      numberOfSets,
      result.stats.unplacedParts
    );
    onUpdateResult({ ...result, sheets: recomputed, stats });
  };

  const handleMovePart = (uid: string, x: number, y: number) => {
    if (!result || !activeSheet) return;
    const nextSheets = result.sheets.map((s, idx) =>
      idx !== safeIdx
        ? s
        : {
            ...s,
            parts: s.parts.map((p) => (p.uid === uid ? { ...p, x, y } : p)),
          }
    );
    commitSheets(nextSheets);
    setFeedback(`Peça movida para (${formatDim(x, unit)}, ${formatDim(y, unit)})`);
  };

  const handleRotateSelected = () => {
    if (!result || !activeSheet || !selectedPart) return;
    const newL = selectedPart.width;
    const newW = selectedPart.length;
    const check = checkPartCollision(
      activeSheet,
      selectedPart.uid,
      selectedPart.x,
      selectedPart.y,
      newL,
      newW,
      material.blade
    );
    if (!check.valid) {
      setFeedback(`Não foi possível girar: ${check.reason}`);
      return;
    }
    const nextSheets = result.sheets.map((s, idx) =>
      idx !== safeIdx
        ? s
        : {
            ...s,
            parts: s.parts.map((p) =>
              p.uid === selectedPart.uid
                ? { ...p, length: newL, width: newW, rotated: !p.rotated }
                : p
            ),
          }
    );
    commitSheets(nextSheets);
    setFeedback(`Peça #${selectedPart.partId} rotacionada 90°`);
  };

  const handleTransferToSheet = (targetIdx: number) => {
    if (!result || !activeSheet || !selectedPart || targetIdx === safeIdx) return;
    const target = result.sheets[targetIdx];
    if (!target) return;

    // Find a quick valid spot on target sheet (scan simple grid)
    let placedX = 10;
    let placedY = 10;
    let found = false;
    for (let y = 10; y <= target.width - selectedPart.width - 10 && !found; y += 25) {
      for (let x = 10; x <= target.length - selectedPart.length - 10 && !found; x += 25) {
        if (
          checkPartCollision(
            target,
            selectedPart.uid,
            x,
            y,
            selectedPart.length,
            selectedPart.width,
            material.blade
          ).valid
        ) {
          placedX = x;
          placedY = y;
          found = true;
        }
      }
    }

    if (!found) {
      setFeedback(`Sem espaço livre imediato na Chapa #${target.index}`);
      return;
    }

    const movedPart = { ...selectedPart, x: placedX, y: placedY };
    const nextSheets = result.sheets.map((s, idx) => {
      if (idx === safeIdx) {
        return { ...s, parts: s.parts.filter((p) => p.uid !== selectedPart.uid) };
      }
      if (idx === targetIdx) {
        return { ...s, parts: [...s.parts, movedPart] };
      }
      return s;
    });
    commitSheets(nextSheets);
    setSheetIdx(targetIdx);
    setFeedback(`Peça #${selectedPart.partId} transferida para Chapa #${target.index}`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r' && selectedUid) {
        handleRotateSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!result || !activeSheet) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400">
        Otimize o plano de corte primeiro para abrir o Editor Interativo de Chapas.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Editor Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
            <Move className="w-4 h-4" /> Editor Manual
          </span>

          <select
            value={safeIdx}
            onChange={(e) => {
              setSheetIdx(Number(e.target.value));
              setSelectedUid(null);
            }}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
          >
            {result.sheets.map((s, idx) => (
              <option key={s.id} value={idx}>
                {s.type === 'REMNANT' ? 'Retalho' : 'Chapa'} #{s.index} ({s.parts.length} peças •{' '}
                {s.utilizationPct.toFixed(1)}%)
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!selectedPart}
            onClick={handleRotateSelected}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-amber-400" /> Girar 90° (R)
          </button>

          {selectedPart && result.sheets.length > 1 && (
            <div className="flex items-center gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
              <select
                value=""
                onChange={(e) => handleTransferToSheet(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-200"
              >
                <option value="">Mover peça para outra chapa...</option>
                {result.sheets.map(
                  (s, idx) =>
                    idx !== safeIdx && (
                      <option key={s.id} value={idx}>
                        Mover para Chapa #{s.index}
                      </option>
                    )
                )}
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {feedback && <span className="text-xs text-amber-300">{feedback}</span>}
          <button
            type="button"
            onClick={onResetOptimize}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Restaurar Otimização
          </button>
        </div>
      </div>

      <div className="h-[410px] sm:h-[520px] xl:h-[600px]">
        <SheetCanvas
          sheet={activeSheet}
          unit={unit}
          colorMode={colorMode}
          blade={material.blade}
          edgingTypes={material.edgingTypes}
          groovingTypes={material.groovingTypes}
          mode="editor"
          showCuts={false}
          showRests={false}
          selectedPartUid={selectedUid}
          onSelectPart={setSelectedUid}
          onMovePart={handleMovePart}
        />
      </div>
    </div>
  );
};
