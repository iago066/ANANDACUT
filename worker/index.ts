interface Env {
  GEMINI_API?: string;
  GEMINI_API_KEY?: string;
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

interface AnalyzeRequestBody {
  fileBase64?: string;
  imageBase64?: string;
  mimeType: string;
  fileName?: string;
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

const SYSTEM_PROMPT = `Você é uma arquiteta e marceneira sênior especialista em móveis planejados, leitura de projetos em PDF/imagem (Promob, SketchUp, AutoCAD, croquis e fotos) e orçamento de marcenaria.

Sua tarefa é analisar o arquivo enviado (imagem OU PDF com uma ou várias páginas/ambientes), IDENTIFICAR OS AMBIENTES e SEPARAR CADA MÓVEL INDIVIDUALMENTE, gerando:
1. Desmembramento completo das peças de corte (em mm) por móvel e por material.
2. Estimativa das ferragens necessárias para cada móvel (dobradiças, corrediças, puxadores, sapatas niveladoras).

REGRAS TÉCNICAS OBRIGATÓRIAS:
1. LEITURA POR AMBIENTE E POR MÓVEL:
   - Se o PDF ou imagem mostrar vários ambientes (ex: Cozinha, Quarto Casal, Banheiro Suíte, Sala, Lavanderia), separe em "rooms" distintos.
   - Dentro de cada ambiente, separe CADA MÓVEL individualmente em "furnitures" (ex: "Armário Aéreo", "Balcão Pia", "Torre Quente", "Guarda-Roupa 4 Portas", "Criado-Mudo").
   - Se a imagem mostrar apenas 1 móvel sem nome de ambiente, use "Ambiente Principal" (ou o ambiente evidente pela foto, ex: "Cozinha", "Quarto").
2. MEDIDAS E COTAS:
   - Se houver medidas/cotas escritas na imagem ou PDF, leia e respeite-as com máxima precisão (converta cm ou m para mm — ex: 1,80m = 1800mm, 60cm = 600mm).
   - Se for foto sem cotas, use as dimensões externas informadas pelo usuário ou estime medidas padrão brasileiras, marcando confidence="estimated".
3. DESCONTOS DE MARCENARIA:
   - Peças internas horizontais (base, tampo interno, prateleiras, travessas) = Largura interna (Largura total - 2 * espessura).
   - Portas: folga de 3mm a 4mm entre portas/bordas.
   - Gavetas: desconto de ~26mm para corrediças telescópicas; inclua frente, laterais, contra-frente, traseiro e fundo.
   - Fundos (HDF/MDF fino): coloque em um material separado dentro do mesmo móvel quando houver fundo e backThickness > 0.
4. FITA DE BORDA (edging) nos 4 lados:
   - 0 = sem fita, 1 = fita fina 0.45mm (partes internas), 2 = fita grossa 2mm (portas, frentes, bordas aparentes).
   - l1 e l2 = lados ao longo do comprimento (length); w1 e w2 = lados ao longo da largura (width).
5. RASGOS (grooving): 0 = sem rasgo, 1 = rasgo fundo 6mm.
6. VEIO (allowRotate): false para portas, frentes de gaveta e painéis aparentes; true para peças internas ou MDF liso.
7. FERRAGENS (hardware) por móvel:
   - category deve ser uma de: "dobradica" | "corredica" | "puxador" | "sapata" | "outros"
   - Ex: 2 ou 3 dobradiças por porta conforme altura; 1 par de corrediça por gaveta; 1 puxador por porta/gaveta; 4 a 6 sapatas em móveis de piso.
8. Todas as dimensões (length, width) devem ser números positivos em mm e qty inteiro >= 1.

FORMATO DE RESPOSTA OBRIGATÓRIO (APENAS JSON VÁLIDO, SEM MARKDOWN):
{
  "projectTitle": "Nome geral do projeto",
  "summary": "Resumo técnico breve de 1-2 frases sobre os ambientes e móveis identificados",
  "confidence": "high" | "medium" | "estimated",
  "assumptions": [
    "Lista curta de premissas adotadas (ex: MDF 18mm, fundo 6mm, folga de 3mm nas portas)"
  ],
  "rooms": [
    {
      "name": "Cozinha",
      "furnitures": [
        {
          "name": "Armário Aéreo 4 Portas",
          "overallDimensions": { "widthMm": 1600, "heightMm": 700, "depthMm": 350 },
          "materials": [
            {
              "name": "MDF Branco TX 18mm",
              "thickness": 18,
              "parts": [
                {
                  "name": "Lateral",
                  "length": 700,
                  "width": 350,
                  "qty": 2,
                  "allowRotate": false,
                  "edging": { "l1": 2, "l2": 0, "w1": 1, "w2": 1 },
                  "grooving": { "l1": 0, "l2": 1, "w1": 0, "w2": 0 }
                }
              ]
            }
          ],
          "hardware": [
            { "category": "dobradica", "name": "Dobradiça c/ Amortecedor", "qty": 8, "unit": "un" },
            { "category": "puxador", "name": "Puxador Perfil Alumínio", "qty": 4, "unit": "un" }
          ]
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
  fileBase64: string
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
              data: fileBase64,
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

  const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null;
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
    return (data.models || [])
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
  } catch {
    return [];
  }
}

async function callGeminiWithFallback(
  apiKey: string,
  userText: string,
  mimeType: string,
  fileBase64: string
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
      const res = await callGemini(apiKey, model, userText, mimeType, fileBase64);
      if (res.ok && res.text) {
        return { ...res, modelUsed: model };
      }
      lastError = res.error || lastError;
      lastStatus = res.status;
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        return { ok: false, status: res.status, error: lastError };
      }
    }
    return null;
  };

  const firstAttempt = await tryList(staticModels);
  if (firstAttempt) return firstAttempt;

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
              'Chave GEMINI_API não configurada no Cloudflare Workers (Settings → Runtime variables and secrets).',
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

      const fileBase64 = body.fileBase64 || body.imageBase64;
      if (!fileBase64 || !body.mimeType) {
        return jsonResponse({ error: 'Arquivo (imagem ou PDF) não enviado.' }, 400);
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

      const isPdf = body.mimeType === 'application/pdf';
      const userPrompt = [
        isPdf
          ? `Analise TODAS as páginas deste arquivo PDF (${body.fileName || 'projeto.pdf'}), identifique cada ambiente e separe cada móvel individualmente com suas peças de corte em mm e ferragens.`
          : `Analise esta imagem, identifique o(s) ambiente(s) e separe cada móvel individualmente com suas peças de corte em mm e ferragens.`,
        `Chapa disponível: ${sheetL} x ${sheetW} mm.`,
        `Material principal padrão: "${matName}" (${thick} mm).`,
        backThick > 0
          ? `Material de fundo padrão: "${backMatName}" (${backThick} mm), caso o móvel possua fundo.`
          : `Não incluir chapa de fundo separada.`,
        dimsHints.length > 0 ? dimsHints.join(' | ') : 'Nenhuma medida externa adicional foi informada pelo usuário.',
        body.notes ? `Observações do usuário: ${body.notes}` : '',
        `Retorne APENAS o JSON estruturado com "rooms" → "furnitures" → "materials" e "hardware".`,
      ]
        .filter(Boolean)
        .join('\n');

      const result = await callGeminiWithFallback(
        apiKey,
        userPrompt,
        body.mimeType,
        fileBase64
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
