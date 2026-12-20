import React, { useState } from 'react';
import { CheckCircle2, Rocket, Trash2, X, XCircle, Zap } from 'lucide-react';
import {
  ActivationLogEntry,
  CompositePartDefinition,
  CompositePartsSettingsData,
} from '../core/types';
import {
  shouldAllowOverlapWithoutCheat,
  shouldConnectSurfacesOnOverlap,
} from '../core/blueprintCompiler';

interface ActivationSimulatorProps {
  isOpen: boolean;
  onClose: () => void;
  definition: CompositePartDefinition | null;
  settings: CompositePartsSettingsData;
}

export const ActivationSimulator: React.FC<ActivationSimulatorProps> = ({
  isOpen,
  onClose,
  definition,
  settings,
}) => {
  const [altitudeKm, setAltitudeKm] = useState(42);
  const [selectedSubPart, setSelectedSubPart] = useState<string>('Probe');
  const [totalScience, setTotalScience] = useState(0);
  const [logs, setLogs] = useState<ActivationLogEntry[]>([]);

  if (!isOpen) return null;

  const scienceYield = Number.parseFloat(definition?.customMetadata.scienceYield ?? '25') || 25;

  const triggerActivation = (fromStaging: boolean, actionId: string) => {
    if (!definition) return;
    const altMeters = altitudeKm * 1000;
    const reward = altMeters >= 30000 ? scienceYield : Math.max(1, Math.round(scienceYield * 0.32));
    const nextTotal = totalScience + reward;
    setTotalScience(nextTotal);

    const message =
      altMeters >= 30000
        ? `${definition.displayName}: +${reward} Science collected! (Total: ${nextTotal})`
        : `Low altitude (${altitudeKm} km < 30 km): +${reward} baseline Science (Total: ${nextTotal})`;

    const entry: ActivationLogEntry = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date().toLocaleTimeString(),
      actionId,
      fromStaging,
      altitudeMeters: altMeters,
      reward,
      totalScience: nextTotal,
      hitPartName: fromStaging ? null : selectedSubPart,
      message,
    };

    setLogs((prev) => [entry, ...prev].slice(0, 18));
  };

  const partAllows = definition?.allowOverlapWithoutClippingCheat ?? true;
  const partConnects = definition?.connectSurfacesOnOverlap ?? true;

  const overlapMatrix = [
    {
      pair: 'Composite + Vanilla',
      allow: shouldAllowOverlapWithoutCheat(settings, true, partAllows, false, false),
      connect: shouldConnectSurfacesOnOverlap(settings, true, partConnects, false, false),
    },
    {
      pair: 'Composite + Composite',
      allow: shouldAllowOverlapWithoutCheat(settings, true, partAllows, true, partAllows),
      connect: shouldConnectSurfacesOnOverlap(settings, true, partConnects, true, partConnects),
    },
    {
      pair: 'Vanilla + Vanilla',
      allow: shouldAllowOverlapWithoutCheat(settings, false, false, false, false),
      connect: shouldConnectSurfacesOnOverlap(settings, false, false, false, false),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Rocket className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Runtime Activation &amp; Overlap Simulator
              </h2>
              <p className="text-[11px] text-slate-400">
                Simulates <code className="text-sky-300">CareerScienceExampleMod</code> &amp;{' '}
                <code className="text-sky-300">OverlapClipPatches</code> without Unity/SFS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
          {/* Activation Tester */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                SubscribeActivation(&quot;{definition?.partId ?? 'part'}&quot;)
              </span>
              <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
                {totalScience} Sci
              </span>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-400">Rocket Altitude</span>
                <span className="font-mono text-slate-200">
                  {altitudeKm} km {altitudeKm >= 30 ? '(Space)' : '(Atmosphere)'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={120}
                value={altitudeKm}
                onChange={(e) => setAltitudeKm(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">
                Simulated Hit Sub-Part Polygon
              </label>
              <select
                value={selectedSubPart}
                onChange={(e) => setSelectedSubPart(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {(definition?.subParts ?? []).map((s) => (
                  <option key={s.index} value={`#${s.index} ${s.partName}`}>
                    #{s.index} {s.partName}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => triggerActivation(false, 'use')}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-sky-500"
              >
                <Zap className="h-3.5 w-3.5" />
                Click Use
              </button>
              <button
                type="button"
                onClick={() => triggerActivation(true, 'stage')}
                disabled={!definition?.stageable}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-40"
              >
                <Rocket className="h-3.5 w-3.5" />
                Trigger Stage
              </button>
            </div>

            <div className="space-y-1 text-[10px] text-slate-500">
              <div>
                CosmeticOnly:{' '}
                <span className="font-mono text-emerald-300">
                  {definition?.cosmeticOnly ? 'true (visual shell)' : 'false'}
                </span>{' '}
                • Blocked:{' '}
                <span className="font-mono text-rose-300">
                  {definition?.blockedModules.length ?? 0} modules
                </span>
              </div>
              <div>
                ForwardSubPartUseEvents:{' '}
                <span className="font-mono text-slate-300">
                  {definition?.forwardSubPartUseEvents ? 'true' : 'false'}
                </span>{' '}
                • Stageable:{' '}
                <span className="font-mono text-slate-300">
                  {definition?.stageable ? 'true' : 'false'}
                </span>
              </div>
            </div>
          </div>

          {/* Overlap Rule Matrix */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="text-xs font-semibold text-slate-200">
              VAB Overlap Matrix (Cheat OFF)
            </div>
            <div className="text-[11px] text-slate-400">
              Global Scope:{' '}
              <code className="text-sky-300">
                {settings.OverlapScope === 1 ? 'CompositePartsOnly' : 'AllParts'}
              </code>{' '}
              • Global Allow:{' '}
              <code className="text-sky-300">
                {settings.AllowOverlapWithoutClippingCheat ? 'true' : 'false'}
              </code>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Part Pair</th>
                    <th className="px-2 py-2 text-center">Full Color</th>
                    <th className="px-2 py-2 text-center">Surface Joint</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {overlapMatrix.map((row) => (
                    <tr key={row.pair} className="bg-slate-950/40">
                      <td className="px-3 py-2 font-medium text-slate-200">{row.pair}</td>
                      <td className="px-2 py-2 text-center">
                        {row.allow ? (
                          <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-400" />
                        ) : (
                          <XCircle className="mx-auto h-4 w-4 text-slate-600" />
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        {row.connect ? (
                          <CheckCircle2 className="mx-auto h-4 w-4 text-sky-400" />
                        ) : (
                          <XCircle className="mx-auto h-4 w-4 text-slate-600" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Activation Event Log */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:col-span-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                CompositePartContext Dispatch Log
              </span>
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLogs([]);
                    setTotalScience(0);
                  }}
                  className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>

            {logs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 py-5 text-center text-xs text-slate-500">
                Click &quot;Click Use&quot; or &quot;Trigger Stage&quot; above to inspect the dispatched{' '}
                <code>CompositePartContext</code>.
              </div>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/70 px-3 py-1.5 font-mono text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">[{log.timestamp}]</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] ${
                          log.fromStaging
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {log.actionId}
                      </span>
                      <span className="text-slate-200">{log.message}</span>
                    </div>
                    {log.hitPartName && (
                      <span className="text-[10px] text-slate-400">Hit: {log.hitPartName}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
