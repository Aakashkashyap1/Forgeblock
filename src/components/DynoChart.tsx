import type { DynoResult } from '../engine/types';

interface DynoChartProps {
  dyno: DynoResult;
  currentRpm: number;
  running: boolean;
  height?: number;
}

export function DynoChart({ dyno, currentRpm, running, height = 148 }: DynoChartProps) {
  const width = 440;
  const padL = 38;
  const padR = 38;
  const padT = 14;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const curve = dyno.curve;
  if (!curve.length) return null;

  const minRpm = curve[0].rpm;
  const maxRpm = curve[curve.length - 1].rpm;
  const maxHp = Math.max(50, Math.ceil((dyno.peakHp * 1.15) / 50) * 50);
  const maxTq = Math.max(50, Math.ceil((dyno.peakTorqueNm * 1.15) / 50) * 50);
  const maxAxis = Math.max(maxHp, maxTq);

  const toX = (rpm: number) => padL + ((rpm - minRpm) / Math.max(1, maxRpm - minRpm)) * innerW;
  const toY = (val: number) => padT + innerH - (val / Math.max(1, maxAxis)) * innerH;

  const hpPath = curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.rpm).toFixed(1)} ${toY(pt.hp).toFixed(1)}`)
    .join(' ');
  const tqPath = curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.rpm).toFixed(1)} ${toY(pt.torqueNm).toFixed(1)}`)
    .join(' ');

  const hpArea = `${hpPath} L ${toX(maxRpm).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${toX(minRpm).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

  const cursorX = Math.max(padL, Math.min(padL + innerW, toX(currentRpm)));

  const yTicks = [0, 0.5, 1].map((t) => Math.round(maxAxis * t));
  const xTicks = [minRpm, Math.round((minRpm + maxRpm) / 2), maxRpm];

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-[11px] mb-1 font-mono-num">
        <div className="flex items-center gap-3">
          <span className="text-amber-400">
            ● Power {dyno.peakHp} HP @ {dyno.peakHpRpm.toLocaleString()}
          </span>
          <span className="text-sky-400">
            ● Torque {dyno.peakTorqueNm} Nm @ {dyno.peakTorqueRpm.toLocaleString()}
          </span>
        </div>
        <span className="text-slate-400">{dyno.specificHpPerL} HP/L</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block bg-[#0c1016] rounded border border-slate-700/60"
        role="img"
        aria-label={`Dyno curve peaking at ${dyno.peakHp} horsepower and ${dyno.peakTorqueNm} newton meters`}
      >
        {/* Horizontal gridlines */}
        {yTicks.map((v) => {
          const y = toY(v);
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray={v === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 5}
                y={y + 3.5}
                textAnchor="end"
                fill="#94a3b8"
                fontSize="9.5"
                fontFamily="'JetBrains Mono', monospace"
              >
                {v}
              </text>
              <text
                x={width - padR + 5}
                y={y + 3.5}
                textAnchor="start"
                fill="#94a3b8"
                fontSize="9.5"
                fontFamily="'JetBrains Mono', monospace"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* RPM X labels */}
        {xTicks.map((rpm) => (
          <text
            key={rpm}
            x={toX(rpm)}
            y={height - 6}
            textAnchor="middle"
            fill="#64748b"
            fontSize="9.5"
            fontFamily="'JetBrains Mono', monospace"
          >
            {(rpm / 1000).toFixed(1)}k
          </text>
        ))}

        {/* Power shaded fill */}
        <path d={hpArea} fill="rgba(245, 158, 11, 0.1)" />

        {/* Torque curve */}
        <path d={tqPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinejoin="round" />

        {/* Power curve */}
        <path d={hpPath} fill="none" stroke="#f59e0b" strokeWidth="2.4" strokeLinejoin="round" />

        {/* Peak markers */}
        <circle cx={toX(dyno.peakHpRpm)} cy={toY(dyno.peakHp)} r="3.5" fill="#f59e0b" />
        <circle cx={toX(dyno.peakTorqueRpm)} cy={toY(dyno.peakTorqueNm)} r="3.5" fill="#38bdf8" />

        {/* Live RPM cursor line */}
        {running && currentRpm >= minRpm && (
          <line
            x1={cursorX}
            y1={padT}
            x2={cursorX}
            y2={padT + innerH}
            stroke="#f8fafc"
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
        )}
      </svg>
    </div>
  );
}
