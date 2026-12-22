interface TitleOverlayProps {
  onStart: (startBlank: boolean) => void;
  onOpenLegal: (tab: 'privacy' | 'terms' | 'info') => void;
}

export function TitleOverlay({ onStart, onOpenLegal }: TitleOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between p-8 md:p-14 pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(12,16,22,0.88) 0%, rgba(12,16,22,0.52) 44%, rgba(12,16,22,0.08) 78%, rgba(12,16,22,0.28) 100%)',
      }}
    >
      {/* Top subtle mark */}
      <div className="flex items-center gap-3 text-xs tracking-[0.22em] uppercase text-slate-400 font-display">
        <span>3D Engine Workshop &amp; Dyno Cell</span>
      </div>

      {/* Left calm negative space lockup */}
      <div className="max-w-lg pointer-events-auto my-auto">
        <svg
          viewBox="0 0 460 112"
          className="w-full max-w-[420px] h-auto mb-5"
          aria-label="ForgeBlock"
          role="img"
        >
          {/* Minimalist piston-crown crest */}
          <g transform="translate(6, 12)">
            <rect x="0" y="18" width="54" height="58" rx="6" fill="#1e2530" stroke="#f59e0b" strokeWidth="3" />
            <line x1="6" y1="30" x2="48" y2="30" stroke="#f59e0b" strokeWidth="2.5" />
            <line x1="6" y1="40" x2="48" y2="40" stroke="#94a3b8" strokeWidth="2" />
            <circle cx="27" cy="58" r="9" fill="#0e1217" stroke="#f8fafc" strokeWidth="2.5" />
            <path d="M12 18 L27 6 L42 18" fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinejoin="round" />
            <line x1="27" y1="67" x2="27" y2="86" stroke="#cbd5e1" strokeWidth="6" strokeLinecap="round" />
          </g>
          {/* Wordmark */}
          <text
            x="78"
            y="64"
            fill="#f8fafc"
            fontFamily="'Chakra Petch', sans-serif"
            fontSize="54"
            fontWeight="700"
            letterSpacing="3"
          >
            FORGEBLOCK
          </text>
          <rect x="79" y="76" width="132" height="3.5" fill="#f59e0b" />
          <text
            x="222"
            y="84"
            fill="#cbd5e1"
            fontFamily="'JetBrains Mono', monospace"
            fontSize="13"
            fontWeight="500"
            letterSpacing="2.4"
          >
            BUILD · DYNO · TEST
          </text>
        </svg>

        <p className="text-[15px] leading-relaxed text-slate-300 max-w-md mb-8">
          Design piston count, bore, stroke, and forced induction. Assemble every layer from a bare crankshaft, fire it up on the live dyno, and benchmark your gearbox down the strip.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={() => onStart(false)}
            className="px-7 py-3.5 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display font-bold text-sm tracking-[0.12em] uppercase rounded-md transition-all cursor-pointer whitespace-nowrap shadow-lg shadow-amber-950/40"
          >
            Open Garage
          </button>
          <button
            type="button"
            onClick={() => onStart(true)}
            className="px-5 py-3.5 bg-[#1a2029] hover:bg-[#242c38] text-slate-100 border border-slate-600/70 font-display font-semibold text-sm tracking-[0.08em] uppercase rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Build From Scratch
          </button>
        </div>
      </div>

      {/* Flat borderless bottom control hint line + Play Store legal links */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="font-mono-num tracking-wider">
          <span>Drag Orbit</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>Scroll Zoom</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>W Throttle</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>Q / E Shift</span>
          <span className="mx-2 text-slate-600">·</span>
          <span>Enter Start</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Privacy Policy
          </button>
          <span className="text-slate-600">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Terms &amp; Conditions
          </button>
          <span className="text-slate-600">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal('info')}
            className="hover:text-amber-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            App Info
          </button>
        </div>
      </div>
    </div>
  );
}
