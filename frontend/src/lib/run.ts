import type { GroundTruth, InferResult, LogCategory } from "../types";

export interface Run {
  id: string;
  label: string;
  category: LogCategory;
  gt: GroundTruth | null;
  result: InferResult;
  endpointErr: number | null;
  /** 5 x 128 x 128 frames in [0, 1]; null for custom uploads (they go straight to Render). */
  burst: number[][][] | null;
  targetFrame: number;
}