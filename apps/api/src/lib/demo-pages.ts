export type DemoPreset = "storefront" | "analytics" | "article";

export interface StorefrontDemoPayload {
  storeName: string;
  metrics: {
    revenue: string;
    revenueCents: number;
    orders: number;
    status: string;
  };
  items: Array<{
    id: string;
    name: string;
    price: string;
    priceCents: number;
    inStock: boolean;
  }>;
  updatedAt: string;
}

export interface AnalyticsDemoPayload {
  companyName: string;
  metrics: {
    revenue: string;
    activeUsers: string;
    growth: string;
    status: string;
  };
  recentMetrics: Array<{
    id: string;
    label: string;
    value: string;
    change: string;
    status: string;
  }>;
  updatedAt: string;
}

export interface ArticleDemoPayload {
  publication: string;
  headline: string;
  author: string;
  readTime: string;
  cta: string;
  summary: string;
  keyPoints: string[];
  updatedAt: string;
}

export type DemoPayload =
  | StorefrontDemoPayload
  | AnalyticsDemoPayload
  | ArticleDemoPayload;

export function parseDemoPreset(value: string | null | undefined): DemoPreset | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "storefront" ||
    normalized === "analytics" ||
    normalized === "article"
  ) {
    return normalized;
  }
  return null;
}

