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
      --bg: #FAF9F7;
      --card: #FFFFFF;
      --surface: #F3F2EE;
      --border: #E6E4DD;
      --ink: #18181B;
      --muted: #52525B;
      --subtle: #71717A;
      --brand: #4F46E5;
      --brand-hover: #4338CA;
      --brand-soft: #EEF2FF;
      --brand-ink: #3730A3;
      --ok-bg: #D1FAE5;
      --ok-ink: #065F46;
      --warn-bg: #FEF3C7;
      --warn-ink: #92400E;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .page {
      max-width: 960px;
      margin: 0 auto;
      padding: 20px 16px 112px;
    }
    .topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding-bottom: 18px;
      margin-bottom: 20px;
      border-bottom: 1px solid var(--border);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-mark {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--brand);
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 15px;
      flex-shrink: 0;
    }
    .brand-name {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--brand-soft);
      color: var(--brand-ink);
      white-space: nowrap;
    }
    .badge-warn {
      background: var(--warn-bg);
      color: var(--warn-ink);
    }
    .badge-ok {
      background: var(--ok-bg);
      color: var(--ok-ink);
    }
    .hero-note {
      margin: 0 0 18px;
      color: var(--muted);
      font-size: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      box-shadow: 0 4px 16px -6px rgba(24, 24, 27, 0.06);
    }
    .label {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--subtle);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .metric {
      margin: 0;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
    }
    .section-title {
      margin: 0 0 12px;
      font-size: 16px;
      font-weight: 650;
      letter-spacing: -0.01em;
    }
    .list {
      display: grid;
      gap: 10px;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
    }
    .row-main {
      min-width: 0;
    }
    .row-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }
    .row-sub {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--muted);
    }
    .row-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .price {
      font-size: 16px;
      font-weight: 700;
      color: var(--ink);
    }
    .cta-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 20px;
      border: 0;
      border-radius: 9999px;
      background: var(--brand);
      color: #FFFFFF;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }
    .cta-btn:hover {
      background: var(--brand-hover);
    }
    .article-shell {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 20px;
      padding: 24px 20px;
      box-shadow: 0 8px 24px -12px rgba(24, 24, 27, 0.08);
    }
    .article-headline {
      margin: 12px 0 12px;
      font-size: clamp(26px, 5vw, 38px);
      line-height: 1.15;
      letter-spacing: -0.03em;
      font-weight: 750;
    }
    .article-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      color: var(--muted);
      font-size: 14px;
      margin-bottom: 18px;
    }
    .article-summary {
      font-size: 17px;
      line-height: 1.6;
      color: var(--ink);
      margin: 0 0 20px;
    }
    .points {
      margin: 0 0 24px;
      padding: 16px 18px 16px 34px;
      background: var(--surface);
      border-radius: 14px;
      color: var(--ink);
      font-size: 15px;
    }
    .points li + li {
      margin-top: 8px;
    }
    .cta-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      padding-top: 18px;
      border-top: 1px solid var(--border);
    }
    @media (min-width: 640px) {
      .page { padding: 32px 24px 112px; }
      .article-shell { padding: 36px 34px; }
    }
  `;
}

function renderStorefrontBody(data: StorefrontDemoPayload): string {
  const itemsHtml = data.items
    .map(
      (item, index) => `
      <div class="row">
        <div class="row-main">
          <p class="row-title" data-testid="item-name-${index}">${escapeHtml(item.name)}</p>
          <p class="row-sub">${item.inStock ? "Ready to ship" : "Backordered"}</p>
        </div>
        <div class="row-right">
          <span class="price" data-testid="item-price-${index}">${escapeHtml(item.price)}</span>
        </div>
      </div>`
    )
    .join("");

  return `
    <main class="page">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">S</span>
          <h1 class="brand-name" data-testid="store-name">${escapeHtml(data.storeName)}</h1>
        </div>
        <span class="badge">Live Demo Store</span>
      </header>
      <p class="hero-note">Tap any number, status badge, or product price to try instant live edits.</p>
      <section class="grid" aria-label="Store metrics">
        <article class="card">
          <p class="label">Revenue Today</p>
          <p class="metric" data-testid="metric-revenue">${escapeHtml(data.metrics.revenue)}</p>
        </article>
        <article class="card">
          <p class="label">Orders</p>
          <p class="metric" data-testid="metric-orders">${escapeHtml(String(data.metrics.orders))}</p>
        </article>
        <article class="card">
          <p class="label">Payout Status</p>
          <div style="margin-top: 6px;">
            <span class="badge badge-warn" style="font-size: 15px; padding: 6px 12px;" data-testid="metric-status">${escapeHtml(data.metrics.status)}</span>
          </div>
        </article>
      </section>
      <section aria-label="Featured products">
        <h2 class="section-title">Featured Products</h2>
        <div class="list" id="demo-items">${itemsHtml}</div>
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
      <div class="row">
        <div class="row-main">
          <p class="row-title" data-testid="channel-label-${index}">${escapeHtml(row.label)}</p>
          <p class="row-sub" data-testid="channel-status-${index}">${escapeHtml(row.status)}</p>
        </div>
        <div class="row-right">
          <span class="price" data-testid="channel-value-${index}">${escapeHtml(row.value)}</span>
          <span class="badge badge-ok" data-testid="channel-change-${index}">${escapeHtml(row.change)}</span>
        </div>
      </div>`
    )
    .join("");

  return `
    <main class="page">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">A</span>
          <h1 class="brand-name" data-testid="company-name">${escapeHtml(data.companyName)}</h1>
        </div>
        <span class="badge">Live Demo Dashboard</span>
      </header>
      <p class="hero-note">Weekly snapshot loaded live — tap any KPI, growth figure, or status label to customize it.</p>
      <section class="grid" aria-label="Analytics summary">
        <article class="card">
          <p class="label">Monthly Revenue</p>
          <p class="metric" data-testid="metric-revenue">${escapeHtml(data.metrics.revenue)}</p>
        </article>
        <article class="card">
          <p class="label">Active Users</p>
          <p class="metric" data-testid="metric-users">${escapeHtml(data.metrics.activeUsers)}</p>
        </article>
        <article class="card">
          <p class="label">Growth Rate</p>
          <p class="metric" style="color: #065F46;" data-testid="metric-growth">${escapeHtml(data.metrics.growth)}</p>
        </article>
        <article class="card">
          <p class="label">Goal Status</p>
          <div style="margin-top: 6px;">
            <span class="badge badge-ok" style="font-size: 15px; padding: 6px 12px;" data-testid="metric-status">${escapeHtml(data.metrics.status)}</span>
          </div>
        </article>
      </section>
      <section aria-label="Recent channel metrics">
        <h2 class="section-title">Recent Metrics</h2>
        <div class="list" id="demo-recent-metrics">${rowsHtml}</div>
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

