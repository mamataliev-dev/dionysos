import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  MinLength,
  Min,
  NotContains,
} from "class-validator";
import { PageQueryDto } from "../common/pagination";

// Same rules as packages/shared (sku.ts, qty.ts, text.ts, product.ts name and sort fields); the API enforces them again.
export const SKU_PATTERN = /^[A-Za-z]+-\d+$/;
export const SKU_MIN_LENGTH = 3;
export const SKU_MAX_LENGTH = 20;
export const NAME_MAX_LENGTH = 200;
export const SEARCH_MAX_LENGTH = 100;
export const REASON_MAX_LENGTH = 255;
export const SORT_FIELDS = ["sku", "name", "createdAt", "updatedAt", "qty"] as const;
export const SORT_DIRECTIONS = ["asc", "desc"] as const;
export type SortField = (typeof SORT_FIELDS)[number];
export type SortDirection = (typeof SORT_DIRECTIONS)[number];
export const INT_MAX = 2147483647; // the qty columns are 32-bit integers

/** PostgreSQL cannot store the NUL character in text; without this the query fails with a 500. */
const noNul = (field: string) =>
  NotContains("\0", { message: `${field} must not contain a NUL character` });

const trim = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value);

export class CreateProductDto {
  @ApiProperty({ example: "A-100", description: "LETTERS-DIGITS, 3-20 characters" })
  @IsString()
  @MinLength(SKU_MIN_LENGTH)
  @MaxLength(SKU_MAX_LENGTH)
  @Matches(SKU_PATTERN, { message: "sku must look like A-100: letters, a dash, then digits" })
  sku!: string;

  @ApiProperty({ example: "White mug", maxLength: NAME_MAX_LENGTH })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: "name should not be empty" })
  @MaxLength(NAME_MAX_LENGTH)
  @noNul("name")
  name!: string;

  @ApiPropertyOptional({
    minimum: 0,
    default: 0,
    example: 5,
    description: "Opening stock. Above 0 it is recorded as a RECEIVE movement",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(INT_MAX)
  qty?: number;
}

export class ListProductsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: "Matches SKU or name, ignoring letter case" })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH)
  @noNul("search")
  search?: string;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: "sku" })
  @IsOptional()
  @IsIn(SORT_FIELDS)
  sort?: SortField;

  @ApiPropertyOptional({ enum: SORT_DIRECTIONS, default: "asc" })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS)
  dir?: SortDirection;
}

export class StockOperationDto {
  @ApiProperty({ minimum: 1, example: 5, description: "A whole number greater than 0" })
  @IsInt()
  @Min(1)
  @Max(INT_MAX)
  qty!: number;

  @ApiPropertyOptional({ maxLength: REASON_MAX_LENGTH, example: "damaged in transit" })
  @IsOptional()
  @IsString()
  @MaxLength(REASON_MAX_LENGTH)
  @noNul("reason")
  reason?: string;
}

export class ProductDto {
  @ApiProperty({ example: "A-100" }) sku!: string;
  @ApiProperty({ example: "White mug" }) name!: string;
  @ApiProperty({ example: 12 }) qty!: number;
  @ApiProperty({ example: "2026-12-05T10:00:00.000Z" }) createdAt!: string;
  @ApiProperty({ example: "2026-12-06T09:30:00.000Z" }) updatedAt!: string;
}

export class ProductPageDto {
  @ApiProperty({ type: [ProductDto] }) items!: ProductDto[];
  @ApiProperty() total!: number;
}

export class MovementDto {
  @ApiProperty() id!: number;
  @ApiProperty({ enum: ["RECEIVE", "SHIP"] }) type!: "RECEIVE" | "SHIP";
  @ApiProperty() qty!: number;
  @ApiProperty() balanceAfter!: number;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ example: "2026-12-05T10:00:00.000Z" }) createdAt!: string;
}

export class MovementPageDto {
  @ApiProperty({ type: [MovementDto] }) items!: MovementDto[];
  @ApiProperty() total!: number;
}
