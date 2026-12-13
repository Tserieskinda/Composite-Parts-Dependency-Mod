import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  compileBlueprintToComposite,
  generateCompositeManifestJson,
  generateDependentModSnippet,
  parseSfsBlueprint,
  type CompositePartConfig,
} from './lib/sfsBlueprint';
import { BLUEPRINT_PRESETS, type BlueprintPreset } from './lib/presets';
import { MOD_PROJECT_FILES } from './lib/modProjectFiles';
import { buildZip } from './lib/zipBuilder';
import { WorkbenchView } from './components/WorkbenchView';
import { ModSdkView } from './components/ModSdkView';
import { DependentExampleView } from './components/DependentExampleView';
import { JetBrainsSetupView } from './components/JetBrainsSetupView';

type ActiveSection = 'workbench' | 'sdk' | 'example' | 'setup';

export default function App() {
  const initialPreset = BLUEPRINT_PRESETS[0];

  const [section, setSection] = useState<ActiveSection>('workbench');
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [blueprintText, setBlueprintText] = useState<string>(initialPreset.blueprintJson);
  const [blueprintError, setBlueprintError] = useState<string | null>(null);
  const [config, setConfig] = useState<CompositePartConfig>(initialPreset.defaultConfig);

  const parsedBlueprint = useMemo(() => {
    return parseSfsBlueprint(blueprintText);
  }, [blueprintText]);

  const compiled = useMemo(() => {
    return compileBlueprintToComposite(parsedBlueprint, config);
  }, [parsedBlueprint, config]);

  const handleSelectPreset = (preset: BlueprintPreset) => {
    setActivePresetId(preset.id);
    setBlueprintText(preset.blueprintJson);
    setConfig(preset.defaultConfig);
    setBlueprintError(null);
  };

  const handleApplyBlueprintText = (nextText: string) => {
    try {
      parseSfsBlueprint(nextText);
      setBlueprintText(nextText);
      setBlueprintError(null);
    } catch (err) {
      setBlueprintError(err instanceof Error ? err.message : 'Invalid SFS Blueprint JSON.');
    }
  };

  const handleDownloadRiderZip = () => {
    const entries = MOD_PROJECT_FILES.map((file) => ({
      path: `sfs-composite-parts-mod/${file.path}`,
      content: file.content,
    }));

    // Include the active workbench custom part blueprint, manifest, and generated C# stub
    entries.push({
      path: `sfs-composite-parts-mod/ExportedPart/${config.partId}.bp`,
      content: blueprintText,
    });
    entries.push({
      path: `sfs-composite-parts-mod/ExportedPart/${config.partId}.composite.json`,
      content: generateCompositeManifestJson(config),
    });
    entries.push({
      path: `sfs-composite-parts-mod/ExportedPart/${config.partId}_Registration.cs`,
      content: generateDependentModSnippet(compiled, config),
    });

    const zipBytes = buildZip(entries);
    const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'CompositeParts-RiderProject.zip';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800 bg-[#0B0E14]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-8 gap-y-2.5 px-4 py-3 sm:px-6 lg:flex-nowrap lg:py-4">
          <a
            href="#workbench"
            onClick={(e) => {
              e.preventDefault();
              setSection('workbench');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            CompositeParts
          </a>

          <nav
            aria-label="Primary"
            className="order-3 flex w-full items-center gap-5 overflow-x-auto pb-0.5 lg:order-2 lg:w-auto lg:gap-6 lg:pb-0"
          >
            {(
              [
                { id: 'workbench', label: 'Workbench' },
                { id: 'sdk', label: 'C# Mod SDK' },
                { id: 'example', label: 'Dependent Example' },
                { id: 'setup', label: 'JetBrains Setup' },
              ] as { id: ActiveSection; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-xs font-medium transition-colors sm:text-sm ${
                  section === item.id
                    ? 'border-cyan-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="order-2 shrink-0 lg:order-3">
            <button
              type="button"
              onClick={handleDownloadRiderZip}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-500 sm:gap-2 sm:px-4 sm:py-2"
            >
              <Download className="h-3.5 w-3.5" />
              Download Rider Project
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {section === 'workbench' && (
          <WorkbenchView
            activePresetId={activePresetId}
            onSelectPreset={handleSelectPreset}
            blueprintText={blueprintText}
            blueprintError={blueprintError}
            onApplyBlueprintText={handleApplyBlueprintText}
            config={config}
            onConfigChange={setConfig}
            compiled={compiled}
          />
        )}

        {section === 'sdk' && <ModSdkView />}

        {section === 'example' && (
          <DependentExampleView compiled={compiled} config={config} />
        )}

        {section === 'setup' && (
          <JetBrainsSetupView onDownloadZip={handleDownloadRiderZip} />
        )}
      </main>
    </div>
  );
}
