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

interface Timer {
  /** null while the toast is paused under the pointer. */
  handle: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  remaining: number;
}

/**
 * Bottom-center toasts that hide after about 4 seconds. The timer pauses while the pointer is
 * over a toast, so there is time to read it.
 *
 * The messages go into two live regions that are always in the page: a polite one for successes
 * and an assertive one for errors. A region that already exists is announced reliably, and
 * Radix leaves `aria-live` elements visible to assistive tech while a dialog is open, so an
 * error raised from a dialog is still read out.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, Timer>());

  const clearTimer = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer?.handle) clearTimeout(timer.handle);
    timers.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setToasts((current) => current.filter((toast) => toast.id !== id));
    },
    [clearTimer],
  );

  const startTimer = useCallback(
    (id: number, ms: number) => {
      timers.current.set(id, {
        handle: setTimeout(() => dismiss(id), ms),
        startedAt: Date.now(),
        remaining: ms,
      });
    },
    [dismiss],
  );

  const pause = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (!timer?.handle) return;
    clearTimeout(timer.handle);
    timers.current.set(id, {
      handle: null,
      startedAt: timer.startedAt,
      remaining: Math.max(0, timer.remaining - (Date.now() - timer.startedAt)),
    });
  }, []);

  const resume = useCallback(
    (id: number) => {
      const timer = timers.current.get(id);
      if (timer && !timer.handle) startTimer(id, timer.remaining);
    },
    [startTimer],
  );

  const show = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((current) => {
        const next = [...current, { id, kind, message }];
        for (const dropped of next.slice(0, -MAX_VISIBLE_TOASTS)) clearTimer(dropped.id);
        return next.slice(-MAX_VISIBLE_TOASTS);
      });
      startTimer(id, TOAST_DURATION_MS);
    },
    [clearTimer, startTimer],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => timer.handle && clearTimeout(timer.handle));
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

  const region = (kind: ToastKind) =>
    toasts
      .filter((toast) => toast.kind === kind)
      .map((toast) => (
        <ToastView
          key={toast.id}
          kind={toast.kind}
          message={toast.message}
          live={false}
          onPause={() => pause(toast.id)}
          onResume={() => resume(toast.id)}
        />
      ));

  return (
    <ToastContext value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="false"
          className="flex w-full flex-col items-center gap-2"
        >
          {region("success")}
        </div>
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="false"
          className="flex w-full flex-col items-center gap-2"
        >
          {region("error")}
        </div>
      </div>
    </ToastContext>
  );
}

/**
 * One toast. On its own it is a live message: success is role="status" (polite), error is
 * role="alert" (assertive). The provider shows toasts inside its own live regions and passes
 * `live={false}` so a message is not announced twice.
 */
export function ToastView({
  kind,
  message,
  live = true,
  onPause,
  onResume,
}: {
  kind: ToastKind;
  message: string;
  live?: boolean;
  /** Called while the pointer is over the toast or it has keyboard focus. */
  onPause?: () => void;
  onResume?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pointerOver = useRef(false);
  const focused = useRef(false);
  const update = (next: () => void) => {
    next();
    (pointerOver.current || focused.current ? onPause : onResume)?.();
  };

  // A toast that appears under a stationary pointer gets no pointerenter.
  useEffect(() => {
    if (ref.current?.matches(":hover")) update(() => (pointerOver.current = true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  const isError = kind === "error";
  const Icon = isError ? AlertIcon : CheckIcon;

  return (
    <div
      ref={ref}
      role={live ? (isError ? "alert" : "status") : undefined}
      // Focusable so keyboard and magnifier users can pause it too (WCAG 2.2.1).
      tabIndex={0}
      onPointerEnter={() => update(() => (pointerOver.current = true))}
      onPointerLeave={() => update(() => (pointerOver.current = false))}
      onFocus={() => update(() => (focused.current = true))}
      onBlur={() => update(() => (focused.current = false))}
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
