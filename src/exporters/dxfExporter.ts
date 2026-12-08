import type {
  CutSheetResult,
  DxfOptions,
  Material2D,
} from '../types/models';

function dxfLine(
  layer: string,
  colorIndex: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  return [
    '0',
    'LINE',
    '8',
    layer,
    '62',
    String(colorIndex),
    '10',
    x1.toFixed(3),
    '20',
    y1.toFixed(3),
    '30',
    '0.0',
    '11',
    x2.toFixed(3),
    '21',
    y2.toFixed(3),
    '31',
    '0.0',
  ].join('\n');
}

function dxfRect(
  layer: string,
  colorIndex: number,
  x: number,
  y: number,
  w: number,
  h: number
): string {
  return [
    '0',
    'LWPOLYLINE',
    '8',
    layer,
    '62',
    String(colorIndex),
    '90',
    '4',
    '70',
    '1',
    '10',
    x.toFixed(3),
    '20',
    y.toFixed(3),
    '10',
    (x + w).toFixed(3),
    '20',
    y.toFixed(3),
    '10',
    (x + w).toFixed(3),
    '20',
    (y + h).toFixed(3),
    '10',
    x.toFixed(3),
    '20',
    (y + h).toFixed(3),
  ].join('\n');
}

function dxfText(
  layer: string,
  colorIndex: number,
  x: number,
  y: number,
  height: number,
  text: string
): string {
  const safe = text.replace(/[\r\n]+/g, ' ');
  return [
    '0',
    'TEXT',
    '8',
    layer,
    '62',
    String(colorIndex),
    '10',
    x.toFixed(3),
    '20',
    y.toFixed(3),
    '30',
    '0.0',
    '40',
    height.toFixed(2),
    '1',
    safe,
  ].join('\n');
}

/**
 * Generate AutoCAD DXF (AC1015 / R2000 compatible) for one or all sheets in a MaterialCutResult.
 * Mirrors SketchCut DXF_Writer with layers CONTOUR, PARTS, CUTS, RESTS, GROOVES, TEXTS.
 */