export function getDemoPayload(preset: DemoPreset = "storefront"): DemoPayload {
  const updatedAt = new Date().toISOString();

  if (preset === "analytics") {
    return {
      companyName: "Acme Analytics",
      metrics: {
        revenue: "$84,200",
        activeUsers: "1,240",
        growth: "+24%",
        status: "On Track",
      },
      recentMetrics: [
        {
          id: "metric-organic",
          label: "Organic Search",
          value: "640",
          change: "+18%",
          status: "Healthy",
        },
        {
          id: "metric-referrals",
          label: "Team Referrals",
          value: "312",
          change: "+31%",
          status: "Rising",
        },
        {
          id: "metric-trial",
          label: "Trial Sign-ups",
          value: "184",
          change: "+12%",
          status: "On Track",
        },
        {
          id: "metric-upgrades",
          label: "Monthly Upgrades",
          value: "104",
          change: "+29%",
          status: "Strong",
        },
      ],
      updatedAt,
    };
  }

  if (preset === "article") {
    return {
      publication: "Daily Signal",
      headline: "Small Teams Ship Faster With Clear Tools",
      author: "Elena Brooks",
      readTime: "4 min read",
      cta: "Subscribe Free",
      summary:
        "Teams that keep everyday tools calm and visual spend less time waiting on handoffs and more time improving the experience customers actually see.",
      keyPoints: [
        "Share visual previews in plain language before engineering starts.",
        "Test headlines, pricing, and status labels directly on real layouts.",
        "Keep every change reversible so reviewers can compare before and after in one tap.",
      ],
      updatedAt,
    };
  }

  // Default "storefront" — 100% backwards-compatible payload
  return {
    storeName: "ShopExample",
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
    updatedAt,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function getSharedStyles(): string {
  return `
    :root {
      color-scheme: light;
      --bg: #F6F7F9;
      --surface: #FFFFFF;
      --band: #ECEEF2;
      --hairline: #DFE3EA;
      --ink: #0F172A;
      --secondary: #475569;
      --muted: #526073;
      --brand: #0B57D0;
      --brand-hover: #0842A0;
      --brand-soft: rgba(11, 87, 208, 0.08);
      --brand-ink: #0842A0;
      --ok-bg: #DCFCE7;
      --ok-ink: #065F46;
      --warn-bg: #FEF3C7;
      --warn-ink: #92400E;
      --font-display: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    img {
      display: block;
      max-width: 100%;
    }
    .page {
      max-width: 1080px;
      margin: 0 auto;
      padding: 0 20px 120px;
    }
    .page--narrow {
      max-width: 820px;
    }
    .masthead {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      height: 64px;
      border-bottom: 1px solid var(--hairline);
      margin-bottom: 32px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .brand-mark {
      width: 26px;
      height: 26px;
      border-radius: 6px;
      background: var(--ink);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: var(--font-display);
      font-weight: 700;
      font-size: 12px;
      letter-spacing: -0.02em;
      flex-shrink: 0;
    }
    .brand-mark--cobalt {
      background: var(--brand);
    }
    .brand-name {
      margin: 0;
      font-family: var(--font-display);
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .masthead-meta {
      display: inline-flex;
      align-items: center;
      gap: 20px;
      flex-shrink: 0;
    }
    .nav-link {
      display: none;
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary);
    }
    .kicker {
      margin: 0;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.09em;
      color: var(--muted);
      white-space: nowrap;
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.2;
      white-space: nowrap;
    }
    .status-pill--warn {
      background: var(--warn-bg);
      color: var(--warn-ink);
    }
    .status-pill--ok {
      background: var(--ok-bg);
      color: var(--ok-ink);
    }
    .status-pill--cobalt {
      background: var(--brand-soft);
      color: var(--brand-ink);
    }

    /* Storefront layout */
    .product-hero {
      display: grid;
      grid-template-columns: 1fr;
      gap: 28px;
      padding-bottom: 44px;
      border-bottom: 1px solid var(--hairline);
    }
    .product-media {
      background: var(--band);
      border: 1px solid var(--hairline);
      border-radius: 8px;
      overflow: hidden;
      aspect-ratio: 4 / 3;
    }
    .product-media img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .product-details {
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .product-title {
      margin: 10px 0 6px;
      font-family: var(--font-display);
      font-size: clamp(28px, 4.5vw, 40px);
      font-weight: 700;
      line-height: 1.08;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .product-material {
      margin: 0 0 18px;
      font-size: 15px;
      color: var(--secondary);
    }
    .product-price-row {
      display: flex;
      align-items: baseline;
      gap: 14px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--hairline);
      margin-bottom: 4px;
    }
    .product-price {
      margin: 0;
      font-family: var(--font-display);
      font-size: 32px;
      font-weight: 700;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }
    .product-price-note {
      font-size: 13px;
      color: var(--muted);
    }
    .spec-list {
      margin: 0;
      padding: 0;
    }
    .spec-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 13px 0;
      border-bottom: 1px solid var(--hairline);
    }
    .spec-label {
      font-size: 13px;
      color: var(--secondary);
    }
    .spec-value {
      font-family: var(--font-display);
      font-size: 15px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }
    .hint-note {
      margin: 18px 0 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--muted);
    }
    .catalog-section {
      padding-top: 32px;
    }
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }
    .section-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 18px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    .ledger {
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: 10px;
      overflow: hidden;
    }
    .ledger-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 20px;
    }
    .ledger-row + .ledger-row {
      border-top: 1px solid var(--hairline);
    }
    .ledger-main {
      min-width: 0;
    }
    .ledger-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }
    .ledger-sub {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--muted);
    }
    .ledger-right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .ledger-value {
      font-family: var(--font-display);
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }

    /* Analytics layout */
    .analytics-intro {
      margin-bottom: 24px;
    }
    .analytics-title {
      margin: 0 0 6px;
      font-family: var(--font-display);
      font-size: clamp(24px, 4vw, 32px);
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .analytics-sub {
      margin: 0;
      font-size: 14px;
      color: var(--secondary);
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: 10px;
      overflow: hidden;
      margin-bottom: 28px;
    }
    .kpi-cell {
      padding: 18px 20px;
      min-width: 0;
    }
    .kpi-cell:nth-child(2n) {
      border-left: 1px solid var(--hairline);
    }
    .kpi-cell:nth-child(n+3) {
      border-top: 1px solid var(--hairline);
    }
    .kpi-label {
      margin: 0 0 8px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    .kpi-value {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(22px, 3.2vw, 30px);
      font-weight: 700;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }
    .kpi-value--positive {
      color: var(--ok-ink);
    }
    .chart-panel {
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: 10px;
      padding: 20px;
      margin-bottom: 28px;
    }
    .chart-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }
    .chart-caption {
      margin: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .sparkline {
      display: block;
      width: 100%;
      height: auto;
    }

    /* Editorial article layout */
    .article-masthead {
      padding: 22px 0 18px;
      border-top: 2px solid var(--ink);
      border-bottom: 1px solid var(--hairline);
      margin-bottom: 40px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .article-pub {
      margin: 0;
      font-family: var(--font-display);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
    }
    .article-header {
      max-width: 680px;
      margin: 0 auto 28px;
      text-align: left;
    }
    .article-headline {
      margin: 12px 0 18px;
      font-family: var(--font-display);
      font-size: clamp(30px, 5vw, 46px);
      font-weight: 700;
      line-height: 1.08;
      letter-spacing: -0.035em;
      color: var(--ink);
    }
    .article-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--hairline);
      font-size: 13px;
      color: var(--secondary);
    }
    .article-meta strong {
      color: var(--ink);
      font-weight: 600;
    }
    .article-figure {
      margin: 0 0 36px;
    }
    .article-cover {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid var(--hairline);
      background: var(--band);
    }
    .article-caption {
      margin: 10px 0 0;
      font-size: 12px;
      color: var(--muted);
    }
    .article-body {
      max-width: 640px;
      margin: 0 auto;
    }
    .article-summary {
      margin: 0 0 32px;
      font-size: 19px;
      line-height: 1.62;
      letter-spacing: -0.01em;
      color: var(--ink);
    }
    .points-block {
      border-top: 1px solid var(--hairline);
      padding-top: 20px;
      margin-bottom: 36px;
    }
    .points {
      list-style: none;
      margin: 14px 0 0;
      padding: 0;
    }
    .points li {
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr);
      gap: 12px;
      padding: 13px 0;
      border-bottom: 1px solid var(--hairline);
      font-size: 15px;
      line-height: 1.55;
      color: var(--secondary);
    }
    .points-idx {
      font-family: var(--font-display);
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      padding-top: 3px;
      font-variant-numeric: tabular-nums;
    }
    .cta-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      flex-wrap: wrap;
      padding: 24px 0 0;
      border-top: 1px solid var(--hairline);
    }
    .cta-copy {
      margin: 0;
      font-size: 14px;
      color: var(--secondary);
      max-width: 360px;
    }
    .cta-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 22px;
      border: 0;
      border-radius: 10px;
      background: var(--brand);
      color: #FFFFFF;
      font-family: var(--font-sans);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease;
    }
    .cta-btn:hover {
      background: var(--brand-hover);
    }

    @media (max-width: 639px) {
      .masthead {
        height: 52px;
        margin-bottom: 14px;
      }
      .product-hero {
        gap: 14px;
        padding-bottom: 28px;
      }
      .product-media {
        width: 100%;
        aspect-ratio: auto;
        height: 210px;
      }
      .product-media img {
        object-position: center 68%;
      }
      .product-title {
        margin: 4px 0 4px;
        font-size: 24px;
      }
      .product-material {
        margin: 0 0 10px;
        font-size: 14px;
      }
      .product-price-row {
        padding-bottom: 12px;
      }
      .product-price {
        font-size: 28px;
      }
      .spec-row {
        padding: 11px 0;
      }
    }
    @media (min-width: 640px) {
      .page { padding: 0 32px 120px; }
      .nav-link { display: inline; }
      .masthead { margin-bottom: 40px; }
    }
    @media (min-width: 780px) {
      .product-hero {
        grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.85fr);
        gap: 48px;
        align-items: center;
      }
      .kpi-strip {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
      .kpi-cell:nth-child(n+2) {
        border-top: none;
        border-left: 1px solid var(--hairline);
      }
    }
  `;
}

function renderStorefrontBody(
  data: StorefrontDemoPayload,
  imageBase: string
): string {
  const itemsHtml = data.items
    .map(
      (item, index) => `
      <div class="ledger-row">
        <div class="ledger-main">
          <p class="ledger-title" data-testid="item-name-${index}">${escapeHtml(item.name)}</p>
          <p class="ledger-sub">${item.inStock ? "Ready to ship" : "Backordered"}</p>
        </div>
        <div class="ledger-right">
          <span class="ledger-value" data-testid="item-price-${index}">${escapeHtml(item.price)}</span>
        </div>
      </div>`
    )
    .join("");

  return `
    <main class="page">
      <header class="masthead">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">SE</span>
          <h1 class="brand-name" data-testid="store-name">${escapeHtml(data.storeName)}</h1>
        </div>
        <div class="masthead-meta">
          <span class="nav-link">Objects</span>
          <span class="nav-link">Materials</span>
          <span class="kicker">Demo Store</span>
        </div>
      </header>

      <section class="product-hero" aria-label="Featured object">
        <div class="product-media">
          <img
            src="${escapeHtml(imageBase)}/demo-store-product.png"
            alt="Brushed aluminum gooseneck pour-over kettle with walnut handle on a stone plinth"
            width="1152"
            height="864"
          />
        </div>
        <div class="product-details">
          <p class="kicker">Kitchen Object 04</p>
          <h2 class="product-title">Studio Pour-Over Kettle</h2>
          <p class="product-material">Brushed aluminum</p>
          <div class="product-price-row">
            <p class="product-price" data-testid="metric-revenue">${escapeHtml(data.metrics.revenue)}</p>
            <span class="product-price-note">Free ground shipping</span>
          </div>
          <dl class="spec-list">
            <div class="spec-row">
              <dt class="spec-label">Orders today</dt>
              <dd class="spec-value" style="margin: 0;" data-testid="metric-orders">${escapeHtml(String(data.metrics.orders))}</dd>
            </div>
            <div class="spec-row">
              <dt class="spec-label">Order status</dt>
              <dd style="margin: 0;">
                <span class="status-pill status-pill--warn" data-testid="metric-status">${escapeHtml(data.metrics.status)}</span>
              </dd>
            </div>
            <div class="spec-row">
              <dt class="spec-label">Capacity</dt>
              <dd class="spec-value" style="margin: 0;">900 ml</dd>
            </div>
          </dl>
          <p class="hint-note">Tap the price, status, or order count to preview live changes right on this page.</p>
        </div>
      </section>

      <section class="catalog-section" aria-label="Featured products">
        <div class="section-head">
          <h2 class="section-title">Companion Objects</h2>
          <span class="kicker">In Stock</span>
        </div>
        <div class="ledger" id="demo-items">${itemsHtml}</div>
      </section>
    </main>
    <script>
      (function () {
        var endpoint = window.__RESPLAYER_DEMO_API_URL__;
        function hydrate() {
          fetch(endpoint, { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (!data) return;
              var storeName = document.querySelector('[data-testid="store-name"]');
              var rev = document.querySelector('[data-testid="metric-revenue"]');
              var orders = document.querySelector('[data-testid="metric-orders"]');
              var status = document.querySelector('[data-testid="metric-status"]');
              if (storeName && data.storeName != null) storeName.textContent = String(data.storeName);
              if (rev && data.metrics && data.metrics.revenue != null) rev.textContent = String(data.metrics.revenue);
              if (orders && data.metrics && data.metrics.orders != null) orders.textContent = String(data.metrics.orders);
              if (status && data.metrics && data.metrics.status != null) status.textContent = String(data.metrics.status);
              if (Array.isArray(data.items)) {
                data.items.forEach(function (item, idx) {
                  var n = document.querySelector('[data-testid="item-name-' + idx + '"]');
                  var p = document.querySelector('[data-testid="item-price-' + idx + '"]');
                  if (n && item.name != null) n.textContent = String(item.name);
                  if (p && item.price != null) p.textContent = String(item.price);
                });
              }
              document.body.setAttribute("data-demo-loaded", "true");
            })
            .catch(function () {});
        }
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", hydrate);
        } else {
          hydrate();
        }
      })();
    </script>`;
}

function renderAnalyticsBody(data: AnalyticsDemoPayload): string {
  const rowsHtml = data.recentMetrics
    .map(
      (row, index) => `
      <div class="ledger-row">
        <div class="ledger-main">
          <p class="ledger-title" data-testid="channel-label-${index}">${escapeHtml(row.label)}</p>
          <p class="ledger-sub" data-testid="channel-status-${index}">${escapeHtml(row.status)}</p>
        </div>
        <div class="ledger-right">
          <span class="ledger-value" data-testid="channel-value-${index}">${escapeHtml(row.value)}</span>
          <span class="status-pill status-pill--ok" data-testid="channel-change-${index}">${escapeHtml(row.change)}</span>
        </div>
      </div>`
    )
    .join("");

  return `
    <main class="page">
      <header class="masthead">
        <div class="brand">
          <span class="brand-mark brand-mark--cobalt" aria-hidden="true">AA</span>
          <h1 class="brand-name" data-testid="company-name">${escapeHtml(data.companyName)}</h1>
        </div>
        <div class="masthead-meta">
          <span class="nav-link">Overview</span>
          <span class="nav-link">Channels</span>
          <span class="kicker">Weekly Snapshot</span>
        </div>
      </header>

      <div class="analytics-intro">
        <h2 class="analytics-title">Revenue &amp; Acquisition</h2>
        <p class="analytics-sub">Tap any metric, growth figure, or status label to customize this live report.</p>
      </div>

      <section class="kpi-strip" aria-label="Analytics summary">
        <div class="kpi-cell">
          <p class="kpi-label">Monthly Revenue</p>
          <p class="kpi-value" data-testid="metric-revenue">${escapeHtml(data.metrics.revenue)}</p>
        </div>
        <div class="kpi-cell">
          <p class="kpi-label">Active Users</p>
          <p class="kpi-value" data-testid="metric-users">${escapeHtml(data.metrics.activeUsers)}</p>
        </div>
        <div class="kpi-cell">
          <p class="kpi-label">Growth Rate</p>
          <p class="kpi-value kpi-value--positive" data-testid="metric-growth">${escapeHtml(data.metrics.growth)}</p>
        </div>
        <div class="kpi-cell">
          <p class="kpi-label">Goal Status</p>
          <div style="margin-top: 4px;">
            <span class="status-pill status-pill--ok" style="font-size: 13px; padding: 5px 11px;" data-testid="metric-status">${escapeHtml(data.metrics.status)}</span>
          </div>
        </div>
      </section>

      <section class="chart-panel" aria-label="Revenue trend">
        <div class="chart-header">
          <h3 class="section-title">Six-Month Run Rate</h3>
          <p class="chart-caption">Jul through Dec trailing revenue trajectory</p>
        </div>
        <svg class="sparkline" viewBox="0 0 720 180" fill="none" role="img" aria-label="Upward revenue trend curve from July to December">
          <defs>
            <linearGradient id="rl-cobalt-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0B57D0" stop-opacity="0.14"/>
              <stop offset="100%" stop-color="#0B57D0" stop-opacity="0"/>
            </linearGradient>
          </defs>
          <line x1="0" y1="24" x2="720" y2="24" stroke="#DFE3EA" stroke-width="1"/>
          <line x1="0" y1="84" x2="720" y2="84" stroke="#DFE3EA" stroke-width="1"/>
          <line x1="0" y1="144" x2="720" y2="144" stroke="#DFE3EA" stroke-width="1"/>
          <path
            d="M 16 130 C 80 126, 118 112, 160 110 C 218 106, 250 86, 304 88 C 362 90, 404 64, 448 60 C 504 56, 540 46, 588 40 C 632 34, 672 26, 704 22 L 704 144 L 16 144 Z"
            fill="url(#rl-cobalt-area)"
          />
          <path
            d="M 16 130 C 80 126, 118 112, 160 110 C 218 106, 250 86, 304 88 C 362 90, 404 64, 448 60 C 504 56, 540 46, 588 40 C 632 34, 672 26, 704 22"
            stroke="#0B57D0"
            stroke-width="2.25"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="704" cy="22" r="4.5" fill="#FFFFFF" stroke="#0B57D0" stroke-width="2.25"/>
          <g fill="#526073" font-family="Inter, sans-serif" font-size="11" font-weight="500">
            <text x="16" y="168">Jul</text>
            <text x="150" y="168">Aug</text>
            <text x="294" y="168">Sep</text>
            <text x="438" y="168">Oct</text>
            <text x="578" y="168">Nov</text>
            <text x="684" y="168">Dec</text>
          </g>
        </svg>
      </section>

      <section aria-label="Recent channel metrics">
        <div class="section-head">
          <h3 class="section-title">Channel Breakdown</h3>
          <span class="kicker">Trailing 30 Days</span>
        </div>
        <div class="ledger" id="demo-recent-metrics">${rowsHtml}</div>
      </section>
    </main>
    <script>
      (function () {
        var endpoint = window.__RESPLAYER_DEMO_API_URL__;
        function hydrate() {
          fetch(endpoint, { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (!data) return;
              var name = document.querySelector('[data-testid="company-name"]');
              var rev = document.querySelector('[data-testid="metric-revenue"]');
              var users = document.querySelector('[data-testid="metric-users"]');
              var growth = document.querySelector('[data-testid="metric-growth"]');
              var status = document.querySelector('[data-testid="metric-status"]');
              if (name && data.companyName != null) name.textContent = String(data.companyName);
              if (rev && data.metrics && data.metrics.revenue != null) rev.textContent = String(data.metrics.revenue);
              if (users && data.metrics && data.metrics.activeUsers != null) users.textContent = String(data.metrics.activeUsers);
              if (growth && data.metrics && data.metrics.growth != null) growth.textContent = String(data.metrics.growth);
              if (status && data.metrics && data.metrics.status != null) status.textContent = String(data.metrics.status);
              if (Array.isArray(data.recentMetrics)) {
                data.recentMetrics.forEach(function (row, idx) {
                  var l = document.querySelector('[data-testid="channel-label-' + idx + '"]');
                  var s = document.querySelector('[data-testid="channel-status-' + idx + '"]');
                  var v = document.querySelector('[data-testid="channel-value-' + idx + '"]');
                  var c = document.querySelector('[data-testid="channel-change-' + idx + '"]');
                  if (l && row.label != null) l.textContent = String(row.label);
                  if (s && row.status != null) s.textContent = String(row.status);
                  if (v && row.value != null) v.textContent = String(row.value);
                  if (c && row.change != null) c.textContent = String(row.change);
                });
              }
              document.body.setAttribute("data-demo-loaded", "true");
            })
            .catch(function () {});
        }
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", hydrate);
        } else {
          hydrate();
        }
      })();
    </script>`;
}

function renderArticleBody(data: ArticleDemoPayload, imageBase: string): string {
  const pointsHtml = data.keyPoints
    .map(
      (point, index) =>
        `<li><span class="points-idx">0${index + 1}</span><span data-testid="article-point-${index}">${escapeHtml(point)}</span></li>`
    )
    .join("");

  return `
    <main class="page page--narrow">
      <header class="article-masthead">
        <h1 class="article-pub" data-testid="publication-name">${escapeHtml(data.publication)}</h1>
        <span class="kicker">Issue 14</span>
      </header>

      <article>
        <header class="article-header">
          <p class="kicker">Featured Essay</p>
          <h2 class="article-headline" data-testid="article-headline">${escapeHtml(data.headline)}</h2>
          <div class="article-meta">
            <span>By <strong data-testid="article-author">${escapeHtml(data.author)}</strong></span>
            <span data-testid="article-read-time">${escapeHtml(data.readTime)}</span>
          </div>
        </header>

        <figure class="article-figure">
          <img
            class="article-cover"
            src="${escapeHtml(imageBase)}/demo-article-cover.png"
            alt="Sunlit architectural design studio with pale oak drafting table and olive tree"
            width="1344"
            height="756"
          />
          <figcaption class="article-caption">Morning daylight inside the drafting room.</figcaption>
        </figure>

        <div class="article-body">
          <p class="article-summary" data-testid="article-summary">${escapeHtml(data.summary)}</p>

          <section class="points-block" aria-label="Key takeaways">
            <h3 class="kicker">Key Takeaways</h3>
            <ol class="points" id="demo-points">${pointsHtml}</ol>
          </section>

          <div class="cta-box">
            <p class="cta-copy">Tap the headline, author name, or button label to preview editorial copy changes live.</p>
            <button type="button" class="cta-btn" data-testid="article-cta">${escapeHtml(data.cta)}</button>
          </div>
        </div>
      </article>
    </main>
    <script>
      (function () {
        var endpoint = window.__RESPLAYER_DEMO_API_URL__;
        function hydrate() {
          fetch(endpoint, { cache: "no-store" })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
              if (!data) return;
              var pub = document.querySelector('[data-testid="publication-name"]');
              var headline = document.querySelector('[data-testid="article-headline"]');
              var author = document.querySelector('[data-testid="article-author"]');
              var readTime = document.querySelector('[data-testid="article-read-time"]');
              var summary = document.querySelector('[data-testid="article-summary"]');
              var cta = document.querySelector('[data-testid="article-cta"]');
              if (pub && data.publication != null) pub.textContent = String(data.publication);
              if (headline && data.headline != null) headline.textContent = String(data.headline);
              if (author && data.author != null) author.textContent = String(data.author);
              if (readTime && data.readTime != null) readTime.textContent = String(data.readTime);
              if (summary && data.summary != null) summary.textContent = String(data.summary);
              if (cta && data.cta != null) cta.textContent = String(data.cta);
              if (Array.isArray(data.keyPoints)) {
                data.keyPoints.forEach(function (pt, idx) {
                  var li = document.querySelector('[data-testid="article-point-' + idx + '"]');
                  if (li && pt != null) li.textContent = String(pt);
                });
              }
              document.body.setAttribute("data-demo-loaded", "true");
            })
            .catch(function () {});
        }
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", hydrate);
        } else {
          hydrate();
        }
      })();
    </script>`;
}

export function renderDemoHtml(
  preset: DemoPreset = "storefront",
  apiOrigin?: string
): string {
  const cleanOrigin = apiOrigin ? apiOrigin.replace(/\/+$/, "") : "";
  const imageBase = `${cleanOrigin}/images`;
  const dataPath =
    preset === "storefront"
      ? "/api/v1/demo/storefront"
      : `/api/v1/demo/storefront?preset=${encodeURIComponent(preset)}`;
  const dataUrl = `${cleanOrigin}${dataPath}`;
  const previewOrigin = `https://demo-${preset}.resplayer.app`;
  const payload = getDemoPayload(preset);

  const title =
    preset === "analytics"
      ? "Acme Analytics | RespLayer Demo"
      : preset === "article"
        ? "Daily Signal | RespLayer Demo"
        : "ShopExample | RespLayer Demo";

  const bodyHtml =
    preset === "analytics"
      ? renderAnalyticsBody(payload as AnalyticsDemoPayload)
      : preset === "article"
        ? renderArticleBody(payload as ArticleDemoPayload, imageBase)
        : renderStorefrontBody(payload as StorefrontDemoPayload, imageBase);

  return `<!doctype html>
<html lang="en">
<head>
  <script>window.__RESPLAYER_PREVIEW_ORIGIN__=${safeJsonForScript(previewOrigin)};window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview";window.__RESPLAYER_DEMO_API_URL__=${safeJsonForScript(dataUrl)};</script>
  <script src="/api/v1/preview/runtime"></script>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" media="print" onload="this.media='all'" />
  <style>${getSharedStyles()}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}
