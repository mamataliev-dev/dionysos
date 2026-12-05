/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-explicit-any */
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";

// Augment the `vitest` that this package's tests import. The augmentation shipped
// with @testing-library/jest-dom/vitest can land on a different vitest instance
// under pnpm, which leaves the matchers untyped.
declare module "vitest" {
  interface Assertion<R, T> extends TestingLibraryMatchers<T, R> {}
  interface AsymmetricMatchersContaining extends TestingLibraryMatchers<any, any> {}
}
