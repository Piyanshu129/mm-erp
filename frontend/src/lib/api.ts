const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
// Uploaded files (item photos, etc.) are served from the API's origin, not under /api.
const ASSET_ORIGIN = API_URL.replace(/\/api\/?$/, "");

// The backend returns a relative "/uploads/..." path in local dev, or an
// already-absolute R2 URL in production (see backend/src/middleware/upload.ts) —
// this is the one place that needs to know the difference.
export function assetUrl(url: string): string {
  return /^https?:\/\//.test(url) ? url : `${ASSET_ORIGIN}${url}`;
}

// Plain <img>/<video src> can't carry custom headers, but a free ngrok
// tunnel (used when the backend stays on a local machine — see
// AuthedImage/AuthedVideo) shows its browser-warning interstitial to any
// request missing "ngrok-skip-browser-warning", images/videos included.
// Fetching the bytes ourselves and handing back an object URL sidesteps
// that entirely — harmless against a normal host (Render, R2, etc.) too.
export async function fetchAssetBlob(url: string): Promise<string> {
  const res = await fetch(assetUrl(url), {
    headers: { "ngrok-skip-browser-warning": "true" },
  });
  if (!res.ok) throw new Error("Failed to load media");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: string;
  permissions: string[];
}

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const SERVER_DOWN =
  "The server isn't reachable right now — the servers may be stopped, or the internet is down. Start the servers (start-servers.bat) and try again.";

async function parseJson(res: Response) {
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// Every call to a protected endpoint gets one automatic silent-refresh retry
// on a 401 (the access token lives only in memory and expires quickly by
// design), so a page reload or a stale token doesn't force a re-login.
export async function apiFetch(path: string, options: RequestInit = {}, isRetry = false): Promise<any> {
  const headers = new Headers(options.headers);
  // FormData bodies (file uploads) must NOT get an explicit Content-Type —
  // the browser sets the multipart boundary itself when it's left unset.
  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  // Harmless against any other host; required so a free ngrok tunnel
  // forwards the request instead of returning its browser-warning page.
  headers.set("ngrok-skip-browser-warning", "true");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    // No response at all: no internet, or the tunnel is down.
    throw new ApiError(0, SERVER_DOWN);
  }

  if (res.status === 401 && !isRetry && path !== "/auth/refresh") {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiFetch(path, options, true);
    }
  }

  let body: any;
  try {
    body = await parseJson(res);
  } catch {
    // Not our server's JSON — e.g. the tunnel's "endpoint is offline" page
    // when the servers are stopped.
    throw new ApiError(res.status || 503, SERVER_DOWN);
  }
  if (!res.ok) {
    throw new ApiError(res.status, formatErrorMessage(body));
  }
  return body;
}

// The backend's validateBody middleware replies with a generic
// {"error":"Validation failed", details: ZodError.flatten()} for any bad
// field — surface which field(s) and why instead of the bare "Validation
// failed" so the user (and whoever's debugging) isn't left guessing.
function formatErrorMessage(body: any): string {
  const fieldErrors = body?.details?.fieldErrors as Record<string, string[]> | undefined;
  if (fieldErrors) {
    const messages = Object.entries(fieldErrors)
      .filter(([, msgs]) => msgs && msgs.length > 0)
      .map(([field, msgs]) => `${field}: ${msgs[0]}`);
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }
  return body?.error ?? "Request failed";
}

// Every row of a paged list. The server sends at most 100 rows a page, so
// this asks for page after page until it has them all — for the master lists
// (customers, vehicles, items, suppliers, employees) that show everything.
export async function apiFetchAll<T = any>(path: string, key: string): Promise<T[]> {
  const sep = path.includes("?") ? "&" : "?";
  const rows: T[] = [];
  for (let page = 1; page <= 1000; page++) {
    const body = await apiFetch(`${path}${sep}page=${page}&pageSize=100`);
    const batch: T[] = body[key] ?? [];
    rows.push(...batch);
    if (batch.length < 100 || rows.length >= Number(body.total ?? 0)) break;
  }
  return rows;
}

// For endpoints that return a raw file (e.g. the Excel export) rather than
// JSON — triggers a browser download with the given filename.
export async function apiDownloadFile(path: string, filename: string): Promise<void> {
  const file = await apiFetchFile(path, filename);
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// The same file, kept in memory (e.g. to share it).
export async function apiFetchFile(path: string, filename: string): Promise<File> {
  const headers = new Headers();
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("ngrok-skip-browser-warning", "true");

  let res = await fetch(`${API_URL}${path}`, { headers, credentials: "include" });
  if (res.status === 401 && (await tryRefresh())) {
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    res = await fetch(`${API_URL}${path}`, { headers, credentials: "include" });
  }
  if (!res.ok) {
    const body = await parseJson(res).catch(() => null);
    throw new ApiError(res.status, body?.error ?? "Download failed");
  }

  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || "application/octet-stream" });
}

// Called when a session that was working can no longer be renewed, so the app
// can send the user back to the login page instead of leaving a dead screen.
let sessionLostHandler: (() => void) | null = null;
export function onSessionLost(handler: (() => void) | null) {
  sessionLostHandler = handler;
}

// One renewal at a time. Each renewal replaces the refresh cookie, so two
// at once (a page makes several requests when its token has just expired)
// would make the second one fail and wrongly end the session.
let refreshing: Promise<boolean> | null = null;

export function tryRefresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const body = await apiFetch("/auth/refresh", { method: "POST" }, true);
        setAccessToken(body.accessToken);
        return true;
      } catch (err) {
        setAccessToken(null);
        // Only a refusal ends the session; a dropped connection doesn't.
        if (err instanceof ApiError && err.status !== 0) sessionLostHandler?.();
        return false;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}
