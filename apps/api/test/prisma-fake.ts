import { Prisma } from "../src/generated/prisma/client";
import type { PrismaService } from "../src/prisma/prisma.service";

/** A fake PrismaService for service unit tests. Transactions run their callback with the fake as `tx`. */
export const createPrismaFake = () => {
  type Mocks<K extends string> = Record<K, jest.Mock>;
  const fake: {
    product: Mocks<"create" | "findMany" | "findFirst" | "count" | "update" | "updateMany">;
    stockMovement: Mocks<"create" | "findMany" | "count">;
    $transaction: jest.Mock;
    guard: <T>(work: () => Promise<T>) => Promise<T>;
  } = {
    product: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    stockMovement: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(async (arg: unknown) =>
      typeof arg === "function" ? arg(fake) : Promise.all(arg as Promise<unknown>[]),
    ),
    guard: <T>(work: () => Promise<T>) => work(),
  };
  return { fake, prisma: fake as unknown as PrismaService };
};

/** A Prisma error shaped like the ones the pg driver adapter produces. */
export const prismaError = (code: string, cause: object = {}) =>
  new Prisma.PrismaClientKnownRequestError("boom", {
    code,
    clientVersion: "test",
    meta: { driverAdapterError: { cause } },
  });
