import { useState } from "react";
import { pngSrc } from "../api/ml";
import type { Run } from "../lib/run";
import BurstPlayer from "./BurstPlayer";
import StreakOverlay from "./StreakOverlay";

function Card({ step, title, children }: { step: string; title: string; children: React.ReactNode }) {
  return (
    <figure className="rounded border border-slate-800 bg-slate-900/60 p-2">
      <figcaption className="mb-1.5">
        <div className="text-[10px] uppercase tracking-wider text-cyan-400">{step}</div>
        <div className="text-xs text-slate-300">{title}</div>
      </figcaption>
      {children}
    </figure>
  );
}

function Img({ src, alt }: { src: string; alt: string }) {
  return (
    <img
      src={pngSrc(src)}
      alt={alt}
      className="aspect-square w-full bg-black object-contain"
      style={{ imageRendering: "pixelated" }}
    />
  );
}

/** Remount per run (key) so the overlay toggles reset. */
export default function PipelineCards({ run }: { run: Run }) {
  const { result, gt, burst } = run;
  const gtEnds = gt?.endpoints_px ?? null;
  const rejected = result.triage === "REJECT_ARTIFACT";
  const [showPred, setShowPred] = useState(!rejected);
  const [showGt, setShowGt] = useState(true);

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Card step="Input" title="Raw frame (I_t)">
        {burst ? (
          <BurstPlayer burst={burst} targetFrame={run.targetFrame} />
        ) : (
          <>
            <Img src={result.visuals.raw} alt="Raw middle frame" />
            <p className="mt-1 text-[11px] text-slate-500">Custom upload: middle frame as rendered by Render (no player).</p>
          </>
        )}
      </Card>

      <Card step="Module 1" title="Star-suppressed (I_diff)">
        <Img src={result.visuals.i_diff} alt="Star-suppressed difference image" />
      </Card>

      <Card step="Module 2" title="Short-line enhanced">
        <Img src={result.visuals.line_enhance} alt="Short-line enhanced image" />
      </Card>

      <Card step="Module 3" title="CBAM attention + streak">
        <div className="relative">
          <Img src={result.visuals.attention} alt="CBAM attention overlay" />
          <StreakOverlay pred={showPred ? result.endpoints_px : null} gt={showGt ? gtEnds : null} />
        </div>
        <div className="mt-1.5 space-y-0.5 text-[11px]">
          <label className="flex items-center gap-1.5 text-cyan-300">
            <input type="checkbox" checked={showPred} onChange={(e) => setShowPred(e.target.checked)} />
            Predicted streak (solid)
          </label>
          {gtEnds && (
            <label className="flex items-center gap-1.5 text-lime-300">
              <input type="checkbox" checked={showGt} onChange={(e) => setShowGt(e.target.checked)} />
              Ground truth (dashed)
            </label>
          )}
          {rejected && <p className="text-slate-500">Hidden by default: the model rejected this burst.</p>}
        </div>
      </Card>
    </div>
  );
}