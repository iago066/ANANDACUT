import React, { useEffect, useMemo, useState } from 'react';
import type {
  DimensionUnit,
  Material2D,
  MaterialCutResult,
  PricingCatalog,
  ProjectHardwareUsage,
} from '../types/models';
import {
  aiFurnitureToProjectItems,
  analyzeFurnitureFile,
  checkServerAiHealth,
  type AiProjectAnalysis,
} from '../services/aiVision';
import { optimizeMaterial2D } from '../engine/cutter2d';
import { computeMaterialCost, formatBRL } from '../engine/pricing';
import { formatDim } from '../utils/units';
import {
  Sparkles,
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  Layers,
  ArrowRight,
  KeyRound,
  Info,
  FileText,
  Building2,
  Wrench,
} from 'lucide-react';

interface AiVisionPanelProps {
  activeMaterial: Material2D;
  catalog: PricingCatalog;
  unit: DimensionUnit;
  onApplyProject: (
    materials: Material2D[],
    results: Record<string, MaterialCutResult>,
    hardware: ProjectHardwareUsage[],
    mode: 'replace' | 'append',
    projectTitle?: string
  ) => void;
}

interface EditableFurnitureGroup {
  id: string;
  roomName: string;
  furnitureName: string;
  overallDimensions: { widthMm: number; heightMm: number; depthMm: number };
  materials: Material2D[];
  hardware: ProjectHardwareUsage[];
}

const LOCAL_KEY_STORAGE = 'anandacut_local_gemini_key';

