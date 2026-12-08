import type { DimensionUnit, EdgeType, Part2D, PanelMargins } from '../types/models';

const MM_PER_INCH = 25.4;

/** Parse string input in the user's current unit into internal millimeters */
export function parseDimensionToMm(input: string | number, unit: DimensionUnit): number {
  if (typeof input === 'number') {
    return toMm(input, unit);
  }
  const s = input.trim().replace(',', '.');
  if (!s) return 0;

  if (unit === 'IN_FRAC') {
    // Support formats like "24 3/8", "3/16", "24.5"
    const mixed = s.match(/^(\d+(?:\.\d+)?)\s+(\d+)\/(\d+)$/);
    if (mixed) {
      const whole = parseFloat(mixed[1]);
      const num = parseFloat(mixed[2]);
      const den = parseFloat(mixed[3]);
      if (den !== 0) return (whole + num / den) * MM_PER_INCH;
    }
    const frac = s.match(/^(\d+)\/(\d+)$/);
    if (frac) {
      const num = parseFloat(frac[1]);
      const den = parseFloat(frac[2]);
      if (den !== 0) return (num / den) * MM_PER_INCH;
    }
    const val = parseFloat(s);
    return Number.isFinite(val) ? val * MM_PER_INCH : 0;
  }

  const val = parseFloat(s);
  if (!Number.isFinite(val)) return 0;
  return toMm(val, unit);
}

export function toMm(value: number, unit: DimensionUnit): number {
  switch (unit) {
    case 'MM':
      return value;
    case 'CM':
      return value * 10;
    case 'IN_DEC':
    case 'IN_FRAC':
      return value * MM_PER_INCH;
  }
}

export function fromMm(mm: number, unit: DimensionUnit): number {
  switch (unit) {
    case 'MM':
      return mm;
    case 'CM':
      return mm / 10;
    case 'IN_DEC':
    case 'IN_FRAC':
      return mm / MM_PER_INCH;
  }
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/** Format millimeter dimension in the active display unit */
export function formatDim(mm: number, unit: DimensionUnit, withUnit = false): string {
  let formatted = '';
  switch (unit) {
    case 'MM': {
      const rounded = Math.round(mm * 10) / 10;
      formatted = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
      break;
    }
    case 'CM': {
      const cm = Math.round((mm / 10) * 100) / 100;
      formatted = Number.isInteger(cm) ? String(cm) : cm.toFixed(2).replace(/0$/, '');
      break;
    }
    case 'IN_DEC': {
      const inches = mm / MM_PER_INCH;
      formatted = (Math.round(inches * 1000) / 1000).toString();
      break;
    }
    case 'IN_FRAC': {
      const inches = mm / MM_PER_INCH;
      const whole = Math.floor(inches + 1e-6);
      const frac = inches - whole;
      const denom = 16;
      const num = Math.round(frac * denom);
      if (num === 0) {
        formatted = String(whole);
      } else if (num === denom) {
        formatted = String(whole + 1);
      } else {
        const g = gcd(num, denom);
        const fStr = `${num / g}/${denom / g}`;
        formatted = whole > 0 ? `${whole} ${fStr}` : fStr;
      }
      break;
    }
  }
  return withUnit ? `${formatted} ${unitLabel(unit)}` : formatted;
}

export function unitLabel(unit: DimensionUnit): string {
  switch (unit) {
    case 'MM':
      return 'mm';
    case 'CM':
      return 'cm';
    case 'IN_DEC':
    case 'IN_FRAC':
      return 'in';
  }
}

export function formatArea(areaSqM: number, unit: DimensionUnit): string {
  if (unit === 'IN_DEC' || unit === 'IN_FRAC') {
    const sqFt = areaSqM * 10.7639104;
    return `${sqFt.toFixed(2)} ft²`;
  }
  return `${areaSqM.toFixed(2)} m²`;
}

export function formatLinearLength(meters: number, unit: DimensionUnit): string {
  if (unit === 'IN_DEC' || unit === 'IN_FRAC') {
    const feet = meters * 3.2808399;
    return `${feet.toFixed(2)} ft`;
  }
  return `${meters.toFixed(2)} m`;
}

/** Resolve actual effective panel margins in mm */
export function resolveMargins(m: PanelMargins): {
  l1: number;
  l2: number;
  w1: number;
  w2: number;
} {
  if (m.allTheSame) {
    const v = Math.max(0, m.margin || 0);
    return { l1: v, l2: v, w1: v, w2: v };
  }
  return {
    l1: Math.max(0, m.l1 || 0),
    l2: Math.max(0, m.l2 || 0),
    w1: Math.max(0, m.w1 || 0),
    w2: Math.max(0, m.w2 || 0),
  };
}

/**
 * Compute actual saw cut dimensions for a part taking edging thickness / pre-milling into account.
 * Mirrors SketchCut.Core Part.GetSize_withProcessing_U:
 * - Edging on W1/W2 reduces Length (since W1/W2 are the short ends perpendicular to Length)
 * - Edging on L1/L2 reduces Width (since L1/L2 are the long edges perpendicular to Width)
 */
export function getPartCutSize(
  part: Part2D,
  edgingTypes: EdgeType[]
): { cutLength: number; cutWidth: number } {
  const byId = new Map(edgingTypes.map((e) => [e.id, e]));

  const deltaForEdge = (edgeId: number): number => {
    if (!edgeId) return 0;
    const et = byId.get(edgeId);
    if (!et) return 0;
    if (et.preMilling) {
      // Pre-milling deducts edge thickness and adds pre-milling allowance
      return -et.thickness + et.preMillingValue;
    }
    return 0;
  };

  // W1 and W2 edges sit on the left/right ends, affecting Length
  const cutLength = Math.max(
    1,
    Math.round((part.length + deltaForEdge(part.edging.w1) + deltaForEdge(part.edging.w2)) * 10) / 10
  );
  // L1 and L2 edges sit on the top/bottom sides, affecting Width
  const cutWidth = Math.max(
    1,
    Math.round((part.width + deltaForEdge(part.edging.l1) + deltaForEdge(part.edging.l2)) * 10) / 10
  );

  return { cutLength, cutWidth };
}
