import { z } from "zod";

export const workspaceRoleSchema = z.enum(["OWNER", "EDITOR", "VIEWER"]);
export const storageDriverSchema = z.enum(["LOCAL_STORAGE", "INDEXED_DB", "SESSION_STORAGE"]);
export const matchTypeSchema = z.enum(["EXACT", "GLOB", "REGEX", "GRAPHQL_OPERATION"]);
export const overrideModeSchema = z.enum(["FULL_REPLACE", "JSON_PATCH", "DOM_PATCH", "PASS_THROUGH"]);

export const httpMethodSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (val) => ["ANY", "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(val),
    "Unsupported HTTP method"
  );

// Auth
export const registerSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
  deviceName: z.string().trim().max(120).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(16),
});

// Origins
export const createOriginSchema = z.object({
  origin: z
    .string()
    .trim()
    .url("Must be a valid origin URL")
    .transform((value) => new URL(value).origin),
  label: z.string().trim().min(1).max(120).optional(),
  faviconUrl: z.string().trim().url().max(2048).optional().nullable(),
});

export const updateOriginSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
  faviconUrl: z.string().trim().url().max(2048).optional().nullable(),
});

// Patch configs
export const domPatchConfigSchema = z.object({
  selector: z.string().trim().min(1).max(512),
  action: z.enum(["replaceText", "setText", "hide", "show", "setAttribute"]),
  text: z.string().max(10000).optional(),
  originalText: z.string().max(10000).optional(),
  attribute: z.string().trim().min(1).max(100).optional(),
  attributeValue: z.string().max(4000).optional(),
  matchAll: z.boolean().optional(),
  matchOriginalText: z.boolean().optional(),
  pagePath: z.string().max(1024).optional(),
  fallbackTextAnchor: z.boolean().optional(),
});

export const jsonPathEditSchema = z.object({
  path: z.string().trim().min(1).max(512),
  value: z.unknown(),
  originalPreview: z.string().max(500).optional(),
  editedPreview: z.string().max(500).optional(),
  domSelector: z.string().trim().max(512).optional(),
});

export const jsonPathPatchEnvelopeSchema = z.object({
  __resplayerPatch: z.literal("paths"),
  edits: z.array(jsonPathEditSchema).min(1).max(500),
});

// Sessions
export const createSessionSchema = z.object({
  originId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  isEnabled: z.boolean().optional().default(true),
  livePreviewBypass: z.boolean().optional().default(false),
  storageDriver: storageDriverSchema.optional().default("LOCAL_STORAGE"),
});

export const updateSessionSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  isEnabled: z.boolean().optional(),
  livePreviewBypass: z.boolean().optional(),
  storageDriver: storageDriverSchema.optional(),
  expectedVersion: z.number().int().positive().optional(),
});

// Rules
export const createRuleSchema = z.object({
  name: z.string().trim().min(1).max(160),
  originalPreview: z.string().max(500).optional().nullable(),
  editedPreview: z.string().max(500).optional().nullable(),
  enabled: z.boolean().optional().default(true),
  priority: z.number().int().min(0).max(10000).optional().default(100),
  mode: overrideModeSchema.optional().default("JSON_PATCH"),
  matchType: matchTypeSchema.optional().default("GLOB"),
  urlPattern: z.string().trim().min(1).max(1024),
  httpMethod: httpMethodSchema.optional().default("ANY"),
  graphqlOperation: z.string().trim().max(160).optional().nullable(),
  statusCode: z.number().int().min(100).max(599).optional().default(200),
  responseHeaders: z.record(z.string(), z.string()).optional().nullable(),
  payload: z.unknown().optional(),
  latencyMs: z.number().int().min(0).max(30000).optional().default(0),
  domSelector: z.string().trim().max(512).optional().nullable(),
  domPatch: domPatchConfigSchema.optional().nullable(),
  changeNote: z.string().trim().max(300).optional(),
});

export const updateRuleSchema = createRuleSchema.partial().extend({
  expectedVersion: z.number().int().positive().optional(),
});

export const serializedOverrideRuleSchema = z.object({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  name: z.string().min(1).max(160),
  originalPreview: z.string().max(500).optional().nullable(),
  editedPreview: z.string().max(500).optional().nullable(),
  enabled: z.boolean(),
  priority: z.number().int().min(0).max(10000),
  mode: overrideModeSchema,
  matchType: matchTypeSchema,
  urlPattern: z.string().min(1).max(1024),
  httpMethod: httpMethodSchema,
  graphqlOperation: z.string().max(160).optional().nullable(),
  statusCode: z.number().int().min(100).max(599),
  responseHeaders: z.record(z.string(), z.string()).optional().nullable(),
  inlinePayload: z.unknown().optional(),
  payloadRef: z.string().max(200).optional().nullable(),
  latencyMs: z.number().int().min(0).max(30000).optional(),
  domSelector: z.string().max(512).optional().nullable(),
  domPatch: domPatchConfigSchema.optional().nullable(),
  version: z.number().int().positive(),
  updatedAt: z.string().optional(),
});

