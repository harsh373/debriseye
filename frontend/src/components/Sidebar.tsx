import { Orbit } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { isActive, PRIMARY_NAV } from "../config/nav";
import type { MlStatus } from "../hooks/useMlStatus";

interface Props {
  ml: MlStatus;
}

export default function Sidebar({ ml }: Props) {
  const { pathname } = useLocation();

  const calibration = ml.health?.calibration;

  const activeIndex = PRIMARY_NAV.findIndex((item) =>
    isActive(item.to, pathname),
  );

  return (
    <div className="flex h-full flex-col px-4 pb-5">
      <div className="flex items-center gap-3 px-2 pb-9 pt-6">
        <div
          className="
            flex size-10 items-center justify-center
            rounded-[13px] border border-white/10
            bg-white/[0.055]
            shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]
          "
        >
          <Orbit
            size={23}
            strokeWidth={1.5}
            className="text-lunar"
          />
        </div>

        <div>
          <h1 className="text-[15px] font-semibold tracking-[0.1em]">
            DEBRISEYE
          </h1>

          <p className="mt-0.5 text-[11px] text-secondary">
            Orbital debris detection
          </p>
        </div>
      </div>

      <div className="mb-2 px-3 text-[11px] font-medium text-tertiary">
        Workspace
      </div>

      <nav
        aria-label="Primary navigation"
        className="relative flex flex-col gap-1"
      >
        <span
          aria-hidden="true"
          className="
            pointer-events-none absolute inset-x-0 top-0
            h-11 rounded-[12px]
            border border-white/[0.055]
            bg-white/[0.075]
            shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]
            transition-transform duration-[320ms]
            ease-[cubic-bezier(0.32,0.72,0,1)]
            motion-reduce:transition-none
          "
          style={{
            transform: `translateY(${Math.max(activeIndex, 0) * 48}px)`,
            opacity: activeIndex < 0 ? 0 : 1,
          }}
        />

        {PRIMARY_NAV.map((item) => {
          const active = isActive(item.to, pathname);
          const Icon = item.icon;

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              className={`
                relative z-10 flex h-11 items-center gap-3
                rounded-[12px] px-3
                text-[14px] font-medium
                transition-colors duration-200
                ${
                  active
                    ? "text-text"
                    : "text-secondary hover:bg-hover hover:text-text"
                }
              `}
            >
              <Icon
                size={18}
                strokeWidth={1.7}
                className={
                  active ? "text-lunar" : "text-secondary"
                }
              />

              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-8">
        <div className="border-t border-border px-3 pt-5">
          <div className="mb-3 text-[11px] font-medium text-tertiary">
            Model calibration
          </div>

          {calibration && ml.state === "online" ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-secondary">
                  Temperature
                </span>

                <span className="font-mono text-[12px] text-text">
                  {calibration.T.toFixed(3)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[12px] text-secondary">
                  MC Dropout
                </span>

                <span className="font-mono text-[12px] text-text">
                  K = {calibration.K}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[12px] leading-5 text-tertiary">
              {ml.state === "waking"
                ? "Connecting to inference engine…"
                : "Calibration unavailable"}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}