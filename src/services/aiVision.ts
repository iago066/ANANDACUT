import type { Material2D, Part2D } from '../types/models';
import { PART_PALETTE, createMaterial } from '../data/defaults';

export interface AiPartProposal {
  name: string;
  length: number;
  width: number;
  qty: number;
  allowRotate: boolean;
  edging: { l1: number; l2: number; w1: number; w2: number };
  grooving: { l1: number; l2: number; w1: number; w2: number };
}

export interface AiMaterialProposal {
  name: string;
  thickness: number;
  parts: AiPartProposal[];
}

export interface AiFurnitureAnalysis {
  furnitureName: string;
  summary: string;
  confidence: 'high' | 'medium' | 'estimated';
  overallDimensions: {
    widthMm: number;
    heightMm: number;
    depthMm: number;
  };
  assumptions: string[];
  materials: AiMaterialProposal[];
}

export interface AnalyzeImageParams {
  file: File;
  materialName: string;
  backMaterialName: string;
  sheetLength: number;
  sheetWidth: number;
  thickness: number;
  backThickness: number;
  knownWidthMm?: number | null;
  knownHeightMm?: number | null;
  knownDepthMm?: number | null;
  notes?: string;
  localApiKey?: string;
}

/** Compress image client-side so large phone camera photos upload fast & cleanly */
export async function compressImageToBase64(
  file: File,
  maxSide = 1600
): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        let { width, height } = img;
        if (Math.max(width, height) > maxSide) {
          const ratio = maxSide / Math.max(width, height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponível no navegador.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, mimeType: 'image/jpeg', dataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function checkServerAiHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean; aiConfigured?: boolean };
    return Boolean(data?.ok && data?.aiConfigured);
  } catch {
    return false;
  }
}

function sanitizeAnalysis(raw: unknown): AiFurnitureAnalysis {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const dims = (obj.overallDimensions && typeof obj.overallDimensions === 'object'
    ? obj.overallDimensions
    : {}) as Record<string, unknown>;

  const rawMaterials = Array.isArray(obj.materials) ? obj.materials : [];
  const materials: AiMaterialProposal[] = rawMaterials
    .map((m, mi) => {
      const mo = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
      const rawParts = Array.isArray(mo.parts) ? mo.parts : [];
      const parts: AiPartProposal[] = rawParts
        .map((p, pi) => {
          const po = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          const length = Math.max(10, Math.round(Number(po.length) || 0));
          const width = Math.max(10, Math.round(Number(po.width) || 0));
          const qty = Math.max(1, Math.round(Number(po.qty) || 1));
          const ed = (po.edging && typeof po.edging === 'object' ? po.edging : {}) as Record<string, unknown>;
          const gr = (po.grooving && typeof po.grooving === 'object' ? po.grooving : {}) as Record<string, unknown>;
          const clampEdge = (v: unknown) => {
            const n = Math.round(Number(v) || 0);
            return n >= 2 ? 2 : n === 1 ? 1 : 0;
          };
          return {
            name: String(po.name || `Peça #${pi + 1}`).trim(),
            length,
            width,
            qty,
            allowRotate: po.allowRotate !== false,
            edging: {
              l1: clampEdge(ed.l1),
              l2: clampEdge(ed.l2),
              w1: clampEdge(ed.w1),
              w2: clampEdge(ed.w2),
            },
            grooving: {
              l1: Number(gr.l1) ? 1 : 0,
              l2: Number(gr.l2) ? 1 : 0,
              w1: Number(gr.w1) ? 1 : 0,
              w2: Number(gr.w2) ? 1 : 0,
            },
          };
        })
        .filter((p) => p.length > 0 && p.width > 0);

      return {
        name: String(mo.name || `MDF Material ${mi + 1}`).trim(),
        thickness: Math.max(3, Number(mo.thickness) || 18),
        parts,
      };
    })
    .filter((m) => m.parts.length > 0);

  const confRaw = String(obj.confidence || 'estimated');
  const confidence: AiFurnitureAnalysis['confidence'] =
    confRaw === 'high' || confRaw === 'medium' ? confRaw : 'estimated';

  return {
    furnitureName: String(obj.furnitureName || 'Móvel Identificado').trim(),
    summary: String(obj.summary || '').trim(),
    confidence,
    overallDimensions: {
      widthMm: Math.round(Number(dims.widthMm) || 0),
      heightMm: Math.round(Number(dims.heightMm) || 0),
      depthMm: Math.round(Number(dims.depthMm) || 0),
    },
    assumptions: Array.isArray(obj.assumptions)
      ? obj.assumptions.map((a) => String(a)).filter(Boolean)
      : [],
    materials,
  };
}

