import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { PageQueryDto } from "../common/pagination";
import {
  CreateProductDto,
  ListProductsQueryDto,
  MovementPageDto,
  ProductDto,
  ProductPageDto,
} from "./dto";
import { ProductsService } from "./products.service";
import { SkuParamPipe } from "./sku-param.pipe";

@ApiTags("products")
@ApiResponse({ status: 503, description: "Database unavailable" })
@Controller("products")
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  @ApiOperation({ summary: "Create a product with balance 0" })
  @ApiResponse({ status: 201, type: ProductDto })
  @ApiResponse({ status: 400, description: "Invalid SKU, name or qty" })
  @ApiResponse({ status: 409, description: "SKU already exists (ignoring letter case)" })
  create(@Body() dto: CreateProductDto) {
    return this.products.create(dto);
  }

  @Get()
  @ApiOperation({ summary: "List products with balances, one page at a time" })
  @ApiResponse({ status: 200, type: ProductPageDto })
  @ApiResponse({ status: 400, description: "Invalid page, pageSize, search, sort or dir" })
  list(@Query() query: ListProductsQueryDto) {
    return this.products.list(query);
  }

  @Get(":sku/history")
  @ApiOperation({ summary: "Stock movements of a product, newest first" })
  @ApiResponse({ status: 200, type: MovementPageDto })
  @ApiResponse({ status: 400, description: "Invalid page, pageSize or SKU" })
  @ApiResponse({ status: 404, description: "Unknown SKU" })
  history(@Param("sku", SkuParamPipe) sku: string, @Query() query: PageQueryDto) {
    return this.products.history(sku, query);
  }
}
