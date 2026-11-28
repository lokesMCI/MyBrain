export const BACKEND_URL_KEY = "tl-backend-url";

export function normalizeBackendUrl(value: string): string {
  if (!value.trim()) return "";
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error("Use an HTTP or HTTPS backend URL without credentials.");
  if (url.search || url.hash) throw new Error("Backend URL cannot include a query or fragment.");
  return url.toString().replace(/\/+$/, "");
}

export function readBackendUrl(environmentUrl = ""): string {
  // Called after hydration, never during module evaluation or render.
  try {
    const saved = localStorage.getItem(BACKEND_URL_KEY);
    return normalizeBackendUrl(saved ?? environmentUrl);
  } catch {
    return normalizeBackendUrl(environmentUrl);
  }
}