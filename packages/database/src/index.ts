import {
  MatchType,
  OverrideMode,
  Prisma,
  PrismaClient,
  StorageDriver,
  WorkspaceRole,
} from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __resplayerPrisma?: PrismaClient;
};

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: { url: databaseUrl },
          },
        }
      : undefined
  );
}

export const prisma: PrismaClient =
  globalForPrisma.__resplayerPrisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__resplayerPrisma = prisma;
}

export {
  MatchType,
  OverrideMode,
  Prisma,
  PrismaClient,
  StorageDriver,
  WorkspaceRole,
};

export type * from "@prisma/client";
