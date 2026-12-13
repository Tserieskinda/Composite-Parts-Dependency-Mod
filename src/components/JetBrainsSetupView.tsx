import React from 'react';
import { Download } from 'lucide-react';

interface JetBrainsSetupViewProps {
  onDownloadZip: () => void;
}

const REQUIRED_DLLS = [
  '0Harmony.dll',
  'Assembly-CSharp.dll',
  'Newtonsoft.Json.dll',
  'UnityEngine.dll',
  'UnityEngine.CoreModule.dll',
  'UnityEngine.Physics2DModule.dll',
  'UnityEngine.UI.dll',
  'UnityEngine.UIModule.dll',
];

export const JetBrainsSetupView: React.FC<JetBrainsSetupViewProps> = ({ onDownloadZip }) => {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-[#111622] p-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Compiling in JetBrains Rider</h2>
          <p className="mt-1 text-sm text-slate-300">
            The exported solution targets <span className="font-mono text-cyan-300">.NET Framework 4.8</span>{' '}
            and <span className="font-mono text-cyan-300">C# 7.3</span> matching SFS ModLoader.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500"
        >
          <Download className="h-4 w-4" />
          Download Rider Project (.zip)
        </button>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-slate-800 bg-[#111622] p-5">
          <h3 className="text-base font-semibold text-white">01. Extract &amp; Copy SFS Managed Assemblies</h3>
          <p className="mt-1.5 text-sm text-slate-300">
            Unzip <code className="font-mono text-cyan-300">CompositeParts-RiderProject.zip</code>, create a{' '}
            <code className="font-mono text-cyan-300">Dependencies/</code> folder next to{' '}
            <code className="font-mono text-cyan-300">CompositeParts.sln</code>, and copy these files from{' '}
            <code className="font-mono text-slate-200">
              Spaceflight Simulator Game/Spaceflight Simulator_Data/Managed/
            </code>
            :
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {REQUIRED_DLLS.map((dll) => (
              <div
                key={dll}
                className="rounded border border-slate-800 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-200"
              >
                {dll}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111622] p-5">
          <h3 className="text-base font-semibold text-white">02. Configure env.props (Optional Auto-Deploy)</h3>
          <p className="mt-1.5 text-sm text-slate-300">
            Copy <code className="font-mono text-cyan-300">CompositeParts/env.props.example</code> to{' '}
            <code className="font-mono text-cyan-300">CompositeParts/env.props</code> and set{' '}
            <code className="font-mono text-cyan-300">&lt;ModsFolder&gt;</code> to your SFS{' '}
            <code className="font-mono text-slate-200">Mods</code> directory. Building in{' '}
            <span className="font-mono text-slate-200">Release | Any CPU</span> will automatically copy{' '}
            <code className="font-mono text-cyan-300">CompositeParts.dll</code> into your Mods folder.
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#111622] p-5">
          <h3 className="text-base font-semibold text-white">03. Build Solution in JetBrains Rider</h3>
          <p className="mt-1.5 text-sm text-slate-300">
            Open <code className="font-mono text-cyan-300">CompositeParts.sln</code> in JetBrains Rider.
            Ensure your Rider MSBuild version is set to .NET Framework 4.8 Developer Pack (or Mono MSBuild
            on Linux/macOS), switch the configuration dropdown to{' '}
            <span className="font-mono text-slate-200">Release | Any CPU</span>, and run Build Solution.
          </p>
          <div className="mt-3 rounded border border-slate-800 bg-[#0B0E14] p-3 font-mono text-xs text-slate-300">
            Output DLL: CompositeParts/bin/Release/CompositeParts.dll
          </div>
        </div>
      </div>
    </div>
  );
};
