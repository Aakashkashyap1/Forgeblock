import {
  BLOCK_MATERIAL_META,
  ENGINE_LAYOUT_META,
  ENGINE_PRESETS,
  PISTON_DESIGN_META,
  VALID_CYLINDER_COUNTS,
  VALID_V_ANGLES,
  getAllowedLayoutsForCylinders,
} from '../engine/presets';
import type {
  AspirationType,
  BlockMaterial,
  DynoResult,
  EngineConfig,
  EngineLayout,
  ExhaustStyle,
  FuelType,
  PistonDesign,
  ValvetrainType,
} from '../engine/types';

interface DesignDockProps {
  config: EngineConfig;
  dyno: DynoResult;
  onChange: (next: EngineConfig) => void;
  onSelectPreset: (preset: EngineConfig) => void;
}

const VALVE_COVER_SWATCHES = ['#b91c1c', '#d97706', '#1d4ed8', '#0f172a', '#047857', '#ca8a04', '#475569'];

export function DesignDock({ config, dyno, onChange, onSelectPreset }: DesignDockProps) {
  const allowedLayouts = getAllowedLayoutsForCylinders(config.cylinders);

  const patch = <K extends keyof EngineConfig>(key: K, value: EngineConfig[K]) => {
    const next = { ...config, [key]: value };
    if (key === 'cylinders') {
      const c = value as number;
      const valid = getAllowedLayoutsForCylinders(c);
      if (!valid.includes(next.layout)) {
        next.layout = valid[0];
      }
      if (next.layout === 'inline') next.bankAngleDeg = 0;
      else if (next.layout === 'vr') next.bankAngleDeg = 15;
      else if (next.layout === 'boxer') next.bankAngleDeg = 180;
      else if (next.layout === 'w') next.bankAngleDeg = 72;
      else if (next.layout === 'radial') next.bankAngleDeg = 360;
      else if (!VALID_V_ANGLES.includes(next.bankAngleDeg as (typeof VALID_V_ANGLES)[number])) {
        next.bankAngleDeg = 90;
      }
    }
    if (key === 'layout') {
      const l = value as EngineLayout;
      next.bankAngleDeg =
        l === 'inline'
          ? 0
          : l === 'vr'
          ? 15
          : l === 'boxer'
          ? 180
          : l === 'w'
          ? 72
          : l === 'radial'
          ? 360
          : VALID_V_ANGLES.includes(config.bankAngleDeg as (typeof VALID_V_ANGLES)[number])
          ? config.bankAngleDeg
          : 90;
    }
    if (key === 'aspiration') {
      const asp = value as AspirationType;
      next.boostPsi = asp === 'na' ? 0 : next.boostPsi > 0 ? next.boostPsi : asp === 'supercharger' ? 10 : 14;
    }
    if (key === 'blockMaterial') {
      next.blockColor = BLOCK_MATERIAL_META[value as BlockMaterial].color;
    }
    if (key === 'fuelType') {
      const ft = value as FuelType;
      if (ft === 'diesel') {
        next.compressionRatio = Math.max(15.5, Math.min(21.0, next.compressionRatio < 14 ? 17.0 : next.compressionRatio));
        next.redlineRpm = Math.min(5200, next.redlineRpm > 5600 ? 4600 : next.redlineRpm);
        if (next.aspiration === 'na') {
          next.aspiration = 'turbo';
          next.boostPsi = 22;
        }
      } else {
        next.compressionRatio = Math.min(13.0, next.compressionRatio > 14 ? 10.4 : next.compressionRatio);
        next.redlineRpm = Math.max(6000, next.redlineRpm < 5500 ? 7400 : next.redlineRpm);
      }
    }
    onChange(next);
  };

  const isDiesel = config.fuelType === 'diesel';

  return (
    <div className="space-y-2.5">
      {/* Row 1: Reference Engine Blueprint Strip */}
      <div className="flex items-center gap-2 overflow-x-auto thin-scroll pb-1">
        <span className="text-[11px] uppercase tracking-wider text-slate-400 shrink-0 mr-1 font-display">
          References
        </span>
        {ENGINE_PRESETS.map((preset) => {
          const active = config.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`px-2.5 py-1.5 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-[#171d26] text-slate-200 border-slate-700/80 hover:border-slate-500'
              }`}
            >
              {preset.name.replace(/^[A-Za-z-]+\s/, '')}
            </button>
          );
        })}
      </div>

      {/* Row 2: Compact 4-Column Engineering Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1 border-t border-slate-700/50">
        {/* Col 1: Architecture, Fuel Type & Cylinders */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-1">
              {(['petrol', 'diesel'] as FuelType[]).map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => patch('fuelType', ft)}
                  className={`px-2 py-0.5 text-[10px] uppercase tracking-wider font-display font-bold rounded cursor-pointer transition-colors ${
                    config.fuelType === ft
                      ? ft === 'diesel'
                        ? 'bg-teal-500 text-slate-950'
                        : 'bg-emerald-500 text-slate-950'
                      : 'bg-[#1c232e] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ft === 'diesel' ? 'Diesel' : 'Petrol'}
                </button>
              ))}
            </div>
            <span className="font-mono-num text-slate-100 font-medium whitespace-nowrap">
              {config.cylinders} · {ENGINE_LAYOUT_META[config.layout].short.toUpperCase()} · {dyno.displacementL.toFixed(2)}L
            </span>
          </div>
          <div className="grid grid-cols-8 gap-1">
            {VALID_CYLINDER_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                aria-label={`Set ${count} cylinders`}
                onClick={() => patch('cylinders', count)}
                className={`py-1 text-[10px] font-mono-num rounded cursor-pointer transition-colors ${
                  config.cylinders === count
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-[#1c232e] text-slate-300 hover:bg-[#252f3d]'
                }`}
              >
                {count}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['inline', 'v', 'boxer', 'w', 'vr', 'radial'] as EngineLayout[]).map((layout) => {
              const disabled = !allowedLayouts.includes(layout);
              return (
                <button
                  key={layout}
                  type="button"
                  disabled={disabled}
                  title={ENGINE_LAYOUT_META[layout].desc}
                  onClick={() => patch('layout', layout)}
                  className={`py-1 text-[10px] uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                    config.layout === layout
                      ? 'bg-slate-200 text-slate-950 font-semibold'
                      : 'bg-[#1c232e] text-slate-300 hover:bg-[#252f3d]'
                  }`}
                >
                  {ENGINE_LAYOUT_META[layout].short}
                </button>
              );
            })}
          </div>
          {config.layout === 'v' && (
            <div className="flex items-center gap-1 pt-0.5">
              <span className="text-[10px] text-slate-400 mr-0.5 shrink-0">Angle</span>
              {VALID_V_ANGLES.map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => patch('bankAngleDeg', deg)}
                  className={`flex-1 py-0.5 text-[10px] font-mono-num rounded cursor-pointer transition-colors ${
                    config.bankAngleDeg === deg
                      ? 'bg-amber-500/90 text-slate-950 font-bold'
                      : 'bg-[#1c232e] text-slate-300 hover:bg-[#252f3d]'
                  }`}
                >
                  {deg}°
                </button>
              ))}
              {config.cylinders === 8 && (
                <button
                  type="button"
                  onClick={() => patch('crankPlane', config.crankPlane === 'flatplane' ? 'crossplane' : 'flatplane')}
                  className="px-1.5 py-0.5 text-[10px] bg-[#1c232e] hover:bg-[#252f3d] text-amber-300 rounded cursor-pointer whitespace-nowrap"
                >
                  {config.crankPlane === 'flatplane' ? 'Flat' : 'Cross'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Col 2: Bore, Stroke & Compression */}
        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="bore-slider" className="text-slate-400">
                Piston Bore
              </label>
              <span className="font-mono-num text-slate-100">{config.boreMm.toFixed(1)} mm</span>
            </div>
            <input
              id="bore-slider"
              type="range"
              min={65}
              max={112}
              step={0.5}
              value={config.boreMm}
              onChange={(e) => patch('boreMm', Number(e.target.value))}
              className="dyno-slider"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="stroke-slider" className="text-slate-400">
                Stroke Length
              </label>
              <span className="font-mono-num text-slate-100">{config.strokeMm.toFixed(1)} mm</span>
            </div>
            <input
              id="stroke-slider"
              type="range"
              min={55}
              max={112}
              step={0.5}
              value={config.strokeMm}
              onChange={(e) => patch('strokeMm', Number(e.target.value))}
              className="dyno-slider"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="cr-slider" className="text-slate-400">
                Compression Ratio
              </label>
              <span className="font-mono-num text-slate-100">{config.compressionRatio.toFixed(1)}:1</span>
            </div>
            <input
              id="cr-slider"
              type="range"
              min={isDiesel ? 14.0 : 8.0}
              max={isDiesel ? 22.0 : 14.0}
              step={0.1}
              value={config.compressionRatio}
              onChange={(e) => patch('compressionRatio', Number(e.target.value))}
              className="dyno-slider"
            />
          </div>
        </div>

        {/* Col 3: Piston Design, Block Material & Valve Cover */}
        <div className="space-y-2">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-400">Piston Design</span>
              <span className="text-[11px] text-amber-400">{PISTON_DESIGN_META[config.pistonDesign].label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(Object.keys(PISTON_DESIGN_META) as PistonDesign[]).map((pd) => (
                <button
                  key={pd}
                  type="button"
                  title={PISTON_DESIGN_META[pd].desc}
                  onClick={() => patch('pistonDesign', pd)}
                  className={`py-1 text-[11px] rounded cursor-pointer transition-colors ${
                    config.pistonDesign === pd
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-[#1c232e] text-slate-300 hover:bg-[#252f3d]'
                  }`}
                >
                  {PISTON_DESIGN_META[pd].short}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="block-mat" className="block text-[11px] text-slate-400 mb-1">
                Block Material
              </label>
              <select
                id="block-mat"
                value={config.blockMaterial}
                onChange={(e) => patch('blockMaterial', e.target.value as BlockMaterial)}
                className="w-full bg-[#171d26] border border-slate-700 text-slate-100 text-xs rounded px-2 py-1.5"
              >
                {(Object.keys(BLOCK_MATERIAL_META) as BlockMaterial[]).map((bm) => (
                  <option key={bm} value={bm}>
                    {BLOCK_MATERIAL_META[bm].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="block text-[11px] text-slate-400 mb-1">Cover Finish</span>
              <div className="flex items-center gap-1.5 pt-1">
                {VALVE_COVER_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Valve cover color ${hex}`}
                    onClick={() => patch('valveCoverColor', hex)}
                    className={`w-4 h-4 rounded-sm cursor-pointer transition-transform ${
                      config.valveCoverColor === hex ? 'ring-2 ring-amber-400 scale-110' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Col 4: Induction, Exhaust, Valvetrain & Redline */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="aspiration-sel" className="block text-[11px] text-slate-400 mb-1">
                Induction
              </label>
              <select
                id="aspiration-sel"
                value={config.aspiration}
                onChange={(e) => patch('aspiration', e.target.value as AspirationType)}
                className="w-full bg-[#171d26] border border-slate-700 text-slate-100 text-xs rounded px-2 py-1.5"
              >
                <option value="na">Naturally Asp.</option>
                <option value="turbo">Single Turbo</option>
                <option value="twin_turbo">Twin Turbo</option>
                <option value="supercharger">Supercharger</option>
              </select>
            </div>
            <div>
              <label htmlFor="valvetrain-sel" className="block text-[11px] text-slate-400 mb-1">
                Valvetrain
              </label>
              <select
                id="valvetrain-sel"
                value={config.valvetrain}
                onChange={(e) => patch('valvetrain', e.target.value as ValvetrainType)}
                className="w-full bg-[#171d26] border border-slate-700 text-slate-100 text-xs rounded px-2 py-1.5"
              >
                <option value="sohc_2v">SOHC 2-Valve</option>
                <option value="dohc_4v">DOHC 4-Valve</option>
                <option value="high_cam_4v">High-Lift Cam</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <label htmlFor="redline-slider" className="text-slate-400">
                  Redline
                </label>
                <span className="font-mono-num text-slate-100">{config.redlineRpm}</span>
              </div>
              <input
                id="redline-slider"
                type="range"
                min={isDiesel ? 3800 : 5000}
                max={isDiesel ? 5800 : 11500}
                step={100}
                value={config.redlineRpm}
                onChange={(e) => patch('redlineRpm', Number(e.target.value))}
                className="dyno-slider"
              />
            </div>

            {config.aspiration !== 'na' ? (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <label htmlFor="boost-slider" className="text-slate-400">
                    Boost
                  </label>
                  <span className="font-mono-num text-amber-300">{config.boostPsi} PSI</span>
                </div>
                <input
                  id="boost-slider"
                  type="range"
                  min={4}
                  max={32}
                  step={1}
                  value={config.boostPsi}
                  onChange={(e) => patch('boostPsi', Number(e.target.value))}
                  className="dyno-slider"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="exhaust-sel" className="block text-[11px] text-slate-400 mb-1">
                  Exhaust
                </label>
                <select
                  id="exhaust-sel"
                  value={config.exhaust}
                  onChange={(e) => patch('exhaust', e.target.value as ExhaustStyle)}
                  className="w-full bg-[#171d26] border border-slate-700 text-slate-100 text-xs rounded px-2 py-1"
                >
                  <option value="street">Street</option>
                  <option value="header">Tubular Header</option>
                  <option value="equal_length">Equal-Length</option>
                  <option value="straight_pipe">Straight Pipe</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle inline engineering preview strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1 border-t border-slate-800/80 font-mono-num">
        <div>
          <span>Est. Peak {dyno.peakHp} HP</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>{dyno.peakTorqueNm} Nm</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>{dyno.estimatedWeightKg} kg</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>{dyno.character}</span>
        </div>
        <div className={dyno.peakStressPct > 100 ? 'text-rose-400 font-semibold' : dyno.peakStressPct > 85 ? 'text-amber-400' : 'text-emerald-400'}>
          Peak Stress {dyno.peakStressPct}% · Safe Redline {dyno.safeRedlineRpm.toLocaleString()} RPM
        </div>
      </div>
    </div>
  );
}
