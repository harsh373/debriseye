import { useState } from "react";

import {
  ArrowLeft,
  Expand,
  Eye,
  Telescope,
} from "lucide-react";

import { pngSrc } from "../api/ml";

import type { Run } from "../lib/run";

import BurstPlayer from "./BurstPlayer";
import DetailedViewport from "./DetailedViewport";
import StreakOverlay from "./StreakOverlay";

import "./pipeline.css";

type Layer =
  | "raw"
  | "i_diff"
  | "line_enhance"
  | "attention";

interface Props {
  run: Run | null;
  preview?: number[][][] | null;
}

interface Stage {
  id: Layer;
  number: string;
  title: string;
  description: string;
}

const STAGES: Stage[] = [
  {
    id: "raw",
    number: "01",
    title: "Raw observation",
    description: "Five-frame telescope burst",
  },
  {
    id: "i_diff",
    number: "02",
    title: "Star suppression",
    description: "Temporal background removal",
  },
  {
    id: "line_enhance",
    number: "03",
    title: "Line enhancement",
    description: "Short-line filter response",
  },
  {
    id: "attention",
    number: "04",
    title: "Spatial attention",
    description: "CBAM and localization",
  },
];

export default function OpticalViewport({
  run,
  preview,
}: Props) {
  const [detail, setDetail] = useState<Layer | null>(null);

  const [prediction, setPrediction] = useState(
    run?.result.triage !== "REJECT_ARTIFACT",
  );

  const [groundTruth, setGroundTruth] = useState(true);

  const burst = run?.burst ?? preview ?? null;

  const result = run?.result;

  const gt = run?.gt?.endpoints_px ?? null;

  if (detail !== null) {
    return (
      <div className="pipeline-detail page-in">
        <div className="pipeline-detail-header">
          <button
            type="button"
            className="glass-button pipeline-back"
            onClick={() => setDetail(null)}
          >
            <ArrowLeft size={16} />
            All stages
          </button>

          <span className="text-sm text-secondary">
            {STAGES.find((stage) => stage.id === detail)?.title}
          </span>
        </div>

        <DetailedViewport
          key={detail}
          run={run}
          preview={preview}
          initialLayer={detail}
        />
      </div>
    );
  }

  return (
    <section className="pipeline-overview page-in">
      <div className="pipeline-heading">
        <div>
          <h2>Detection pipeline</h2>

          <p>
            {run
              ? run.label
              : "Input preview · awaiting inference"}
          </p>
        </div>

        <div className="pipeline-heading-note">
          <Expand size={13} strokeWidth={1.6} />

          <span>Click a stage to inspect</span>
        </div>
      </div>

      <div className="pipeline-grid">
        {STAGES.map((stage) => {
          const raw = stage.id === "raw";

          const attention = stage.id === "attention";

          const available = raw
            ? Boolean(burst || result)
            : Boolean(result);

          return (
            <article
              key={stage.id}
              className="pipeline-stage"
            >
              <div className="stage-heading">
                <span className="stage-number">
                  {stage.number}
                </span>

                <div className="min-w-0">
                  <h3>{stage.title}</h3>

                  <p>{stage.description}</p>
                </div>

                <button
                  type="button"
                  disabled={!available}
                  aria-label={`Inspect ${stage.title}`}
                  title="Expand stage"
                  className="stage-expand"
                  onClick={() => setDetail(stage.id)}
                >
                  <Expand size={14} strokeWidth={1.6} />
                </button>
              </div>

              {raw && burst ? (
                <div className="pipeline-player">
                  <BurstPlayer
                    burst={burst}
                    targetFrame={2}
                  />

                  <button
                    type="button"
                    className="raw-expand-area"
                    aria-label="Inspect raw observation"
                    onClick={() => setDetail("raw")}
                  />
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="stage-image"
                    disabled={!available}
                    onClick={() => setDetail(stage.id)}
                    aria-label={`Expand ${stage.title}`}
                  >
                    {result ? (
                      <>
                        <img
                          src={pngSrc(
                            result.visuals[stage.id],
                          )}
                          alt={stage.title}
                          draggable={false}
                        />

                        {attention && (
                          <StreakOverlay
                            pred={
                              prediction
                                ? result.endpoints_px
                                : null
                            }
                            gt={groundTruth ? gt : null}
                          />
                        )}

                        <span className="stage-hover">
                          <Expand
                            size={19}
                            strokeWidth={1.5}
                          />
                        </span>
                      </>
                    ) : (
                      <div className="stage-awaiting">
                        <Telescope
                          size={22}
                          strokeWidth={1.3}
                        />

                        <span>Awaiting inference</span>
                      </div>
                    )}
                  </button>

                  {attention && result ? (
                    <div className="stage-overlays">
                      <label>
                        <input
                          type="checkbox"
                          checked={prediction}
                          onChange={(event) =>
                            setPrediction(
                              event.target.checked,
                            )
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
                              setGroundTruth(
                                event.target.checked,
                              )
                            }
                          />

                          <span className="text-lime-300">
                            GT
                          </span>
                        </label>
                      )}
                    </div>
                  ) : (
                    <div className="stage-caption">
                      {result && (
                        <>
                          <Eye
                            size={13}
                            strokeWidth={1.5}
                          />

                          <span>
                            {raw
                              ? "Middle frame"
                              : "Frame 03 · 128 × 128"}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}