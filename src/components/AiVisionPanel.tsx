import React, { useEffect, useMemo, useState } from 'react';
import type { DimensionUnit, Material2D, MaterialCutResult } from '../types/models';
import {
  aiProposalToMaterials,
  analyzeFurnitureImage,
  checkServerAiHealth,
  type AiFurnitureAnalysis,
} from '../services/aiVision';
import { optimizeMaterial2D } from '../engine/cutter2d';
import { formatArea, formatDim, formatLinearLength } from '../utils/units';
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
} from 'lucide-react';

interface AiVisionPanelProps {
  activeMaterial: Material2D;
  unit: DimensionUnit;
  onApplyMaterials: (
    materials: Material2D[],
    results: Record<string, MaterialCutResult>,
    mode: 'replace' | 'append',
    furnitureTitle?: string
  ) => void;
}

const LOCAL_KEY_STORAGE = 'anandacut_local_gemini_key';

export const AiVisionPanel: React.FC<AiVisionPanelProps> = ({
  activeMaterial,
  unit,
  onApplyMaterials,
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
  const [analysis, setAnalysis] = useState<AiFurnitureAnalysis | null>(null);
  const [editableMaterials, setEditableMaterials] = useState<Material2D[]>([]);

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
    if (!f.type.startsWith('image/')) {
      setError('Selecione um arquivo de imagem (JPG, PNG ou WEBP).');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setError(null);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleSelectFile(e.dataTransfer.files?.[0]);
  };

  const handleAnalyze = async () => {
    if (!file) {
      setError('Envie uma foto ou desenho técnico primeiro.');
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
      const res = await analyzeFurnitureImage({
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
      setEditableMaterials(
        aiProposalToMaterials(
          res,
          sheetLength,
          sheetWidth,
          activeMaterial.blade
        )
      );
    } catch (err) {
      setError((err as Error).message || 'Falha ao analisar a imagem.');
    } finally {
      setLoading(false);
    }
  };

  // Live 2D cutting simulation for every detected material!
  const previewResults = useMemo(() => {
    const map: Record<string, MaterialCutResult> = {};
    for (const mat of editableMaterials) {
      map[mat.id] = optimizeMaterial2D(mat, 1);
    }
    return map;
  }, [editableMaterials]);

  const totalSheetsAll = useMemo(
    () =>
      Object.values(previewResults).reduce((acc, r) => acc + r.stats.sheetsCount, 0),
    [previewResults]
  );

  const totalPartsAll = useMemo(
    () =>
      editableMaterials.reduce(
        (acc, m) => acc + m.parts.reduce((p, x) => p + x.qty, 0),
        0
      ),
    [editableMaterials]
  );

  const updateProposedMaterial = (
    matId: string,
    patch: Partial<Pick<Material2D, 'name' | 'thickness' | 'sheetLength' | 'sheetWidth'>>
  ) => {
    setEditableMaterials((prev) =>
      prev.map((m) => (m.id === matId ? { ...m, ...patch } : m))
    );
  };

  const updateProposedPart = (
    matId: string,
    partId: number,
    patch: { length?: number; width?: number; qty?: number; name?: string }
  ) => {
    setEditableMaterials((prev) =>
      prev.map((m) =>
        m.id !== matId
          ? m
          : {
              ...m,
              parts: m.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
            }
      )
    );
  };

  const removeProposedPart = (matId: string, partId: number) => {
    setEditableMaterials((prev) =>
      prev
        .map((m) =>
          m.id !== matId ? m : { ...m, parts: m.parts.filter((p) => p.id !== partId) }
        )
        .filter((m) => m.parts.length > 0)
    );
  };

  const confidenceBadge = (c: AiFurnitureAnalysis['confidence']) => {
    if (c === 'high') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
          Cotas lidas da imagem
        </span>
      );
    }
    if (c === 'medium') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
          Parcialmente cotado
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/20 text-sky-300 border border-sky-500/40">
        Medidas estimadas (revise abaixo)
      </span>
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* LEFT: Upload + Hints */}
      <div className="xl:col-span-5 space-y-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              IA: Imagem → Plano de Corte MDF
            </h2>
            {serverAiReady === true ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <CheckCircle2 className="w-3 h-3" /> IA Conectada
              </span>
            ) : serverAiReady === false ? (
              <button
                type="button"
                onClick={() => setShowKeyBox((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-slate-700 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" /> Chave Local
              </button>
            ) : null}
          </div>

          <p className="text-xs text-slate-400">
            Envie uma foto do móvel, croqui no papel ou print do SketchUp/Promob/AutoCAD. A IA
            desmembra as peças e calcula na hora <strong className="text-slate-200">quantas folhas de MDF</strong> serão usadas.
          </p>

          {/* Dropzone / Camera Upload */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="relative border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-xl bg-slate-950 p-4 text-center transition"
          >
            {previewUrl ? (
              <div className="space-y-3">
                <img
                  src={previewUrl}
                  alt="Prévia enviada"
                  className="max-h-60 mx-auto rounded-lg object-contain border border-slate-800"
                />
                <div className="flex items-center justify-center gap-2">
                  <label className="cursor-pointer px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-amber-400" /> Trocar Imagem
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSelectFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (previewUrl) URL.revokeObjectURL(previewUrl);
                      setPreviewUrl(null);
                      setAnalysis(null);
                      setEditableMaterials([]);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-xs text-rose-400 border border-slate-800 cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
                  <Camera className="w-6 h-6 text-amber-400" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">
                    Arraste uma imagem ou toque para escolher
                  </div>
                  <div className="text-[11px] text-slate-500">
                    JPG, PNG ou WEBP • Foto do celular, croqui ou projeto 3D
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <label className="cursor-pointer px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5">
                    <Upload className="w-4 h-4" /> Selecionar / Câmera
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSelectFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Optional External Dimensions & Material Specs */}
          <div className="space-y-3 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Referências Opcionais (melhora a precisão em fotos sem cota)
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Largura Total (mm)</label>
                <input
                  type="number"
                  placeholder="Ex: 1800"
                  value={knownW}
                  onChange={(e) => setKnownW(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Altura Total (mm)</label>
                <input
                  type="number"
                  placeholder="Ex: 2200"
                  value={knownH}
                  onChange={(e) => setKnownH(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">Profundidade (mm)</label>
                <input
                  type="number"
                  placeholder="Ex: 550"
                  value={knownD}
                  onChange={(e) => setKnownD(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>

            {/* Editable Main Material & Thickness */}
            <div className="grid grid-cols-12 gap-2 text-xs">
              <div className="col-span-8">
                <label className="block text-[10px] text-slate-400 mb-1">
                  Material Principal (editável)
                </label>
                <input
                  type="text"
                  list="ai-main-materials"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  placeholder="Ex: MDF Branco, MDP Freijó, Compensado..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white focus:border-amber-500 outline-none"
                />
                <datalist id="ai-main-materials">
                  <option value="MDF Branco TX" />
                  <option value="MDF Amadeirado" />
                  <option value="MDF Cru" />
                  <option value="MDF Ultra (Naval)" />
                  <option value="MDP" />
                  <option value="Compensado Naval" />
                  <option value="OSB" />
                  <option value="Acrílico / Vidro" />
                </datalist>
              </div>
              <div className="col-span-4">
                <label className="block text-[10px] text-slate-400 mb-1">Espess. (mm)</label>
                <input
                  type="number"
                  list="ai-main-thick"
                  min={1}
                  step="0.5"
                  value={thickness}
                  onChange={(e) => setThickness(Math.max(1, parseFloat(e.target.value) || 0))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white focus:border-amber-500 outline-none"
                />
                <datalist id="ai-main-thick">
                  {[6, 9, 12, 15, 16, 18, 20, 22, 25, 30, 36].map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Editable Back Material & Thickness */}
            <div className="grid grid-cols-12 gap-2 text-xs">
              <div className="col-span-8">
                <label className="block text-[10px] text-slate-400 mb-1">
                  Material de Fundo (0 mm = sem fundo)
                </label>
                <input
                  type="text"
                  list="ai-back-materials"
                  value={backMaterialName}
                  onChange={(e) => setBackMaterialName(e.target.value)}
                  placeholder="Ex: HDF Branco, MDF Cru..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white focus:border-amber-500 outline-none"
                />
                <datalist id="ai-back-materials">
                  <option value="HDF Branco" />
                  <option value="HDF Cru" />
                  <option value="MDF Fundo" />
                  <option value="Compensado" />
                </datalist>
              </div>
              <div className="col-span-4">
                <label className="block text-[10px] text-slate-400 mb-1">Fundo (mm)</label>
                <input
                  type="number"
                  list="ai-back-thick"
                  min={0}
                  step="0.5"
                  value={backThickness}
                  onChange={(e) => setBackThickness(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white focus:border-amber-500 outline-none"
                />
                <datalist id="ai-back-thick">
                  {[0, 3, 4, 6, 9, 12, 15, 18].map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Editable Sheet Dimensions */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Comp. da Chapa (mm)
                </label>
                <input
                  type="number"
                  min={100}
                  value={sheetLength}
                  onChange={(e) =>
                    setSheetLength(Math.max(100, parseFloat(e.target.value) || 2750))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white focus:border-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Larg. da Chapa (mm)
                </label>
                <input
                  type="number"
                  min={100}
                  value={sheetWidth}
                  onChange={(e) =>
                    setSheetWidth(Math.max(100, parseFloat(e.target.value) || 1850))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-white focus:border-amber-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                Observações para a IA (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: 3 portas, 4 gavetas internas, MDF amadeirado..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            {/* Optional Local Key Box (only if testing locally without Cloudflare Secret) */}
            {(showKeyBox || (serverAiReady === false && !localApiKey)) && (
              <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-1.5">
                <label className="block text-[11px] text-amber-300 font-medium">
                  Chave Gemini local (apenas para teste fora do Cloudflare)
                </label>
                <input
                  type="password"
                  value={localApiKey}
                  onChange={(e) => setLocalApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-white"
                />
                <p className="text-[10px] text-slate-500">
                  No site publicado no Cloudflare, a Secret <code>GEMINI_API</code> é usada automaticamente.
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="bg-rose-950/60 border border-rose-700/60 rounded-xl p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={!file || loading}
            onClick={handleAnalyze}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analisando imagem e calculando chapas...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Calcular Folhas de MDF & Medidas
              </>
            )}
          </button>
        </div>
      </div>

      {/* RIGHT: Live AI Analysis + Real 2D Sheet Count Breakdown */}
      <div className="xl:col-span-7 space-y-4">
        {!analysis || editableMaterials.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3 h-full flex flex-col items-center justify-center min-h-[360px]">
            <Sparkles className="w-10 h-10 text-amber-400/70" />
            <h3 className="text-base font-bold text-white">
              Resultado da Análise & Quantidade de Chapas
            </h3>
            <p className="text-xs text-slate-400 max-w-md">
              Assim que você enviar uma imagem e clicar em{' '}
              <strong className="text-amber-300">Calcular Folhas de MDF & Medidas</strong>, a IA vai
              identificar cada peça do móvel e o motor 2D do AnandaCut PRO vai calcular exatamente
              quantas chapas ({formatDim(activeMaterial.sheetLength, unit)}×
              {formatDim(activeMaterial.sheetWidth, unit, true)}) serão necessárias.
            </p>
          </div>
        ) : (
          <>
            {/* Executive Summary Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-white">{analysis.furnitureName}</h3>
                    {confidenceBadge(analysis.confidence)}
                  </div>
                  {analysis.summary && (
                    <p className="text-xs text-slate-300 mt-1">{analysis.summary}</p>
                  )}
                </div>
                {analysis.overallDimensions.widthMm > 0 && (
                  <div className="text-right font-mono text-xs bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-amber-300">
                    {analysis.overallDimensions.widthMm} × {analysis.overallDimensions.heightMm} ×{' '}
                    {analysis.overallDimensions.depthMm} mm
                    <div className="text-[10px] text-slate-500 font-sans">L × A × P</div>
                  </div>
                )}
              </div>

              {/* Headline Sheet Count Banner */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3">
                  <div className="text-[11px] text-amber-300 font-medium">Total de Chapas</div>
                  <div className="text-2xl font-extrabold text-amber-400 font-mono">
                    {totalSheetsAll}{' '}
                    <span className="text-xs font-normal text-amber-200">
                      {totalSheetsAll === 1 ? 'folha' : 'folhas'}
                    </span>
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400">Peças Extraídas</div>
                  <div className="text-2xl font-extrabold text-white font-mono">
                    {totalPartsAll}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1 bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400">Materiais</div>
                  <div className="text-2xl font-extrabold text-emerald-400 font-mono">
                    {editableMaterials.length}
                  </div>
                </div>
              </div>

              {analysis.assumptions.length > 0 && (
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-[11px] text-slate-400 space-y-1">
                  <div className="font-semibold text-slate-300 flex items-center gap-1">
                    <Info className="w-3.5 h-3.5 text-sky-400" /> Premissas adotadas pela IA:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {analysis.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Apply Actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onApplyMaterials(
                      editableMaterials,
                      previewResults,
                      'replace',
                      analysis.furnitureName
                    )
                  }
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" /> Abrir no Plano de Corte (Substituir)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyMaterials(
                      editableMaterials,
                      previewResults,
                      'append',
                      analysis.furnitureName
                    )
                  }
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs border border-slate-700 cursor-pointer"
                >
                  Adicionar ao Pedido Atual
                </button>
              </div>
            </div>

            {/* Per-Material Sheet Breakdown & Editable Parts */}
            {editableMaterials.map((mat) => {
              const res = previewResults[mat.id];
              const st = res?.stats;
              return (
                <div
                  key={mat.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                      <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                      <input
                        type="text"
                        value={mat.name}
                        onChange={(e) =>
                          updateProposedMaterial(mat.id, { name: e.target.value })
                        }
                        className="bg-slate-900 border border-slate-800 focus:border-amber-500 rounded px-2 py-1 text-xs font-bold text-white outline-none min-w-[140px]"
                      />
                      <label className="flex items-center gap-1 text-[11px] text-slate-400 font-mono">
                        <input
                          type="number"
                          min={1}
                          step="0.5"
                          value={mat.thickness}
                          onChange={(e) =>
                            updateProposedMaterial(mat.id, {
                              thickness: Math.max(1, parseFloat(e.target.value) || 1),
                            })
                          }
                          className="w-12 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-white text-right"
                        />
                        mm
                      </label>
                      <label className="flex items-center gap-1 text-[11px] text-slate-400 font-mono">
                        Chapa:
                        <input
                          type="number"
                          min={100}
                          value={mat.sheetLength}
                          onChange={(e) =>
                            updateProposedMaterial(mat.id, {
                              sheetLength: Math.max(100, parseFloat(e.target.value) || 2750),
                            })
                          }
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-white text-right"
                        />
                        ×
                        <input
                          type="number"
                          min={100}
                          value={mat.sheetWidth}
                          onChange={(e) =>
                            updateProposedMaterial(mat.id, {
                              sheetWidth: Math.max(100, parseFloat(e.target.value) || 1850),
                            })
                          }
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-1.5 py-1 text-white text-right"
                        />
                      </label>
                    </div>
                    {st && (
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                          {st.sheetsCount} {st.sheetsCount === 1 ? 'chapa' : 'chapas'}
                        </span>
                        <span className="text-emerald-400">
                          {st.utilizationPct.toFixed(1)}% aprov.
                        </span>
                        <span className="text-slate-400">
                          {formatArea(st.partsCutAreaSqM, unit)}
                        </span>
                        {st.edgingSummary.length > 0 && (
                          <span className="text-sky-300">
                            Fita:{' '}
                            {formatLinearLength(
                              st.edgingSummary.reduce((a, e) => a + e.withOverhangLengthM, 0),
                              unit
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="divide-y divide-slate-800/70 max-h-80 overflow-auto">
                    {mat.parts.map((p) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 flex flex-wrap items-center gap-2 text-xs hover:bg-slate-800/30"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <input
                          type="text"
                          value={p.name}
                          onChange={(e) =>
                            updateProposedPart(mat.id, p.id, { name: e.target.value })
                          }
                          className="flex-1 min-w-[130px] bg-transparent border-b border-transparent focus:border-amber-500 text-slate-100 outline-none"
                        />
                        <div className="flex items-center gap-1.5 font-mono">
                          <input
                            type="number"
                            value={p.length}
                            onChange={(e) =>
                              updateProposedPart(mat.id, p.id, {
                                length: Math.max(10, parseFloat(e.target.value) || 10),
                              })
                            }
                            className="w-16 bg-slate-950 border border-slate-800 rounded px-1.5 py-1 text-white text-right"
                          />
                          <span className="text-slate-500">×</span>
                          <input
                            type="number"
                            value={p.width}
                            onChange={(e) =>
                              updateProposedPart(mat.id, p.id, {
                                width: Math.max(10, parseFloat(e.target.value) || 10),
                              })
                            }
                            className="w-16 bg-slate-950 border border-slate-800 rounded px-1.5 py-1 text-white text-right"
                          />
                          <span className="text-slate-500">×</span>
                          <input
                            type="number"
                            min={1}
                            value={p.qty}
                            onChange={(e) =>
                              updateProposedPart(mat.id, p.id, {
                                qty: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="w-12 bg-slate-950 border border-slate-800 rounded px-1.5 py-1 text-amber-300 text-center"
                          />
                          <button
                            type="button"
                            onClick={() => removeProposedPart(mat.id, p.id)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Remover peça"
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
          </>
        )}
      </div>
    </div>
  );
};
