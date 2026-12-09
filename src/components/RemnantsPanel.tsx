import React, { useState } from 'react';
import type {
  DimensionUnit,
  Material2D,
  MaterialCutResult,
  Remnant2D,
} from '../types/models';
import { formatArea, formatDim, fromMm, parseDimensionToMm, unitLabel } from '../utils/units';
import { Plus, Trash2, Recycle, ArrowDownToLine } from 'lucide-react';

interface RemnantsPanelProps {
  material: Material2D;
  result: MaterialCutResult | null;
  unit: DimensionUnit;
  onUpdateMaterial: (mat: Material2D) => void;
  onOptimize: () => void;
}

export const RemnantsPanel: React.FC<RemnantsPanelProps> = ({
  material,
  result,
  unit,
  onUpdateMaterial,
  onOptimize,
}) => {
  const uLabel = unitLabel(unit);
  const [newL, setNewL] = useState('');
  const [newW, setNewW] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newMargin, setNewMargin] = useState('5');
  const [newLabel, setNewLabel] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const length = parseDimensionToMm(newL, unit);
    const width = parseDimensionToMm(newW, unit);
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    const mVal = Math.max(0, parseDimensionToMm(newMargin, unit));
    if (length <= 0 || width <= 0) return;

    const nextId = material.remnants.reduce((a, r) => Math.max(a, r.id), 0) + 1;
    const rem: Remnant2D = {
      id: nextId,
      length,
      width,
      qty,
      margins: { allTheSame: true, margin: mVal, l1: mVal, l2: mVal, w1: mVal, w2: mVal },
      label: newLabel.trim() || `Retalho #${nextId}`,
    };
    onUpdateMaterial({ ...material, remnants: [...material.remnants, rem] });
    setNewLabel('');
  };

  const updateRemnant = (id: number, patch: Partial<Remnant2D>) => {
    onUpdateMaterial({
      ...material,
      remnants: material.remnants.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const deleteRemnant = (id: number) => {
    onUpdateMaterial({
      ...material,
      remnants: material.remnants.filter((r) => r.id !== id),
    });
  };

  const usableOffcuts = result
    ? result.sheets.flatMap((s) =>
        s.offcuts
          .filter((o) => o.usable)
          .map((o) => ({ sheetIndex: s.index, ...o }))
      )
    : [];

  const importOffcutToStock = (length: number, width: number, label: string) => {
    const nextId = material.remnants.reduce((a, r) => Math.max(a, r.id), 0) + 1;
    const rem: Remnant2D = {
      id: nextId,
      length: Math.round(length * 10) / 10,
      width: Math.round(width * 10) / 10,
      qty: 1,
      margins: { allTheSame: true, margin: 5, l1: 5, l2: 5, w1: 5, w2: 5 },
      label,
    };
    onUpdateMaterial({ ...material, remnants: [...material.remnants, rem] });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Stock Remnants Management */}
      <div className="lg:col-span-8 space-y-4">
        <form
          onSubmit={handleAdd}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Recycle className="w-4 h-4 text-emerald-600" />
              Estoque de Retalhos — {material.name}
            </h2>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={material.snipsCutFirst}
                onChange={(e) =>
                  onUpdateMaterial({ ...material, snipsCutFirst: e.target.checked })
                }
                className="accent-emerald-500"
              />
              Priorizar retalhos antes de chapas inteiras
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Comp. ({uLabel})</label>
              <input
                type="text"
                value={newL}
                onChange={(e) => setNewL(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Larg. ({uLabel})</label>
              <input
                type="text"
                value={newW}
                onChange={(e) => setNewW(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 mb-1">Margem ({uLabel})</label>
              <input
                type="text"
                value={newMargin}
                onChange={(e) => setNewMargin(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm font-mono text-slate-900"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[11px] text-slate-500 mb-1">Qtd</label>
              <input
                type="number"
                min={1}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 text-sm font-mono text-slate-900"
              />
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className="block text-[11px] text-slate-500 mb-1">Identificação</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Ex: Prateleira Estoque"
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="col-span-2 sm:col-span-2">
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Inserir
              </button>
            </div>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-200">
            {material.remnants.map((r) => (
              <div key={r.id} className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={r.label || ''}
                    onChange={(e) => updateRemnant(r.id, { label: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-slate-900 outline-none"
                  />
                  <span className="font-mono text-xs text-emerald-600 shrink-0">
                    {formatArea((r.length * r.width * r.qty) / 1_000_000, unit)}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteRemnant(r.id)}
                    className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500">Comp. ({uLabel})</label>
                    <input
                      type="number"
                      value={Math.round(fromMm(r.length, unit) * 100) / 100}
                      onChange={(e) =>
                        updateRemnant(r.id, { length: parseDimensionToMm(e.target.value, unit) })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Larg. ({uLabel})</label>
                    <input
                      type="number"
                      value={Math.round(fromMm(r.width, unit) * 100) / 100}
                      onChange={(e) =>
                        updateRemnant(r.id, { width: parseDimensionToMm(e.target.value, unit) })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500">Qtd</label>
                    <input
                      type="number"
                      min={1}
                      value={r.qty}
                      onChange={(e) =>
                        updateRemnant(r.id, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })
                      }
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-sm font-mono text-slate-900 text-center"
                    />
                  </div>
                </div>
              </div>
            ))}
            {material.remnants.length === 0 && (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Nenhum retalho cadastrado para este material.
              </div>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">#</th>
                <th className="px-3 py-2.5">Comp. ({uLabel})</th>
                <th className="px-3 py-2.5">Larg. ({uLabel})</th>
                <th className="px-3 py-2.5">Qtd</th>
                <th className="px-3 py-2.5">Margem</th>
                <th className="px-3 py-2.5">Área</th>
                <th className="px-3 py-2.5">Identificação</th>
                <th className="px-3 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {material.remnants.map((r) => (
                <tr key={r.id} className="hover:bg-slate-100/70">
                  <td className="px-3 py-2 font-mono text-slate-500">{r.id}</td>
                  <td className="px-3 py-1.5">
                    <input
                      type="number"
                      value={Math.round(fromMm(r.length, unit) * 100) / 100}
                      onChange={(e) =>
                        updateRemnant(r.id, { length: parseDimensionToMm(e.target.value, unit) })
                      }
                      className="w-24 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="number"
                      value={Math.round(fromMm(r.width, unit) * 100) / 100}
                      onChange={(e) =>
                        updateRemnant(r.id, { width: parseDimensionToMm(e.target.value, unit) })
                      }
                      className="w-24 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900"
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="number"
                      min={1}
                      value={r.qty}
                      onChange={(e) =>
                        updateRemnant(r.id, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })
                      }
                      className="w-16 bg-slate-50 border border-slate-200 rounded px-2 py-1 font-mono text-slate-900 text-center"
                    />
                  </td>
                  <td className="px-3 py-1.5 font-mono text-slate-500">
                    {formatDim(r.margins.margin, unit, true)}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-emerald-600">
                    {formatArea((r.length * r.width * r.qty) / 1_000_000, unit)}
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      value={r.label || ''}
                      onChange={(e) => updateRemnant(r.id, { label: e.target.value })}
                      className="w-full bg-transparent border border-transparent hover:border-slate-300 focus:border-emerald-500 rounded px-2 py-1 text-slate-800 outline-none"
                    />
                  </td>
                  <td className="px-3 py-1.5 text-right">
                    <button
                      type="button"
                      onClick={() => deleteRemnant(r.id)}
                      className="p-1.5 text-slate-500 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {material.remnants.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    Nenhum retalho cadastrado para este material.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      {/* Right: Offcut Thresholds & Generated Usable Offcuts */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Critério de Sobra Reaproveitável</h3>
          <p className="text-xs text-slate-500">
            Define o tamanho mínimo para que uma sobra do plano de corte seja classificada como retalho útil (e não refugo).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Comp. Mín ({uLabel})</label>
              <input
                type="number"
                value={Math.round(fromMm(material.minOffcutLength, unit) * 10) / 10}
                onChange={(e) =>
                  onUpdateMaterial({
                    ...material,
                    minOffcutLength: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Larg. Mín ({uLabel})</label>
              <input
                type="number"
                value={Math.round(fromMm(material.minOffcutWidth, unit) * 10) / 10}
                onChange={(e) =>
                  onUpdateMaterial({
                    ...material,
                    minOffcutWidth: Math.max(0, parseDimensionToMm(e.target.value, unit)),
                  })
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Área Mínima (m²)</label>
            <input
              type="number"
              step="0.05"
              value={material.minOffcutAreaSqM}
              onChange={(e) =>
                onUpdateMaterial({
                  ...material,
                  minOffcutAreaSqM: Math.max(0, parseFloat(e.target.value) || 0),
                })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <button
            type="button"
            onClick={onOptimize}
            className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs cursor-pointer"
          >
            Recalcular com Retalhos
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Sobras Úteis do Último Cálculo ({usableOffcuts.length})
          </h3>
          {usableOffcuts.length === 0 ? (
            <p className="text-xs text-slate-500">
              Otimize o plano de corte para listar sobras reaproveitáveis aqui.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-auto">
              {usableOffcuts.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-mono text-emerald-600 font-semibold">
                      {formatDim(o.length, unit)} × {formatDim(o.width, unit, true)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Chapa #{o.sheetIndex} • {formatArea(o.areaSqM, unit)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      importOffcutToStock(
                        o.length,
                        o.width,
                        `Sobra Chapa #${o.sheetIndex}`
                      )
                    }
                    className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 border border-emerald-500/30 inline-flex items-center gap-1"
                  >
                    <ArrowDownToLine className="w-3 h-3" /> Salvar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
