import type { MlStatus } from "../hooks/useMlStatus";

export type View = "inspector" | "benchmarks";

const PILL = {
  online: { cls: "border-emerald-500/50 text-emerald-300", dot: "bg-emerald-400", text: "Online" },
  waking: { cls: "border-yellow-500/50 text-yellow-200", dot: "bg-yellow-300 animate-pulse", text: "Waking Render..." },
  offline: { cls: "border-red-500/50 text-red-300", dot: "bg-red-400", text: "Offline" },
} as const;

interface Props {
  view: View;
  onView: (v: View) => void;
  ml: MlStatus;
}

export default function Navbar({ view, onView, ml }: Props) {
  const pill = PILL[ml.state];
  const tab = (v: View, label: string) => (
    <button
      onClick={() => onView(v)}
      className={`rounded px-3 py-1.5 text-sm ${
        view === v ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-slate-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <header className="sticky top-0 z-10 border-b border-slate-800 bg-[#070b14]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
        <h1 className="text-lg font-bold tracking-[0.25em] text-cyan-300">DEBRISEYE</h1>
        <span className="hidden text-xs text-slate-500 sm:inline">Optical SSA Mission Control</span>
        <nav className="ml-4 flex gap-1">
          {tab("inspector", "Pipeline Inspector")}
          {tab("benchmarks", "Benchmarks & Ablations")}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span
            title={ml.error ?? ""}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${pill.cls}`}
          >
            <span className={`h-2 w-2 rounded-full ${pill.dot}`} />
            ML Engine: {pill.text}
          </span>
          <button
            onClick={ml.retry}
            disabled={ml.state === "waking"}
            className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            Retry
          </button>
        </div>
      </div>
    </header>
  );
}