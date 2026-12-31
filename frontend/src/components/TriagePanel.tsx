import { useState } from "react";

import {
  ChevronDown,
  Crosshair,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";

import type { Run } from "../lib/run";
import type { Calibration } from "../types";

import {
  simulateTriage,
  type Thresholds,
} from "../lib/triage";

import TriageBadge from "./TriageBadge";

import "./localization.css";

interface Props {
  run: Run;
  cal: Calibration | null;
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="result-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Coordinate({
  axis,
  value,
  groundTruth = false,
}: {
  axis: string;
  value: number;
  groundTruth?: boolean;
}) {
  return (
    <div className="coordinate-value">
      <span
        className={
          groundTruth
            ? "coordinate-axis coordinate-axis-gt"
            : "coordinate-axis"
        }
      >
        {axis}
      </span>

      <strong>{value.toFixed(2)}</strong>

      <span className="coordinate-unit">px</span>
    </div>
  );
}

function LocalizationPanel({
  run,
}: {
  run: Run;
}) {
  const { result, gt } = run;

  const [x1, y1, x2, y2] = result.endpoints_px;

  const gtEnds = gt?.endpoints_px ?? null;

  const length = Math.hypot(
    x2 - x1,
    y2 - y1,
  );

  // Endpoint order is arbitrary in the model.
  // Use the same minimum-distance pairing as endpointError().
  let alignedGT = gtEnds;

  if (gtEnds) {
    const [gx1, gy1, gx2, gy2] = gtEnds;

    const straight =
      Math.hypot(x1 - gx1, y1 - gy1) +
      Math.hypot(x2 - gx2, y2 - gy2);

    const swapped =
      Math.hypot(x1 - gx2, y1 - gy2) +
      Math.hypot(x2 - gx1, y2 - gy1);

    if (swapped < straight) {
      alignedGT = [gx2, gy2, gx1, gy1];
    }
  }

  return (
    <div className="localization-section">
      <div className="localization-header">
        <div className="localization-title">
          <Crosshair
            size={18}
            strokeWidth={1.6}
          />

          <h3>Streak localization</h3>
        </div>

        <span className="localization-resolution">
          128 × 128 px · Origin at top left
        </span>
      </div>

      <div className="localization-grid">
        {/* Endpoint A */}
        <div className="endpoint-card">
          <div className="endpoint-heading">
            <span className="endpoint-dot" />

            <span>Endpoint A</span>
          </div>

          <div className="coordinate-pair">
            <Coordinate axis="X₁" value={x1} />
            <Coordinate axis="Y₁" value={y1} />
          </div>

          {alignedGT && (
            <div className="ground-truth-row">
              <span className="ground-truth-label">
                GT
              </span>

              <span>
                ({alignedGT[0].toFixed(2)},{" "}
                {alignedGT[1].toFixed(2)})
              </span>
            </div>
          )}
        </div>

        {/* Endpoint B */}
        <div className="endpoint-card">
          <div className="endpoint-heading">
            <span className="endpoint-dot" />

            <span>Endpoint B</span>
          </div>

          <div className="coordinate-pair">
            <Coordinate axis="X₂" value={x2} />
            <Coordinate axis="Y₂" value={y2} />
          </div>

          {alignedGT && (
            <div className="ground-truth-row">
              <span className="ground-truth-label">
                GT
              </span>

              <span>
                ({alignedGT[2].toFixed(2)},{" "}
                {alignedGT[3].toFixed(2)})
              </span>
            </div>
          )}
        </div>

        {/* Geometry */}
        <div className="endpoint-card geometry-card">
          <div className="endpoint-heading">
            <span>Streak geometry</span>
          </div>

          <div className="geometry-values">
            <div>
              <span>Orientation θ</span>

              <strong>
                {result.theta_deg.toFixed(2)}°
              </strong>
            </div>

            <div>
              <span>Length</span>

              <strong>
                {length.toFixed(2)}
                <small> px</small>
              </strong>
            </div>
          </div>

          {gt?.theta_deg != null && (
            <div className="ground-truth-row">
              <span className="ground-truth-label">
                GT θ
              </span>

              <span>
                {gt.theta_deg.toFixed(2)}°
              </span>
            </div>
          )}
        </div>
      </div>

      {gt && !gt.has_debris && (
        <p className="localization-notice">
          Ground truth contains no debris. The displayed
          coordinates are model localization outputs.
        </p>
      )}

      {result.triage === "REJECT_ARTIFACT" && (
        <p className="localization-notice">
          Rejected as an artifact. These coordinates do
          not represent a confirmed debris detection.
        </p>
      )}
    </div>
  );
}

