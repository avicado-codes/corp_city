// Human labels + icon keys for raw tool names. See docs/06-api-and-events.md.
import { ROLES_BY_ID } from "./roles.ts";

export interface ToolLabel {
  label: string;
  icon: string; // lucide icon key, resolved by the web app
}

const base = (p: unknown): string => {
  const s = typeof p === "string" ? p : "";
  return s.split("/").pop() || s;
};

export function toolLabel(tool: string, input: unknown): ToolLabel {
  const i = (input ?? {}) as Record<string, unknown>;
  switch (tool) {
    case "WebSearch":
      return { label: i.query ? `Searching “${String(i.query).slice(0, 40)}”` : "Searching the web", icon: "search" };
    case "WebFetch":
      return { label: "Reading a web page", icon: "globe" };
    case "Bash": {
      const cmd = String(i.command ?? "");
      if (cmd.startsWith("ffmpeg")) return { label: "Rendering video", icon: "clapperboard" };
      return { label: "Running a command", icon: "terminal" };
    }
    case "Write":
      return { label: `Writing ${base(i.file_path)}`, icon: "file-pen" };
    case "Edit":
      return { label: `Editing ${base(i.file_path)}`, icon: "file-pen" };
    case "Read":
      return { label: `Reading ${base(i.file_path)}`, icon: "file-text" };
  }
  const m = /^mcp__company__(.+)$/.exec(tool);
  const name = m ? m[1] : tool;
  switch (name) {
    case "submit_artifact":
      return { label: `Submitting ${String(i.title ?? "work")}`, icon: "send" };
    case "create_ticket":
      return { label: "Delegating a ticket", icon: "plane" };
    case "ask_manager":
      return { label: "Asking their manager", icon: "message-circle" };
    case "propose_role":
      return { label: `Hiring a ${String(i.title ?? ROLES_BY_ID[String(i.roleId)]?.title ?? i.roleId ?? "teammate")}`, icon: "user-plus" };
    case "withdraw_role":
      return { label: "Rethinking a role", icon: "user-minus" };
    case "finalize_org":
      return { label: "Finalizing the team", icon: "users" };
    case "review_artifact":
      return { label: "Reviewing", icon: "stamp" };
    case "get_ticket":
      return { label: "Reading the ticket", icon: "ticket" };
    case "read_wiki":
      return { label: "Reading the company wiki", icon: "book-open" };
    case "update_status":
      return { label: String(i.activity ?? "Updating status"), icon: "activity" };
    case "get_company_status":
      return { label: "Checking on the team", icon: "layout-dashboard" };
    case "remember":
      return { label: "Saving to company memory", icon: "brain" };
    case "recall":
      return { label: "Checking company memory", icon: "brain" };
  }
  return { label: name.replace(/_/g, " "), icon: "sparkles" };
}
