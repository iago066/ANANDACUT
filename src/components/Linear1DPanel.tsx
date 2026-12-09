import React, { useMemo, useState } from 'react';
import type {
  DimensionUnit,
  LinearOrder1D,
  LinearPart1D,
  LinearStockBar,
} from '../types/models';
import { optimizeLinear1D } from '../engine/cutter1d';
import { PART_PALETTE } from '../data/defaults';
import { formatDim, formatLinearLength, fromMm, parseDimensionToMm, unitLabel } from '../utils/units';
import { triggerTextDownload } from '../exporters/excelCutxExporter';
import { Plus, Trash2, Ruler, Download, Scissors } from 'lucide-react';

interface Linear1DPanelProps {
  order1D: LinearOrder1D;
  unit: DimensionUnit;
  onUpdate: (next: LinearOrder1D) => void;
}

export const Linear1DPanel: React.FC<Linear1DPanelProps> = ({
  order1D,
  unit,
  onUpdate,
}) => {
  const uLabel = unitLabel(unit);
  const [newLen, setNewLen] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newName, setNewName] = useState('');

  const [remLen, setRemLen] = useState('');
  const [remQty, setRemQty] = useState('1');

  const result = useMemo(() => optimizeLinear1D(order1D), [order1D]);

  const addPart = (e: React.FormEvent) => {
    e.preventDefault();
    const len = parseDimensionToMm(newLen, unit);
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    if (len <= 0) return;
    const nextId = order1D.parts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const part: LinearPart1D = {
      id: nextId,
      length: len,
      qty,
      name: newName.trim() || `Barra #${nextId}`,
      color: PART_PALETTE[(nextId - 1) % PART_PALETTE.length],
    };
    onUpdate({ ...order1D, parts: [...order1D.parts, part] });
    setNewName('');
  };

  const addRemnantBar = (e: React.FormEvent) => {
    e.preventDefault();
    const len = parseDimensionToMm(remLen, unit);
    const qty = Math.max(1, parseInt(remQty, 10) || 1);
    if (len <= 0) return;
    const bar: LinearStockBar = {
      id: `rem-${Date.now()}`,
      length: len,
      qty,
      isRemnant: true,
      label: `Sobra ${Math.round(len)}mm`,
    };
    onUpdate({ ...order1D, stocks: [...order1D.stocks, bar] });
  };

  const primaryStock = order1D.stocks.find((s) => !s.isRemnant) ?? {
    id: 'stk-1',
    length: 3000,
    qty: 0,
    isRemnant: false,
    label: 'Barra Padrão',
  };

  const updatePrimaryLength = (mm: number) => {
    const exists = order1D.stocks.some((s) => !s.isRemnant);
    const stocks = exists
      ? order1D.stocks.map((s) => (!s.isRemnant ? { ...s, length: mm } : s))
      : [{ ...primaryStock, length: mm }, ...order1D.stocks];
    onUpdate({ ...order1D, stocks });
  };

  const export1DCsv = () => {
    const lines = [
      'Barra;Tipo;Comp_Barra_mm;Pecas;Sobra_mm;Aproveitamento_%',
      ...result.bars.map(
        (b) =>
          `${b.index};${b.isRemnant ? 'Retalho' : 'Barra'};${b.stockLength};"${b.pieces
            .map((p) => `${p.name}(${p.length})`)
            .join(' + ')}";${b.remainder};${b.utilizationPct.toFixed(1)}`
      ),
    ];
    triggerTextDownload('corte_linear_1d.csv', '\uFEFF' + lines.join('\n'), 'text/csv;charset=utf-8');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left Config & Input */}
      <div className="xl:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Ruler className="w-4 h-4 text-amber-600" />
              Corte Linear 1D (Perfis, Barras, Tubos)
            </h2>
            <button
              type="button"
              onClick={export1DCsv}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-600" /> CSV
            </button>
          </div>

          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Material / Perfil</label>
            <input
              type="text"
              value={order1D.name}
              onChange={(e) => onUpdate({ ...order1D, name: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Barra ({uLabel})</label>
              <input
                type="number"
                value={Math.round(fromMm(primaryStock.length, unit) * 10) / 10}
                onChange={(e) =>
                  updatePrimaryLength(Math.max(10, parseDimensionToMm(e.target.value, unit)))
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Serra ({uLabel})</label>
              <input
                type="number"
                step="0.5"
                value={Math.round(fromMm(order1D.blade, unit) * 100) / 100}
                onChange={(e) =>
                  onUpdate({
                    ...order1D,
                    blade: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Refilo Pontas</label>
              <input
                type="number"
                value={Math.round(fromMm(order1D.trimStart, unit) * 10) / 10}
                onChange={(e) => {
                  const v = Math.max(0, parseDimensionToMm(e.target.value, unit));
                  onUpdate({ ...order1D, trimStart: v, trimEnd: v });
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Sobra Útil Mín.</label>
              <input
                type="number"
                value={Math.round(fromMm(order1D.minRemnant, unit) * 10) / 10}
                onChange={(e) =>
                  onUpdate({
                    ...order1D,
                    minRemnant: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
          </div>

          {/* Remnant bars */}
          <form onSubmit={addRemnantBar} className="pt-2 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-700 font-medium">Sobras em Estoque (Barras)</span>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={order1D.remnantsFirst}
                  onChange={(e) => onUpdate({ ...order1D, remnantsFirst: e.target.checked })}
                  className="accent-emerald-500"
                />
                Usar primeiro
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={remLen}
                onChange={(e) => setRemLen(e.target.value)}
                placeholder="Comp."
                className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
              />
              <input
                type="number"
                min={1}
                value={remQty}
                onChange={(e) => setRemQty(e.target.value)}
                className="w-16 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900 text-center"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                + Sobra
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {order1D.stocks
                .filter((s) => s.isRemnant)
                .map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-emerald-50 border border-emerald-300 text-emerald-700 text-[11px] font-mono"
                  >
                    {formatDim(s.length, unit, true)} ×{s.qty}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({
                          ...order1D,
                          stocks: order1D.stocks.filter((x) => x.id !== s.id),
                        })
                      }
                      className="text-emerald-500 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
            </div>
          </form>
        </div>

        {/* 1D Parts List */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Cortes Solicitados</h3>
          <form onSubmit={addPart} className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={newLen}
              onChange={(e) => setNewLen(e.target.value)}
              placeholder={`Comp. (${uLabel})`}
              className="col-span-3 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
            <input
              type="number"
              min={1}
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900 text-center"
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Descrição"
              className="col-span-5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
            />
            <button
              type="submit"
              className="col-span-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="divide-y divide-slate-200 max-h-80 overflow-auto">
            {order1D.parts.map((p) => (
              <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-mono font-bold text-slate-900">
                    {formatDim(p.length, unit, true)}
                  </span>
                  <span className="text-amber-600 font-mono">×{p.qty}</span>
                  <span className="text-slate-500">{p.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...order1D,
                      parts: order1D.parts.filter((x) => x.id !== p.id),
                    })
                  }
                  className="text-slate-500 hover:text-rose-600 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Visual 1D Bar Results */}
      <div className="xl:col-span-7 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] text-slate-500">Barras / Retalhos</div>
            <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
              {result.totalBarsUsed}
              {result.totalRemnantsUsed > 0 && (
                <span className="text-sm text-emerald-600 ml-1">+{result.totalRemnantsUsed} ret.</span>
              )}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] text-slate-500">Aproveitamento</div>
            <div className="text-xl font-bold font-mono text-emerald-600 mt-0.5">
              {result.utilizationPct.toFixed(1)}%
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] text-slate-500">Perda / Refugo</div>
            <div className="text-xl font-bold font-mono text-rose-600 mt-0.5">
              {result.wastePct.toFixed(1)}%
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] text-slate-500">Total Linear / Cortes</div>
            <div className="text-sm font-bold font-mono text-slate-900 mt-1">
              {formatLinearLength(result.totalStockLengthM, unit)} • {result.totalCuts} cortes
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Scissors className="w-4 h-4 text-amber-600" />
            Mapa de Corte Linear ({result.bars.length} barras)
          </h3>

          <div className="space-y-3 max-h-[560px] overflow-auto pr-1">
            {result.bars.map((bar) => (
              <div
                key={bar.id}
                className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {bar.isRemnant ? 'Retalho' : 'Barra'} #{bar.index} —{' '}
                    <span className="font-mono text-amber-600">
                      {formatDim(bar.stockLength, unit, true)}
                    </span>
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="text-emerald-600 font-mono">
                      {bar.utilizationPct.toFixed(1)}% uso
                    </span>
                    <span
                      className={
                        bar.usableRemainder ? 'text-emerald-700 font-mono' : 'text-slate-500 font-mono'
                      }
                    >
                      Sobra: {formatDim(bar.remainder, unit, true)}
                      {bar.usableRemainder ? ' (Útil)' : ''}
                    </span>
                  </div>
                </div>

                {/* SVG Bar Graphic */}
                <svg
                  viewBox={`0 0 ${bar.stockLength} 62`}
                  className="w-full h-14 bg-white rounded border border-slate-200"
                  preserveAspectRatio="none"
                >
                  {bar.pieces.map((pc) => (
                    <g key={pc.uid}>
                      <rect
                        x={pc.x}
                        y={4}
                        width={pc.length}
                        height={54}
                        fill={pc.color}
                        fillOpacity={0.35}
                        stroke={pc.color}
                        strokeWidth={Math.max(2, bar.stockLength * 0.0012)}
                      />
                    </g>
                  ))}
                  {bar.remainder > 1 && (
                    <rect
                      x={bar.stockLength - bar.trimEnd - bar.remainder}
                      y={4}
                      width={bar.remainder}
                      height={54}
                      fill={bar.usableRemainder ? '#10b981' : '#475569'}
                      fillOpacity={0.18}
                      stroke={bar.usableRemainder ? '#10b981' : '#64748b'}
                      strokeDasharray="12 6"
                      strokeWidth={Math.max(2, bar.stockLength * 0.001)}
                    />
                  )}
                </svg>

                {/* Crisp readable piece chips */}
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {bar.pieces.map((pc) => (
                    <span
                      key={pc.uid}
                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-mono inline-flex items-center gap-1"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: pc.color }}
                      />
                      {formatDim(pc.length, unit)} ({pc.name})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
