import { useEffect, useMemo, useState } from "react";
import { getPreset, getPresets, postTriageLog } from "../api/backend";
import { inferBurst, inferNpz } from "../api/ml";
import type { MlStatus } from "../hooks/useMlStatus";
import { endpointError } from "../lib/geometry";
import type { Run } from "../lib/run";
import type { InferResult, PresetMeta, TriageLogEntry, TriageLogInput } from "../types";
import PipelineCards from "./PipelineCards";
import TriageLog from "./TriageLog";
import TriagePanel from "./TriagePanel";

type Source = { kind: "preset"; id: string } | { kind: "upload"; file: File };

const GROUPS: { title: string; categories: PresetMeta["category"][] }[] = [
  { title: "Low-SNR Debris (SNR 1.2–4.0)", categories: ["synthetic_debris"] },
  { title: "Artifact Traps (Cosmic Rays & Starfield)", categories: ["cosmic_ray_trap", "starfield"] },
  { title: "Real ESA SpotGEO (OOD Audit)", categories: ["real_spotgeo"] },
];

export default function Inspector({ ml }: { ml: MlStatus }) {
  const [presets, setPresets] = useState<PresetMeta[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [run, setRun] = useState<Run | null>(null);
  const [log, setLog] = useState<TriageLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getPresets()
      .then(setPresets)
      .catch((e: Error) => setError(`Backend: ${e.message}`));
  }, []);

  useEffect(() => {
    if (!running) return;
    const t0 = Date.now();
    const id = setInterval(() => setElapsed((Date.now() - t0) / 1000), 200);
    return () => clearInterval(id);
  }, [running]);

  const grouped = useMemo(
    () => GROUPS.map((g) => ({ ...g, items: presets.filter((p) => g.categories.includes(p.category)) })),
    [presets],
  );

  const cal = ml.health?.calibration ?? null;
  const showWarning = run && (run.category === "real_spotgeo" || run.category === "custom_upload");

  async function execute(): Promise<void> {
    if (!source || running) return;
    setRunning(true);
    setElapsed(0);
    setError(null);
    try {
      let result: InferResult;
      let ctx: Pick<Run, "label" | "category" | "gt" | "burst" | "targetFrame"> & { presetId: string | null };

      if (source.kind === "preset") {
        const p = await getPreset(source.id);
        result = await inferBurst(p.payload);
        ctx = {
          label: p.name,
          category: p.category,
          gt: p.ground_truth,
          burst: p.payload.burst,
          targetFrame: p.target_frame,
          presetId: p.id,
        };
      } else {
        result = await inferNpz(source.file);
        ctx = {
          label: source.file.name,
          category: "custom_upload",
          gt: null,
          burst: null,
          targetFrame: 2,
          presetId: null,
        };
      }

      const gtEnds = ctx.gt?.endpoints_px ?? null;
      const endpointErr = gtEnds ? endpointError(result.endpoints_px, gtEnds) : null;

      const input: TriageLogInput = {
        preset_id: ctx.presetId,
        category: ctx.category,
        label: ctx.label,
        triage: result.triage,
        p_hat: result.p_hat,
        sigma2: result.sigma2,
        theta_deg: result.theta_deg,
        latency_ms: result.latency_ms,
        endpoint_error_px: endpointErr,
      };
      const entry: TriageLogEntry = { ...input, id: crypto.randomUUID(), timestamp: new Date().toISOString() };

      setRun({
        id: entry.id,
        label: ctx.label,
        category: ctx.category,
        gt: ctx.gt,
        result,
        endpointErr,
        burst: ctx.burst,
        targetFrame: ctx.targetFrame,
      });
      setLog((l) => [entry, ...l]);
      postTriageLog(input).catch(() => undefined); // best effort; the table above is the session source of truth
    } catch (e) {
      setError(e instanceof Error ? e.message : "inference failed");
    } finally {
      setRunning(false);
    }
  }

  const selectedLabel =
    source?.kind === "preset"
      ? (presets.find((p) => p.id === source.id)?.name ?? source.id)
      : source?.kind === "upload"
        ? source.file.name
        : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <aside className="space-y-5 self-start rounded-lg border border-slate-800 bg-slate-900/40 p-4">
        {grouped.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{g.title}</h3>
            <div className="flex flex-col gap-1.5">
              {g.items.map((p) => {
                const active = source?.kind === "preset" && source.id === p.id;
                return (
                  <button
                    key={p.id}
                    disabled={running}
                    onClick={() => setSource({ kind: "preset", id: p.id })}
                    className={`rounded border px-3 py-2 text-left text-sm disabled:opacity-50 ${
                      active
                        ? "border-cyan-400 bg-cyan-500/10 text-cyan-100"
                        : "border-slate-700 text-slate-300 hover:border-slate-500"
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Custom upload</h3>
          <input
            type="file"
            accept=".npz"
            disabled={running}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setSource({ kind: "upload", file });
            }}
            className="block w-full text-xs text-slate-400 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2 file:py-1 file:text-slate-200"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            .npz with a `burst` array, shape (5, 128, 128), values in [0, 1].
          </p>
        </section>

        <div>
          <button
            onClick={execute}
            disabled={!source || running}
            className="w-full rounded bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {running ? `Running… ${elapsed.toFixed(1)} s` : "Run inference"}
          </button>
          <p className="mt-1.5 text-[11px] text-slate-500">
            {selectedLabel ? `Selected: ${selectedLabel}` : "Select a preset or upload a file."}
          </p>
          {running && elapsed > 8 && (
            <p className="mt-1 text-[11px] text-yellow-300">Render free tier may be cold-starting (up to ~45 s).</p>
          )}
        </div>
      </aside>

      <section className="min-w-0 space-y-4">
        {error && <div className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

        {!run && !error && (
          <div className="rounded-lg border border-dashed border-slate-800 p-12 text-center text-sm text-slate-500">
            Pick a burst on the left and run it through the pipeline.
          </div>
        )}

        {run && (
          <>
            <div className="text-xs text-slate-400">
              Inspecting: <span className="text-slate-200">{run.label}</span>
            </div>

            {showWarning && (
              <div className="rounded border border-yellow-500/50 bg-yellow-500/10 p-3 text-sm text-yellow-100">
                <div className="font-semibold">Reliability notice: out-of-distribution input</div>
                <p className="mt-1">{run.result.reliability_warning}</p>
                <p className="mt-1 text-xs text-yellow-200/80">
                  Domain mismatch: the model learned synthetic debris streaks, but real frames contain star streaks
                  that look similar to it.
                </p>
              </div>
            )}

            <PipelineCards key={run.id} run={run} />
            <TriagePanel run={run} cal={cal} />
          </>
        )}

        <TriageLog entries={log} />
      </section>
    </div>
  );
}