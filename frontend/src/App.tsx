import { useEffect, useState } from "react";
import { getPresets } from "./api/backend";
import { getMlHealth } from "./api/ml";
import type { MlHealth, PresetMeta } from "./types";

export default function App() {
  const [health, setHealth] = useState<MlHealth | null>(null);
  const [presets, setPresets] = useState<PresetMeta[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMlHealth().then(setHealth).catch((e: Error) => setError(`ML: ${e.message}`));
    getPresets().then(setPresets).catch((e: Error) => setError(`Backend: ${e.message}`));
  }, []);

  return (
    <main className="mx-auto max-w-2xl space-y-3 p-8 font-mono text-sm">
      <h1 className="text-xl font-semibold text-cyan-300">DEBRISEYE smoke test</h1>
      <p>ML engine: {health ? `${health.status} (model_loaded=${health.model_loaded})` : "waiting..."}</p>
      <p>Calibration T: {health?.calibration?.T ?? "-"}</p>
      <p>Presets from backend: {presets.length}</p>
      {error && <p className="text-red-400">{error}</p>}
    </main>
  );
}