import type {
  CutAlgorithm,
  CutLineSegment,
  CutSheetResult,
  CutStatistics,
  EdgingSummaryItem,
  GroovingSummaryItem,
  Material2D,
  MaterialCutResult,
  OffcutRect,
  PanelMargins,
  Part2D,
  PlacedPart,
  StartCorner,
  StripesSorting,
} from '../types/models';
import { getPartCutSize, resolveMargins } from '../utils/units';

interface PieceRequest {
  uid: string;
  part: Part2D;
  instanceIndex: number;
  cutLength: number;
  cutWidth: number;
  area: number;
}

interface FreeRect {
  x: number;
  y: number;
  w: number; // along Length (X)
  h: number; // along Width (Y)
  level: number;
}

interface StripPlacement {
  piece: PieceRequest;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
}

interface SingleSheetPack {
  placements: StripPlacement[];
  cuts: CutLineSegment[];
  freeRects: FreeRect[];
  usedArea: number;
  maxRestArea: number;
  remaining: PieceRequest[];
  algorithmUsed: CutAlgorithm;
}

const EPS = 1e-4;

function canFit(
  piece: PieceRequest,
  rw: number,
  rh: number
): { fit: boolean; rotated: boolean; w: number; h: number }[] {
  const options: { fit: boolean; rotated: boolean; w: number; h: number }[] = [];
  if (piece.cutLength <= rw + EPS && piece.cutWidth <= rh + EPS) {
    options.push({ fit: true, rotated: false, w: piece.cutLength, h: piece.cutWidth });
  }
  if (
    piece.part.allowRotate &&
    Math.abs(piece.cutLength - piece.cutWidth) > EPS &&
    piece.cutWidth <= rw + EPS &&
    piece.cutLength <= rh + EPS
  ) {
    options.push({ fit: true, rotated: true, w: piece.cutWidth, h: piece.cutLength });
  }
  return options;
}

/**
 * Strip-based Guillotine Packer (mirrors SketchCut Length_Alg / Width_Alg / Lite modes)
 * orientation = 'H' -> primary cuts are horizontal (along Length), strips stacked vertically (along Width)
 * orientation = 'V' -> primary cuts are vertical (along Width), strips stacked horizontally (along Length)
 */
