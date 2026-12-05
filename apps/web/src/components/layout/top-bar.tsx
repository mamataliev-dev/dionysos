import { Button } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";

export function TopBar({ onAddProduct }: { onAddProduct?: () => void }) {
  return (
    <header className="sticky top-0 z-10 h-(--size-topbar) border-b border-border bg-bg">
      <div className="mx-auto flex h-full max-w-[1100px] items-center justify-between gap-4 px-4">
        <h1 className="text-title text-text">Stock</h1>
        {onAddProduct && (
          <Button leadingIcon={<PlusIcon />} onClick={onAddProduct}>
            Add product
          </Button>
        )}
      </div>
    </header>
  );
}
