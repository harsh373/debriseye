import {
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";

import {
  ArrowUpFromLine,
  Orbit,
} from "lucide-react";

import { getCurrentView, PRIMARY_NAV } from "../config/nav";
import { useMlStatus } from "../hooks/useMlStatus";

import type { TriageLogEntry } from "../types";

import BenchmarksLab from "./BenchmarksLab";
import BottomNav from "./BottomNav";
import EngineStatus from "./EngineStatus";
import Inspector from "./Inspector";
import ObservatorySky from "./ObservatorySky";
import Sidebar from "./Sidebar";
import TriageLog from "./TriageLog";

export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();

  const ml = useMlStatus();

  const mainRef = useRef<HTMLElement>(null);

  const sourceRef = useRef<HTMLElement>(null);

  const [log, setLog] = useState<TriageLogEntry[]>([]);

  const pathname =
    location.pathname.replace(/\/+$/, "") || "/";

  const current = getCurrentView(pathname);

  const observatory = pathname === "/";
  const benchmarks = pathname === "/benchmarks";
  const history = pathname === "/history";

  const valid = PRIMARY_NAV.some(
    (item) => item.to === pathname,
  );

  useLayoutEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });

    if (pathname === "/" && location.hash === "#source") {
      sourceRef.current?.scrollIntoView({
        block: "start",
      });

      sourceRef.current?.focus({
        preventScroll: true,
      });
    }
  }, [pathname, location.key, location.hash]);

  function launch() {
    navigate("/#source");
  }

  if (!valid) {
    return <Navigate to="/" replace />;
  }

  return (
    <div
      className="
        desktop-backdrop relative
        h-dvh w-full overflow-hidden
        lg:p-7 xl:p-9
      "
    >
      <ObservatorySky />

      <div
        className="
          observatory-window relative mx-auto flex
          h-full w-full overflow-hidden text-text
          lg:max-w-[1440px]
          lg:rounded-[22px]
          lg:border lg:border-window
          lg:shadow-window
        "
      >
        <aside
          className="
            observatory-sidebar hidden
            w-[280px] shrink-0
            overflow-y-auto border-r border-border
            lg:block
          "
        >
          <Sidebar ml={ml} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header
            className="
              observatory-header relative z-20
              shrink-0 border-b border-border
              pt-[env(safe-area-inset-top)]
            "
          >
            <div
              className="
                flex min-h-16 items-center
                justify-between gap-2
                px-4 py-3 sm:px-6 lg:px-7
              "
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Orbit
                  size={21}
                  strokeWidth={1.5}
                  className="shrink-0 text-lunar lg:hidden"
                />

                <div className="min-w-0">
                  <div
                    className="
                      mb-0.5 text-[9px] font-semibold
                      tracking-[0.18em] text-tertiary
                      lg:hidden
                    "
                  >
                    DEBRISEYE
                  </div>

                  <h2
                    key={pathname}
                    className="
                      page-in truncate
                      text-[15px] font-semibold
                      tracking-[-0.025em]
                      sm:text-[18px]
                    "
                  >
                    <span className="sm:hidden">
                      {current.label}
                    </span>

                    <span className="hidden sm:inline">
                      {current.title}
                    </span>
                  </h2>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <EngineStatus ml={ml} />

                <button
                  type="button"
                  onClick={launch}
                  aria-label="Choose a preset or upload a burst"
                  title="Choose a preset or upload a burst"
                  className="
                    glass-button flex h-9
                    items-center justify-center gap-2
                    px-2.5 text-[13px] font-medium
                    text-text sm:px-3.5
                  "
                >
                  <ArrowUpFromLine
                    size={15}
                    strokeWidth={1.8}
                  />

                  <span className="hidden sm:inline">
                    Open burst
                  </span>
                </button>
              </div>
            </div>
          </header>

          <main
            ref={mainRef}
            className="
              min-h-0 flex-1
              overflow-y-auto overscroll-contain
              pb-[calc(var(--bottom-nav-space,84px)+env(safe-area-inset-bottom))]
              lg:pb-[env(safe-area-inset-bottom)]
            "
          >
            <div className="science-workspace p-4 sm:p-6 lg:p-7">
              {ml.state === "waking" && (
                <div
                  role="status"
                  className="
                    page-in mb-5 flex items-start gap-3
                    rounded-[14px] border border-amber-200/10
                    bg-amber-200/[0.045]
                    px-4 py-3 text-[13px]
                    leading-5 text-amber-100/80
                  "
                >
                  <span
                    className="
                      mt-1.5 size-1.5 shrink-0 rounded-full
                      bg-recheck motion-safe:animate-pulse
                    "
                  />

                  <span>
                    Connecting to the ML engine. Render may take
                    30–45 seconds to wake.
                  </span>
                </div>
              )}

              {ml.state === "offline" && (
                <div
                  role="alert"
                  className="
                    page-in mb-5 flex flex-wrap
                    items-center justify-between gap-3
                    rounded-[14px] border border-rose-300/15
                    bg-rose-300/[0.045]
                    px-4 py-3
                  "
                >
                  <div>
                    <p className="text-[13px] font-medium text-reject">
                      ML engine unavailable
                    </p>

                    <p className="mt-1 text-[12px] text-secondary">
                      Benchmarks and session history remain
                      accessible.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={ml.retry}
                    disabled={ml.checking}
                    className="glass-button px-3 py-2 text-[12px]"
                  >
                    Wake engine
                  </button>
                </div>
              )}

              <div
                hidden={!observatory}
                className={observatory ? "page-in" : ""}
              >
                <Inspector
                  ml={ml}
                  log={log}
                  setLog={setLog}
                  sourceRef={sourceRef}
                />
              </div>

              {benchmarks && (
                <div className="page-in">
                  <BenchmarksLab />
                </div>
              )}

              {history && (
                <div className="page-in">
                  <TriageLog entries={log} />
                </div>
              )}
            </div>
          </main>
        </div>

        <BottomNav scrollRef={mainRef} />
      </div>
    </div>
  );
}