export const AiVisionPanel: React.FC<AiVisionPanelProps> = ({
  activeMaterial,
  catalog,
  unit,
  onApplyProject,
}) => {
  const [serverAiReady, setServerAiReady] = useState<boolean | null>(null);
  const [localApiKey, setLocalApiKey] = useState(() => {
    try {
      return localStorage.getItem(LOCAL_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showKeyBox, setShowKeyBox] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isPdfFile, setIsPdfFile] = useState(false);

  const [materialName, setMaterialName] = useState(activeMaterial.name || 'MDF Branco TX');
  const [thickness, setThickness] = useState(activeMaterial.thickness || 18);
  const [backMaterialName, setBackMaterialName] = useState('HDF Fundo');
  const [backThickness, setBackThickness] = useState(6);
  const [sheetLength, setSheetLength] = useState(activeMaterial.sheetLength || 2750);
  const [sheetWidth, setSheetWidth] = useState(activeMaterial.sheetWidth || 1850);
  const [knownW, setKnownW] = useState('');
  const [knownH, setKnownH] = useState('');
  const [knownD, setKnownD] = useState('');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AiProjectAnalysis | null>(null);
  const [groups, setGroups] = useState<EditableFurnitureGroup[]>([]);

  useEffect(() => {
    checkServerAiHealth().then(setServerAiReady);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectFile = (f?: File | null) => {
    if (!f) return;
    const isPdf =
      f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    const isImg = f.type.startsWith('image/');
    if (!isPdf && !isImg) {
      setError('Selecione uma imagem (JPG, PNG, WEBP) ou um arquivo PDF (.pdf).');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(f);
    setIsPdfFile(isPdf);
    setPreviewUrl(isImg ? URL.createObjectURL(f) : null);
    setError(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleSelectFile(e.dataTransfer.files?.[0]);
  };

  const handleAnalyze = async () => {
    if (!file) {
      setError('Envie uma imagem ou PDF do projeto primeiro.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (localApiKey.trim()) {
        try {
          localStorage.setItem(LOCAL_KEY_STORAGE, localApiKey.trim());
        } catch {
          // ignore
        }
      }
      const res = await analyzeFurnitureFile({
        file,
        materialName: materialName.trim() || 'MDF',
        backMaterialName: backMaterialName.trim() || 'HDF Fundo',
        sheetLength,
        sheetWidth,
        thickness,
        backThickness,
        knownWidthMm: knownW ? parseFloat(knownW) : null,
        knownHeightMm: knownH ? parseFloat(knownH) : null,
        knownDepthMm: knownD ? parseFloat(knownD) : null,
        notes,
        localApiKey: localApiKey.trim() || undefined,
      });
      setAnalysis(res);

      const built: EditableFurnitureGroup[] = [];
      for (const room of res.rooms) {
        for (const furn of room.furnitures) {
          const { materials, hardware } = aiFurnitureToProjectItems(
            room.name,
            furn,
            sheetLength,
            sheetWidth,
            activeMaterial.blade,
            catalog
          );
          built.push({
            id: furn.id,
            roomName: room.name,
            furnitureName: furn.name,
            overallDimensions: furn.overallDimensions,
            materials,
            hardware,
          });
        }
      }
      setGroups(built);
    } catch (err) {
      setError((err as Error).message || 'Falha ao analisar o arquivo.');
    } finally {
      setLoading(false);
    }
  };

  // Live 2D cutting + pricing computation per furniture!
  const computed = useMemo(() => {
    const resultsByMat: Record<string, MaterialCutResult> = {};
    const costByMat: Record<string, ReturnType<typeof computeMaterialCost>> = {};
    for (const g of groups) {
      for (const m of g.materials) {
        const res = optimizeMaterial2D(m, 1);
        resultsByMat[m.id] = res;
        costByMat[m.id] = computeMaterialCost(m, res, catalog);
      }
    }
    return { resultsByMat, costByMat };
  }, [groups, catalog]);

  // Group furnitures by roomName
  const roomsGrouped = useMemo(() => {
    const map = new Map<string, EditableFurnitureGroup[]>();
    for (const g of groups) {
      const arr = map.get(g.roomName) ?? [];
      arr.push(g);
      map.set(g.roomName, arr);
    }
    return Array.from(map.entries()).map(([roomName, furnitures]) => ({
      roomName,
      furnitures,
    }));
  }, [groups]);

  const totals = useMemo(() => {
    let sheets = 0;
    let edgingMeters = 0;
    let edgingRolls = 0;
    let mdfCost = 0;
    let edgingCost = 0;
    let hwCost = 0;

    for (const g of groups) {
      for (const m of g.materials) {
        const c = computed.costByMat[m.id];
        if (!c) continue;
        sheets += c.sheetsCount;
        edgingMeters += c.totalMetersEdging;
        edgingRolls += c.totalRollsEdging;
        mdfCost += c.mdfCost;
        edgingCost += c.edgingCost;
      }
      for (const hw of g.hardware) {
        hwCost += hw.qty * hw.unitPrice;
      }
    }
    return {
      sheets,
      edgingMeters,
      edgingRolls,
      mdfCost,
      edgingCost,
      hwCost,
      grandTotal: mdfCost + edgingCost + hwCost,
    };
  }, [groups, computed]);

  const updateMat = (
    groupId: string,
    matId: string,
    patch: Partial<Pick<Material2D, 'name' | 'thickness' | 'sheetLength' | 'sheetWidth' | 'pricePerSheet'>>
  ) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              materials: g.materials.map((m) => (m.id === matId ? { ...m, ...patch } : m)),
            }
      )
    );
  };

  const updatePart = (
    groupId: string,
    matId: string,
    partId: number,
    patch: { length?: number; width?: number; qty?: number; name?: string }
  ) => {
    setGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              materials: g.materials.map((m) =>
                m.id !== matId
                  ? m
                  : {
                      ...m,
                      parts: m.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
                    }
              ),
            }
      )
    );
  };

  const removePart = (groupId: string, matId: string, partId: number) => {
    setGroups((prev) =>
      prev
        .map((g) =>
          g.id !== groupId
            ? g
            : {
                ...g,
                materials: g.materials
                  .map((m) =>
                    m.id !== matId
                      ? m
                      : { ...m, parts: m.parts.filter((p) => p.id !== partId) }
                  )
                  .filter((m) => m.parts.length > 0),
              }
        )
        .filter((g) => g.materials.length > 0)
    );
  };

  const applySubset = (subset: EditableFurnitureGroup[], mode: 'replace' | 'append', title?: string) => {
    const mats = subset.flatMap((g) => g.materials);
    const hw = subset.flatMap((g) => g.hardware);
    const res: Record<string, MaterialCutResult> = {};
    for (const m of mats) {
      if (computed.resultsByMat[m.id]) res[m.id] = computed.resultsByMat[m.id];
    }
    onApplyProject(mats, res, hw, mode, title);
  };

  const confidenceBadge = (c: AiProjectAnalysis['confidence']) => {
    if (c === 'high') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Cotas lidas do arquivo
        </span>
      );
    }
    if (c === 'medium') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          Parcialmente cotado
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
        Medidas estimadas (editáveis)
      </span>
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* LEFT: Upload (Image or PDF) + Editable Materials */}
      <div className="xl:col-span-5 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              IA: Imagem ou PDF → Ambientes & Corte
            </h2>
            {serverAiReady === true ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" /> IA Conectada
              </span>
            ) : serverAiReady === false ? (
              <button
                type="button"
                onClick={() => setShowKeyBox((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-amber-700 border border-slate-200 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" /> Chave Local
              </button>
            ) : null}
          </div>

          <p className="text-xs text-slate-600">
            Envie uma <strong>foto</strong>, <strong>print 3D</strong> ou <strong>PDF de projeto</strong> (Promob, SketchUp, AutoCAD). A IA lê por <strong>ambiente</strong>, separa cada <strong>móvel</strong> e calcula folhas de MDF, metros/rolos de fita de borda e orçamento!
          </p>

          {/* Dropzone for Image + PDF */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="relative border-2 border-dashed border-slate-300 hover:border-amber-500 rounded-xl bg-slate-50 p-4 text-center transition"
          >
            {file ? (
              <div className="space-y-3">
                {isPdfFile ? (
                  <div className="py-4 px-3 bg-white border border-slate-200 rounded-xl inline-flex items-center gap-3">
                    <div className="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center">
                      <FileText className="w-6 h-6 text-rose-600" />
                    </div>
                    <div className="text-left">
                      <div className="text-xs font-bold text-slate-900 max-w-[220px] truncate">
                        {file.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        PDF • {(file.size / 1024 / 1024).toFixed(2)} MB — leitura multi-ambiente
                      </div>
                    </div>
                  </div>
                ) : (
                  previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Prévia enviada"
                      className="max-h-56 mx-auto rounded-lg object-contain border border-slate-200 bg-white"
                    />
                  )
                )}
                <div className="flex items-center justify-center gap-2">
                  <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-xs text-slate-700 border border-slate-300 inline-flex items-center gap-1.5 font-medium">
                    <Upload className="w-3.5 h-3.5 text-amber-600" /> Trocar Arquivo
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={(e) => handleSelectFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      setIsPdfFile(false);
                      if (previewUrl) URL.revokeObjectURL(previewUrl);
                      setPreviewUrl(null);
                      setAnalysis(null);
                      setGroups([]);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-xs text-rose-600 border border-slate-300 cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-5 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
                  <Camera className="w-6 h-6 text-amber-600" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900">
                    Arraste uma Imagem ou PDF aqui
                  </div>
                  <div className="text-[11px] text-slate-500">
                    JPG, PNG, WEBP ou PDF (projetos completos com vários ambientes)
                  </div>
                </div>
                <div className="pt-1">
                  <label className="cursor-pointer px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs">
                    <Upload className="w-4 h-4" /> Escolher Imagem / PDF
                    <input
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      onChange={(e) => handleSelectFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Editable Materials & Dimensions */}
          <div className="space-y-3 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Materiais & Referências (editáveis)
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Largura Total (mm)</label>
                <input
                  type="number"
                  placeholder="Opcional"
                  value={knownW}
                  onChange={(e) => setKnownW(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Altura Total (mm)</label>
                <input
                  type="number"
                  placeholder="Opcional"
                  value={knownH}
                  onChange={(e) => setKnownH(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Profundidade (mm)</label>
                <input
                  type="number"
                  placeholder="Opcional"
                  value={knownD}
                  onChange={(e) => setKnownD(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2 text-xs">
              <div className="col-span-8">
                <label className="block text-[10px] text-slate-500 mb-1">Material Principal</label>
                <input
                  type="text"
                  list="ai-main-materials"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                />
                <datalist id="ai-main-materials">
                  {catalog.mdf.map((m) => (
                    <option key={m.id} value={m.name} />
                  ))}
                </datalist>
              </div>
              <div className="col-span-4">
                <label className="block text-[10px] text-slate-500 mb-1">Espess. (mm)</label>
                <input
                  type="number"
                  list="ai-main-thick"
                  min={1}
                  step="0.5"
                  value={thickness}
                  onChange={(e) => setThickness(Math.max(1, parseFloat(e.target.value) || 0))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
                <datalist id="ai-main-thick">
                  {[6, 9, 12, 15, 16, 18, 20, 22, 25, 30, 36].map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-2 text-xs">
              <div className="col-span-8">
                <label className="block text-[10px] text-slate-500 mb-1">
                  Material de Fundo (0 mm = sem fundo)
                </label>
                <input
                  type="text"
                  value={backMaterialName}
                  onChange={(e) => setBackMaterialName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-900"
                />
              </div>
              <div className="col-span-4">
                <label className="block text-[10px] text-slate-500 mb-1">Fundo (mm)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={backThickness}
                  onChange={(e) => setBackThickness(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Comp. Chapa (mm)</label>
                <input
                  type="number"
                  min={100}
                  value={sheetLength}
                  onChange={(e) =>
                    setSheetLength(Math.max(100, parseFloat(e.target.value) || 2750))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-1">Larg. Chapa (mm)</label>
                <input
                  type="number"
                  min={100}
                  value={sheetWidth}
                  onChange={(e) =>
                    setSheetWidth(Math.max(100, parseFloat(e.target.value) || 1850))
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-slate-500 mb-1">
                Observações para a IA (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: separar Cozinha e Lavanderia, considerar puxador perfil..."
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>

            {(showKeyBox || (serverAiReady === false && !localApiKey)) && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5">
                <label className="block text-[11px] text-amber-900 font-semibold">
                  Chave Gemini local (apenas para teste fora do Cloudflare)
                </label>
                <input
                  type="password"
                  value={localApiKey}
                  onChange={(e) => setLocalApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full bg-white border border-amber-300 rounded px-2.5 py-1.5 text-xs font-mono text-slate-900"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!file || loading}
            onClick={handleAnalyze}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-45 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Lendo ambientes, móveis e calculando chapas...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Analisar {isPdfFile ? 'PDF' : 'Imagem'} & Calcular Chapas
              </>
            )}
          </button>
        </div>
      </div>

      {/* RIGHT: Results Separated by Room -> Furniture */}
      <div className="xl:col-span-7 space-y-4">
        {!analysis || groups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3 flex flex-col items-center justify-center min-h-[380px] shadow-xs">
            <Sparkles className="w-10 h-10 text-amber-500/80" />
            <h3 className="text-base font-bold text-slate-900">
              Leitura por Ambiente, Móvel, Chapas & Orçamento
            </h3>
            <p className="text-xs text-slate-600 max-w-md">
              Envie uma <strong>foto</strong> ou um <strong>PDF de projeto completo</strong>. O
              AnandaCut PRO separa automaticamente por <strong>ambiente</strong>, informa{' '}
              <strong>quantas folhas de MDF cada móvel pega</strong>, a fita de borda em{' '}
              <strong>metros e rolos inteiros de 20m</strong>, e já calcula o custo proporcional na
              última folha!
            </p>
          </div>
        ) : (
          <>
            {/* Executive Multi-Room Summary */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      {analysis.projectTitle}
                    </h3>
                    {confidenceBadge(analysis.confidence)}
                  </div>
                  {analysis.summary && (
                    <p className="text-xs text-slate-600 mt-1">{analysis.summary}</p>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">Orçamento Estimado</div>
                  <div className="text-xl font-extrabold font-mono text-amber-700">
                    {formatBRL(totals.grandTotal)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                  <div className="text-[10px] text-amber-800">Ambientes / Móveis</div>
                  <div className="text-lg font-extrabold font-mono text-amber-700">
                    {roomsGrouped.length} / {groups.length}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">Total Chapas MDF</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">
                    {totals.sheets} folha(s)
                  </div>
                  <div className="text-[10px] text-slate-500">{formatBRL(totals.mdfCost)}</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">Fita de Borda</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">
                    {totals.edgingMeters.toFixed(1)} m
                  </div>
                  <div className="text-[10px] text-rose-600 font-semibold">
                    {totals.edgingRolls} rolo(s) • {formatBRL(totals.edgingCost)}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">Ferragens</div>
                  <div className="text-lg font-extrabold font-mono text-slate-900">
                    {formatBRL(totals.hwCost)}
                  </div>
                </div>
              </div>

              {analysis.assumptions.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] text-slate-600 space-y-1">
                  <div className="font-semibold text-slate-800 flex items-center gap-1">
                    <Info className="w-3.5 h-3.5 text-sky-600" /> Premissas da leitura:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {analysis.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => applySubset(groups, 'replace', analysis.projectTitle)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" /> Abrir Projeto Completo no Plano de Corte
                </button>
                <button
                  type="button"
                  onClick={() => applySubset(groups, 'append', analysis.projectTitle)}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-xs border border-slate-300 cursor-pointer"
                >
                  Adicionar ao Pedido Atual
                </button>
              </div>
            </div>

            {/* Rooms -> Furnitures Cards */}
            {roomsGrouped.map(({ roomName, furnitures }) => (
              <div
                key={roomName}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
              >
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-amber-600" />
                    <span className="text-sm font-bold text-slate-900">Ambiente: {roomName}</span>
                    <span className="text-xs text-slate-500">
                      ({furnitures.length} {furnitures.length === 1 ? 'móvel' : 'móveis'})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => applySubset(furnitures, 'replace', roomName)}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-white hover:bg-amber-50 text-amber-700 border border-amber-300 font-semibold cursor-pointer"
                  >
                    Abrir só este ambiente
                  </button>
                </div>

                <div className="divide-y divide-slate-200">
                  {furnitures.map((furn) => {
                    const fSheets = furn.materials.reduce(
                      (a, m) => a + (computed.costByMat[m.id]?.sheetsCount ?? 0),
                      0
                    );
                    const fMdfCost = furn.materials.reduce(
                      (a, m) => a + (computed.costByMat[m.id]?.mdfCost ?? 0),
                      0
                    );
                    const fEdgeMeters = furn.materials.reduce(
                      (a, m) => a + (computed.costByMat[m.id]?.totalMetersEdging ?? 0),
                      0
                    );
                    const fEdgeRolls = furn.materials.reduce(
                      (a, m) => a + (computed.costByMat[m.id]?.totalRollsEdging ?? 0),
                      0
                    );
                    const fEdgeCost = furn.materials.reduce(
                      (a, m) => a + (computed.costByMat[m.id]?.edgingCost ?? 0),
                      0
                    );
                    const fHwCost = furn.hardware.reduce((a, h) => a + h.qty * h.unitPrice, 0);

                    return (
                      <div key={furn.id} className="p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {furn.furnitureName}
                            </div>
                            <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                              {furn.overallDimensions.widthMm > 0 && (
                                <span className="font-mono">
                                  {furn.overallDimensions.widthMm}×{furn.overallDimensions.heightMm}×
                                  {furn.overallDimensions.depthMm}mm
                                </span>
                              )}
                              <span className="text-amber-700 font-semibold">
                                {fSheets} folha(s) de MDF
                              </span>
                              <span>
                                Fita: <strong>{fEdgeMeters.toFixed(1)} m</strong> ({fEdgeRolls}{' '}
                                rolo(s))
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-extrabold text-sm text-slate-900">
                              {formatBRL(fMdfCost + fEdgeCost + fHwCost)}
                            </span>
                            <button
                              type="button"
                              onClick={() => applySubset([furn], 'replace', furn.furnitureName)}
                              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                            >
                              Cortar este móvel
                            </button>
                          </div>
                        </div>

                        {/* Editable Materials inside this Furniture */}
                        {furn.materials.map((mat) => {
                          const c = computed.costByMat[mat.id];
                          return (
                            <div
                              key={mat.id}
                              className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50"
                            >
                              <div className="px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-amber-500" />
                                  <input
                                    type="text"
                                    value={mat.name}
                                    onChange={(e) =>
                                      updateMat(furn.id, mat.id, { name: e.target.value })
                                    }
                                    className="bg-slate-50 border border-slate-300 rounded px-2 py-0.5 font-bold text-slate-900 min-w-[130px]"
                                  />
                                  <input
                                    type="number"
                                    value={mat.thickness}
                                    onChange={(e) =>
                                      updateMat(furn.id, mat.id, {
                                        thickness: Math.max(1, parseFloat(e.target.value) || 18),
                                      })
                                    }
                                    className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 font-mono text-slate-900 text-right"
                                  />
                                  <span className="text-slate-500">mm</span>
                                </div>
                                {c && (
                                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                                      {c.sheetsCount} folha(s) ({c.billableSheetsEquivalent.toFixed(2)} cobráveis)
                                    </span>
                                    <span className="font-bold text-slate-900">
                                      {formatBRL(c.mdfCost)}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Sheet proportional breakdown pills */}
                              {c && c.sheetLines.length > 0 && (
                                <div className="px-3 py-1.5 bg-amber-50/60 border-b border-slate-200 flex flex-wrap gap-1.5 text-[11px] font-mono">
                                  {c.sheetLines.map((sl) => (
                                    <span
                                      key={sl.sheetIndex}
                                      className="px-2 py-0.5 rounded bg-white border border-amber-200 text-slate-700"
                                    >
                                      Folha #{sl.sheetIndex}:{' '}
                                      {sl.billableFraction < 0.999
                                        ? `${sl.utilizationPct.toFixed(0)}% usada → ${formatBRL(sl.cost)}`
                                        : `100% → ${formatBRL(sl.cost)}`}
                                    </span>
                                  ))}
                                  {c.edgingLines.map((ed) => (
                                    <span
                                      key={ed.edgeTypeId}
                                      className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700"
                                    >
                                      Fita {ed.name}: {ed.totalMeters.toFixed(1)}m → {ed.rollsNeeded}{' '}
                                      rolo(s) ({formatBRL(ed.totalCost)})
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="divide-y divide-slate-200 max-h-56 overflow-auto">
                                {mat.parts.map((p) => (
                                  <div
                                    key={p.id}
                                    className="px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs bg-white"
                                  >
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: p.color }}
                                    />
                                    <input
                                      type="text"
                                      value={p.name}
                                      onChange={(e) =>
                                        updatePart(furn.id, mat.id, p.id, { name: e.target.value })
                                      }
                                      className="flex-1 min-w-[120px] bg-transparent border-b border-transparent focus:border-amber-500 text-slate-900 outline-none"
                                    />
                                    <div className="flex items-center gap-1 font-mono">
                                      <input
                                        type="number"
                                        value={p.length}
                                        onChange={(e) =>
                                          updatePart(furn.id, mat.id, p.id, {
                                            length: Math.max(10, parseFloat(e.target.value) || 10),
                                          })
                                        }
                                        className="w-16 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 text-right"
                                      />
                                      <span className="text-slate-400">×</span>
                                      <input
                                        type="number"
                                        value={p.width}
                                        onChange={(e) =>
                                          updatePart(furn.id, mat.id, p.id, {
                                            width: Math.max(10, parseFloat(e.target.value) || 10),
                                          })
                                        }
                                        className="w-16 bg-slate-50 border border-slate-300 rounded px-1.5 py-0.5 text-slate-900 text-right"
                                      />
                                      <span className="text-slate-400">×</span>
                                      <input
                                        type="number"
                                        min={1}
                                        value={p.qty}
                                        onChange={(e) =>
                                          updatePart(furn.id, mat.id, p.id, {
                                            qty: Math.max(1, parseInt(e.target.value, 10) || 1),
                                          })
                                        }
                                        className="w-12 bg-slate-50 border border-slate-300 rounded px-1 py-0.5 text-amber-700 font-bold text-center"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => removePart(furn.id, mat.id, p.id)}
                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}

                        {/* Detected Hardware Chips */}
                        {furn.hardware.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="text-slate-500 font-semibold flex items-center gap-1">
                              <Wrench className="w-3 h-3 text-sky-600" /> Ferragens:
                            </span>
                            {furn.hardware.map((h) => (
                              <span
                                key={h.id}
                                className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 font-medium"
                              >
                                {h.qty} {h.unit} {h.name} ({formatBRL(h.qty * h.unitPrice)})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
