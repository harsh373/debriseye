import { useMemo, useState } from "react";
import { METHODS, type Benchmarks, type MethodResult, num, pct } from "../lib/benchmarks";

interface Row {
  label: string;
  kind: string;
  color: string;
  m: MethodResult;
}

interface Col {
  id: string;
  label: string;
  get: (r: Row) => number | null;
  fmt: (v: number) => string;
}

const COLS: Col[] = [
  { id: "f1", label: "F1", get: (r) => r.m.overall.f1, fmt: (v) => num(v) },
  { id: "precision", label: "Precision", get: (r) => r.m.overall.precision, fmt: (v) => pct(v) },
  { id: "recall", label: "Recall", get: (r) => r.m.overall.recall, fmt: (v) => pct(v) },
  { id: "recall_low", label: "Recall SNR<3", get: (r) => r.m.by_snr["snr<3"]?.recall ?? null, fmt: (v) => pct(v) },
  { id: "far_cosmic", label: "Cosmic FAR", get: (r) => r.m.overall.fpr_cosmic, fmt: (v) => pct(v, 2) },
  { id: "roc_auc", label: "ROC-AUC", get: (r) => r.m.overall.roc_auc, fmt: (v) => num(v) },
  { id: "pr_auc", label: "PR-AUC", get: (r) => r.m.overall.pr_auc, fmt: (v) => num(v) },
  { id: "ece", label: "ECE", get: (r) => r.m.overall.ece, fmt: (v) => num(v) },
  { id: "mee", label: "MEE (px)", get: (r) => r.m.overall.mee_px, fmt: (v) => num(v, 2) },
  { id: "angle", label: "Angle err (°)", get: (r) => r.m.overall.angle_deg, fmt: (v) => num(v, 1) },
  { id: "latency", label: "Latency (ms)", get: (r) => r.m.latency?.total_ms ?? null, fmt: (v) => v.toFixed(1) },
];

const KIND_CLS: Record<string, string> = {
  "Full model": "text-cyan-300",
  Ablation: "text-violet-300",
  "Classical baseline": "text-slate-400",
};

export default function AblationTable({ data }: { data: Benchmarks }) {
  const [sortId, setSortId] = useState("f1");
  const [desc, setDesc] = useState(true);

  const rows = useMemo<Row[]>(
    () => METHODS.filter((m) => data.methods[m.key]).map((m) => ({ ...m, m: data.methods[m.key] })),
    [data],
  );

  const sorted = useMemo(() => {
    const col = COLS.find((c) => c.id === sortId) ?? COLS[0];
    return [...rows].sort((a, b) => {
      const va = col.get(a);
      const vb = col.get(b);
      if (va === null && vb === null) return 0;
      if (va === null) return 1; // missing values always last
      if (vb === null) return -1;
      return desc ? vb - va : va - vb;
    });
  }, [rows, sortId, desc]);

  function sortBy(id: string): void {
    if (id === sortId) setDesc((d) => !d);
    else {
      setSortId(id);
      setDesc(true);
    }
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="px-2 py-2 font-medium">Method</th>
            <th className="px-2 py-2 font-medium">Type</th>
            {COLS.map((c) => (
              <th key={c.id} className="px-2 py-2 font-medium">
                <button onClick={() => sortBy(c.id)} className="whitespace-nowrap hover:text-slate-200">
                  {c.label}
                  {c.id === sortId ? (desc ? " ▼" : " ▲") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono text-slate-200">
          {sorted.map((r) => (
            <tr key={r.label} className={`border-t border-slate-800 ${r.kind === "Full model" ? "bg-cyan-500/5" : ""}`}>
              <td className="whitespace-nowrap px-2 py-2 font-sans font-medium">
                <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: r.color }} />
                {r.label}
              </td>
              <td className={`whitespace-nowrap px-2 py-2 font-sans ${KIND_CLS[r.kind]}`}>{r.kind}</td>
              {COLS.map((c) => {
                const v = c.get(r);
                return (
                  <td key={c.id} className="px-2 py-2">
                    {v === null ? "–" : c.fmt(v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-slate-500">
        Click a column header to sort. "–" means the value is not recorded in benchmarks.json for that method (for
        example, latency for the classical baselines). Latency is preprocessing plus the K=20 forward pass as logged
        in the benchmark file.
      </p>
    </div>
  );
}