function renderArticleBody(data: ArticleDemoPayload): string {
  const pointsHtml = data.keyPoints
    .map(
      (point, index) =>
        `<li data-testid="article-point-${index}">${escapeHtml(point)}</li>`
    )
    .join("");

  return `
    <main class="page">
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">D</span>
          <h1 class="brand-name" data-testid="publication-name">${escapeHtml(data.publication)}</h1>
        </div>
        <span class="badge">Live Demo Article</span>
      </header>
      <article class="article-shell">
        <span class="badge badge-ok">Featured Story</span>
        <h2 class="article-headline" data-testid="article-headline">${escapeHtml(data.headline)}</h2>
        <div class="article-meta">
          <span>By <strong data-testid="article-author">${escapeHtml(data.author)}</strong></span>
          <span aria-hidden="true">&middot;</span>
          <span data-testid="article-read-time">${escapeHtml(data.readTime)}</span>
        </div>
        <p class="article-summary" data-testid="article-summary">${escapeHtml(data.summary)}</p>
        <ul class="points" id="demo-points">${pointsHtml}</ul>
        <div class="cta-box">
          <span style="font-size: 14px; color: var(--muted);">Tap the headline, author, or button label to preview copy edits.</span>
          <button type="button" class="cta-btn" data-testid="article-cta">${escapeHtml(data.cta)}</button>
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
  const dataPath =
    preset === "storefront"
      ? "/api/v1/demo/storefront"
      : `/api/v1/demo/storefront?preset=${encodeURIComponent(preset)}`;
  const dataUrl = `${cleanOrigin}${dataPath}`;
  const previewOrigin = `https://demo-${preset}.resplayer.app`;
  const payload = getDemoPayload(preset);

  const title =
    preset === "analytics"
      ? "Acme Analytics — RespLayer Demo"
      : preset === "article"
        ? "Daily Signal — RespLayer Demo"
        : "ShopExample — RespLayer Demo";

  const bodyHtml =
    preset === "analytics"
      ? renderAnalyticsBody(payload as AnalyticsDemoPayload)
      : preset === "article"
        ? renderArticleBody(payload as ArticleDemoPayload)
        : renderStorefrontBody(payload as StorefrontDemoPayload);

  return `<!doctype html>
<html lang="en">
<head>
  <script>window.__RESPLAYER_PREVIEW_ORIGIN__=${safeJsonForScript(previewOrigin)};window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview";window.__RESPLAYER_DEMO_API_URL__=${safeJsonForScript(dataUrl)};</script>
  <script src="/api/v1/preview/runtime"></script>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <style>${getSharedStyles()}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}
