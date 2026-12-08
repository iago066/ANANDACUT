import React, { useRef, useState } from 'react';
import type {
  CutSheetResult,
  DimensionUnit,
  EdgeType,
  GrooveType,
  LayoutColorMode,
  PlacedPart,
} from '../types/models';
import { formatDim, resolveMargins } from '../utils/units';
import { checkPartCollision, snapPartPosition } from '../engine/cutter2d';
import { ZoomIn, ZoomOut, Maximize2, Check } from 'lucide-react';

interface SheetCanvasProps {
  sheet: CutSheetResult;
  unit: DimensionUnit;
  colorMode: LayoutColorMode;
  blade: number;
  edgingTypes: EdgeType[];
  groovingTypes: GrooveType[];
  mode?: 'view' | 'editor' | 'cutting';
  showCuts?: boolean;
  showRests?: boolean;
  showEdging?: boolean;
  showGrooves?: boolean;
  selectedPartUid?: string | null;
  onSelectPart?: (uid: string | null) => void;
  onMovePart?: (uid: string, x: number, y: number) => void;
  onTogglePartCut?: (uid: string) => void;
}

export const SheetCanvas: React.FC<SheetCanvasProps> = ({
  sheet,
  unit,
  colorMode,
  blade,
  edgingTypes,
  groovingTypes,
  mode = 'view',
  showCuts = true,
  showRests = true,
  showEdging = true,
  showGrooves = true,
  selectedPartUid = null,
  onSelectPart,
  onMovePart,
  onTogglePartCut,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [hoveredPart, setHoveredPart] = useState<PlacedPart | null>(null);
  const [dragState, setDragState] = useState<{
    uid: string;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    curX: number;
    curY: number;
    moved: boolean;
    valid: boolean;
    reason?: string;
  } | null>(null);

  const edgeById = new Map(edgingTypes.map((e) => [e.id, e]));
  const grooveById = new Map(groovingTypes.map((g) => [g.id, g]));
  const m = resolveMargins(sheet.margins);

  const pad = Math.max(sheet.length, sheet.width) * 0.065;
  const vbW = sheet.length + pad * 2;
  const vbH = sheet.width + pad * 2;

  const clientToSheetCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x - pad, y: local.y - pad };
  };

  const handlePointerDownPart = (e: React.PointerEvent, part: PlacedPart) => {
    e.stopPropagation();
    if (mode === 'cutting') {
      onTogglePartCut?.(part.uid);
      return;
    }
    onSelectPart?.(part.uid);
    if (mode === 'editor') {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      const pos = clientToSheetCoords(e.clientX, e.clientY);
      setDragState({
        uid: part.uid,
        startX: part.x,
        startY: part.y,
        offsetX: pos.x - part.x,
        offsetY: pos.y - part.y,
        curX: part.x,
        curY: part.y,
        moved: false,
        valid: true,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragState || mode !== 'editor') return;
    const part = sheet.parts.find((p) => p.uid === dragState.uid);
    if (!part) return;
    const pos = clientToSheetCoords(e.clientX, e.clientY);
    const snapped = snapPartPosition(
      sheet,
      part.uid,
      pos.x - dragState.offsetX,
      pos.y - dragState.offsetY,
      part.length,
      part.width,
      blade,
      Math.max(15, sheet.length * 0.008)
    );
    const check = checkPartCollision(
      sheet,
      part.uid,
      snapped.x,
      snapped.y,
      part.length,
      part.width,
      blade
    );
    const moved =
      dragState.moved ||
      Math.hypot(snapped.x - dragState.startX, snapped.y - dragState.startY) > 0.5;
    setDragState({
      ...dragState,
      curX: snapped.x,
      curY: snapped.y,
      moved,
      valid: check.valid,
      reason: check.reason,
    });
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    if (dragState.moved && dragState.valid) {
      onMovePart?.(dragState.uid, dragState.curX, dragState.curY);
    }
    setDragState(null);
  };

  const getPartFill = (p: PlacedPart) => {
    if (mode === 'cutting' && p.cutDone) return '#15803d';
    if (colorMode === 'WHITE') return '#ffffff';
    if (colorMode === 'GRAYSCALE') return '#cbd5e1';
    return p.color;
  };

  const getPartFillOpacity = (p: PlacedPart) => {
    if (mode === 'cutting' && p.cutDone) return 0.72;
    if (colorMode === 'WHITE' || colorMode === 'GRAYSCALE') return 0.96;
    return 0.28;
  };

  const textColor =
    colorMode === 'WHITE' || colorMode === 'GRAYSCALE' ? '#0f172a' : '#f8fafc';

  const baseFontSize = Math.max(24, Math.min(48, Math.min(sheet.length, sheet.width) * 0.025));

  return (
    <div className="relative flex flex-col w-full h-full bg-slate-950 rounded-xl border border-slate-800 overflow-hidden cad-grid">
      {/* Floating toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900/90 border-b border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-300">
          <span className="font-semibold text-amber-400">
            {sheet.type === 'REMNANT' ? `Retalho #${sheet.index}` : `Chapa #${sheet.index}`}
          </span>
          <span>
            {formatDim(sheet.length, unit)} × {formatDim(sheet.width, unit, true)}
          </span>
          <span className="text-emerald-400 font-medium">
            {sheet.utilizationPct.toFixed(1)}%
          </span>
          <span className="hidden sm:inline text-slate-400">{sheet.parts.length} peças</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))}
            className="p-2 sm:p-1.5 rounded hover:bg-slate-800 text-slate-300"
            title="Diminuir Zoom"
          >
            <ZoomOut className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
          <span className="w-10 text-center text-slate-300 font-mono text-[11px]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.8, Math.round((z + 0.15) * 100) / 100))}
            className="p-2 sm:p-1.5 rounded hover:bg-slate-800 text-slate-300"
            title="Aumentar Zoom"
          >
            <ZoomIn className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-2 sm:p-1.5 rounded hover:bg-slate-800 text-slate-300"
            title="Ajustar à tela"
          >
            <Maximize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>
      </div>

      {/* SVG Viewport */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-2 sm:p-3 min-h-[260px] sm:min-h-[340px]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${vbW} ${vbH}`}
          style={{
            width: `${zoom * 100}%`,
            maxHeight: zoom <= 1 ? '62vh' : 'none',
            touchAction: mode === 'editor' ? 'none' : 'auto',
          }}
          className="select-none"
          onClick={() => onSelectPart?.(null)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <defs>
            <pattern
              id="waste-hatch"
              width="26"
              height="26"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="26" stroke="#475569" strokeWidth="3" strokeOpacity="0.32" />
            </pattern>
            <pattern
              id="usable-hatch"
              width="30"
              height="30"
              patternTransform="rotate(-45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="30" stroke="#10b981" strokeWidth="3" strokeOpacity="0.35" />
            </pattern>
          </defs>

          <g transform={`translate(${pad}, ${pad})`}>
            {/* Sheet Base */}
            <rect
              x={0}
              y={0}
              width={sheet.length}
              height={sheet.width}
              fill={colorMode === 'WHITE' ? '#f8fafc' : '#0f172a'}
              stroke="#94a3b8"
              strokeWidth={Math.max(4, sheet.length * 0.0022)}
            />

            {/* Usable area (inside trim margins) */}
            {(m.l1 > 0 || m.l2 > 0 || m.w1 > 0 || m.w2 > 0) && (
              <rect
                x={m.w1}
                y={m.l1}
                width={Math.max(0, sheet.length - m.w1 - m.w2)}
                height={Math.max(0, sheet.width - m.l1 - m.l2)}
                fill="none"
                stroke="#f59e0b"
                strokeDasharray="16 10"
                strokeWidth={Math.max(2.5, sheet.length * 0.0012)}
                strokeOpacity={0.7}
              />
            )}

            {/* Outer Sheet Dimensions */}
            <text
              x={sheet.length / 2}
              y={-pad * 0.35}
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize={baseFontSize * 1.05}
              fontWeight={600}
            >
              {formatDim(sheet.length, unit, true)}
            </text>
            <text
              x={-pad * 0.38}
              y={sheet.width / 2}
              textAnchor="middle"
              fill="#cbd5e1"
              fontSize={baseFontSize * 1.05}
              fontWeight={600}
              transform={`rotate(-90, ${-pad * 0.38}, ${sheet.width / 2})`}
            >
              {formatDim(sheet.width, unit, true)}
            </text>

            {/* Offcuts / Remnants */}
            {showRests &&
              sheet.offcuts.map((o) => {
                const fontSz = Math.max(
                  18,
                  Math.min(baseFontSize * 0.85, Math.min(o.length, o.width) * 0.22)
                );
                return (
                  <g key={o.id}>
                    <rect
                      x={o.x}
                      y={o.y}
                      width={o.length}
                      height={o.width}
                      fill={o.usable ? 'url(#usable-hatch)' : 'url(#waste-hatch)'}
                      stroke={o.usable ? '#10b981' : '#475569'}
                      strokeWidth={Math.max(2, sheet.length * 0.001)}
                      strokeDasharray={o.usable ? '12 6' : undefined}
                    />
                    {o.length > 90 && o.width > 55 && (
                      <text
                        x={o.x + o.length / 2}
                        y={o.y + o.width / 2 + fontSz * 0.35}
                        textAnchor="middle"
                        fill={o.usable ? '#34d399' : '#64748b'}
                        fontSize={fontSz}
                        fontWeight={o.usable ? 600 : 400}
                      >
                        {formatDim(o.length, unit)}×{formatDim(o.width, unit)}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Saw Cut Lines */}
            {showCuts &&
              sheet.cuts.map((c) => (
                <line
                  key={c.id}
                  x1={c.x1}
                  y1={c.y1}
                  x2={c.x2}
                  y2={c.y2}
                  stroke={c.isTrim ? '#f59e0b' : c.level === 1 ? '#ef4444' : '#fb7185'}
                  strokeWidth={Math.max(2, blade * 0.6)}
                  strokeOpacity={c.isTrim ? 0.55 : 0.72}
                  strokeDasharray={c.level > 1 ? '10 6' : undefined}
                />
              ))}

            {/* Placed Parts */}
            {sheet.parts.map((p) => {
              const isDragging = dragState?.uid === p.uid;
              const px = isDragging ? dragState.curX : p.x;
              const py = isDragging ? dragState.curY : p.y;
              const isSelected = selectedPartUid === p.uid;

              const sidesEdge = p.rotated
                ? { top: p.edging.w1, bottom: p.edging.w2, left: p.edging.l2, right: p.edging.l1 }
                : { top: p.edging.l1, bottom: p.edging.l2, left: p.edging.w1, right: p.edging.w2 };

              const sidesGroove = p.rotated
                ? { top: p.grooving.w1, bottom: p.grooving.w2, left: p.grooving.l2, right: p.grooving.l1 }
                : { top: p.grooving.l1, bottom: p.grooving.l2, left: p.grooving.w1, right: p.grooving.w2 };

              const dimText = `${formatDim(p.length, unit)} × ${formatDim(p.width, unit)}`;
              const fontSz = Math.max(
                14,
                Math.min(
                  baseFontSize * 0.95,
                  Math.min(p.length, p.width) * 0.22,
                  (p.length * 0.78) / Math.max(4, dimText.length * 0.56)
                )
              );
              const maxNameChars = Math.max(4, Math.floor((p.length * 0.72) / (fontSz * 0.48)));
              const edgeInset = Math.max(5, Math.min(12, Math.min(p.length, p.width) * 0.04));

              return (
                <g
                  key={p.uid}
                  style={{
                    cursor:
                      mode === 'editor'
                        ? 'grab'
                        : mode === 'cutting'
                          ? 'pointer'
                          : 'default',
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => handlePointerDownPart(e, p)}
                  onMouseEnter={() => setHoveredPart(p)}
                  onMouseLeave={() => setHoveredPart(null)}
                >
                  {/* Part Rectangle */}
                  <rect
                    x={px}
                    y={py}
                    width={p.length}
                    height={p.width}
                    fill={getPartFill(p)}
                    fillOpacity={getPartFillOpacity(p)}
                    stroke={
                      isDragging
                        ? dragState.valid
                          ? '#22c55e'
                          : '#ef4444'
                        : isSelected
                          ? '#fbbf24'
                          : colorMode === 'COLORED'
                            ? p.color
                            : '#1e293b'
                    }
                    strokeWidth={
                      isSelected || isDragging
                        ? Math.max(8, sheet.length * 0.0036)
                        : Math.max(3, sheet.length * 0.0014)
                    }
                  />

                  {/* Edging Markers */}
                  {showEdging && (
                    <>
                      {sidesEdge.top > 0 && (
                        <line
                          x1={px + edgeInset}
                          y1={py + edgeInset}
                          x2={px + p.length - edgeInset}
                          y2={py + edgeInset}
                          stroke={edgeById.get(sidesEdge.top)?.color || '#ef4444'}
                          strokeWidth={Math.max(6, edgeInset * 0.8)}
                        />
                      )}
                      {sidesEdge.bottom > 0 && (
                        <line
                          x1={px + edgeInset}
                          y1={py + p.width - edgeInset}
                          x2={px + p.length - edgeInset}
                          y2={py + p.width - edgeInset}
                          stroke={edgeById.get(sidesEdge.bottom)?.color || '#ef4444'}
                          strokeWidth={Math.max(6, edgeInset * 0.8)}
                        />
                      )}
                      {sidesEdge.left > 0 && (
                        <line
                          x1={px + edgeInset}
                          y1={py + edgeInset}
                          x2={px + edgeInset}
                          y2={py + p.width - edgeInset}
                          stroke={edgeById.get(sidesEdge.left)?.color || '#ef4444'}
                          strokeWidth={Math.max(6, edgeInset * 0.8)}
                        />
                      )}
                      {sidesEdge.right > 0 && (
                        <line
                          x1={px + p.length - edgeInset}
                          y1={py + edgeInset}
                          x2={px + p.length - edgeInset}
                          y2={py + p.width - edgeInset}
                          stroke={edgeById.get(sidesEdge.right)?.color || '#ef4444'}
                          strokeWidth={Math.max(6, edgeInset * 0.8)}
                        />
                      )}
                    </>
                  )}

                  {/* Grooving Lines */}
                  {showGrooves && (
                    <>
                      {sidesGroove.top > 0 && (
                        <line
                          x1={px + 6}
                          y1={py + (grooveById.get(sidesGroove.top)?.offset || 15)}
                          x2={px + p.length - 6}
                          y2={py + (grooveById.get(sidesGroove.top)?.offset || 15)}
                          stroke={grooveById.get(sidesGroove.top)?.color || '#f59e0b'}
                          strokeWidth={5}
                          strokeDasharray="16 8"
                        />
                      )}
                      {sidesGroove.bottom > 0 && (
                        <line
                          x1={px + 6}
                          y1={py + p.width - (grooveById.get(sidesGroove.bottom)?.offset || 15)}
                          x2={px + p.length - 6}
                          y2={py + p.width - (grooveById.get(sidesGroove.bottom)?.offset || 15)}
                          stroke={grooveById.get(sidesGroove.bottom)?.color || '#f59e0b'}
                          strokeWidth={5}
                          strokeDasharray="16 8"
                        />
                      )}
                      {sidesGroove.left > 0 && (
                        <line
                          x1={px + (grooveById.get(sidesGroove.left)?.offset || 15)}
                          y1={py + 6}
                          x2={px + (grooveById.get(sidesGroove.left)?.offset || 15)}
                          y2={py + p.width - 6}
                          stroke={grooveById.get(sidesGroove.left)?.color || '#f59e0b'}
                          strokeWidth={5}
                          strokeDasharray="16 8"
                        />
                      )}
                      {sidesGroove.right > 0 && (
                        <line
                          x1={px + p.length - (grooveById.get(sidesGroove.right)?.offset || 15)}
                          y1={py + 6}
                          x2={px + p.length - (grooveById.get(sidesGroove.right)?.offset || 15)}
                          y2={py + p.width - 6}
                          stroke={grooveById.get(sidesGroove.right)?.color || '#f59e0b'}
                          strokeWidth={5}
                          strokeDasharray="16 8"
                        />
                      )}
                    </>
                  )}

                  {/* Part Labels */}
                  {p.length > 75 && p.width > 55 && (
                    <>
                      <text
                        x={px + p.length / 2}
                        y={py + p.width / 2 - (p.width > 120 ? fontSz * 0.25 : -fontSz * 0.35)}
                        textAnchor="middle"
                        fill={mode === 'cutting' && p.cutDone ? '#ffffff' : textColor}
                        fontSize={fontSz}
                        fontWeight={700}
                      >
                        {dimText}
                      </text>
                      {p.width > 120 && p.length > 120 && (
                        <text
                          x={px + p.length / 2}
                          y={py + p.width / 2 + fontSz * 0.95}
                          textAnchor="middle"
                          fill={mode === 'cutting' && p.cutDone ? '#dcfce7' : textColor}
                          fillOpacity={0.85}
                          fontSize={fontSz * 0.76}
                        >
                          {`#${p.partId} ${p.name}`.slice(0, maxNameChars)}
                          {p.rotated ? ' ↻' : ''}
                        </text>
                      )}
                    </>
                  )}

                  {/* Cutting Mode Check Badge */}
                  {mode === 'cutting' && p.cutDone && (
                    <g
                      transform={`translate(${px + p.length - 44}, ${py + 12})`}
                    >
                      <circle cx={16} cy={16} r={18} fill="#16a34a" stroke="#fff" strokeWidth={3} />
                      <path
                        d="M9 16 L14 21 L24 11"
                        fill="none"
                        stroke="#fff"
                        strokeWidth={4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Status Bar / Hover Inspector */}
      <div className="px-3 py-1.5 bg-slate-900/95 border-t border-slate-800 text-xs flex items-center justify-between min-h-[30px]">
        {dragState ? (
          <span className={dragState.valid ? 'text-emerald-400' : 'text-rose-400 font-medium'}>
            {dragState.valid
              ? `Posição: X=${formatDim(dragState.curX, unit)}, Y=${formatDim(dragState.curY, unit)} (Solte para aplicar)`
              : `⚠ ${dragState.reason}`}
          </span>
        ) : hoveredPart ? (
          <div className="flex items-center gap-3 text-slate-300 flex-wrap">
            <span className="font-semibold text-white">
              #{hoveredPart.partId} {hoveredPart.name}
            </span>
            <span>
              Corte: {formatDim(hoveredPart.cutLength, unit)}×{formatDim(hoveredPart.cutWidth, unit)}
              {hoveredPart.rotated ? ' (Rotacionada 90°)' : ''}
            </span>
            <span>
              Pos: ({formatDim(hoveredPart.x, unit)}, {formatDim(hoveredPart.y, unit)})
            </span>
            {hoveredPart.cutDone && (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <Check className="w-3 h-3" /> Cortada
              </span>
            )}
          </div>
        ) : (
          <span className="text-slate-500">
            Passe o mouse sobre uma peça para inspecionar medidas, coordenadas e bordas.
          </span>
        )}
      </div>
    </div>
  );
};
