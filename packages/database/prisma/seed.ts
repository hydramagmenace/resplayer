import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import {
  MatchType,
  OverrideMode,
  Prisma,
  PrismaClient,
  StorageDriver,
  WorkspaceRole,
} from "@prisma/client";

const scrypt = promisify(scryptCallback);

function loadLocalEnv(): void {
  if (process.env.DATABASE_URL) return;
  const envPath = resolve(__dirname, "../.env");
  if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
  }
}

async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(16).toString("hex");
  const derivedKey = (await scrypt(password, saltHex, 64)) as Buffer;
  return `scrypt:${saltHex}:${derivedKey.toString("hex")}`;
}

async function main(): Promise<void> {
  loadLocalEnv();
  const prisma = new PrismaClient();

  try {
    const demoPasswordHash = await hashPassword("DemoPass123!");

    const user = await prisma.user.upsert({
      where: { email: "demo@resplayer.app" },
      update: {
        displayName: "Demo Creator",
        avatarUrl: null,
      },
      create: {
        email: "demo@resplayer.app",
        passwordHash: demoPasswordHash,
        displayName: "Demo Creator",
        avatarUrl: null,
      },
    });

    const workspace = await prisma.workspace.upsert({
      where: { slug: "demo-personal" },
      update: {
        name: "Personal Workspace",
      },
      create: {
        name: "Personal Workspace",
        slug: "demo-personal",
      },
    });

    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: workspace.id,
          userId: user.id,
        },
      },
      update: {
        role: WorkspaceRole.OWNER,
      },
      create: {
        workspaceId: workspace.id,
        userId: user.id,
        role: WorkspaceRole.OWNER,
      },
    });

    const shopOrigin = await prisma.targetOrigin.upsert({
      where: {
        workspaceId_origin: {
          workspaceId: workspace.id,
          origin: "https://shop.example.com",
        },
      },
      update: {
        label: "ShopExample",
        faviconUrl: "https://shop.example.com/favicon.ico",
      },
      create: {
        workspaceId: workspace.id,
        origin: "https://shop.example.com",
        label: "ShopExample",
        faviconUrl: "https://shop.example.com/favicon.ico",
      },
    });

    const acmeOrigin = await prisma.targetOrigin.upsert({
      where: {
        workspaceId_origin: {
          workspaceId: workspace.id,
          origin: "https://analytics.acme.test",
        },
      },
      update: {
        label: "Acme Analytics",
        faviconUrl: "https://analytics.acme.test/favicon.ico",
      },
      create: {
        workspaceId: workspace.id,
        origin: "https://analytics.acme.test",
        label: "Acme Analytics",
        faviconUrl: "https://analytics.acme.test/favicon.ico",
      },
    });

    const bankOrigin = await prisma.targetOrigin.upsert({
      where: {
        workspaceId_origin: {
          workspaceId: workspace.id,
          origin: "https://bank.cloudbank.test",
        },
      },
      update: {
        label: "CloudBank Portal",
        faviconUrl: "https://bank.cloudbank.test/favicon.ico",
      },
      create: {
        workspaceId: workspace.id,
        origin: "https://bank.cloudbank.test",
        label: "CloudBank Portal",
        faviconUrl: "https://bank.cloudbank.test/favicon.ico",
      },
    });

    const clientPresentation = await prisma.overrideSession.upsert({
      where: { id: "seed-session-shop-client" },
      update: {
        originId: shopOrigin.id,
        name: "Client Presentation",
        description: "Clean pricing and partner headline for live product walkthroughs.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 2,
      },
      create: {
        id: "seed-session-shop-client",
        originId: shopOrigin.id,
        name: "Client Presentation",
        description: "Clean pricing and partner headline for live product walkthroughs.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 2,
      },
    });

    const cleanShopView = await prisma.overrideSession.upsert({
      where: { id: "seed-session-shop-clean" },
      update: {
        originId: shopOrigin.id,
        name: "Clean View",
        description: "Hides promotional banners for clean marketing screenshots.",
        isEnabled: false,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 1,
      },
      create: {
        id: "seed-session-shop-clean",
        originId: shopOrigin.id,
        name: "Clean View",
        description: "Hides promotional banners for clean marketing screenshots.",
        isEnabled: false,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 1,
      },
    });

    const testNumbersView = await prisma.overrideSession.upsert({
      where: { id: "seed-session-acme-test" },
      update: {
        originId: acmeOrigin.id,
        name: "Test Numbers",
        description: "Sample growth targets for internal dashboard reviews.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 2,
      },
      create: {
        id: "seed-session-acme-test",
        originId: acmeOrigin.id,
        name: "Test Numbers",
        description: "Sample growth targets for internal dashboard reviews.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.LOCAL_STORAGE,
        version: 2,
      },
    });

    const bankCleanView = await prisma.overrideSession.upsert({
      where: { id: "seed-session-bank-clean" },
      update: {
        originId: bankOrigin.id,
        name: "Clean View",
        description: "Temporary safe balance values for recorded demos.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.SESSION_STORAGE,
        version: 1,
      },
      create: {
        id: "seed-session-bank-clean",
        originId: bankOrigin.id,
        name: "Clean View",
        description: "Temporary safe balance values for recorded demos.",
        isEnabled: true,
        livePreviewBypass: false,
        storageDriver: StorageDriver.SESSION_STORAGE,
        version: 1,
      },
    });

    const shopPricePayloadV1: Prisma.InputJsonObject = {
      __resplayerPatch: "paths",
      edits: [
        { path: "$.featured.price", value: 119 },
        { path: "$.featured.displayPrice", value: "$119.00" },
      ],
    };

    const shopPricePayloadV2: Prisma.InputJsonObject = {
      __resplayerPatch: "paths",
      edits: [
        { path: "$.featured.price", value: 99 },
        { path: "$.featured.displayPrice", value: "$99.00" },
      ],
    };

    const shopPriceRule = await prisma.overrideRule.upsert({
      where: { id: "seed-rule-shop-price" },
      update: {
        sessionId: clientPresentation.id,
        authorId: user.id,
        name: "Featured Plan Price",
        originalPreview: "$149.00",
        editedPreview: "$99.00",
        enabled: true,
        priority: 10,
        mode: OverrideMode.JSON_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/api/products*",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: shopPricePayloadV2,
        latencyMs: 0,
        version: 2,
      },
      create: {
        id: "seed-rule-shop-price",
        sessionId: clientPresentation.id,
        authorId: user.id,
        name: "Featured Plan Price",
        originalPreview: "$149.00",
        editedPreview: "$99.00",
        enabled: true,
        priority: 10,
        mode: OverrideMode.JSON_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/api/products*",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: shopPricePayloadV2,
        latencyMs: 0,
        version: 2,
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: shopPriceRule.id,
          versionNumber: 1,
        },
      },
      update: {
        snapshotPayload: {
          name: "Featured Plan Price",
          originalPreview: "$149.00",
          editedPreview: "$119.00",
          mode: OverrideMode.JSON_PATCH,
          payload: shopPricePayloadV1,
        },
        changeNote: "Initial client discount preview",
      },
      create: {
        ruleId: shopPriceRule.id,
        versionNumber: 1,
        snapshotPayload: {
          name: "Featured Plan Price",
          originalPreview: "$149.00",
          editedPreview: "$119.00",
          mode: OverrideMode.JSON_PATCH,
          payload: shopPricePayloadV1,
        },
        changeNote: "Initial client discount preview",
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: shopPriceRule.id,
          versionNumber: 2,
        },
      },
      update: {
        snapshotPayload: {
          name: "Featured Plan Price",
          originalPreview: "$149.00",
          editedPreview: "$99.00",
          mode: OverrideMode.JSON_PATCH,
          payload: shopPricePayloadV2,
        },
        changeNote: "Updated launch promo price to $99.00",
      },
      create: {
        ruleId: shopPriceRule.id,
        versionNumber: 2,
        snapshotPayload: {
          name: "Featured Plan Price",
          originalPreview: "$149.00",
          editedPreview: "$99.00",
          mode: OverrideMode.JSON_PATCH,
          payload: shopPricePayloadV2,
        },
        changeNote: "Updated launch promo price to $99.00",
      },
    });

    const shopBannerPatch: Prisma.InputJsonObject = {
      action: "replaceText",
      originalText: "Spring Collection Is Live",
      text: "Exclusive Partner Preview",
    };

    const shopBannerRule = await prisma.overrideRule.upsert({
      where: { id: "seed-rule-shop-banner" },
      update: {
        sessionId: clientPresentation.id,
        authorId: user.id,
        name: "Homepage Promo Headline",
        originalPreview: "Spring Collection Is Live",
        editedPreview: "Exclusive Partner Preview",
        enabled: true,
        priority: 20,
        mode: OverrideMode.DOM_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/*",
        httpMethod: "ANY",
        statusCode: 200,
        domSelector: "[data-testid='hero-title'], h1.hero-heading",
        domPatch: shopBannerPatch,
        latencyMs: 0,
        version: 1,
      },
      create: {
        id: "seed-rule-shop-banner",
        sessionId: clientPresentation.id,
        authorId: user.id,
        name: "Homepage Promo Headline",
        originalPreview: "Spring Collection Is Live",
        editedPreview: "Exclusive Partner Preview",
        enabled: true,
        priority: 20,
        mode: OverrideMode.DOM_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/*",
        httpMethod: "ANY",
        statusCode: 200,
        domSelector: "[data-testid='hero-title'], h1.hero-heading",
        domPatch: shopBannerPatch,
        latencyMs: 0,
        version: 1,
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: shopBannerRule.id,
          versionNumber: 1,
        },
      },
      update: {
        snapshotPayload: {
          name: "Homepage Promo Headline",
          originalPreview: "Spring Collection Is Live",
          editedPreview: "Exclusive Partner Preview",
          mode: OverrideMode.DOM_PATCH,
          domSelector: "[data-testid='hero-title'], h1.hero-heading",
          domPatch: shopBannerPatch,
        },
        changeNote: "Created headline visual edit",
      },
      create: {
        ruleId: shopBannerRule.id,
        versionNumber: 1,
        snapshotPayload: {
          name: "Homepage Promo Headline",
          originalPreview: "Spring Collection Is Live",
          editedPreview: "Exclusive Partner Preview",
          mode: OverrideMode.DOM_PATCH,
          domSelector: "[data-testid='hero-title'], h1.hero-heading",
          domPatch: shopBannerPatch,
        },
        changeNote: "Created headline visual edit",
      },
    });

    const shopCookieRule = await prisma.overrideRule.upsert({
      where: { id: "seed-rule-shop-clean-cookie" },
      update: {
        sessionId: cleanShopView.id,
        authorId: user.id,
        name: "Hide Cookie Notice",
        originalPreview: "Cookie Notice Banner",
        editedPreview: "Hidden",
        enabled: true,
        priority: 30,
        mode: OverrideMode.DOM_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/*",
        httpMethod: "ANY",
        statusCode: 200,
        domSelector: ".cookie-consent-banner",
        domPatch: { action: "hide" },
        latencyMs: 0,
        version: 1,
      },
      create: {
        id: "seed-rule-shop-clean-cookie",
        sessionId: cleanShopView.id,
        authorId: user.id,
        name: "Hide Cookie Notice",
        originalPreview: "Cookie Notice Banner",
        editedPreview: "Hidden",
        enabled: true,
        priority: 30,
        mode: OverrideMode.DOM_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://shop.example.com/*",
        httpMethod: "ANY",
        statusCode: 200,
        domSelector: ".cookie-consent-banner",
        domPatch: { action: "hide" },
        latencyMs: 0,
        version: 1,
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: shopCookieRule.id,
          versionNumber: 1,
        },
      },
      update: {
        snapshotPayload: {
          name: "Hide Cookie Notice",
          originalPreview: "Cookie Notice Banner",
          editedPreview: "Hidden",
          mode: OverrideMode.DOM_PATCH,
          domSelector: ".cookie-consent-banner",
          domPatch: { action: "hide" },
        },
        changeNote: "Hidden banner for screenshot capture",
      },
      create: {
        ruleId: shopCookieRule.id,
        versionNumber: 1,
        snapshotPayload: {
          name: "Hide Cookie Notice",
          originalPreview: "Cookie Notice Banner",
          editedPreview: "Hidden",
          mode: OverrideMode.DOM_PATCH,
          domSelector: ".cookie-consent-banner",
          domPatch: { action: "hide" },
        },
        changeNote: "Hidden banner for screenshot capture",
      },
    });

    const acmeRevenuePayloadV1: Prisma.InputJsonObject = {
      __resplayerPatch: "paths",
      edits: [
        { path: "$.metrics.revenue", value: 198000 },
        { path: "$.metrics.revenueFormatted", value: "$198,000" },
        { path: "$.metrics.status", value: "Growing" },
      ],
    };

    const acmeRevenuePayloadV2: Prisma.InputJsonObject = {
      __resplayerPatch: "paths",
      edits: [
        { path: "$.metrics.revenue", value: 245000 },
        { path: "$.metrics.revenueFormatted", value: "$245,000" },
        { path: "$.metrics.status", value: "On Track" },
      ],
    };

    const acmeRevenueRule = await prisma.overrideRule.upsert({
      where: { id: "seed-rule-acme-revenue" },
      update: {
        sessionId: testNumbersView.id,
        authorId: user.id,
        name: "Quarterly Revenue Total",
        originalPreview: "$128,450",
        editedPreview: "$245,000",
        enabled: true,
        priority: 10,
        mode: OverrideMode.JSON_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://analytics.acme.test/api/dashboard/summary*",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: acmeRevenuePayloadV2,
        latencyMs: 0,
        version: 2,
      },
      create: {
        id: "seed-rule-acme-revenue",
        sessionId: testNumbersView.id,
        authorId: user.id,
        name: "Quarterly Revenue Total",
        originalPreview: "$128,450",
        editedPreview: "$245,000",
        enabled: true,
        priority: 10,
        mode: OverrideMode.JSON_PATCH,
        matchType: MatchType.GLOB,
        urlPattern: "https://analytics.acme.test/api/dashboard/summary*",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: acmeRevenuePayloadV2,
        latencyMs: 0,
        version: 2,
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: acmeRevenueRule.id,
          versionNumber: 1,
        },
      },
      update: {
        snapshotPayload: {
          name: "Quarterly Revenue Total",
          originalPreview: "$128,450",
          editedPreview: "$198,000",
          mode: OverrideMode.JSON_PATCH,
          payload: acmeRevenuePayloadV1,
        },
        changeNote: "First Q4 forecast test number",
      },
      create: {
        ruleId: acmeRevenueRule.id,
        versionNumber: 1,
        snapshotPayload: {
          name: "Quarterly Revenue Total",
          originalPreview: "$128,450",
          editedPreview: "$198,000",
          mode: OverrideMode.JSON_PATCH,
          payload: acmeRevenuePayloadV1,
        },
        changeNote: "First Q4 forecast test number",
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: acmeRevenueRule.id,
          versionNumber: 2,
        },
      },
      update: {
        snapshotPayload: {
          name: "Quarterly Revenue Total",
          originalPreview: "$128,450",
          editedPreview: "$245,000",
          mode: OverrideMode.JSON_PATCH,
          payload: acmeRevenuePayloadV2,
        },
        changeNote: "Raised Q4 target projection",
      },
      create: {
        ruleId: acmeRevenueRule.id,
        versionNumber: 2,
        snapshotPayload: {
          name: "Quarterly Revenue Total",
          originalPreview: "$128,450",
          editedPreview: "$245,000",
          mode: OverrideMode.JSON_PATCH,
          payload: acmeRevenuePayloadV2,
        },
        changeNote: "Raised Q4 target projection",
      },
    });

    const bankBalancePayload: Prisma.InputJsonObject = {
      accountName: "Demo Checking",
      balance: 12500.0,
      displayBalance: "$12,500.00",
      currency: "USD",
      status: "Active",
    };

    const bankBalanceRule = await prisma.overrideRule.upsert({
      where: { id: "seed-rule-bank-balance" },
      update: {
        sessionId: bankCleanView.id,
        authorId: user.id,
        name: "Account Balance Card",
        originalPreview: "$4,218.50",
        editedPreview: "$12,500.00",
        enabled: true,
        priority: 10,
        mode: OverrideMode.FULL_REPLACE,
        matchType: MatchType.EXACT,
        urlPattern: "https://bank.cloudbank.test/api/v1/account/balance",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: bankBalancePayload,
        latencyMs: 0,
        version: 1,
      },
      create: {
        id: "seed-rule-bank-balance",
        sessionId: bankCleanView.id,
        authorId: user.id,
        name: "Account Balance Card",
        originalPreview: "$4,218.50",
        editedPreview: "$12,500.00",
        enabled: true,
        priority: 10,
        mode: OverrideMode.FULL_REPLACE,
        matchType: MatchType.EXACT,
        urlPattern: "https://bank.cloudbank.test/api/v1/account/balance",
        httpMethod: "GET",
        statusCode: 200,
        responseHeaders: { "content-type": "application/json" },
        payload: bankBalancePayload,
        latencyMs: 0,
        version: 1,
      },
    });

    await prisma.ruleRevision.upsert({
      where: {
        ruleId_versionNumber: {
          ruleId: bankBalanceRule.id,
          versionNumber: 1,
        },
      },
      update: {
        snapshotPayload: {
          name: "Account Balance Card",
          originalPreview: "$4,218.50",
          editedPreview: "$12,500.00",
          mode: OverrideMode.FULL_REPLACE,
          payload: bankBalancePayload,
        },
        changeNote: "Locked demo balance response",
      },
      create: {
        ruleId: bankBalanceRule.id,
        versionNumber: 1,
        snapshotPayload: {
          name: "Account Balance Card",
          originalPreview: "$4,218.50",
          editedPreview: "$12,500.00",
          mode: OverrideMode.FULL_REPLACE,
          payload: bankBalancePayload,
        },
        changeNote: "Locked demo balance response",
      },
    });

    const frozenRules: Prisma.InputJsonArray = [
      {
        id: shopPriceRule.id,
        name: shopPriceRule.name,
        originalPreview: shopPriceRule.originalPreview,
        editedPreview: shopPriceRule.editedPreview,
        enabled: shopPriceRule.enabled,
        priority: shopPriceRule.priority,
        mode: shopPriceRule.mode,
        matchType: shopPriceRule.matchType,
        urlPattern: shopPriceRule.urlPattern,
        httpMethod: shopPriceRule.httpMethod,
        statusCode: shopPriceRule.statusCode,
        responseHeaders: { "content-type": "application/json" },
        inlinePayload: shopPricePayloadV2,
        version: shopPriceRule.version,
      },
      {
        id: shopBannerRule.id,
        name: shopBannerRule.name,
        originalPreview: shopBannerRule.originalPreview,
        editedPreview: shopBannerRule.editedPreview,
        enabled: shopBannerRule.enabled,
        priority: shopBannerRule.priority,
        mode: shopBannerRule.mode,
        matchType: shopBannerRule.matchType,
        urlPattern: shopBannerRule.urlPattern,
        httpMethod: shopBannerRule.httpMethod,
        statusCode: shopBannerRule.statusCode,
        domSelector: shopBannerRule.domSelector,
        domPatch: shopBannerPatch,
        version: shopBannerRule.version,
      },
    ];

    await prisma.sharedSnapshot.upsert({
      where: { shareToken: "demo-share-2026" },
      update: {
        sessionId: clientPresentation.id,
        title: "ShopExample — Client Presentation",
        frozenRules,
        expiresAt: null,
      },
      create: {
        sessionId: clientPresentation.id,
        shareToken: "demo-share-2026",
        title: "ShopExample — Client Presentation",
        frozenRules,
        expiresAt: null,
      },
    });

    console.log(
      `Seed complete: user=${user.email}, workspace=${workspace.slug}, origins=3, sessions=4, rules=5, shareToken=demo-share-2026`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
