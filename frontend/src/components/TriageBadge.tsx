import type { Triage } from "../types";

const STYLE: Record<
  Triage,
  {
    cls: string;
    dot: string;
    text: string;
  }
> = {
  ALERT_SSA: {
    cls: `
      border-emerald-300/15
      bg-emerald-300/[0.075]
      text-alert
    `,
    dot: "bg-alert",
    text: "ALERT · SSA",
  },

  HUMAN_RECHECK: {
    cls: `
      border-amber-300/15
      bg-amber-300/[0.075]
      text-recheck
    `,
    dot: "bg-recheck",
    text: "HUMAN RECHECK",
  },

  REJECT_ARTIFACT: {
    cls: `
      border-rose-300/15
      bg-rose-300/[0.075]
      text-reject
    `,
    dot: "bg-reject",
    text: "REJECT · ARTIFACT",
  },
};

interface Props {
  triage: Triage;
  small?: boolean;
}

export default function TriageBadge({
  triage,
  small = false,
}: Props) {
  const style = STYLE[triage];

  return (
    <span
      className={`
        inline-flex items-center
        whitespace-nowrap
        border font-sans
        transition-colors duration-200
        ${
          small
            ? "gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium"
            : "gap-2 rounded-[13px] px-4 py-3 text-[14px] font-semibold"
        }
        ${style.cls}
      `}
    >
      <span
        aria-hidden="true"
        className={`
          shrink-0 rounded-full
          ${small ? "size-1" : "size-1.5"}
          ${style.dot}
        `}
      />

      <span className="tracking-[0.015em]">
        {style.text}
      </span>
    </span>
  );
}