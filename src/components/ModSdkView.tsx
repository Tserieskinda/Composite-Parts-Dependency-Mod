import React, { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { MOD_PROJECT_FILES } from '../lib/modProjectFiles';

export const ModSdkView: React.FC = () => {
  const [selectedPath, setSelectedPath] = useState<string>(MOD_PROJECT_FILES[6].path);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState('');

  const filteredFiles = MOD_PROJECT_FILES.filter(
    (f) =>
      f.path.toLowerCase().includes(filter.toLowerCase()) ||
      f.role.toLowerCase().includes(filter.toLowerCase())
  );

  const activeFile =
    MOD_PROJECT_FILES.find((f) => f.path === selectedPath) ?? MOD_PROJECT_FILES[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* File Tree */}
      <aside className="rounded-lg border border-slate-800 bg-[#111622] lg:col-span-4">
        <div className="border-b border-slate-800 p-4">
          <h2 className="text-base font-semibold text-white">Rider Solution Files</h2>
          <p className="mt-1 text-xs text-slate-400">
            {MOD_PROJECT_FILES.length} files · .NET Framework 4.8 · C# 7.3
          </p>
          <div className="mt-3">
            <label htmlFor="sdk-file-filter" className="sr-only">
              Filter solution files
            </label>
            <input
              id="sdk-file-filter"
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter files..."
              className="w-full rounded border border-slate-800 bg-[#0B0E14] px-3 py-1.5 text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-[600px] divide-y divide-slate-800/70 overflow-y-auto">
          {filteredFiles.map((file) => {
            const isActive = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                  isActive ? 'bg-cyan-500/10 text-white' : 'text-slate-300 hover:bg-slate-800/40'
                }`}
              >
                <FileCode2
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    isActive ? 'text-cyan-400' : 'text-slate-500'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-xs font-medium">{file.path}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs text-slate-400">{file.role}</div>
                </div>
              </button>
            );
          })}
          {filteredFiles.length === 0 && (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              No solution files match &ldquo;{filter}&rdquo;.
            </div>
          )}
        </div>
      </aside>

      {/* Code Viewer */}
      <section className="flex flex-col rounded-lg border border-slate-800 bg-[#090C12] lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-[#111622] px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="truncate font-mono text-sm font-semibold text-white">
              {activeFile.path}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">{activeFile.role}</p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded border border-slate-700 bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/60 hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy File'}
          </button>
        </div>

        <pre className="max-h-[620px] flex-1 overflow-auto p-5 font-mono text-xs leading-relaxed text-slate-200">
          <code>{activeFile.content}</code>
        </pre>
      </section>
    </div>
  );
};
