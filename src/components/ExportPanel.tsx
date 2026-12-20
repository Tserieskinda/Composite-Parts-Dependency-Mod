import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  PlayCircle,
  Plus,
  Settings2,
  ShieldOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  ALL_FEATURE_MODULES,
  AnimationEasing,
  AnimationTrigger,
  AnimationType,
  CompositeAnchorMode,
  CompositeAnimationSpec,
  CompositeFeatureModule,
  CompositeOverlapScope,
  CompositePartDefinition,
  CompositePartOptions,
  CompositePartsSettingsData,
} from '../core/types';
import {
  downloadTextFile,
  generateManifestJson,
  generateRegistrationCs,
  generateRuntimeExtensionCs,
  generateSettingsJson,
} from '../core/generators';

interface ExportPanelProps {
  options: CompositePartOptions;
  onChangeOptions: (next: CompositePartOptions) => void;
  settings: CompositePartsSettingsData;
  onChangeSettings: (next: CompositePartsSettingsData) => void;
  blueprintJson: string;
  definition: CompositePartDefinition | null;
  onOpenSimulator: () => void;
}

export const ExportPanel: React.FC<ExportPanelProps> = ({
  options,
  onChangeOptions,
  settings,
  onChangeSettings,
  blueprintJson,
  definition,
  onOpenSimulator,
}) => {
  const [tab, setTab] = useState<'features' | 'anims' | 'options' | 'export'>('features');
  const [exportFormat, setExportFormat] = useState<'manifest' | 'csharp' | 'runtime' | 'blueprint' | 'settings'>('manifest');
  const [copied, setCopied] = useState(false);
  const [newMetaKey, setNewMetaKey] = useState('');
  const [newMetaVal, setNewMetaVal] = useState('');

  const generated = useMemo(() => {
    const baseId = options.partId.trim() || 'composite_part';
    switch (exportFormat) {
      case 'manifest':
        return {
          filename: `${baseId}.composite.json`,
          content: generateManifestJson(options),
          mime: 'application/json',
        };
      case 'csharp':
        return {
          filename: `${baseId}_Registration.cs`,
          content: generateRegistrationCs(options, definition),
          mime: 'text/plain;charset=utf-8',
        };
      case 'runtime':
        return {
          filename: 'CompositeFeatureAndAnimator.cs',
          content: generateRuntimeExtensionCs(),
          mime: 'text/plain;charset=utf-8',
        };
      case 'settings':
        return {
          filename: 'settings.json',
          content: generateSettingsJson(settings),
          mime: 'application/json',
        };
      default:
        return {
          filename: options.blueprintFile.trim() || `${baseId}.bp`,
          content: blueprintJson,
          mime: 'application/json',
        };
    }
  }, [exportFormat, options, definition, settings, blueprintJson]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generated.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const toggleBlockedModule = (mod: CompositeFeatureModule) => {
    const exists = options.blockedModules.includes(mod);
    const next = exists
      ? options.blockedModules.filter((m) => m !== mod)
      : [...options.blockedModules, mod];
    onChangeOptions({ ...options, blockedModules: next });
  };

  const setAllBlocked = (block: boolean) => {
    onChangeOptions({
      ...options,
      cosmeticOnly: block,
      forwardSubPartUseEvents: block ? false : options.forwardSubPartUseEvents,
      blockedModules: block ? ALL_FEATURE_MODULES.map((m) => m.id) : [],
    });
  };

  const addAnimation = (type: AnimationType) => {
    const id = `${type.toLowerCase()}_${options.animations.length + 1}`;
    const newAnim: CompositeAnimationSpec = {
      id,
      label: `${type} #${options.animations.length + 1}`,
      targetSubPartIndex: definition && definition.subParts.length > 0 ? 0 : -1,
      type,
      trigger: 'OnUse',
      durationSeconds: 1.2,
      easing: type === 'Grow' ? 'EaseOutBack' : 'EaseOutCubic',
      reverseOnSecondClick: true,
      startDeployed: false,
      extendOffset: type === 'Extend' ? { x: 0.6, y: 0 } : { x: 0, y: 0 },
      fromScale: { x: 1, y: 1 },
      toScale: type === 'Grow' ? { x: 1.6, y: 1.6 } : { x: 1, y: 1 },
      rotateDegrees: type === 'Rotate' ? 45 : 0,
      pulseAmplitude: 0.08,
    };
    onChangeOptions({ ...options, animations: [...options.animations, newAnim] });
  };

  const updateAnimation = (idx: number, patch: Partial<CompositeAnimationSpec>) => {
    const next = [...options.animations];
    next[idx] = { ...next[idx], ...patch };
    onChangeOptions({ ...options, animations: next });
  };

  const removeAnimation = (idx: number) => {
    const next = options.animations.filter((_, i) => i !== idx);
    onChangeOptions({ ...options, animations: next });
  };

  const addMetadata = () => {
    const k = newMetaKey.trim();
    if (!k) return;
    onChangeOptions({
      ...options,
      customMetadata: { ...options.customMetadata, [k]: newMetaVal },
    });
    setNewMetaKey('');
    setNewMetaVal('');
  };

  const removeMetadata = (key: string) => {
    const next = { ...options.customMetadata };
    delete next[key];
    onChangeOptions({ ...options, customMetadata: next });
  };

  const prop = options.propertyOverrides;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
      {/* Sub-tabs */}
      <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-900/90 p-1 text-[11px]">
        <button
          type="button"
          onClick={() => setTab('features')}
          className={`flex flex-col items-center gap-0.5 rounded-md px-1 py-1.5 font-medium transition ${
            tab === 'features' ? 'bg-slate-800 text-sky-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldOff className="h-3.5 w-3.5" />
          <span>Props</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('anims')}
          className={`flex flex-col items-center gap-0.5 rounded-md px-1 py-1.5 font-medium transition ${
            tab === 'anims' ? 'bg-slate-800 text-sky-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Anims</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('options')}
          className={`flex flex-col items-center gap-0.5 rounded-md px-1 py-1.5 font-medium transition ${
            tab === 'options' ? 'bg-slate-800 text-sky-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
          <span>Meta</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('export')}
          className={`flex flex-col items-center gap-0.5 rounded-md px-1 py-1.5 font-medium transition ${
            tab === 'export' ? 'bg-slate-800 text-sky-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileCode2 className="h-3.5 w-3.5" />
          <span>Export</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {/* TAB 1: Feature Blocking & Property Overrides */}
        {tab === 'features' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-emerald-300">Cosmetic-Only Mode</div>
                  <div className="text-[10px] text-slate-400">
                    BP only controls visuals; strips sub-part gameplay modules.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={options.cosmeticOnly}
                  onChange={(e) => setAllBlocked(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </div>
              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setAllBlocked(true)}
                  className="flex-1 rounded border border-emerald-500/30 bg-emerald-500/10 py-1 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Block All
                </button>
                <button
                  type="button"
                  onClick={() => setAllBlocked(false)}
                  className="flex-1 rounded border border-slate-700 bg-slate-800/80 py-1 text-[10px] font-medium text-slate-300 hover:bg-slate-700"
                >
                  Keep All
                </button>
              </div>
            </div>

            {/* Individual module blocker checkboxes */}
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Blocked Sub-Part Features ({options.blockedModules.length}/{ALL_FEATURE_MODULES.length})
              </div>
              <div className="grid max-h-48 grid-cols-1 gap-1 overflow-y-auto pr-1">
                {ALL_FEATURE_MODULES.map((mod) => {
                  const blocked = options.blockedModules.includes(mod.id);
                  return (
                    <label
                      key={mod.id}
                      className={`flex cursor-pointer items-center justify-between rounded-md border px-2 py-1.5 text-[11px] transition ${
                        blocked
                          ? 'border-rose-500/30 bg-rose-950/25 text-rose-200'
                          : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium">{mod.label}</div>
                        <div className="truncate text-[9px] text-slate-500">{mod.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={blocked}
                        onChange={() => toggleBlockedModule(mod.id)}
                        className="h-3.5 w-3.5 shrink-0 accent-rose-500"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Resultant Part Property Overrides */}
            <div className="space-y-2.5 border-t border-slate-800 pt-2.5">
              <label className="flex cursor-pointer items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                  Resultant Part Properties
                </span>
                <input
                  type="checkbox"
                  checked={prop.enabled}
                  onChange={(e) =>
                    onChangeOptions({
                      ...options,
                      propertyOverrides: { ...prop, enabled: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>

              <div>
                <div className="mb-1 flex justify-between text-[10px] text-slate-400">
                  <span>Mass Override (t, -1 = auto)</span>
                  {definition && <span className="font-mono">Auto {definition.computedMass.toFixed(2)}t</span>}
                </div>
                <input
                  type="number"
                  step={0.05}
                  value={options.massOverride}
                  onChange={(e) =>
                    onChangeOptions({ ...options, massOverride: Number.parseFloat(e.target.value) })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {prop.enabled && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Heat Limit (°C)</label>
                      <input
                        type="number"
                        step={100}
                        value={prop.heatTolerance}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, heatTolerance: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Drag Mult.</label>
                      <input
                        type="number"
                        step={0.1}
                        value={prop.dragMultiplier}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, dragMultiplier: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Impact (m/s)</label>
                      <input
                        type="number"
                        step={1}
                        value={prop.impactTolerance}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, impactTolerance: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Fuel Cap.</label>
                      <input
                        type="number"
                        step={1}
                        value={prop.fuelCapacity}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, fuelCapacity: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Max Torque</label>
                      <input
                        type="number"
                        step={1}
                        value={prop.maxTorque}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, maxTorque: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] text-slate-400">Electric Cap.</label>
                      <input
                        type="number"
                        step={5}
                        value={prop.electricCapacity}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, electricCapacity: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                      />
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                    <span>Override Center of Mass</span>
                    <input
                      type="checkbox"
                      checked={prop.centerOfMassEnabled}
                      onChange={(e) =>
                        onChangeOptions({
                          ...options,
                          propertyOverrides: { ...prop, centerOfMassEnabled: e.target.checked },
                        })
                      }
                      className="h-3.5 w-3.5 accent-sky-500"
                    />
                  </label>
                  {prop.centerOfMassEnabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step={0.05}
                        value={prop.centerOfMassX}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, centerOfMassX: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                        placeholder="CoM X"
                      />
                      <input
                        type="number"
                        step={0.05}
                        value={prop.centerOfMassY}
                        onChange={(e) =>
                          onChangeOptions({
                            ...options,
                            propertyOverrides: { ...prop, centerOfMassY: Number.parseFloat(e.target.value) || 0 },
                          })
                        }
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                        placeholder="CoM Y"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Configurable Animations */}
        {tab === 'anims' && (
          <div className="space-y-3">
            <div className="text-[11px] leading-relaxed text-slate-400">
              Define simple animations and press <strong className="text-sky-300">Deploy</strong> on the canvas to preview live.
            </div>

            <div className="grid grid-cols-4 gap-1">
              {(['Extend', 'Grow', 'Rotate', 'Pulse'] as AnimationType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => addAnimation(type)}
                  className="flex items-center justify-center gap-0.5 rounded-md border border-sky-500/30 bg-sky-500/10 py-1.5 text-[10px] font-medium text-sky-300 hover:bg-sky-500/20"
                >
                  <Plus className="h-3 w-3" />
                  {type}
                </button>
              ))}
            </div>

            {options.animations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 px-3 py-6 text-center text-xs text-slate-500">
                No animations yet. Add an <strong>Extend</strong> (panels/booms) or <strong>Grow</strong> (inflatables) channel above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {options.animations.map((anim, idx) => (
                  <div
                    key={anim.id + idx}
                    className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={anim.id}
                        onChange={(e) => updateAnimation(idx, { id: e.target.value })}
                        className="flex-1 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-sky-300 focus:border-sky-500 focus:outline-none"
                      />
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                        {anim.type}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeAnimation(idx)}
                        className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Target Part</label>
                        <select
                          value={anim.targetSubPartIndex}
                          onChange={(e) =>
                            updateAnimation(idx, { targetSubPartIndex: Number(e.target.value) })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100"
                        >
                          <option value={-1}>All Sub-Parts</option>
                          {(definition?.subParts ?? []).map((s) => (
                            <option key={s.index} value={s.index}>
                              #{s.index} {s.partName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Trigger</label>
                        <select
                          value={anim.trigger}
                          onChange={(e) =>
                            updateAnimation(idx, { trigger: e.target.value as AnimationTrigger })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100"
                        >
                          <option value="OnUse">OnUse</option>
                          <option value="OnStage">OnStage</option>
                          <option value="ManualToggle">ManualToggle</option>
                          <option value="Loop">Loop</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Duration (s)</label>
                        <input
                          type="number"
                          step={0.1}
                          min={0.15}
                          value={anim.durationSeconds}
                          onChange={(e) =>
                            updateAnimation(idx, {
                              durationSeconds: Math.max(0.15, Number.parseFloat(e.target.value) || 1),
                            })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Easing</label>
                        <select
                          value={anim.easing}
                          onChange={(e) =>
                            updateAnimation(idx, { easing: e.target.value as AnimationEasing })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-100"
                        >
                          <option value="Linear">Linear</option>
                          <option value="EaseInOut">EaseInOut</option>
                          <option value="EaseOutCubic">EaseOutCubic</option>
                          <option value="EaseOutBack">EaseOutBack</option>
                        </select>
                      </div>
                    </div>

                    {anim.type === 'Extend' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="text-[9px] uppercase text-slate-500">Offset X (m)</label>
                          <input
                            type="number"
                            step={0.1}
                            value={anim.extendOffset.x}
                            onChange={(e) =>
                              updateAnimation(idx, {
                                extendOffset: {
                                  x: Number.parseFloat(e.target.value) || 0,
                                  y: anim.extendOffset.y,
                                },
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] uppercase text-slate-500">Offset Y (m)</label>
                          <input
                            type="number"
                            step={0.1}
                            value={anim.extendOffset.y}
                            onChange={(e) =>
                              updateAnimation(idx, {
                                extendOffset: {
                                  x: anim.extendOffset.x,
                                  y: Number.parseFloat(e.target.value) || 0,
                                },
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                        </div>
                      </div>
                    )}

                    {anim.type === 'Grow' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="text-[9px] uppercase text-slate-500">To Scale X</label>
                          <input
                            type="number"
                            step={0.1}
                            min={0.1}
                            value={anim.toScale.x}
                            onChange={(e) =>
                              updateAnimation(idx, {
                                toScale: {
                                  x: Math.max(0.1, Number.parseFloat(e.target.value) || 1),
                                  y: anim.toScale.y,
                                },
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] uppercase text-slate-500">To Scale Y</label>
                          <input
                            type="number"
                            step={0.1}
                            min={0.1}
                            value={anim.toScale.y}
                            onChange={(e) =>
                              updateAnimation(idx, {
                                toScale: {
                                  x: anim.toScale.x,
                                  y: Math.max(0.1, Number.parseFloat(e.target.value) || 1),
                                },
                              })
                            }
                            className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                          />
                        </div>
                      </div>
                    )}

                    {anim.type === 'Rotate' && (
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Rotate Delta (°)</label>
                        <input
                          type="number"
                          step={5}
                          value={anim.rotateDegrees}
                          onChange={(e) =>
                            updateAnimation(idx, { rotateDegrees: Number.parseFloat(e.target.value) || 0 })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                        />
                      </div>
                    )}

                    {anim.type === 'Pulse' && (
                      <div>
                        <label className="text-[9px] uppercase text-slate-500">Pulse Amplitude</label>
                        <input
                          type="number"
                          step={0.02}
                          min={0.01}
                          max={0.5}
                          value={anim.pulseAmplitude}
                          onChange={(e) =>
                            updateAnimation(idx, { pulseAmplitude: Number.parseFloat(e.target.value) || 0.08 })
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[11px] text-slate-100"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: General Options, Metadata & Overlap */}
        {tab === 'options' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 px-2.5 py-2 text-[11px] text-sky-200">
              Runtime SFS ID:{' '}
              <code className="font-mono font-semibold text-sky-300">
                {definition?.runtimePartName ?? `cp_${options.partId || 'part'}`}
              </code>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">OwnerModId</label>
                <input
                  type="text"
                  value={options.ownerModId}
                  onChange={(e) => onChangeOptions({ ...options, ownerModId: e.target.value })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">PartId</label>
                <input
                  type="text"
                  value={options.partId}
                  onChange={(e) => onChangeOptions({ ...options, partId: e.target.value })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">DisplayName</label>
              <input
                type="text"
                value={options.displayName}
                onChange={(e) => onChangeOptions({ ...options, displayName: e.target.value })}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">Category</label>
                <input
                  type="text"
                  value={options.category}
                  onChange={(e) => onChangeOptions({ ...options, category: e.target.value })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">AnchorMode</label>
                <select
                  value={options.anchorMode}
                  onChange={(e) =>
                    onChangeOptions({ ...options, anchorMode: e.target.value as CompositeAnchorMode })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                >
                  <option value={CompositeAnchorMode.Centroid}>Centroid</option>
                  <option value={CompositeAnchorMode.BottomCenter}>BottomCenter</option>
                  <option value={CompositeAnchorMode.RootPart}>RootPart</option>
                </select>
              </div>
            </div>

            <div className="space-y-1 border-t border-slate-800 pt-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Overlap Settings</div>
              <select
                value={settings.OverlapScope}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    OverlapScope: Number(e.target.value) as CompositeOverlapScope,
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100"
              >
                <option value={CompositeOverlapScope.CompositePartsOnly}>1 — CompositePartsOnly</option>
                <option value={CompositeOverlapScope.AllParts}>0 — AllParts (Global)</option>
              </select>
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                <span>AllowOverlapWithoutClippingCheat</span>
                <input
                  type="checkbox"
                  checked={settings.AllowOverlapWithoutClippingCheat}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, AllowOverlapWithoutClippingCheat: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                <span>ConnectSurfacesOnOverlap</span>
                <input
                  type="checkbox"
                  checked={settings.ConnectSurfacesOnOverlap}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, ConnectSurfacesOnOverlap: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-sky-500"
                />
              </label>
            </div>

            {/* CustomMetadata */}
            <div className="space-y-1.5 border-t border-slate-800 pt-2">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CustomMetadata</div>
              {Object.entries(options.customMetadata).map(([k, v]) => (
                <div key={k} className="flex items-center gap-1">
                  <code className="flex-1 truncate rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[11px] text-sky-300">
                    {k}
                  </code>
                  <input
                    type="text"
                    value={v}
                    onChange={(e) =>
                      onChangeOptions({
                        ...options,
                        customMetadata: { ...options.customMetadata, [k]: e.target.value },
                      })
                    }
                    className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => removeMetadata(k)}
                    className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="key"
                  value={newMetaKey}
                  onChange={(e) => setNewMetaKey(e.target.value)}
                  className="w-1/2 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200 placeholder:text-slate-600"
                />
                <input
                  type="text"
                  placeholder="value"
                  value={newMetaVal}
                  onChange={(e) => setNewMetaVal(e.target.value)}
                  className="w-1/2 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200 placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={addMetadata}
                  className="rounded bg-slate-800 p-1 text-sky-300 hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenSimulator}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-200 transition hover:bg-sky-500/25"
            >
              <PlayCircle className="h-4 w-4" />
              Open Activation Simulator
            </button>
          </div>
        )}

        {/* TAB 4: Export Manifest, C# Registration & Runtime C# Extension */}
        {tab === 'export' && (
          <div className="flex h-full flex-col gap-2">
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ['manifest', '.composite.json'],
                  ['csharp', '_Registration.cs'],
                  ['runtime', 'Blocker+Animator.cs'],
                  ['blueprint', '.bp Blueprint'],
                  ['settings', 'settings.json'],
                ] as const
              ).map(([fmt, label]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setExportFormat(fmt)}
                  className={`rounded-md border px-2 py-1.5 font-mono text-[10px] transition ${
                    exportFormat === fmt
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  } ${fmt === 'settings' ? 'col-span-2' : ''}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="truncate font-mono text-slate-300">{generated.filename}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 transition hover:bg-slate-700"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(generated.filename, generated.content, generated.mime)}
                  className="flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-sky-500"
                >
                  <Download className="h-3 w-3" />
                  Save
                </button>
              </div>
            </div>

            <pre className="min-h-[300px] flex-1 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-slate-200">
              {generated.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