function packSheetByStrips(
  pieces: PieceRequest[],
  usableX: number,
  usableY: number,
  usableW: number,
  usableH: number,
  blade: number,
  orientation: 'H' | 'V',
  allowSubStrips: boolean,
  stripesSorting: StripesSorting
): SingleSheetPack {
  interface RawStrip {
    bandSize: number; // height if H, width if V
    placements: { piece: PieceRequest; lx: number; ly: number; w: number; h: number; rotated: boolean }[];
    localCuts: CutLineSegment[];
    localRests: FreeRect[];
  }

  const remaining = [...pieces];
  const strips: RawStrip[] = [];
  let cursor = 0;
  const maxSpan = orientation === 'H' ? usableH : usableW;
  const stripLen = orientation === 'H' ? usableW : usableH;

  let guard = 0;
  while (remaining.length > 0 && guard++ < 500) {
    const availBand = maxSpan - cursor;
    if (availBand <= EPS) break;

    // Pick best seed piece for a new strip: largest fitting piece maximizing strip fill
    let bestSeedIdx = -1;
    let bestSeedOpt: { w: number; h: number; rotated: boolean } | null = null;
    let bestScore = -1;

    for (let i = 0; i < remaining.length; i++) {
      const p = remaining[i];
      const opts = canFit(
        p,
        orientation === 'H' ? stripLen : availBand,
        orientation === 'H' ? availBand : stripLen
      );
      for (const o of opts) {
        const band = orientation === 'H' ? o.h : o.w;
        const along = orientation === 'H' ? o.w : o.h;
        // Prefer larger band & pieces that share band size with other remaining pieces
        let matchingCount = 0;
        for (let j = 0; j < remaining.length; j++) {
          if (i === j) continue;
          const q = remaining[j];
          if (
            Math.abs(q.cutWidth - band) <= EPS ||
            Math.abs(q.cutLength - band) <= EPS
          ) {
            matchingCount++;
          }
        }
        const score = band * 1.4 + along * 0.6 + matchingCount * 85;
        if (score > bestScore) {
          bestScore = score;
          bestSeedIdx = i;
          bestSeedOpt = o;
        }
      }
    }

    if (bestSeedIdx === -1 || !bestSeedOpt) break;

    const seedPiece = remaining.splice(bestSeedIdx, 1)[0];
    const bandSize = orientation === 'H' ? bestSeedOpt.h : bestSeedOpt.w;
    const strip: RawStrip = {
      bandSize,
      placements: [],
      localCuts: [],
      localRests: [],
    };

    // Place seed at start of strip
    let alongCursor = 0;
    const seedAlong = orientation === 'H' ? bestSeedOpt.w : bestSeedOpt.h;
    strip.placements.push({
      piece: seedPiece,
      lx: 0,
      ly: 0,
      w: bestSeedOpt.w,
      h: bestSeedOpt.h,
      rotated: bestSeedOpt.rotated,
    });
    alongCursor = seedAlong;

    // Fill rest of strip along stripLen
    let stripGuard = 0;
    while (remaining.length > 0 && stripGuard++ < 400) {
      const nextStart = alongCursor + blade;
      const availAlong = stripLen - nextStart;
      if (availAlong <= EPS) break;

      let bestIdx = -1;
      let bestOpt: { w: number; h: number; rotated: boolean } | null = null;
      let bestFitScore = -1e9;

      for (let i = 0; i < remaining.length; i++) {
        const p = remaining[i];
        const rw = orientation === 'H' ? availAlong : bandSize;
        const rh = orientation === 'H' ? bandSize : availAlong;
        const opts = canFit(p, rw, rh);
        for (const o of opts) {
          const pBand = orientation === 'H' ? o.h : o.w;
          const pAlong = orientation === 'H' ? o.w : o.h;
          const bandWaste = bandSize - pBand;
          // Strongly prefer exact band match, then larger area
          const fitScore =
            (bandWaste <= EPS ? 1_000_000 : -bandWaste * 400) + pAlong * pBand;
          if (fitScore > bestFitScore) {
            bestFitScore = fitScore;
            bestIdx = i;
            bestOpt = o;
          }
        }
      }

      if (bestIdx === -1 || !bestOpt) break;
      const chosen = remaining.splice(bestIdx, 1)[0];
      const pBand = orientation === 'H' ? bestOpt.h : bestOpt.w;
      const pAlong = orientation === 'H' ? bestOpt.w : bestOpt.h;

      // Cross cut separating previous piece from this one
      if (orientation === 'H') {
        strip.localCuts.push({
          id: `c-${strips.length}-${strip.localCuts.length}`,
          x1: alongCursor + blade / 2,
          y1: 0,
          x2: alongCursor + blade / 2,
          y2: bandSize,
          direction: 'V',
          level: 2,
        });
      } else {
        strip.localCuts.push({
          id: `c-${strips.length}-${strip.localCuts.length}`,
          x1: 0,
          y1: alongCursor + blade / 2,
          x2: bandSize,
          y2: alongCursor + blade / 2,
          direction: 'H',
          level: 2,
        });
      }

      strip.placements.push({
        piece: chosen,
        lx: orientation === 'H' ? nextStart : 0,
        ly: orientation === 'H' ? 0 : nextStart,
        w: bestOpt.w,
        h: bestOpt.h,
        rotated: bestOpt.rotated,
      });

      // If allowSubStrips and there's leftover band height above/below this piece, try sub-packing it!
      const subBandAvail = bandSize - pBand - blade;
      if (allowSubStrips && subBandAvail > EPS) {
        if (orientation === 'H') {
          strip.localCuts.push({
            id: `cs-${strips.length}-${strip.localCuts.length}`,
            x1: nextStart,
            y1: pBand + blade / 2,
            x2: nextStart + pAlong,
            y2: pBand + blade / 2,
            direction: 'H',
            level: 3,
          });
        } else {
          strip.localCuts.push({
            id: `cs-${strips.length}-${strip.localCuts.length}`,
            x1: pBand + blade / 2,
            y1: nextStart,
            x2: pBand + blade / 2,
            y2: nextStart + pAlong,
            direction: 'V',
            level: 3,
          });
        }

        // Sub-pack smaller pieces into this sub-slot (pAlong x subBandAvail)
        let subCursor = 0;
        while (remaining.length > 0) {
          const subStart = subCursor === 0 ? 0 : subCursor + blade;
          const subRem = pAlong - subStart;
          if (subRem <= EPS) break;
          let sIdx = -1;
          let sOpt: { w: number; h: number; rotated: boolean } | null = null;
          let sBest = -1;
          for (let k = 0; k < remaining.length; k++) {
            const q = remaining[k];
            const srw = orientation === 'H' ? subRem : subBandAvail;
            const srh = orientation === 'H' ? subBandAvail : subRem;
            for (const o of canFit(q, srw, srh)) {
              const sc = o.w * o.h;
              if (sc > sBest) {
                sBest = sc;
                sIdx = k;
                sOpt = o;
              }
            }
          }
          if (sIdx === -1 || !sOpt) break;
          const q = remaining.splice(sIdx, 1)[0];
          const qAlong = orientation === 'H' ? sOpt.w : sOpt.h;
          strip.placements.push({
            piece: q,
            lx: orientation === 'H' ? nextStart + subStart : pBand + blade,
            ly: orientation === 'H' ? pBand + blade : nextStart + subStart,
            w: sOpt.w,
            h: sOpt.h,
            rotated: sOpt.rotated,
          });
          if (subCursor > 0) {
            if (orientation === 'H') {
              strip.localCuts.push({
                id: `css-${strips.length}-${strip.localCuts.length}`,
                x1: nextStart + subCursor + blade / 2,
                y1: pBand + blade,
                x2: nextStart + subCursor + blade / 2,
                y2: bandSize,
                direction: 'V',
                level: 4,
              });
            } else {
              strip.localCuts.push({
                id: `css-${strips.length}-${strip.localCuts.length}`,
                x1: pBand + blade,
                y1: nextStart + subCursor + blade / 2,
                x2: bandSize,
                y2: nextStart + subCursor + blade / 2,
                direction: 'H',
                level: 4,
              });
            }
          }
          subCursor = subStart + qAlong;
        }

        const subTail = pAlong - (subCursor === 0 ? 0 : subCursor + blade);
        if (subTail > EPS) {
          strip.localRests.push(
            orientation === 'H'
              ? {
                  x: nextStart + (subCursor === 0 ? 0 : subCursor + blade),
                  y: pBand + blade,
                  w: subTail,
                  h: subBandAvail,
                  level: 3,
                }
              : {
                  x: pBand + blade,
                  y: nextStart + (subCursor === 0 ? 0 : subCursor + blade),
                  w: subBandAvail,
                  h: subTail,
                  level: 3,
                }
          );
        }
      } else if (subBandAvail > EPS) {
        strip.localRests.push(
          orientation === 'H'
            ? { x: nextStart, y: pBand + blade, w: pAlong, h: subBandAvail, level: 3 }
            : { x: pBand + blade, y: nextStart, w: subBandAvail, h: pAlong, level: 3 }
        );
      }

      alongCursor = nextStart + pAlong;
    }

    // End of strip offcut & cut line
    const stripEndRem = stripLen - alongCursor - blade;
    if (stripEndRem > EPS) {
      if (orientation === 'H') {
        strip.localCuts.push({
          id: `ce-${strips.length}`,
          x1: alongCursor + blade / 2,
          y1: 0,
          x2: alongCursor + blade / 2,
          y2: bandSize,
          direction: 'V',
          level: 2,
        });
        strip.localRests.push({
          x: alongCursor + blade,
          y: 0,
          w: stripEndRem,
          h: bandSize,
          level: 2,
        });
      } else {
        strip.localCuts.push({
          id: `ce-${strips.length}`,
          x1: 0,
          y1: alongCursor + blade / 2,
          x2: bandSize,
          y2: alongCursor + blade / 2,
          direction: 'H',
          level: 2,
        });
        strip.localRests.push({
          x: 0,
          y: alongCursor + blade,
          w: bandSize,
          h: stripEndRem,
          level: 2,
        });
      }
    }

    strips.push(strip);
    cursor += bandSize + blade;
  }

  // Apply StripesSorting to level-1 strips
  const sortedStrips = sortStrips(strips, stripesSorting);

  // Assemble absolute coordinates
  const placements: StripPlacement[] = [];
  const cuts: CutLineSegment[] = [];
  const freeRects: FreeRect[] = [];

  let offset = 0;
  for (let sIdx = 0; sIdx < sortedStrips.length; sIdx++) {
    const s = sortedStrips[sIdx];
    const ox = orientation === 'H' ? usableX : usableX + offset;
    const oy = orientation === 'H' ? usableY + offset : usableY;

    for (const pl of s.placements) {
      placements.push({
        piece: pl.piece,
        x: ox + pl.lx,
        y: oy + pl.ly,
        w: pl.w,
        h: pl.h,
        rotated: pl.rotated,
      });
    }
    for (const c of s.localCuts) {
      cuts.push({
        ...c,
        id: `s${sIdx}-${c.id}`,
        x1: ox + c.x1,
        y1: oy + c.y1,
        x2: ox + c.x2,
        y2: oy + c.y2,
      });
    }
    for (const r of s.localRests) {
      freeRects.push({
        ...r,
        x: ox + r.x,
        y: oy + r.y,
      });
    }

    const nextOff = offset + s.bandSize;
    // Primary Level-1 strip cut separating this strip from the next or from tail remnant
    if (nextOff + blade < maxSpan - EPS) {
      if (orientation === 'H') {
        cuts.push({
          id: `l1-${sIdx}`,
          x1: usableX,
          y1: usableY + nextOff + blade / 2,
          x2: usableX + usableW,
          y2: usableY + nextOff + blade / 2,
          direction: 'H',
          level: 1,
        });
      } else {
        cuts.push({
          id: `l1-${sIdx}`,
          x1: usableX + nextOff + blade / 2,
          y1: usableY,
          x2: usableX + nextOff + blade / 2,
          y2: usableY + usableH,
          direction: 'V',
          level: 1,
        });
      }
    }
    offset = nextOff + blade;
  }

  // Remaining full-span tail remnant of the sheet
  const tailRem = maxSpan - offset;
  if (tailRem > EPS) {
    if (orientation === 'H') {
      freeRects.push({ x: usableX, y: usableY + offset, w: usableW, h: tailRem, level: 1 });
    } else {
      freeRects.push({ x: usableX + offset, y: usableY, w: tailRem, h: usableH, level: 1 });
    }
  }

  const usedArea = placements.reduce((acc, p) => acc + p.w * p.h, 0);
  const maxRestArea = freeRects.reduce((m, r) => Math.max(m, r.w * r.h), 0);

  return {
    placements,
    cuts,
    freeRects,
    usedArea,
    maxRestArea,
    remaining,
    algorithmUsed:
      orientation === 'H'
        ? allowSubStrips
          ? 'LENGTH'
          : 'LITE_LENGTH'
        : allowSubStrips
          ? 'WIDTH'
          : 'LITE_WIDTH',
  };
}

