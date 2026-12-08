interface Env {
  GEMINI_API?: string;
  GEMINI_API_KEY?: string;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

interface AnalyzeRequestBody {
  imageBase64: string;
  mimeType: string;
  materialName?: string;
  backMaterialName?: string;
  sheetLength?: number;
  sheetWidth?: number;
  thickness?: number;
  backThickness?: number;
  knownWidthMm?: number | null;
  knownHeightMm?: number | null;
  knownDepthMm?: number | null;
  notes?: string;
}

const SYSTEM_PROMPT = `Você é uma arquiteta e marceneira sênior especialista em móveis planejados e plano de corte (MDF/MDP/HDF).
Sua tarefa é analisar uma imagem (desenho técnico, print 3D de SketchUp/Promob/AutoCAD, croqui cotado ou foto de móvel pronto) e gerar um desmembramento preciso de plano de corte em JSON.

REGRAS TÉCNICAS DE MARCENARIA:
1. Se a imagem tiver medidas/cotas escritas, leia e respeite-as com máxima fidelidade (converta cm ou m para milímetros — ex: 1,80m = 1800mm, 60cm = 600mm).
2. Se a imagem for uma foto sem cotas, use as dimensões externas informadas pelo usuário (se fornecidas) ou estime medidas ergonômicas padrão brasileiras de marcenaria, marcando confidence="estimated" e explicando as premissas em "assumptions".
3. Desconte corretamente a espessura da chapa principal (ex: 18mm ou 15mm):
   - Peças internas horizontais (base, tampo interno, prateleiras, travessas) = Largura interna (Largura total - 2 * espessura).
   - Portas: considere folga de 3mm a 4mm entre portas/bordas.
   - Gavetas: considere desconto de corrediça telescópica (~26mm no total da largura interna) e inclua frente, laterais, contra-frente, traseiro e fundo.
   - Fundos de armário/gaveta: coloque em um material separado (ex: "HDF Fundo 6mm") quando o móvel tiver fundo e backThickness > 0.
4. Defina fita de borda (edging) nos 4 lados: 0 = sem fita, 1 = fita fina (0.45mm, partes internas), 2 = fita grossa (2mm, frentes/portas/bordas aparentes).
   - l1 e l2 são os lados ao longo do comprimento (length); w1 e w2 são os lados ao longo da largura (width).
5. Defina rasgos (grooving): 0 = sem rasgo, 1 = rasgo fundo 6mm (ex: na borda traseira de laterais/base/topo quando houver fundo encaixado).
6. Defina allowRotate: false para portas, frentes de gaveta e painéis visíveis com veio definido; true para peças internas estruturais ou MDF liso.
7. Garanta que todas as dimensões (length, width) sejam números positivos em milímetros (mm) e qty seja inteiro >= 1.

FORMATO DE RESPOSTA OBRIGATÓRIO (APENAS JSON VÁLIDO, SEM MARKDOWN):
{
  "furnitureName": "Nome curto do móvel identificado",
  "summary": "Resumo técnico breve de 1-2 frases explicando a estrutura identificada",
  "confidence": "high" | "medium" | "estimated",
  "overallDimensions": {
    "widthMm": 1800,
    "heightMm": 2200,
    "depthMm": 550
  },
  "assumptions": [
    "Lista curta de observações ou premissas adotadas (ex: MDF 18mm, fundo 6mm encaixado, folga de 3mm nas portas)"
  ],
  "materials": [
    {
      "name": "MDF Branco TX 18mm",
      "thickness": 18,
      "parts": [
        {
          "name": "Lateral Externa",
          "length": 2200,
          "width": 550,
          "qty": 2,
          "allowRotate": false,
          "edging": { "l1": 2, "l2": 0, "w1": 1, "w2": 1 },
          "grooving": { "l1": 0, "l2": 1, "w1": 0, "w2": 0 }
        }
      ]
    }
  ]
}`;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, x-gemini-key',
    },
  });
}

