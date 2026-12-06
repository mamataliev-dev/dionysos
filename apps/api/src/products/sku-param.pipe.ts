import { BadRequestException, Injectable, type PipeTransform } from "@nestjs/common";

/**
 * Rejects a NUL character in the `:sku` path parameter, which PostgreSQL would answer with an
 * error (a 500). Any other unknown SKU is left to the services, which answer 404.
 */
@Injectable()
export class SkuParamPipe implements PipeTransform<string, string> {
  transform(sku: string): string {
    if (sku.includes("\0")) throw new BadRequestException("sku must not contain a NUL character");
    return sku;
  }
}