function sortStrips<T extends { bandSize: number }>(
  strips: T[],
  mode: StripesSorting
): T[] {
  const byDesc = [...strips].sort((a, b) => b.bandSize - a.bandSize);
  switch (mode) {
    case 'BIG_TO_SMALL':
      return byDesc;
    case 'SMALL_TO_BIG':
      return [...byDesc].reverse();
    case 'BIG_INSIDE': {
      // Smallest at edges, largest in the middle
      const res: T[] = [];
      for (let i = 0; i < byDesc.length; i++) {
        if (i % 2 === 0) res.push(byDesc[i]);
        else res.unshift(byDesc[i]);
      }
      return res;
    }
    case 'SMALL_INSIDE': {
      const asc = [...byDesc].reverse();
      const res: T[] = [];
      for (let i = 0; i < asc.length; i++) {
        if (i % 2 === 0) res.push(asc[i]);
        else res.unshift(asc[i]);
      }
      return res;
    }
  }
}

/**
 * Recursive Guillotine Best-Area-Fit packer (used inside OPTIMAL alongside Strip packers
 * to guarantee tight packing AND huge contiguous usable remnants).
 */
function packSheetGuillotineBAF(
  pieces: PieceRequest[],
  usableX: number,
  usableY: number,
  usableW: number,
  usableH: number,
  blade: number,
  splitRule: 'SHORTER_LEFTOVER' | 'LONGER_LEFTOVER' | 'MAX_AREA'
): SingleSheetPack {
  const freeRects: FreeRect[] = [
    { x: usableX, y: usableY, w: usableW, h: usableH, level: 1 },
  ];
  const placements: StripPlacement[] = [];
  const cuts: CutLineSegment[] = [];
  const remaining: PieceRequest[] = [];

  for (const piece of pieces) {
    let bestRectIdx = -1;
    let bestOpt: { w: number; h: number; rotated: boolean } | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < freeRects.length; i++) {
      const fr = freeRects[i];
      for (const opt of canFit(piece, fr.w, fr.h)) {
        const leftoverArea = fr.w * fr.h - opt.w * opt.h;
        const shortSide = Math.min(fr.w - opt.w, fr.h - opt.h);
        const score = leftoverArea * 0.5 + shortSide * 1000;
        if (score < bestScore) {
          bestScore = score;
          bestRectIdx = i;
          bestOpt = opt;
        }
      }
    }

    if (bestRectIdx === -1 || !bestOpt) {
      remaining.push(piece);
      continue;
    }

    const fr = freeRects.splice(bestRectIdx, 1)[0];
    placements.push({
      piece,
      x: fr.x,
      y: fr.y,
      w: bestOpt.w,
      h: bestOpt.h,
      rotated: bestOpt.rotated,
    });

    const rightW = fr.w - bestOpt.w - blade;
    const bottomH = fr.h - bestOpt.h - blade;

    // Decide whether to cut Horizontally or Vertically first (Guillotine split)
    let splitHoriz = false;
    if (splitRule === 'SHORTER_LEFTOVER') {
      splitHoriz = rightW < bottomH;
    } else if (splitRule === 'LONGER_LEFTOVER') {
      splitHoriz = rightW >= bottomH;
    } else {
      // MAX_AREA: pick split that leaves the single largest rectangular remnant
      const horizMax = Math.max(
        Math.max(0, rightW) * bestOpt.h,
        fr.w * Math.max(0, bottomH)
      );
      const vertMax = Math.max(
        Math.max(0, rightW) * fr.h,
        bestOpt.w * Math.max(0, bottomH)
      );
      splitHoriz = horizMax >= vertMax;
    }

    if (splitHoriz) {
      // Horizontal cut across full fr.w at y = fr.y + bestOpt.h
      if (bottomH > EPS) {
        cuts.push({
          id: `gh-${cuts.length}`,
          x1: fr.x,
          y1: fr.y + bestOpt.h + blade / 2,
          x2: fr.x + fr.w,
          y2: fr.y + bestOpt.h + blade / 2,
          direction: 'H',
          level: fr.level,
        });
        freeRects.push({
          x: fr.x,
          y: fr.y + bestOpt.h + blade,
          w: fr.w,
          h: bottomH,
          level: fr.level + 1,
        });
      }
      if (rightW > EPS) {
        cuts.push({
          id: `gv-${cuts.length}`,
          x1: fr.x + bestOpt.w + blade / 2,
          y1: fr.y,
          x2: fr.x + bestOpt.w + blade / 2,
          y2: fr.y + bestOpt.h,
          direction: 'V',
          level: fr.level + 1,
        });
        freeRects.push({
          x: fr.x + bestOpt.w + blade,
          y: fr.y,
          w: rightW,
          h: bestOpt.h,
          level: fr.level + 1,
        });
      }
    } else {
      // Vertical cut across full fr.h at x = fr.x + bestOpt.w
      if (rightW > EPS) {
        cuts.push({
          id: `gv-${cuts.length}`,
          x1: fr.x + bestOpt.w + blade / 2,
          y1: fr.y,
          x2: fr.x + bestOpt.w + blade / 2,
          y2: fr.y + fr.h,
          direction: 'V',
          level: fr.level,
        });
        freeRects.push({
          x: fr.x + bestOpt.w + blade,
          y: fr.y,
          w: rightW,
          h: fr.h,
          level: fr.level + 1,
        });
      }
      if (bottomH > EPS) {
        cuts.push({
          id: `gh-${cuts.length}`,
          x1: fr.x,
          y1: fr.y + bestOpt.h + blade / 2,
          x2: fr.x + bestOpt.w,
          y2: fr.y + bestOpt.h + blade / 2,
          direction: 'H',
          level: fr.level + 1,
        });
        freeRects.push({
          x: fr.x,
          y: fr.y + bestOpt.h + blade,
          w: bestOpt.w,
          h: bottomH,
          level: fr.level + 1,
        });
      }
    }
  }

  const usedArea = placements.reduce((acc, p) => acc + p.w * p.h, 0);
  const maxRestArea = freeRects.reduce((m, r) => Math.max(m, r.w * r.h), 0);

  return {
    placements,
    cuts,
    freeRects,
    usedArea,
    maxRestArea,
    remaining,
    algorithmUsed: 'OPTIMAL',
  };
}

