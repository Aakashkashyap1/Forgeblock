import { useState } from 'react';
import { Loader2, Send, Stethoscope, Wand2 } from 'lucide-react';
import type {
  AiCritiqueResponse,
  AiDesignResponse,
  DynoResult,
  EngineConfig,
  SpeedTestState,
  TransmissionConfig,
} from '../engine/types';

interface AiLabDockProps {
  engine: EngineConfig;
  dyno: DynoResult;
  trans: TransmissionConfig;
  speedState: SpeedTestState;
  onApplyDesign: (res: AiDesignResponse) => void;
  onApplyTweaks: (tweaks: NonNullable<AiCritiqueResponse['recommendedTweaks']>) => void;
}

const EXAMPLE_PROMPTS = [
  'High-revving V10 track screamer',
  'Heavy torque turbo 3-cylinder hatch',
  'Ek powerful twin-turbo V8 supercar engine',
  'Light boxer-4 rally engine',
];

export function AiLabDock({
  engine,
  dyno,
  trans,
  speedState,
  onApplyDesign,
  onApplyTweaks,
}: AiLabDockProps) {
  const [prompt, setPrompt] = useState('');
  const [designLoading, setDesignLoading] = useState(false);
  const [critiqueLoading, setCritiqueLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [designNote, setDesignNote] = useState<string | null>(null);
  const [critique, setCritique] = useState<AiCritiqueResponse | null>(null);

  const handleGenerate = async (customPrompt?: string) => {
    const q = (customPrompt ?? prompt).trim();
    if (!q) return;
    setError(null);
    setDesignLoading(true);
    setDesignNote(null);
    try {
      const resp = await fetch('/api/ai/design', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: q }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not generate blueprint.');
      }
      onApplyDesign(data);
      setDesignNote(data.engineerNotes || 'Engine blueprint applied to your 3D stand.');
      setPrompt('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error calling AI architect.');
    } finally {
      setDesignLoading(false);
    }
  };

  const handleCritique = async () => {
    setError(null);
    setCritiqueLoading(true);
    try {
      const resp = await fetch('/api/ai/critique', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          dyno,
          transmission: trans,
          speedTest:
            speedState.time0to100 !== null || speedState.peakSpeedKmh > 20
              ? {
                  time0to100: speedState.time0to100,
                  time0to200: speedState.time0to200,
                  quarterMileSec: speedState.quarterMileSec,
                  topSpeedKmh: Math.round(speedState.peakSpeedKmh),
                }
              : null,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not run AI dyno critique.');
      }
      setCritique(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error calling AI engineer.');
    } finally {
      setCritiqueLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: AI Blueprint Architect */}
      <div className="lg:col-span-6 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <Wand2 className="w-3.5 h-3.5 text-amber-400" />
          <span>AI Engine Architect</span>
          <span className="text-[11px] font-normal text-slate-400">English or Hinglish</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleGenerate();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            aria-label="Describe the engine you want Gemini AI to build"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Build a screaming 9000 RPM V8 with twin turbos..."
            className="flex-1 bg-[#0c1016] border border-slate-700 focus:border-amber-400 outline-none rounded px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={designLoading || !prompt.trim()}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
          >
            {designLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Build
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex}
              type="button"
              disabled={designLoading}
              onClick={() => handleGenerate(ex)}
              className="px-2 py-1 text-[11px] bg-[#171d26] hover:bg-[#222b38] text-slate-300 border border-slate-700/70 rounded cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>

        {designNote && (
          <div className="text-[11px] text-emerald-300 bg-emerald-950/35 border border-emerald-700/40 rounded px-2.5 py-1.5">
            {designNote}
          </div>
        )}
      </div>

      {/* Right: AI Chief Engineer Review */}
      <div className="lg:col-span-6 space-y-2 border-t lg:border-t-0 lg:border-l border-slate-700/50 pt-3 lg:pt-0 lg:pl-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Stethoscope className="w-3.5 h-3.5 text-sky-400" />
            <span>AI Dyno Critique</span>
          </div>
          <button
            type="button"
            disabled={critiqueLoading}
            onClick={handleCritique}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-display font-bold text-xs uppercase tracking-wider rounded cursor-pointer whitespace-nowrap"
          >
            {critiqueLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            Analyze Current Build
          </button>
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-950/40 border border-rose-700/50 rounded px-2.5 py-1.5">
            {error}
          </div>
        )}

        {critique ? (
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-amber-300">{critique.verdict}</span>
              {critique.recommendedTweaks && Object.keys(critique.recommendedTweaks).length > 0 && (
                <button
                  type="button"
                  onClick={() => onApplyTweaks(critique.recommendedTweaks!)}
                  className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] rounded cursor-pointer whitespace-nowrap"
                >
                  Apply Tune
                </button>
              )}
            </div>
            <p className="text-slate-300 leading-snug text-[11px]">{critique.summary}</p>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <div className="text-emerald-400 font-medium">Strengths</div>
                <ul className="text-slate-300 list-disc list-inside space-y-0.5">
                  {critique.strengths.slice(0, 2).map((s, i) => (
                    <li key={i} className="truncate">{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-amber-400 font-medium">Next Upgrade</div>
                <ul className="text-slate-300 list-disc list-inside space-y-0.5">
                  {critique.recommendations.slice(0, 2).map((r, i) => (
                    <li key={i} className="truncate">{r}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : !error ? (
          <p className="text-xs text-slate-400">
            Run a critique on <span className="text-slate-200 font-medium">{engine.name}</span> ({dyno.peakHp} HP / {dyno.peakTorqueNm} Nm, stress {dyno.peakStressPct}%) for bottlenecks and one-click tuning tweaks.
          </p>
        ) : null}
      </div>
    </div>
  );
}
