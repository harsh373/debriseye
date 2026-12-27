import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { getBenchmarks } from "../api/backend";
import { METHODS, SNR_BINS, num, pct, type Benchmarks } from "../lib/benchmarks";
import AblationTable from "./AblationTable";
import SpotGeoCard from "./SpotGeoCard";

const TICK = { fill: "#94a3b8", fontSize: 11 };
const TOOLTIP_STYLE = { background: "#0f172a", border: "1px solid #334155", fontSize: 12 };
const GRID = "#1e293b";

const tipValue = (v: unknown): string => (typeof v === "number" ? v.toFixed(3) : String(v));
const tipPct = (v: unknown): string => (typeof v === "number" ? pct(v) : String(v));

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{title}</h3>
      {note && <p className="mb-2 mt-0.5 text-[11px] text-slate-500">{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold text-cyan-200">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

export default function BenchmarksLab() {
  const [data, setData] = useState<Benchmarks | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBenchmarks()
      .then((p) => {
        if (!p.benchmarks?.methods?.debriseye) throw new Error("unexpected benchmarks.json shape");
        setData(p.benchmarks);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const recallRows = useMemo(() => {
    if (!data) return [];
    return SNR_BINS.map((bin) => {
      const row: Record<string, number | string> = { bin };
      for (const m of METHODS) {
        const v = data.methods[m.key]?.by_snr?.[bin]?.recall;
        if (typeof v === "number") row[m.key] = v;
      }
      return row;
    });
  }, [data]);

  if (error) {
    return <div className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">Backend: {error}</div>;
  }
  if (!data) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading benchmarks…</div>;
  }

  const full = data.methods.debriseye;
  const eceBefore = data.reliability.k20_T1[0];
  const eceAfter = data.reliability.k20_calibrated[0];
  const bins = (r: Benchmarks["reliability"]["k20_T1"]) =>
    r[1].filter((b) => b.count > 0 && Number.isFinite(b.accuracy) && Number.isFinite(b.confidence));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="F1" value={num(full.overall.f1)} sub={`n = ${full.overall.n_pos} pos / ${full.overall.n_neg} neg`} />
        <Kpi
          label="Recall at SNR < 3"
          value={pct(full.by_snr["snr<3"]?.recall)}
          sub={`${full.by_snr["snr<3"]?.n_pos ?? "?"} positives`}
        />
        <Kpi label="Cosmic-ray FAR" value={pct(full.overall.fpr_cosmic, 2)} sub="false alarms on cosmic-ray negatives" />
        <Kpi label="Mean endpoint error" value={`${num(full.overall.mee_px, 2)} px`} sub="MEE on detected streaks" />
        <Kpi label="ECE · uncalibrated" value={num(eceBefore)} sub="T = 1, K = 20" />
        <Kpi label="ECE · calibrated" value={num(eceAfter)} sub={`T = ${data.calibration.T.toFixed(3)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Recall vs. SNR"
          note="Highlighted band: the SNR < 3 regime the project targets. Operating-point recall per SNR bin, as stored in benchmarks.json."
        >
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={recallRows} margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis
                dataKey="bin"
                tick={TICK}
                stroke="#475569"
                label={{ value: "SNR bin", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
              />
              <YAxis domain={[0, 1]} tick={TICK} stroke="#475569" tickFormatter={(v: number) => `${v * 100}%`} />
              <ReferenceArea
                x1="1.0-1.5"
                x2="2.0-3.0"
                fill="#f59e0b"
                fillOpacity={0.08}
                label={{ value: "SNR < 3", position: "insideTop", fill: "#fbbf24", fontSize: 11 }}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={tipPct} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {METHODS.map((m) => (
                <Line
                  key={m.key}
                  dataKey={m.key}
                  name={m.label}
                  stroke={m.color}
                  strokeWidth={m.key === "debriseye" ? 3 : 1.5}
                  dot={m.key === "debriseye"}
                  isAnimationActive={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </Panel>

        <Panel
          title="Reliability diagram"
          note={`Dashed diagonal = perfect calibration. Dot area is proportional to bin count. ECE ${num(eceBefore)} → ${num(eceAfter)} after temperature scaling.`}
        >
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis
                type="number"
                dataKey="confidence"
                name="Confidence"
                domain={[0, 1]}
                tick={TICK}
                stroke="#475569"
                label={{ value: "Mean predicted confidence", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
              />
              <YAxis type="number" dataKey="accuracy" name="Accuracy" domain={[0, 1]} tick={TICK} stroke="#475569" />
              <ZAxis type="number" dataKey="count" name="Bin count" range={[30, 220]} />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#64748b" strokeDasharray="5 5" />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Scatter
                name={`Uncalibrated (ECE ${num(eceBefore)})`}
                data={bins(data.reliability.k20_T1)}
                fill="#f472b6"
                line={{ stroke: "#f472b6", strokeWidth: 1.5 }}
                legendType="line"
                isAnimationActive={false}
              />
              <Scatter
                name={`Calibrated (ECE ${num(eceAfter)})`}
                data={bins(data.reliability.k20_calibrated)}
                fill="#22d3ee"
                line={{ stroke: "#22d3ee", strokeWidth: 2 }}
                legendType="line"
                isAnimationActive={false}
              />
            </ScatterChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="ROC curves" note="All six measured methods on the same test set.">
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis
                type="number"
                dataKey="fpr"
                name="FPR"
                domain={[0, 1]}
                tick={TICK}
                stroke="#475569"
                label={{ value: "False positive rate", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
              />
              <YAxis type="number" dataKey="tpr" name="TPR" domain={[0, 1]} tick={TICK} stroke="#475569" />
              <ZAxis range={[4, 4]} />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#475569" strokeDasharray="5 5" />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} formatter={tipValue} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {METHODS.map((m) => (
                <Scatter
                  key={m.key}
                  name={`${m.label} (AUC ${num(data.methods[m.key]?.overall.roc_auc)})`}
                  data={data.curves[m.key]?.roc ?? []}
                  fill={m.color}
                  line={{ stroke: m.color, strokeWidth: m.key === "debriseye" ? 3 : 1.5 }}
                  legendType="line"
                  isAnimationActive={false}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </Panel>

        <Panel title="Precision–recall curves" note="Test set is balanced (1500 positives, 1500 negatives), so the no-skill precision is 0.5.">
          <ResponsiveContainer width="100%" height={300}>
            <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis
                type="number"
                dataKey="recall"
                name="Recall"
                domain={[0, 1]}
                tick={TICK}
                stroke="#475569"
                label={{ value: "Recall", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
              />
              <YAxis type="number" dataKey="precision" name="Precision" domain={[0.4, 1]} tick={TICK} stroke="#475569" />
              <ZAxis range={[4, 4]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} formatter={tipValue} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {METHODS.map((m) => (
                <Scatter
                  key={m.key}
                  name={`${m.label} (AP ${num(data.methods[m.key]?.overall.pr_auc)})`}
                  data={data.curves[m.key]?.pr ?? []}
                  fill={m.color}
                  line={{ stroke: m.color, strokeWidth: m.key === "debriseye" ? 3 : 1.5 }}
                  legendType="line"
                  isAnimationActive={false}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <Panel
        title="Ablations & baselines"
        note="Only methods actually measured in Phase 2. No external systems are compared."
      >
        <AblationTable data={data} />
      </Panel>

      <SpotGeoCard data={data.spotgeo} />
    </div>
  );
}