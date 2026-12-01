import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { ToastContext, type ToastOptions } from "../hooks/useToast";

interface Toast extends ToastOptions {
  id: number;
}

let nextId = 0;

// Renders the toasts raised with useToast(). Announced politely to screen
// readers, never steals focus.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const toast = useCallback((t: ToastOptions) => {
    const id = ++nextId;
    setToasts((ts) => [...ts.slice(-2), { ...t, id }]); // at most 3 stacked
  }, []);

  // Inside an open modal <dialog> everything else is inert: show the toasts
  // there so their action stays clickable.
  const root = (toasts.length && document.querySelector("dialog[open]")) || document.body;

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {createPortal(
        <div className="toaster" role="status" aria-live="polite">
          {toasts.map((t) => (
            <ToastItem key={t.id} toast={t} onDone={() => dismiss(t.id)} />
          ))}
        </div>,
        root,
      )}
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const [paused, setPaused] = useState(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  // Longer when there's something to click; paused while hovered/focused.
  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => doneRef.current(), toast.action ? 7000 : 4000);
    return () => window.clearTimeout(t);
  }, [paused, toast.action]);

  return (
    <div
      className={`toast toast--${toast.tone ?? "info"} glass`}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast__msg">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            toast.action!.run();
            onDone();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast__close" onClick={onDone} aria-label="Fermer la notification">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
