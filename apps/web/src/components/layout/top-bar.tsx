export function TopBar() {
  return (
    <header className="sticky top-0 z-10 h-(--size-topbar) border-b border-border bg-bg">
      <div className="mx-auto flex h-full max-w-[1100px] items-center px-4">
        <h1 className="text-title text-text">Stock</h1>
      </div>
    </header>
  );
}
