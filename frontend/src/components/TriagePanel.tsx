import type { Run } from "../lib/run";
import type { Calibration } from "../types";
import TriageBadge from "./TriageBadge";

interface Marker {
  at: number;
  label: string;
}

function Gauge(props: { label: string; value: number; max: number; display: string; markers: Marker[] }) {
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / props.max) * 100))}%`;
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-400">
        <span>{props.label}</span>
        <span className="font-mono text-slate-100">{props.display}</span>
      </div>
      <div className="relative mt-1 h-2 rounded bg-slate-800">
        <div className="h-2 rounded bg-cyan-400" style={{ width: pct(props.value) }} />
        {props.markers.map((m) => (
          <div key={m.label} className="absolute -top-1 h-4 w-px bg-amber-300" style={{ left: pct(m.at) }} />
        ))}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-slate-500">
        {props.markers.map((m) => (
          <span key={m.label}>
            <span className="text-amber-300">|</span> {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900/60 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="font-mono text-sm text-slate-100">{value}</div>
    </div>
  );
}

export default function TriagePanel({ run, cal }: { run: Run; cal: Calibration | null }) {
  const { result, gt, endpointErr } = run;
  const sigmaMax = cal ? Math.max(cal.sigma2_max * 2, result.sigma2) * 1.1 : result.sigma2 * 1.1 || 1;

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
      <div className="mb-3 text-xs uppercase tracking-wider text-slate-500">Module 4 · Uncertainty & triage</div>
      <div className="grid gap-5 md:grid-cols-[auto_1fr_1fr]">
        <div className="space-y-2">
          <TriageBadge triage={result.triage} />
          {gt && !gt.has_debris && <p className="text-xs text-slate-400">Ground truth: no debris in this burst.</p>}
        </div>
        <div className="space-y-4">
          <Gauge
            label="Calibrated confidence p̂"
            value={result.p_hat}
            max={1}
            display={result.p_hat.toFixed(4)}
            markers={
              cal
                ? [
                    { at: cal.reject_p, label: `reject_p ${cal.reject_p.toFixed(3)}` },
                    { at: cal.alert_p, label: `alert_p ${cal.alert_p.toFixed(3)}` },
                  ]
                : []
            }
          />
          <Gauge
            label="Epistemic variance σ²"
            value={result.sigma2}
            max={sigmaMax}
            display={result.sigma2.toExponential(2)}
            markers={cal ? [{ at: cal.sigma2_max, label: `σ²_max ${cal.sigma2_max.toExponential(2)}` }] : []}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Angle θ" value={`${result.theta_deg.toFixed(1)}°`} />
          <Stat label="GT angle" value={gt?.theta_deg != null ? `${gt.theta_deg.toFixed(1)}°` : "n/a"} />
          <Stat label="Endpoint err vs GT" value={endpointErr !== null ? `${endpointErr.toFixed(2)} px` : "n/a (no GT)"} />
          <Stat label="Latency" value={`${(result.latency_ms / 1000).toFixed(2)} s`} />
        </div>
      </div>
    </div>
  );
}