function Meter({
  label,
  display,
  value,
  max,
  markers,
}: {
  label: string;
  display: string;
  value: number;
  max: number;
  markers: number[];
}) {
  function percentage(number: number) {
    return `${Math.max(
      0,
      Math.min(100, (number / max) * 100),
    )}%`;
  }

  return (
    <div className="compact-meter">
      <div className="compact-meter-label">
        <span>{label}</span>

        <span className="font-mono">
          {display}
        </span>
      </div>

      <div className="uncertainty-track">
        <div
          className="uncertainty-fill"
          style={{
            width: percentage(value),
          }}
        />

        {markers.map((marker, index) => (
          <span
            key={index}
            className="uncertainty-marker"
            style={{
              left: percentage(marker),
            }}
          />
        ))}
      </div>
    </div>
  );
}

function Sandbox({
  run,
  cal,
}: {
  run: Run;
  cal: Calibration;
}) {
  const [open, setOpen] = useState(false);

  const [custom, setCustom] =
    useState<Thresholds | null>(null);

  const thresholds = custom ?? cal;

  const result = run.result;

  const decision = simulateTriage(
    result.p_hat,
    result.sigma2,
    thresholds,
  );

  const varianceLimit = Math.max(
    cal.sigma2_max * 4,
    result.sigma2 * 1.25,
    1e-8,
  );

  function update(
    key: keyof Thresholds,
    value: number,
  ) {
    setCustom({
      ...thresholds,
      [key]: value,
    });
  }

  return (
    <div className="compact-sandbox">
      <button
        type="button"
        className="sandbox-trigger"
        aria-expanded={open}
        onClick={() =>
          setOpen((previous) => !previous)
        }
      >
        <div className="flex items-center gap-3">
          <SlidersHorizontal
            size={17}
            strokeWidth={1.6}
          />

          <span>Triage sandbox</span>

          {custom && (
            <span className="text-xs text-recheck">
              Modified
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="sandbox-hint">
            Explore decision thresholds
          </span>

          <ChevronDown
            size={17}
            className={
              "transition-transform duration-300 " +
              (open ? "rotate-180" : "")
            }
          />
        </div>
      </button>

      {open && (
        <div className="sandbox-content page-in">
          <div className="sandbox-sliders">
            <label>
              <span>
                Alert threshold

                <strong>
                  {thresholds.alert_p.toFixed(4)}
                </strong>
              </span>

              <input
                type="range"
                min={thresholds.reject_p}
                max={1}
                step={0.0001}
                value={thresholds.alert_p}
                onChange={(event) =>
                  update(
                    "alert_p",
                    Number(event.target.value),
                  )
                }
              />
            </label>

            <label>
              <span>
                Rejection threshold

                <strong>
                  {thresholds.reject_p.toFixed(4)}
                </strong>
              </span>

              <input
                type="range"
                min={0}
                max={thresholds.alert_p}
                step={0.0001}
                value={thresholds.reject_p}
                onChange={(event) =>
                  update(
                    "reject_p",
                    Number(event.target.value),
                  )
                }
              />
            </label>

            <label>
              <span>
                Maximum variance

                <strong>
                  {thresholds.sigma2_max.toExponential(3)}
                </strong>
              </span>

              <input
                type="range"
                min={0}
                max={varianceLimit}
                step={varianceLimit / 2000}
                value={thresholds.sigma2_max}
                onChange={(event) =>
                  update(
                    "sigma2_max",
                    Number(event.target.value),
                  )
                }
              />
            </label>
          </div>

          <div className="sandbox-footer">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-secondary">
                Simulated decision
              </span>

              <div
                key={decision}
                className="page-in"
                aria-live="polite"
              >
                <TriageBadge triage={decision} />
              </div>
            </div>

            <button
              type="button"
              disabled={!custom}
              onClick={() => setCustom(null)}
              className="
                glass-button flex items-center gap-2
                px-4 py-2.5 text-[13px]
              "
            >
              <RotateCcw size={14} />

              Reset calibration
            </button>
          </div>

          <p className="text-xs text-secondary">
            {result.sigma2 > thresholds.sigma2_max
              ? "Variance exceeds the permitted maximum."
              : result.p_hat >= thresholds.alert_p
                ? "Confidence meets the alert threshold."
                : result.p_hat < thresholds.reject_p
                  ? "Confidence falls below the rejection threshold."
                  : "Confidence lies within the human review interval."}
          </p>

          <p className="text-xs text-tertiary">
            Simulation only. The recorded inference
            decision remains unchanged.
          </p>
        </div>
      )}
    </div>
  );
}

export default function TriagePanel({
  run,
  cal,
}: Props) {
  const { result, endpointErr } = run;

  const varianceMax = Math.max(
    (cal?.sigma2_max ?? 0) * 2,
    result.sigma2 * 1.15,
    1e-8,
  );

  return (
    <section className="glass-panel compact-results page-in">
      {/* Primary inference results */}
      <div className="result-row">
        <div className="result-decision">
          <span>Model decision</span>

          <TriageBadge triage={result.triage} />
        </div>

        <Metric
          label="Confidence"
          value={`${(result.p_hat * 100).toFixed(2)}%`}
        />

        <Metric
          label="Variance σ²"
          value={result.sigma2.toExponential(2)}
        />

        <Metric
          label="Orientation"
          value={`${result.theta_deg.toFixed(1)}°`}
        />

        <Metric
          label="Endpoint error"
          value={
            endpointErr !== null
              ? `${endpointErr.toFixed(2)} px`
              : "N/A"
          }
        />

        <Metric
          label="Inference"
          value={`${(result.latency_ms / 1000).toFixed(2)} s`}
        />
      </div>

      {/* Prominent localization outputs */}
      <LocalizationPanel run={run} />

      {/* Uncertainty meters */}
      <div className="result-meters">
        <Meter
          label="Calibrated confidence p̂"
          value={result.p_hat}
          max={1}
          display={result.p_hat.toFixed(4)}
          markers={
            cal
              ? [cal.reject_p, cal.alert_p]
              : []
          }
        />

        <Meter
          label="Epistemic variance σ²"
          value={result.sigma2}
          max={varianceMax}
          display={result.sigma2.toExponential(3)}
          markers={
            cal ? [cal.sigma2_max] : []
          }
        />
      </div>

      {cal && (
        <div className="threshold-summary">
          <span>
            Reject below{" "}
            <strong>
              {cal.reject_p.toFixed(4)}
            </strong>
          </span>

          <span>
            Alert at{" "}
            <strong>
              {cal.alert_p.toFixed(4)}
            </strong>
          </span>

          <span>
            Maximum variance{" "}
            <strong>
              {cal.sigma2_max.toExponential(3)}
            </strong>
          </span>
        </div>
      )}

      {/* Interactive threshold simulation */}
      {cal ? (
        <Sandbox
          key={run.id}
          run={run}
          cal={cal}
        />
      ) : (
        <p className="text-xs text-secondary">
          Reconnect the ML engine to enable threshold
          simulation.
        </p>
      )}
    </section>
  );
}