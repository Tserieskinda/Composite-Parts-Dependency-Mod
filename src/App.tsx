import React, { useMemo, useState } from 'react';
import { AlertTriangle, Boxes, PlayCircle, Upload } from 'lucide-react';
import { BLUEPRINT_PRESETS } from './data/presets';
import { compileBlueprint } from './core/blueprintCompiler';
import {
  CompositeOverlapScope,
  CompositePartOptions,
  CompositePartsSettingsData,
  RawBlueprintJson,
} from './core/types';
import { BlueprintCanvas } from './components/BlueprintCanvas';
import { PartInspector } from './components/PartInspector';
import { ExportPanel } from './components/ExportPanel';
import { ActivationSimulator } from './components/ActivationSimulator';

const INITIAL_PRESET = BLUEPRINT_PRESETS[0];

export default function App() {
  const [activePresetId, setActivePresetId] = useState(INITIAL_PRESET.id);
  const [blueprintJson, setBlueprintJson] = useState(() =>
    JSON.stringify(INITIAL_PRESET.blueprint, null, 2)
  );
  const [options, setOptions] = useState<CompositePartOptions>(INITIAL_PRESET.options);
  const [settings, setSettings] = useState<CompositePartsSettingsData>({
    ConfigVersion: 2,
    AllowOverlapWithoutClippingCheat: true,
    OverlapScope: CompositeOverlapScope.CompositePartsOnly,
    ConnectSurfacesOnOverlap: true,
    PreservePartClippingCheatFlag: true,
  });
  const [selectedPartIndex, setSelectedPartIndex] = useState<number | null>(0);
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const compilation = useMemo(
    () => compileBlueprint(blueprintJson, options),
    [blueprintJson, options]
  );

  const handleLoadPreset = (presetId: string) => {
    const preset = BLUEPRINT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setBlueprintJson(JSON.stringify(preset.blueprint, null, 2));
    setOptions({ ...preset.options, customMetadata: { ...preset.options.customMetadata } });
    setSelectedPartIndex(0);
  };

  const handleMovePart = (index: number, newWorldX: number, newWorldY: number) => {
    try {
      const parsed = JSON.parse(blueprintJson) as RawBlueprintJson;
      if (!parsed || !Array.isArray(parsed.parts) || !parsed.parts[index]) return;
      parsed.parts[index] = {
        ...parsed.parts[index],
        p: { x: newWorldX, y: newWorldY },
      };
      setBlueprintJson(JSON.stringify(parsed, null, 2));
    } catch {
      // Ignore while JSON is temporarily malformed in raw editor
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text) return;
      const baseName = file.name.replace(/\.(bp|txt|json)$/i, '');
      setBlueprintJson(text);
      setOptions((prev) => ({
        ...prev,
        partId: baseName.toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
        displayName: baseName.replace(/[_-]+/g, ' '),
        blueprintFile: file.name,
      }));
      setActivePresetId('custom');
      setSelectedPartIndex(0);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top App Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-100">
                CompositeParts Blueprint Studio
              </h1>
              <p className="text-[11px] text-slate-400">
                Web port of the SFS <code className="text-sky-300">BlueprintCompiler</code>, manifest builder &amp; activation workbench
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activePresetId}
              onChange={(e) => handleLoadPreset(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              {BLUEPRINT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.subtitle})
                </option>
              ))}
              {activePresetId === 'custom' && <option value="custom">Imported Blueprint</option>}
            </select>

            <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700">
              <Upload className="h-3.5 w-3.5 text-sky-400" />
              Import .bp
              <input
                type="file"
                accept=".bp,.txt,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => setSimulatorOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-500"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              Simulate
            </button>
          </div>
        </div>
      </header>

      {/* Connectivity Warning Banner */}
      {compilation.validationWarning && (
        <div className="border-b border-amber-500/30 bg-amber-950/50 px-4 py-2">
          <div className="mx-auto flex max-w-[1600px] items-center gap-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>{compilation.validationWarning}</span>
          </div>
        </div>
      )}

      {/* Main 3-Column Workbench */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-3 p-3 lg:h-[calc(100vh-65px)] lg:grid-cols-[310px_minmax(0,1fr)_340px]">
        <PartInspector
          blueprintJson={blueprintJson}
          onChangeBlueprintJson={setBlueprintJson}
          definition={compilation.definition}
          selectedPartIndex={selectedPartIndex}
          onSelectPart={setSelectedPartIndex}
        />

        <BlueprintCanvas
          definition={compilation.definition}
          selectedPartIndex={selectedPartIndex}
          onSelectPart={setSelectedPartIndex}
          onMovePart={handleMovePart}
          error={compilation.error}
        />

        <ExportPanel
          options={options}
          onChangeOptions={setOptions}
          settings={settings}
          onChangeSettings={setSettings}
          blueprintJson={blueprintJson}
          definition={compilation.definition}
          onOpenSimulator={() => setSimulatorOpen(true)}
        />
      </main>

      <ActivationSimulator
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        definition={compilation.definition}
        settings={settings}
      />
    </div>
  );
}
