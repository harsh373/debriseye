import {
  useEffect,
  useState,
} from "react";

import type { ReactNode } from "react";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import {
  Activity,
  Crosshair,
  Focus,
  Layers3,
  LoaderCircle,
  Orbit,
  Radio,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

import { getBenchmarks } from "../api/backend";

import {
  METHODS,
  SNR_BINS,
  num,
  pct,
  type Benchmarks,
  type MethodKey,
} from "../lib/benchmarks";

import AblationTable from "./AblationTable";

import "./benchmarks.css";

const TICK = {
  fill: "#98989f",
  fontSize: 11,
};

const GRID = "rgba(255,255,255,0.065)";

const TOOLTIP = {
  backgroundColor: "#171719",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 14,
  padding: 14,
  color: "#f5f5f7",
  fontSize: 12,
  boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
};

const MARGIN = {
  top: 12,
  right: 18,
  left: 0,
  bottom: 12,
};

const COLORS: Record<MethodKey, string> = {
  debriseye: "#9be4f5",
  uncalibrated: "#f3a6bc",
  no_enhance: "#b9a1f5",
  radon: "#efb578",
  classical_short_line: "#9dd5a6",
  classical_radon: "#a1a1aa",
};

function ChartPanel({
  title,
  description,
  children,
  xAxis,
  yAxis,
}: {
  title: string;
  description: string;
  children: ReactNode;
  xAxis: string;
  yAxis: string;
}) {
  return (
    <section className="benchmark-chart">
      <div className="benchmark-chart-heading">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>

      <div className="benchmark-chart-body">
        {children}
      </div>

      <div className="benchmark-axis">
        <span>X · {xAxis}</span>
        <span>Y · {yAxis}</span>
      </div>
    </section>
  );
}

function Metric({
  icon,
  label,
  value,
  description,
  accent = false,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  description: string;
  accent?: boolean;
}) {
  return (
    <div
      className={
        "benchmark-metric " +
        (accent ? "benchmark-metric-accent" : "")
      }
    >
      <div className="benchmark-metric-label">
        {icon}
        <span>{label}</span>
      </div>

      <strong>{value}</strong>

      <p>{description}</p>
    </div>
  );
}

function CalibrationComparison({
  data,
}: {
  data: Benchmarks;
}) {
  const deterministic =
    data.methods.uncalibrated?.overall.ece;

  const uncalibratedMC =
    data.reliability.k20_T1[0];

  const calibratedMC =
    data.reliability.k20_calibrated[0];

  const temperature = data.calibration.T;

  const samples = data.calibration.K;

  const calibrationReduction =
    uncalibratedMC > 0
      ? (
          (uncalibratedMC - calibratedMC) /
          uncalibratedMC
        ) * 100
      : null;

  const combinedReduction =
    deterministic != null &&
    deterministic > 0
      ? (
          (deterministic - calibratedMC) /
          deterministic
        ) * 100
      : null;

  return (
    <div className="mt-6 border-t border-white/[0.07] pt-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-medium tracking-tight">
            Uncertainty calibration
          </h3>

          <p className="mt-1 text-[12px] text-secondary">
            Expected calibration error across inference
            configurations. Lower is better.
          </p>
        </div>

        <div
          className="
            rounded-full border border-white/[0.08]
            bg-white/[0.035] px-3 py-1.5
            font-mono text-[12px] text-secondary
          "
        >
          T = {num(temperature, 4)}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div
          className="
            rounded-2xl border border-white/[0.065]
            bg-white/[0.025] p-4
          "
        >
          <div className="mb-3 flex items-center gap-2">
            <span className="size-2 rounded-full bg-zinc-400" />

            <span className="text-[13px] text-secondary">
              Deterministic
            </span>
          </div>

          <div
            className="
              text-[27px] font-medium
              tracking-[-0.045em]
              tabular-nums
            "
          >
            {num(deterministic, 5)}
          </div>

          <div className="mt-2 font-mono text-[12px] text-tertiary">
            K = 1 · T = 1
          </div>
        </div>

        <div
          className="
            rounded-2xl border border-white/[0.065]
            bg-white/[0.025] p-4
          "
        >
          <div className="mb-3 flex items-center gap-2">
            <span className="size-2 rounded-full bg-rose-300" />

            <span className="text-[13px] text-secondary">
              MC Dropout
            </span>
          </div>

          <div
            className="
              text-[27px] font-medium
              tracking-[-0.045em]
              tabular-nums
            "
          >
            {num(uncalibratedMC, 5)}
          </div>

          <div className="mt-2 font-mono text-[12px] text-tertiary">
            K = {samples} · T = 1
          </div>
        </div>

        <div
          className="
            rounded-2xl border border-cyan-200/15
            bg-cyan-200/[0.045] p-4
          "
        >
          <div className="mb-3 flex items-center gap-2">
            <span className="size-2 rounded-full bg-cyan-200" />

            <span className="text-[13px] text-lunar">
              Calibrated MC Dropout
            </span>
          </div>

          <div
            className="
              text-[27px] font-medium
              tracking-[-0.045em]
              tabular-nums text-lunar
            "
          >
            {num(calibratedMC, 5)}
          </div>

          <div className="mt-2 font-mono text-[12px] text-secondary">
            K = {samples} · T = {num(temperature)}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          className="
            flex items-center justify-between
            gap-4 rounded-xl border
            border-white/[0.06]
            bg-white/[0.02] px-4 py-3.5
          "
        >
          <div>
            <div className="text-[13px] font-medium">
              Temperature scaling
            </div>

            <div className="mt-1 text-[11px] text-secondary">
              ECE reduction at fixed K = {samples}
            </div>
          </div>

          <strong
            className="
              text-[23px] font-medium
              tracking-tight text-alert
              tabular-nums
            "
          >
            {calibrationReduction === null
              ? "–"
              : `${calibrationReduction.toFixed(2)}%`}
          </strong>
        </div>

        <div
          className="
            flex items-center justify-between
            gap-4 rounded-xl border
            border-white/[0.06]
            bg-white/[0.02] px-4 py-3.5
          "
        >
          <div>
            <div className="text-[13px] font-medium">
              Combined improvement
            </div>

            <div className="mt-1 text-[11px] text-secondary">
              ECE reduction over deterministic inference
            </div>
          </div>

          <strong
            className="
              text-[23px] font-medium
              tracking-tight text-alert
              tabular-nums
            "
          >
            {combinedReduction === null
              ? "–"
              : `${combinedReduction.toFixed(2)}%`}
          </strong>
        </div>
      </div>
    </div>
  );
}

function ReliabilityChart({
  data,
}: {
  data: Benchmarks;
}) {
  const before = data.reliability.k20_T1;
  const after = data.reliability.k20_calibrated;

  const bins = (
    reliability: Benchmarks["reliability"]["k20_T1"],
  ) =>
    reliability[1]
      .filter(
        (bin) =>
          bin.count > 0 &&
          Number.isFinite(bin.confidence) &&
          Number.isFinite(bin.accuracy),
      )
      .sort(
        (a, b) => a.confidence - b.confidence,
      );

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ScatterChart margin={MARGIN}>
        <CartesianGrid
          stroke={GRID}
          strokeDasharray="3 5"
        />

        <XAxis
          type="number"
          dataKey="confidence"
          name="Confidence"
          domain={[0, 1]}
          tick={TICK}
          stroke="#48484d"
          tickLine={false}
        />

        <YAxis
          type="number"
          dataKey="accuracy"
          name="Observed positive frequency"
          domain={[0, 1]}
          tick={TICK}
          width={42}
          stroke="#48484d"
          tickLine={false}
        />

        <ZAxis
          type="number"
          dataKey="count"
          name="Samples"
          range={[22, 145]}
        />

        <ReferenceLine
          segment={[
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ]}
          stroke="#84848c"
          strokeDasharray="6 5"
        />

        <Tooltip
          contentStyle={TOOLTIP}
          cursor={{
            strokeDasharray: "3 3",
          }}
        />

        <Legend
          wrapperStyle={{
            fontSize: 12,
            paddingTop: 16,
          }}
        />

        <Scatter
          name={`MC Dropout · ECE ${num(before[0], 5)}`}
          data={bins(before)}
          fill="#f3a6bc"
          line={{
            stroke: "#f3a6bc",
            strokeWidth: 1.8,
          }}
          legendType="line"
          isAnimationActive={false}
        />

        <Scatter
          name={`Calibrated · ECE ${num(after[0], 5)}`}
          data={bins(after)}
          fill="#9be4f5"
          line={{
            stroke: "#9be4f5",
            strokeWidth: 2.5,
          }}
          legendType="line"
          isAnimationActive={false}
        />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

function CurveChart({
  data,
  selected,
  kind,
}: {
  data: Benchmarks;
  selected: MethodKey[];
  kind: "roc" | "pr";
}) {
  const roc = kind === "roc";

  const overall = data.methods.debriseye.overall;

  const total = overall.n_pos + overall.n_neg;

  const baseline =
    total > 0 ? overall.n_pos / total : null;

  return (
    <ResponsiveContainer width="100%" height={300}>
      <ScatterChart margin={MARGIN}>
        <CartesianGrid
          stroke={GRID}
          strokeDasharray="3 5"
        />

        <XAxis
          type="number"
          dataKey={roc ? "fpr" : "recall"}
          name={
            roc ? "False positive rate" : "Recall"
          }
          domain={[0, 1]}
          tick={TICK}
          stroke="#48484d"
          tickLine={false}
        />

        <YAxis
          type="number"
          dataKey={roc ? "tpr" : "precision"}
          name={
            roc ? "True positive rate" : "Precision"
          }
          domain={[0, 1]}
          tick={TICK}
          width={42}
          stroke="#48484d"
          tickLine={false}
        />

        <ZAxis range={[3, 3]} />

        {roc ? (
          <ReferenceLine
            segment={[
              { x: 0, y: 0 },
              { x: 1, y: 1 },
            ]}
            stroke="#71717a"
            strokeDasharray="6 5"
          />
        ) : baseline !== null ? (
          <ReferenceLine
            y={baseline}
            stroke="#71717a"
            strokeDasharray="6 5"
          />
        ) : null}

        <Tooltip
          contentStyle={TOOLTIP}
          cursor={{
            strokeDasharray: "3 3",
          }}
          formatter={(value) =>
            typeof value === "number"
              ? value.toFixed(4)
              : String(value)
          }
        />

        <Legend
          wrapperStyle={{
            fontSize: 11,
            paddingTop: 16,
          }}
        />

        {METHODS.filter(
          (method) =>
            selected.includes(method.key) &&
            data.curves[method.key]?.[kind]?.length,
        ).map((method) => {
          const metrics =
            data.methods[method.key]?.overall;

          const score = roc
            ? metrics?.roc_auc
            : metrics?.pr_auc;

          return (
            <Scatter
              key={method.key}
              name={`${method.label} · ${num(score)}`}
              data={data.curves[method.key][kind]}
              fill={COLORS[method.key]}
              line={{
                stroke: COLORS[method.key],
                strokeWidth:
                  method.key === "debriseye"
                    ? 2.8
                    : 1.4,
              }}
              legendType="line"
              isAnimationActive={false}
            />
          );
        })}
      </ScatterChart>
    </ResponsiveContainer>
  );
}

function SpotGeoEvaluation({
  data,
}: {
  data: Benchmarks["spotgeo"];
}) {
  const { all, by_cls } = data;

  const segments = [
    {
      label: "Alert SSA",
      value: all.triage.ALERT_SSA,
      color: "#72e5b0",
    },
    {
      label: "Human recheck",
      value: all.triage.HUMAN_RECHECK,
      color: "#f2c479",
    },
    {
      label: "Rejected",
      value: all.triage.REJECT_ARTIFACT,
      color: "#f49aa9",
    },
  ];

  return (
    <section className="spotgeo-evaluation">
      <div className="spotgeo-title">
        <div className="benchmark-section-title">
          <Orbit size={19} strokeWidth={1.6} />

          <h3>ESA SpotGEO</h3>
        </div>

        <span>Real-sky evaluation</span>
      </div>

      <div className="spotgeo-content">
        <div className="spotgeo-main">
          <strong>
            {pct(all.false_streak_rate_f1, 1)}
          </strong>

          <p>Flagged at the F1 threshold</p>

          <span>
            {all.n.toLocaleString()} telescope crops
          </span>
        </div>

        <div className="spotgeo-distribution">
          <div className="spotgeo-bar">
            {segments.map((segment) => (
              <div
                key={segment.label}
                style={{
                  width: `${segment.value * 100}%`,
                  background: segment.color,
                }}
                title={`${segment.label} · ${pct(
                  segment.value,
                )}`}
              />
            ))}
          </div>

          <div className="spotgeo-segments">
            {segments.map((segment) => (
              <div key={segment.label}>
                <span>
                  <i
                    style={{
                      background: segment.color,
                    }}
                  />

                  {segment.label}
                </span>

                <strong>
                  {pct(segment.value)}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      <details className="spotgeo-details">
        <summary>Additional measurements</summary>

        <div className="spotgeo-extra">
          {Object.entries(by_cls).map(
            ([name, group]) => (
              <div key={name}>
                <span>
                  Class {name} · {group.n} crops
                </span>

                <strong>
                  {pct(group.false_streak_rate_f1)}
                </strong>
              </div>
            ),
          )}

          <div>
            <span>SpotGEO mean σ²</span>

            <strong>
              {all.mean_sigma2.toExponential(3)}
            </strong>
          </div>

          <div>
            <span>Reference test mean σ²</span>

            <strong>
              {data.synthetic_test_mean_sigma2.toExponential(
                3,
              )}
            </strong>
          </div>
        </div>
      </details>

      <p className="spotgeo-note">
        Elevated false detections indicate limited
        real-sky generalization.
      </p>
    </section>
  );
}

export default function BenchmarksLab() {
  const [data, setData] =
    useState<Benchmarks | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [retry, setRetry] = useState(0);

  const [selected, setSelected] =
    useState<MethodKey[]>(
      METHODS.map((method) => method.key),
    );

  useEffect(() => {
    let cancelled = false;

    getBenchmarks()
      .then((payload) => {
        if (cancelled) return;

        const benchmarks = payload.benchmarks;

        if (
          !benchmarks?.methods?.debriseye ||
          !benchmarks.reliability?.k20_T1 ||
          !benchmarks.reliability?.k20_calibrated ||
          !benchmarks.curves ||
          !benchmarks.spotgeo
        ) {
          throw new Error(
            "Unexpected benchmark data structure.",
          );
        }

        setData(benchmarks);
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(err.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [retry]);

  function toggleMethod(key: MethodKey) {
    setSelected((previous) => {
      if (previous.includes(key)) {
        if (previous.length === 1) {
          return previous;
        }

        return previous.filter(
          (item) => item !== key,
        );
      }

      return [...previous, key];
    });
  }

  if (error) {
    return (
      <div className="glass-panel benchmark-empty">
        <p>{error}</p>

        <button
          type="button"
          className="glass-button flex items-center gap-2 px-4 py-2"
          onClick={() => {
            setError(null);
            setRetry((value) => value + 1);
          }}
        >
          <RefreshCw size={15} />
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="glass-panel benchmark-empty">
        <LoaderCircle
          size={26}
          strokeWidth={1.5}
          className="motion-safe:animate-spin"
        />

        <span>Loading benchmark results…</span>
      </div>
    );
  }

  const full = data.methods.debriseye;
  const metrics = full.overall;

  const lowSnr = full.by_snr["snr<3"];

  const before = data.reliability.k20_T1[0];
  const after = data.reliability.k20_calibrated[0];

  const recallRows = SNR_BINS.map((bin) => {
    const row: Record<string, string | number> = {
      bin,
    };

    for (const method of METHODS) {
      const value =
        data.methods[method.key]?.by_snr?.[bin]?.recall;

      if (
        typeof value === "number" &&
        Number.isFinite(value)
      ) {
        row[method.key] = value;
      }
    }

    return row;
  });

  const availableMethods = METHODS.filter(
    (method) => data.methods[method.key],
  );

  return (
    <div className="benchmark-page">
      <section className="benchmark-overview">
        <div className="benchmark-overview-heading">
          <div>
            <h2>Model performance</h2>

            <p>
              {(
                metrics.n_pos + metrics.n_neg
              ).toLocaleString()}{" "}
              test observations
            </p>
          </div>

          <div className="benchmark-evaluation-tag">
            <Layers3 size={15} strokeWidth={1.6} />

            Phase 2
          </div>
        </div>

        <div className="benchmark-metrics">
          <Metric
            icon={
              <Activity size={17} strokeWidth={1.6} />
            }
            label="F1 score"
            value={num(metrics.f1)}
            description="Detection performance"
            accent
          />

          <Metric
            icon={
              <Radio size={17} strokeWidth={1.6} />
            }
            label="ROC-AUC"
            value={num(metrics.roc_auc)}
            description="Class discrimination"
          />

          <Metric
            icon={
              <Focus size={17} strokeWidth={1.6} />
            }
            label="Low-SNR recall"
            value={pct(lowSnr?.recall)}
            description="SNR below 3"
          />

          <Metric
            icon={
              <ShieldCheck
                size={17}
                strokeWidth={1.6}
              />
            }
            label="Cosmic-ray FAR"
            value={pct(metrics.fpr_cosmic, 2)}
            description="False alarms"
          />

          <Metric
            icon={
              <Crosshair
                size={17}
                strokeWidth={1.6}
              />
            }
            label="Endpoint error"
            value={
              metrics.mee_px === null
                ? "–"
                : `${num(metrics.mee_px, 2)} px`
            }
            description="Mean localization error"
          />

          <Metric
            icon={
              <Layers3
                size={17}
                strokeWidth={1.6}
              />
            }
            label="Calibrated ECE"
            value={num(after, 5)}
            description={`Before scaling ${num(before, 5)}`}
          />
        </div>

        <CalibrationComparison data={data} />
      </section>

      <section className="benchmark-selector">
        <div className="benchmark-selector-heading">
          <h3>Compare methods</h3>

          <div>
            <button
              type="button"
              onClick={() =>
                setSelected(["debriseye"])
              }
            >
              Full model only
            </button>

            <button
              type="button"
              onClick={() =>
                setSelected(
                  availableMethods.map(
                    (method) => method.key,
                  ),
                )
              }
            >
              Show all
            </button>
          </div>
        </div>

        <div className="benchmark-methods">
          {availableMethods.map((method) => (
            <button
              type="button"
              key={method.key}
              aria-pressed={selected.includes(
                method.key,
              )}
              onClick={() =>
                toggleMethod(method.key)
              }
            >
              <i
                style={{
                  background: COLORS[method.key],
                }}
              />

              {method.label}
            </button>
          ))}
        </div>
      </section>

      <div className="benchmark-chart-grid">
        <ChartPanel
          title="Recall vs. SNR"
          description="Highlighted region represents SNR below 3."
          xAxis="Signal-to-noise ratio"
          yAxis="Recall"
        >
          <ResponsiveContainer width="100%" height={300}>
            <LineChart
              data={recallRows}
              margin={MARGIN}
            >
              <CartesianGrid
                stroke={GRID}
                strokeDasharray="3 5"
              />

              <XAxis
                dataKey="bin"
                tick={TICK}
                stroke="#48484d"
                tickLine={false}
              />

              <YAxis
                domain={[0, 1]}
                width={44}
                tick={TICK}
                stroke="#48484d"
                tickLine={false}
                tickFormatter={(value: number) =>
                  pct(value, 0)
                }
              />

              <ReferenceArea
                x1="1.0-1.5"
                x2="2.0-3.0"
                fill="#e8b66d"
                fillOpacity={0.09}
                label={{
                  value: "SNR < 3",
                  position: "insideBottom",
                  fill: "#e8bd83",
                  fontSize: 11,
                }}
              />

              <Tooltip
                contentStyle={TOOLTIP}
                formatter={(value) =>
                  typeof value === "number"
                    ? pct(value)
                    : String(value)
                }
              />

              <Legend
                wrapperStyle={{
                  fontSize: 11,
                  paddingTop: 16,
                }}
              />

              {availableMethods
                .filter((method) =>
                  selected.includes(method.key),
                )
                .map((method) => (
                  <Line
                    key={method.key}
                    type="linear"
                    dataKey={method.key}
                    name={method.label}
                    stroke={COLORS[method.key]}
                    strokeWidth={
                      method.key === "debriseye"
                        ? 3
                        : 1.5
                    }
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartPanel>

        <ChartPanel
          title="Reliability diagram"
          description={`Fixed K=${data.calibration.K} · ECE ${num(before, 5)} → ${num(after, 5)}`}
          xAxis="Confidence"
          yAxis="Observed positive frequency"
        >
          <ReliabilityChart data={data} />
        </ChartPanel>

        <ChartPanel
          title="ROC curves"
          description="Receiver operating characteristic."
          xAxis="False positive rate"
          yAxis="True positive rate"
        >
          <CurveChart
            data={data}
            selected={selected}
            kind="roc"
          />
        </ChartPanel>

        <ChartPanel
          title="Precision–recall curves"
          description="Precision across measured recall levels."
          xAxis="Recall"
          yAxis="Precision"
        >
          <CurveChart
            data={data}
            selected={selected}
            kind="pr"
          />
        </ChartPanel>
      </div>

      <AblationTable data={data} />

      <SpotGeoEvaluation data={data.spotgeo} />
    </div>
  );
}