import React, { useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Layers } from 'lucide-react';
import type { CompiledCompositePart, CompiledSubPart } from '../lib/sfsBlueprint';

interface BlueprintCanvasProps {
  compiled: CompiledCompositePart;
  selectedSubPartIndex: number | null;
  onSelectSubPart: (index: number | null) => void;
  viewMode: 'source' | 'merged';
  onViewModeChange: (mode: 'source' | 'merged') => void;
}

function getTextureFill(sub: CompiledSubPart): string {
  const tex = (sub.textVars.color_tex || '').toLowerCase();
  if (tex.includes('orange')) return '#ea580c';
  if (tex.includes('array')) return '#1e3a5f';
  if (tex.includes('metal')) return '#64748b';
  if (tex.includes('white')) return '#cbd5e1';
  if (tex.includes('square')) return '#475569';
  const lower = sub.partName.toLowerCase();
  if (lower.includes('solar')) return '#1e3a5f';
  if (lower.includes('probe')) return '#334155';
  if (lower.includes('heat')) return '#78350f';
  if (lower.includes('parachute')) return '#cbd5e1';
  return '#94a3b8';
}

function renderSubPartGeometry(sub: CompiledSubPart, isSelected: boolean, viewMode: 'source' | 'merged') {
  const fill = getTextureFill(sub);
  const stroke = isSelected ? '#22d3ee' : viewMode === 'merged' ? '#0891b2' : '#0f172a';
  const strokeWidth = isSelected ? 0.06 : 0.03;
  const w = sub.width / Math.max(0.1, Math.abs(sub.orientation.x));
  const h = sub.height / Math.max(0.1, Math.abs(sub.orientation.y));
  const lower = sub.partName.toLowerCase();

  // SFS Y is up, SVG Y is down -> flip Y in transform
  const tx = sub.localPosition.x;
  const ty = -sub.localPosition.y;
  const rot = -sub.orientation.z;
  const sx = sub.orientation.x;
  const sy = sub.orientation.y;

  const transform = `translate(${tx}, ${ty}) rotate(${rot}) scale(${sx}, ${sy})`;

  if (lower.includes('capsule') || lower.includes('parachute')) {
    const topW = w * 0.45;
    const pts = `${-topW / 2},${-h / 2} ${topW / 2},${-h / 2} ${w / 2},${h / 2} ${-w / 2},${h / 2}`;
    return (
      <g transform={transform}>
        <polygon points={pts} fill={fill} stroke={stroke} strokeWidth={strokeWidth} fillOpacity={0.92} />
        <line x1={-w * 0.25} y1={0} x2={w * 0.25} y2={0} stroke="#0f172a" strokeWidth={0.025} strokeOpacity={0.45} />
      </g>
    );
  }

  if (lower.includes('heat shield')) {
    return (
      <g transform={transform}>
        <path
          d={`M ${-w / 2} ${-h * 0.25} Q 0 ${h * 0.75} ${w / 2} ${-h * 0.25} L ${w / 2} ${-h * 0.5} L ${-w / 2} ${-h * 0.5} Z`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </g>
    );
  }

  if (lower.includes('solar')) {
    return (
      <g transform={transform}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.03} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <line x1={0} y1={-h / 2} x2={0} y2={h / 2} stroke="#38bdf8" strokeWidth={0.02} strokeOpacity={0.55} />
        <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke="#38bdf8" strokeWidth={0.02} strokeOpacity={0.55} />
      </g>
    );
  }

  if (lower.includes('probe')) {
    return (
      <g transform={transform}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.04} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <circle cx={0} cy={0} r={Math.min(w, h) * 0.2} fill="#06b6d4" fillOpacity={0.85} />
      </g>
    );
  }

  if (lower.includes('leg')) {
    return (
      <g transform={transform}>
        <polygon
          points={`${-w * 0.2},${-h / 2} ${w * 0.25},${-h / 2} ${w / 2},${h / 2} ${w * 0.1},${h / 2}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      </g>
    );
  }

  return (
    <g transform={transform}>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={0.02}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        fillOpacity={0.9}
      />
      {lower.includes('fuel') && (
        <line x1={-w / 2} y1={-h * 0.18} x2={w / 2} y2={-h * 0.18} stroke="#1e293b" strokeWidth={0.03} />
      )}
    </g>
  );
}

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  compiled,
  selectedSubPartIndex,
  onSelectSubPart,
  viewMode,
  onViewModeChange,
}) => {
  const [zoom, setZoom] = useState(1);
  const [showJoints, setShowJoints] = useState(true);
  const [showBounds, setShowBounds] = useState(true);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);

  const pad = 1.6;
  const minX = Math.min(compiled.bounds.minX, -1.5) - pad;
  const maxX = Math.max(compiled.bounds.maxX, 1.5) + pad;
  const minY = Math.min(compiled.bounds.minY, -1.5) - pad;
  const maxY = Math.max(compiled.bounds.maxY, 1.5) + pad;

  const spanX = (maxX - minX) / zoom;
  const spanY = (maxY - minY) / zoom;
  const centerX = (minX + maxX) / 2;
  const centerY = -(minY + maxY) / 2;

  const viewBox = `${centerX - spanX / 2} ${centerY - spanY / 2} ${spanX} ${spanY}`;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    const aspectSvg = spanX / spanY;
    const aspectRect = rect.width / rect.height;
    let worldX = centerX;
    let worldY = -centerY;

    if (aspectRect > aspectSvg) {
      const renderedWidth = spanY * aspectRect;
      worldX = centerX - renderedWidth / 2 + nx * renderedWidth;
      worldY = -(centerY - spanY / 2 + ny * spanY);
    } else {
      const renderedHeight = spanX / aspectRect;
      worldX = centerX - spanX / 2 + nx * spanX;
      worldY = -(centerY - renderedHeight / 2 + ny * renderedHeight);
    }

    setCursorCoords({ x: Number(worldX.toFixed(2)), y: Number(worldY.toFixed(2)) });
  };

  const gridLinesX: number[] = [];
  const gridLinesY: number[] = [];
  const gStartX = Math.floor(centerX - spanX);
  const gEndX = Math.ceil(centerX + spanX);
  const gStartY = Math.floor(centerY - spanY);
  const gEndY = Math.ceil(centerY + spanY);
  for (let gx = gStartX; gx <= gEndX; gx += 0.5) gridLinesX.push(gx);
  for (let gy = gStartY; gy <= gEndY; gy += 0.5) gridLinesY.push(gy);

  return (
    <div className="relative flex flex-col rounded-lg border border-slate-800 bg-[#090C12]">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#111622] px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0E14] p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange('source')}
            className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'source'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Source Blueprint ({compiled.subParts.length} parts)
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('merged')}
            className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'merged'
                ? 'bg-cyan-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Compiled Single Part ({compiled.runtimePartName})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowJoints((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showJoints
                ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                : 'border-slate-800 bg-[#0B0E14] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Joints
          </button>
          <button
            type="button"
            onClick={() => setShowBounds((v) => !v)}
            className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              showBounds
                ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                : 'border-slate-800 bg-[#0B0E14] text-slate-400 hover:text-slate-200'
            }`}
          >
            Bounds &amp; CoM
          </button>
          <div className="ml-1 flex items-center gap-1 border-l border-slate-800 pl-2">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="rounded border border-slate-800 bg-[#0B0E14] p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="w-12 text-center font-mono text-xs text-slate-400 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              className="rounded border border-slate-800 bg-[#0B0E14] p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => setZoom(1)}
              className="rounded border border-slate-800 bg-[#0B0E14] p-1.5 text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* CAD Grid Viewport */}
      <div className="relative h-[340px] sm:h-[430px] overflow-hidden">
        <svg
          data-testid="blueprint-canvas"
          viewBox={viewBox}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setCursorCoords(null)}
          onClick={() => onSelectSubPart(null)}
          className="h-full w-full cursor-crosshair select-none"
          preserveAspectRatio="xMidYMid meet"
        >
          {/* 0.5m and 1.0m Grid */}
          {gridLinesX.map((gx) => (
            <line
              key={`gx-${gx}`}
              x1={gx}
              y1={gStartY}
              x2={gx}
              y2={gEndY}
              stroke={Math.abs(gx) < 0.001 ? '#334155' : Number.isInteger(gx) ? '#1e293b' : '#131926'}
              strokeWidth={Math.abs(gx) < 0.001 ? 0.03 : 0.015}
            />
          ))}
          {gridLinesY.map((gy) => (
            <line
              key={`gy-${gy}`}
              x1={gStartX}
              y1={gy}
              x2={gEndX}
              y2={gy}
              stroke={Math.abs(gy) < 0.001 ? '#334155' : Number.isInteger(gy) ? '#1e293b' : '#131926'}
              strokeWidth={Math.abs(gy) < 0.001 ? 0.03 : 0.015}
            />
          ))}

          {/* Merged Composite Bounding Box */}
          {(showBounds || viewMode === 'merged') && (
            <rect
              x={compiled.bounds.minX}
              y={-compiled.bounds.maxY}
              width={compiled.bounds.width}
              height={compiled.bounds.height}
              fill={viewMode === 'merged' ? '#06b6d4' : 'none'}
              fillOpacity={viewMode === 'merged' ? 0.08 : 0}
              stroke={compiled.isSingleConnectedAssembly ? '#06b6d4' : '#f43f5e'}
              strokeWidth={viewMode === 'merged' ? 0.045 : 0.03}
              strokeDasharray={viewMode === 'merged' ? undefined : '0.12 0.08'}
            />
          )}

          {/* Sub-Parts */}
          {compiled.subParts.map((sub) => {
            const isSelected = selectedSubPartIndex === sub.index;
            return (
              <g
                key={sub.index}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectSubPart(sub.index);
                }}
                className="cursor-pointer"
              >
                {renderSubPartGeometry(sub, isSelected, viewMode)}
                {!compiled.isSingleConnectedAssembly && (
                  <circle
                    cx={sub.localPosition.x}
                    cy={-sub.localPosition.y}
                    r={0.09}
                    fill={sub.componentId === 0 ? '#10b981' : '#f43f5e'}
                  />
                )}
              </g>
            );
          })}

          {/* Joint Connectivity Graph */}
          {showJoints &&
            compiled.joints.map((edge, idx) => {
              const a = compiled.subParts[edge.a];
              const b = compiled.subParts[edge.b];
              if (!a || !b) return null;
              return (
                <line
                  key={`edge-${idx}`}
                  x1={a.localPosition.x}
                  y1={-a.localPosition.y}
                  x2={b.localPosition.x}
                  y2={-b.localPosition.y}
                  stroke={edge.inferredFromOverlap ? '#f59e0b' : '#22d3ee'}
                  strokeWidth={0.025}
                  strokeDasharray={edge.inferredFromOverlap ? '0.08 0.06' : undefined}
                  strokeOpacity={viewMode === 'merged' ? 0.35 : 0.85}
                />
              );
            })}

          {/* Anchor Origin (0,0) */}
          <g pointerEvents="none">
            <line x1={-0.25} y1={0} x2={0.25} y2={0} stroke="#cbd5e1" strokeWidth={0.025} />
            <line x1={0} y1={-0.25} x2={0} y2={0.25} stroke="#cbd5e1" strokeWidth={0.025} />
            <circle cx={0} cy={0} r={0.06} fill="none" stroke="#cbd5e1" strokeWidth={0.025} />
          </g>

          {/* Center of Mass Reticle */}
          {showBounds && (
            <g
              transform={`translate(${compiled.centerOfMass.x}, ${-compiled.centerOfMass.y})`}
              pointerEvents="none"
            >
              <circle cx={0} cy={0} r={0.12} fill="none" stroke="#f59e0b" strokeWidth={0.03} />
              <circle cx={0} cy={0} r={0.04} fill="#f59e0b" />
            </g>
          )}
        </svg>

        {/* Bottom-left Legend & Coordinate Probe */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded border border-slate-800/90 bg-[#0B0E14]/90 px-3 py-1.5 text-xs text-slate-400">
          <span className="font-mono tabular-nums">
            {cursorCoords ? `X: ${cursorCoords.x.toFixed(2)}m  Y: ${cursorCoords.y.toFixed(2)}m` : '1 grid = 1.00 m'}
          </span>
          <span aria-hidden="true">&middot;</span>
          <span className="text-cyan-300">
            {viewMode === 'merged' ? `Atomic Weld: ${compiled.runtimePartName}` : 'Cyan: Explicit Joint'}
          </span>
          <span aria-hidden="true">&middot;</span>
          <span className="text-amber-300">Amber: BP Overlap / CoM</span>
        </div>
      </div>
    </div>
  );
};
