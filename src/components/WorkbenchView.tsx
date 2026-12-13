import React, { useRef, useState } from 'react';
import { Check, Copy, Upload, AlertTriangle } from 'lucide-react';
import type {
  AnchorMode,
  CompiledCompositePart,
  CompositePartConfig,
  OverlapScope,
} from '../lib/sfsBlueprint';
import {
  generateCompositeManifestJson,
  generateDependentModSnippet,
} from '../lib/sfsBlueprint';
import { BLUEPRINT_PRESETS, type BlueprintPreset } from '../lib/presets';
import { BlueprintCanvas } from './BlueprintCanvas';

interface WorkbenchViewProps {
  activePresetId: string;
  onSelectPreset: (preset: BlueprintPreset) => void;
  blueprintText: string;
  blueprintError: string | null;
  onApplyBlueprintText: (text: string) => void;
  config: CompositePartConfig;
  onConfigChange: (next: CompositePartConfig) => void;
  compiled: CompiledCompositePart;
}

type TrayTab = 'subparts' | 'json' | 'output';

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  activePresetId,
  onSelectPreset,
  blueprintText,
  blueprintError,
  onApplyBlueprintText,
  config,
  onConfigChange,
  compiled,
}) => {
  const [selectedSubPartIndex, setSelectedSubPartIndex] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'source' | 'merged'>('source');
  const [trayTab, setTrayTab] = useState<TrayTab>('subparts');
  const [draftJson, setDraftJson] = useState<string>(blueprintText);
  const [copiedOutput, setCopiedOutput] = useState<'csharp' | 'manifest' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft editor when switching presets
  React.useEffect(() => {
    setDraftJson(blueprintText);
    setSelectedSubPartIndex(null);
  }, [blueprintText]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftJson(reader.result);
        onApplyBlueprintText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const selectedSubPart =
    selectedSubPartIndex !== null
      ? compiled.subParts.find((s) => s.index === selectedSubPartIndex) ?? null
      : null;

  const csharpCode = generateDependentModSnippet(compiled, config);
  const manifestCode = generateCompositeManifestJson(config);

  const handleCopy = async (kind: 'csharp' | 'manifest', text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedOutput(kind);
    setTimeout(() => setCopiedOutput(null), 1600);
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      {/* Left Parameter & Blueprint Control Column */}
      <aside className="w-full space-y-5 rounded-lg border border-slate-800 bg-[#111622] p-5 lg:w-[360px] lg:shrink-0">
        {/* Preset Selector */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Blueprint Source</h2>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-[#0B0E14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/60"
            >
              <Upload className="h-3.5 w-3.5" />
              Import .bp
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".bp,.txt,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>

          <div className="mt-3 space-y-2">
            {BLUEPRINT_PRESETS.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`w-full rounded border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-cyan-500/60 bg-cyan-500/10 text-white'
                      : 'border-slate-800 bg-[#0B0E14] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-medium">{preset.label}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{preset.useCase}</div>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="border-slate-800" />

        {/* Composite Part Registration Config */}
        <div className="space-y-3.5">
          <h2 className="text-sm font-semibold text-white">Composite Part Identity</h2>

          <div>
            <label htmlFor="part-id-input" className="block text-xs font-medium text-slate-300">
              Part ID
            </label>
            <input
              id="part-id-input"
              type="text"
              value={config.partId}
              onChange={(e) => onConfigChange({ ...config, partId: e.target.value })}
              className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-3 py-1.5 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
            <div className="mt-1 text-xs text-slate-400">
              Runtime key: <span className="font-mono text-cyan-300">{compiled.runtimePartName}</span>
            </div>
          </div>

          <div>
            <label htmlFor="display-name-input" className="block text-xs font-medium text-slate-300">
              Display Name
            </label>
            <input
              id="display-name-input"
              type="text"
              value={config.displayName}
              onChange={(e) => onConfigChange({ ...config, displayName: e.target.value })}
              className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-3 py-1.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="owner-mod-input" className="block text-xs font-medium text-slate-300">
              Owner Mod ID
            </label>
            <input
              id="owner-mod-input"
              type="text"
              value={config.ownerModId}
              onChange={(e) => onConfigChange({ ...config, ownerModId: e.target.value })}
              className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-3 py-1.5 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="category-select" className="block text-xs font-medium text-slate-300">
                VAB Category
              </label>
              <select
                id="category-select"
                value={config.category}
                onChange={(e) => onConfigChange({ ...config, category: e.target.value })}
                className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-2.5 py-1.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="Science">Science</option>
                <option value="Utility">Utility</option>
                <option value="Payload">Payload</option>
                <option value="Propulsion">Propulsion</option>
                <option value="Composite">Composite</option>
              </select>
            </div>

            <div>
              <label htmlFor="science-yield-input" className="block text-xs font-medium text-slate-300">
                Science Yield
              </label>
              <input
                id="science-yield-input"
                type="number"
                step="5"
                min="0"
                value={config.scienceYield}
                onChange={(e) =>
                  onConfigChange({ ...config, scienceYield: Number(e.target.value) || 0 })
                }
                className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-2.5 py-1.5 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300">Anchor Normalization</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded border border-slate-800 bg-[#0B0E14] p-0.5">
              {(
                [
                  { id: 'centroid', label: 'Centroid' },
                  { id: 'bottomCenter', label: 'Bottom' },
                  { id: 'rootPart', label: 'Root Part' },
                ] as { id: AnchorMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onConfigChange({ ...config, anchorMode: opt.id })}
                  className={`whitespace-nowrap rounded py-1.5 text-xs font-medium transition-colors ${
                    config.anchorMode === opt.id
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="mass-override-input" className="block text-xs font-medium text-slate-300">
              Mass Override (t)
            </label>
            <input
              id="mass-override-input"
              type="number"
              step="0.05"
              min="0"
              placeholder="Auto (sum of sub-parts)"
              value={config.massOverride ?? ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                onConfigChange({
                  ...config,
                  massOverride: v === '' ? null : Number(v),
                });
              }}
              className="mt-1 w-full rounded border border-slate-800 bg-[#0B0E14] px-3 py-1.5 font-mono text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <hr className="border-slate-800" />

        {/* Hook & Behavior Bindings */}
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-white">Dependent Mod Hooks</h2>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            <span>Emit OnPartActivated</span>
            <input
              type="checkbox"
              checked={config.hooks.onPartActivated}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  hooks: { ...config.hooks, onPartActivated: e.target.checked },
                })
              }
              className="h-4 w-4 accent-cyan-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            <span>Require Orbital Altitude (&gt;30km)</span>
            <input
              type="checkbox"
              checked={config.hooks.onOrbitReached}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  hooks: { ...config.hooks, onOrbitReached: e.target.checked },
                })
              }
              className="h-4 w-4 accent-cyan-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            <span>Award Career Science Points</span>
            <input
              type="checkbox"
              checked={config.hooks.onScienceCollected}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  hooks: { ...config.hooks, onScienceCollected: e.target.checked },
                })
              }
              className="h-4 w-4 accent-cyan-500"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            <span>Forward Sub-Part Use Events</span>
            <input
              type="checkbox"
              checked={config.hooks.forwardSubPartUseEvents}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  hooks: { ...config.hooks, forwardSubPartUseEvents: e.target.checked },
                })
              }
              className="h-4 w-4 accent-cyan-500"
            />
          </label>
        </div>

        <hr className="border-slate-800" />

        {/* Overlap & Surface Attachment Settings (when Part Clipping cheat is OFF) */}
        <div className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Overlap &amp; Surface Attachment</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Keep overlaid composite parts full-color and attached while Part Clipping cheat stays
              off (vanilla parts still obey clipping; VAB hotkey{' '}
              <span className="font-mono text-cyan-300">O</span>).
            </p>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-300">
            <span>Prevent Grayout on Overlap</span>
            <input
              type="checkbox"
              checked={config.allowOverlapWithoutClipping}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  allowOverlapWithoutClipping: e.target.checked,
                })
              }
              className="h-4 w-4 accent-cyan-500"
            />
          </label>

          <label
            className={`flex items-center justify-between gap-3 text-xs ${
              config.allowOverlapWithoutClipping
                ? 'cursor-pointer text-slate-300'
                : 'cursor-not-allowed text-slate-500'
            }`}
          >
            <span>Connect Surfaces on Overlap</span>
            <input
              type="checkbox"
              disabled={!config.allowOverlapWithoutClipping}
              checked={config.connectSurfacesOnOverlap}
              onChange={(e) =>
                onConfigChange({
                  ...config,
                  connectSurfacesOnOverlap: e.target.checked,
                })
              }
              className="h-4 w-4 accent-cyan-500 disabled:opacity-40"
            />
          </label>

          <div>
            <span className="block text-xs font-medium text-slate-300">Dependency Scope</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1 rounded border border-slate-800 bg-[#0B0E14] p-0.5">
              {(
                [
                  { id: 'compositePartsOnly', label: 'Composite Only' },
                  { id: 'allParts', label: 'All Parts' },
                ] as { id: OverlapScope; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!config.allowOverlapWithoutClipping}
                  onClick={() => onConfigChange({ ...config, overlapScope: opt.id })}
                  className={`whitespace-nowrap rounded py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                    config.overlapScope === opt.id
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Canvas + Telemetry Tray */}
      <div className="min-w-0 flex-1 space-y-5">
        {/* Metric Strip */}
        <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-800 bg-[#111622] px-5 py-4 sm:grid-cols-4">
          <div>
            <div className="text-xs text-slate-400">Assembly Compression</div>
            <div
              data-testid="metric-compression"
              className="mt-1 font-mono text-xl font-semibold text-white tabular-nums"
            >
              {compiled.subParts.length} &rarr; 1
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Connectivity Graph</div>
            <div
              data-testid="metric-connectivity"
              className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                compiled.isSingleConnectedAssembly ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {compiled.isSingleConnectedAssembly
                ? 'Nominal · 1 Graph'
                : `Split · ${compiled.connectedComponentCount} Islands`}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Total Mass</div>
            <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {compiled.totalMass.toFixed(2)} <span className="text-xs text-slate-400">t</span>
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400">Compiled Envelope</div>
            <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {compiled.bounds.width.toFixed(2)} &times; {compiled.bounds.height.toFixed(2)}{' '}
              <span className="text-xs text-slate-400">m</span>
            </div>
          </div>
        </div>

        {/* Connectivity Warning if disconnected */}
        {!compiled.isSingleConnectedAssembly && (
          <div className="flex items-start gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              Blueprint contains {compiled.connectedComponentCount} disconnected part islands.
              Connect them with joints or overlapping bounds, or set{' '}
              <code className="font-mono text-xs">RequireSingleConnectedComponent = false</code>.
            </div>
          </div>
        )}

        {/* Interactive Blueprint Canvas */}
        <BlueprintCanvas
          compiled={compiled}
          selectedSubPartIndex={selectedSubPartIndex}
          onSelectSubPart={setSelectedSubPartIndex}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />

        {/* Selected Sub-Part Inspector Strip (when a part is clicked on canvas) */}
        {selectedSubPart && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-cyan-500/40 bg-[#111622] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-200">
              <span className="font-semibold text-cyan-300">
                #{selectedSubPart.index} {selectedSubPart.partName}
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums">
                Local ({selectedSubPart.localPosition.x.toFixed(2)},{' '}
                {selectedSubPart.localPosition.y.toFixed(2)}) m
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums">
                Rot {selectedSubPart.orientation.z.toFixed(1)}&deg; · Scale (
                {selectedSubPart.orientation.x}, {selectedSubPart.orientation.y})
              </span>
              <span aria-hidden="true">&middot;</span>
              <span className="font-mono tabular-nums">{selectedSubPart.estimatedMass.toFixed(3)} t</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSubPartIndex(null)}
              className="text-slate-400 hover:text-white"
            >
              Clear Selection
            </button>
          </div>
        )}

        {/* Bottom Inspection & Output Tray */}
        <div className="rounded-lg border border-slate-800 bg-[#111622]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
            <div className="flex items-center gap-1 rounded border border-slate-800 bg-[#0B0E14] p-0.5">
              {(
                [
                  { id: 'subparts', label: `Sub-Parts (${compiled.subParts.length})` },
                  { id: 'json', label: 'Blueprint JSON' },
                  { id: 'output', label: 'Generated C# & Manifest' },
                ] as { id: TrayTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTrayTab(tab.id)}
                  className={`whitespace-nowrap shrink-0 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    trayTab === tab.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-400 font-mono tabular-nums">
              CoM ({compiled.centerOfMass.x.toFixed(2)}, {compiled.centerOfMass.y.toFixed(2)}) m
            </div>
          </div>

          {trayTab === 'subparts' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-[#0B0E14] text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">#</th>
                    <th className="px-4 py-2.5 font-medium">Part ID</th>
                    <th className="px-4 py-2.5 font-medium text-right">Local X</th>
                    <th className="px-4 py-2.5 font-medium text-right">Local Y</th>
                    <th className="px-4 py-2.5 font-medium text-right">Scale (X, Y)</th>
                    <th className="px-4 py-2.5 font-medium text-right">Angle</th>
                    <th className="px-4 py-2.5 font-medium text-right">Est. Mass</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {compiled.subParts.map((sub) => {
                    const selected = selectedSubPartIndex === sub.index;
                    return (
                      <tr
                        key={sub.index}
                        onClick={() => setSelectedSubPartIndex(selected ? null : sub.index)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-cyan-500/10 text-white' : 'text-slate-300 hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-mono text-slate-400 tabular-nums">
                          {sub.index}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-white">{sub.partName}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {sub.localPosition.x.toFixed(3)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {sub.localPosition.y.toFixed(3)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {sub.orientation.x.toFixed(2)}, {sub.orientation.y.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {sub.orientation.z.toFixed(1)}&deg;
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {sub.estimatedMass.toFixed(3)} t
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {trayTab === 'json' && (
            <div className="space-y-3 p-4">
              {blueprintError && (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {blueprintError}
                </div>
              )}
              <label htmlFor="blueprint-json-textarea" className="sr-only">
                SFS Blueprint JSON
              </label>
              <textarea
                id="blueprint-json-textarea"
                value={draftJson}
                onChange={(e) => setDraftJson(e.target.value)}
                spellCheck={false}
                className="h-64 w-full rounded border border-slate-800 bg-[#090C12] p-3 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDraftJson(blueprintText)}
                  className="rounded border border-slate-700 bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Revert Edits
                </button>
                <button
                  type="button"
                  onClick={() => onApplyBlueprintText(draftJson)}
                  className="rounded bg-cyan-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
                >
                  Compile Blueprint JSON
                </button>
              </div>
            </div>
          )}

          {trayTab === 'output' && (
            <div className="grid grid-cols-1 divide-y divide-slate-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              <div className="p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-white">
                    Dependent Mod C# Registration
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('csharp', csharpCode)}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#0B0E14] px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/60"
                  >
                    {copiedOutput === 'csharp' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedOutput === 'csharp' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded border border-slate-800 bg-[#090C12] p-3 font-mono text-xs text-slate-200">
                  <code>{csharpCode}</code>
                </pre>
              </div>

              <div className="p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-white">
                    {config.partId}.composite.json
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('manifest', manifestCode)}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#0B0E14] px-2.5 py-1 text-xs text-slate-200 hover:border-cyan-500/60"
                  >
                    {copiedOutput === 'manifest' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedOutput === 'manifest' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="max-h-64 overflow-auto rounded border border-slate-800 bg-[#090C12] p-3 font-mono text-xs text-slate-200">
                  <code>{manifestCode}</code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
