// Minimal hash router (CLAUDE.md §7, §0.12 -- DeWEB requires hash routing,
// static files only). No react-router dependency: routes are few enough
// that a ~40-line matcher keeps the bundle lean.
import { useEffect, useState } from "react";

export function currentPath(): string {
  const hash = window.location.hash || "#/";
  const path = hash.slice(1);
  return path.startsWith("/") ? path : `/${path}`;
}

export function useHashPath(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return path;
}

export function navigate(path: string): void {
  window.location.hash = path.startsWith("/") ? path : `/${path}`;
}

/** Matches a path like "/p/42" against a pattern like "/p/:id" -> { id: "42" }. */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split("/").filter(Boolean);
  const pathParts = path.split("/").filter(Boolean);
  if (patternParts.length !== pathParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const p = patternParts[i];
    const v = decodeURIComponent(pathParts[i]);
    if (p.startsWith(":")) {
      params[p.slice(1)] = v;
    } else if (p !== v) {
      return null;
    }
  }
  return params;
}
