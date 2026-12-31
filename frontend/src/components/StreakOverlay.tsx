import type { Endpoints } from "../types";

interface Props {
  pred: Endpoints | null;
  gt: Endpoints | null;
  theta?: number;
}

function Vector({
  points,
  color,
  dashed = false,
}: {
  points: Endpoints;
  color: string;
  dashed?: boolean;
}) {
  const [x1, y1, x2, y2] = points.map(
    (value) => value + 0.5,
  );

  return (
    <g fill="none" stroke={color}>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        strokeWidth={dashed ? 1.5 : 2}
        strokeDasharray={dashed ? "5 4" : undefined}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />

      {[
        [x1, y1],
        [x2, y2],
      ].map(([x, y], index) => (
        <g key={index}>
          <circle
            cx={x}
            cy={y}
            r={1.65}
            strokeWidth={1.4}
            vectorEffect="non-scaling-stroke"
          />

          <circle
            cx={x}
            cy={y}
            r={0.55}
            fill={color}
            stroke="none"
          />
        </g>
      ))}
    </g>
  );
}

function AngleArc({ theta }: { theta: number }) {
  const cx = 15;
  const cy = 15;
  const radius = 8;

  const angle = (theta * Math.PI) / 180;

  const endX = cx + radius * Math.cos(angle);
  const endY = cy + radius * Math.sin(angle);

  return (
    <g>
      <rect
        x={2}
        y={2}
        width={27}
        height={27}
        rx={3}
        fill="rgba(0,0,0,0.6)"
      />

      <line
        x1={cx}
        y1={cy}
        x2={cx + radius}
        y2={cy}
        stroke="#ffffff"
        strokeOpacity={0.55}
        strokeWidth={0.35}
      />

      <line
        x1={cx}
        y1={cy}
        x2={endX}
        y2={endY}
        stroke="#8be7fc"
        strokeWidth={0.5}
      />

      <path
        d={`
          M ${cx + radius} ${cy}
          A ${radius} ${radius} 0 0 1 ${endX} ${endY}
        `}
        fill="none"
        stroke="#8be7fc"
        strokeWidth={0.4}
        strokeDasharray="1 0.7"
      />

      <circle
        cx={cx}
        cy={cy}
        r={0.7}
        fill="#8be7fc"
      />

      <text
        x={15.5}
        y={26}
        fill="#e8faff"
        fontSize={3}
        textAnchor="middle"
        fontFamily="monospace"
      >
        {theta.toFixed(1)}°
      </text>
    </g>
  );
}

export default function StreakOverlay({
  pred,
  gt,
  theta,
}: Props) {
  return (
    <svg
      viewBox="0 0 128 128"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      {gt && (
        <Vector
          points={gt}
          color="#a3e635"
          dashed
        />
      )}

      {pred && (
        <Vector
          points={pred}
          color="#76e5ff"
        />
      )}

      {pred && theta !== undefined && (
        <AngleArc theta={theta} />
      )}
    </svg>
  );
}