import { useCallback, useRef, useState, type ReactNode } from "react";
import { ToastContext, type ShowToast } from "../hooks/useToast";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<ReactNode>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = useCallback<ShowToast>((next, durationMs = 2200) => {
    window.clearTimeout(timer.current);
    setContent(next);
    timer.current = window.setTimeout(() => setContent(null), durationMs);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast" role="status" aria-live="polite">
        {content}
      </div>
    </ToastContext.Provider>
  );
}
