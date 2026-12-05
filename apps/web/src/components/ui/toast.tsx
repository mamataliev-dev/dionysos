"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";
import { AlertIcon, CheckIcon } from "./icons";

export const TOAST_DURATION_MS = 4000;
const MAX_VISIBLE_TOASTS = 3;

type ToastKind = "success" | "error";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

export interface ToastApi {
  /** A short confirmation, for example "Received 5 · A-100". */
  success(message: string): void;
  /** The server's message as it is, after the old number is restored. */
  error(message: string): void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}

/** Bottom-center toasts that hide after about 4 seconds. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((current) => {
        const next = [...current, { id, kind, message }];
        for (const dropped of next.slice(0, -MAX_VISIBLE_TOASTS)) {
          const timer = timers.current.get(dropped.id);
          if (timer) clearTimeout(timer);
          timers.current.delete(dropped.id);
        }
        return next.slice(-MAX_VISIBLE_TOASTS);
      });
      timers.current.set(
        id,
        setTimeout(() => dismiss(id), TOAST_DURATION_MS),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => show("success", message),
      error: (message) => show("error", message),
    }),
    [show],
  );

  return (
    <ToastContext value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        {toasts.map((toast) => (
          <ToastView key={toast.id} kind={toast.kind} message={toast.message} />
        ))}
      </div>
    </ToastContext>
  );
}

/** One toast. Success is role="status" (polite), error is role="alert" (assertive). */
export function ToastView({ kind, message }: { kind: ToastKind; message: string }) {
  const isError = kind === "error";
  const Icon = isError ? AlertIcon : CheckIcon;

  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "pointer-events-auto flex min-h-12 w-full max-w-[358px] items-center gap-3 rounded-control px-4 py-3 text-body text-text shadow-overlay",
        isError ? "bg-danger-tint" : "bg-success-tint",
      )}
    >
      <Icon className={cn("shrink-0", isError ? "text-danger" : "text-success")} />
      <p className="min-w-0 flex-1">{message}</p>
    </div>
  );
}
