// The server's base URL. Vite inlines import.meta.env at build time for the
// real browser bundle; process.env is the fallback for Node-based
// verification scripts (tsx), which never see import.meta.env at all --
// without it, those scripts silently fall through to the localhost default
// and fail with ECONNREFUSED against a server that was never meant to be
// local in the first place.
export function apiBase(): string {
  const viteEnv = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE;
  const nodeProcess = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process;
  return viteEnv ?? nodeProcess?.env?.VITE_API_BASE ?? "http://localhost:8787";
}
