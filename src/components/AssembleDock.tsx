import { Check, Layers, RotateCcw, Wrench } from 'lucide-react';
import { BUILD_STAGES } from '../engine/presets';
import type { CameraView } from '../engine/types';

interface AssembleDockProps {
  assembledStage: number;
  explodeAmount: number;
  cutawayMode: boolean;
  onSetStage: (stage: number) => void;
  onSetExplode: (amount: number) => void;
  onCameraPreset: (view: CameraView) => void;
}

export function AssembleDock({
  assembledStage,
  explodeAmount,
  cutawayMode,
  onSetStage,
  onSetExplode,
  onCameraPreset,
}: AssembleDockProps) {
  const nextStage = BUILD_STAGES.find((s) => s.index === assembledStage + 1);

  return (
    <div className="space-y-3">
      {/* Stage Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {BUILD_STAGES.map((stage) => {
          const done = assembledStage >= stage.index;
          const isNext = assembledStage + 1 === stage.index;
          return (
            <button
              key={stage.key}
              type="button"
              onClick={() => onSetStage(done ? stage.index - 1 : stage.index)}
              className={`text-left px-2.5 py-2 rounded border transition-all cursor-pointer ${
                done
                  ? 'bg-emerald-950/50 border-emerald-600/60 text-emerald-100'
                  : isNext
                  ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                  : 'bg-[#151b24] border-slate-700/70 text-slate-400 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono-num mb-0.5">
                <span>0{stage.index}</span>
                {done ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
              </div>
              <div className="text-xs font-semibold truncate">{stage.shortTitle}</div>
            </button>
          );
        })}
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-700/50">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!nextStage}
            onClick={() => onSetStage(Math.min(6, assembledStage + 1))}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-display font-bold uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
          >
            <Wrench className="w-3.5 h-3.5" />
            {nextStage ? `Install ${nextStage.shortTitle}` : 'Engine Complete'}
          </button>
          <button
            type="button"
            onClick={() => onSetStage(6)}
            className="px-3 py-2 bg-[#1c232e] hover:bg-[#252f3d] text-slate-100 text-xs rounded border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            Assemble All
          </button>
          <button
            type="button"
            onClick={() => onSetStage(0)}
            className="flex items-center gap-1 px-3 py-2 bg-[#1c232e] hover:bg-[#252f3d] text-slate-300 text-xs rounded border border-slate-700 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Strip Down
          </button>
        </div>

        {/* Explode view slider */}
        <div className="flex items-center gap-3 min-w-[200px] flex-1 max-w-xs">
          <Layers className="w-4 h-4 text-slate-400 shrink-0" />
          <label htmlFor="explode-slider" className="text-xs text-slate-300 whitespace-nowrap">
            Explode
          </label>
          <input
            id="explode-slider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={explodeAmount}
            onChange={(e) => onSetExplode(Number(e.target.value))}
            className="dyno-slider"
          />
          <span className="text-xs font-mono-num text-slate-200 w-9 text-right">
            {Math.round(explodeAmount * 100)}%
          </span>
        </div>

        {/* Camera angles */}
        <div className="flex flex-wrap items-center gap-1">
          {(['hero', 'cutaway', 'combustion', 'front', 'side', 'top', 'transmission'] as CameraView[]).map((view) => (
            <button
              key={view}
              type="button"
              onClick={() => onCameraPreset(view)}
              className={`px-2 py-1.5 text-[11px] uppercase tracking-wider border rounded cursor-pointer whitespace-nowrap ${
                view === 'cutaway' && cutawayMode
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                  : 'bg-[#151b24] hover:bg-[#232c3b] text-slate-300 border-slate-700/70'
              }`}
            >
              {view === 'transmission' ? 'Gearbox' : view === 'combustion' ? 'Chamber' : view}
            </button>
          ))}
        </div>
      </div>

      {nextStage && (
        <div className="text-xs text-slate-400">
          <span className="text-amber-400 font-medium">Next step:</span> {nextStage.title} — {nextStage.detail}
        </div>
      )}
    </div>
  );
}