export const activeSessionSnapshotSchema = z.object({
  enabled: z.boolean(),
  livePreviewBypass: z.boolean(),
  sessionId: z.string().min(1),
  sessionName: z.string().max(120).optional(),
  origin: z.string().max(512).optional(),
  storageDriver: storageDriverSchema.optional(),
  version: z.number().int().positive().optional(),
  updatedAt: z.string().optional(),
  rules: z.array(serializedOverrideRuleSchema),
});

// Delta Sync
export const syncSessionChangeSchema = z.object({
  id: z.string().optional(),
  originId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().nullable(),
  isEnabled: z.boolean(),
  livePreviewBypass: z.boolean(),
  storageDriver: storageDriverSchema,
  version: z.number().int().min(0),
  deleted: z.boolean().optional(),
});

export const syncRuleChangeSchema = z.object({
  id: z.string().optional(),
  sessionId: z.string().min(1),
  name: z.string().trim().min(1).max(160),
  originalPreview: z.string().max(500).optional().nullable(),
  editedPreview: z.string().max(500).optional().nullable(),
  enabled: z.boolean(),
  priority: z.number().int().min(0).max(10000),
  mode: overrideModeSchema,
  matchType: matchTypeSchema,
  urlPattern: z.string().trim().min(1).max(1024),
  httpMethod: httpMethodSchema,
  graphqlOperation: z.string().trim().max(160).optional().nullable(),
  statusCode: z.number().int().min(100).max(599),
  responseHeaders: z.record(z.string(), z.string()).optional().nullable(),
  payload: z.unknown().optional(),
  latencyMs: z.number().int().min(0).max(30000).optional(),
  domSelector: z.string().trim().max(512).optional().nullable(),
  domPatch: domPatchConfigSchema.optional().nullable(),
  version: z.number().int().min(0),
  deleted: z.boolean().optional(),
});

export const syncDeltaRequestSchema = z.object({
  cursor: z.string().optional().nullable(),
  sessions: z.array(syncSessionChangeSchema).optional().default([]),
  rules: z.array(syncRuleChangeSchema).optional().default([]),
});

export const syncConflictSchema = z.object({
  entity: z.enum(["session", "rule"]),
  id: z.string(),
  clientVersion: z.number().int(),
  serverVersion: z.number().int(),
  serverRecord: z.record(z.string(), z.unknown()),
});

export const syncDeltaResponseSchema = z.object({
  cursor: z.string(),
  appliedSessions: z.array(z.record(z.string(), z.unknown())),
  appliedRules: z.array(z.record(z.string(), z.unknown())),
  serverSessions: z.array(z.record(z.string(), z.unknown())),
  serverRules: z.array(z.record(z.string(), z.unknown())),
  conflicts: z.array(syncConflictSchema),
});

// Shared Snapshots
export const createSnapshotSchema = z.object({
  title: z.string().trim().min(1).max(160),
  expiresAt: z.string().datetime().optional().nullable(),
});

export const sharedSnapshotDataSchema = z.object({
  id: z.string().min(1),
  shareToken: z.string().min(1),
  title: z.string().min(1).max(160),
  origin: z.string().optional(),
  originLabel: z.string().optional().nullable(),
  frozenRules: z.array(serializedOverrideRuleSchema),
  expiresAt: z.string().optional().nullable(),
  createdAt: z.string(),
});

// HAR Import
export const harHeaderSchema = z.object({
  name: z.string(),
  value: z.string(),
});

export const harEntrySchema = z.object({
  startedDateTime: z.string().optional(),
  time: z.number().optional(),
  request: z.object({
    method: z.string(),
    url: z.string(),
    headers: z.array(harHeaderSchema).optional(),
    postData: z
      .object({
        mimeType: z.string().optional(),
        text: z.string().optional(),
      })
      .optional(),
  }),
  response: z.object({
    status: z.number(),
    statusText: z.string().optional(),
    headers: z.array(harHeaderSchema).optional(),
    content: z.object({
      size: z.number().optional(),
      mimeType: z.string().optional(),
      text: z.string().optional(),
    }),
  }),
});

export const harDocumentSchema = z.object({
  log: z.object({
    version: z.string().optional().default("1.2"),
    creator: z
      .object({
        name: z.string(),
        version: z.string(),
      })
      .optional(),
    entries: z.array(harEntrySchema),
  }),
});
