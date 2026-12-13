import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { CompiledCompositePart, CompositePartConfig } from '../lib/sfsBlueprint';
import { generateCompositeManifestJson, generateDependentModSnippet } from '../lib/sfsBlueprint';

interface DependentExampleViewProps {
  compiled: CompiledCompositePart;
  config: CompositePartConfig;
}

export const DependentExampleView: React.FC<DependentExampleViewProps> = ({
  compiled,
  config,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);

  const csharpSnippet = generateDependentModSnippet(compiled, config);
  const manifestJson = generateCompositeManifestJson(config);

  const copyText = async (text: string, which: 'code' | 'manifest') => {
    await navigator.clipboard.writeText(text);
    if (which === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } else {
      setCopiedManifest(true);
      setTimeout(() => setCopiedManifest(false), 1600);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-slate-800 bg-[#111622] p-6">
        <h2 className="text-xl font-semibold text-white">
          Using CompositeParts as a Dependency
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
          Instead of shipping Unity AssetBundles for every custom experiment or payload, dependent
          mods declare <code className="text-cyan-300">&quot;CompositeParts&quot;: &quot;1.0.0&quot;</code> in{' '}
          <code className="text-cyan-300">Mod.Dependencies</code> and register a BP-edited blueprint
          JSON at runtime. CompositeParts merges the {compiled.subParts.length} sub-parts into one
          atomic <code className="text-cyan-300">{compiled.runtimePartName}</code> part and routes
          use/activation callbacks back to your mod.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-800 pt-5 md:grid-cols-3">
          <div>
            <div className="text-xs font-medium text-slate-400">01. Declare Dependency</div>
            <p className="mt-1 text-sm text-slate-200">
              ModLoader guarantees CompositeParts initializes first and loads Harmony hooks before
              your mod&apos;s <code className="text-xs text-cyan-300">Load()</code> runs.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">02. Register Blueprint</div>
            <p className="mt-1 text-sm text-slate-200">
              Pass any <code className="text-xs text-cyan-300">.bp</code> or{' '}
              <code className="text-xs text-cyan-300">Blueprint.txt</code> file along with anchor mode
              and category metadata.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-400">03. Subscribe to Events</div>
            <p className="mt-1 text-sm text-slate-200">
              Listen via <code className="text-xs text-cyan-300">SubscribeActivation</code> to award
              career science, trigger experiments, or toggle custom logic.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col rounded-lg border border-slate-800 bg-[#090C12] lg:col-span-8">
          <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-[#111622] px-5 py-3">
            <div>
              <h3 className="font-mono text-sm font-semibold text-white">
                Generated Dependent Mod C# ({config.ownerModId || 'CareerScienceMod'})
              </h3>
              <p className="text-xs text-slate-400">
                Synced with your active Workbench blueprint &amp; hook configuration
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText(csharpSnippet, 'code')}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60"
            >
              {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedCode ? 'Copied' : 'Copy C#'}
            </button>
          </div>
          <pre className="max-h-[520px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-200">
            <code>{csharpSnippet}</code>
          </pre>
        </section>

        <section className="flex flex-col rounded-lg border border-slate-800 bg-[#090C12] lg:col-span-4">
          <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-[#111622] px-5 py-3">
            <div>
              <h3 className="font-mono text-sm font-semibold text-white">
                {config.partId}.composite.json
              </h3>
              <p className="text-xs text-slate-400">Optional codeless pack manifest</p>
            </div>
            <button
              type="button"
              onClick={() => copyText(manifestJson, 'manifest')}
              className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60"
            >
              {copiedManifest ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedManifest ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="max-h-[520px] overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-200">
            <code>{manifestJson}</code>
          </pre>
        </section>
      </div>
    </div>
  );
};
