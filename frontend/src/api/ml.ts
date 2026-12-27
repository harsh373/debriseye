import type { InferResult, MlHealth } from "../types";
import { request } from "./http";

const ML_URL = (import.meta.env.VITE_ML_SERVICE_URL as string).replace(/\/$/, "");
const COLD_START_MS = 90_000;

export const getMlHealth = (timeoutMs = COLD_START_MS): Promise<MlHealth> =>
  request<MlHealth>(`${ML_URL}/health`, {}, timeoutMs);

export const inferBurst = (payload: { burst: number[][][] }): Promise<InferResult> =>
  request<InferResult>(
    `${ML_URL}/infer`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    COLD_START_MS,
  );

/** Multipart upload: the .npz must contain a `burst` array of shape (5, 128, 128) in [0, 1]. */
export function inferNpz(file: File): Promise<InferResult> {
  const form = new FormData();
  form.append("file", file);
  return request<InferResult>(`${ML_URL}/infer`, { method: "POST", body: form }, COLD_START_MS);
}

/** Accepts either a bare base64 string or a full data URI from the ML service. */
export const pngSrc = (b64: string): string => (b64.startsWith("data:") ? b64 : `data:image/png;base64,${b64}`);