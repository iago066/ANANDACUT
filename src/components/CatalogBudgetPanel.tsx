import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import type {
  CatalogEdgingItem,
  CatalogHardwareItem,
  CatalogMdfItem,
  HardwareCategory,
  Material2D,
  MaterialCutResult,
  Order2D,
  PricingCatalog,
  ProjectHardwareUsage,
} from '../types/models';
import { computeProjectBudget, formatBRL } from '../engine/pricing';
import { optimizeMaterial2D } from '../engine/cutter2d';
import {
  Calculator,
  Package,
  Plus,
  Trash2,
  Download,
  Building2,
  Wrench,
  Layers,
  Ribbon,
} from 'lucide-react';

interface CatalogBudgetPanelProps {
  order: Order2D;
  resultsByMat: Record<string, MaterialCutResult>;
  onUpdateCatalog: (catalog: PricingCatalog) => void;
  onUpdateHardwareUsage: (items: ProjectHardwareUsage[]) => void;
  onOptimizeAllMaterials: () => void;
}

const HW_CATEGORY_LABELS: Record<HardwareCategory, string> = {
  puxador: 'Puxador',
  corredica: 'Corrediça',
  dobradica: 'Dobradiça',
  sapata: 'Sapata',
  outros: 'Outros',
};

export const CatalogBudgetPanel: React.FC<CatalogBudgetPanelProps> = ({
  order,
  resultsByMat,
  onUpdateCatalog,
  onUpdateHardwareUsage,
  onOptimizeAllMaterials,
}) => {
  const [subTab, setSubTab] = useState<'budget' | 'catalog'>('budget');

  // Auto-compute missing results cleanly for budget preview without mutating state
  const effectiveResults = useMemo(() => {
    const map: Record<string, MaterialCutResult> = { ...resultsByMat };
    for (const mat of order.materials) {
      if (!map[mat.id] && mat.parts.length > 0) {
        map[mat.id] = optimizeMaterial2D(mat, order.info.numberOfSets);
      }
    }
    return map;
  }, [order.materials, order.info.numberOfSets, resultsByMat]);

  const budget = useMemo(
    () =>
      computeProjectBudget(
        order.materials,
        effectiveResults,
        order.catalog,
        order.hardwareUsage
      ),
    [order.materials, effectiveResults, order.catalog, order.hardwareUsage]
  );

  // Quick-add hardware to project
  const [hwRoom, setHwRoom] = useState(order.materials[0]?.roomName || 'Ambiente Principal');
  const [hwFurn, setHwFurn] = useState(order.materials[0]?.furnitureName || 'Móvel Principal');
  const [hwCatalogId, setHwCatalogId] = useState(order.catalog.hardware[0]?.id || '');
  const [hwQty, setHwQty] = useState('4');

  // Quick-add catalog forms
  const [newMdfName, setNewMdfName] = useState('');
  const [newMdfThick, setNewMdfThick] = useState('18');
  const [newMdfPrice, setNewMdfPrice] = useState('280');

  const [newEdgeName, setNewEdgeName] = useState('');
  const [newEdgeThick, setNewEdgeThick] = useState('0.45');
  const [newEdgeRollM, setNewEdgeRollM] = useState('20');
  const [newEdgePrice, setNewEdgePrice] = useState('38');

  const [newHwCat, setNewHwCat] = useState<HardwareCategory>('puxador');
  const [newHwName, setNewHwName] = useState('');
  const [newHwUnit, setNewHwUnit] = useState('un');
  const [newHwPrice, setNewHwPrice] = useState('20');

  const handleAddProjectHardware = (e: React.FormEvent) => {
    e.preventDefault();
    const cat = order.catalog.hardware.find((h) => h.id === hwCatalogId);
    if (!cat) return;
    const qty = Math.max(1, parseInt(hwQty, 10) || 1);
    const item: ProjectHardwareUsage = {
      id: `hw-u-${Date.now()}`,
      catalogItemId: cat.id,
      category: cat.category,
      name: cat.name,
      roomName: hwRoom.trim() || 'Ambiente Geral',
      furnitureName: hwFurn.trim() || 'Móvel Geral',
      qty,
      unit: cat.unit,
      unitPrice: cat.unitPrice,
    };
    onUpdateHardwareUsage([...order.hardwareUsage, item]);
  };

  const handleAddMdfCatalog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMdfName.trim()) return;
    const item: CatalogMdfItem = {
      id: `mdf-${Date.now()}`,
      name: newMdfName.trim(),
      thickness: Math.max(1, parseFloat(newMdfThick) || 18),
      sheetLength: 2750,
      sheetWidth: 1850,
      pricePerSheet: Math.max(0, parseFloat(newMdfPrice.replace(',', '.')) || 0),
    };
    onUpdateCatalog({ ...order.catalog, mdf: [...order.catalog.mdf, item] });
    setNewMdfName('');
  };

  const handleAddEdgeCatalog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEdgeName.trim()) return;
    const item: CatalogEdgingItem = {
      id: `edg-${Date.now()}`,
      name: newEdgeName.trim(),
      thickness: Math.max(0.1, parseFloat(newEdgeThick.replace(',', '.')) || 0.45),
      rollLengthM: Math.max(1, parseFloat(newEdgeRollM.replace(',', '.')) || 20),
      pricePerRoll: Math.max(0, parseFloat(newEdgePrice.replace(',', '.')) || 0),
      color: '#ef4444',
    };
    onUpdateCatalog({ ...order.catalog, edging: [...order.catalog.edging, item] });
    setNewEdgeName('');
  };

  const handleAddHwCatalog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHwName.trim()) return;
    const item: CatalogHardwareItem = {
      id: `hw-${Date.now()}`,
      category: newHwCat,
      name: newHwName.trim(),
      unit: newHwUnit.trim() || 'un',
      unitPrice: Math.max(0, parseFloat(newHwPrice.replace(',', '.')) || 0),
    };
    onUpdateCatalog({ ...order.catalog, hardware: [...order.catalog.hardware, item] });
    setNewHwName('');
  };

  const exportBudgetPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const m = 14;
    let y = 20;

    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('AnandaCut PRO — Orcamento por Ambiente e Movel', m, 8.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Pedido: ${order.info.orderId || '-'} | Cliente: ${order.info.client || '-'} | Data: ${order.info.dateOfOrder || '-'}`,
      m,
      14.5
    );
    doc.setTextColor(15, 23, 42);
    y = 26;

    // Summary Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(m, y, pageW - m * 2, 22, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`MDF (proporcional): ${formatBRL(budget.mdfCost)}`, m + 4, y + 7);
    doc.text(
      `Fita de Borda (${budget.edgingMeters.toFixed(1)}m / ${budget.edgingRolls} rolos): ${formatBRL(budget.edgingCost)}`,
      m + 4,
      y + 13
    );
    doc.text(`Ferragens: ${formatBRL(budget.hardwareCost)}`, m + 4, y + 19);
    doc.setFontSize(13);
    doc.text(`TOTAL: ${formatBRL(budget.grandTotal)}`, pageW - m - 4, y + 14, { align: 'right' });
    y += 28;

    for (const room of budget.rooms) {
      if (y > pageH - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFillColor(241, 245, 249);
      doc.rect(m, y, pageW - m * 2, 7.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`Ambiente: ${room.roomName}`, m + 3, y + 5.2);
      doc.text(formatBRL(room.grandTotal), pageW - m - 3, y + 5.2, { align: 'right' });
      y += 10;

      for (const furn of room.furnitures) {
        if (y > pageH - 28) {
          doc.addPage();
          y = 18;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.text(`• ${furn.furnitureName}`, m + 3, y);
        doc.text(formatBRL(furn.grandTotal), pageW - m - 3, y, { align: 'right' });
        y += 5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        for (const mat of furn.materials) {
          const sheetsDesc = mat.sheetLines
            .map((sl) =>
              sl.billableFraction < 0.999
                ? `Chapa #${sl.sheetIndex}: ${sl.utilizationPct.toFixed(0)}% (${formatBRL(sl.cost)})`
                : `Chapa #${sl.sheetIndex}: 100% (${formatBRL(sl.cost)})`
            )
            .join(' | ');
          doc.text(
            `  MDF ${mat.materialName} (${mat.thickness}mm) — ${mat.sheetsCount} folha(s): ${sheetsDesc}`,
            m + 4,
            y
          );
          y += 4.5;
          for (const ed of mat.edgingLines) {
            doc.text(
              `  Fita ${ed.name}: ${ed.totalMeters.toFixed(1)} m (${ed.rollsNeeded} rolo(s) de ${ed.rollLengthM}m — integral) = ${formatBRL(ed.totalCost)}`,
              m + 4,
              y
            );
            y += 4.5;
          }
        }
        for (const hw of furn.hardware) {
          doc.text(
            `  Ferragem: ${hw.name} — ${hw.qty} ${hw.unit} x ${formatBRL(hw.unitPrice)} = ${formatBRL(hw.qty * hw.unitPrice)}`,
            m + 4,
            y
          );
          y += 4.5;
        }
        y += 3;
      }
    }

    const safe = (order.info.orderId || 'orcamento_anandacut').replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`${safe}_orcamento.pdf`);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('budget')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              subTab === 'budget'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Calculator className="w-4 h-4" />
            Orçamento por Ambiente & Móvel
          </button>
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              subTab === 'catalog'
                ? 'bg-amber-500 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Package className="w-4 h-4" />
            Cadastro de Materiais & Ferragens (Preços)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOptimizeAllMaterials}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Recalcular Todos os Materiais
          </button>
          <button
            type="button"
            onClick={exportBudgetPdf}
            disabled={budget.rooms.length === 0}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Baixar Orçamento PDF
          </button>
        </div>
      </div>

      {/* ==================== TAB 1: BUDGET BY ROOM & FURNITURE ==================== */}
      {subTab === 'budget' && (
        <div className="space-y-4">
          {/* Grand KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
              <div className="text-xs font-medium text-amber-800">Total Geral do Orçamento</div>
              <div className="text-2xl font-extrabold text-amber-700 font-mono mt-1">
                {formatBRL(budget.grandTotal)}
              </div>
              <div className="text-[11px] text-amber-700/80 mt-0.5">
                {budget.rooms.length} ambiente(s)
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
                <span>Chapas de MDF (Proporcional)</span>
                <Layers className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">
                {formatBRL(budget.mdfCost)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {budget.totalPhysicalSheets} folha(s) ({budget.totalBillableSheets.toFixed(2)} cobráveis)
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
                <span>Fita de Borda (Rolos Inteiros)</span>
                <Ribbon className="w-4 h-4 text-rose-500" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">
                {formatBRL(budget.edgingCost)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {budget.edgingMeters.toFixed(1)} m totais →{' '}
                <strong className="text-slate-800">{budget.edgingRolls} rolo(s)</strong>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="text-xs font-medium text-slate-500 flex items-center justify-between">
                <span>Ferragens</span>
                <Wrench className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono mt-1">
                {formatBRL(budget.hardwareCost)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {order.hardwareUsage.reduce((a, h) => a + h.qty, 0)} item(ns) no projeto
              </div>
            </div>
          </div>

          {/* Pricing Rules Info Banner */}
          <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-2.5 text-xs text-sky-900 flex flex-wrap gap-x-6 gap-y-1">
            <span>
              <strong>Regra MDF:</strong> chapas inteiras cobram 100%; a última chapa parcial cobra{' '}
              <strong>proporcional ao uso</strong> (ex.: 50% usada = metade do valor).
            </span>
            <span>
              <strong>Regra Fita de Borda:</strong> exibida em <strong>metros</strong>; rolos
              arredondados para cima (ex.: 26m ÷ 20m = 2 rolos) com <strong>valor integral</strong>.
            </span>
          </div>

          {/* Add Hardware to a Room/Furniture */}
          <form
            onSubmit={handleAddProjectHardware}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs"
          >
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Wrench className="w-4 h-4 text-amber-500" />
              Adicionar Ferragem ao Orçamento do Projeto
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end text-xs">
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Ambiente</label>
                <input
                  type="text"
                  value={hwRoom}
                  onChange={(e) => setHwRoom(e.target.value)}
                  placeholder="Ex: Cozinha"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-slate-900"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Móvel</label>
                <input
                  type="text"
                  value={hwFurn}
                  onChange={(e) => setHwFurn(e.target.value)}
                  placeholder="Ex: Armário Aéreo"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-slate-900"
                />
              </div>
              <div className="col-span-2 sm:col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Ferragem (Catálogo)</label>
                <select
                  value={hwCatalogId}
                  onChange={(e) => setHwCatalogId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-slate-900"
                >
                  {order.catalog.hardware.map((h) => (
                    <option key={h.id} value={h.id}>
                      [{HW_CATEGORY_LABELS[h.category]}] {h.name} ({formatBRL(h.unitPrice)}/{h.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[11px] text-slate-500 mb-1">Qtd</label>
                <input
                  type="number"
                  min={1}
                  value={hwQty}
                  onChange={(e) => setHwQty(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 font-mono text-slate-900 text-center"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Lançar
                </button>
              </div>
            </div>
          </form>

          {/* Rooms -> Furnitures Breakdown */}
          {budget.rooms.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Adicione peças na aba <strong>Peças & Chapa</strong> ou envie um PDF/Foto na aba{' '}
              <strong>IA Foto/PDF</strong> para visualizar o orçamento detalhado por ambiente e móvel.
            </div>
          ) : (
            <div className="space-y-4">
              {budget.rooms.map((room) => (
                <div
                  key={room.roomName}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
                >
                  <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-amber-600" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Ambiente: {room.roomName}
                      </h3>
                      <span className="text-xs text-slate-500">
                        ({room.furnitures.length}{' '}
                        {room.furnitures.length === 1 ? 'móvel' : 'móveis'} •{' '}
                        {room.totalPhysicalSheets} folha(s))
                      </span>
                    </div>
                    <div className="text-sm font-extrabold font-mono text-amber-700">
                      Subtotal Ambiente: {formatBRL(room.grandTotal)}
                    </div>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {room.furnitures.map((furn) => (
                      <div key={furn.furnitureName} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {furn.furnitureName}
                            </div>
                            <div className="text-xs text-slate-500">
                              {furn.totalPhysicalSheets} folha(s) MDF ({furn.totalBillableSheets.toFixed(2)} cobráveis) •{' '}
                              Fita: <strong className="text-slate-700">{furn.edgingMeters.toFixed(1)} m</strong> ({furn.edgingRolls} rolo(s))
                            </div>
                          </div>
                          <div className="text-base font-extrabold font-mono text-slate-900">
                            {formatBRL(furn.grandTotal)}
                          </div>
                        </div>

                        {/* MDF & Edging Lines */}
                        {furn.materials.map((mat) => (
                          <div
                            key={mat.materialId}
                            className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-800">
                                {mat.materialName} ({mat.thickness}mm) —{' '}
                                <span className="font-mono text-slate-500">
                                  {formatBRL(mat.pricePerSheet)}/chapa
                                </span>
                              </span>
                              <span className="font-mono font-bold text-slate-900">
                                {formatBRL(mat.mdfCost)}
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                              {mat.sheetLines.map((sl) => (
                                <span
                                  key={sl.sheetIndex}
                                  className={`px-2 py-1 rounded-md border font-mono text-[11px] ${
                                    sl.billableFraction < 0.999
                                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                                      : 'bg-white border-slate-200 text-slate-700'
                                  }`}
                                >
                                  Chapa #{sl.sheetIndex}:{' '}
                                  {sl.billableFraction < 0.999
                                    ? `${sl.utilizationPct.toFixed(1)}% usada → ${formatBRL(sl.cost)} (proporcional)`
                                    : `100% → ${formatBRL(sl.cost)}`}
                                </span>
                              ))}
                            </div>

                            {mat.edgingLines.length > 0 && (
                              <div className="pt-1.5 border-t border-slate-200 space-y-1">
                                {mat.edgingLines.map((ed) => (
                                  <div
                                    key={ed.edgeTypeId}
                                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                  >
                                    <span className="flex items-center gap-1.5 text-slate-700">
                                      <span
                                        className="w-2.5 h-2.5 rounded-full"
                                        style={{ backgroundColor: ed.color }}
                                      />
                                      <strong>Fita {ed.name}:</strong>{' '}
                                      <span className="font-mono font-bold text-slate-900">
                                        {ed.totalMeters.toFixed(1)} metros
                                      </span>{' '}
                                      →{' '}
                                      <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                                        {ed.rollsNeeded} {ed.rollsNeeded === 1 ? 'rolo' : 'rolos'} de{' '}
                                        {ed.rollLengthM}m (integral)
                                      </span>
                                    </span>
                                    <span className="font-mono font-bold text-slate-900">
                                      {ed.rollsNeeded} × {formatBRL(ed.pricePerRoll)} ={' '}
                                      {formatBRL(ed.totalCost)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}

                        {/* Hardware Lines for this Furniture */}
                        {furn.hardware.length > 0 && (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                            <div className="font-semibold text-slate-600 text-[11px] uppercase">
                              Ferragens do Móvel
                            </div>
                            {furn.hardware.map((hw) => (
                              <div
                                key={hw.id}
                                className="flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                    {HW_CATEGORY_LABELS[hw.category]}
                                  </span>
                                  <span className="text-slate-800 font-medium">{hw.name}</span>
                                </div>
                                <div className="flex items-center gap-2 font-mono">
                                  <input
                                    type="number"
                                    min={1}
                                    value={hw.qty}
                                    onChange={(e) =>
                                      onUpdateHardwareUsage(
                                        order.hardwareUsage.map((x) =>
                                          x.id === hw.id
                                            ? { ...x, qty: Math.max(1, parseInt(e.target.value, 10) || 1) }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-14 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-center text-slate-900"
                                  />
                                  <span className="text-slate-500">{hw.unit} ×</span>
                                  <input
                                    type="number"
                                    step="0.5"
                                    value={hw.unitPrice}
                                    onChange={(e) =>
                                      onUpdateHardwareUsage(
                                        order.hardwareUsage.map((x) =>
                                          x.id === hw.id
                                            ? { ...x, unitPrice: Math.max(0, parseFloat(e.target.value) || 0) }
                                            : x
                                        )
                                      )
                                    }
                                    className="w-20 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-right text-slate-900"
                                  />
                                  <span className="font-bold text-slate-900 w-24 text-right">
                                    {formatBRL(hw.qty * hw.unitPrice)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateHardwareUsage(
                                        order.hardwareUsage.filter((x) => x.id !== hw.id)
                                      )
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: MATERIALS & HARDWARE PRICE CATALOG ==================== */}
      {subTab === 'catalog' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* 1. MDF Catalog */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-500" />
              Chapas de MDF / MDP / HDF (Preço por Folha)
            </h3>

            <form onSubmit={handleAddMdfCatalog} className="grid grid-cols-12 gap-2 text-xs">
              <input
                type="text"
                value={newMdfName}
                onChange={(e) => setNewMdfName(e.target.value)}
                placeholder="Ex: MDF Freijó 18mm"
                className="col-span-6 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
              />
              <input
                type="number"
                value={newMdfThick}
                onChange={(e) => setNewMdfThick(e.target.value)}
                placeholder="mm"
                className="col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-slate-900 text-center"
              />
              <input
                type="number"
                step="0.5"
                value={newMdfPrice}
                onChange={(e) => setNewMdfPrice(e.target.value)}
                placeholder="R$"
                className="col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-slate-900 text-right"
              />
              <button
                type="submit"
                className="col-span-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            <div className="divide-y divide-slate-200 text-xs">
              {order.catalog.mdf.map((m) => (
                <div key={m.id} className="py-2 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={m.name}
                    onChange={(e) =>
                      onUpdateCatalog({
                        ...order.catalog,
                        mdf: order.catalog.mdf.map((x) =>
                          x.id === m.id ? { ...x, name: e.target.value } : x
                        ),
                      })
                    }
                    className="flex-1 min-w-[140px] bg-transparent border-b border-transparent focus:border-amber-500 text-slate-900 font-medium outline-none"
                  />
                  <label className="flex items-center gap-1 font-mono text-slate-500">
                    <input
                      type="number"
                      value={m.thickness}
                      onChange={(e) =>
                        onUpdateCatalog({
                          ...order.catalog,
                          mdf: order.catalog.mdf.map((x) =>
                            x.id === m.id ? { ...x, thickness: parseFloat(e.target.value) || 18 } : x
                          ),
                        })
                      }
                      className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-slate-900 text-right"
                    />
                    mm
                  </label>
                  <label className="flex items-center gap-1 font-mono text-slate-500">
                    R$
                    <input
                      type="number"
                      step="1"
                      value={m.pricePerSheet}
                      onChange={(e) =>
                        onUpdateCatalog({
                          ...order.catalog,
                          mdf: order.catalog.mdf.map((x) =>
                            x.id === m.id
                              ? { ...x, pricePerSheet: Math.max(0, parseFloat(e.target.value) || 0) }
                              : x
                          ),
                        })
                      }
                      className="w-20 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 text-right font-bold"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCatalog({
                        ...order.catalog,
                        mdf: order.catalog.mdf.filter((x) => x.id !== m.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Edgebanding Catalog (Rolls of 20m) */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Ribbon className="w-4 h-4 text-rose-500" />
              Fitas de Borda (Metros por Rolo & Valor Integral do Rolo)
            </h3>

            <form onSubmit={handleAddEdgeCatalog} className="grid grid-cols-12 gap-2 text-xs">
              <input
                type="text"
                value={newEdgeName}
                onChange={(e) => setNewEdgeName(e.target.value)}
                placeholder="Ex: Fita Freijó 0.45mm"
                className="col-span-5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
              />
              <input
                type="number"
                step="0.05"
                value={newEdgeThick}
                onChange={(e) => setNewEdgeThick(e.target.value)}
                placeholder="mm"
                className="col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-1.5 py-1.5 font-mono text-slate-900 text-center"
              />
              <input
                type="number"
                value={newEdgeRollM}
                onChange={(e) => setNewEdgeRollM(e.target.value)}
                placeholder="20m"
                className="col-span-1 bg-slate-50 border border-slate-300 rounded-lg px-1 py-1.5 font-mono text-slate-900 text-center"
                title="Metros por rolo"
              />
              <input
                type="number"
                step="0.5"
                value={newEdgePrice}
                onChange={(e) => setNewEdgePrice(e.target.value)}
                placeholder="R$"
                className="col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-slate-900 text-right"
              />
              <button
                type="submit"
                className="col-span-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            <div className="divide-y divide-slate-200 text-xs">
              {order.catalog.edging.map((ed) => (
                <div key={ed.id} className="py-2 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={ed.name}
                    onChange={(e) =>
                      onUpdateCatalog({
                        ...order.catalog,
                        edging: order.catalog.edging.map((x) =>
                          x.id === ed.id ? { ...x, name: e.target.value } : x
                        ),
                      })
                    }
                    className="flex-1 min-w-[130px] bg-transparent border-b border-transparent focus:border-amber-500 text-slate-900 font-medium outline-none"
                  />
                  <label className="flex items-center gap-1 font-mono text-slate-500">
                    Rolo:
                    <input
                      type="number"
                      value={ed.rollLengthM}
                      onChange={(e) =>
                        onUpdateCatalog({
                          ...order.catalog,
                          edging: order.catalog.edging.map((x) =>
                            x.id === ed.id
                              ? { ...x, rollLengthM: Math.max(1, parseFloat(e.target.value) || 20) }
                              : x
                          ),
                        })
                      }
                      className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-slate-900 text-center"
                    />
                    m
                  </label>
                  <label className="flex items-center gap-1 font-mono text-slate-500">
                    R$
                    <input
                      type="number"
                      step="0.5"
                      value={ed.pricePerRoll}
                      onChange={(e) =>
                        onUpdateCatalog({
                          ...order.catalog,
                          edging: order.catalog.edging.map((x) =>
                            x.id === ed.id
                              ? { ...x, pricePerRoll: Math.max(0, parseFloat(e.target.value) || 0) }
                              : x
                          ),
                        })
                      }
                      className="w-20 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 text-right font-bold"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCatalog({
                        ...order.catalog,
                        edging: order.catalog.edging.filter((x) => x.id !== ed.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Hardware Catalog (Puxador, Corrediça, Dobradiça, Sapata) */}
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-sky-600" />
              Ferragens (Puxador, Corrediça, Dobradiça, Sapata e Outros)
            </h3>

            <form onSubmit={handleAddHwCatalog} className="grid grid-cols-2 sm:grid-cols-12 gap-2 text-xs">
              <select
                value={newHwCat}
                onChange={(e) => setNewHwCat(e.target.value as HardwareCategory)}
                className="sm:col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-slate-900"
              >
                <option value="puxador">Puxador</option>
                <option value="corredica">Corrediça</option>
                <option value="dobradica">Dobradiça</option>
                <option value="sapata">Sapata</option>
                <option value="outros">Outros</option>
              </select>
              <input
                type="text"
                value={newHwName}
                onChange={(e) => setNewHwName(e.target.value)}
                placeholder="Ex: Corrediça Oculta 450mm, Puxador Cava..."
                className="sm:col-span-5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
              />
              <input
                type="text"
                value={newHwUnit}
                onChange={(e) => setNewHwUnit(e.target.value)}
                placeholder="un / par"
                className="sm:col-span-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 text-center text-slate-900"
              />
              <input
                type="number"
                step="0.5"
                value={newHwPrice}
                onChange={(e) => setNewHwPrice(e.target.value)}
                placeholder="R$"
                className="sm:col-span-2 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1.5 font-mono text-slate-900 text-right"
              />
              <button
                type="submit"
                className="col-span-2 sm:col-span-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold py-1.5 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Cadastrar
              </button>
            </form>

            <div className="divide-y divide-slate-200 text-xs">
              {order.catalog.hardware.map((hw) => (
                <div key={hw.id} className="py-2 flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 font-semibold text-[11px] w-24 text-center">
                    {HW_CATEGORY_LABELS[hw.category]}
                  </span>
                  <input
                    type="text"
                    value={hw.name}
                    onChange={(e) =>
                      onUpdateCatalog({
                        ...order.catalog,
                        hardware: order.catalog.hardware.map((x) =>
                          x.id === hw.id ? { ...x, name: e.target.value } : x
                        ),
                      })
                    }
                    className="flex-1 min-w-[160px] bg-transparent border-b border-transparent focus:border-amber-500 text-slate-900 font-medium outline-none"
                  />
                  <input
                    type="text"
                    value={hw.unit}
                    onChange={(e) =>
                      onUpdateCatalog({
                        ...order.catalog,
                        hardware: order.catalog.hardware.map((x) =>
                          x.id === hw.id ? { ...x, unit: e.target.value } : x
                        ),
                      })
                    }
                    className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-center text-slate-700"
                  />
                  <label className="flex items-center gap-1 font-mono text-slate-500">
                    R$
                    <input
                      type="number"
                      step="0.5"
                      value={hw.unitPrice}
                      onChange={(e) =>
                        onUpdateCatalog({
                          ...order.catalog,
                          hardware: order.catalog.hardware.map((x) =>
                            x.id === hw.id
                              ? { ...x, unitPrice: Math.max(0, parseFloat(e.target.value) || 0) }
                              : x
                          ),
                        })
                      }
                      className="w-20 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 text-right font-bold"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCatalog({
                        ...order.catalog,
                        hardware: order.catalog.hardware.filter((x) => x.id !== hw.id),
                      })
                    }
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
