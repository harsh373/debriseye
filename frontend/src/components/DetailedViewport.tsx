import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
} from "lucide-react";

import { pngSrc } from "../api/ml";
import type { Run } from "../lib/run";

import StreakOverlay from "./StreakOverlay";

type Layer =
  | "raw"
  | "i_diff"
  | "line_enhance"
  | "attention";

const LAYERS: {
  id: Layer;
  label: string;
}[] = [
  {
    id: "raw",
    label: "Raw",
  },
  {
    id: "i_diff",
    label: "Residual",
  },
  {
    id: "line_enhance",
    label: "Enhanced",
  },
  {
    id: "attention",
    label: "Attention",
  },
];

interface Props {
  run: Run | null;
  preview?: number[][][] | null;
  initialLayer?: Layer;
}

interface FrameCanvasProps {
  pixels: number[][];
  low: number;
  span: number;
}

function FrameCanvas({
  pixels,
  low,
  span,
}: FrameCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");

    if (!ctx) return;

    const image = ctx.createImageData(128, 128);

    pixels.forEach((row, y) => {
      row.forEach((value, x) => {
        const intensity = Math.round(
          ((value - low) / span) * 255,
        );

        const index = (y * 128 + x) * 4;

        image.data[index] = intensity;
        image.data[index + 1] = intensity;
        image.data[index + 2] = intensity;
        image.data[index + 3] = 255;
      });
    });

    ctx.putImageData(image, 0, 0);
  }, [pixels, low, span]);

  return (
    <canvas
      ref={ref}
      width={128}
      height={128}
      className="optical-image"
    />
  );
}

