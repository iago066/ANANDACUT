import type {
  LinearBarResult,
  LinearCutResult,
  LinearOrder1D,
  LinearPart1D,
  LinearPlacedPiece,
} from '../types/models';

interface LinearItem {
  uid: string;
  part: LinearPart1D;
}

const EPS = 1e-4;

/**
 * Exact/bounded best-fill search for a single 1D bar (mirrors SketchCut Linear.GetSums / SearchSize).
 * Maximizes total used length on the bar considering saw kerf between cuts.
 */
function fillSingleBar(
  items: LinearItem[],
  usableLength: number,
  blade: number
): { chosen: LinearItem[]; remaining: LinearItem[] } {
  // Group identical lengths to prune branch-and-bound cleanly
  const groups = new Map<number, LinearItem[]>();
  for (const it of items) {
    const key = Math.round(it.part.length * 10) / 10;
    const arr = groups.get(key) ?? [];
    arr.push(it);
    groups.set(key, arr);
  }

  const lengths = Array.from(groups.keys()).sort((a, b) => b - a);
  const counts = lengths.map((l) => groups.get(l)!.length);

  let bestUsed = 0;
  let bestTake: number[] = new Array(lengths.length).fill(0);
  const currentTake: number[] = new Array(lengths.length).fill(0);
  let nodes = 0;
  const NODE_LIMIT = 40000;

  function dfs(idx: number, used: number, pieceCount: number) {
    nodes++;
    if (nodes > NODE_LIMIT) return;

    if (used > bestUsed + EPS) {
      bestUsed = used;
      bestTake = [...currentTake];
      if (usableLength - bestUsed < 0.5) return; // exact fit!
    }
    if (idx >= lengths.length) return;

    // Upper bound pruning
    let maxPossible = used;
    for (let j = idx; j < lengths.length; j++) {
      maxPossible += counts[j] * (lengths[j] + blade);
    }
    if (maxPossible <= bestUsed + EPS) return;

    const len = lengths[idx];
    const avail = usableLength - used;
    // First piece on bar costs `len`; subsequent pieces cost `len + blade`
    const maxBySpace =
      pieceCount === 0
        ? avail >= len - EPS
          ? 1 + Math.floor(Math.max(0, avail - len + EPS) / (len + blade))
          : 0
        : Math.floor(Math.max(0, avail + EPS) / (len + blade));

    const maxTake = Math.min(counts[idx], Math.max(0, maxBySpace));

    for (let k = maxTake; k >= 0; k--) {
      if (nodes > NODE_LIMIT) break;
      currentTake[idx] = k;
      let added = 0;
      if (k > 0) {
        added =
          pieceCount === 0
            ? len + (k - 1) * (len + blade)
            : k * (len + blade);
      }
      if (used + added <= usableLength + EPS) {
        dfs(idx + 1, used + added, pieceCount + k);
        if (usableLength - bestUsed < 0.5) return;
      }
    }
    currentTake[idx] = 0;
  }

  dfs(0, 0, 0);

  const chosen: LinearItem[] = [];
  const remaining: LinearItem[] = [];
  for (let i = 0; i < lengths.length; i++) {
    const arr = groups.get(lengths[i])!;
    const take = bestTake[i];
    for (let j = 0; j < arr.length; j++) {
      if (j < take) chosen.push(arr[j]);
      else remaining.push(arr[j]);
    }
  }

  return { chosen, remaining };
}

