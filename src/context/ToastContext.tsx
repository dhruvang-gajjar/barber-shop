"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { AlertCircle, CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

export type ToastType = "error" | "success" | "warning" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextType {
  showToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType>({
  showToast: () => {},
  dismissToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    ({ type, title, message, duration }: Omit<ToastItem, "id">) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ttl = duration ?? (type === "error" ? 12000 : 5000);

      setToasts((prev) => [...prev.slice(-4), { id, type, title, message, duration: ttl }]);

      if (ttl > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, ttl);
      }
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}

      {/* Global Toast Container */}
      <div
        aria-live="assertive"
        className="fixed top-4 right-4 z-[100] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((toast) => {
          const styleMap: Record<
            ToastType,
            { container: string; iconBg: string; titleColor: string; Icon: React.ElementType }
          > = {
            error: {
              container: "bg-white/95 border-rose-200 shadow-lg shadow-rose-900/10",
              iconBg: "bg-rose-100 text-rose-600",
              titleColor: "text-rose-900",
              Icon: AlertCircle,
            },
            warning: {
              container: "bg-white/95 border-amber-200 shadow-lg shadow-amber-900/10",
              iconBg: "bg-amber-100 text-amber-600",
              titleColor: "text-amber-900",
              Icon: AlertTriangle,
            },
            success: {
              container: "bg-white/95 border-emerald-200 shadow-lg shadow-emerald-900/10",
              iconBg: "bg-emerald-100 text-emerald-600",
              titleColor: "text-emerald-900",
              Icon: CheckCircle2,
            },
            info: {
              container: "bg-white/95 border-slate-200 shadow-lg shadow-slate-900/10",
              iconBg: "bg-slate-100 text-slate-600",
              titleColor: "text-slate-900",
              Icon: Info,
            },
          };

          const s = styleMap[toast.type];
          const IconComponent = s.Icon;

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto backdrop-blur-md border rounded-2xl p-3.5 flex items-start gap-3 transition-all animate-fade-in ${s.container}`}
            >
              <div className={`p-1.5 rounded-xl flex-shrink-0 ${s.iconBg}`}>
                <IconComponent className="w-4 h-4" />
              </div>

              <div className="flex-1 min-w-0">
                <p className={`text-xs font-bold leading-snug ${s.titleColor}`}>
                  {toast.title}
                </p>
                {toast.message && (
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed break-words">
                    {toast.message}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition flex-shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
