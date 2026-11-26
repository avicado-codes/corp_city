import { VENDOR_LABEL, type Vendor } from "@corp/shared";
export function usd(n: number, digits?: number): string {
  const d = digits ?? (n < 1 ? 3 : 2);
  return `$${n.toFixed(d)}`;
}

export function duration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)}s`;
  return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function ago(iso?: string): string {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

export function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

/** How a session's agents run, in words, and what its cost numbers mean. */
export function engineOf(run?: { billing?: string; provider?: string; llm?: { vendor: Vendor }; vendor?: Vendor } | null) {
  const vendor = run?.llm?.vendor ?? run?.vendor;
  if (run?.provider === "replay") return { label: "Replay (read-only)", costWord: "recorded", note: "Costs recorded in the original session.", live: false };
  if (run?.billing === "api_key")
    return {
      label: `Live agents · ${vendor ? VENDOR_LABEL[vendor] : "API key"}`,
      costWord: "spent",
      note:
        vendor === "openrouter"
          ? "Cost of every model call as reported by OpenRouter, billed to your key."
          : "Estimated from each model call's token usage (cached tokens included) at the provider's list prices, billed to your key.",
      live: true,
    };
  if (run?.billing === "local" || (run?.provider === "claude-code" && run?.billing !== "demo"))
    return { label: "Headless Claude · this computer", costWord: "API-equivalent", note: "Reported by Claude Code for each turn. It runs on this computer's Claude login, so this is what the same work would cost on the API.", live: true };
  return { label: "Free demo agents", costWord: "simulated", note: "Demo agents don't call a model; these numbers are simulated.", live: false };
}