function packSingleSheetBest(
  pieces: PieceRequest[],
  usableX: number,
  usableY: number,
  usableW: number,
  usableH: number,
  blade: number,
  algorithm: CutAlgorithm,
  stripesSorting: StripesSorting
): SingleSheetPack {
  const sortAreaDesc = [...pieces].sort((a, b) => b.area - a.area || Math.max(b.cutLength, b.cutWidth) - Math.max(a.cutLength, a.cutWidth));
  const sortMaxSideDesc = [...pieces].sort((a, b) => Math.max(b.cutLength, b.cutWidth) - Math.max(a.cutLength, a.cutWidth) || b.area - a.area);
  const sortWidthDesc = [...pieces].sort((a, b) => b.cutWidth - a.cutWidth || b.cutLength - a.cutLength);
  const sortLengthDesc = [...pieces].sort((a, b) => b.cutLength - a.cutLength || b.cutWidth - a.cutWidth);

  if (algorithm === 'LENGTH') {
    return packSheetByStrips(sortWidthDesc, usableX, usableY, usableW, usableH, blade, 'H', true, stripesSorting);
  }
  if (algorithm === 'WIDTH') {
    return packSheetByStrips(sortLengthDesc, usableX, usableY, usableW, usableH, blade, 'V', true, stripesSorting);
  }
  if (algorithm === 'LITE_LENGTH') {
    return packSheetByStrips(sortWidthDesc, usableX, usableY, usableW, usableH, blade, 'H', false, stripesSorting);
  }
  if (algorithm === 'LITE_WIDTH') {
    return packSheetByStrips(sortLengthDesc, usableX, usableY, usableW, usableH, blade, 'V', false, stripesSorting);
  }

  // OPTIMAL: evaluate multiple guillotine strategies and choose the best score
  const candidates: SingleSheetPack[] = [
    packSheetByStrips(sortWidthDesc, usableX, usableY, usableW, usableH, blade, 'H', true, stripesSorting),
    packSheetByStrips(sortAreaDesc, usableX, usableY, usableW, usableH, blade, 'H', true, stripesSorting),
    packSheetByStrips(sortLengthDesc, usableX, usableY, usableW, usableH, blade, 'V', true, stripesSorting),
    packSheetByStrips(sortAreaDesc, usableX, usableY, usableW, usableH, blade, 'V', true, stripesSorting),
    packSheetGuillotineBAF(sortAreaDesc, usableX, usableY, usableW, usableH, blade, 'MAX_AREA'),
    packSheetGuillotineBAF(sortMaxSideDesc, usableX, usableY, usableW, usableH, blade, 'MAX_AREA'),
    packSheetGuillotineBAF(sortAreaDesc, usableX, usableY, usableW, usableH, blade, 'LONGER_LEFTOVER'),
    packSheetGuillotineBAF(sortMaxSideDesc, usableX, usableY, usableW, usableH, blade, 'SHORTER_LEFTOVER'),
  ];

  // Pick candidate maximizing usedArea (primary) and maxRestArea (secondary, like SketchCut's MaxRestSQ)
  candidates.sort((a, b) => {
    const areaDiff = b.usedArea - a.usedArea;
    if (Math.abs(areaDiff) > 500) return areaDiff;
    return b.maxRestArea - a.maxRestArea;
  });

  const best = candidates[0];
  return { ...best, algorithmUsed: 'OPTIMAL' };
}

