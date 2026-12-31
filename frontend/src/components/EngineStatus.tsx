import { RefreshCw } from "lucide-react";
import type { MlStatus } from "../hooks/useMlStatus";

const STATUS = {
  online: {
    label: "Online",
    color: "text-alert",
    dot: "bg-alert",
  },
  waking: {
    label: "Waking Render…",
    color: "text-recheck",
    dot: "bg-recheck",
  },
  offline: {
    label: "Offline",
    color: "text-reject",
    dot: "bg-reject",
  },
} as const;

function formatLatency(ms: number) {
  return ms < 1000
    ? `${ms} ms`
    : `${(ms / 1000).toFixed(1)} s`;
}

interface Props {
  ml: MlStatus;
}

export default function EngineStatus({ ml }: Props) {
  const status = STATUS[ml.state];

  const description =
    ml.error ??
    (ml.state === "waking"
      ? "Render may take 30–45 seconds to wake."
      : ml.lastChecked
        ? `Health checked at ${new Date(
            ml.lastChecked,
          ).toLocaleTimeString()}. Click to refresh.`
        : "Check ML service health");

  return (
    <button
      type="button"
      onClick={ml.retry}
      disabled={ml.checking}
      title={description}
      aria-label={
        ml.state === "offline"
          ? "ML engine offline. Retry connection"
          : `ML engine ${status.label}. Check health`
      }
      className="
        flex min-h-9 shrink-0 items-center gap-2
        rounded-full border border-border
        bg-white/[0.035] px-3
        text-[12px] font-medium
        transition-colors duration-200
        hover:bg-white/[0.075]
        disabled:cursor-wait
      "
    >
      <span className="relative flex size-2 items-center justify-center">
        {ml.state === "waking" && (
          <span
            className={`
              absolute size-2 rounded-full
              motion-safe:animate-ping
              ${status.dot}
            `}
          />
        )}

        <span
          className={`relative size-1.5 rounded-full ${status.dot}`}
        />
      </span>

      <span className="hidden text-secondary xl:inline">
        ML Engine
      </span>

      <span
        role="status"
        aria-live="polite"
        className={status.color}
      >
        {status.label}
      </span>

      {ml.state === "online" && ml.latencyMs !== null && (
        <span
          className="
            hidden border-l border-border
            pl-2 font-mono text-[11px] text-secondary
            sm:inline
          "
        >
          {formatLatency(ml.latencyMs)}
        </span>
      )}

      {ml.state === "offline" && (
        <RefreshCw
          size={13}
          strokeWidth={1.8}
          className="text-secondary"
        />
      )}

      {ml.checking && ml.state === "online" && (
        <RefreshCw
          size={12}
          className="text-secondary motion-safe:animate-spin"
        />
      )}
    </button>
  );
}