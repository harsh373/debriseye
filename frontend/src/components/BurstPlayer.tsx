import { useEffect, useMemo, useRef, useState } from "react";

interface Props {
  burst: number[][][];
  targetFrame: number;
}

/** Plays the 5 input frames so stars stay fixed while the debris moves. Remount (via key) per run. */
export default function BurstPlayer({ burst, targetFrame }: Props) {
  const [frame, setFrame] = useState(targetFrame);
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = burst[0].length;

  // One contrast stretch for the whole burst, so brightness is comparable between frames.
  const range = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const f of burst) for (const row of f) for (const v of row) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return { lo, span: Math.max(hi - lo, 1e-6) };
  }, [burst]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % burst.length), 600);
    return () => clearInterval(id);
  }, [playing, burst.length]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(size, size);
    burst[frame].forEach((row, y) =>
      row.forEach((v, x) => {
        const g = Math.round((255 * (v - range.lo)) / range.span);
        const i = (y * size + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
        img.data[i + 3] = 255;
      }),
    );
    ctx.putImageData(img, 0, 0);
  }, [burst, frame, range, size]);

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={size}
        height={size}
        className="aspect-square w-full bg-black"
        style={{ imageRendering: "pixelated" }}
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          onClick={() => setPlaying((p) => !p)}
          className="w-14 rounded border border-slate-600 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800"
        >
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          min={0}
          max={burst.length - 1}
          value={frame}
          onChange={(e) => {
            setPlaying(false);
            setFrame(Number(e.target.value));
          }}
          className="flex-1 accent-cyan-400"
        />
      </div>
      <div className="mt-1 text-[11px] text-slate-400">
        Frame {frame + 1}/{burst.length}
        {frame === targetFrame && <span className="text-cyan-300"> · pipeline target</span>}
      </div>
    </div>
  );
}