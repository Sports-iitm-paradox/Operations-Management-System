import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import type { ApiErrorBody } from "../types";

// `extra.apiBaseUrl` comes from app.json so you can repoint the whole app at
// a different deployment (e.g. a local dev backend) without touching code.
export const API_BASE_URL: string =
  (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ??
  "https://sports-oms.vercel.app/api/v1";

const TOKEN_KEY = "sports_oms_token";

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** Called when the server returns 401 so the app can route to Login. */
  onUnauthorized?: () => void;
}

function buildQuery(query?: RequestOptions["query"]): string {
  if (!query) return "";
  const params = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return params.length ? `?${params.join("&")}` : "";
}

/**
 * Thin wrapper over the Sports OMS REST API (festops backend, /api/v1).
 * Mirrors the web frontend's src/api.ts conventions: Bearer auth header,
 * JSON body, and a uniform `{ error: { code, message } }` error envelope.
 */
export async function api<T = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}${path}${buildQuery(options.query)}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401) {
    await setToken(null);
    options.onUnauthorized?.();
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errBody = json as ApiErrorBody;
    const message =
      errBody?.error?.message ??
      (errBody?.error?.fields?.[0]?.msg as string | undefined) ??
      "Request failed";
    throw new ApiError(res.status, errBody?.error?.code ?? String(res.status), message);
  }
  return json as T;
}

/** Multipart upload for issue attachments (matches backend's raw-bytes upload style). */
export async function uploadBlob<T = unknown>(
  path: string,
  blob: Blob,
  contentType: string
): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": contentType,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: blob,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errBody = json as ApiErrorBody;
    throw new ApiError(res.status, errBody?.error?.code ?? String(res.status), errBody?.error?.message ?? "Upload failed");
  }
  return json as T;
}
