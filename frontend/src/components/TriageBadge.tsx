import type { Triage } from "../types";

const STYLE: Record<Triage, { cls: string; text: string }> = {
  ALERT_SSA: { cls: "border-red-400 bg-red-500/15 text-red-300", text: "ALERT · SSA" },
  HUMAN_RECHECK: { cls: "border-yellow-400 bg-yellow-500/15 text-yellow-200", text: "HUMAN RECHECK" },
  REJECT_ARTIFACT: { cls: "border-emerald-400 bg-emerald-500/15 text-emerald-300", text: "REJECT · ARTIFACT" },
};

export default function TriageBadge({ triage, small = false }: { triage: Triage; small?: boolean }) {
  const s = STYLE[triage];
  const size = small ? "px-2 py-0.5 text-[11px] font-semibold" : "px-4 py-2 text-lg font-bold";
  return <span className={`inline-block whitespace-nowrap rounded-md border tracking-wider ${size} ${s.cls}`}>{s.text}</span>;
}