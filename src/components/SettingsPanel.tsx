import React from 'react';
import type {
  DimensionUnit,
  EdgeType,
  GrooveType,
  LanguageCode,
  Material2D,
  Order2D,
} from '../types/models';
import { Settings, Plus, Trash2, FileText } from 'lucide-react';

interface SettingsPanelProps {
  order: Order2D;
  material: Material2D;
  onUpdateOrder: (next: Order2D) => void;
  onUpdateMaterial: (mat: Material2D) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  order,
  material,
  onUpdateOrder,
  onUpdateMaterial,
}) => {
  const updateEdge = (id: number, patch: Partial<EdgeType>) => {
    onUpdateMaterial({
      ...material,
      edgingTypes: material.edgingTypes.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  };

  const addEdgeType = () => {
    const nextId = material.edgingTypes.reduce((m, e) => Math.max(m, e.id), 0) + 1;
    onUpdateMaterial({
      ...material,
      edgingTypes: [
        ...material.edgingTypes,
        {
          id: nextId,
          name: `Fita Tipo ${nextId}`,
          thickness: 1.0,
          color: '#10b981',
          lineStyle: 'solid',
          preMilling: false,
          preMillingValue: 0,
          overHang: true,
          overHangValue: 20,
          overHangTwoEnds: true,
        },
      ],
    });
  };

  const updateGroove = (id: number, patch: Partial<GrooveType>) => {
    onUpdateMaterial({
      ...material,
      groovingTypes: material.groovingTypes.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    });
  };

  const addGrooveType = () => {
    const nextId = material.groovingTypes.reduce((m, g) => Math.max(m, g.id), 0) + 1;
    onUpdateMaterial({
      ...material,
      groovingTypes: [
        ...material.groovingTypes,
        {
          id: nextId,
          name: `Rasgo Tipo ${nextId}`,
          width: 6,
          depth: 8,
          offset: 15,
          color: '#06b6d4',
        },
      ],
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Order Information */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText className="w-4 h-4 text-amber-600" />
          Informações do Pedido & Preferências
        </h2>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Nº do Pedido</label>
            <input
              type="text"
              value={order.info.orderId}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, orderId: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Responsável / Projetista</label>
            <input
              type="text"
              value={order.info.manager}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, manager: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-[11px] text-slate-500 mb-1">Cliente</label>
            <input
              type="text"
              value={order.info.client}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, client: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Data do Pedido</label>
            <input
              type="date"
              value={order.info.dateOfOrder}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, dateOfOrder: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Previsão de Entrega</label>
            <input
              type="date"
              value={order.info.dateOfReady}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, dateOfReady: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-[11px] text-slate-500 mb-1">Observações</label>
            <textarea
              rows={2}
              value={order.info.info}
              onChange={(e) =>
                onUpdateOrder({ ...order, info: { ...order.info, info: e.target.value } })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Unidade de Medida</label>
            <select
              value={order.units}
              onChange={(e) =>
                onUpdateOrder({ ...order, units: e.target.value as DimensionUnit })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            >
              <option value="MM">Milímetros (mm)</option>
              <option value="CM">Centímetros (cm)</option>
              <option value="IN_DEC">Polegadas Decimais (in)</option>
              <option value="IN_FRAC">Polegadas Fracionárias (1/16")</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Idioma</label>
            <select
              value={order.language}
              onChange={(e) =>
                onUpdateOrder({ ...order, language: e.target.value as LanguageCode })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900"
            >
              <option value="pt-BR">Português (BR)</option>
              <option value="en">English</option>
              <option value="es">Español</option>
            </select>
          </div>
        </div>
      </div>

      {/* Edging & Grooving Library */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-amber-600" />
              Tipos de Fita de Borda ({material.name})
            </h2>
            <button
              type="button"
              onClick={addEdgeType}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Novo Tipo
            </button>
          </div>

          <div className="space-y-2.5">
            {material.edgingTypes.map((et) => (
              <div
                key={et.id}
                className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={et.color}
                    onChange={(e) => updateEdge(et.id, { color: e.target.value })}
                    className="w-6 h-6 rounded bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-slate-500">Tipo {et.id}</span>
                  <input
                    type="text"
                    value={et.name}
                    onChange={(e) => updateEdge(et.id, { name: e.target.value })}
                    className="flex-1 min-w-[120px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-900"
                  />
                  <label className="flex items-center gap-1 text-slate-500">
                    Espess. (mm):
                    <input
                      type="number"
                      step="0.05"
                      value={et.thickness}
                      onChange={(e) =>
                        updateEdge(et.id, { thickness: parseFloat(e.target.value) || 0 })
                      }
                      className="w-16 bg-white border border-slate-200 rounded px-1.5 py-1 font-mono text-slate-900"
                    />
                  </label>
                  {material.edgingTypes.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateMaterial({
                          ...material,
                          edgingTypes: material.edgingTypes.filter((x) => x.id !== et.id),
                        })
                      }
                      className="text-slate-500 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-700">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={et.preMilling}
                      onChange={(e) => updateEdge(et.id, { preMilling: e.target.checked })}
                      className="accent-amber-500"
                    />
                    Descontar espessura no corte (Pré-fresagem:
                    <input
                      type="number"
                      step="0.5"
                      value={et.preMillingValue}
                      onChange={(e) =>
                        updateEdge(et.id, { preMillingValue: parseFloat(e.target.value) || 0 })
                      }
                      className="w-12 bg-white border border-slate-200 rounded px-1 py-0.5 font-mono text-slate-900"
                    />
                    mm)
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={et.overHang}
                      onChange={(e) => updateEdge(et.id, { overHang: e.target.checked })}
                      className="accent-amber-500"
                    />
                    Sobra p/ coladeira:
                    <input
                      type="number"
                      value={et.overHangValue}
                      onChange={(e) =>
                        updateEdge(et.id, { overHangValue: parseFloat(e.target.value) || 0 })
                      }
                      className="w-12 bg-white border border-slate-200 rounded px-1 py-0.5 font-mono text-slate-900"
                    />
                    mm/ponta
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Grooving Types */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Tipos de Rasgos / Canais</h2>
            <button
              type="button"
              onClick={addGrooveType}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-amber-600 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Novo Rasgo
            </button>
          </div>

          <div className="space-y-2">
            {material.groovingTypes.map((gt) => (
              <div
                key={gt.id}
                className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2 text-xs"
              >
                <input
                  type="color"
                  value={gt.color}
                  onChange={(e) => updateGroove(gt.id, { color: e.target.value })}
                  className="w-6 h-6 rounded bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  value={gt.name}
                  onChange={(e) => updateGroove(gt.id, { name: e.target.value })}
                  className="flex-1 min-w-[120px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-900"
                />
                <label className="text-[11px] text-slate-500 flex items-center gap-1">
                  Larg:
                  <input
                    type="number"
                    value={gt.width}
                    onChange={(e) => updateGroove(gt.id, { width: parseFloat(e.target.value) || 0 })}
                    className="w-14 bg-white border border-slate-200 rounded px-1.5 py-1 font-mono text-slate-900"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex items-center gap-1">
                  Prof:
                  <input
                    type="number"
                    value={gt.depth}
                    onChange={(e) => updateGroove(gt.id, { depth: parseFloat(e.target.value) || 0 })}
                    className="w-14 bg-white border border-slate-200 rounded px-1.5 py-1 font-mono text-slate-900"
                  />
                </label>
                <label className="text-[11px] text-slate-500 flex items-center gap-1">
                  Dist:
                  <input
                    type="number"
                    value={gt.offset}
                    onChange={(e) =>
                      updateGroove(gt.id, { offset: parseFloat(e.target.value) || 0 })
                    }
                    className="w-14 bg-white border border-slate-200 rounded px-1.5 py-1 font-mono text-slate-900"
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
