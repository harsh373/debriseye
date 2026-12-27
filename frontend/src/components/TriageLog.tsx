import type { LogCategory, TriageLogEntry } from "../types";
import TriageBadge from "./TriageBadge";

const CATEGORY: Record<LogCategory, string> = {
  synthetic_debris: "Synthetic debris",
  cosmic_ray_trap: "Cosmic-ray trap",
  starfield: "Starfield",
  real_spotgeo: "Real SpotGEO",
  custom_upload: "Custom upload",
};

export default function TriageLog({ entries }: { entries: TriageLogEntry[] }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Recent triage log</h3>
        <span className="text-[11px] text-slate-500">
          This session · also posted to the backend (in-memory, best effort on serverless)
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">No bursts inspected yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                {["Time", "Input", "Type", "Triage", "p̂", "σ²", "θ", "Err (px)", "Latency"].map((h) => (
                  <th key={h} className="px-2 py-1 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono text-slate-200">
              {entries.map((e) => (
                <tr key={e.id} className="border-t border-slate-800">
                  <td className="px-2 py-1.5 text-slate-400">{new Date(e.timestamp).toLocaleTimeString()}</td>
                  <td className="px-2 py-1.5 font-sans">{e.label}</td>
                  <td className="px-2 py-1.5 font-sans text-slate-400">{CATEGORY[e.category]}</td>
                  <td className="px-2 py-1.5">
                    <TriageBadge triage={e.triage} small />
                  </td>
                  <td className="px-2 py-1.5">{e.p_hat.toFixed(3)}</td>
                  <td className="px-2 py-1.5">{e.sigma2.toExponential(1)}</td>
                  <td className="px-2 py-1.5">{e.theta_deg.toFixed(1)}°</td>
                  <td className="px-2 py-1.5">{e.endpoint_error_px !== null ? e.endpoint_error_px.toFixed(2) : "–"}</td>
                  <td className="px-2 py-1.5">{(e.latency_ms / 1000).toFixed(2)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}