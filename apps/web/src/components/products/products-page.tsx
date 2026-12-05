"use client";

import { useState } from "react";
import { TopBar } from "@/components/layout/top-bar";
import { Banner } from "@/components/ui/banner";
import { errorMessage, isServerDown, SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { useProducts } from "@/lib/api/use-products";
import { PAGE_SIZE, useIsDesktop } from "@/lib/use-page-size";
import { EmptyState } from "./empty-state";
import { ListSkeleton } from "./list-skeleton";
import { Pagination } from "./pagination";
import { ProductList } from "./product-list";

const SKELETON_BEFORE_VIEWPORT = 4;

export function ProductsPage() {
  const isDesktop = useIsDesktop();
  const pageSize = isDesktop === null ? null : isDesktop ? PAGE_SIZE.desktop : PAGE_SIZE.phone;
  const layout = isDesktop ? "table" : "cards";

  const [view, setView] = useState<{ page: number; size: number | null }>({
    page: 1,
    size: null,
  });
  if (pageSize !== null && view.size !== pageSize) {
    const firstIndex = view.size === null ? 0 : (view.page - 1) * view.size;
    setView({ page: Math.floor(firstIndex / pageSize) + 1, size: pageSize });
  }

  const query = useProducts(view.page, pageSize);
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
    if (lastPage < view.page) setView({ page: lastPage, size: pageSize });
  }

  const pageCount = data && pageSize !== null ? Math.ceil(data.total / pageSize) : 0;

  const banner = isError ? (
    <Banner
      message={isServerDown(error) ? SERVER_DOWN_MESSAGE : errorMessage(error)}
      onRetry={() => void refetch()}
      retrying={isFetching}
    />
  ) : null;

  let content;
  if (!data) {
    content = banner ?? (
      <ListSkeleton layout={layout} count={pageSize ?? SKELETON_BEFORE_VIEWPORT} />
    );
  } else if (data.total === 0) {
    content = (
      <>
        {banner}
        <EmptyState />
      </>
    );
  } else {
    content = (
      <>
        {banner && <div className="mb-4">{banner}</div>}
        <ProductList items={data.items} layout={layout} />
        <Pagination
          page={view.page}
          pageCount={pageCount}
          onPageChange={(page) => setView((current) => ({ ...current, page }))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      <TopBar />
      <main className="mx-auto w-full max-w-[1100px] px-4 py-4 md:py-6">{content}</main>
    </div>
  );
}
