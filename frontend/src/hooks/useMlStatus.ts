import { useCallback, useEffect, useRef, useState } from "react";
import { getMlHealth } from "../api/ml";
import type { MlHealth } from "../types";

export type MlState = "waking" | "online" | "offline";

export type MlStatus = ReturnType<typeof useMlStatus>;

const REFRESH_INTERVAL = 5 * 60 * 1000;

export function useMlStatus() {
  const [state, setState] = useState<MlState>("waking");

  const [health, setHealth] = useState<MlHealth | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const [lastChecked, setLastChecked] = useState<number | null>(null);

  const [checking, setChecking] = useState(false);

  const requestId = useRef(0);
  const inFlight = useRef(false);

  const check = useCallback(async (foreground = true) => {
    if (inFlight.current) return;

    inFlight.current = true;

    const id = ++requestId.current;
    const start = performance.now();

    setChecking(true);

    if (foreground) {
      setState("waking");
      setError(null);
      setLatencyMs(null);
    }

    try {
      const response = await getMlHealth();

      if (id !== requestId.current) return;

      setHealth(response);
      setLatencyMs(Math.round(performance.now() - start));
      setLastChecked(Date.now());

      if (response.model_loaded) {
        setState("online");
        setError(null);
      } else {
        setState("offline");
        setError("The service responded, but the model is not loaded.");
      }
    } catch (err) {
      if (id !== requestId.current) return;

      setState("offline");
      setHealth(null);
      setLatencyMs(null);
      setLastChecked(Date.now());

      setError(
        err instanceof Error ? err.message : "ML service unavailable",
      );
    } finally {
      if (id === requestId.current) {
        inFlight.current = false;
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void check(true);
    }, 0);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void check(false);
      }
    }, REFRESH_INTERVAL);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void check(false);
      }
    };

    document.addEventListener(
      "visibilitychange",
      onVisibilityChange,
    );

    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);

      document.removeEventListener(
        "visibilitychange",
        onVisibilityChange,
      );

      requestId.current += 1;
      inFlight.current = false;
    };
  }, [check]);

  const retry = useCallback(() => {
    void check(true);
  }, [check]);

  return {
    state,
    health,
    error,
    retry,
    checking,
    latencyMs,
    lastChecked,
  };
}