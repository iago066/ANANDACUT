import React, { useState } from 'react';
import type { LabelTemplate, Material2D, Order2D } from '../types/models';
import { formatDim, getPartCutSize } from '../utils/units';
import { generateLabelsPdf } from '../exporters/pdfExporter';
import { Tag, Printer } from 'lucide-react';

interface LabelsPanelProps {
  order: Order2D;
  material: Material2D;
  onUpdateTemplate: (tpl: LabelTemplate) => void;
}

const LABEL_PRESETS = [
  { name: 'AnandaCut Padrão 100×50mm (2×5 / A4)', widthMm: 100, heightMm: 50, columns: 2, rows: 5 },
  { name: 'Etiqueta Compacta 90×45mm (2×6 / A4)', widthMm: 90, heightMm: 45, columns: 2, rows: 6 },
  { name: 'Etiqueta Térmica 100×70mm (2×4 / A4)', widthMm: 100, heightMm: 70, columns: 2, rows: 4 },
  { name: 'Pimaco 6182 (101.6×33.9mm — 2×7)', widthMm: 101.6, heightMm: 33.9, columns: 2, rows: 7 },
];

export const LabelsPanel: React.FC<LabelsPanelProps> = ({
  order,
  material,
  onUpdateTemplate,
}) => {
  const tpl = order.labelTemplate;
  const [previewPartIdx, setPreviewPartIdx] = useState(0);
  const previewPart = material.parts[previewPartIdx] ?? material.parts[0];
  const unit = order.units;

  const edgeById = new Map(material.edgingTypes.map((e) => [e.id, e]));
  const grooveById = new Map(material.groovingTypes.map((g) => [g.id, g]));

  const resolvePreviewText = (field?: string, custom?: string) => {
    if (!previewPart) return custom || '';
    const cs = getPartCutSize(previewPart, material.edgingTypes);
    switch (field) {
      case 'Order_Customer':
        return order.info.client || 'Cliente';
      case 'Order_Order':
        return order.info.orderId || 'Pedido';
      case 'Order_Material':
        return material.name;
      case 'Part_ID':
        return `#${previewPart.id}`;
      case 'Part_Qty':
        return `1/${previewPart.qty * order.info.numberOfSets}`;
      case 'Part_Size':
        return `${formatDim(previewPart.length, unit)} × ${formatDim(previewPart.width, unit)}`;
      case 'Part_Size_with_processing':
        return `Corte: ${formatDim(cs.cutLength, unit)}×${formatDim(cs.cutWidth, unit)}`;
      case 'Part_Description':
        return previewPart.name;
      default:
        return custom || '';
    }
  };

  const totalLabels = material.parts.reduce(
    (a, p) => a + p.qty * Math.max(1, order.info.numberOfSets),
    0
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left Config */}
      <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-600" />
            Gerador de Etiquetas (compatível ipil_template.xml)
          </h2>
        </div>

        <div>
          <label className="block text-[11px] text-slate-500 mb-1">Modelo de Etiqueta</label>
          <select
            value=""
            onChange={(e) => {
              const p = LABEL_PRESETS[Number(e.target.value)];
              if (p) {
                onUpdateTemplate({
                  ...tpl,
                  name: p.name,
                  widthMm: p.widthMm,
                  heightMm: p.heightMm,
                  columns: p.columns,
                  rows: p.rows,
                });
              }
            }}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="">Selecionar formato pronto...</option>
            {LABEL_PRESETS.map((p, i) => (
              <option key={p.name} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Largura (mm)</label>
            <input
              type="number"
              value={tpl.widthMm}
              onChange={(e) =>
                onUpdateTemplate({ ...tpl, widthMm: Math.max(30, parseFloat(e.target.value) || 100) })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Altura (mm)</label>
            <input
              type="number"
              value={tpl.heightMm}
              onChange={(e) =>
                onUpdateTemplate({ ...tpl, heightMm: Math.max(20, parseFloat(e.target.value) || 50) })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Colunas/Pág</label>
            <input
              type="number"
              min={1}
              max={6}
              value={tpl.columns}
              onChange={(e) =>
                onUpdateTemplate({ ...tpl, columns: Math.max(1, parseInt(e.target.value, 10) || 2) })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Linhas/Pág</label>
            <input
              type="number"
              min={1}
              max={12}
              value={tpl.rows}
              onChange={(e) =>
                onUpdateTemplate({ ...tpl, rows: Math.max(1, parseInt(e.target.value, 10) || 5) })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 space-y-1">
          <div>
            Total de etiquetas a gerar: <strong className="text-amber-600">{totalLabels}</strong>
          </div>
          <div>
            Páginas estimadas ({order.pdfSettings.pageFormat}):{' '}
            <strong className="text-slate-900">
              {Math.max(1, Math.ceil(totalLabels / Math.max(1, tpl.columns * tpl.rows)))}
            </strong>
          </div>
          <p className="text-[11px] text-slate-500 pt-1">
            Cada etiqueta exibe automaticamente indicadores coloridos de Fita de Borda (L1/L2/W1/W2),
            Rasgos, Código de Barras, Medida Final e Medida de Corte.
          </p>
        </div>

        <button
          type="button"
          disabled={totalLabels === 0}
          onClick={() => generateLabelsPdf(order, material)}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Gerar PDF de Etiquetas ({totalLabels})
        </button>
      </div>

      {/* Right: Live Label Preview */}
      <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">Pré-visualização em Tempo Real</h3>
          {material.parts.length > 0 && (
            <select
              value={previewPartIdx}
              onChange={(e) => setPreviewPartIdx(Number(e.target.value))}
              className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
            >
              {material.parts.map((p, i) => (
                <option key={p.id} value={i}>
                  #{p.id} {p.name} ({formatDim(p.length, unit)}×{formatDim(p.width, unit)})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center justify-center bg-slate-50 rounded-xl p-8 cad-grid border border-slate-200">
          {previewPart ? (
            <svg
              viewBox={`0 0 ${tpl.widthMm} ${tpl.heightMm}`}
              className="w-full max-w-[540px] bg-white rounded shadow-2xl border border-slate-300"
            >
              {tpl.elements.map((el) => {
                if (el.type === 'EdgingLine' && el.side) {
                  const sideKey = el.side.toLowerCase() as 'l1' | 'l2' | 'w1' | 'w2';
                  const eid = previewPart.edging[sideKey];
                  if (!eid) return null;
                  const et = edgeById.get(eid);
                  return (
                    <rect
                      key={el.id}
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      height={el.height}
                      fill={et?.color || el.color}
                      rx={0.5}
                    />
                  );
                }
                if (el.type === 'SlotLine' && el.side) {
                  const sideKey = el.side.toLowerCase() as 'l1' | 'l2' | 'w1' | 'w2';
                  const gid = previewPart.grooving[sideKey];
                  if (!gid) return null;
                  const gt = grooveById.get(gid);
                  return (
                    <rect
                      key={el.id}
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      height={el.height}
                      fill={gt?.color || el.color}
                    />
                  );
                }
                if (el.type === 'Rectangle') {
                  return (
                    <rect
                      key={el.id}
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      height={el.height}
                      fill={el.filled ? el.color : 'none'}
                      stroke={el.color}
                      strokeWidth={el.strokeWidth ?? 0.35}
                    />
                  );
                }
                if (el.type === 'BarCode') {
                  const code = previewPart.barcode || `${order.info.orderId}-${previewPart.id}`;
                  return (
                    <g key={el.id}>
                      {Array.from({ length: 18 }).map((_, bi) => (
                        <rect
                          key={bi}
                          x={el.x + bi * (el.width / 18)}
                          y={el.y}
                          width={(el.width / 18) * ((code.charCodeAt(bi % code.length) + bi) % 2 === 0 ? 0.65 : 0.35)}
                          height={el.height - 1.6}
                          fill="#0f172a"
                        />
                      ))}
                      <text
                        x={el.x + el.width / 2}
                        y={el.y + el.height}
                        textAnchor="middle"
                        fontSize={1.9}
                        fill="#0f172a"
                        fontFamily="monospace"
                      >
                        {code}
                      </text>
                    </g>
                  );
                }
                if (el.type === 'Text') {
                  const txt = resolvePreviewText(el.field, el.text);
                  const anchor =
                    el.alignH === 'center' ? 'middle' : el.alignH === 'right' ? 'end' : 'start';
                  const tx =
                    el.alignH === 'center'
                      ? el.x + el.width / 2
                      : el.alignH === 'right'
                        ? el.x + el.width
                        : el.x;
                  return (
                    <text
                      key={el.id}
                      x={tx}
                      y={el.y + el.height * 0.72}
                      textAnchor={anchor}
                      fill={el.color}
                      fontSize={(el.fontSize ?? 9) * 0.35}
                      fontWeight={(el.fontSize ?? 9) >= 11 ? 700 : 500}
                    >
                      {txt}
                    </text>
                  );
                }
                return null;
              })}
            </svg>
          ) : (
            <div className="text-slate-500 text-xs">Adicione peças para visualizar a etiqueta.</div>
          )}
        </div>
      </div>
    </div>
  );
};
