import { mockDeep, mockReset, type DeepMockProxy } from 'vitest-mock-extended';
import type { PrismaClient } from '@prisma/client';

export const prismaMock = mockDeep<PrismaClient>();

export function resetPrismaMock(): DeepMockProxy<PrismaClient> {
  mockReset(prismaMock);
  // $transaction(fn) تنفّذ على نفس الـ mock
  prismaMock.$transaction.mockImplementation(((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: PrismaClient) => unknown)(prismaMock)
      : Promise.all(arg as Promise<unknown>[])) as never);
  return prismaMock;
}
