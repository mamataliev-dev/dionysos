-- CreateEnum
CREATE TYPE "movement_type" AS ENUM ('RECEIVE', 'SHIP');

-- CreateTable
CREATE TABLE "products" (
    "id" SERIAL NOT NULL,
    "sku" VARCHAR(20) NOT NULL,
    "name" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "type" "movement_type" NOT NULL,
    "qty" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_movements_history_idx" ON "stock_movements"("product_id", "created_at" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written below: Prisma cannot express these in schema.prisma.

-- SKUs are unique and looked up case-insensitively (`a-100` is `A-100`).
CREATE UNIQUE INDEX "products_sku_lower_key" ON "products" (lower("sku"));

-- Last line of defense: stock can never go negative, even if a query is wrong.
ALTER TABLE "products" ADD CONSTRAINT "products_qty_non_negative" CHECK ("qty" >= 0);

-- Backstop for the format validated in packages/shared: LETTERS-DIGITS, 3-20 characters.
ALTER TABLE "products" ADD CONSTRAINT "products_sku_format" CHECK ("sku" ~ '^[A-Za-z]+-[0-9]+$' AND char_length("sku") >= 3);
ALTER TABLE "products" ADD CONSTRAINT "products_name_not_blank" CHECK ("name" !~ '^\s*$');

ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_balance_after_non_negative" CHECK ("balance_after" >= 0);
