import React, { useEffect, useState } from 'react';
import type { Material2D, MaterialCutResult, Order2D, Remnant2D } from './types/models';
import {
  DEFAULT_CATALOG,
  createEmptyOrder,
  createMaterial,
  createSampleOrder,
} from './data/defaults';
import { optimizeMaterial2D } from './engine/cutter2d';
import { useT } from './i18n/translations';
import { PartsPanel } from './components/PartsPanel';
import { RemnantsPanel } from './components/RemnantsPanel';
import { ResultsPanel } from './components/ResultsPanel';
import { EditorPanel } from './components/EditorPanel';
import { CuttingModePanel } from './components/CuttingModePanel';
import { Linear1DPanel } from './components/Linear1DPanel';
import { LabelsPanel } from './components/LabelsPanel';
import { ExportPanel } from './components/ExportPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { AiVisionPanel } from './components/AiVisionPanel';
import { CatalogBudgetPanel } from './components/CatalogBudgetPanel';
import {
  exportProjectCutxWorkbook,
  importCutxProject,
} from './exporters/excelCutxExporter';
import {
  LayoutGrid,
  Recycle,
  Scissors,
  Move,
  CheckSquare,
  Ruler,
  Tag,
  Download,
  Settings,
  FolderOpen,
  Save,
  FilePlus2,
  Menu,
  X,
  Sparkles,
  Calculator,
} from 'lucide-react';

type TabKey =
  | 'parts'
  | 'ai'
  | 'budget'
  | 'remnants'
  | 'results'
  | 'editor'
  | 'cutting'
  | 'linear'
  | 'labels'
  | 'export'
  | 'settings';

const STORAGE_KEY = 'anandacut_pro_order_v1';

