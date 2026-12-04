import { createContext, useContext, type ReactNode } from "react";

export type ShowToast = (content: ReactNode, durationMs?: number) => void;

export const ToastContext = createContext<ShowToast | null>(null);

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used inside <ToastProvider>");
  return show;
}
