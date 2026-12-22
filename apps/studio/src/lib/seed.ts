import type {
  DemoPrivateDashboardData,
  DemoStorefrontData,
  SandboxFieldEdit,
  SandboxFieldKey,
  StudioOrigin,
} from "./types";

export const SANDBOX_DEFAULTS: Record<SandboxFieldKey, { label: string; value: string }> = {
  revenue: { label: "Monthly Revenue", value: "$149.00" },
  status: { label: "Order Status", value: "Pending" },
  orders: { label: "Active Orders", value: "42 Orders" },
};

export function createInitialSandboxEdits(): Record<SandboxFieldKey, SandboxFieldEdit> {
  const now = new Date().toISOString();
  return {
    revenue: {
      key: "revenue",
      label: SANDBOX_DEFAULTS.revenue.label,
      originalValue: SANDBOX_DEFAULTS.revenue.value,
      editedValue: SANDBOX_DEFAULTS.revenue.value,
      locked: false,
      updatedAt: now,
    },
    status: {
      key: "status",
      label: SANDBOX_DEFAULTS.status.label,
      originalValue: SANDBOX_DEFAULTS.status.value,
      editedValue: SANDBOX_DEFAULTS.status.value,
      locked: false,
      updatedAt: now,
    },
    orders: {
      key: "orders",
      label: SANDBOX_DEFAULTS.orders.label,
      originalValue: SANDBOX_DEFAULTS.orders.value,
      editedValue: SANDBOX_DEFAULTS.orders.value,
      locked: false,
      updatedAt: now,
    },
  };
}

export const FALLBACK_DEMO_STOREFRONT: DemoStorefrontData = {
  storeName: "ShopExample",
  updatedAt: "2026-12-20T18:00:00.000Z",
  metrics: {
    revenue: "$149.00",
    revenueCents: 14900,
    orders: 42,
    status: "Pending",
  },
  items: [
    {
      id: "sku-canvas-bag",
      name: "Everyday Canvas Tote",
      price: "$49.00",
      priceCents: 4900,
      inStock: true,
    },
    {
      id: "sku-ceramic-mug",
      name: "Alabaster Studio Mug",
      price: "$24.00",
      priceCents: 2400,
      inStock: true,
    },
    {
      id: "sku-desk-lamp",
      name: "Warm Glow Task Lamp",
      price: "$76.00",
      priceCents: 7600,
      inStock: true,
    },
  ],
};

export const FALLBACK_DEMO_AUTH_TOKEN = "demo_session_alex_2026";

export const FALLBACK_DEMO_PRIVATE_DASHBOARD: DemoPrivateDashboardData = {
  account: {
    name: "Alex",
    plan: "Starter",
    status: "Active",
  },
  metrics: {
    balance: "$12,450.00",
    balanceCents: 1245000,
    monthlySpend: "$1,280.00",
    seats: 5,
  },
  billing: {
    nextInvoiceDate: "Jan 15, 2027",
    cardLast4: "4242",
    billingEmail: "alex@shopexample.com",
  },
};

