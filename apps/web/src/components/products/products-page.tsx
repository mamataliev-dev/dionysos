"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PlusIcon } from "@/components/ui/icons";
import { TopBar } from "@/components/layout/top-bar";
import { Banner } from "@/components/ui/banner";
import { errorMessage, isServerDown, SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { useProducts } from "@/lib/api/use-products";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { PAGE_SIZE, useIsDesktop } from "@/lib/use-page-size";
import { AddProductDialog } from "./add-product-dialog";
import { HistoryDialog, type HistoryTarget } from "./history-dialog";
import { EmptyState } from "./empty-state";
import { ListSkeleton } from "./list-skeleton";
import { NoResults } from "./no-results";
import { Pagination } from "./pagination";
import { ProductList } from "./product-list";
import { DEFAULT_SORT, nextSort, type ProductSort } from "./product-sort";
import { SearchBar } from "./search-bar";
import { SortControl } from "./sort-control";
import { StockDialog, type StockTarget } from "./stock-dialog";

const SKELETON_BEFORE_VIEWPORT = 4;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_PARAM = "q";

export function ProductsPage() {
  const isDesktop = useIsDesktop();
  const pageSize = isDesktop === null ? null : isDesktop ? PAGE_SIZE.desktop : PAGE_SIZE.phone;
  const layout = isDesktop ? "table" : "cards";
  const [addOpen, setAddOpen] = useState(false);
  // The product picked for Receive or Write off, with its balance when it was picked.
  const [stockTarget, setStockTarget] = useState<(StockTarget & { qty: number }) | null>(null);

  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null);

  const searchParams = useSearchParams();
  // `input` is what the field shows. `term` follows it after a pause (at once when the field is
  // empty, so Clear never leaves a stale search on screen), and is what the list and the URL use.
  const urlTerm = searchParams?.get(SEARCH_PARAM) ?? "";
  const [input, setInput] = useState(urlTerm);
  const debounced = useDebouncedValue(input, SEARCH_DEBOUNCE_MS).trim();
  const term = input.trim() === "" ? "" : debounced;

  // Back/Forward or a link with another `q` moves the field. Our own URL writes carry the current
  // `term`, so they are ignored and typing never fights the URL.
  const [seenUrlTerm, setSeenUrlTerm] = useState(urlTerm);
  if (urlTerm !== seenUrlTerm) {
    setSeenUrlTerm(urlTerm);
    if (urlTerm !== term) setInput(urlTerm);
  }

  // Kept here only, not in the URL. Changing it goes back to the first page.
  const [sort, setSort] = useState<ProductSort>(DEFAULT_SORT);
  const changeSort = (next: ProductSort) => {
    setSort(next);
    setView((current) => ({ ...current, page: 1 }));
  };

  const [view, setView] = useState<{ page: number; size: number | null; term: string }>({
    page: 1,
    size: null,
    term,
  });
  if (view.term !== term) {
    setView({ page: 1, size: view.size, term });
  } else if (pageSize !== null && view.size !== pageSize) {
    const firstIndex = view.size === null ? 0 : (view.page - 1) * view.size;
    setView({ page: Math.floor(firstIndex / pageSize) + 1, size: pageSize, term });
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    if (term) url.searchParams.set(SEARCH_PARAM, term);
    else url.searchParams.delete(SEARCH_PARAM);
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [term]);

  const query = useProducts(view.page, pageSize, term, sort.sort, sort.dir);
  const { data, error, isError, isFetching, refetch } = query;

  if (
    data &&
    !query.isPlaceholderData &&
    pageSize !== null &&
    data.items.length === 0 &&
    data.total > 0 &&
    view.page > 1
  ) {
    const lastPage = Math.ceil(data.total / pageSize);
    if (lastPage < view.page) setView({ page: lastPage, size: pageSize, term });
  }

  // The page the rows on screen belong to: it lags behind `view.page` while the next page loads.
  const [shownPage, setShownPage] = useState(view.page);
  if (data && !query.isPlaceholderData && shownPage !== view.page) setShownPage(view.page);

  // The sort the rows on screen are in: it lags behind `sort` while the new order loads.
  const [shownSort, setShownSort] = useState(sort);
  if (data && !query.isPlaceholderData && shownSort !== sort) setShownSort(sort);

  const pageCount = data && pageSize !== null ? Math.ceil(data.total / pageSize) : 0;

  const banner = isError ? (
    <Banner
      message={isServerDown(error) ? SERVER_DOWN_MESSAGE : errorMessage(error)}
      onRetry={() => void refetch()}
      retrying={isFetching}
    />
  ) : null;

  const mainRef = useRef<HTMLElement>(null);
  const stale = query.isPlaceholderData;
  const emptyCatalog = Boolean(data) && !stale && data?.total === 0 && term === "";
  const showSearch = (Boolean(data) && !emptyCatalog) || input !== "";

  // Said aloud after a search settles, because the list changes without any focus move.
  const resultsAnnouncement =
    data && !stale && term !== ""
      ? data.total === 0
        ? `No products match "${term}"`
        : `${data.total} ${data.total === 1 ? "product" : "products"} found for "${term}"`
      : "";

  let content;
  if (!data) {
    content = banner ?? (
      <ListSkeleton layout={layout} count={pageSize ?? SKELETON_BEFORE_VIEWPORT} />
    );
  } else if (emptyCatalog) {
    content = (
      <>
        {banner}
        <EmptyState />
      </>
    );
  } else if (data.total === 0 && stale) {
    content = <ListSkeleton layout={layout} count={pageSize ?? SKELETON_BEFORE_VIEWPORT} />;
  } else if (data.total === 0) {
    const noResults = (
      <NoResults
        term={term}
        onClear={() => setInput("")}
        className={layout === "table" ? undefined : "rounded-container"}
      />
    );
    content = (
      <>
        {banner && <div className="mb-4">{banner}</div>}
        {layout === "table" ? (
          <ProductList items={[]} layout="table" empty={noResults} />
        ) : (
          noResults
        )}
      </>
    );
  } else {
    content = (
      <>
        {banner && <div className="mb-4">{banner}</div>}
        {/* The date columns are hidden below lg, so the select takes over there. */}
        <SortControl value={sort} onChange={changeSort} className="mb-3 lg:hidden" />
        <div aria-busy={stale}>
          <ProductList
            items={data.items}
            layout={layout}
            sort={shownSort}
            onSort={(field) => changeSort(nextSort(sort, field))}
            onAction={(product, kind) =>
              setStockTarget({ sku: product.sku, name: product.name, kind, qty: product.qty })
            }
            onHistory={(product) => setHistoryTarget({ sku: product.sku, name: product.name })}
          />
        </div>
        <Pagination
          page={view.page}
          pageCount={pageCount}
          alwaysVisible
          range={{
            from: (shownPage - 1) * (pageSize ?? 0) + 1,
            to: (shownPage - 1) * (pageSize ?? 0) + data.items.length,
            total: data.total,
          }}
          onPageChange={(page) => setView((current) => ({ ...current, page }))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      <TopBar />
      <AddProductDialog open={addOpen} onOpenChange={setAddOpen} />
      {stockTarget && (
        <StockDialog
          key={`${stockTarget.kind}:${stockTarget.sku}`}
          target={stockTarget}
          // The balance the list shows now. If the product left the page, the balance when picked.
          stock={data?.items.find((item) => item.sku === stockTarget.sku)?.qty ?? stockTarget.qty}
          onClose={() => setStockTarget(null)}
          fallbackFocusRef={mainRef}
        />
      )}
      {historyTarget && (
        <HistoryDialog
          key={historyTarget.sku}
          target={historyTarget}
          stock={data?.items.find((item) => item.sku === historyTarget.sku)?.qty}
          onClose={() => setHistoryTarget(null)}
          fallbackFocusRef={mainRef}
        />
      )}
      <div className="sticky top-(--size-topbar) z-10 bg-bg md:static md:bg-transparent">
        <div className="mx-auto flex w-full max-w-[1100px] items-center gap-3 px-4 py-3 md:pt-8 md:pb-0">
          {showSearch && (
            <SearchBar
              value={input}
              onChange={setInput}
              loading={stale}
              className="md:w-(--size-search-width)"
            />
          )}
          <Button
            leadingIcon={<PlusIcon />}
            onClick={() => setAddOpen(true)}
            className="ml-auto max-md:px-0"
          >
            <span className="max-md:sr-only">Add product</span>
          </Button>
        </div>
      </div>
      {/* Always in the page, so a change in its text is announced. */}
      <p role="status" aria-label="Search results" className="sr-only">
        {resultsAnnouncement}
      </p>
      <main ref={mainRef} tabIndex={-1} className="mx-auto w-full max-w-[1100px] px-4 py-4 md:py-6">
        {content}
      </main>
    </div>
  );
}
