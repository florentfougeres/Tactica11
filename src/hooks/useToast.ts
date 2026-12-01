import { createContext, useContext } from "react";

export interface ToastOptions {
  message: string;
  tone?: "info" | "error";
  // e.g. { label: "Annuler", run: restore } after a deletion
  action?: { label: string; run: () => void };
}

export const ToastContext = createContext<(t: ToastOptions) => void>(() => {});

// Short, non-blocking feedback after an action ("Lien copié", "Joueur
// supprimé · Annuler"), replacing alert() / confirm(). Rendered by
// <ToastProvider> (components/Toaster.tsx).
export function useToast() {
  return useContext(ToastContext);
}
