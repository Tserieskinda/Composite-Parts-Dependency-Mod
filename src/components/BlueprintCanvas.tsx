import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Grid,
  Link2,
  Maximize2,
  Move,
  Pause,
  Play,
  RotateCcw,
  SquareDashedBottom,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CompositePartDefinition, CompositeSubPart } from '../core/types';
import { evaluateSubPartAnimations } from '../core/animationMath';
import { PART_TEXTURE_SWATCHES } from '../data/presets';

interface BlueprintCanvasProps {
  definition: CompositePartDefinition | null;
  selectedPartIndex: number | null;
  onSelectPart: (index: number | null) => void;
  onMovePart: (index: number, newWorldX: number, newWorldY: number) => void;
  error: string | null;
}

const COMPONENT_COLORS = ['#38bdf8', '#fb7185', '#a78bfa', '#34d399', '#fbbf24'];

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  definition,
  selectedPartIndex,
  onSelectPart,
  onMovePart,
  error,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(110); // px per meter
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState(true);
  const [showJoints, setShowJoints] = useState(true);
  const [showBounds, setShowBounds] = useState(true);
  const [showOverlays, setShowOverlays] = useState(true);

  // Live animation preview state
  const [animProgress, setAnimProgress] = useState(0); // 0 = stowed, 1 = deployed
  const [animTarget, setAnimTarget] = useState<number | null>(null); // null = idle/scrub
  const [isPlayingLoop, setIsPlayingLoop] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const maxDuration = useMemo(() => {
    const list = definition?.animations ?? [];
    if (list.length === 0) return 1.2;
    return Math.max(0.25, ...list.map((a) => a.durationSeconds || 1.2));
  }, [definition?.animations]);

  useEffect(() => {
    if (animTarget === null && !isPlayingLoop) return;
    let rafId = 0;
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setElapsedSec((prev) => prev + dt);

      if (animTarget !== null) {
        setAnimProgress((curr) => {
          const delta = dt / maxDuration;
          if (Math.abs(animTarget - curr) <= delta) {
            setAnimTarget(null);
            return animTarget;
          }
          return curr + Math.sign(animTarget - curr) * delta;
        });
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [animTarget, isPlayingLoop, maxDuration]);

  const [dragState, setDragState] = useState<{
    mode: 'part' | 'pan';
    partIndex?: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const viewBox = useMemo(() => {
    const width = 900;
    const height = 560;
    return { width, height, cx: width / 2, cy: height / 2 };
  }, []);

  const worldToScreen = (lx: number, ly: number) => ({
    x: viewBox.cx + pan.x + lx * zoom,
    y: viewBox.cy + pan.y - ly * zoom, // Y-up in SFS / Unity
  });

  const handleFitView = () => {
    if (!definition) return;
    const b = definition.localBounds;
    const pad = 1.6;
    const spanX = Math.max(b.width + pad, 2.5);
    const spanY = Math.max(b.height + pad, 2.5);
    const nextZoom = Math.min(viewBox.width / spanX, viewBox.height / spanY, 180);
    setZoom(Math.max(40, Math.round(nextZoom)));
    setPan({
      x: -b.centerX * nextZoom,
      y: b.centerY * nextZoom,
    });
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    onSelectPart(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    });
  };

  const handlePointerDownPart = (e: React.PointerEvent<SVGGElement>, sub: CompositeSubPart) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    onSelectPart(sub.index);
    svgRef.current?.setPointerCapture(e.pointerId);
    setDragState({
      mode: 'part',
      partIndex: sub.index,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: sub.worldPosition.x,
      originY: sub.worldPosition.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = viewBox.width / Math.max(rect.width, 1);
    const scaleY = viewBox.height / Math.max(rect.height, 1);
    const dx = (e.clientX - dragState.startClientX) * scaleX;
    const dy = (e.clientY - dragState.startClientY) * scaleY;

    if (dragState.mode === 'pan') {
      setPan({ x: dragState.originX + dx, y: dragState.originY + dy });
    } else if (dragState.mode === 'part' && dragState.partIndex !== undefined) {
      const worldDx = dx / zoom;
      const worldDy = -dy / zoom;
      const nextX = Math.round((dragState.originX + worldDx) * 100) / 100;
      const nextY = Math.round((dragState.originY + worldDy) * 100) / 100;
      onMovePart(dragState.partIndex, nextX, nextY);
    }
  };

  const handlePointerUp = () => {
    setDragState(null);
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -12 : 12;
    setZoom((z) => Math.max(35, Math.min(280, z + delta)));
  };

  const gridLines = useMemo(() => {
    const lines: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      major: boolean;
      label?: string;
      lx?: number;
      ly?: number;
    }> = [];
    const step = 0.5;
    for (let gx = -10; gx <= 10; gx += step) {
      const sx = viewBox.cx + pan.x + gx * zoom;
      if (sx < -20 || sx > viewBox.width + 20) continue;
      const major = Math.abs(gx - Math.round(gx)) < 0.001;
      lines.push({
        x1: sx,
        y1: 0,
        x2: sx,
        y2: viewBox.height,
        major,
        label: major ? `${gx}m` : undefined,
        lx: sx + 4,
        ly: viewBox.height - 8,
      });
    }
    for (let gy = -10; gy <= 10; gy += step) {
      const sy = viewBox.cy + pan.y - gy * zoom;
      if (sy < -20 || sy > viewBox.height + 20) continue;
      const major = Math.abs(gy - Math.round(gy)) < 0.001;
      lines.push({
        x1: 0,
        y1: sy,
        x2: viewBox.width,
        y2: sy,
        major,
        label: major && gy !== 0 ? `${gy}m` : undefined,
        lx: 8,
        ly: sy - 4,
      });
    }
    return lines;
  }, [pan, zoom, viewBox]);

  const originScreen = worldToScreen(0, 0);
  const comScreen = definition
    ? worldToScreen(definition.centerOfMassOffset.x, definition.centerOfMassOffset.y)
    : null;

  const hasAnimations = (definition?.animations.length ?? 0) > 0;

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90 shadow-inner">
      {/* Canvas toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <Move className="h-3.5 w-3.5 text-sky-400" />
          <span>Drag part to reposition • Drag canvas to pan • Scroll to zoom</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle Grid"
            className={`rounded-md p-1.5 text-xs transition ${
              showGrid ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowJoints((v) => !v)}
            title="Toggle Joint & Overlap Edges"
            className={`rounded-md p-1.5 text-xs transition ${
              showJoints ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowBounds((v) => !v)}
            title="Toggle Bounding Boxes"
            className={`rounded-md p-1.5 text-xs transition ${
              showBounds ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <SquareDashedBottom className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowOverlays((v) => !v)}
            title="Toggle Anchor & CoM Markers"
            className={`rounded-md p-1.5 text-xs transition ${
              showOverlays ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-slate-700" />

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(35, z - 20))}
            title="Zoom Out"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[44px] text-center font-mono text-[11px] text-slate-300">{zoom}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(280, z + 20))}
            title="Zoom In"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitView}
            title="Fit Blueprint"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(110);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset View"
            className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main SVG Viewport */}
      <div className="relative flex-1 bg-[radial-gradient(circle_at_center,rgba(30,41,59,0.35),rgba(2,6,23,1))]">
        {error ? (
          <div className="flex h-full items-center justify-center p-6">
            <div className="max-w-md rounded-lg border border-rose-500/40 bg-rose-950/50 p-4 text-sm text-rose-200">
              <p className="font-semibold text-rose-300">Blueprint Compilation Error</p>
              <p className="mt-1 font-mono text-xs">{error}</p>
            </div>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
            className={`h-full w-full select-none ${dragState?.mode === 'pan' ? 'cursor-grabbing' : 'cursor-grab'}`}
            onPointerDown={handlePointerDownCanvas}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={handleWheel}
          >
            <defs>
              <pattern id="solar-grid" width="8" height="8" patternUnits="userSpaceOnUse">
                <path d="M 8 0 L 0 0 0 8" fill="none" stroke="rgba(125,211,252,0.22)" strokeWidth="0.6" />
              </pattern>
            </defs>

            {showGrid &&
              gridLines.map((line, i) => (
                <g key={i}>
                  <line
                    x1={line.x1}
                    y1={line.y1}
                    x2={line.x2}
                    y2={line.y2}
                    stroke={line.major ? 'rgba(51,65,85,0.55)' : 'rgba(30,41,59,0.45)'}
                    strokeWidth={line.major ? 1 : 0.6}
                  />
                  {line.label && (
                    <text
                      x={line.lx}
                      y={line.ly}
                      fill="rgba(100,116,139,0.75)"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {line.label}
                    </text>
                  )}
                </g>
              ))}

            {showGrid && (
              <>
                <line
                  x1={0}
                  y1={originScreen.y}
                  x2={viewBox.width}
                  y2={originScreen.y}
                  stroke="rgba(56,189,248,0.25)"
                  strokeWidth={1.1}
                />
                <line
                  x1={originScreen.x}
                  y1={0}
                  x2={originScreen.x}
                  y2={viewBox.height}
                  stroke="rgba(56,189,248,0.25)"
                  strokeWidth={1.1}
                />
              </>
            )}

            {definition && showBounds && (() => {
              const b = definition.localBounds;
              const tl = worldToScreen(b.xMin, b.yMax);
              return (
                <rect
                  x={tl.x}
                  y={tl.y}
                  width={b.width * zoom}
                  height={b.height * zoom}
                  fill="rgba(56,189,248,0.03)"
                  stroke="rgba(56,189,248,0.35)"
                  strokeWidth={1.2}
                  strokeDasharray="6 4"
                />
              );
            })()}

            {/* Sub-Parts (with live animation deltas!) */}
            {definition?.subParts.map((sub) => {
              const delta = evaluateSubPartAnimations(
                sub.index,
                definition.animations,
                animProgress,
                elapsedSec
              );
              const pos = worldToScreen(sub.localPosition.x + delta.dx, sub.localPosition.y + delta.dy);
              const sx = Math.abs(sub.orientation.x) > 0.00001 ? Math.abs(sub.orientation.x) : 1;
              const sy = Math.abs(sub.orientation.y) > 0.00001 ? Math.abs(sub.orientation.y) : 1;
              const w = Math.max(4, sub.rawWidth * sx * delta.scaleMulX * zoom);
              const h = Math.max(4, sub.rawHeight * sy * delta.scaleMulY * zoom);
              const colorTex = sub.textVariables.color_tex || 'Metal';
              const swatch = PART_TEXTURE_SWATCHES[colorTex] || PART_TEXTURE_SWATCHES.Metal;
              const isSelected = selectedPartIndex === sub.index;
              const islandColor = COMPONENT_COLORS[sub.componentId % COMPONENT_COLORS.length];
              const isDisconnected = definition.connectedComponentCount > 1 && sub.componentId > 0;
              const hasAnim = definition.animations.some(
                (a) => a.targetSubPartIndex === -1 || a.targetSubPartIndex === sub.index
              );

              return (
                <g
                  key={sub.index}
                  className="cursor-move"
                  onPointerDown={(e) => handlePointerDownPart(e, sub)}
                >
                  {showBounds && (() => {
                    const br = sub.estimatedRect;
                    const tl = worldToScreen(br.xMin, br.yMax);
                    return (
                      <rect
                        x={tl.x}
                        y={tl.y}
                        width={br.width * zoom}
                        height={br.height * zoom}
                        fill="none"
                        stroke={isDisconnected ? 'rgba(251,113,133,0.45)' : 'rgba(148,163,184,0.18)'}
                        strokeWidth={isDisconnected ? 1.2 : 0.8}
                        strokeDasharray="3 3"
                      />
                    );
                  })()}

                  {/* Ghost outline at rest position when animated */}
                  {hasAnim && animProgress > 0.01 && (() => {
                    const rest = worldToScreen(sub.localPosition.x, sub.localPosition.y);
                    const rw = sub.rawWidth * sx * zoom;
                    const rh = sub.rawHeight * sy * zoom;
                    return (
                      <g transform={`translate(${rest.x}, ${rest.y}) rotate(${-sub.orientation.z})`} pointerEvents="none">
                        <rect
                          x={-rw / 2}
                          y={-rh / 2}
                          width={Math.max(rw, 4)}
                          height={Math.max(rh, 4)}
                          fill="none"
                          stroke="rgba(56,189,248,0.28)"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                        />
                      </g>
                    );
                  })()}

                  <g transform={`translate(${pos.x}, ${pos.y}) rotate(${-(sub.orientation.z + delta.dAngle)})`}>
                    <rect
                      x={-w / 2}
                      y={-h / 2}
                      width={w}
                      height={h}
                      rx={sub.partName === 'Parachute' ? 8 : 2}
                      fill={swatch.fill}
                      fillOpacity={0.92}
                      stroke={isSelected ? '#facc15' : isDisconnected ? islandColor : swatch.stroke}
                      strokeWidth={isSelected ? 2.5 : isDisconnected ? 2 : 1.4}
                    />

                    {sub.partName === 'Solar Panel' && (
                      <rect
                        x={-w / 2}
                        y={-h / 2}
                        width={w}
                        height={h}
                        fill="url(#solar-grid)"
                        pointerEvents="none"
                      />
                    )}

                    {sub.burns && sub.burns.intensity > 0 && (
                      <rect
                        x={-w / 2}
                        y={-h / 2}
                        width={w}
                        height={h}
                        fill="#0c0a09"
                        fillOpacity={Math.min(sub.burns.intensity * 0.65, 0.75)}
                        pointerEvents="none"
                      />
                    )}

                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      fontSize={Math.max(9, Math.min(12, Math.min(w, h) * 0.35))}
                      fill={colorTex === 'Color_White' ? '#0f172a' : '#f8fafc'}
                      fontWeight="600"
                      fontFamily="monospace"
                      pointerEvents="none"
                    >
                      #{sub.index}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Connectivity edges */}
            {definition && showJoints &&
              definition.joints.map((edge, i) => {
                const a = definition.subParts[edge.partIndexA];
                const b = definition.subParts[edge.partIndexB];
                if (!a || !b) return null;
                const da = evaluateSubPartAnimations(a.index, definition.animations, animProgress, elapsedSec);
                const db = evaluateSubPartAnimations(b.index, definition.animations, animProgress, elapsedSec);
                const pa = worldToScreen(a.localPosition.x + da.dx, a.localPosition.y + da.dy);
                const pb = worldToScreen(b.localPosition.x + db.dx, b.localPosition.y + db.dy);
                return (
                  <line
                    key={i}
                    x1={pa.x}
                    y1={pa.y}
                    x2={pb.x}
                    y2={pb.y}
                    stroke={edge.inferredFromOverlap ? '#f59e0b' : '#22d3ee'}
                    strokeWidth={edge.inferredFromOverlap ? 1.5 : 2}
                    strokeDasharray={edge.inferredFromOverlap ? '5 4' : undefined}
                    strokeOpacity={0.85}
                    pointerEvents="none"
                  />
                );
              })}

            {definition && showOverlays && (
              <g pointerEvents="none">
                <circle cx={originScreen.x} cy={originScreen.y} r={7} fill="none" stroke="#38bdf8" strokeWidth={1.6} />
                <line x1={originScreen.x - 11} y1={originScreen.y} x2={originScreen.x + 11} y2={originScreen.y} stroke="#38bdf8" strokeWidth={1.2} />
                <line x1={originScreen.x} y1={originScreen.y - 11} x2={originScreen.x} y2={originScreen.y + 11} stroke="#38bdf8" strokeWidth={1.2} />
                <text x={originScreen.x + 12} y={originScreen.y - 8} fill="#7dd3fc" fontSize="10" fontFamily="monospace">
                  Anchor ({definition.anchorMode})
                </text>
              </g>
            )}

            {definition && comScreen && showOverlays && (
              <g pointerEvents="none">
                <circle cx={comScreen.x} cy={comScreen.y} r={6} fill="#0f172a" stroke="#facc15" strokeWidth={1.8} />
                <path
                  d={`M ${comScreen.x} ${comScreen.y} L ${comScreen.x + 6} ${comScreen.y} A 6 6 0 0 0 ${comScreen.x} ${comScreen.y - 6} Z`}
                  fill="#facc15"
                />
                <path
                  d={`M ${comScreen.x} ${comScreen.y} L ${comScreen.x - 6} ${comScreen.y} A 6 6 0 0 0 ${comScreen.x} ${comScreen.y + 6} Z`}
                  fill="#facc15"
                />
                <text x={comScreen.x + 10} y={comScreen.y + 14} fill="#fde047" fontSize="10" fontFamily="monospace">
                  CoM ({definition.centerOfMassOffset.x.toFixed(2)}, {definition.centerOfMassOffset.y.toFixed(2)})
                </text>
              </g>
            )}
          </svg>
        )}

        {/* Mode badge top-left */}
        {definition && (
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
            <span
              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide backdrop-blur ${
                definition.cosmeticOnly
                  ? 'border-emerald-500/40 bg-emerald-950/70 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/70 text-amber-300'
              }`}
            >
              {definition.cosmeticOnly
                ? 'Cosmetic-Only (Visual Shell)'
                : `${definition.blockedModules.length} Modules Blocked`}
            </span>
          </div>
        )}

        {/* Live Animation Player overlay */}
        {hasAnimations && (
          <div className="absolute bottom-3 right-3 flex items-center gap-2 rounded-lg border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 shadow-lg backdrop-blur">
            <button
              type="button"
              onClick={() => {
                setIsPlayingLoop(false);
                setAnimTarget(animProgress >= 0.5 ? 0 : 1);
              }}
              className="flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-sky-500"
            >
              {animProgress >= 0.5 ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {animProgress >= 0.5 ? 'Retract' : 'Deploy'}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={animProgress}
              onChange={(e) => {
                setAnimTarget(null);
                setAnimProgress(Number.parseFloat(e.target.value));
              }}
              className="w-24 accent-sky-500"
              title="Scrub animation progress"
            />
            <span className="min-w-[34px] text-right font-mono text-[11px] text-sky-300">
              {Math.round(animProgress * 100)}%
            </span>
          </div>
        )}

        {/* Legend overlay */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-lg border border-slate-800/90 bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-cyan-400" />
            Explicit joint
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-amber-400" />
            Inferred (≤0.08m)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-sky-400" />
            Anchor (0,0)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-yellow-400 bg-yellow-400/30" />
            CoM
          </span>
        </div>
      </div>

      {/* Metrics Footer Strip */}
      {definition && (
        <div className="grid grid-cols-2 gap-2 border-t border-slate-800 bg-slate-900/90 px-3 py-2 text-xs sm:grid-cols-6">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Sub-Parts</div>
            <div className="font-mono font-semibold text-slate-100">{definition.subParts.length} → 1</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Islands</div>
            <div
              className={`font-mono font-semibold ${
                definition.isSingleConnectedAssembly ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {definition.connectedComponentCount} ({definition.isSingleConnectedAssembly ? 'OK' : 'Split'})
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Mass</div>
            <div className="font-mono font-semibold text-slate-100">{definition.totalMass.toFixed(2)} t</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Blocked</div>
            <div className="font-mono font-semibold text-emerald-300">
              {definition.blockedModules.length} mod{definition.blockedModules.length === 1 ? '' : 's'}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Animations</div>
            <div className="font-mono font-semibold text-sky-300">{definition.animations.length}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Bounds (W × H)</div>
            <div className="font-mono font-semibold text-slate-100">
              {definition.localBounds.width.toFixed(2)} × {definition.localBounds.height.toFixed(2)} m
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
