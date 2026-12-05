import { Suspense } from "react";
import { ProductsPage } from "@/components/products/products-page";

export default function Page() {
  return (
    <Suspense>
      <ProductsPage />
    </Suspense>
  );
}