export function optimizeLinear1D(order: LinearOrder1D): LinearCutResult {
  const blade = Math.max(0, order.blade || 0);
  const trimStart = Math.max(0, order.trimStart || 0);
  const trimEnd = Math.max(0, order.trimEnd || 0);

  const primaryStocks = order.stocks
    .filter((s) => !s.isRemnant && s.length > 0)
    .sort((a, b) => b.length - a.length);
  const remnantStocks = order.stocks
    .filter((s) => s.isRemnant && s.length > 0 && s.qty > 0)
    .sort((a, b) => a.length - b.length);

  const maxStockUsable = Math.max(
    0,
    ...order.stocks.map((s) => s.length - trimStart - trimEnd)
  );

  let pending: LinearItem[] = [];
  const unplaced: { partId: number; name: string; missingQty: number }[] = [];

  for (const part of order.parts) {
    if (part.qty <= 0 || part.length <= 0) continue;
    if (part.length > maxStockUsable + EPS) {
      unplaced.push({ partId: part.id, name: part.name || `#${part.id}`, missingQty: part.qty });
      continue;
    }
    for (let i = 1; i <= part.qty; i++) {
      pending.push({ uid: `lin-${part.id}-${i}`, part });
    }
  }

  const bars: LinearBarResult[] = [];
  let totalCuts = 0;

  const buildBar = (
    stockLength: number,
    isRemnant: boolean,
    chosen: LinearItem[]
  ): LinearBarResult => {
    const pieces: LinearPlacedPiece[] = [];
    let cursor = trimStart;
    for (let i = 0; i < chosen.length; i++) {
      const it = chosen[i];
      pieces.push({
        uid: it.uid,
        partId: it.part.id,
        name: it.part.name || `#${it.part.id}`,
        x: Math.round(cursor * 10) / 10,
        length: it.part.length,
        color: it.part.color,
        cutDone: false,
      });
      cursor += it.part.length + blade;
    }

    const usedEnd = chosen.length > 0 ? cursor - blade : trimStart;
    const remainder = Math.max(0, Math.round((stockLength - trimEnd - usedEnd) * 10) / 10);
    const usableRemainder = remainder >= order.minRemnant - EPS;
    const piecesSum = chosen.reduce((a, it) => a + it.part.length, 0);
    const utilizationPct = stockLength > 0 ? (piecesSum / stockLength) * 100 : 0;

    // Count cuts: trimStart + trimEnd + cuts separating/ending pieces
    totalCuts += (trimStart > 0 ? 1 : 0) + (trimEnd > 0 ? 1 : 0) + chosen.length;

    const groupKey = `${isRemnant ? 'R' : 'S'}:${stockLength}:${chosen
      .map((c) => `${c.part.id}:${c.part.length}`)
      .sort()
      .join('|')}`;

    return {
      id: `bar-${bars.length + 1}`,
      index: bars.length + 1,
      stockLength,
      isRemnant,
      trimStart,
      trimEnd,
      pieces,
      remainder,
      usableRemainder,
      utilizationPct,
      groupKey,
    };
  };

  // Phase 1: Consume remnants first if enabled
  if (order.remnantsFirst && remnantStocks.length > 0 && pending.length > 0) {
    for (const rem of remnantStocks) {
      for (let q = 0; q < rem.qty; q++) {
        if (pending.length === 0) break;
        const usable = rem.length - trimStart - trimEnd;
        if (usable <= EPS) continue;
        const { chosen, remaining } = fillSingleBar(pending, usable, blade);
        if (chosen.length > 0) {
          bars.push(buildBar(rem.length, true, chosen));
          pending = remaining;
        }
      }
    }
  }

  // Phase 2: Primary stock bars
  const primaryBar = primaryStocks[0];
  let safety = 0;
  while (pending.length > 0 && primaryBar && safety++ < 500) {
    const usable = primaryBar.length - trimStart - trimEnd;
    if (usable <= EPS) break;
    const { chosen, remaining } = fillSingleBar(pending, usable, blade);
    if (chosen.length === 0) {
      const byId = new Map<number, { partId: number; name: string; missingQty: number }>();
      for (const it of pending) {
        const cur = byId.get(it.part.id);
        if (cur) cur.missingQty++;
        else byId.set(it.part.id, { partId: it.part.id, name: it.part.name || `#${it.part.id}`, missingQty: 1 });
      }
      unplaced.push(...byId.values());
      break;
    }
    bars.push(buildBar(primaryBar.length, false, chosen));
    pending = remaining;
  }

  const totalBarsUsed = bars.filter((b) => !b.isRemnant).length;
  const totalRemnantsUsed = bars.filter((b) => b.isRemnant).length;
  const totalStockLengthM = bars.reduce((a, b) => a + b.stockLength, 0) / 1000;
  const totalPartsLengthM =
    bars.reduce((a, b) => a + b.pieces.reduce((p, x) => p + x.length, 0), 0) / 1000;
  const totalRemainderM = bars.reduce((a, b) => a + b.remainder, 0) / 1000;
  const usableRemainderM =
    bars.filter((b) => b.usableRemainder).reduce((a, b) => a + b.remainder, 0) / 1000;

  const utilizationPct =
    totalStockLengthM > 0 ? (totalPartsLengthM / totalStockLengthM) * 100 : 0;
  const wasteLenM = Math.max(0, totalStockLengthM - totalPartsLengthM - usableRemainderM);
  const wastePct = totalStockLengthM > 0 ? (wasteLenM / totalStockLengthM) * 100 : 0;

  return {
    bars,
    totalBarsUsed,
    totalRemnantsUsed,
    totalStockLengthM,
    totalPartsLengthM,
    totalRemainderM,
    usableRemainderM,
    wastePct,
    utilizationPct,
    totalCuts,
    unplaced,
  };
}
