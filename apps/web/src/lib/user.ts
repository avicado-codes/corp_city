// Login without authentication (for now): the name you enter keeps your sessions together on this
// server. The API key lives here only if you tick "remember on this device".
import { useSyncExternalStore } from "react";

const USER_KEY = "corp.user";
const KEY_KEY = "corp.apiKey";

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode: stays in memory for this tab */
  }
};

let listeners: (() => void)[] = [];
const emit = () => listeners.forEach((l) => l());

export interface User {
  name: string;
  handle: string;
}

let cached: { raw: string | null; user: User | null } = { raw: undefined as unknown as null, user: null };
export function getUser(): User | null {
  const raw = read(USER_KEY);
  if (raw !== cached.raw) {
    let user: User | null = null;
    try {
      user = raw ? (JSON.parse(raw) as User) : null;
    } catch {
      user = null;
    }
    cached = { raw, user };
  }
  return cached.user;
}

export function handleFor(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9._@-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "founder";
}

export function login(name: string) {
  write(USER_KEY, JSON.stringify({ name: name.trim(), handle: handleFor(name) }));
  emit();
}

export function logout() {
  write(USER_KEY, null);
  emit();
}

export function useUser(): User | null {
  return useSyncExternalStore(
    (l) => {
      listeners.push(l);
      return () => (listeners = listeners.filter((x) => x !== l));
    },
    getUser,
  );
}

export const savedKey = () => read(KEY_KEY) ?? "";
export const saveKey = (k: string | null) => write(KEY_KEY, k);
