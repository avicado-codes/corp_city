import type { Command, DeliverableOption, RoleTemplate, RunPhase, RunState, Upload, Vendor } from "@corp/shared";
import { getUser } from "./user";

export interface Health {
  ok: boolean;
  version: string;
  provider: "mock" | "claude-code" | "api" | "replay";
  liveProfile: string;
  limits: { maxHires: number; maxConcurrent: number } & Record<string, unknown>;
  session?: { demoMaxHires: number; liveMaxHires: number; localMaxHires: number; budgetUsd: number; localClaude: boolean };
  claude: string | null;
  claudeOk: boolean;
  ffmpeg: string | null;
  ffmpegOk: boolean;
}

export interface RunSummary {
  id: string;
  title: string;
  companyName: string;
  phase?: RunPhase;
  provider?: string;
  billing?: "api_key" | "local" | "demo";
  vendor?: Vendor;
  owner?: string;
  createdAt?: string;
  replayOf?: string;
  totalUsd: number;
  agents: number;
  ticketsDone: number;
  ticketsTotal: number;
  deliverables: string[];
  needsKey: boolean;
  lastTs?: string;
}

export type SessionState = RunState & { needsKey?: boolean };

export type KeyCheck = { ok: true; engine: "local" | "api"; label: string; vendor?: Vendor; models?: { fast: string; strong: string } };

export interface NewSession {
  pitch: string;
  title?: string;
  deliverables: string[];
  apiKey?: string;
}

export class ApiError extends Error {}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  const headers = new Headers(init.headers);
  const user = getUser();
  if (user) headers.set("x-corp-user", user.handle);
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError("Can't reach the Corp City server. Is it running on port 8787?");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

type NoRun<C> = C extends unknown ? Omit<C, "runId"> : never;
export type RunCommand = NoRun<Exclude<Command, { type: "subscribe" | "unsubscribe" }>>;

export const api = {
  health: () => call<Health>("/api/health"),
  roles: () => call<RoleTemplate[]>("/api/roles"),
  deliverables: () => call<DeliverableOption[]>("/api/deliverables"),
  runs: () => call<RunSummary[]>("/api/runs"),
  run: (id: string) => call<SessionState>(`/api/runs/${id}`),
  checkKey: (apiKey: string) => call<KeyCheck>("/api/keys/check", json({ apiKey })),
  createSession: (body: NewSession) => call<{ runId: string }>("/api/runs", json({ ...body, start: false })),
  start: (id: string) => call<{ ok: true }>(`/api/runs/${id}/start`, { method: "POST" }),
  setKey: (id: string, apiKey: string) =>
    call<{ ok: true }>(`/api/runs/${id}/key`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey }) }),
  upload: (id: string, files: File[]) => {
    const form = new FormData();
    for (const f of files) form.append("files", f, f.name);
    return call<{ uploads: Upload[]; skipped: string[] }>(`/api/runs/${id}/uploads`, { method: "POST", body: form });
  },
  command: (id: string, cmd: RunCommand) => call<{ ok: true; needsKey?: boolean }>(`/api/runs/${id}/command`, json(cmd)),
  replay: (id: string, speed?: number) => call<{ runId: string }>(`/api/runs/${id}/replay`, json({ speed })),
};

export const fileUrl = (runId: string, path: string) =>
  `/runs/${runId}/${path.split("/").map(encodeURIComponent).join("/")}`;
