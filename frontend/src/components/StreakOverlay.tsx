import type { Endpoints } from "../types";

interface Props {
  pred: Endpoints | null;
  gt: Endpoints | null;
}

/** Pixel (x, y) is the pixel's index, so its centre is at x + 0.5 in the 128 x 128 viewBox. */
function Streak({ e, color, dash }: { e: Endpoints; color: string; dash?: string }) {
  const [x1, y1, x2, y2] = e.map((v) => v + 0.5);
  return (
    <g stroke={color} fill={color}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={2} strokeDasharray={dash} vectorEffect="non-scaling-stroke" />
      <circle cx={x1} cy={y1} r={2} stroke="none" />
      <circle cx={x2} cy={y2} r={2} stroke="none" />
    </g>
  );
}

export default function StreakOverlay({ pred, gt }: Props) {
  return (
    <svg viewBox="0 0 128 128" className="pointer-events-none absolute inset-0 h-full w-full">
      {gt && <Streak e={gt} color="#a3e635" dash="6 4" />}
      {pred && <Streak e={pred} color="#22d3ee" />}
    </svg>
  );
}