export function createSampleOrigins(): StudioOrigin[] {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 86400 * 1000 * 2).toISOString();

  return [
    {
      id: "sample-shop",
      origin: "https://shop.example.com",
      label: "ShopExample",
      accentColor: "#0B57D0",
      activeSessionId: "sample-shop-demo",
      updatedAt: now,
      isSample: true,
      source: "sample",
      sessions: [
        {
          id: "sample-shop-demo",
          originId: "sample-shop",
          name: "Client Presentation",
          description: "Sample view with polished preview numbers for a walkthrough.",
          isEnabled: true,
          livePreviewBypass: false,
          storageDriver: "LOCAL_STORAGE",
          version: 1,
          updatedAt: now,
          isSample: true,
          rules: [
            {
              id: "sample-rule-price",
              sessionId: "sample-shop-demo",
              name: "Updated Headline Revenue",
              originalPreview: "$149.00",
              editedPreview: "$99.00",
              enabled: true,
              priority: 100,
              mode: "JSON_PATCH",
              matchType: "GLOB",
              urlPattern: "*/api/v1/demo/storefront*",
              httpMethod: "GET",
              statusCode: 200,
              responseHeaders: { "content-type": "application/json" },
              inlinePayload: {
                __resplayerPatch: "paths",
                edits: [{ path: "$.metrics.revenue", value: "$99.00" }],
              },
              latencyMs: 0,
              version: 2,
              updatedAt: now,
              revisions: [
                {
                  id: "rev-price-1",
                  ruleId: "sample-rule-price",
                  versionNumber: 1,
                  snapshotPayload: {
                    name: "Updated Headline Revenue",
                    originalPreview: "$149.00",
                    editedPreview: "$129.00",
                    mode: "JSON_PATCH",
                    payload: {
                      __resplayerPatch: "paths",
                      edits: [{ path: "$.metrics.revenue", value: "$129.00" }],
                    },
                  },
                  changeNote: "First preview price",
                  createdAt: earlier,
                },
                {
                  id: "rev-price-2",
                  ruleId: "sample-rule-price",
                  versionNumber: 2,
                  snapshotPayload: {
                    name: "Updated Headline Revenue",
                    originalPreview: "$149.00",
                    editedPreview: "$99.00",
                    mode: "JSON_PATCH",
                    payload: {
                      __resplayerPatch: "paths",
                      edits: [{ path: "$.metrics.revenue", value: "$99.00" }],
                    },
                  },
                  changeNote: "Adjusted to $99.00 for client demo",
                  createdAt: now,
                },
              ],
            },
            {
              id: "sample-rule-status",
              sessionId: "sample-shop-demo",
              name: "Approved Order Status",
              originalPreview: "Pending",
              editedPreview: "Approved",
              enabled: true,
              priority: 90,
              mode: "JSON_PATCH",
              matchType: "GLOB",
              urlPattern: "*/api/v1/demo/storefront*",
              httpMethod: "GET",
              statusCode: 200,
              responseHeaders: { "content-type": "application/json" },
              inlinePayload: {
                __resplayerPatch: "paths",
                edits: [{ path: "$.metrics.status", value: "Approved" }],
              },
              latencyMs: 0,
              version: 1,
              updatedAt: now,
              revisions: [
                {
                  id: "rev-status-1",
                  ruleId: "sample-rule-status",
                  versionNumber: 1,
                  snapshotPayload: {
                    name: "Approved Order Status",
                    originalPreview: "Pending",
                    editedPreview: "Approved",
                    mode: "JSON_PATCH",
                    payload: {
                      __resplayerPatch: "paths",
                      edits: [{ path: "$.metrics.status", value: "Approved" }],
                    },
                  },
                  changeNote: "Marked status Approved",
                  createdAt: now,
                },
              ],
            },
          ],
        },
        {
          id: "sample-shop-clean",
          originId: "sample-shop",
          name: "Clean Screenshot",
          description: "Minimal numbers for marketing slides.",
          isEnabled: true,
          livePreviewBypass: false,
          storageDriver: "LOCAL_STORAGE",
          version: 1,
          updatedAt: earlier,
          isSample: true,
          rules: [
            {
              id: "sample-rule-orders",
              sessionId: "sample-shop-clean",
              name: "Rounded Order Count",
              originalPreview: "42 Orders",
              editedPreview: "120 Orders",
              enabled: true,
              priority: 100,
              mode: "FULL_REPLACE",
              matchType: "GLOB",
              urlPattern: "*/api/v1/demo/storefront*",
              httpMethod: "GET",
              statusCode: 200,
              inlinePayload: {
                storeName: "ShopExample",
                metrics: {
                  revenue: "$480.00",
                  revenueCents: 48000,
                  orders: 120,
                  status: "Shipped",
                },
              },
              latencyMs: 0,
              version: 1,
              updatedAt: earlier,
              revisions: [
                {
                  id: "rev-orders-1",
                  ruleId: "sample-rule-orders",
                  versionNumber: 1,
                  snapshotPayload: {
                    name: "Rounded Order Count",
                    originalPreview: "42 Orders",
                    editedPreview: "120 Orders",
                    mode: "FULL_REPLACE",
                  },
                  changeNote: "Locked screenshot numbers",
                  createdAt: earlier,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "sample-northstar",
      origin: "https://crm.northstar.example",
      label: "Northstar CRM",
      accentColor: "#047857",
      activeSessionId: "sample-northstar-sales",
      updatedAt: earlier,
      isSample: true,
      source: "sample",
      sessions: [
        {
          id: "sample-northstar-sales",
          originId: "sample-northstar",
          name: "Clean Sales View",
          description: "Sample view anonymizing account copy for training videos.",
          isEnabled: true,
          livePreviewBypass: false,
          storageDriver: "LOCAL_STORAGE",
          version: 1,
          updatedAt: earlier,
          isSample: true,
          rules: [
            {
              id: "sample-crm-account",
              sessionId: "sample-northstar-sales",
              name: "Anonymized Customer Name",
              originalPreview: "Acme Global Corp",
              editedPreview: "Sample Partner Co.",
              enabled: true,
              priority: 100,
              mode: "DOM_PATCH",
              matchType: "GLOB",
              urlPattern: "https://crm.northstar.example/*",
              httpMethod: "ANY",
              statusCode: 200,
              domSelector: "[data-account-name]",
              domPatch: {
                selector: "[data-account-name]",
                action: "setText",
                text: "Sample Partner Co.",
                originalText: "Acme Global Corp",
              },
              latencyMs: 0,
              version: 1,
              updatedAt: earlier,
              revisions: [
                {
                  id: "rev-crm-1",
                  ruleId: "sample-crm-account",
                  versionNumber: 1,
                  snapshotPayload: {
                    name: "Anonymized Customer Name",
                    originalPreview: "Acme Global Corp",
                    editedPreview: "Sample Partner Co.",
                    mode: "DOM_PATCH",
                  },
                  changeNote: "Replaced company name for tutorial",
                  createdAt: earlier,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "sample-pulse",
      origin: "https://pulse.analytics.example",
      label: "Pulse Analytics",
      accentColor: "#B45309",
      activeSessionId: "sample-pulse-pitch",
      updatedAt: earlier,
      isSample: true,
      source: "sample",
      sessions: [
        {
          id: "sample-pulse-pitch",
          originId: "sample-pulse",
          name: "Board Deck Preview",
          description: "Sample view comparing Q4 targets.",
          isEnabled: false,
          livePreviewBypass: true,
          storageDriver: "LOCAL_STORAGE",
          version: 1,
          updatedAt: earlier,
          isSample: true,
          rules: [
            {
              id: "sample-pulse-conv",
              sessionId: "sample-pulse-pitch",
              name: "Target Conversion Label",
              originalPreview: "2.4% Conversion",
              editedPreview: "3.8% Conversion",
              enabled: true,
              priority: 100,
              mode: "JSON_PATCH",
              matchType: "GLOB",
              urlPattern: "*/api/metrics*",
              httpMethod: "GET",
              statusCode: 200,
              inlinePayload: {
                __resplayerPatch: "paths",
                edits: [{ path: "$.conversionRate", value: "3.8%" }],
              },
              latencyMs: 0,
              version: 1,
              updatedAt: earlier,
              revisions: [],
            },
          ],
        },
      ],
    },
  ];
}
