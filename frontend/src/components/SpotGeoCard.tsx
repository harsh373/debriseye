import { Telescope } from "lucide-react";

import {
  pct,
  type Benchmarks,
} from "../lib/benchmarks";

import type { Triage } from "../types";

const SEGMENTS: {
  key: Triage;
  label: string;
  color: string;
}[] = [
  {
    key: "ALERT_SSA",
    label: "Alert SSA",
    color: "#72e5b0",
  },
  {
    key: "HUMAN_RECHECK",
    label: "Human recheck",
    color: "#f2c479",
  },
  {
    key: "REJECT_ARTIFACT",
    label: "Reject artifact",
    color: "#f49aa9",
  },
];

export default function SpotGeoCard({
  data,
}: {
  data: Benchmarks["spotgeo"];
}) {
  const { all } = data;

  return (
    <section className="glass-panel bm-spotgeo">
      <div className="bm-header">
        <div>
          <h2>ESA SpotGEO</h2>

          <p>
            Evaluation on real telescope imagery.
          </p>
        </div>

        <Telescope
          size={22}
          strokeWidth={1.5}
          className="text-secondary"
        />
      </div>

      <div className="bm-spot-grid">
        <div className="bm-spot-metrics">
          <div>
            <span>Real telescope crops</span>

            <strong>
              {all.n.toLocaleString()}
            </strong>
          </div>

          <div>
            <span>Flagged at F1 threshold</span>

            <strong className="text-recheck">
              {pct(all.false_streak_rate_f1)}
            </strong>
          </div>

          <div>
            <span>Mean variance σ²</span>

            <strong>
              {all.mean_sigma2.toExponential(2)}
            </strong>
          </div>
        </div>

        <div className="bm-spot-distribution">
          <h3>Triage distribution</h3>

          <div className="bm-spot-bar">
            {SEGMENTS.map((segment) => (
              <div
                key={segment.key}
                style={{
                  width: `${
                    all.triage[segment.key] * 100
                  }%`,
                  background: segment.color,
                }}
                title={`${segment.label} · ${pct(
                  all.triage[segment.key],
                )}`}
              />
            ))}
          </div>

          <div className="bm-spot-legend">
            {SEGMENTS.map((segment) => (
              <div key={segment.key}>
                <span>
                  <i
                    style={{
                      background: segment.color,
                    }}
                  />

                  {segment.label}
                </span>

                <strong>
                  {pct(all.triage[segment.key])}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}