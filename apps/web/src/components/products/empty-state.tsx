export function EmptyState() {
  return (
    <section className="flex flex-col items-center gap-2 rounded-container bg-bg px-4 py-10 text-center">
      <h2 className="text-body text-text">No products yet</h2>
      <p className="text-small text-text-muted">Add your first product to start tracking stock</p>
    </section>
  );
}
