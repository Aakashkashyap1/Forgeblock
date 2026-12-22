import { AlertOctagon, RotateCcw, ShieldCheck } from 'lucide-react';
import type { EngineConfig } from '../engine/types';

interface EngineBlownModalProps {
  engine: EngineConfig;
  peakRpm: number;
  stressPct: number;
  onRebuild: () => void;
  onReinforceAndRebuild: () => void;
}

export function EngineBlownModal({
  engine,
  peakRpm,
  stressPct,
  onRebuild,
  onReinforceAndRebuild,
}: EngineBlownModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Engine Failure"
        className="w-full max-w-md bg-[#171214] border border-rose-700/70 rounded-lg p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start gap-3">
          <AlertOctagon className="w-7 h-7 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-2xl font-bold text-rose-400 tracking-wide">
              BLOCK FAILURE
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {engine.name} threw a connecting rod under sustained overload.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-center font-mono-num">
          <div className="bg-[#0f0b0c] border border-rose-900/50 rounded p-3">
            <div className="text-[10px] uppercase text-slate-400">Peak RPM</div>
            <div className="text-xl font-bold text-slate-100">{Math.round(peakRpm).toLocaleString()}</div>
          </div>
          <div className="bg-[#0f0b0c] border border-rose-900/50 rounded p-3">
            <div className="text-[10px] uppercase text-slate-400">Peak Stress</div>
            <div className="text-xl font-bold text-rose-400">{Math.round(stressPct)}%</div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onReinforceAndRebuild}
            className="w-full flex items-center justify-center gap-2 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider rounded cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Upgrade Internals &amp; Rebuild
          </button>
          <button
            type="button"
            onClick={onRebuild}
            className="w-full flex items-center justify-center gap-2 py-2.5 bg-[#231b1d] hover:bg-[#302427] text-slate-100 border border-slate-700 text-xs font-medium rounded cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Rebuild Same Spec
          </button>
        </div>
      </div>
    </div>
  );
}