export async function analyzeFurnitureImage(
  params: AnalyzeImageParams
): Promise<AiFurnitureAnalysis> {
  const { base64, mimeType } = await compressImageToBase64(params.file);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.localApiKey?.trim()) {
    headers['x-gemini-key'] = params.localApiKey.trim();
  }

  const res = await fetch('/api/analyze-image', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      imageBase64: base64,
      mimeType,
      materialName: params.materialName,
      backMaterialName: params.backMaterialName,
      sheetLength: params.sheetLength,
      sheetWidth: params.sheetWidth,
      thickness: params.thickness,
      backThickness: params.backThickness,
      knownWidthMm: params.knownWidthMm ?? null,
      knownHeightMm: params.knownHeightMm ?? null,
      knownDepthMm: params.knownDepthMm ?? null,
      notes: params.notes || '',
    }),
  });

  // In local Vite dev mode, /api/analyze-image isn't mounted — fallback to direct Gemini call if localApiKey is provided
  if (res.status === 404 && params.localApiKey?.trim()) {
    return callGeminiDirectFromBrowser(params, base64, mimeType, params.localApiKey.trim());
  }

  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    analysis?: unknown;
    error?: string;
  } | null;

  if (!res.ok || !data?.analysis) {
    throw new Error(
      data?.error ||
        `Erro ao analisar imagem (HTTP ${res.status}). Verifique se o deploy do Worker com GEMINI_API foi concluído.`
    );
  }

  const parsed = sanitizeAnalysis(data.analysis);
  if (parsed.materials.length === 0) {
    throw new Error('A IA não encontrou peças de MDF nesta imagem. Tente uma foto mais nítida ou informe as medidas.');
  }
  return parsed;
}

async function callGeminiDirectFromBrowser(
  params: AnalyzeImageParams,
  base64: string,
  mimeType: string,
  apiKey: string
): Promise<AiFurnitureAnalysis> {
  const prompt = `Analise esta imagem de móvel/desenho técnico e retorne APENAS JSON válido (sem markdown) no formato:
{"furnitureName":"...","summary":"...","confidence":"high|medium|estimated","overallDimensions":{"widthMm":0,"heightMm":0,"depthMm":0},"assumptions":["..."],"materials":[{"name":"MDF ${params.thickness}mm","thickness":${params.thickness},"parts":[{"name":"...","length":800,"width":500,"qty":2,"allowRotate":true,"edging":{"l1":1,"l2":0,"w1":0,"w2":0},"grooving":{"l1":0,"l2":0,"w1":0,"w2":0}}]}]}
Chapa: ${params.sheetLength}x${params.sheetWidth}mm, MDF principal ${params.thickness}mm, fundo ${params.backThickness}mm.
${params.knownWidthMm ? `Largura: ${params.knownWidthMm}mm.` : ''} ${params.knownHeightMm ? `Altura: ${params.knownHeightMm}mm.` : ''} ${params.knownDepthMm ? `Profundidade: ${params.knownDepthMm}mm.` : ''} ${params.notes || ''}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }],
        },
      ],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
  const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    throw new Error(
      (raw?.error as { message?: string } | undefined)?.message ||
        `Erro HTTP ${res.status} na API Gemini.`
    );
  }
  const candidates = raw?.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  const txt = candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
  const cleaned = txt
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return sanitizeAnalysis(JSON.parse(cleaned));
}

/** Convert AI proposals into real AnandaCut Material2D objects ready for optimization */
export function aiProposalToMaterials(
  proposal: AiFurnitureAnalysis,
  sheetLength: number,
  sheetWidth: number,
  blade: number
): Material2D[] {
  return proposal.materials.map((m, mi) => {
    const mat = createMaterial(
      `mat-ai-${Date.now()}-${mi}`,
      m.name,
      m.thickness,
      sheetLength,
      sheetWidth
    );
    mat.blade = blade;
    mat.parts = m.parts.map<Part2D>((p, pi) => ({
      id: pi + 1,
      length: p.length,
      width: p.width,
      qty: p.qty,
      allowRotate: p.allowRotate,
      name: p.name,
      barcode: `IA-${String(pi + 1).padStart(3, '0')}`,
      color: PART_PALETTE[pi % PART_PALETTE.length],
      edging: { ...p.edging },
      grooving: { ...p.grooving },
      additionalProcessing: false,
    }));
    return mat;
  });
}