async function callGemini(
  apiKey: string,
  model: string,
  userText: string,
  mimeType: string,
  imageBase64: string
): Promise<{ ok: boolean; status: number; text?: string; error?: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = {
    system_instruction: {
      parts: [{ text: SYSTEM_PROMPT }],
    },
    contents: [
      {
        role: 'user',
        parts: [
          { text: userText },
          {
            inline_data: {
              mime_type: mimeType,
              data: imageBase64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const raw = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok) {
    const errMsg =
      (raw?.error as { message?: string } | undefined)?.message ||
      `Erro HTTP ${res.status} ao chamar Gemini (${model})`;
    return { ok: false, status: res.status, error: errMsg };
  }

  const candidates = raw?.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  const text = candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (!text) {
    return { ok: false, status: 502, error: 'A IA retornou uma resposta vazia.' };
  }
  return { ok: true, status: 200, text };
}

async function discoverBestFlashModel(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const candidates = (data.models || [])
      .filter((m) => {
        const name = (m.name || '').toLowerCase();
        const methods = m.supportedGenerationMethods || [];
        return (
          methods.includes('generateContent') &&
          name.includes('gemini') &&
          name.includes('flash') &&
          !name.includes('tts') &&
          !name.includes('audio') &&
          !name.includes('image') &&
          !name.includes('embedding') &&
          !name.includes('live') &&
          !name.includes('2.0') &&
          !name.includes('1.5')
        );
      })
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .sort()
      .reverse();
    return candidates;
  } catch {
    return [];
  }
}

async function callGeminiWithFallback(
  apiKey: string,
  userText: string,
  mimeType: string,
  imageBase64: string
): Promise<{ ok: boolean; status: number; text?: string; modelUsed?: string; error?: string }> {
  const staticModels = [
    'gemini-3.0-flash',
    'gemini-3-flash-preview',
    'gemini-2.5-flash',
    'gemini-flash-latest',
  ];
  const tried = new Set<string>();
  let lastError = 'Nenhum modelo Gemini disponível respondeu.';
  let lastStatus = 502;

  const tryList = async (models: string[]) => {
    for (const model of models) {
      if (tried.has(model)) continue;
      tried.add(model);
      const res = await callGemini(apiKey, model, userText, mimeType, imageBase64);
      if (res.ok && res.text) {
        return { ...res, modelUsed: model };
      }
      lastError = res.error || lastError;
      lastStatus = res.status;
      // Stop immediately on auth / quota / invalid key errors (no point retrying models)
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        return { ok: false, status: res.status, error: lastError };
      }
    }
    return null;
  };

  const firstAttempt = await tryList(staticModels);
  if (firstAttempt) return firstAttempt;

  // Auto-discover latest active Flash models directly from Google's /v1beta/models endpoint
  const discovered = await discoverBestFlashModel(apiKey);
  if (discovered.length > 0) {
    const secondAttempt = await tryList(discovered.slice(0, 3));
    if (secondAttempt) return secondAttempt;
  }

  return { ok: false, status: lastStatus, error: lastError };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return jsonResponse({ ok: true });
    }

    if (url.pathname === '/api/health') {
      const configured = Boolean(env.GEMINI_API || env.GEMINI_API_KEY);
      return jsonResponse({ ok: true, aiConfigured: configured });
    }

    if (url.pathname === '/api/analyze-image' && request.method === 'POST') {
      const apiKey =
        env.GEMINI_API ||
        env.GEMINI_API_KEY ||
        request.headers.get('x-gemini-key') ||
        '';

      if (!apiKey) {
        return jsonResponse(
          {
            error:
              'Chave GEMINI_API não configurada no Cloudflare Workers (Settings → Variables and Secrets).',
          },
          500
        );
      }

      let body: AnalyzeRequestBody;
      try {
        body = (await request.json()) as AnalyzeRequestBody;
      } catch {
        return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
      }

      if (!body.imageBase64 || !body.mimeType) {
        return jsonResponse({ error: 'Imagem não enviada.' }, 400);
      }

      const sheetL = body.sheetLength || 2750;
      const sheetW = body.sheetWidth || 1850;
      const thick = body.thickness || 18;
      const backThick = body.backThickness ?? 6;
      const matName = (body.materialName || `MDF ${thick}mm`).trim();
      const backMatName = (body.backMaterialName || `HDF Fundo ${backThick}mm`).trim();

      const dimsHints: string[] = [];
      if (body.knownWidthMm) dimsHints.push(`Largura externa informada: ${body.knownWidthMm} mm`);
      if (body.knownHeightMm) dimsHints.push(`Altura externa informada: ${body.knownHeightMm} mm`);
      if (body.knownDepthMm) dimsHints.push(`Profundidade externa informada: ${body.knownDepthMm} mm`);

      const userPrompt = [
        `Analise esta imagem e gere a lista completa de peças de corte em mm.`,
        `Chapa disponível: ${sheetL} x ${sheetW} mm.`,
        `Material principal: "${matName}" com espessura de ${thick} mm.`,
        backThick > 0
          ? `Material de fundo: "${backMatName}" com espessura de ${backThick} mm (se o móvel possuir fundo).`
          : `Não incluir chapa de fundo separada.`,
        dimsHints.length > 0 ? dimsHints.join(' | ') : 'Nenhuma medida externa adicional foi informada pelo usuário.',
        body.notes ? `Observações do usuário: ${body.notes}` : '',
        `Retorne APENAS o JSON estruturado conforme o schema.`,
      ]
        .filter(Boolean)
        .join('\n');

      // Call newest available Gemini Flash model with automatic model discovery fallback
      const result = await callGeminiWithFallback(
        apiKey,
        userPrompt,
        body.mimeType,
        body.imageBase64
      );

      if (!result.ok || !result.text) {
        return jsonResponse({ error: result.error || 'Falha ao consultar a IA.' }, 502);
      }

      try {
        const cleaned = result.text
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        const parsed = JSON.parse(cleaned);
        return jsonResponse({ ok: true, model: result.modelUsed, analysis: parsed });
      } catch {
        return jsonResponse(
          { error: 'Não foi possível interpretar o JSON retornado pela IA.', raw: result.text },
          502
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};