export default function DetailedViewport({
  run,
  preview,
  initialLayer = "raw",
}: Props) {
  const burst = run?.burst ?? preview ?? null;

  // The inference pipeline always targets frame index 2.
  const target = 2;

  const [frame, setFrame] = useState(target);

  const [playing, setPlaying] = useState(false);

  const [layer, setLayer] =
    useState<Layer>(initialLayer);

  const [wipe, setWipe] = useState(false);

  const [split, setSplit] = useState(50);

  const [opacity, setOpacity] = useState(100);

  const [prediction, setPrediction] = useState(
    run?.result.triage !== "REJECT_ARTIFACT",
  );

  const [groundTruth, setGroundTruth] = useState(true);

  const [coords, setCoords] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const [fullscreen, setFullscreen] = useState(false);

  const [fullscreenError, setFullscreenError] =
    useState(false);

  const rootRef = useRef<HTMLDivElement>(null);

  const result = run?.result;

  const gt = run?.gt?.endpoints_px ?? null;

  const targetVisible = frame === target;

  // One contrast stretch across the entire burst.
  // This keeps brightness comparable between frames.
  const range = useMemo(() => {
    if (!burst) {
      return {
        low: 0,
        span: 1,
      };
    }

    let low = Infinity;
    let high = -Infinity;

    for (const image of burst) {
      for (const row of image) {
        for (const value of row) {
          low = Math.min(low, value);
          high = Math.max(high, value);
        }
      }
    }

    return {
      low,
      span: Math.max(high - low, 1e-6),
    };
  }, [burst]);

  // Five-frame playback.
  useEffect(() => {
    if (!playing || !burst) return;

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        rootRef.current?.getClientRects().length
      ) {
        setFrame(
          (previous) => (previous + 1) % burst.length,
        );
      }
    }, 600);

    return () => {
      window.clearInterval(timer);
    };
  }, [playing, burst]);

  // Synchronize with browser fullscreen state.
  useEffect(() => {
    const onChange = () => {
      setFullscreen(
        document.fullscreenElement === rootRef.current,
      );
    };

    document.addEventListener(
      "fullscreenchange",
      onChange,
    );

    return () => {
      document.removeEventListener(
        "fullscreenchange",
        onChange,
      );
    };
  }, []);

  function selectFrame(index: number) {
    setPlaying(false);
    setFrame(index);
    setLayer("raw");
    setWipe(false);
  }

  function selectLayer(next: Layer) {
    setPlaying(false);

    if (next !== "raw") {
      setFrame(target);
    } else {
      setWipe(false);
    }

    setLayer(next);
  }

  function togglePlayback() {
    if (!burst) return;

    setLayer("raw");
    setWipe(false);

    setPlaying((previous) => !previous);
  }

  function toggleWipe() {
    if (!result) return;

    setPlaying(false);
    setFrame(target);

    if (layer === "raw") {
      setLayer("line_enhance");
    }

    setWipe((previous) => !previous);
  }

  async function toggleFullscreen() {
    try {
      setFullscreenError(false);

      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await rootRef.current?.requestFullscreen();
      }
    } catch {
      setFullscreenError(true);
    }
  }

  const processed =
    result && layer !== "raw"
      ? pngSrc(result.visuals[layer])
      : null;

  return (
    <div
      ref={rootRef}
      className="glass-panel optical-panel"
    >
      {/* Layer selection and viewport controls */}
      <div className="optical-toolbar">
        <div className="optical-tabs">
          {LAYERS.map((item) => (
            <button
              type="button"
              key={item.id}
              disabled={!result && item.id !== "raw"}
              aria-pressed={layer === item.id}
              onClick={() => selectLayer(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!result}
            className="optical-icon"
            aria-label="Compare raw and processed images"
            aria-pressed={wipe}
            title="Split comparison"
            onClick={toggleWipe}
          >
            <Columns2
              size={17}
              strokeWidth={1.7}
            />
          </button>

          <button
            type="button"
            className="optical-icon"
            aria-label="Toggle fullscreen"
            title={
              fullscreen
                ? "Exit fullscreen"
                : "Enter fullscreen"
            }
            onClick={toggleFullscreen}
          >
            {fullscreen ? (
              <Minimize2
                size={17}
                strokeWidth={1.7}
              />
            ) : (
              <Maximize2
                size={17}
                strokeWidth={1.7}
              />
            )}
          </button>
        </div>
      </div>

      {/* Main optical viewport */}
      <div
        className="optical-stage"
        onPointerMove={(event) => {
          const rect =
            event.currentTarget.getBoundingClientRect();

          const x = Math.floor(
            ((event.clientX - rect.left) / rect.width) *
              128,
          );

          const y = Math.floor(
            ((event.clientY - rect.top) / rect.height) *
              128,
          );

          setCoords({
            x: Math.max(0, Math.min(127, x)),
            y: Math.max(0, Math.min(127, y)),
          });
        }}
        onPointerLeave={() => setCoords(null)}
      >
        {/* Raw burst playback */}
        {burst && layer === "raw" && (
          <FrameCanvas
            pixels={burst[frame]}
            low={range.low}
            span={range.span}
          />
        )}

        {/* Original inference target image */}
        {result && (!burst || layer !== "raw") && (
          <img
            src={pngSrc(result.visuals.raw)}
            className="optical-image"
            draggable={false}
            alt="Raw inference target frame"
          />
        )}

        {/* Processed inference maps */}
        {processed && (
          <div
            className="absolute inset-0"
            style={{
              clipPath: wipe
                ? `inset(0 0 0 ${split}%)`
                : undefined,

              opacity:
                layer === "attention"
                  ? opacity / 100
                  : 1,
            }}
          >
            <img
              key={layer}
              src={processed}
              className="optical-image"
              alt={layer}
              draggable={false}
            />
          </div>
        )}

        {/* Prediction and ground truth overlays */}
        {result && targetVisible && (
          <StreakOverlay
            pred={
              prediction
                ? result.endpoints_px
                : null
            }
            gt={groundTruth ? gt : null}
            theta={result.theta_deg}
          />
        )}

        {/* Interactive comparison divider */}
        {wipe && processed && (
          <>
            <div
              className="wipe-divider"
              style={{
                left: `${split}%`,
              }}
            >
              <span>
                <Columns2
                  size={15}
                  strokeWidth={1.7}
                />
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={split}
              aria-label="Comparison divider position"
              className="wipe-input"
              onChange={(event) =>
                setSplit(Number(event.target.value))
              }
            />

            <span className="optical-tag left-3">
              Raw
            </span>

            <span className="optical-tag right-3">
              {
                LAYERS.find(
                  (item) => item.id === layer,
                )?.label
              }
            </span>
          </>
        )}

        {/* Empty state */}
        {!burst && !result && (
          <div
            className="
              absolute inset-0 flex
              items-center justify-center
            "
          >
            <span className="text-sm text-secondary">
              Awaiting observation
            </span>
          </div>
        )}
      </div>

      {/* Pixel coordinates */}
      <div className="optical-readout">
        <span>
          128 × 128 px
          {burst && layer === "raw" && " · stretched"}
        </span>

        <span className="font-mono">
          {coords
            ? `x ${coords.x}   y ${coords.y}`
            : "x —   y —"}
        </span>
      </div>

      {fullscreenError && (
        <p className="text-xs text-recheck">
          Fullscreen is unavailable in this browser.
        </p>
      )}

      {/* Attention opacity control */}
      {layer === "attention" && (
        <div className="space-y-2 py-2">
          <div
            className="
              flex justify-between
              text-xs text-secondary
            "
          >
            <span>Attention composite opacity</span>

            <span className="font-mono">
              {opacity}%
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={opacity}
            aria-label="Attention composite opacity"
            className="w-full"
            onChange={(event) =>
              setOpacity(Number(event.target.value))
            }
          />
        </div>
      )}

      {/* Five-frame filmstrip */}
      {burst && (
        <>
          <div className="filmstrip">
            {burst.map((pixels, index) => (
              <button
                type="button"
                key={index}
                onClick={() => selectFrame(index)}
                aria-label={`Frame ${index + 1}`}
                aria-pressed={frame === index}
                title={
                  index === target
                    ? `Frame ${index + 1} · Inference target`
                    : `Frame ${index + 1}`
                }
              >
                <FrameCanvas
                  pixels={pixels}
                  low={range.low}
                  span={range.span}
                />

                <span>{index + 1}</span>
              </button>
            ))}
          </div>

          {/* Playback controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="optical-icon"
              aria-label="Previous frame"
              title="Previous frame"
              onClick={() =>
                selectFrame(
                  (frame + burst.length - 1) %
                    burst.length,
                )
              }
            >
              <ChevronLeft
                size={17}
                strokeWidth={1.7}
              />
            </button>

            <button
              type="button"
              className="optical-icon"
              aria-label={playing ? "Pause" : "Play"}
              title={playing ? "Pause" : "Play"}
              onClick={togglePlayback}
            >
              {playing ? (
                <Pause
                  size={17}
                  strokeWidth={1.7}
                />
              ) : (
                <Play
                  size={17}
                  strokeWidth={1.7}
                />
              )}
            </button>

            <button
              type="button"
              className="optical-icon"
              aria-label="Next frame"
              title="Next frame"
              onClick={() =>
                selectFrame(
                  (frame + 1) % burst.length,
                )
              }
            >
              <ChevronRight
                size={17}
                strokeWidth={1.7}
              />
            </button>

            <input
              type="range"
              min={0}
              max={burst.length - 1}
              step={1}
              value={frame}
              aria-label="Burst frame"
              className="min-w-0 flex-1"
              onChange={(event) =>
                selectFrame(
                  Number(event.target.value),
                )
              }
            />

            <span
              className="
                font-mono text-xs
                text-secondary
              "
            >
              {frame + 1}/{burst.length}
            </span>
          </div>
        </>
      )}

      {/* Scientific overlay controls */}
      {result && (
        <div className="optical-overlays">
          <label>
            <input
              type="checkbox"
              checked={prediction}
              onChange={(event) =>
                setPrediction(event.target.checked)
              }
            />

            <span className="text-lunar">
              Prediction
            </span>
          </label>

          {gt && (
            <label>
              <input
                type="checkbox"
                checked={groundTruth}
                onChange={(event) =>
                  setGroundTruth(event.target.checked)
                }
              />

              <span className="text-lime-300">
                Ground truth
              </span>
            </label>
          )}

          <span className="ml-auto text-tertiary">
            {targetVisible
              ? "Inference target · 03"
              : "Overlays available on frame 03"}
          </span>
        </div>
      )}
    </div>
  );
}