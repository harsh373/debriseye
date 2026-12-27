import { pct, type Benchmarks } from "../lib/benchmarks";
import type { Triage } from "../types";

const SEGMENTS: { key: Triage; label: string; cls: string }[] = [
  { key: "ALERT_SSA", label: "Alert", cls: "bg-red-500" },
  { key: "HUMAN_RECHECK", label: "Recheck", cls: "bg-yellow-400" },
  { key: "REJECT_ARTIFACT", label: "Reject", cls: "bg-emerald-500" },
];

export default function SpotGeoCard({ data }: { data: Benchmarks["spotgeo"] }) {
  const { all, by_cls, synthetic_test_mean_sigma2: synthSigma } = data;
  const ratio = synthSigma > 0 ? all.mean_sigma2 / synthSigma : null;

  return (
    <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/5 p-4">
      <div className="text-xs font-semibold uppercase tracking-wider text-yellow-300">
        Real-sky OOD audit · ESA SpotGEO
      </div>

      <div className="mt-3 grid gap-5 md:grid-cols-[auto_1fr]">
        <div>
          <div className="font-mono text-5xl font-bold text-yellow-200">{pct(all.false_streak_rate_f1, 0)}</div>
          <div className="mt-1 max-w-[16rem] text-xs text-slate-300">
            of {all.n.toLocaleString()} real SpotGEO crops flagged as a streak at the F1 threshold
          </div>
          <div className="mt-2 space-y-0.5 text-[11px] text-slate-400">
            {Object.entries(by_cls).map(([cls, g]) => (
              <div key={cls}>
                SpotGEO class {cls} (n={g.n}): <span className="font-mono text-slate-200">{pct(g.false_streak_rate_f1, 0)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-1 text-xs text-slate-400">Triage outcome on real crops</div>
            <div className="flex h-6 overflow-hidden rounded">
              {SEGMENTS.map((s) => (
                <div
                  key={s.key}
                  className={s.cls}
                  style={{ width: `${all.triage[s.key] * 100}%` }}
                  title={`${s.label}: ${pct(all.triage[s.key])}`}
                />
              ))}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-slate-300">
              {SEGMENTS.map((s) => (
                <span key={s.key}>
                  <span className={`mr-1 inline-block h-2 w-2 rounded-full ${s.cls}`} />
                  {s.label} <span className="font-mono">{pct(all.triage[s.key])}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="text-xs text-slate-300">
            Mean epistemic variance σ²:{" "}
            <span className="font-mono text-slate-100">{all.mean_sigma2.toExponential(2)}</span> on SpotGEO vs{" "}
            <span className="font-mono text-slate-100">{synthSigma.toExponential(2)}</span> on the synthetic test set
            {ratio !== null && (
              <>
                {" "}
                (<span className="font-mono text-yellow-200">{ratio.toFixed(1)}×</span> higher: the model is measurably
                less sure on real data).
              </>
            )}
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-slate-300">
        <span className="font-semibold text-yellow-200">Domain mismatch.</span> DEBRISEYE was trained on synthetic
        debris streaks only. Real telescope frames contain star streaks, which resemble those synthetic streaks, so the
        model flags most real crops as streaks. This is reported as a limitation, not hidden: do not rely on these
        outputs for real observations.
      </p>
    </div>
  );
}