export function generateDxf(
  sheets: CutSheetResult[],
  material: Material2D,
  options: DxfOptions
): string {
  const entities: string[] = [];
  const grooveById = new Map(material.groovingTypes.map((g) => [g.id, g]));

  // Stack multiple sheets cleanly along Y with 200mm gap
  let yOffset = 0;
  const GAP = 200;

  for (const sheet of sheets) {
    const flipX = options.startPoint === 'RIGHT_TOP' || options.startPoint === 'RIGHT_BOTTOM';
    // In CAD DXF, +Y is UP; flip top-origin layouts so they match visual orientation
    const flipY = options.startPoint === 'LEFT_TOP' || options.startPoint === 'RIGHT_TOP';

    const tx = (x: number) => (flipX ? sheet.length - x : x);
    const ty = (y: number) => yOffset + (flipY ? sheet.width - y : y);

    const mapRect = (x: number, y: number, w: number, h: number) => {
      const rx1 = tx(x);
      const rx2 = tx(x + w);
      const ry1 = ty(y);
      const ry2 = ty(y + h);
      return {
        x: Math.min(rx1, rx2),
        y: Math.min(ry1, ry2),
        w: Math.abs(rx2 - rx1),
        h: Math.abs(ry2 - ry1),
      };
    };

    // 1. Sheet Contour
    if (options.contour) {
      const r = mapRect(0, 0, sheet.length, sheet.width);
      entities.push(dxfRect('CONTOUR', options.colored ? 7 : 7, r.x, r.y, r.w, r.h));
      if (options.texts) {
        entities.push(
          dxfText(
            'TEXTS',
            options.colored ? 4 : 7,
            r.x + 15,
            r.y + r.h + 25,
            32,
            `${sheet.type === 'REMNANT' ? 'RETALHO' : 'CHAPA'} #${sheet.index} (${sheet.length}x${sheet.width}mm) - ${material.name}`
          )
        );
      }
    }

    // 2. Parts & Grooves
    if (options.parts) {
      for (const p of sheet.parts) {
        const r = mapRect(p.x, p.y, p.length, p.width);
        entities.push(dxfRect('PARTS', options.colored ? 5 : 7, r.x, r.y, r.w, r.h));

        if (options.texts) {
          const fontH = Math.max(12, Math.min(28, Math.min(r.w, r.h) * 0.14));
          entities.push(
            dxfText(
              'TEXTS',
              options.colored ? 4 : 7,
              r.x + 8,
              r.y + r.h / 2,
              fontH,
              `#${p.partId} ${p.name} (${p.cutLength}x${p.cutWidth}${p.rotated ? ' R' : ''})`
            )
          );
        }

        // Grooves on part sides (accounting for rotation)
        if (options.grooves) {
          const sides = p.rotated
            ? { top: p.grooving.w1, bottom: p.grooving.w2, left: p.grooving.l2, right: p.grooving.l1 }
            : { top: p.grooving.l1, bottom: p.grooving.l2, left: p.grooving.w1, right: p.grooving.w2 };

          const drawGroove = (gid: number, gx1: number, gy1: number, gx2: number, gy2: number) => {
            if (!gid) return;
            entities.push(
              dxfLine('GROOVES', options.colored ? 2 : 7, tx(gx1), ty(gy1), tx(gx2), ty(gy2))
            );
          };

          if (sides.top) {
            const g = grooveById.get(sides.top);
            const off = g?.offset ?? 15;
            drawGroove(sides.top, p.x, p.y + off, p.x + p.length, p.y + off);
          }
          if (sides.bottom) {
            const g = grooveById.get(sides.bottom);
            const off = g?.offset ?? 15;
            drawGroove(sides.bottom, p.x, p.y + p.width - off, p.x + p.length, p.y + p.width - off);
          }
          if (sides.left) {
            const g = grooveById.get(sides.left);
            const off = g?.offset ?? 15;
            drawGroove(sides.left, p.x + off, p.y, p.x + off, p.y + p.width);
          }
          if (sides.right) {
            const g = grooveById.get(sides.right);
            const off = g?.offset ?? 15;
            drawGroove(sides.right, p.x + p.length - off, p.y, p.x + p.length - off, p.y + p.width);
          }
        }
      }
    }

    // 3. Saw Cut Lines (with optional nearest-neighbor optimization)
    if (options.cuts) {
      let cuts = [...sheet.cuts];
      if (options.optimizeCuts && cuts.length > 1) {
        // Deduplicate & order by level then nearest neighbor
        const seen = new Set<string>();
        cuts = cuts.filter((c) => {
          const k = `${Math.round(c.x1)},${Math.round(c.y1)}-${Math.round(c.x2)},${Math.round(c.y2)}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const ordered: typeof cuts = [];
        const pool = [...cuts].sort((a, b) => a.level - b.level);
        let curX = 0;
        let curY = 0;
        while (pool.length > 0) {
          let bestIdx = 0;
          let bestD = Infinity;
          for (let i = 0; i < pool.length; i++) {
            const c = pool[i];
            const d = Math.hypot(c.x1 - curX, c.y1 - curY) + c.level * 500;
            if (d < bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          const pick = pool.splice(bestIdx, 1)[0];
          ordered.push(pick);
          curX = pick.x2;
          curY = pick.y2;
        }
        cuts = ordered;
      }

      for (const c of cuts) {
        entities.push(
          dxfLine('CUTS', options.colored ? 1 : 7, tx(c.x1), ty(c.y1), tx(c.x2), ty(c.y2))
        );
      }
    }

    // 4. Usable Offcuts / Rests
    if (options.rests) {
      for (const o of sheet.offcuts) {
        if (!o.usable) continue;
        const r = mapRect(o.x, o.y, o.length, o.width);
        entities.push(dxfRect('RESTS', options.colored ? 3 : 7, r.x, r.y, r.w, r.h));
        if (options.texts) {
          entities.push(
            dxfText(
              'TEXTS',
              options.colored ? 3 : 7,
              r.x + 10,
              r.y + r.h / 2,
              18,
              `SOBRA ${Math.round(o.length)}x${Math.round(o.width)}`
            )
          );
        }
      }
    }

    yOffset += sheet.width + GAP;
  }

  return [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '9',
    '$INSUNITS',
    '70',
    '4', // millimeters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    '6',
    ...['CONTOUR', 'PARTS', 'CUTS', 'RESTS', 'GROOVES', 'TEXTS'].flatMap((name, i) => [
      '0',
      'LAYER',
      '2',
      name,
      '70',
      '0',
      '62',
      String([7, 5, 1, 3, 2, 4][i]),
      '6',
      'CONTINUOUS',
    ]),
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
    '',
  ].join('\n');
}
