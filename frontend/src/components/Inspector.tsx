import { useEffect, useRef, useState } from "react";

import type {
  Dispatch,
  RefObject,
  SetStateAction,
} from "react";

import {
  ArrowUpFromLine,
  LoaderCircle,
  Play,
  Telescope,
} from "lucide-react";

import {
  getPreset,
  getPresets,
  postTriageLog,
} from "../api/backend";

import { inferBurst, inferNpz } from "../api/ml";

import type { MlStatus } from "../hooks/useMlStatus";

import { endpointError } from "../lib/geometry";
import { readBurstPreview } from "../lib/npz";

import type { Run } from "../lib/run";

import type {
  Preset,
  PresetCategory,
  PresetMeta,
  TriageLogEntry,
  TriageLogInput,
} from "../types";

import OpticalViewport from "./OpticalViewport";
import TriagePanel from "./TriagePanel";

import "./observatory.css";
import "./pipeline.css";

interface InspectorProps {
  ml: MlStatus;
  log: TriageLogEntry[];
  setLog: Dispatch<SetStateAction<TriageLogEntry[]>>;
  sourceRef: RefObject<HTMLElement | null>;
}

type Source =
  | { kind: "preset"; preset: Preset }
  | {
      kind: "upload";
      file: File;
      burst: number[][][] | null;
    };

const GROUPS: {
  id: PresetCategory;
  label: string;
}[] = [
  {
    id: "synthetic_debris",
    label: "Low-SNR debris",
  },
  {
    id: "cosmic_ray_trap",
    label: "Cosmic rays",
  },
  {
    id: "starfield",
    label: "Pure starfield",
  },
  {
    id: "real_spotgeo",
    label: "SpotGEO OOD",
  },
];

