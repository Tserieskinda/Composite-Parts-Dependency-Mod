import React, { useState } from 'react';
import { Code2, Layers, Link2, Plus, Trash2 } from 'lucide-react';
import { CompositePartDefinition, RawBlueprintJson, RawBlueprintPart } from '../core/types';
import { COMMON_SFS_PARTS, PART_TEXTURE_SWATCHES } from '../data/presets';

interface PartInspectorProps {
  blueprintJson: string;
  onChangeBlueprintJson: (nextJson: string) => void;
  definition: CompositePartDefinition | null;
  selectedPartIndex: number | null;
  onSelectPart: (index: number | null) => void;
}

export const PartInspector: React.FC<PartInspectorProps> = ({
  blueprintJson,
  onChangeBlueprintJson,
  definition,
  selectedPartIndex,
  onSelectPart,
}) => {
  const [tab, setTab] = useState<'parts' | 'joints' | 'json'>('parts');

  const safeParse = (): RawBlueprintJson | null => {
    try {
      const parsed = JSON.parse(blueprintJson) as RawBlueprintJson;
      if (parsed && Array.isArray(parsed.parts)) return parsed;
      return null;
    } catch {
      return null;
    }
  };

  const commitBlueprint = (bp: RawBlueprintJson) => {
    onChangeBlueprintJson(JSON.stringify(bp, null, 2));
  };

  const updatePart = (index: number, updater: (part: RawBlueprintPart) => RawBlueprintPart) => {
    const bp = safeParse();
    if (!bp || !bp.parts[index]) return;
    bp.parts[index] = updater({ ...bp.parts[index] });
    commitBlueprint(bp);
  };

  const addPart = () => {
    const bp = safeParse();
    if (!bp) return;
    const base = bp.parts[0]?.p ?? { x: 10, y: 24 };
    bp.parts.push({
      n: 'Fuel Tank',
      p: { x: Number(((base.x ?? 10) + 1.1).toFixed(2)), y: Number((base.y ?? 24).toFixed(2)) },
      o: { x: 1, y: 1, z: 0 },
      t: '-Infinity',
      N: { width_original: 0.8, height: 0.8 },
      T: { color_tex: 'Metal', shape_tex: 'Default' },
    });
    commitBlueprint(bp);
    onSelectPart(bp.parts.length - 1);
  };

  const removePart = (index: number) => {
    const bp = safeParse();
    if (!bp || bp.parts.length <= 1) return;
    bp.parts.splice(index, 1);
    if (Array.isArray(bp.joints)) {
      bp.joints = bp.joints
        .filter((j) => j.a !== index && j.b !== index)
        .map((j) => ({
          a: j.a > index ? j.a - 1 : j.a,
          b: j.b > index ? j.b - 1 : j.b,
        }));
    }
    commitBlueprint(bp);
    onSelectPart(null);
  };

  const toggleExplicitJoint = (a: number, b: number) => {
    const bp = safeParse();
    if (!bp) return;
    const joints = Array.isArray(bp.joints) ? [...bp.joints] : [];
    const existingIdx = joints.findIndex(
      (j) => (j.a === a && j.b === b) || (j.a === b && j.b === a)
    );
    if (existingIdx >= 0) {
      joints.splice(existingIdx, 1);
    } else {
      joints.push({ a, b });
    }
    bp.joints = joints;
    commitBlueprint(bp);
  };

  const parsedBp = safeParse();
  const selectedRaw = selectedPartIndex !== null ? parsedBp?.parts[selectedPartIndex] : null;
  const selectedCompiled =
    selectedPartIndex !== null && definition ? definition.subParts[selectedPartIndex] : null;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
      {/* Sub-tabs */}
      <div className="flex border-b border-slate-800 bg-slate-900/90 p-1">
        <button
          type="button"
          onClick={() => setTab('parts')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
            tab === 'parts'
              ? 'bg-slate-800 text-sky-300 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Parts
        </button>
        <button
          type="button"
          onClick={() => setTab('joints')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
            tab === 'joints'
              ? 'bg-slate-800 text-sky-300 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          Joints
        </button>
        <button
          type="button"
          onClick={() => setTab('json')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
            tab === 'json'
              ? 'bg-slate-800 text-sky-300 shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          .bp JSON
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'parts' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Sub-Parts ({definition?.subParts.length ?? 0})
              </span>
              <button
                type="button"
                onClick={addPart}
                disabled={!parsedBp}
                className="flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-1 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>

            <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
              {definition?.subParts.map((sub) => {
                const isSelected = selectedPartIndex === sub.index;
                return (
                  <div
                    key={sub.index}
                    onClick={() => onSelectPart(sub.index)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition ${
                      isSelected
                        ? 'border-amber-400/60 bg-amber-500/10 text-amber-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono text-[11px] text-slate-500">#{sub.index}</span>
                      <span className="truncate font-medium">{sub.partName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {definition.connectedComponentCount > 1 && sub.componentId > 0 && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                          I{sub.componentId}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-slate-500">
                        {sub.estimatedMass.toFixed(2)}t
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected part editor */}
            {selectedRaw && selectedCompiled && selectedPartIndex !== null ? (
              <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-semibold text-sky-300">
                    Edit Sub-Part #{selectedPartIndex}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePart(selectedPartIndex)}
                    disabled={!parsedBp || parsedBp.parts.length <= 1}
                    title="Delete Sub-Part"
                    className="rounded p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                    SFS Part Name (n)
                  </label>
                  <select
                    value={COMMON_SFS_PARTS.includes(selectedRaw.n ?? '') ? selectedRaw.n : '__custom'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom') {
                        updatePart(selectedPartIndex, (p) => ({ ...p, n: e.target.value }));
                      }
                    }}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    {COMMON_SFS_PARTS.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    {!COMMON_SFS_PARTS.includes(selectedRaw.n ?? '') && (
                      <option value="__custom">{selectedRaw.n || 'Custom'}</option>
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      World X (p.x)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedRaw.p?.x ?? 0}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          p: { x: Number.parseFloat(e.target.value) || 0, y: p.p?.y ?? 0 },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      World Y (p.y)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedRaw.p?.y ?? 0}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          p: { x: p.p?.x ?? 0, y: Number.parseFloat(e.target.value) || 0 },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Scale X
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedRaw.o?.x ?? 1}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          o: {
                            x: Number.parseFloat(e.target.value) || 1,
                            y: p.o?.y ?? 1,
                            z: p.o?.z ?? 0,
                          },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Scale Y
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      value={selectedRaw.o?.y ?? 1}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          o: {
                            x: p.o?.x ?? 1,
                            y: Number.parseFloat(e.target.value) || 1,
                            z: p.o?.z ?? 0,
                          },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Rot (°)
                    </label>
                    <input
                      type="number"
                      step={15}
                      value={selectedRaw.o?.z ?? 0}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          o: {
                            x: p.o?.x ?? 1,
                            y: p.o?.y ?? 1,
                            z: Number.parseFloat(e.target.value) || 0,
                          },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Width (N)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      value={selectedCompiled.rawWidth}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          N: { ...(p.N ?? {}), width_original: Math.max(0.05, Number.parseFloat(e.target.value) || 0.5) },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Height (N)
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      value={selectedCompiled.rawHeight}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          N: { ...(p.N ?? {}), height: Math.max(0.05, Number.parseFloat(e.target.value) || 0.5) },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Color Texture (T)
                    </label>
                    <select
                      value={selectedRaw.T?.color_tex ?? 'Metal'}
                      onChange={(e) =>
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          T: { ...(p.T ?? {}), color_tex: e.target.value },
                        }))
                      }
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      {Object.keys(PART_TEXTURE_SWATCHES).map((key) => (
                        <option key={key} value={key}>
                          {key}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
                      Burn Intensity
                    </label>
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={1}
                      value={selectedRaw.burns?.intensity ?? 0}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(1, Number.parseFloat(e.target.value) || 0));
                        updatePart(selectedPartIndex, (p) => ({
                          ...p,
                          burns:
                            val > 0
                              ? { angle: 0, x: 0, top: '', bottom: '', ...(p.burns ?? {}), intensity: val }
                              : undefined,
                        }));
                      }}
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-800 px-3 py-5 text-center text-xs text-slate-500">
                Select a sub-part above or on the canvas to edit its BP-edit transform, dimensions, texture, or burn marks.
              </div>
            )}
          </div>
        )}

        {tab === 'joints' && (
          <div className="space-y-3">
            <p className="text-[11px] leading-relaxed text-slate-400">
              <strong className="text-slate-200">BlueprintCompiler</strong> merges explicit <code className="text-cyan-300">joints[]</code> with bounding-box overlap edges within <code className="text-amber-300">0.08m</code>.
            </p>

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Active Graph Edges ({definition?.joints.length ?? 0})
              </div>
              {definition?.joints.map((edge, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-mono text-slate-200">
                    #{edge.partIndexA} ↔ #{edge.partIndexB}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      edge.inferredFromOverlap
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-cyan-500/15 text-cyan-300'
                    }`}
                  >
                    {edge.inferredFromOverlap ? 'Inferred' : 'Explicit'}
                  </span>
                </div>
              ))}
            </div>

            {selectedPartIndex !== null && definition && definition.subParts.length > 1 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Toggle Explicit Joints for #{selectedPartIndex}
                </div>
                {definition.subParts
                  .filter((s) => s.index !== selectedPartIndex)
                  .map((other) => {
                    const hasExplicit = Boolean(
                      parsedBp?.joints?.some(
                        (j) =>
                          (j.a === selectedPartIndex && j.b === other.index) ||
                          (j.a === other.index && j.b === selectedPartIndex)
                      )
                    );
                    return (
                      <button
                        key={other.index}
                        type="button"
                        onClick={() => toggleExplicitJoint(selectedPartIndex, other.index)}
                        className={`flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                          hasExplicit
                            ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200'
                            : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        <span>
                          #{other.index} {other.partName}
                        </span>
                        <span className="font-mono text-[10px]">
                          {hasExplicit ? 'Remove' : '+ Link'}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {tab === 'json' && (
          <div className="flex h-full flex-col gap-2">
            <div className="text-[11px] text-slate-400">
              Paste or edit any valid SFS <code className="text-sky-300">Blueprint.txt</code> / <code className="text-sky-300">.bp</code> JSON directly.
            </div>
            <textarea
              value={blueprintJson}
              onChange={(e) => onChangeBlueprintJson(e.target.value)}
              spellCheck={false}
              className="min-h-[380px] flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-sky-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
};
