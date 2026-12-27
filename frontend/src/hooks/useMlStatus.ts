import { useCallback, useEffect, useState } from "react";
import { getMlHealth } from "../api/ml";
import type { MlHealth } from "../types";

export type MlState = "waking" | "online" | "offline";
export type MlStatus = ReturnType<typeof useMlStatus>;

export function useMlStatus() {
  const [state, setState] = useState<MlState>("waking");
  const [health, setHealth] = useState<MlHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getMlHealth()
      .then((h) => {
        if (cancelled) return;
        setHealth(h);
        setState(h.model_loaded ? "online" : "offline");
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setError(e.message);
        setState("offline");
      });
    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const retry = useCallback(() => {
    setState("waking");
    setError(null);
    setNonce((n) => n + 1);
  }, []);

  return { state, health, error, retry };
}