/** Mirror coordinates according to user's StartCorner */
function applyStartCorner(
  sheetL: number,
  sheetW: number,
  corner: StartCorner,
  parts: PlacedPart[],
  cuts: CutLineSegment[],
  offcuts: OffcutRect[]
): void {
  const flipX = corner === 'RIGHT_TOP' || corner === 'RIGHT_BOTTOM';
  const flipY = corner === 'LEFT_BOTTOM' || corner === 'RIGHT_BOTTOM';
  if (!flipX && !flipY) return;

  for (const p of parts) {
    if (flipX) p.x = Math.round((sheetL - p.x - p.length) * 100) / 100;
    if (flipY) p.y = Math.round((sheetW - p.y - p.width) * 100) / 100;
  }
  for (const c of cuts) {
    if (flipX) {
      const nx1 = Math.round((sheetL - c.x2) * 100) / 100;
      const nx2 = Math.round((sheetL - c.x1) * 100) / 100;
      c.x1 = Math.min(nx1, nx2);
      c.x2 = Math.max(nx1, nx2);
    }
    if (flipY) {
      const ny1 = Math.round((sheetW - c.y2) * 100) / 100;
      const ny2 = Math.round((sheetW - c.y1) * 100) / 100;
      c.y1 = Math.min(ny1, ny2);
      c.y2 = Math.max(ny1, ny2);
    }
  }
  for (const o of offcuts) {
    if (flipX) o.x = Math.round((sheetL - o.x - o.length) * 100) / 100;
    if (flipY) o.y = Math.round((sheetW - o.y - o.width) * 100) / 100;
  }
}

function addMarginTrimCuts(
  sheetL: number,
  sheetW: number,
  margins: { l1: number; l2: number; w1: number; w2: number },
  cuts: CutLineSegment[]
): void {
  if (margins.l1 > EPS) {
    cuts.unshift({
      id: 'trim-l1',
      x1: 0,
      y1: margins.l1,
      x2: sheetL,
      y2: margins.l1,
      direction: 'H',
      level: 0,
      isTrim: true,
    });
  }
  if (margins.l2 > EPS) {
    cuts.unshift({
      id: 'trim-l2',
      x1: 0,
      y1: sheetW - margins.l2,
      x2: sheetL,
      y2: sheetW - margins.l2,
      direction: 'H',
      level: 0,
      isTrim: true,
    });
  }
  if (margins.w1 > EPS) {
    cuts.unshift({
      id: 'trim-w1',
      x1: margins.w1,
      y1: margins.l1,
      x2: margins.w1,
      y2: sheetW - margins.l2,
      direction: 'V',
      level: 0,
      isTrim: true,
    });
  }
  if (margins.w2 > EPS) {
    cuts.unshift({
      id: 'trim-w2',
      x1: sheetL - margins.w2,
      y1: margins.l1,
      x2: sheetL - margins.w2,
      y2: sheetW - margins.l2,
      direction: 'V',
      level: 0,
      isTrim: true,
    });
  }
}

function buildGroupKey(
  type: 'SHEET' | 'REMNANT',
  sheetL: number,
  sheetW: number,
  parts: PlacedPart[]
): string {
  const sig = [...parts]
    .sort((a, b) => a.x - b.x || a.y - b.y || a.partId - b.partId)
    .map(
      (p) =>
        `${p.partId}@${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.length)}x${Math.round(p.width)},${p.rotated ? 1 : 0}`
    )
    .join('|');
  return `${type}:${Math.round(sheetL)}x${Math.round(sheetW)}:${sig}`;
}

