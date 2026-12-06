import { useRef } from "react";
import { CloseIcon, LoaderIcon, SearchIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

export const SEARCH_MAX_LENGTH = 100;

export function SearchBar({
  value,
  onChange,
  loading = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  loading?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form
      role="search"
      onSubmit={(event) => event.preventDefault()}
      className={cn(
        "field-ring flex h-(--size-tap-min) w-full min-w-0 items-center gap-2 rounded-control border border-border-strong bg-bg pl-3",
        className,
      )}
    >
      <SearchIcon className="shrink-0 text-text-muted" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        aria-label="Search by SKU or name"
        placeholder="Search by SKU or name"
        autoComplete="off"
        maxLength={SEARCH_MAX_LENGTH}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 appearance-none bg-transparent text-body text-text outline-none placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {loading && (
        <LoaderIcon
          size={20}
          aria-hidden="true"
          className="shrink-0 animate-spin text-text-muted motion-reduce:animate-none"
        />
      )}
      {value !== "" ? (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="flex size-tap shrink-0 items-center justify-center rounded-control text-text-muted hover:text-text"
        >
          <CloseIcon size={20} aria-hidden="true" />
        </button>
      ) : (
        <span className="w-1 shrink-0" aria-hidden="true" />
      )}
    </form>
  );
}
