import { ArrowDown, ArrowUp, Play, RotateCcw } from 'lucide-react';
import { TRANSMISSION_PRESETS } from '../engine/presets';
import { calcGearMaxSpeedsKmh, calcTheoreticalTopSpeedKmh } from '../engine/physics';
import type { EngineConfig, SpeedTestState, TransmissionConfig, TransmissionType } from '../engine/types';

interface SpeedTestDockProps {
  engine: EngineConfig;
  trans: TransmissionConfig;
  speedState: SpeedTestState;
  assembledStage: number;
  onChangeTrans: (next: TransmissionConfig) => void;
  onLaunch: () => void;
  onReset: () => void;
  onShift: (dir: 1 | -1) => void;
  onToggleAutoShift: () => void;
}

export function SpeedTestDock({
  engine,
  trans,
  speedState,
  assembledStage,
  onChangeTrans,
  onLaunch,
  onReset,
  onShift,
  onToggleAutoShift,
}: SpeedTestDockProps) {
  const ready = assembledStage >= 6;
  const theoTop = calcTheoreticalTopSpeedKmh(engine, trans);
  const gearMax = calcGearMaxSpeedsKmh(engine, trans);

  const selectType = (type: TransmissionType) => {
    const preset = TRANSMISSION_PRESETS[type];
    onChangeTrans({
      ...preset,
      vehicleMassKg: trans.vehicleMassKg,
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
      {/* Left: Gearbox & Chassis Setup */}
      <div className="lg:col-span-4 space-y-2">
        <div className="flex items-center gap-1">
          {(Object.keys(TRANSMISSION_PRESETS) as TransmissionType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => selectType(t)}
              className={`flex-1 py-1.5 text-[11px] font-mono-num uppercase rounded cursor-pointer transition-colors ${
                trans.type === t
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-[#171d26] text-slate-300 border border-slate-700/70 hover:border-slate-500'
              }`}
            >
              {t === '6mt_close' ? '6MT' : t.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="final-drive-slider" className="text-slate-400">
                Final Drive
              </label>
              <span className="font-mono-num text-slate-100">{trans.finalDrive.toFixed(2)}:1</span>
            </div>
            <input
              id="final-drive-slider"
              type="range"
              min={2.8}
              max={5.1}
              step={0.05}
              value={trans.finalDrive}
              onChange={(e) => onChangeTrans({ ...trans, finalDrive: Number(e.target.value) })}
              className="dyno-slider"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <label htmlFor="mass-slider" className="text-slate-400">
                Car Weight
              </label>
              <span className="font-mono-num text-slate-100">{trans.vehicleMassKg} kg</span>
            </div>
            <input
              id="mass-slider"
              type="range"
              min={650}
              max={2400}
              step={25}
              value={trans.vehicleMassKg}
              onChange={(e) => onChangeTrans({ ...trans, vehicleMassKg: Number(e.target.value) })}
              className="dyno-slider"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-num text-slate-400">
          {gearMax.map((spd, idx) => (
            <span
              key={idx}
              className={`px-1.5 py-0.5 rounded ${
                speedState.gear === idx + 1 && speedState.running
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-[#12171f] text-slate-300'
              }`}
            >
              G{idx + 1}: {spd}
            </span>
          ))}
        </div>
      </div>

      {/* Center: Live Speedometer Strip & Controls */}
      <div className="lg:col-span-4 flex flex-col items-center justify-center gap-2 bg-[#0c1016] border border-slate-800 rounded-md p-2.5">
        <div className="flex items-baseline justify-center gap-5 w-full">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-widest text-slate-500">Speed</div>
            <div className="font-display font-bold text-3xl text-slate-50 font-mono-num leading-none">
              {Math.round(speedState.speedKmh)}
            </div>
            <div className="text-[10px] text-slate-400">km/h</div>
          </div>

          <div className="text-center px-3 py-1 bg-[#161c25] rounded border border-slate-700/80 min-w-[54px]">
            <div className="text-[10px] uppercase text-slate-500">Gear</div>
            <div className="font-display font-bold text-2xl text-amber-400 leading-tight">
              {speedState.gear}
            </div>
          </div>

          <div className="text-center">
            <div className="text-[10px] uppercase tracking-widest text-slate-500">Distance</div>
            <div className="font-display font-bold text-xl text-sky-400 font-mono-num leading-tight">
              {Math.round(speedState.distanceM)}
            </div>
            <div className="text-[10px] text-slate-400">/ 402m strip</div>
          </div>
        </div>

        {/* Distance progress bar to 402m */}
        <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
          <div
            className="h-full bg-amber-500 transition-all duration-75"
            style={{ width: `${Math.min(100, (speedState.distanceM / 402.336) * 100)}%` }}
          />
        </div>

        <div className="flex items-center gap-2 w-full">
          <button
            type="button"
            disabled={!ready || speedState.running}
            onClick={onLaunch}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            {speedState.finished ? 'Run Again' : speedState.running ? 'Launching...' : 'Launch Test'}
          </button>

          <button
            type="button"
            onClick={onToggleAutoShift}
            className={`px-2.5 py-2 text-[11px] font-mono-num rounded border cursor-pointer whitespace-nowrap ${
              speedState.autoShift
                ? 'bg-emerald-950/50 border-emerald-600/60 text-emerald-300'
                : 'bg-[#171d26] border-slate-700 text-slate-300'
            }`}
          >
            {speedState.autoShift ? 'Auto' : 'Manual'}
          </button>

          {!speedState.autoShift && (
            <>
              <button
                type="button"
                aria-label="Shift down"
                onClick={() => onShift(-1)}
                className="p-2 bg-[#1a222d] hover:bg-[#242e3d] border border-slate-700 rounded cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Shift up"
                onClick={() => onShift(1)}
                className="p-2 bg-[#1a222d] hover:bg-[#242e3d] border border-slate-700 rounded cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            aria-label="Reset speed test"
            onClick={onReset}
            className="p-2 bg-[#1a222d] hover:bg-[#242e3d] border border-slate-700 rounded cursor-pointer text-slate-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Benchmark Timing Results */}
      <div className="lg:col-span-4 grid grid-cols-2 gap-2 text-xs font-mono-num">
        <div className="bg-[#0c1016] border border-slate-800 rounded px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500">0–100 km/h</div>
          <div className="text-lg font-bold text-slate-100">
            {speedState.time0to100 !== null ? `${speedState.time0to100.toFixed(2)}s` : '—'}
          </div>
        </div>
        <div className="bg-[#0c1016] border border-slate-800 rounded px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500">0–200 km/h</div>
          <div className="text-lg font-bold text-slate-100">
            {speedState.time0to200 !== null ? `${speedState.time0to200.toFixed(2)}s` : '—'}
          </div>
        </div>
        <div className="bg-[#0c1016] border border-slate-800 rounded px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500">1/4 Mile (402m)</div>
          <div className="text-lg font-bold text-amber-400">
            {speedState.quarterMileSec !== null
              ? `${speedState.quarterMileSec.toFixed(2)}s`
              : '—'}
          </div>
          {speedState.quarterMileTrapKmh !== null && (
            <div className="text-[10px] text-slate-400">@ {speedState.quarterMileTrapKmh} km/h</div>
          )}
        </div>
        <div className="bg-[#0c1016] border border-slate-800 rounded px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500">Top Speed</div>
          <div className="text-lg font-bold text-sky-400">
            {speedState.peakSpeedKmh > 10 ? Math.round(speedState.peakSpeedKmh) : theoTop}{' '}
            <span className="text-xs font-normal text-slate-400">km/h</span>
          </div>
          <div className="text-[10px] text-slate-400">Theo. {theoTop} km/h</div>
        </div>
      </div>
    </div>
  );
}