export function recomputeSheetMetrics(
  sheet: CutSheetResult,
  material: Material2D
): CutSheetResult {
  const totalAreaSqM = (sheet.length * sheet.width) / 1_000_000;
  const usedAreaSqM =
    sheet.parts.reduce((acc, p) => acc + p.length * p.width, 0) / 1_000_000;

  const offcuts = sheet.offcuts.map((o) => {
    const areaSqM = (o.length * o.width) / 1_000_000;
    const usable =
      Math.max(o.length, o.width) >= material.minOffcutLength - EPS &&
      Math.min(o.length, o.width) >= material.minOffcutWidth - EPS &&
      areaSqM >= material.minOffcutAreaSqM - 1e-6;
    return { ...o, areaSqM, usable };
  });

  const usableOffcutAreaSqM = offcuts
    .filter((o) => o.usable)
    .reduce((acc, o) => acc + o.areaSqM, 0);

  const wasteAreaSqM = Math.max(0, totalAreaSqM - usedAreaSqM - usableOffcutAreaSqM);
  const utilizationPct = totalAreaSqM > 0 ? (usedAreaSqM / totalAreaSqM) * 100 : 0;

  const totalCutLengthM =
    sheet.cuts.reduce(
      (acc, c) => acc + Math.hypot(c.x2 - c.x1, c.y2 - c.y1),
      0
    ) / 1000;

  const groupKey = buildGroupKey(sheet.type, sheet.length, sheet.width, sheet.parts);

  return {
    ...sheet,
    offcuts,
    totalAreaSqM,
    usedAreaSqM,
    usableOffcutAreaSqM,
    wasteAreaSqM,
    utilizationPct,
    totalCutLengthM,
    groupKey,
  };
}

export function computeMaterialStats(
  material: Material2D,
  sheets: CutSheetResult[],
  numberOfSets: number,
  unplacedParts: { partId: number; name: string; missingQty: number; reason: string }[]
): CutStatistics {
  const sets = Math.max(1, Math.floor(numberOfSets || 1));
  const fullSheets = sheets.filter((s) => s.type === 'SHEET');
  const remSheets = sheets.filter((s) => s.type === 'REMNANT');

  const sheetsAreaSqM = fullSheets.reduce((a, s) => a + s.totalAreaSqM, 0);
  const usedRemnantsAreaSqM = remSheets.reduce((a, s) => a + s.totalAreaSqM, 0);
  const totalStockAreaSqM = sheetsAreaSqM + usedRemnantsAreaSqM;

  let partsAreaSqM = 0;
  let partsCutAreaSqM = 0;
  let totalPartsPlaced = 0;

  // Edging & grooving accumulators
  const edgeMap = new Map<number, EdgingSummaryItem>();
  for (const et of material.edgingTypes) {
    edgeMap.set(et.id, {
      edgeTypeId: et.id,
      name: et.name,
      thickness: et.thickness,
      color: et.color,
      count: 0,
      netLengthM: 0,
      withOverhangLengthM: 0,
    });
  }
  const grooveMap = new Map<number, GroovingSummaryItem>();
  for (const gt of material.groovingTypes) {
    grooveMap.set(gt.id, {
      grooveTypeId: gt.id,
      name: gt.name,
      width: gt.width,
      depth: gt.depth,
      offset: gt.offset,
      color: gt.color,
      count: 0,
      totalLengthM: 0,
    });
  }

  const edgeTypeById = new Map(material.edgingTypes.map((e) => [e.id, e]));

  for (const s of sheets) {
    for (const p of s.parts) {
      totalPartsPlaced++;
      partsAreaSqM += (p.nominalLength * p.nominalWidth) / 1_000_000;
      partsCutAreaSqM += (p.cutLength * p.cutWidth) / 1_000_000;

      const sides: { edgeId: number; grooveId: number; lenMm: number }[] = [
        { edgeId: p.edging.l1, grooveId: p.grooving.l1, lenMm: p.nominalLength },
        { edgeId: p.edging.l2, grooveId: p.grooving.l2, lenMm: p.nominalLength },
        { edgeId: p.edging.w1, grooveId: p.grooving.w1, lenMm: p.nominalWidth },
        { edgeId: p.edging.w2, grooveId: p.grooving.w2, lenMm: p.nominalWidth },
      ];

      for (const sd of sides) {
        if (sd.edgeId && edgeMap.has(sd.edgeId)) {
          const item = edgeMap.get(sd.edgeId)!;
          const et = edgeTypeById.get(sd.edgeId)!;
          item.count += 1;
          item.netLengthM += sd.lenMm / 1000;
          const oh = et.overHang
            ? et.overHangValue * (et.overHangTwoEnds ? 2 : 1)
            : 0;
          item.withOverhangLengthM += (sd.lenMm + oh) / 1000;
        }
        if (sd.grooveId && grooveMap.has(sd.grooveId)) {
          const gItem = grooveMap.get(sd.grooveId)!;
          gItem.count += 1;
          gItem.totalLengthM += sd.lenMm / 1000;
        }
      }
    }
  }

  const totalPartsRequested = material.parts.reduce(
    (a, p) => a + Math.max(0, p.qty) * sets,
    0
  );

  let usableOffcutsAreaSqM = 0;
  let usableOffcutsCount = 0;
  let totalCutsCount = 0;
  let totalCutsLengthM = 0;

  for (const s of sheets) {
    for (const o of s.offcuts) {
      if (o.usable) {
        usableOffcutsAreaSqM += o.areaSqM;
        usableOffcutsCount++;
      }
    }
    totalCutsCount += s.cuts.length;
    totalCutsLengthM += s.totalCutLengthM;
  }

  const wasteAreaSqM = Math.max(0, totalStockAreaSqM - partsCutAreaSqM - usableOffcutsAreaSqM);
  const utilizationPct =
    totalStockAreaSqM > 0 ? (partsCutAreaSqM / totalStockAreaSqM) * 100 : 0;
  const wastePct =
    totalStockAreaSqM > 0 ? (wasteAreaSqM / totalStockAreaSqM) * 100 : 0;

  // Weight: area (m²) * thickness (m) * density (kg/m³)
  const estimatedWeightKg =
    totalStockAreaSqM * (material.thickness / 1000) * (material.density || 720);

  return {
    sheetsCount: fullSheets.length,
    usedRemnantsCount: remSheets.length,
    totalPartsRequested,
    totalPartsPlaced,
    unplacedParts,
    sheetsAreaSqM,
    usedRemnantsAreaSqM,
    totalStockAreaSqM,
    partsAreaSqM,
    partsCutAreaSqM,
    usableOffcutsAreaSqM,
    usableOffcutsCount,
    wasteAreaSqM,
    wastePct,
    utilizationPct,
    totalCutsCount,
    totalCutsLengthM,
    edgingSummary: Array.from(edgeMap.values()).filter((e) => e.count > 0),
    groovingSummary: Array.from(grooveMap.values()).filter((g) => g.count > 0),
    estimatedWeightKg,
  };
}

