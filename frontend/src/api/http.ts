export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** fetch with a timeout; Render cold starts can take 30-45 s, so callers pass a generous limit. */
export async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new ApiError(`${res.status} ${res.statusText}: ${body.slice(0, 300)}`, res.status);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof DOMException && e.name === "AbortError") throw new ApiError("request timed out");
    throw new ApiError(e instanceof Error ? e.message : "network error");
  } finally {
    clearTimeout(timer);
  }
}