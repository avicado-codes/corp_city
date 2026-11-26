import { forwardRef, useState } from "react";
import { ArrowUp } from "lucide-react";

interface Props {
  placeholder: string;
  onSend: (text: string) => Promise<boolean> | boolean;
  disabled?: boolean;
  disabledReason?: string;
}

export const Composer = forwardRef<HTMLTextAreaElement, Props>(function Composer({ placeholder, onSend, disabled, disabledReason }, ref) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const t = text.trim();
    if (!t || busy || disabled) return;
    setBusy(true);
    const ok = await onSend(t);
    setBusy(false);
    if (ok) setText("");
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      style={{ position: "relative" }}
    >
      <textarea
        ref={ref}
        className="field"
        rows={Math.min(5, Math.max(1, text.split("\n").length))}
        value={text}
        placeholder={disabled ? disabledReason ?? placeholder : placeholder}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
        style={{ paddingRight: 50, minHeight: 46, lineHeight: 1.4 }}
      />
      <button
        type="submit"
        className="btn btn-primary"
        aria-label="Send"
        disabled={!text.trim() || busy || disabled}
        style={{ position: "absolute", right: 7, bottom: 7, width: 34, height: 32, padding: 0, borderRadius: 9 }}
      >
        <ArrowUp size={17} strokeWidth={2.6} />
      </button>
    </form>
  );
});
