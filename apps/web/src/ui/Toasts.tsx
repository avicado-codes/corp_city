import { AnimatePresence, motion } from "framer-motion";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useRun } from "../store/runStore";

export function Toasts() {
  const toasts = useRun((s) => s.toasts);
  const dismiss = useRun((s) => s.dismissToast);
  const nav = useNavigate();
  return (
    <div role="status" aria-live="polite" style={{ position: "fixed", right: 18, bottom: 18, zIndex: 90, display: "flex", flexDirection: "column", gap: 8, width: "min(400px, calc(100vw - 32px))" }}>
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon = t.tone === "error" ? CircleAlert : t.tone === "ok" ? CircleCheck : Info;
          const c = t.tone === "error" ? "var(--err)" : t.tone === "ok" ? "var(--done)" : "var(--accent)";
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="card"
              style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "11px 12px", boxShadow: "var(--shadow-3)" }}
            >
              <Icon size={18} color={c} style={{ flex: "none", marginTop: 2 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14 }}>{t.text}</p>
                {t.href && (
                  <button
                    className="btn btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      nav(t.href!);
                      dismiss(t.id);
                    }}
                  >
                    {t.action ?? "Open"}
                  </button>
                )}
              </div>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" style={{ background: "none", border: 0, color: "var(--faint)", cursor: "pointer", padding: 2 }}>
                <X size={16} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
