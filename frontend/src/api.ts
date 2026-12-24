// Persist sign-in across browser restarts and installed-PWA launches.
// Migrate existing tab-scoped sessions without requiring another login.
const readStoredToken = () => {
  try {
    const persistent = localStorage.getItem("fo_token");
    if (persistent) return persistent;
    const legacy = sessionStorage.getItem("fo_token") || "";
    if (legacy) localStorage.setItem("fo_token", legacy);
    sessionStorage.removeItem("fo_token");
    return legacy;
  } catch { return ""; }
};
let token = readStoredToken();
export const setToken = (t: string) => {
  token = t;
  try {
    if (t) localStorage.setItem("fo_token", t);
    else localStorage.removeItem("fo_token");
    sessionStorage.removeItem("fo_token");
  } catch { /* Keep the in-memory session if browser storage is unavailable. */ }
};
export const hasToken = () => !!token;
export class ApiError extends Error {
  constructor(public status: number, m: string, public code = "request_failed", public requestId?: string) { super(m); this.name = "ApiError"; }
}
function parseApiError(status: number, payload: any, requestId?: string) {
  const envelope = payload?.error || payload;
  const message = envelope?.message || envelope?.detail?.message || (typeof envelope?.detail === "string" ? envelope.detail : null) || `Request failed (${status})`;
  return new ApiError(status, message, envelope?.code || "request_failed", requestId);
}
export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const requestId = (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  let r: Response;
  try {
    r = await fetch("/api/v1" + path, { method, headers: { "Content-Type": "application/json", "X-Request-ID": requestId, ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch (cause) {
    throw new ApiError(0, "Network request failed. Check your connection and whether the API deployment is reachable.", "network_error", requestId);
  }
  const j = await r.json().catch(() => ({}));
  const serverRequestId = r.headers.get("x-request-id") || requestId;
  if (r.status === 401 && token) { setToken(""); location.assign("/login"); }
  if (!r.ok) throw parseApiError(r.status, j, serverRequestId);
  return j as T;
}

const auth = (): Record<string, string> => (token ? { Authorization: "Bearer " + token } : {});
async function fail(r: Response): Promise<never> { const j = await r.json().catch(() => ({})); throw parseApiError(r.status, j, r.headers.get("x-request-id") || undefined); }
export async function fetchBlob(path: string): Promise<Blob> { const r = await fetch("/api/v1" + path, { headers: auth() }); if (!r.ok) return fail(r); return r.blob(); }
export async function download(path: string, name: string) {
  const url = URL.createObjectURL(await fetchBlob(path)); const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 15000);
}
export async function openFile(path: string) { const url = URL.createObjectURL(await fetchBlob(path)); window.open(url, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(url), 60000); }
export async function sendFile<T = any>(path: string, body: Blob): Promise<T> {
  const r = await fetch("/api/v1" + path, { method: "POST", headers: { ...auth(), "Content-Type": body.type || "application/octet-stream" }, body }); if (!r.ok) return fail(r); return r.json();
}
/** Phone photos are 3 to 8 MB. Shrink to at most 1600 px JPEG before upload so uploads are fast on fest wifi and stay under the server limit. */
export async function prepareFile(f: File): Promise<Blob> {
  if (f.type.startsWith("image/") && f.type !== "image/gif") {
    const bmp = await createImageBitmap(f); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error("Could not read that image"))), "image/jpeg", 0.8));
  }
  if (f.size > 3 * 1024 * 1024) throw new Error("Files must be under 3 MB");
  return f;
}
export async function uploadForm<T = any>(path: string, file: File): Promise<T> {
  const form = new FormData(); form.append("file", file, file.name);
  const r = await fetch("/api/v1" + path, { method: "POST", headers: auth(), body: form });
  if (!r.ok) return fail(r); return r.json();
}
