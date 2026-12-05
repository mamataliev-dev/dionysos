import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ProductDto, StockOperationDto } from "../products/dto";
import { StockService } from "./stock.service";

@ApiTags("stock")
@ApiResponse({ status: 400, description: "qty is not a positive integer, or reason is too long" })
@ApiResponse({ status: 404, description: "Unknown SKU" })
@ApiResponse({ status: 503, description: "Database unavailable" })
@Controller("products/:sku")
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Post("receive")
  @HttpCode(200)
  @ApiOperation({ summary: "Add stock and record a RECEIVE movement" })
  @ApiResponse({ status: 200, type: ProductDto, description: "The product with its new balance" })
  receive(@Param("sku") sku: string, @Body() dto: StockOperationDto) {
    return this.stock.receive(sku, dto);
  }

  @Post("ship")
  @HttpCode(200)
  @ApiOperation({ summary: "Write off stock and record a SHIP movement" })
  @ApiResponse({ status: 200, type: ProductDto, description: "The product with its new balance" })
  @ApiResponse({ status: 409, description: "Not enough stock" })
  ship(@Param("sku") sku: string, @Body() dto: StockOperationDto) {
    return this.stock.ship(sku, dto);
  }
}
