import { Link } from "react-router-dom";

/** Wordmark: three stacked clay blocks (the org's tiers) in cobalt. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ display: "block", flex: "none" }}>
      <rect x="11" y="3" width="10" height="8" rx="2.4" fill="var(--accent)" />
      <rect x="4" y="13" width="10" height="8" rx="2.4" fill="var(--accent)" opacity=".55" />
      <rect x="18" y="13" width="10" height="8" rx="2.4" fill="var(--accent)" opacity=".55" />
      <rect x="4" y="23" width="24" height="6" rx="2.4" fill="var(--accent)" opacity=".25" />
    </svg>
  );
}

export function Brand({ to = "/", compact }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} style={{ display: "inline-flex", alignItems: "center", gap: 9, textDecoration: "none", color: "var(--text)" }} aria-label="Corp City home">
      <Mark />
      {!compact && <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-0.01em" }}>Corp City</span>}
    </Link>
  );
}