export default function Inspector({
  ml,
  setLog,
  sourceRef,
}: InspectorProps) {
  const [presets, setPresets] = useState<PresetMeta[]>([]);

  const [category, setCategory] =
    useState<PresetCategory>("synthetic_debris");

  const [source, setSource] = useState<Source | null>(null);

  const [run, setRun] = useState<Run | null>(null);

  const [presetsLoading, setPresetsLoading] =
    useState(true);

  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);

  const [dragging, setDragging] = useState(false);

  const [elapsed, setElapsed] = useState(0);

  const [error, setError] = useState<string | null>(null);

  const [previewNotice, setPreviewNotice] =
    useState<string | null>(null);

  const [previewKey, setPreviewKey] = useState(0);

  const fileRef = useRef<HTMLInputElement>(null);

  const busy = loading || running;

  useEffect(() => {
    let cancelled = false;

    getPresets()
      .then((items) => {
        if (cancelled) return;

        setPresets(items);

        if (
          items.length > 0 &&
          !items.some(
            (item) => item.category === "synthetic_debris",
          )
        ) {
          setCategory(items[0].category);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setError(`Backend: ${err.message}`);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPresetsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!running) return;

    const start = Date.now();

    const timer = window.setInterval(() => {
      setElapsed((Date.now() - start) / 1000);
    }, 200);

    return () => window.clearInterval(timer);
  }, [running]);

  async function selectPreset(id: string) {
    if (busy) return;

    setLoading(true);
    setError(null);
    setPreviewNotice(null);

    try {
      const preset = await getPreset(id);

      setSource({
        kind: "preset",
        preset,
      });

      setRun(null);
      setPreviewKey((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load preset.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function selectUpload(file: File) {
    if (busy) return;

    if (!file.name.toLowerCase().endsWith(".npz")) {
      setError("Choose a .npz telescope burst.");
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setError("File exceeds the 4 MiB upload limit.");
      return;
    }

    setLoading(true);
    setError(null);
    setPreviewNotice(null);

    let burst: number[][][] | null = null;

    try {
      burst = await readBurstPreview(file);
    } catch (err) {
      setPreviewNotice(
        err instanceof Error
          ? err.message
          : "Local preview unavailable.",
      );
    } finally {
      setSource({
        kind: "upload",
        file,
        burst,
      });

      setRun(null);
      setPreviewKey((value) => value + 1);
      setLoading(false);
    }
  }

  async function execute() {
    if (!source || busy) return;

    setRunning(true);
    setElapsed(0);
    setRun(null);
    setError(null);

    try {
      const preset =
        source.kind === "preset" ? source.preset : null;

      const result =
        source.kind === "preset"
          ? await inferBurst(source.preset.payload)
          : await inferNpz(source.file);

      const label =
        source.kind === "preset"
          ? source.preset.name
          : source.file.name;

      const category =
        preset?.category ?? "custom_upload";

      const gt = preset?.ground_truth ?? null;

      const burst =
        source.kind === "preset"
          ? source.preset.payload.burst
          : source.burst;

      const endpointErr = gt?.endpoints_px
        ? endpointError(
            result.endpoints_px,
            gt.endpoints_px,
          )
        : null;

      const input: TriageLogInput = {
        preset_id: preset?.id ?? null,
        category,
        label,
        triage: result.triage,
        p_hat: result.p_hat,
        sigma2: result.sigma2,
        theta_deg: result.theta_deg,
        latency_ms: result.latency_ms,
        endpoint_error_px: endpointErr,
      };

      const entry: TriageLogEntry = {
        ...input,
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
      };

      setRun({
        id: entry.id,
        label,
        category,
        gt,
        result,
        endpointErr,
        burst,
        targetFrame: preset?.target_frame ?? 2,
      });

      setLog((previous) => [entry, ...previous]);

      postTriageLog(input).catch(() => undefined);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Inference failed.",
      );
    } finally {
      setRunning(false);
    }
  }

  const preview =
    source?.kind === "preset"
      ? source.preset.payload.burst
      : source?.burst ?? null;

  const label =
    source?.kind === "preset"
      ? source.preset.name
      : source?.file.name;

  const selectedId =
    source?.kind === "preset"
      ? source.preset.id
      : null;

  const visiblePresets = presets.filter(
    (preset) => preset.category === category,
  );

  const warning =
    run &&
    (run.category === "real_spotgeo" ||
      run.category === "custom_upload")
      ? run.result.reliability_warning
      : null;

  return (
    <div className="observatory">
      <section
        id="source"
        ref={sourceRef}
        tabIndex={-1}
        aria-label="Observation source"
        className="glass-panel source-panel"
        onDragOver={(event) => {
          event.preventDefault();

          if (!busy) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (
            !event.currentTarget.contains(
              event.relatedTarget as Node | null,
            )
          ) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);

          const file = event.dataTransfer.files[0];

          if (file) void selectUpload(file);
        }}
        data-dragging={dragging}
      >
        <div className="source-toolbar">
          <div className="source-groups">
            {GROUPS.map((group) => (
              <button
                key={group.id}
                type="button"
                disabled={busy}
                data-active={category === group.id}
                onClick={() => setCategory(group.id)}
              >
                {group.label}
              </button>
            ))}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".npz"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];

              if (file) void selectUpload(file);

              event.target.value = "";
            }}
          />

          <button
            type="button"
            disabled={busy}
            className="glass-button upload-button"
            onClick={() => fileRef.current?.click()}
          >
            <ArrowUpFromLine size={15} />
            Upload .npz
          </button>
        </div>

        <div className="source-toolbar">
          <div className="source-presets">
            {presetsLoading && (
              <span className="text-xs text-secondary">
                Loading presets…
              </span>
            )}

            {!presetsLoading &&
              visiblePresets.length === 0 && (
                <span className="text-xs text-secondary">
                  No presets available in this group.
                </span>
              )}

            {visiblePresets.map((preset) => (
              <button
                type="button"
                key={preset.id}
                title={preset.description}
                disabled={busy}
                data-active={selectedId === preset.id}
                onClick={() =>
                  void selectPreset(preset.id)
                }
              >
                {preset.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!source || busy}
            onClick={execute}
            className="run-observation"
          >
            {running ? (
              <LoaderCircle
                size={16}
                className="motion-safe:animate-spin"
              />
            ) : (
              <Play size={15} fill="currentColor" />
            )}

            {running
              ? `Running ${elapsed.toFixed(1)} s`
              : "Run inference"}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="break-all text-[12px] text-secondary">
            {loading
              ? "Loading observation…"
              : label
                ? `Selected · ${label}`
                : "Select a preset or drop a .npz file here"}
          </span>

          {source?.kind === "preset" &&
            source.preset.snr !== null && (
              <span className="font-mono text-xs text-lunar">
                SNR {source.preset.snr}
              </span>
            )}
        </div>

        {dragging && (
          <div className="drop-overlay">
            Release to preview burst
          </div>
        )}
      </section>

      {error && (
        <div role="alert" className="observation-error">
          {error}
        </div>
      )}

      {previewNotice && (
        <div className="observation-warning">
          {previewNotice} The ML service will perform
          final validation.
        </div>
      )}

      {running && elapsed > 8 && (
        <div role="status" className="observation-warning">
          Render may be waking up. Cold starts can take
          approximately 30–45 seconds.
        </div>
      )}

      {warning && (
        <div className="observation-warning">
          <strong>Real-sky reliability notice</strong>

          <p className="mt-1">{warning}</p>
        </div>
      )}

      {source || run ? (
        <div className="observation-layout">
          <div className="min-w-0">
            <OpticalViewport
              key={run?.id ?? `preview-${previewKey}`}
              run={run}
              preview={preview}
            />
          </div>

          {run ? (
            <TriagePanel
              key={run.id}
              run={run}
              cal={ml.health?.calibration ?? null}
            />
          ) : (
            <div className="glass-panel pending-result">
              {running ? (
                <>
                  <LoaderCircle
                    size={26}
                    strokeWidth={1.5}
                    className="text-lunar motion-safe:animate-spin"
                  />

                  <h3>Analysing observation</h3>

                  <p>
                    Running the calibrated detection
                    and localization pipeline.
                  </p>

                  <span className="font-mono text-secondary">
                    {elapsed.toFixed(1)} s
                  </span>
                </>
              ) : (
                <>
                  <Telescope
                    size={29}
                    strokeWidth={1.3}
                    className="text-secondary"
                  />

                  <h3>Observation ready</h3>

                  <p>
                    Run inference to reveal the processed
                    layers, predicted trajectory and
                    uncertainty estimates.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="glass-panel empty-observation">
          <Telescope
            size={40}
            strokeWidth={1.2}
            className="text-secondary"
          />

          <h2>Begin an observation</h2>

          <p>
            Choose a five-frame telescope burst to explore
            its motion, localization and uncertainty.
          </p>
        </div>
      )}
    </div>
  );
}