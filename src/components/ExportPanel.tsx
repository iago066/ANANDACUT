import React, { useMemo } from 'react';
import type {
  DxfOptions,
  KdtExportOptions,
  LayoutColorMode,
  Material2D,
  MaterialCutResult,
  Order2D,
  PageFormat,
  PdfSettings,
  StartCorner,
} from '../types/models';
import { generateCuttingPlanPdf, generateLabelsPdf } from '../exporters/pdfExporter';
import { generateDxf } from '../exporters/dxfExporter';
import { generateKdtXml } from '../exporters/kdtXmlExporter';
import {
  exportPartsCsv,
  exportProjectCutxWorkbook,
  triggerTextDownload,
} from '../exporters/excelCutxExporter';
import { FileText, Cpu, FileSpreadsheet, Download, Tag, Code2 } from 'lucide-react';

interface ExportPanelProps {
  order: Order2D;
  material: Material2D;
  result: MaterialCutResult | null;
  onUpdatePdf: (s: PdfSettings) => void;
  onUpdateDxf: (d: DxfOptions) => void;
  onUpdateKdt: (k: KdtExportOptions) => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  order,
  material,
  result,
  onUpdatePdf,
  onUpdateDxf,
  onUpdateKdt,
}) => {
  const safeBase = (order.info.orderId || 'anandacut').replace(/[^a-zA-Z0-9_-]/g, '_');

  const kdtPreview = useMemo(() => {
    if (!result || result.sheets.length === 0) return '';
    return generateKdtXml(result.sheets, material, order.info, order.kdtOptions);
  }, [result, material, order.info, order.kdtOptions]);

  const handleDownloadDxf = () => {
    if (!result) return;
    const dxf = generateDxf(result.sheets, material, order.dxfOptions);
    triggerTextDownload(`${safeBase}_${material.name.replace(/\W+/g, '_')}.dxf`, dxf);
  };

  const handleDownloadKdt = () => {
    if (!kdtPreview) return;
    triggerTextDownload(
      `${safeBase}_${order.kdtOptions.format}.xml`,
      kdtPreview,
      'application/xml;charset=utf-8'
    );
  };

  const handleDownloadJson = () => {
    triggerTextDownload(
      `${safeBase}.anandacut.json`,
      JSON.stringify(order, null, 2),
      'application/json;charset=utf-8'
    );
  };

  const handleDownloadCsv = () => {
    triggerTextDownload(
      `${safeBase}_pecas.csv`,
      exportPartsCsv(material),
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. PDF Report Exporter */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <FileText className="w-4 h-4 text-rose-600" />
          Relatório PDF Completo & Etiquetas
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Formato do Papel</label>
            <select
              value={order.pdfSettings.pageFormat}
              onChange={(e) =>
                onUpdatePdf({ ...order.pdfSettings, pageFormat: e.target.value as PageFormat })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="LETTER">Carta / Letter</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Estilo de Cor</label>
            <select
              value={order.pdfSettings.colorMode}
              onChange={(e) =>
                onUpdatePdf({ ...order.pdfSettings, colorMode: e.target.value as LayoutColorMode })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900"
            >
              <option value="COLORED">Colorido</option>
              <option value="GRAYSCALE">Escala de Cinza</option>
              <option value="WHITE">Branco (Economia de Tinta)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
          {(
            [
              ['resultsPage', 'Página de Resumo / KPIs'],
              ['partsList', 'Lista de Peças'],
              ['cutSizePartsList', 'Coluna Medida de Corte'],
              ['partsListEdging', 'Fitas de Borda na Lista'],
              ['partsListGrooves', 'Rasgos na Lista'],
              ['remnantsList', 'Tabela de Sobras Úteis'],
              ['cuttingLayouts', 'Desenhos dos Mapas de Corte'],
              ['cuttingLayoutsEdging', 'Bordas nos Mapas'],
              ['cuttingLayoutsGrooves', 'Rasgos nos Mapas'],
              ['cuttingLayoutsRests', 'Desenhar Sobras'],
              ['cuttingLayoutsRestsSizes', 'Cotas das Sobras'],
              ['groupIdenticalSheets', 'Agrupar Chapas Idênticas (×N)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={order.pdfSettings[key]}
                onChange={(e) =>
                  onUpdatePdf({ ...order.pdfSettings, [key]: e.target.checked })
                }
                className="accent-amber-500"
              />
              {label}
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            disabled={!result}
            onClick={() => result && generateCuttingPlanPdf(order, material, result)}
            className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Baixar PDF do Plano
          </button>
          <button
            type="button"
            disabled={material.parts.length === 0}
            onClick={() => generateLabelsPdf(order, material)}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-amber-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Tag className="w-4 h-4" /> PDF Etiquetas
          </button>
        </div>
      </div>

      {/* 2. DXF CNC Exporter */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Cpu className="w-4 h-4 text-sky-600" />
          Exportação DXF para Router CNC / CAD
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Origem (Zero Máquina)</label>
            <select
              value={order.dxfOptions.startPoint}
              onChange={(e) =>
                onUpdateDxf({ ...order.dxfOptions, startPoint: e.target.value as StartCorner })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900"
            >
              <option value="LEFT_BOTTOM">Inferior Esquerdo (Padrão CAD)</option>
              <option value="LEFT_TOP">Superior Esquerdo</option>
              <option value="RIGHT_BOTTOM">Inferior Direito</option>
              <option value="RIGHT_TOP">Superior Direito</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Direção de Corte</label>
            <select
              value={order.dxfOptions.direction}
              onChange={(e) =>
                onUpdateDxf({
                  ...order.dxfOptions,
                  direction: e.target.value as 'HORZ' | 'VERT',
                })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900"
            >
              <option value="HORZ">Horizontal (Eixo X)</option>
              <option value="VERT">Vertical (Eixo Y)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
          {(
            [
              ['contour', 'Camada CONTOUR (Chapa)'],
              ['parts', 'Camada PARTS (Peças)'],
              ['cuts', 'Camada CUTS (Linhas de Corte)'],
              ['rests', 'Camada RESTS (Sobras Úteis)'],
              ['grooves', 'Camada GROOVES (Rasgos)'],
              ['texts', 'Camada TEXTS (Legendas)'],
              ['optimizeCuts', 'Otimizar Trajeto (Vizinho Mais Próximo)'],
              ['colored', 'Cores por Camada (ACI)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={order.dxfOptions[key]}
                onChange={(e) => onUpdateDxf({ ...order.dxfOptions, [key]: e.target.checked })}
                className="accent-sky-500"
              />
              {label}
            </label>
          ))}
        </div>

        <button
          type="button"
          disabled={!result}
          onClick={handleDownloadDxf}
          className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download className="w-4 h-4" /> Baixar Arquivo .DXF (Todas as Chapas)
        </button>
      </div>

      {/* 3. KDT / KS828 Beam-Saw Post-Processor */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Code2 className="w-4 h-4 text-amber-600" />
          Pós-Processador Seccionadora CNC (KDT / KS828 XML)
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Formato CNC</label>
            <select
              value={order.kdtOptions.format}
              onChange={(e) =>
                onUpdateKdt({
                  ...order.kdtOptions,
                  format: e.target.value as 'KDT' | 'KS828',
                })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-slate-900"
            >
              <option value="KDT">KDT OPT XML</option>
              <option value="KS828">KS828 XML</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Sobra Mín. L (mm)</label>
            <input
              type="number"
              value={order.kdtOptions.minRestLength}
              onChange={(e) =>
                onUpdateKdt({
                  ...order.kdtOptions,
                  minRestLength: parseFloat(e.target.value) || 0,
                })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Sobra Mín. W (mm)</label>
            <input
              type="number"
              value={order.kdtOptions.minRestWidth}
              onChange={(e) =>
                onUpdateKdt({
                  ...order.kdtOptions,
                  minRestWidth: parseFloat(e.target.value) || 0,
                })
              }
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 font-mono text-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
          {(
            [
              ['exportSheets', 'Exportar Chapas Inteiras'],
              ['exportRemnants', 'Exportar Retalhos Usados'],
              ['labelParts', 'Gerar PRINT_CODE Peças'],
              ['labelRemnants', 'Gerar PRINT_CODE Sobras'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={order.kdtOptions[key]}
                onChange={(e) => onUpdateKdt({ ...order.kdtOptions, [key]: e.target.checked })}
                className="accent-amber-500"
              />
              {label}
            </label>
          ))}
        </div>

        {kdtPreview && (
          <pre className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[10px] font-mono text-emerald-700 max-h-36 overflow-auto">
            {kdtPreview.slice(0, 1400)}
            {kdtPreview.length > 1400 ? '\n... (truncado na prévia)' : ''}
          </pre>
        )}

        <button
          type="button"
          disabled={!kdtPreview}
          onClick={handleDownloadKdt}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Download className="w-4 h-4" /> Baixar XML ({order.kdtOptions.format})
        </button>
      </div>

      {/* 4. Project & Spreadsheet Files (.cutx / .xlsx / .csv / .json) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          Arquivos de Projeto & Planilhas (.cutx / .xlsx / .csv / .json)
        </div>
        <p className="text-xs text-slate-500">
          O formato <code className="text-amber-700">.cutx</code> (compatível com AnandaCut PRO / SketchCut) é uma pasta de trabalho Excel multi-abas (Parameters, Parts, Snips, Results, Coords). Você pode exportar e reabrir projetos neste formato ou em JSON completo.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => exportProjectCutxWorkbook(order, material, result, 'cutx')}
            className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Salvar Projeto .CUTX
          </button>
          <button
            type="button"
            onClick={() => exportProjectCutxWorkbook(order, material, result, 'xlsx')}
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-emerald-700 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Exportar Excel .XLSX
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Exportar Lista .CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-amber-700 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Backup Completo .JSON
          </button>
        </div>
      </div>
    </div>
  );
};