/**
 * Main 2D Cutting Optimizer entry point for a Material2D.
 */
export function optimizeMaterial2D(
  material: Material2D,
  numberOfSets = 1
): MaterialCutResult {
  const sets = Math.max(1, Math.floor(numberOfSets || 1));
  const blade = Math.max(0, material.blade || 0);
  const sheetMargins = resolveMargins(material.margins);
  const usableSheetW = Math.max(
    0,
    material.sheetLength - sheetMargins.w1 - sheetMargins.w2 - (material.sable ? Math.max(0, material.sableSize) : 0)
  );
  const usableSheetH = Math.max(0, material.sheetWidth - sheetMargins.l1 - sheetMargins.l2);

  // Expand parts by qty * sets
  let pending: PieceRequest[] = [];
  const unplacedMap = new Map<
    number,
    { partId: number; name: string; missingQty: number; reason: string }
  >();

  for (const part of material.parts) {
    if (part.qty <= 0 || part.length <= 0 || part.width <= 0) continue;
    const { cutLength, cutWidth } = getPartCutSize(part, material.edgingTypes);
    const totalQty = part.qty * sets;

    // Check if fits on standard sheet OR any remnant
    const fitsSheet =
      (cutLength <= usableSheetW + EPS && cutWidth <= usableSheetH + EPS) ||
      (part.allowRotate && cutWidth <= usableSheetW + EPS && cutLength <= usableSheetH + EPS);
    const fitsAnyRemnant = material.remnants.some((r) => {
      if (r.qty <= 0) return false;
      const rm = resolveMargins(r.margins);
      const rw = r.length - rm.w1 - rm.w2;
      const rh = r.width - rm.l1 - rm.l2;
      return (
        (cutLength <= rw + EPS && cutWidth <= rh + EPS) ||
        (part.allowRotate && cutWidth <= rw + EPS && cutLength <= rh + EPS)
      );
    });

    if (!fitsSheet && !fitsAnyRemnant) {
      unplacedMap.set(part.id, {
        partId: part.id,
        name: part.name || `#${part.id}`,
        missingQty: totalQty,
        reason: 'Maior que a área útil da chapa',
      });
      continue;
    }

    for (let i = 1; i <= totalQty; i++) {
      pending.push({
        uid: `p-${part.id}-${i}`,
        part,
        instanceIndex: i,
        cutLength,
        cutWidth,
        area: cutLength * cutWidth,
      });
    }
  }

  const sheets: CutSheetResult[] = [];

  const finalizePack = (
    pack: SingleSheetPack,
    type: 'SHEET' | 'REMNANT',
    panelL: number,
    panelW: number,
    marginsObj: PanelMargins,
    remnantId?: number
  ): CutSheetResult => {
    const m = resolveMargins(marginsObj);
    const placedParts: PlacedPart[] = pack.placements.map((pl) => ({
      uid: pl.piece.uid,
      partId: pl.piece.part.id,
      instanceIndex: pl.piece.instanceIndex,
      name: pl.piece.part.name || `#${pl.piece.part.id}`,
      barcode: pl.piece.part.barcode,
      x: Math.round(pl.x * 100) / 100,
      y: Math.round(pl.y * 100) / 100,
      length: Math.round(pl.w * 100) / 100,
      width: Math.round(pl.h * 100) / 100,
      nominalLength: pl.piece.part.length,
      nominalWidth: pl.piece.part.width,
      cutLength: pl.piece.cutLength,
      cutWidth: pl.piece.cutWidth,
      rotated: pl.rotated,
      allowRotate: pl.piece.part.allowRotate,
      color: pl.piece.part.color,
      edging: { ...pl.piece.part.edging },
      grooving: { ...pl.piece.part.grooving },
      cutDone: false,
    }));

    const cuts = [...pack.cuts];
    addMarginTrimCuts(panelL, panelW, m, cuts);

    const offcuts: OffcutRect[] = pack.freeRects
      .filter((r) => r.w > 2 && r.h > 2)
      .map((r, idx) => ({
        id: `off-${sheets.length + 1}-${idx + 1}`,
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        length: Math.round(r.w * 100) / 100,
        width: Math.round(r.h * 100) / 100,
        areaSqM: (r.w * r.h) / 1_000_000,
        usable: false,
      }));

    applyStartCorner(panelL, panelW, material.startCorner, placedParts, cuts, offcuts);

    const raw: CutSheetResult = {
      id: `${type.toLowerCase()}-${sheets.length + 1}`,
      index: sheets.length + 1,
      type,
      remnantId,
      length: panelL,
      width: panelW,
      margins: { ...marginsObj },
      algorithmUsed: pack.algorithmUsed,
      parts: placedParts,
      cuts,
      offcuts,
      usedAreaSqM: 0,
      totalAreaSqM: 0,
      usableOffcutAreaSqM: 0,
      wasteAreaSqM: 0,
      utilizationPct: 0,
      totalCutLengthM: 0,
      groupKey: '',
    };

    return recomputeSheetMetrics(raw, material);
  };

  // Phase 1: Use stock remnants first if snipsCutFirst
  if (material.snipsCutFirst && material.remnants.length > 0 && pending.length > 0) {
    // Sort remnants smallest-first (or best-fit) to consume small scraps cleanly
    const expandedRemnants: { remnant: typeof material.remnants[number]; area: number }[] = [];
    for (const r of material.remnants) {
      if (r.qty <= 0 || r.length <= 0 || r.width <= 0) continue;
      for (let q = 0; q < r.qty; q++) {
        expandedRemnants.push({ remnant: r, area: r.length * r.width });
      }
    }
    expandedRemnants.sort((a, b) => a.area - b.area);

    for (const { remnant } of expandedRemnants) {
      if (pending.length === 0) break;
      const rm = resolveMargins(remnant.margins);
      const rw = remnant.length - rm.w1 - rm.w2;
      const rh = remnant.width - rm.l1 - rm.l2;
      if (rw <= EPS || rh <= EPS) continue;

      const pack = packSingleSheetBest(
        pending,
        rm.w1,
        rm.l1,
        rw,
        rh,
        blade,
        material.algorithm,
        material.stripesSorting
      );

      if (pack.placements.length > 0) {
        sheets.push(finalizePack(pack, 'REMNANT', remnant.length, remnant.width, remnant.margins, remnant.id));
        pending = pack.remaining;
      }
    }
  }

  // Phase 2: Pack remaining pieces into full sheets
  let safety = 0;
  while (pending.length > 0 && safety++ < 250) {
    if (usableSheetW <= EPS || usableSheetH <= EPS) break;
    const pack = packSingleSheetBest(
      pending,
      sheetMargins.w1,
      sheetMargins.l1,
      usableSheetW,
      usableSheetH,
      blade,
      material.algorithm,
      material.stripesSorting
    );

    if (pack.placements.length === 0) {
      // Nothing more fits on a full sheet
      for (const rem of pending) {
        const cur = unplacedMap.get(rem.part.id);
        if (cur) cur.missingQty++;
        else {
          unplacedMap.set(rem.part.id, {
            partId: rem.part.id,
            name: rem.part.name || `#${rem.part.id}`,
            missingQty: 1,
            reason: 'Não coube na chapa',
          });
        }
      }
      break;
    }

    sheets.push(finalizePack(pack, 'SHEET', material.sheetLength, material.sheetWidth, material.margins));
    pending = pack.remaining;
  }

  const stats = computeMaterialStats(
    material,
    sheets,
    sets,
    Array.from(unplacedMap.values())
  );

  return {
    materialId: material.id,
    computedAt: Date.now(),
    sheets,
    stats,
  };
}

