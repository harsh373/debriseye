import type { Calibration, Triage } from "../types";

export interface MethodMetrics {
  n_pos: number;
  n_neg: number;
  precision: number;
  recall: number;
  f1: number;
  fpr: number;
  fpr_cosmic: number;
  roc_auc: number;
  pr_auc: number;
  ece: number | null;
  brier: number | null;
  mee_px: number | null;
  angle_deg: number | null;
}

export interface Latency {
  preprocess_ms: number;
  forward_k20_ms: number;
  total_ms: number;
}

export interface MethodResult {
  overall: MethodMetrics;
  by_snr: Record<string, MethodMetrics>;
  latency: Latency | null;
}

export type MethodKey =
  | "debriseye"
  | "uncalibrated"
  | "no_enhance"
  | "radon"
  | "classical_short_line"
  | "classical_radon";

export interface RocPoint {
  fpr: number;
  tpr: number;
}

export interface PrPoint {
  recall: number;
  precision: number;
}

export interface ReliabilityBin {
  confidence: number;
  accuracy: number;
  count: number;
}

export type Reliability = [
  number,
  ReliabilityBin[],
];

export interface SpotgeoGroup {
  n: number;
  false_streak_rate_f1: number;
  mean_sigma2: number;
}

export interface Benchmarks {
  methods: Record<MethodKey, MethodResult>;

  curves: Record<
    MethodKey,
    {
      roc: RocPoint[];
      pr: PrPoint[];
    }
  >;

  calibration: Calibration;

  spotgeo: {
    all: SpotgeoGroup & {
      triage: Record<Triage, number>;
    };

    synthetic_test_mean_sigma2: number;

    by_cls: Record<string, SpotgeoGroup>;
  };

  reliability: {
    k20_T1: Reliability;
    k20_calibrated: Reliability;
  };
}

export interface BenchmarksPayload {
  benchmarks: Benchmarks;
  calibration: Calibration;
}

export type MethodKind =
  | "Full model"
  | "Ablation"
  | "Classical baseline";

export const METHODS: {
  key: MethodKey;
  label: string;
  kind: MethodKind;
  color: string;
}[] = [
  {
    key: "debriseye",
    label: "DEBRISEYE (full)",
    kind: "Full model",
    color: "#22d3ee",
  },
  {
    key: "uncalibrated",
    label: "Deterministic (K=1, T=1)",
    kind: "Ablation",
    color: "#f472b6",
  },
  {
    key: "no_enhance",
    label: "No enhancement",
    kind: "Ablation",
    color: "#a78bfa",
  },
  {
    key: "radon",
    label: "Radon",
    kind: "Ablation",
    color: "#fb923c",
  },
  {
    key: "classical_short_line",
    label: "Classical short-line",
    kind: "Classical baseline",
    color: "#a3e635",
  },
  {
    key: "classical_radon",
    label: "Classical Radon",
    kind: "Classical baseline",
    color: "#94a3b8",
  },
];

export const SNR_BINS = [
  "1.0-1.5",
  "1.5-2.0",
  "2.0-3.0",
  "3.0-4.0",
  "4.0-5.0",
] as const;

export const pct = (
  value: number | null | undefined,
  digits = 1,
): string =>
  value == null || !Number.isFinite(value)
    ? "–"
    : `${(value * 100).toFixed(digits)}%`;

export const num = (
  value: number | null | undefined,
  digits = 3,
): string =>
  value == null || !Number.isFinite(value)
    ? "–"
    : value.toFixed(digits);