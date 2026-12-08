# AnandaCut PRO

Aplicação Web e PWA (React + TypeScript + Vite) de otimização de plano de corte 2D (chapas MDF/MDP/Compensado/Vidro) e 1D (barras/perfis lineares).

## Funcionalidades Principais

- **Otimizador 2D Guilhotina (5 Algoritmos):**
  - **Ótimo (Automático):** avalia múltiplos cortes guilhotina e heurísticas para maximizar aproveitamento e área da maior sobra útil (`MaxRestSQ`).
  - **Por Comprimento (`LENGTH`)** e **Por Largura (`WIDTH`)** com sub-cortes recursivos.
  - **Simples Comprimento (`LITE_LENGTH`)** e **Simples Largura (`LITE_WIDTH`)** (2 estágios).
  - Controle de **espessura de serra (kerf)**, **refilo/margens por lado (`L1/L2/W1/W2`)**, **ordenação de faixas**, **canto inicial**, **trava de veio (rotação)**, **conjuntos (`×N`)** e **prioridade para retalhos em estoque**.
- **Multi-Materiais & Fita de Borda / Rasgos:**
  - Cadastro de múltiplos materiais no mesmo pedido (ex: MDF 18mm + HDF 6mm).
  - Fitas de borda nos 4 lados (`L1, L2, W1, W2`) com **desconto de espessura / pré-fresagem** automático na medida de corte e cálculo de metragem líquida e com sobra de coladeira.
  - Rasgos/canais com largura, profundidade e distância da borda.
- **Editor Interativo de Chapas:**
  - Arraste e solte peças com **snap inteligente** respeitando a largura da serra, detecção de colisão em tempo real, rotação (`R`) e transferência entre chapas.
- **Modo Corte (Chão de Fábrica):**
  - Marque peças já cortadas diretamente no mapa ou na lista, com barra de progresso geral e por chapa.
- **Corte Linear 1D:**
  - Otimização exata (branch-and-bound) para perfis, barras e tubos com suporte a sobras em estoque, kerf, refilo de pontas e exportação CSV.
- **Gerador de Etiquetas (`ipil_template.xml`):**
  - Pré-visualização em tempo real e geração em lote de PDF de etiquetas (100×50mm e outros formatos) com barras visuais de fita de borda, rasgos e código de barras.
- **Exportação & Pós-Processadores CNC:**
  - **PDF Vetorial Completo** (resumo, listas de peças final/corte, sobras e mapas vetoriais com agrupamento `×N`).
  - **DXF CNC** com camadas (`CONTOUR`, `PARTS`, `CUTS`, `RESTS`, `GROOVES`, `TEXTS`) e otimização de trajeto.
  - **XML CNC KDT / KS828** para seccionadoras automáticas.
  - **`.cutx` / `.xlsx` / `.csv` / `.json`** com importador de planilhas com mapeamento interativo de colunas.

## Como Executar

```bash
npm install
npm run dev
```

Para rodar os testes automatizados e o build de produção:

```bash
npm run test
npm run build
```
