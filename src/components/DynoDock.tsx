import { Activity, AlertTriangle, Camera, Droplet, Flame, Fuel, Gauge, Power, Wrench } from 'lucide-react';
import { DynoChart } from './DynoChart';
import type { CameraView, DynoResult, EngineConfig } from '../engine/types';

interface DynoDockProps {
  config: EngineConfig;
  dyno: DynoResult;
  running: boolean;
  rpm: number;
  liveHp: number;
  liveTorque: number;
  liveBoost: number;
  throttle: number;
  oilPsi: number;
  oilLevelPct: number;
  fuelPct: number;
  fuelFlowLph: number;
  coolantC: number;
  stressPct: number;
  integrityPct: number;
  dynoPullActive: boolean;
  assembledStage: number;
  onToggleEngine: () => void;
  onThrottleChange: (val: number) => void;
  onRunDynoPull: () => void;
  onGoAssemble: () => void;
  onRefuel: () => void;
  onRefillOil: () => void;
  timeScale: number;
  onTimeScaleChange: (val: number) => void;
  onCameraPreset: (view: CameraView) => void;
  cutawayMode: boolean;
  onToggleCutaway: () => void;
}

export function DynoDock({
  config,
  dyno,
  running,
  rpm,
  liveHp,
  liveTorque,
  liveBoost,
  throttle,
  oilPsi,
  oilLevelPct,
  fuelPct,
  fuelFlowLph,
  coolantC,
  stressPct,
  integrityPct,
  dynoPullActive,
  assembledStage,
  onToggleEngine,
  onThrottleChange,
  onRunDynoPull,
  onGoAssemble,
  onRefuel,
  onRefillOil,
  timeScale,
  onTimeScaleChange,
  onCameraPreset,
  cutawayMode,
  onToggleCutaway,
}: DynoDockProps) {
  const ready = assembledStage >= 5;
  const isDiesel = config.fuelType === 'diesel';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
      {/* Left: Ignition & Throttle Control */}
      <div className="lg:col-span-4 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!ready}
            onClick={onToggleEngine}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-display font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
              running
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            <Power className="w-4 h-4" />
            {running ? 'Stop Engine' : 'Start Engine'}
          </button>

          <button
            type="button"
            disabled={!ready || dynoPullActive}
            onClick={onRunDynoPull}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-display font-bold uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
          >
            <Activity className="w-4 h-4" />
            {dynoPullActive ? 'Pulling...' : 'Dyno Pull'}
          </button>
        </div>

        {!ready && (
          <button
            type="button"
            onClick={onGoAssemble}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-500/15 border border-amber-500/50 text-amber-200 text-xs rounded cursor-pointer hover:bg-amber-500/25"
          >
            <Wrench className="w-3.5 h-3.5" />
            Finish assembly ({assembledStage}/6) to start engine
          </button>
        )}

        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="throttle-slider" className="text-slate-300 flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-amber-400" />
              Throttle Pedal (or hold W)
            </label>
            <span className="font-mono-num text-amber-400 font-semibold">{Math.round(throttle * 100)}%</span>
          </div>
          <input
            id="throttle-slider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={throttle}
            onChange={(e) => onThrottleChange(Number(e.target.value))}
            className="dyno-slider"
          />
        </div>

        {/* Slow-Mo Inspection Speed + Close-up Chamber Camera */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-0.5">Speed</span>
            {[
              { label: '1×', val: 1.0 },
              { label: '0.35×', val: 0.35 },
              { label: '0.15×', val: 0.15 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => onTimeScaleChange(opt.val)}
                className={`px-2 py-0.5 text-[10px] font-mono-num rounded cursor-pointer transition-colors ${
                  Math.abs(timeScale - opt.val) < 0.02
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-[#1c232e] text-slate-300 hover:bg-[#252f3d]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCutaway}
              className={`flex items-center gap-1 px-2 py-0.5 border text-[10px] uppercase tracking-wider rounded cursor-pointer whitespace-nowrap transition-colors ${
                cutawayMode
                  ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                  : 'bg-[#1c232e] hover:bg-[#252f3d] border-slate-700/80 text-amber-300'
              }`}
            >
              <Flame className="w-3 h-3" />
              Cutaway
            </button>
            <button
              type="button"
              onClick={() => onCameraPreset('combustion')}
              className="flex items-center gap-1 px-2 py-0.5 bg-[#1c232e] hover:bg-[#252f3d] border border-slate-700/80 text-slate-200 text-[10px] uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3 h-3 text-amber-400" />
              Chamber
            </button>
          </div>
        </div>

        {/* Live Telemetry Grid */}
        <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px] font-mono-num">
          <div className="bg-[#0c1016] border border-slate-800 rounded px-2 py-1">
            <div className="text-slate-500 uppercase text-[10px]">Live Power</div>
            <div className="text-amber-400 font-semibold text-sm">{Math.round(liveHp)} HP</div>
          </div>
          <div className="bg-[#0c1016] border border-slate-800 rounded px-2 py-1">
            <div className="text-slate-500 uppercase text-[10px]">Live Torque</div>
            <div className="text-sky-400 font-semibold text-sm">{Math.round(liveTorque)} Nm</div>
          </div>
          <div className="bg-[#0c1016] border border-slate-800 rounded px-2 py-1">
            <div className="text-slate-500 uppercase text-[10px]">
              {config.aspiration !== 'na' ? 'Boost' : 'Fuel Flow'}
            </div>
            <div className={config.aspiration !== 'na' ? 'text-slate-100 font-semibold text-sm' : 'text-green-400 font-semibold text-sm'}>
              {config.aspiration !== 'na' ? `${liveBoost.toFixed(1)} PSI` : `${fuelFlowLph.toFixed(1)} L/h`}
            </div>
          </div>
        </div>
      </div>

      {/* Center: Power & Torque SVG Dyno Curve + 4-Stroke Combustion Legend */}
      <div className="lg:col-span-5 space-y-1">
        <DynoChart dyno={dyno} currentRpm={rpm} running={running} height={132} />
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[10px] font-mono-num text-slate-300">
          {isDiesel ? (
            <>
              <span className="text-sky-400">Intake Air</span>
              <span className="text-slate-600">→</span>
              <span className="text-amber-400">Hot Compress</span>
              <span className="text-slate-600">→</span>
              <span className="text-green-400">Diesel Spray</span>
              <span className="text-slate-600">→</span>
              <span className="text-orange-400">Auto-Ignite</span>
            </>
          ) : (
            <>
              <span className="text-green-400">Fuel+Air Spray</span>
              <span className="text-slate-600">→</span>
              <span className="text-teal-300">Compress</span>
              <span className="text-slate-600">→</span>
              <span className="text-sky-300">Spark Plug</span>
              <span className="text-slate-600">→</span>
              <span className="text-orange-400">Power</span>
            </>
          )}
          <span className="text-slate-600">·</span>
          <span className="text-red-400">Red Oil Cooling</span>
        </div>
      </div>

      {/* Right: RED Engine Oil, GREEN Fuel, Integrity & Warnings */}
      <div className="lg:col-span-3 space-y-2 text-xs">
        {/* GREEN FUEL METER */}
        <div className="space-y-1">
          <div className="flex items-center justify-between font-mono-num text-[11px]">
            <span className="flex items-center gap-1 text-green-400 font-semibold">
              <Fuel className="w-3.5 h-3.5" />
              Fuel
            </span>
            <div className="flex items-center gap-2">
              <span className="text-green-300">{Math.round(fuelPct)}% · {fuelFlowLph.toFixed(1)} L/h</span>
              {fuelPct < 98 && (
                <button
                  type="button"
                  onClick={onRefuel}
                  className="px-1.5 py-0.5 text-[10px] bg-green-600/25 hover:bg-green-600/40 border border-green-500/50 text-green-200 rounded cursor-pointer"
                >
                  Fill
                </button>
              )}
            </div>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded overflow-hidden">
            <div
              className="h-full bg-green-500 transition-all duration-150"
              style={{ width: `${Math.max(0, Math.min(100, fuelPct))}%` }}
            />
          </div>
        </div>

        {/* RED ENGINE OIL METER */}
        <div className="space-y-1">
          <div className="flex items-center justify-between font-mono-num text-[11px]">
            <span className="flex items-center gap-1 text-red-400 font-semibold">
              <Droplet className="w-3.5 h-3.5" />
              Engine Oil
            </span>
            <div className="flex items-center gap-2">
              <span className="text-red-300">{Math.round(oilLevelPct)}% · {Math.round(oilPsi)} PSI</span>
              {oilLevelPct < 98 && (
                <button
                  type="button"
                  onClick={onRefillOil}
                  className="px-1.5 py-0.5 text-[10px] bg-red-600/25 hover:bg-red-600/40 border border-red-500/50 text-red-200 rounded cursor-pointer"
                >
                  Top Up
                </button>
              )}
            </div>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded overflow-hidden">
            <div
              className="h-full bg-red-500 transition-all duration-150"
              style={{ width: `${Math.max(0, Math.min(100, oilLevelPct))}%` }}
            />
          </div>
        </div>

        {/* Compact secondary diagnostics */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] font-mono-num text-slate-300 pt-0.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Integrity</span>
            <span className={integrityPct < 35 ? 'text-rose-400 font-semibold' : 'text-slate-200'}>{Math.round(integrityPct)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Temp</span>
            <span className={coolantC > 110 ? 'text-rose-400' : 'text-slate-200'}>{Math.round(coolantC)}°C</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Stress</span>
            <span className={stressPct > 100 ? 'text-rose-400 font-semibold' : 'text-slate-200'}>{Math.round(stressPct)}%</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Weight</span>
            <span>{dyno.estimatedWeightKg} kg</span>
          </div>
        </div>

        {dyno.warnings.length > 0 && (
          <div className="flex items-start gap-1.5 bg-amber-950/40 border border-amber-600/40 text-amber-200 rounded px-2 py-1 text-[10px] leading-snug">
            <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5 text-amber-400" />
            <span className="truncate">{dyno.warnings[0]}</span>
          </div>
        )}
      </div>
    </div>
  );
}
