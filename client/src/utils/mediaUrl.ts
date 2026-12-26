import { api } from "../api/client.ts";

function getApiOrigin(): string {
  const baseUrl = api.defaults.baseURL || "/api";
  try {
    return new URL(baseUrl, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

/**
 * Resolves relative `/api/uploads/...` paths and rewrites legacy localhost upload URLs
 * against the active backend origin so images work identically across local, Docker, and Vercel/Render.
 */
export function resolveMediaUrl(rawUrl?: string | null): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith("/api/uploads/")) {
    return `${getApiOrigin()}${trimmed}`;
  }

  const localhostUploadMatch = trimmed.match(
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/api\/uploads\/.+)$/i,
  );
  if (localhostUploadMatch?.[1]) {
    return `${getApiOrigin()}${localhostUploadMatch[1]}`;
  }

  return trimmed;
}
