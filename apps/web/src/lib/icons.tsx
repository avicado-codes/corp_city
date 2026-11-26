import {
  Activity, BookOpen, Clapperboard, FilePen, FileText, FileUp, Globe, LayoutDashboard, MessageCircle,
  Search, Send, Sparkles, Stamp, Terminal, Ticket, UserMinus, UserPlus, Users, type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  search: Search, globe: Globe, clapperboard: Clapperboard, terminal: Terminal, "file-pen": FilePen,
  "file-text": FileText, send: FileUp, plane: Send, "message-circle": MessageCircle, "user-plus": UserPlus,
  "user-minus": UserMinus, users: Users, stamp: Stamp, ticket: Ticket, "book-open": BookOpen,
  activity: Activity, "layout-dashboard": LayoutDashboard, sparkles: Sparkles,
};

/** Icon for a raw tool name, mirroring the shared toolLabel() mapping. */
export function toolIcon(tool: string): LucideIcon {
  if (tool === "WebSearch") return Search;
  if (tool === "WebFetch") return Globe;
  if (tool === "Bash") return Terminal;
  if (tool === "Write" || tool === "Edit") return FilePen;
  if (tool === "Read") return FileText;
  const m = /^mcp__company__(.+)$/.exec(tool);
  const n = m?.[1] ?? tool;
  const key: Record<string, string> = {
    submit_artifact: "send", create_ticket: "plane", ask_manager: "message-circle", propose_role: "user-plus",
    withdraw_role: "user-minus", finalize_org: "users", review_artifact: "stamp", get_ticket: "ticket",
    read_wiki: "book-open", update_status: "activity", get_company_status: "layout-dashboard",
  };
  return MAP[key[n] ?? "sparkles"] ?? Sparkles;
}

export const STATUS_COLOR: Record<string, string> = {
  working: "var(--lamp)",
  waiting: "var(--wait)",
  reviewing: "var(--review)",
  messaging: "var(--msg)",
  error: "var(--err)",
  idle: "var(--wall)",
  onboarding: "var(--wall)",
};

export const STATUS_WORD: Record<string, string> = {
  working: "Working",
  waiting: "Waiting",
  reviewing: "Reviewing",
  messaging: "Replying",
  error: "Error",
  idle: "Idle",
  onboarding: "Onboarding",
};
