import { useSyncExternalStore } from "react";

const KEY = "sabiowl:course-notifications:v1";
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedCodes: readonly string[] = [];

function readCodes(): readonly string[] {
  if (typeof localStorage === "undefined") return [];
  const raw = localStorage.getItem(KEY);
  if (raw === cachedRaw) return cachedCodes;
  cachedRaw = raw;
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    cachedCodes = Array.isArray(value) ? value.filter((code): code is string => typeof code === "string") : [];
  } catch { cachedCodes = []; }
  return cachedCodes;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}

export function useCourseNotification(code: string): [boolean, () => void] {
  const codes = useSyncExternalStore(subscribe, readCodes, () => []);
  const normalized = code.toUpperCase();
  return [codes.includes(normalized), () => {
    const next = new Set(readCodes());
    if (next.has(normalized)) next.delete(normalized); else next.add(normalized);
    localStorage.setItem(KEY, JSON.stringify([...next]));
    cachedRaw = null;
    listeners.forEach((listener) => listener());
  }];
}
