import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NAME_MAX_LENGTH, SORT_DIRECTIONS, SORT_FIELDS } from "./dto";

// The API repeats the sort lists from packages/shared instead of importing them, so this keeps
// the two copies equal. It reads the source text, because the API does not depend on the package.
const shared = readFileSync(join(__dirname, "../../../../packages/shared/src/product.ts"), "utf8");

function listIn(name: string): string[] {
  const match = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(shared);
  if (!match) throw new Error(`${name} not found in packages/shared`);
  return [...(match[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
}

describe("sort lists", () => {
  it("match packages/shared", () => {
    expect([...SORT_FIELDS]).toEqual(listIn("PRODUCT_SORT_FIELDS"));
    expect([...SORT_DIRECTIONS]).toEqual(listIn("SORT_DIRECTIONS"));
  });
});

describe("name limit", () => {
  it("matches packages/shared", () => {
    expect(shared).toContain(`export const NAME_MAX_LENGTH = ${NAME_MAX_LENGTH};`);
  });
});