/**
 * Interactive Editor helper: check if moving/rotating a placed part collides with margins or sibling parts
 * (respecting saw kerf clearance!). Mirrors Cut_Analizer.Crossing_Check.
 */
export function checkPartCollision(
  sheet: CutSheetResult,
  candidateUid: string,
  x: number,
  y: number,
  length: number,
  width: number,
  blade: number
): { valid: boolean; reason?: string } {
  const m = resolveMargins(sheet.margins);
  if (
    x < m.w1 - EPS ||
    y < m.l1 - EPS ||
    x + length > sheet.length - m.w2 + EPS ||
    y + width > sheet.width - m.l2 + EPS
  ) {
    return { valid: false, reason: 'Fora das margens úteis da chapa' };
  }

  const kerf = Math.max(0, blade - 0.05);
  for (const other of sheet.parts) {
    if (other.uid === candidateUid) continue;
    const overlapX = x < other.x + other.length + kerf && x + length + kerf > other.x;
    const overlapY = y < other.y + other.width + kerf && y + width + kerf > other.y;
    if (overlapX && overlapY) {
      return { valid: false, reason: `Sobreposição com peça #${other.partId} (${other.name})` };
    }
  }
  return { valid: true };
}

/**
 * Snap a dragged part to nearby part edges (with kerf offset) or sheet margins for crisp CAD editing.
 */
export function snapPartPosition(
  sheet: CutSheetResult,
  candidateUid: string,
  rawX: number,
  rawY: number,
  length: number,
  width: number,
  blade: number,
  thresholdMm = 18
): { x: number; y: number } {
  const m = resolveMargins(sheet.margins);
  const xTargets = [m.w1, sheet.length - m.w2 - length];
  const yTargets = [m.l1, sheet.width - m.l2 - width];

  for (const other of sheet.parts) {
    if (other.uid === candidateUid) continue;
    xTargets.push(
      other.x,
      other.x + other.length + blade,
      other.x - length - blade,
      other.x + other.length - length
    );
    yTargets.push(
      other.y,
      other.y + other.width + blade,
      other.y - width - blade,
      other.y + other.width - width
    );
  }

  let bestX = rawX;
  let bestDx = thresholdMm;
  for (const tx of xTargets) {
    const dx = Math.abs(rawX - tx);
    if (dx < bestDx) {
      bestDx = dx;
      bestX = tx;
    }
  }

  let bestY = rawY;
  let bestDy = thresholdMm;
  for (const ty of yTargets) {
    const dy = Math.abs(rawY - ty);
    if (dy < bestDy) {
      bestDy = dy;
      bestY = ty;
    }
  }

  // Clamp inside margins
  bestX = Math.max(m.w1, Math.min(sheet.length - m.w2 - length, bestX));
  bestY = Math.max(m.l1, Math.min(sheet.width - m.l2 - width, bestY));

  return {
    x: Math.round(bestX * 10) / 10,
    y: Math.round(bestY * 10) / 10,
  };
}
