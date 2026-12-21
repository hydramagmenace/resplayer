-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('OWNER', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "StorageDriver" AS ENUM ('LOCAL_STORAGE', 'INDEXED_DB', 'SESSION_STORAGE');

-- CreateEnum
CREATE TYPE "MatchType" AS ENUM ('EXACT', 'GLOB', 'REGEX', 'GRAPHQL_OPERATION');

-- CreateEnum
CREATE TYPE "OverrideMode" AS ENUM ('FULL_REPLACE', 'JSON_PATCH', 'DOM_PATCH', 'PASS_THROUGH');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "displayName" TEXT,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "deviceName" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceMember" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL DEFAULT 'OWNER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TargetOrigin" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "label" TEXT,
    "faviconUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TargetOrigin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OverrideSession" (
    "id" TEXT NOT NULL,
    "originId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "livePreviewBypass" BOOLEAN NOT NULL DEFAULT false,
    "storageDriver" "StorageDriver" NOT NULL DEFAULT 'LOCAL_STORAGE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OverrideSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OverrideRule" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "authorId" TEXT,
    "name" TEXT NOT NULL,
    "originalPreview" TEXT,
    "editedPreview" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "mode" "OverrideMode" NOT NULL DEFAULT 'JSON_PATCH',
    "matchType" "MatchType" NOT NULL DEFAULT 'GLOB',
    "urlPattern" TEXT NOT NULL,
    "httpMethod" TEXT NOT NULL DEFAULT 'ANY',
    "graphqlOperation" TEXT,
    "statusCode" INTEGER NOT NULL DEFAULT 200,
    "responseHeaders" JSONB,
    "payload" JSONB,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "domSelector" TEXT,
    "domPatch" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OverrideRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RuleRevision" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "snapshotPayload" JSONB NOT NULL,
    "changeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RuleRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SharedSnapshot" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "shareToken" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "frozenRules" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SharedSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceMember_workspaceId_userId_key" ON "WorkspaceMember"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TargetOrigin_workspaceId_origin_key" ON "TargetOrigin"("workspaceId", "origin");

-- CreateIndex
CREATE INDEX "OverrideSession_originId_isEnabled_idx" ON "OverrideSession"("originId", "isEnabled");

-- CreateIndex
CREATE INDEX "OverrideRule_sessionId_enabled_priority_idx" ON "OverrideRule"("sessionId", "enabled", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "RuleRevision_ruleId_versionNumber_key" ON "RuleRevision"("ruleId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SharedSnapshot_shareToken_key" ON "SharedSnapshot"("shareToken");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceMember" ADD CONSTRAINT "WorkspaceMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceMember" ADD CONSTRAINT "WorkspaceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TargetOrigin" ADD CONSTRAINT "TargetOrigin_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OverrideSession" ADD CONSTRAINT "OverrideSession_originId_fkey" FOREIGN KEY ("originId") REFERENCES "TargetOrigin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OverrideRule" ADD CONSTRAINT "OverrideRule_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "OverrideSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OverrideRule" ADD CONSTRAINT "OverrideRule_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RuleRevision" ADD CONSTRAINT "RuleRevision_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "OverrideRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SharedSnapshot" ADD CONSTRAINT "SharedSnapshot_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "OverrideSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