function loadInitialOrder(): Order2D {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Order2D>;
      if (parsed && Array.isArray(parsed.materials) && parsed.materials.length > 0) {
        const empty = createEmptyOrder();
        return {
          ...empty,
          ...parsed,
          catalog: parsed.catalog ?? structuredClone(DEFAULT_CATALOG),
          hardwareUsage: Array.isArray(parsed.hardwareUsage) ? parsed.hardwareUsage : [],
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return createEmptyOrder();
}

export default function App() {
  const [order, setOrder] = useState<Order2D>(loadInitialOrder);
  const [resultsByMat, setResultsByMat] = useState<Record<string, MaterialCutResult>>(() => {
    const init = loadInitialOrder();
    const first = init.materials[init.activeMaterialIndex] ?? init.materials[0];
    return first && first.parts.length > 0
      ? { [first.id]: optimizeMaterial2D(first, init.info.numberOfSets) }
      : {};
  });
  const [activeTab, setActiveTab] = useState<TabKey>('parts');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const t = useT(order.language);
  const activeMaterial =
    order.materials[order.activeMaterialIndex] ?? order.materials[0];
  const activeResult = resultsByMat[activeMaterial.id] ?? null;

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
    } catch {
      // ignore quota
    }
  }, [order]);

  const updateActiveMaterial = (nextMat: Material2D) => {
    setOrder((prev) => ({
      ...prev,
      materials: prev.materials.map((m, idx) =>
        idx === prev.activeMaterialIndex ? nextMat : m
      ),
    }));
  };

  const runOptimize = (goToResults = true) => {
    const res = optimizeMaterial2D(activeMaterial, order.info.numberOfSets);
    setResultsByMat((prev) => ({ ...prev, [activeMaterial.id]: res }));
    if (goToResults) setActiveTab('results');
    notify(
      `Otimizado: ${res.stats.sheetsCount} chapa(s)${
        res.stats.usedRemnantsCount ? ` + ${res.stats.usedRemnantsCount} retalho(s)` : ''
      } • ${res.stats.utilizationPct.toFixed(1)}% aproveitamento`
    );
  };

  const runOptimizeAll = () => {
    const next: Record<string, MaterialCutResult> = {};
    for (const m of order.materials) {
      if (m.parts.length > 0) {
        next[m.id] = optimizeMaterial2D(m, order.info.numberOfSets);
      }
    }
    setResultsByMat(next);
    notify(`Todos os ${Object.keys(next).length} material(is) recalculados!`);
  };

  const handleAddMaterial = () => {
    const idx = order.materials.length + 1;
    const mat = createMaterial(`mat-${Date.now()}`, `MDF Material ${idx}`, 18, 2750, 1850);
    setOrder((prev) => ({
      ...prev,
      materials: [...prev.materials, mat],
      activeMaterialIndex: prev.materials.length,
    }));
  };

  const handleDeleteMaterial = (idx: number) => {
    if (order.materials.length <= 1) return;
    setOrder((prev) => {
      const next = prev.materials.filter((_, i) => i !== idx);
      return {
        ...prev,
        materials: next,
        activeMaterialIndex: Math.min(prev.activeMaterialIndex, next.length - 1),
      };
    });
  };

  const handleSaveOffcutsToRemnants = () => {
    if (!activeResult) return;
    const usable = activeResult.sheets.flatMap((s) =>
      s.offcuts
        .filter((o) => o.usable)
        .map((o) => ({ sheetIdx: s.index, ...o }))
    );
    if (usable.length === 0) return;

    let nextId = activeMaterial.remnants.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    const added: Remnant2D[] = usable.map((o) => ({
      id: nextId++,
      length: Math.round(o.length * 10) / 10,
      width: Math.round(o.width * 10) / 10,
      qty: 1,
      margins: { allTheSame: true, margin: 5, l1: 5, l2: 5, w1: 5, w2: 5 },
      label: `Sobra Chapa #${o.sheetIdx}`,
    }));
    updateActiveMaterial({
      ...activeMaterial,
      remnants: [...activeMaterial.remnants, ...added],
    });
    notify(`${added.length} sobra(s) adicionada(s) ao estoque de retalhos!`);
  };

  const handleOpenProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text) as Order2D;
        if (parsed && Array.isArray(parsed.materials)) {
          const merged: Order2D = {
            ...createEmptyOrder(),
            ...parsed,
            catalog: parsed.catalog ?? order.catalog,
            hardwareUsage: Array.isArray(parsed.hardwareUsage) ? parsed.hardwareUsage : [],
          };
          setOrder(merged);
          const m0 = merged.materials[0];
          if (m0 && m0.parts.length > 0) {
            setResultsByMat({ [m0.id]: optimizeMaterial2D(m0, merged.info.numberOfSets) });
          }
          notify(`Projeto JSON carregado: ${file.name}`);
        }
      } else {
        const imported = await importCutxProject(file, order);
        setOrder(imported);
        const m0 = imported.materials[0];
        if (m0 && m0.parts.length > 0) {
          setResultsByMat({ [m0.id]: optimizeMaterial2D(m0, imported.info.numberOfSets) });
        }
        notify(`Projeto .CUTX/.XLSX importado: ${file.name}`);
      }
    } catch (err) {
      notify(`Erro ao abrir arquivo: ${(err as Error).message}`);
    }
    e.target.value = '';
  };

  const handleNewOrder = () => {
    const fresh = createEmptyOrder();
    // Preserve user's registered price catalog when starting a new order!
    fresh.catalog = order.catalog;
    setOrder(fresh);
    setResultsByMat({});
    setActiveTab('parts');
    notify('Novo pedido zerado criado (catálogo de preços mantido)');
  };

  const handleLoadSample = () => {
    const sample = createSampleOrder();
    sample.catalog = order.catalog;
    setOrder(sample);
    const nextRes: Record<string, MaterialCutResult> = {};
    for (const m of sample.materials) {
      nextRes[m.id] = optimizeMaterial2D(m, sample.info.numberOfSets);
    }
    setResultsByMat(nextRes);
    notify('Projeto de exemplo carregado');
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runOptimize(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const navTabs: { key: TabKey; label: string; icon: React.ReactNode; badge?: string }[] = [
    {
      key: 'parts',
      label: t('tabParts'),
      icon: <LayoutGrid className="w-4 h-4" />,
      badge: String(activeMaterial.parts.length),
    },
    {
      key: 'ai',
      label: t('tabAiVision'),
      icon: <Sparkles className="w-4 h-4 text-amber-500" />,
      badge: 'IA',
    },
    {
      key: 'budget',
      label: t('tabBudget'),
      icon: <Calculator className="w-4 h-4 text-emerald-600" />,
    },
    {
      key: 'remnants',
      label: t('tabRemnants'),
      icon: <Recycle className="w-4 h-4" />,
      badge: activeMaterial.remnants.length ? String(activeMaterial.remnants.length) : undefined,
    },
    {
      key: 'results',
      label: t('tabResults'),
      icon: <Scissors className="w-4 h-4" />,
      badge: activeResult ? `${activeResult.stats.sheetsCount}ch` : undefined,
    },
    { key: 'editor', label: t('tabEditor'), icon: <Move className="w-4 h-4" /> },
    { key: 'cutting', label: t('tabCuttingMode'), icon: <CheckSquare className="w-4 h-4" /> },
    { key: 'linear', label: t('tabLinear'), icon: <Ruler className="w-4 h-4" /> },
    { key: 'labels', label: t('tabLabels'), icon: <Tag className="w-4 h-4" /> },
    { key: 'export', label: t('tabExport'), icon: <Download className="w-4 h-4" /> },
    { key: 'settings', label: t('tabSettings'), icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Light Architectural Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-2xs">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="AnandaCut PRO"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover ring-1 ring-amber-400/50 shadow-sm shrink-0 bg-slate-900"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 leading-none truncate">
                  {t('appTitle')}
                </h1>
                <span className="hidden sm:inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                  WEB EDITION
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                {activeMaterial.roomName ? `${activeMaterial.roomName} • ` : ''}
                {activeMaterial.name} ({activeMaterial.thickness}mm)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <label className="hidden md:inline-flex cursor-pointer px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium items-center gap-1.5 border border-slate-200">
              <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
              {t('btnOpenProject')} (.cutx/.json)
              <input
                type="file"
                accept=".cutx,.xlsx,.json"
                onChange={handleOpenProjectFile}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() =>
                exportProjectCutxWorkbook(order, activeMaterial, activeResult, 'cutx')
              }
              className="hidden md:inline-flex px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium items-center gap-1.5 border border-slate-200 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-emerald-600" />
              {t('btnSaveProject')} .cutx
            </button>

            <button
              type="button"
              onClick={handleNewOrder}
              className="hidden md:inline-flex px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-medium items-center gap-1.5 border border-slate-200 cursor-pointer"
              title="Criar novo pedido em branco"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-sky-600" />
              {t('btnNewOrder')}
            </button>

            <button
              type="button"
              onClick={() => runOptimize(true)}
              className="px-3 sm:px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              title="Atalho: Ctrl + Enter"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>{t('btnCalculate')}</span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Bar */}
        <nav className="hidden md:flex max-w-[1600px] mx-auto px-4 items-center gap-1 overflow-x-auto border-t border-slate-200/80 py-1.5">
          {navTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                activeTab === tab.key
                  ? 'bg-amber-50 text-amber-800 border border-amber-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200/80 text-slate-700 font-mono">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-3 sm:p-4 pb-24 md:pb-8">
        {activeTab === 'parts' && (
          <PartsPanel
            materials={order.materials}
            activeMaterialIndex={order.activeMaterialIndex}
            catalog={order.catalog}
            unit={order.units}
            numberOfSets={order.info.numberOfSets}
            onSelectMaterial={(idx) =>
              setOrder((prev) => ({ ...prev, activeMaterialIndex: idx }))
            }
            onAddMaterial={handleAddMaterial}
            onDeleteMaterial={handleDeleteMaterial}
            onUpdateMaterial={updateActiveMaterial}
            onUpdateSets={(sets) =>
              setOrder((prev) => ({ ...prev, info: { ...prev.info, numberOfSets: sets } }))
            }
            onOptimize={() => runOptimize(true)}
            onLoadSample={handleLoadSample}
          />
        )}

        {activeTab === 'ai' && (
          <AiVisionPanel
            activeMaterial={activeMaterial}
            catalog={order.catalog}
            unit={order.units}
            onApplyProject={(mats, results, hw, mode, projectTitle) => {
              setOrder((prev) => {
                const nextMaterials =
                  mode === 'replace' ? mats : [...prev.materials, ...mats];
                const nextHw =
                  mode === 'replace' ? hw : [...prev.hardwareUsage, ...hw];
                const nextIdx =
                  mode === 'replace' ? 0 : prev.materials.length;
                return {
                  ...prev,
                  info: {
                    ...prev.info,
                    info: projectTitle
                      ? prev.info.info && mode === 'append'
                        ? `${prev.info.info} • ${projectTitle}`
                        : projectTitle
                      : prev.info.info,
                  },
                  materials: nextMaterials,
                  hardwareUsage: nextHw,
                  activeMaterialIndex: nextIdx,
                };
              });
              setResultsByMat((prev) =>
                mode === 'replace' ? results : { ...prev, ...results }
              );
              setActiveTab('budget');
              const totalChapas = Object.values(results).reduce(
                (a, r) => a + r.stats.sheetsCount,
                0
              );
              notify(
                `IA aplicada: ${mats.length} material(is), ${totalChapas} chapa(s) e ${hw.length} ferragem(ns)!`
              );
            }}
          />
        )}

        {activeTab === 'budget' && (
          <CatalogBudgetPanel
            order={order}
            resultsByMat={resultsByMat}
            onUpdateCatalog={(catalog) => setOrder((prev) => ({ ...prev, catalog }))}
            onUpdateHardwareUsage={(hardwareUsage) =>
              setOrder((prev) => ({ ...prev, hardwareUsage }))
            }
            onOptimizeAllMaterials={runOptimizeAll}
          />
        )}

        {activeTab === 'remnants' && (
          <RemnantsPanel
            material={activeMaterial}
            result={activeResult}
            unit={order.units}
            onUpdateMaterial={updateActiveMaterial}
            onOptimize={() => runOptimize(true)}
          />
        )}

        {activeTab === 'results' && (
          <ResultsPanel
            material={activeMaterial}
            catalog={order.catalog}
            result={activeResult}
            unit={order.units}
            colorMode={order.layoutColorMode}
            onChangeColorMode={(mode) =>
              setOrder((prev) => ({ ...prev, layoutColorMode: mode }))
            }
            onOptimize={() => runOptimize(false)}
            onSaveOffcutsToRemnants={handleSaveOffcutsToRemnants}
          />
        )}

        {activeTab === 'editor' && (
          <EditorPanel
            material={activeMaterial}
            result={activeResult}
            unit={order.units}
            colorMode={order.layoutColorMode}
            numberOfSets={order.info.numberOfSets}
            onUpdateResult={(res) =>
              setResultsByMat((prev) => ({ ...prev, [activeMaterial.id]: res }))
            }
            onResetOptimize={() => runOptimize(false)}
          />
        )}

        {activeTab === 'cutting' && (
          <CuttingModePanel
            material={activeMaterial}
            result={activeResult}
            unit={order.units}
            colorMode={order.layoutColorMode}
            onUpdateResult={(res) =>
              setResultsByMat((prev) => ({ ...prev, [activeMaterial.id]: res }))
            }
          />
        )}

        {activeTab === 'linear' && (
          <Linear1DPanel
            order1D={order.linear1D}
            unit={order.units}
            onUpdate={(linear1D) => setOrder((prev) => ({ ...prev, linear1D }))}
          />
        )}

        {activeTab === 'labels' && (
          <LabelsPanel
            order={order}
            material={activeMaterial}
            onUpdateTemplate={(labelTemplate) =>
              setOrder((prev) => ({ ...prev, labelTemplate }))
            }
          />
        )}

        {activeTab === 'export' && (
          <ExportPanel
            order={order}
            material={activeMaterial}
            result={activeResult}
            onUpdatePdf={(pdfSettings) => setOrder((prev) => ({ ...prev, pdfSettings }))}
            onUpdateDxf={(dxfOptions) => setOrder((prev) => ({ ...prev, dxfOptions }))}
            onUpdateKdt={(kdtOptions) => setOrder((prev) => ({ ...prev, kdtOptions }))}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPanel
            order={order}
            material={activeMaterial}
            onUpdateOrder={setOrder}
            onUpdateMaterial={updateActiveMaterial}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Light) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 safe-bottom shadow-[0_-2px_10px_rgba(15,23,42,0.06)]">
        <div className="grid grid-cols-5 px-1 pt-1.5">
          {(
            [
              { key: 'parts' as const, label: 'Peças', icon: <LayoutGrid className="w-5 h-5" /> },
              { key: 'ai' as const, label: 'IA PDF', icon: <Sparkles className="w-5 h-5" /> },
              { key: 'results' as const, label: 'Plano', icon: <Scissors className="w-5 h-5" /> },
              { key: 'budget' as const, label: 'Orçam.', icon: <Calculator className="w-5 h-5" /> },
            ]
          ).map((item) => {
            const active = activeTab === item.key && !mobileMenuOpen;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setActiveTab(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[11px] font-medium ${
                  active ? 'text-amber-600 font-bold' : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[11px] font-medium ${
              mobileMenuOpen ||
              ['remnants', 'editor', 'cutting', 'linear', 'labels', 'export', 'settings'].includes(
                activeTab
              )
                ? 'text-amber-600 font-bold'
                : 'text-slate-500'
            }`}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            <span>Mais</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Mais" Slide-Up Sheet (Light) */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full bg-white border-t border-slate-200 rounded-t-2xl p-4 pb-24 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Módulos & Projeto
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'cutting' as const, label: t('tabCuttingMode'), icon: <CheckSquare className="w-4 h-4 text-emerald-600" /> },
                  { key: 'remnants' as const, label: t('tabRemnants'), icon: <Recycle className="w-4 h-4 text-emerald-600" /> },
                  { key: 'editor' as const, label: t('tabEditor'), icon: <Move className="w-4 h-4 text-sky-600" /> },
                  { key: 'linear' as const, label: t('tabLinear'), icon: <Ruler className="w-4 h-4 text-violet-600" /> },
                  { key: 'labels' as const, label: t('tabLabels'), icon: <Tag className="w-4 h-4 text-amber-600" /> },
                  { key: 'export' as const, label: t('tabExport'), icon: <Download className="w-4 h-4 text-rose-600" /> },
                  { key: 'settings' as const, label: t('tabSettings'), icon: <Settings className="w-4 h-4 text-slate-600" /> },
                ]
              ).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(m.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left text-xs font-semibold ${
                    activeTab === m.key
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-200 grid grid-cols-3 gap-2">
              <label className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 font-medium cursor-pointer">
                <FolderOpen className="w-4 h-4 text-amber-600" />
                <span>Abrir .cutx</span>
                <input
                  type="file"
                  accept=".cutx,.xlsx,.json"
                  onChange={(e) => {
                    handleOpenProjectFile(e);
                    setMobileMenuOpen(false);
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  exportProjectCutxWorkbook(order, activeMaterial, activeResult, 'cutx');
                  setMobileMenuOpen(false);
                }}
                className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 font-medium"
              >
                <Save className="w-4 h-4 text-emerald-600" />
                <span>Salvar .cutx</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleNewOrder();
                  setMobileMenuOpen(false);
                }}
                className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 font-medium"
              >
                <FilePlus2 className="w-4 h-4 text-sky-600" />
                <span>Novo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast notification (top-center, crisp light-contrast style) */}
      {toast && (
        <div className="fixed top-16 md:top-28 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-lg bg-slate-900 text-white border border-slate-700 px-4 py-2.5 rounded-xl shadow-xl text-xs font-medium flex items-center gap-2.5">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
            aria-label="Fechar notificação"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
