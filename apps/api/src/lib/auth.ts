import { createHash, randomBytes } from "node:crypto";
import {
  prisma,
  type Prisma,
  type WorkspaceRole,
} from "@resplayer/database";
import { SignJWT, jwtVerify } from "jose";
import { ApiError } from "./errors";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const JWT_ISSUER = "resplayer-api";
const JWT_AUDIENCE = "resplayer-client";

const ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
};

export interface AuthContext {
  userId: string;
  email: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: "Bearer";
}

function getAccessSecret(): Uint8Array {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_ACCESS_SECRET must be set and at least 32 characters long"
    );
  }
  return new TextEncoder().encode(secret);
}

export function hashRefreshToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function generateOpaqueRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function signAccessToken(user: {
  id: string;
  email: string;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const accessToken = await new SignJWT({
    email: user.email,
    typ: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(getAccessSecret());

  return {
    accessToken,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  };
}

export async function issueTokenPair(
  user: { id: string; email: string },
  deviceName?: string | null,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<TokenPair> {
  const { accessToken, expiresIn } = await signAccessToken(user);
  const refreshToken = generateOpaqueRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      deviceName: deviceName ?? null,
      expiresAt,
    },
  });

  return {
    accessToken,
    refreshToken,
    expiresIn,
    tokenType: "Bearer",
  };
}

export async function revokeAllUserRefreshTokens(
  userId: string
): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  const tokenHash = hashRefreshToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function rotateRefreshToken(
  rawToken: string,
  deviceName?: string | null
): Promise<
  TokenPair & {
    user: {
      id: string;
      email: string;
      displayName: string | null;
      avatarUrl: string | null;
      createdAt: Date;
    };
  }
> {
  const tokenHash = hashRefreshToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          createdAt: true,
        },
      },
    },
  });

  if (!existing) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token");
  }

  if (existing.revokedAt !== null) {
    // Reuse detected: revoke every active refresh token belonging to this user.
    await revokeAllUserRefreshTokens(existing.userId);
    throw new ApiError(
      401,
      "REFRESH_TOKEN_REUSED",
      "Refresh token was already used. All active sessions have been revoked."
    );
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    await prisma.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new ApiError(
      401,
      "REFRESH_TOKEN_EXPIRED",
      "Refresh token has expired"
    );
  }

  const nextRefreshToken = generateOpaqueRefreshToken();
  const nextTokenHash = hashRefreshToken(nextRefreshToken);
  const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  const txResult = await prisma.$transaction(async (tx) => {
    const claimed = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (claimed.count !== 1) {
      return { reused: true as const };
    }

    await tx.refreshToken.create({
      data: {
        userId: existing.userId,
        tokenHash: nextTokenHash,
        deviceName: deviceName ?? existing.deviceName ?? null,
        expiresAt: nextExpiresAt,
      },
    });

    return { reused: false as const };
  });

  if (txResult.reused) {
    await revokeAllUserRefreshTokens(existing.userId);
    throw new ApiError(
      401,
      "REFRESH_TOKEN_REUSED",
      "Refresh token was already used. All active sessions have been revoked."
    );
  }

  const { accessToken, expiresIn } = await signAccessToken({
    id: existing.user.id,
    email: existing.user.email,
  });

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    expiresIn,
    tokenType: "Bearer",
    user: existing.user,
  };
}

export async function requireAuth(request: Request): Promise<AuthContext> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new ApiError(401, "UNAUTHORIZED", "Missing Bearer access token");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new ApiError(401, "UNAUTHORIZED", "Missing Bearer access token");
  }

  let payload: { sub?: unknown; typ?: unknown };
  try {
    const verified = await jwtVerify(token, getAccessSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    payload = verified.payload;
  } catch {
    throw new ApiError(401, "UNAUTHORIZED", "Invalid or expired access token");
  }

  if (payload.typ !== "access" || typeof payload.sub !== "string") {
    throw new ApiError(401, "UNAUTHORIZED", "Invalid access token claims");
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true },
  });

  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "User account no longer exists");
  }

  return {
    userId: user.id,
    email: user.email,
  };
}

export async function assertWorkspaceAccess(
  userId: string,
  workspaceId: string,
  requiredRole: WorkspaceRole = "VIEWER"
) {
  const membership = await prisma.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId,
        userId,
      },
    },
  });

  if (!membership) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You do not have access to this workspace"
    );
  }

  if (ROLE_RANK[membership.role] < ROLE_RANK[requiredRole]) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      `This action requires ${requiredRole} access`
    );
  }

  return membership;
}

export async function getUserWorkspaceMemberships(userId: string) {
  return prisma.workspaceMember.findMany({
    where: { userId },
    include: { workspace: true },
    orderBy: { joinedAt: "asc" },
  });
}

export async function getWritableWorkspaceId(userId: string): Promise<string> {
  const memberships = await prisma.workspaceMember.findMany({
    where: {
      userId,
      role: { in: ["OWNER", "EDITOR"] },
    },
    orderBy: { joinedAt: "asc" },
  });

  const owner = memberships.find((m) => m.role === "OWNER");
  const chosen = owner ?? memberships[0];
  if (!chosen) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "No editable workspace found for this user"
    );
  }
  return chosen.workspaceId;
}

export async function assertOriginAccess(
  userId: string,
  originId: string,
  requiredRole: WorkspaceRole = "VIEWER"
) {
  const origin = await prisma.targetOrigin.findUnique({
    where: { id: originId },
  });
  if (!origin) {
    throw new ApiError(404, "NOT_FOUND", "Target origin not found");
  }
  await assertWorkspaceAccess(userId, origin.workspaceId, requiredRole);
  return origin;
}

export async function assertSessionAccess(
  userId: string,
  sessionId: string,
  requiredRole: WorkspaceRole = "VIEWER"
) {
  const session = await prisma.overrideSession.findUnique({
    where: { id: sessionId },
    include: { origin: true },
  });
  if (!session) {
    throw new ApiError(404, "NOT_FOUND", "Override session not found");
  }
  await assertWorkspaceAccess(
    userId,
    session.origin.workspaceId,
    requiredRole
  );
  return session;
}

export async function assertRuleAccess(
  userId: string,
  ruleId: string,
  requiredRole: WorkspaceRole = "VIEWER"
) {
  const rule = await prisma.overrideRule.findUnique({
    where: { id: ruleId },
    include: {
      session: {
        include: { origin: true },
      },
    },
  });
  if (!rule) {
    throw new ApiError(404, "NOT_FOUND", "Override rule not found");
  }
  await assertWorkspaceAccess(
    userId,
    rule.session.origin.workspaceId,
    requiredRole
  );
  return rule;
}

export function hasRequiredRole(
  actual: WorkspaceRole,
  required: WorkspaceRole
): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}
