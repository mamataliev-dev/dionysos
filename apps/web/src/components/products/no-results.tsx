import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function NoResults({
  term,
  onClear,
  className,
}: {
  term: string;
  onClear: () => void;
  className?: string;
}) {
  return (
    <section
      className={cn("flex flex-col items-center gap-4 bg-bg px-6 py-8 text-center", className)}
    >
      <h2 className="text-body break-all text-text">{`No products match "${term}"`}</h2>
      <Button variant="link" onClick={onClear}>
        Clear search
      </Button>
    </section>
  );
}
