import { prisma, type WorkspaceRole } from "@resplayer/database";
import { syncDeltaRequestSchema, type SyncConflict } from "@resplayer/shared";
import { NextResponse } from "next/server";
import {
  getUserWorkspaceMemberships,
  hasRequiredRole,
  requireAuth,
} from "@/lib/auth";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";
import {
  createRuleSnapshotPayload,
  toNullableJsonInput,
  toPlainRecord,
} from "@/lib/serializers";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, syncDeltaRequestSchema);

    let since: Date | null = null;
    if (input.cursor) {
      const parsedMs = Date.parse(input.cursor);
      if (Number.isNaN(parsedMs)) {
        throw new ApiError(
          400,
          "INVALID_CURSOR",
          "Sync cursor must be a valid ISO timestamp"
        );
      }
      since = new Date(parsedMs);
    }

    const memberships = await getUserWorkspaceMemberships(auth.userId);
    const roleByWorkspace = new Map<string, WorkspaceRole>(
      memberships.map((m) => [m.workspaceId, m.role])
    );
    const workspaceIds = memberships.map((m) => m.workspaceId);

    const assertCanWriteWorkspace = (workspaceId: string) => {
      const role = roleByWorkspace.get(workspaceId);
      if (!role || !hasRequiredRole(role, "EDITOR")) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "You do not have write access to this workspace"
        );
      }
    };

    const appliedSessions: Array<Record<string, unknown>> = [];
    const appliedRules: Array<Record<string, unknown>> = [];
    const conflicts: SyncConflict[] = [];
    const conflictSessionsById = new Map<string, Record<string, unknown>>();
    const conflictRulesById = new Map<string, Record<string, unknown>>();

    // Process session changes first so newly created sessions can receive rules in the same batch.
    for (const change of input.sessions ?? []) {
      if (change.id) {
        const existing = await prisma.overrideSession.findUnique({
          where: { id: change.id },
          include: { origin: true },
        });

        if (existing) {
          assertCanWriteWorkspace(existing.origin.workspaceId);
          const { origin: _origin, ...existingRecord } = existing;
          void _origin;

          if (existing.version !== change.version) {
            const serverRecord = toPlainRecord(existingRecord);
            conflicts.push({
              entity: "session",
              id: existing.id,
              clientVersion: change.version,
              serverVersion: existing.version,
              serverRecord,
            });
            conflictSessionsById.set(existing.id, serverRecord);
            continue;
          }

          if (change.deleted) {
            const deleted = await prisma.overrideSession.deleteMany({
              where: { id: existing.id, version: change.version },
            });
            if (deleted.count !== 1) {
              const latest = await prisma.overrideSession.findUnique({
                where: { id: existing.id },
              });
              if (latest) {
                const serverRecord = toPlainRecord(latest);
                conflicts.push({
                  entity: "session",
                  id: existing.id,
                  clientVersion: change.version,
                  serverVersion: latest.version,
                  serverRecord,
                });
                conflictSessionsById.set(existing.id, serverRecord);
              }
              continue;
            }
            appliedSessions.push({
              ...toPlainRecord(existingRecord),
              deleted: true,
            });
            continue;
          }

          const updatedCount = await prisma.overrideSession.updateMany({
            where: { id: existing.id, version: change.version },
            data: {
              name: change.name,
              description: change.description ?? null,
              isEnabled: change.isEnabled,
              livePreviewBypass: change.livePreviewBypass,
              storageDriver: change.storageDriver,
              version: existing.version + 1,
            },
          });

          if (updatedCount.count !== 1) {
            const latest = await prisma.overrideSession.findUnique({
              where: { id: existing.id },
            });
            if (latest) {
              const serverRecord = toPlainRecord(latest);
              conflicts.push({
                entity: "session",
                id: existing.id,
                clientVersion: change.version,
                serverVersion: latest.version,
                serverRecord,
              });
              conflictSessionsById.set(existing.id, serverRecord);
            }
            continue;
          }

          const updated = await prisma.overrideSession.findUniqueOrThrow({
            where: { id: existing.id },
          });
          appliedSessions.push(toPlainRecord(updated));
          continue;
        }
      }

      if (change.deleted) {
        continue;
      }

      const origin = await prisma.targetOrigin.findUnique({
        where: { id: change.originId },
      });
      if (!origin) {
        throw new ApiError(404, "NOT_FOUND", "Target origin not found");
      }
      assertCanWriteWorkspace(origin.workspaceId);

      const created = await prisma.overrideSession.create({
        data: {
          ...(change.id ? { id: change.id } : {}),
          originId: change.originId,
          name: change.name,
          description: change.description ?? null,
          isEnabled: change.isEnabled,
          livePreviewBypass: change.livePreviewBypass,
          storageDriver: change.storageDriver,
          version: 1,
        },
      });
      appliedSessions.push(toPlainRecord(created));
    }

    // Process rule changes with secret redaction and Revision creation.
    for (const change of input.rules ?? []) {
      if (change.id) {
        const existing = await prisma.overrideRule.findUnique({
          where: { id: change.id },
          include: {
            session: {
              include: { origin: true },
            },
          },
        });

        if (existing) {
          assertCanWriteWorkspace(existing.session.origin.workspaceId);
          const { session: _session, ...existingRecord } = existing;
          void _session;

          if (existing.version !== change.version) {
            const serverRecord = toPlainRecord(existingRecord);
            conflicts.push({
              entity: "rule",
              id: existing.id,
              clientVersion: change.version,
              serverVersion: existing.version,
              serverRecord,
            });
            conflictRulesById.set(existing.id, serverRecord);
            continue;
          }

          if (change.deleted) {
            const deleted = await prisma.overrideRule.deleteMany({
              where: { id: existing.id, version: change.version },
            });
            if (deleted.count !== 1) {
              const latest = await prisma.overrideRule.findUnique({
                where: { id: existing.id },
              });
              if (latest) {
                const serverRecord = toPlainRecord(latest);
                conflicts.push({
                  entity: "rule",
                  id: existing.id,
                  clientVersion: change.version,
                  serverVersion: latest.version,
                  serverRecord,
                });
                conflictRulesById.set(existing.id, serverRecord);
              }
              continue;
            }
            appliedRules.push({
              ...toPlainRecord(existingRecord),
              deleted: true,
            });
            continue;
          }

          const responseHeaders = toNullableJsonInput(change.responseHeaders);
          const payload = toNullableJsonInput(change.payload);
          const domPatch = toNullableJsonInput(change.domPatch);

          const txResult = await prisma.$transaction(async (tx) => {
            const updatedCount = await tx.overrideRule.updateMany({
              where: { id: existing.id, version: change.version },
              data: {
                name: change.name,
                originalPreview: change.originalPreview ?? null,
                editedPreview: change.editedPreview ?? null,
                enabled: change.enabled,
                priority: change.priority,
                mode: change.mode,
                matchType: change.matchType,
                urlPattern: change.urlPattern,
                httpMethod: change.httpMethod,
                graphqlOperation: change.graphqlOperation ?? null,
                statusCode: change.statusCode,
                ...(responseHeaders !== undefined ? { responseHeaders } : {}),
                ...(payload !== undefined ? { payload } : {}),
                latencyMs: change.latencyMs ?? 0,
                domSelector: change.domSelector ?? null,
                ...(domPatch !== undefined ? { domPatch } : {}),
                version: existing.version + 1,
              },
            });

            if (updatedCount.count !== 1) {
              return null;
            }

            const updatedRule = await tx.overrideRule.findUniqueOrThrow({
              where: { id: existing.id },
            });

            await tx.ruleRevision.create({
              data: {
                ruleId: updatedRule.id,
                versionNumber: updatedRule.version,
                snapshotPayload: createRuleSnapshotPayload(updatedRule),
                changeNote: `Synced v${updatedRule.version}`,
              },
            });

            await tx.overrideSession.update({
              where: { id: updatedRule.sessionId },
              data: { updatedAt: new Date() },
            });

            return updatedRule;
          });

          if (!txResult) {
            const latest = await prisma.overrideRule.findUnique({
              where: { id: existing.id },
            });
            if (latest) {
              const serverRecord = toPlainRecord(latest);
              conflicts.push({
                entity: "rule",
                id: existing.id,
                clientVersion: change.version,
                serverVersion: latest.version,
                serverRecord,
              });
              conflictRulesById.set(existing.id, serverRecord);
            }
            continue;
          }

          appliedRules.push(toPlainRecord(txResult));
          continue;
        }
      }

      if (change.deleted) {
        continue;
      }

      const session = await prisma.overrideSession.findUnique({
        where: { id: change.sessionId },
        include: { origin: true },
      });
      if (!session) {
        throw new ApiError(404, "NOT_FOUND", "Override session not found");
      }
      assertCanWriteWorkspace(session.origin.workspaceId);

      const responseHeaders = toNullableJsonInput(change.responseHeaders);
      const payload = toNullableJsonInput(change.payload);
      const domPatch = toNullableJsonInput(change.domPatch);

      const createdRule = await prisma.$transaction(async (tx) => {
        const rule = await tx.overrideRule.create({
          data: {
            ...(change.id ? { id: change.id } : {}),
            sessionId: change.sessionId,
            authorId: auth.userId,
            name: change.name,
            originalPreview: change.originalPreview ?? null,
            editedPreview: change.editedPreview ?? null,
            enabled: change.enabled,
            priority: change.priority,
            mode: change.mode,
            matchType: change.matchType,
            urlPattern: change.urlPattern,
            httpMethod: change.httpMethod,
            graphqlOperation: change.graphqlOperation ?? null,
            statusCode: change.statusCode,
            ...(responseHeaders !== undefined ? { responseHeaders } : {}),
            ...(payload !== undefined ? { payload } : {}),
            latencyMs: change.latencyMs ?? 0,
            domSelector: change.domSelector ?? null,
            ...(domPatch !== undefined ? { domPatch } : {}),
            version: 1,
          },
        });

        await tx.ruleRevision.create({
          data: {
            ruleId: rule.id,
            versionNumber: 1,
            snapshotPayload: createRuleSnapshotPayload(rule),
            changeNote: "Initial synced version",
          },
        });

        await tx.overrideSession.update({
          where: { id: rule.sessionId },
          data: { updatedAt: new Date() },
        });

        return rule;
      });

      appliedRules.push(toPlainRecord(createdRule));
    }

    const cursor = new Date().toISOString();

    const [rawServerSessions, rawServerRules] = await Promise.all([
      workspaceIds.length > 0
        ? prisma.overrideSession.findMany({
            where: {
              origin: { workspaceId: { in: workspaceIds } },
              ...(since ? { updatedAt: { gt: since } } : {}),
            },
            orderBy: { updatedAt: "asc" },
          })
        : Promise.resolve([]),
      workspaceIds.length > 0
        ? prisma.overrideRule.findMany({
            where: {
              session: { origin: { workspaceId: { in: workspaceIds } } },
              ...(since ? { updatedAt: { gt: since } } : {}),
            },
            orderBy: { updatedAt: "asc" },
          })
        : Promise.resolve([]),
    ]);

    const serverSessionMap = new Map<string, Record<string, unknown>>();
    for (const row of rawServerSessions) {
      serverSessionMap.set(row.id, toPlainRecord(row));
    }
    for (const [id, rec] of conflictSessionsById.entries()) {
      serverSessionMap.set(id, rec);
    }

    const serverRuleMap = new Map<string, Record<string, unknown>>();
    for (const row of rawServerRules) {
      serverRuleMap.set(row.id, toPlainRecord(row));
    }
    for (const [id, rec] of conflictRulesById.entries()) {
      serverRuleMap.set(id, rec);
    }

    const serverSessions = Array.from(serverSessionMap.values());
    const serverRules = Array.from(serverRuleMap.values());

    if (conflicts.length > 0) {
      return NextResponse.json(
        {
          error: {
            code: "SYNC_CONFLICT",
            message: "One or more records have newer server versions.",
            details: { conflicts },
          },
          cursor,
          appliedSessions,
          appliedRules,
          serverSessions,
          serverRules,
          conflicts,
          serverState: {
            sessions: serverSessions,
            rules: serverRules,
          },
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      cursor,
      appliedSessions,
      appliedRules,
      serverSessions,
      serverRules,
      conflicts: [],
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
