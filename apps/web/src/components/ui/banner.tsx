import { SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { AlertIcon } from "./icons";
import { Button } from "./button";

/** Shown above the list when the API is down. role="alert" announces it when it appears. */
export function Banner({
  message = SERVER_DOWN_MESSAGE,
  onRetry,
  retrying = false,
  className,
}: {
  message?: string;
  onRetry?: () => void;
  /** Swaps the Retry button to its Loading state while the retry runs. */
  retrying?: boolean;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-control border border-danger bg-danger-tint py-2 pr-2 pl-4",
        className,
      )}
    >
      <AlertIcon className="shrink-0 text-danger" />
      <p className="min-w-0 flex-1 text-body text-text">{message}</p>
      {onRetry && (
        <Button variant="secondary" loading={retrying} onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
