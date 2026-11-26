import type { AgentStatus, RunPhase, TicketStatus } from "@corp/shared";

export const AGENT_STATUS: Record<AgentStatus, { word: string; tone: "live" | "accent" | "done" | "warn" | "err" | "idle" }> = {
  working: { word: "Working", tone: "live" },
  reviewing: { word: "Reviewing", tone: "live" },
  messaging: { word: "Replying", tone: "live" },
  waiting: { word: "Waiting", tone: "idle" },
  idle: { word: "Idle", tone: "idle" },
  onboarding: { word: "Joining", tone: "idle" },
  error: { word: "Needs help", tone: "err" },
};

export const TICKET_STATUS: Record<TicketStatus, { word: string; pill: string }> = {
  todo: { word: "Up next", pill: "" },
  blocked: { word: "Waiting on others", pill: "" },
  in_progress: { word: "In progress", pill: "pill-live" },
  in_review: { word: "In review", pill: "pill-accent" },
  changes_requested: { word: "Changes requested", pill: "pill-warn" },
  done: { word: "Done", pill: "pill-done" },
  cancelled: { word: "Cancelled", pill: "" },
};

export const PHASES: { id: RunPhase; word: string }[] = [
  { id: "pitching", word: "Brief" },
  { id: "awaiting_approval", word: "Team" },
  { id: "working", word: "Work" },
  { id: "done", word: "Launch" },
];

/** Index into PHASES for any run phase. */
export function phaseStep(p: RunPhase | undefined): number {
  switch (p) {
    case "pitching":
    case "designing":
      return 0;
    case "awaiting_approval":
      return 1;
    case "hiring":
    case "working":
    case "wrapping_up":
      return 2;
    case "done":
      return 3;
    default:
      return 0;
  }
}

export const isLiveStatus = (s: AgentStatus) => s === "working" || s === "reviewing" || s === "messaging";
