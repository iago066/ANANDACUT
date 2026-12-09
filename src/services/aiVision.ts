import type {
  HardwareCategory,
  Material2D,
  Part2D,
  PricingCatalog,
  ProjectHardwareUsage,
} from '../types/models';
import { PART_PALETTE, createMaterial } from '../data/defaults';
import { matchMdfPrice } from '../engine/pricing';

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

export interface AiHardwareProposal {
  category: HardwareCategory;
  name: string;
  qty: number;
  unit: string;
}

export interface AiFurnitureProposal {
  id: string;
  name: string;
  overallDimensions: {
    widthMm: number;
    heightMm: number;
    depthMm: number;
  };
  materials: AiMaterialProposal[];
  hardware: AiHardwareProposal[];
}

export interface AiRoomProposal {
  id: string;
  name: string;
  furnitures: AiFurnitureProposal[];
}

export interface AiProjectAnalysis {
  projectTitle: string;
  summary: string;
  confidence: 'high' | 'medium' | 'estimated';
  assumptions: string[];
  rooms: AiRoomProposal[];
}

export interface AnalyzeFileParams {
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Prepares either an Image (compressed JPEG) or a PDF (raw base64) for Gemini Vision API.
 */
export async function prepareFileForAi(
  file: File,
  maxImageSide = 1600
): Promise<{ base64: string; mimeType: string }> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    if (file.size > 16 * 1024 * 1024) {
      throw new Error('O PDF excede 16 MB. Tente exportar um PDF mais leve ou dividido por ambiente.');
    }
    const buf = await file.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: 'application/pdf',
    };
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        let { width, height } = img;
        if (Math.max(width, height) > maxImageSide) {
          const ratio = maxImageSide / Math.max(width, height);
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
        resolve({ base64, mimeType: 'image/jpeg' });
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

function sanitizeParts(rawParts: unknown): AiPartProposal[] {
  const arr = Array.isArray(rawParts) ? rawParts : [];
  const clampEdge = (v: unknown) => {
    const n = Math.round(Number(v) || 0);
    return n >= 2 ? 2 : n === 1 ? 1 : 0;
  };
  return arr
    .map((p, pi) => {
      const po = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
      const length = Math.max(10, Math.round(Number(po.length) || 0));
      const width = Math.max(10, Math.round(Number(po.width) || 0));
      const qty = Math.max(1, Math.round(Number(po.qty) || 1));
      const ed = (po.edging && typeof po.edging === 'object' ? po.edging : {}) as Record<string, unknown>;
      const gr = (po.grooving && typeof po.grooving === 'object' ? po.grooving : {}) as Record<string, unknown>;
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
}

function sanitizeMaterials(rawMaterials: unknown): AiMaterialProposal[] {
  const arr = Array.isArray(rawMaterials) ? rawMaterials : [];
  return arr
    .map((m, mi) => {
      const mo = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
      return {
        name: String(mo.name || `MDF Material ${mi + 1}`).trim(),
        thickness: Math.max(3, Number(mo.thickness) || 18),
        parts: sanitizeParts(mo.parts),
      };
    })
    .filter((m) => m.parts.length > 0);
}

function sanitizeHardware(rawHw: unknown): AiHardwareProposal[] {
  const arr = Array.isArray(rawHw) ? rawHw : [];
  const validCats: HardwareCategory[] = [
    'puxador',
    'corredica',
    'dobradica',
    'sapata',
    'outros',
  ];
  return arr
    .map((h) => {
      const ho = (h && typeof h === 'object' ? h : {}) as Record<string, unknown>;
      const rawCat = String(ho.category || 'outros').toLowerCase() as HardwareCategory;
      const category: HardwareCategory = validCats.includes(rawCat) ? rawCat : 'outros';
      return {
        category,
        name: String(ho.name || 'Ferragem').trim(),
        qty: Math.max(1, Math.round(Number(ho.qty) || 1)),
        unit: String(ho.unit || (category === 'corredica' ? 'par' : 'un')).trim(),
      };
    })
    .filter((h) => h.qty > 0);
}

export function sanitizeAnalysis(raw: unknown): AiProjectAnalysis {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const confRaw = String(obj.confidence || 'estimated');
  const confidence: AiProjectAnalysis['confidence'] =
    confRaw === 'high' || confRaw === 'medium' ? confRaw : 'estimated';

  let rooms: AiRoomProposal[] = [];

  if (Array.isArray(obj.rooms) && obj.rooms.length > 0) {
    rooms = obj.rooms
      .map((r, ri) => {
        const ro = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
        const rawFurns = Array.isArray(ro.furnitures) ? ro.furnitures : [];
        const furnitures: AiFurnitureProposal[] = rawFurns
          .map((f, fi) => {
            const fo = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>;
            const dims = (fo.overallDimensions && typeof fo.overallDimensions === 'object'
              ? fo.overallDimensions
              : {}) as Record<string, unknown>;
            return {
              id: `room-${ri}-furn-${fi}`,
              name: String(fo.name || `Móvel ${fi + 1}`).trim(),
              overallDimensions: {
                widthMm: Math.round(Number(dims.widthMm) || 0),
                heightMm: Math.round(Number(dims.heightMm) || 0),
                depthMm: Math.round(Number(dims.depthMm) || 0),
              },
              materials: sanitizeMaterials(fo.materials),
              hardware: sanitizeHardware(fo.hardware),
            };
          })
          .filter((f) => f.materials.length > 0);

        return {
          id: `room-${ri}`,
          name: String(ro.name || `Ambiente ${ri + 1}`).trim(),
          furnitures,
        };
      })
      .filter((r) => r.furnitures.length > 0);
  } else if (Array.isArray(obj.materials)) {
    // Backward compatibility with flat single-furniture responses
    const dims = (obj.overallDimensions && typeof obj.overallDimensions === 'object'
      ? obj.overallDimensions
      : {}) as Record<string, unknown>;
    const mats = sanitizeMaterials(obj.materials);
    if (mats.length > 0) {
      rooms = [
        {
          id: 'room-0',
          name: 'Ambiente Principal',
          furnitures: [
            {
              id: 'room-0-furn-0',
              name: String(obj.furnitureName || obj.projectTitle || 'Móvel Identificado').trim(),
              overallDimensions: {
                widthMm: Math.round(Number(dims.widthMm) || 0),
                heightMm: Math.round(Number(dims.heightMm) || 0),
                depthMm: Math.round(Number(dims.depthMm) || 0),
              },
              materials: mats,
              hardware: sanitizeHardware(obj.hardware),
            },
          ],
        },
      ];
    }
  }

  return {
    projectTitle: String(
      obj.projectTitle || obj.furnitureName || 'Projeto Analisado por IA'
    ).trim(),
    summary: String(obj.summary || '').trim(),
    confidence,
    assumptions: Array.isArray(obj.assumptions)
      ? obj.assumptions.map((a) => String(a)).filter(Boolean)
      : [],
    rooms,
  };
}

export async function analyzeFurnitureFile(
  params: AnalyzeFileParams
): Promise<AiProjectAnalysis> {
  const { base64, mimeType } = await prepareFileForAi(params.file);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.localApiKey?.trim()) {
    headers['x-gemini-key'] = params.localApiKey.trim();
  }

  const res = await fetch('/api/analyze-image', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileBase64: base64,
      imageBase64: base64,
      mimeType,
      fileName: params.file.name,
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
        `Erro ao analisar arquivo (HTTP ${res.status}). Verifique se o Worker com GEMINI_API está ativo.`
    );
  }

  const parsed = sanitizeAnalysis(data.analysis);
  if (parsed.rooms.length === 0) {
    throw new Error(
      'A IA não encontrou móveis/peças de MDF neste arquivo. Tente uma imagem/PDF mais nítido ou informe observações.'
    );
  }
  return parsed;
}

async function callGeminiDirectFromBrowser(
  params: AnalyzeFileParams,
  base64: string,
  mimeType: string,
  apiKey: string
): Promise<AiProjectAnalysis> {
  const prompt = `Analise este arquivo (${mimeType}) de projeto de marcenaria/móveis, separe por AMBIENTE (rooms) e por MÓVEL (furnitures) e retorne APENAS JSON válido no formato:
{"projectTitle":"...","summary":"...","confidence":"high|medium|estimated","assumptions":["..."],"rooms":[{"name":"Cozinha","furnitures":[{"name":"Armário","overallDimensions":{"widthMm":0,"heightMm":0,"depthMm":0},"materials":[{"name":"${params.materialName}","thickness":${params.thickness},"parts":[{"name":"...","length":800,"width":500,"qty":2,"allowRotate":true,"edging":{"l1":1,"l2":0,"w1":0,"w2":0},"grooving":{"l1":0,"l2":0,"w1":0,"w2":0}}]}],"hardware":[{"category":"dobradica","name":"Dobradiça","qty":4,"unit":"un"}]}]}]}
Chapa: ${params.sheetLength}x${params.sheetWidth}mm, material principal ${params.materialName} (${params.thickness}mm), fundo ${params.backMaterialName} (${params.backThickness}mm).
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

/**
 * Converts a single AI furniture into Material2D[] + matched ProjectHardwareUsage[].
 */
export function aiFurnitureToProjectItems(
  roomName: string,
  furniture: AiFurnitureProposal,
  sheetLength: number,
  sheetWidth: number,
  blade: number,
  catalog: PricingCatalog
): { materials: Material2D[]; hardware: ProjectHardwareUsage[] } {
  const ts = Date.now();
  const materials: Material2D[] = furniture.materials.map((m, mi) => {
    const mat = createMaterial(
      `mat-ai-${ts}-${furniture.id}-${mi}`,
      m.name,
      m.thickness,
      sheetLength,
      sheetWidth
    );
    mat.roomName = roomName;
    mat.furnitureName = furniture.name;
    mat.blade = blade;
    mat.pricePerSheet = matchMdfPrice(mat, catalog.mdf);
    // Sync edging roll lengths & prices from catalog
    mat.edgingTypes = mat.edgingTypes.map((et, idx) => {
      const catEdge = catalog.edging[idx];
      if (!catEdge) return et;
      return {
        ...et,
        name: catEdge.name,
        thickness: catEdge.thickness,
        rollLengthM: catEdge.rollLengthM,
        pricePerRoll: catEdge.pricePerRoll,
        color: catEdge.color,
      };
    });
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

  const hardware: ProjectHardwareUsage[] = furniture.hardware.map((h, hi) => {
    const catMatch = catalog.hardware.find((c) => c.category === h.category);
    return {
      id: `hw-ai-${ts}-${furniture.id}-${hi}`,
      catalogItemId: catMatch?.id,
      category: h.category,
      name: h.name || catMatch?.name || 'Ferragem',
      roomName,
      furnitureName: furniture.name,
      qty: h.qty,
      unit: h.unit || catMatch?.unit || 'un',
      unitPrice: catMatch?.unitPrice ?? 0,
    };
  });

  return { materials, hardware };
}
