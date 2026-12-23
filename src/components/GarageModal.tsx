import { FolderOpen, Save, Trash2, X } from 'lucide-react';
import { ENGINE_LAYOUT_META } from '../engine/presets';
import type { SavedBuildRecord } from '../engine/types';

interface GarageModalProps {
  records: SavedBuildRecord[];
  currentName: string;
  onSaveCurrent: () => void;
  onLoad: (rec: SavedBuildRecord) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function GarageModal({
  records,
  currentName,
  onSaveCurrent,
  onLoad,
  onDelete,
  onClose,
}: GarageModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Saved Garage Builds"
        className="w-full max-w-xl bg-[#131820] border border-slate-700 rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <h2 className="font-display text-lg font-bold tracking-wide text-slate-100">
            Saved Garage Builds
          </h2>
          <button
            type="button"
            aria-label="Close garage"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto thin-scroll">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="text-xs text-slate-300">
              Current stand: <span className="text-amber-400 font-semibold">{currentName}</span>
            </div>
            <button
              type="button"
              onClick={onSaveCurrent}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs uppercase tracking-wider rounded cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Build
            </button>
          </div>

          {records.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">
              No saved builds yet. Save your current engine to compare specs and speed runs later.
            </div>
          ) : (
            <div className="space-y-2">
              {records.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-3 p-3 bg-[#0e1218] border border-slate-800 rounded"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-100 truncate">
                      {rec.engine.name}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-400">
                      <span>{rec.engine.cylinders}-cyl {ENGINE_LAYOUT_META[rec.engine.layout]?.short.toUpperCase() ?? rec.engine.layout.toUpperCase()}</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="text-amber-400">{rec.peakHp} HP</span>
                      <span className="mx-1.5 text-slate-600">·</span>
                      <span className="text-sky-400">{rec.peakTorqueNm} Nm</span>
                      {rec.time0to100 !== null && (
                        <>
                          <span className="mx-1.5 text-slate-600">·</span>
                          <span>0–100 {rec.time0to100.toFixed(2)}s</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoad(rec)}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-[#1b2330] hover:bg-[#253042] text-slate-100 text-xs rounded border border-slate-700 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Load
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${rec.engine.name}`}
                      onClick={() => onDelete(rec.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-400 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
