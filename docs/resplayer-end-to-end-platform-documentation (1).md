# RespLayer: Client-Side API & Page Override Platform

> **Working Title:** RespLayer (Effortless Client-Side Page & Response Studio)\
> **Target Audience:** Everyday, non-technical users first (point-and-click simplicity), with an optional hidden *Advanced Mode* for developers and QA engineers.\
> **Architecture:** 3-Tier Hybrid System (Browser Extension Runtime + GitHub Pages Static Studio + Next.js / Prisma / PostgreSQL Cloud Backend)\
> **Core Principle:** Zero server mutation. Every edit lives exclusively in the user's browser storage and is applied seamlessly on load, reload, and refetch—with a single switch to view the original live website at any time.

## 1. Executive Summary & Product Vision

Most modern websites load their visible numbers, text, cards, and lists dynamically from backend APIs. Everyday users—sales reps preparing clean client demos, marketers previewing copy changes, teachers creating clean screenshots, or normal people customizing sites they use daily—often want to change what a website shows in their own browser **without touching the real server or writing a single line of code**.

**RespLayer** makes editing any live website as simple as editing a document, while powering that simplicity with a rock-solid client-side API interception engine under the hood.

### Core Product Guarantees

| Capability | User Experience & Technical Guarantee |
| :--- | :--- |
| **Zero Server Mutation** | The target website's real server and database are never touched. All changes stay strictly on the user's browser. |
| **Point, Click, Type Simplicity** | Normal users never see JSON, APIs, or code. They click any text, number, or card on the page, type what they want, and hit **Save**. |
| **Persists Across Refreshes** | Edits are saved to browser local storage (`localStorage` / `IndexedDB` / `sessionStorage`). Every time the user refreshes or reloads, their customized version loads automatically instead of the server's original data. |
| **One-Switch Live Preview** | A prominent, unmistakable toggle lets users flip between **My Edits** and **Original Site** instantly—or disable specific edits individually—without deleting their saved work. |
| **Named Saved Views (Sessions)** | Users can save multiple versions of the same website (e.g., *"Client Presentation"*, *"Clean View"*, *"Test Numbers"*) and switch between them in one click. |
| **Split Hosting Stack** | Static Web Studio hosted on **GitHub Pages**; Cloud Sync, Accounts & Sharing Backend hosted as a dedicated **Next.js + Prisma + PostgreSQL** service. |

## 2. System Architecture & Component Topology

### Why a 3-Component Architecture Is Required

Because of browser security boundaries (**Same-Origin Policy** and **CORS**), a standalone static website hosted on GitHub Pages cannot directly intercept network requests or read/write `localStorage` belonging to arbitrary third-party websites. To achieve true *"works on any website"* editing while keeping your requested hosting stack, the platform is split into three tightly integrated components:

1. **Client Interceptor & Magic Editor Runtime (Manifest V3 Browser Extension):** Runs directly inside any website tab. Displays a clean, friendly floating toolbar, lets users click-to-edit any visible text or data, automatically maps edits to the underlying API response (or DOM node), and applies saved browser-local overrides before the page renders on reload.
2. **RespLayer Studio (Static Frontend on GitHub Pages):** A fast, zero-server-cost Next.js static export (`output: 'export'`) hosted on GitHub Pages. Acts as the calm, consumer-friendly home hub where users manage their saved sites, switch views, review before/after previews, share links, and adjust preferences.
3. **RespLayer Cloud API (Next.js App Router + Prisma + PostgreSQL):** Dedicated backend handling user accounts, optional cloud backup/sync of saved views across computers, version history ("Undo to yesterday"), and one-click shareable preview links.

### High-Level Architecture Diagram

```mermaid
flowchart TB
    subgraph Browser["User Browser Environment"]
        subgraph TargetTab["Target Website Tab (Any Domain)"]
            MAIN["MAIN World Hook (fetch / XHR / Smart Auto-Trace)"]
            LS["Browser Storage (localStorage / IndexedDB / sessionStorage)"]
            ISO["ISOLATED Content Script (Bridge & Visual Magic Editor)"]
            MAIN <--> LS
            MAIN <--> ISO
        end

        subgraph Ext["RespLayer MV3 Extension"]
            SW["Background Service Worker"]
            HUD["Floating Glass Pill & Click-to-Edit Popover"]
            CS["chrome.storage.local (Cross-Origin Sync)"]
            ISO <--> SW
            HUD <--> SW
            SW <--> CS
        end

        subgraph GHPages["RespLayer Studio (GitHub Pages Static App)"]
            UI["Next.js Static Export (Simple Home Hub & Saved Views)"]
        end

        UI <-->|"externally_connectable / postMessage"| SW
    end

    subgraph Cloud["Backend Infrastructure (Next.js + Prisma)"]
        API["Next.js App Router API (/api/v1/*)"]
        AUTH["Auth & CORS Middleware"]
        PRISMA["Prisma ORM"]
        PG[("PostgreSQL Database")]
        API --> AUTH --> PRISMA --> PG
    end

    UI <-->|"HTTPS JSON (Bearer JWT)"| API
    SW <-->|"Background Delta Sync"| API
    MAIN -.->|"Original Site Mode Only"| Remote["Target Website Backend Server (Unmodified)"]
```

### Interception & Reload Lifecycle

```mermaid
sequenceDiagram
    participant Page as Target Website
    participant Hook as RespLayer MAIN Hook
    participant Store as Browser Local Storage
    participant Server as Target Backend Server

    Page->>Hook: Requests data on load or refresh
    Hook->>Store: Check active Saved View & user toggle
    alt User toggled "Show Original" or rule is paused
        Hook->>Server: Forward real HTTP request
        Server-->>Hook: Return live server data
        Hook-->>Page: Render original website untouched
    else Full Local Override (Ignore Server)
        Store-->>Hook: Return saved local response immediately
        Hook-->>Page: Render user's edited version (Server ignored)
    else Smart Field Patch (JSON Merge)
        Hook->>Server: Forward real HTTP request
        Server-->>Hook: Return live server data
        Hook->>Hook: Swap only the fields the user edited
        Hook-->>Page: Render live page with user's edits blended in
    end
```

## 3. Technology Stack & Monorepo Structure

### Stack Matrix

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Monorepo Orchestration** | `pnpm` Workspaces + `Turborepo` | Shares TypeScript types, Zod schemas, Smart Auto-Trace matcher, and UI design tokens across Extension, Studio, and API. |
| **Frontend Studio (GitHub Pages)** | Next.js (App Router, `output: 'export'`), React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons | Produces a pure static HTML/CSS/JS bundle deployable directly to GitHub Pages with silky 60fps spring animations. |
| **Browser Extension Runtime** | WXT or Vite + CRXJS (Manifest V3), TypeScript, React, Shadow DOM CSS Isolation | Native `document_start` script injection in `MAIN` world; Shadow DOM ensures the floating UI looks identical on every website without CSS conflicts. |
| **Backend API** | Next.js (App Router Route Handlers), TypeScript, Zod | Dedicated API server hosting REST endpoints, auth, and Prisma database access. |
| **Database & ORM** | PostgreSQL 16 + Prisma ORM | Relational integrity for users/saved views/history combined with PostgreSQL `JSONB` for flexible payload storage. |
| **Authentication** | JWT (Short-lived Access Token + Rotating Refresh Token) | Stateless Bearer tokens work seamlessly across both the GitHub Pages origin and the `chrome-extension://` origin. |
| **Testing** | Vitest (Unit), Playwright (Extension + E2E), Axe-Core (Accessibility) | Validates zero-flicker reload interception, WCAG contrast, and keyboard/reduced-motion accessibility. |

### Recommended Monorepo Layout

```text
resplayer/
├── apps/
│   ├── studio/                    # Static Frontend deployed to GitHub Pages
│   │   ├── next.config.mjs        # output: "export", images: { unoptimized: true }
│   │   ├── src/
│   │   │   ├── app/               # Home Hub, Saved Views, Visual Preview, Settings
│   │   │   ├── components/        # Interactive cards, Before/After toggle, Onboarding
│   │   │   └── lib/               # API client, Extension messaging bridge
│   │   └── public/                # .nojekyll, favicon, static assets
│   ├── api/                       # Dedicated Next.js Backend API (Vercel / Railway / VPS)
│   │   ├── src/
│   │   │   ├── app/api/v1/        # Route handlers (auth, sessions, rules, sync, snapshots)
│   │   │   ├── middleware.ts      # CORS (GitHub Pages + Extension IDs), Rate Limiting
│   │   │   └── lib/               # Auth helpers, Prisma singleton, error handler
│   └── extension/                 # Manifest V3 Browser Extension
│       ├── manifest.json          # MV3 permissions, externally_connectable
│       ├── src/
│       │   ├── background/        # Service worker, cloud sync, storage router
│       │   ├── content/
│       │   │   ├── isolated.ts    # Bridges chrome.storage <-> page localStorage
│       │   │   └── main-hook.ts   # Injected at document_start into MAIN world
│       │   ├── hud/               # Shadow-DOM Floating Glass Pill & Magic Click Editor
│       │   └── sidepanel/         # Simple "My Edits" list + optional Advanced Mode
├── packages/
│   ├── database/                  # Prisma schema, migrations, generated client, seed
│   │   └── prisma/schema.prisma
│   ├── shared/                    # Shared types, Zod schemas, URL matcher, JSON patcher, Auto-Tracer
│   └── ui/                        # Shared Design System tokens, motion presets, components
├── .github/workflows/             # CI/CD for GitHub Pages, Next.js API, Extension zip
├── turbo.json
└── pnpm-workspace.yaml
```

## 4. Core Client-Side Interception & Smart Auto-Trace Engine

To make the tool effortless for non-technical users, **all technical complexity is absorbed by the client engine**. Normal users click what they see; the engine automatically figures out how to make that edit survive page refreshes.

### 4.1 How "Magic Click-to-Edit" Connects to Backend API Responses

When a non-technical user clicks a value on a webpage (for example, a price `"$149.00"` or a status badge `"Pending"`) and changes it to `"$99.00"` or `"Approved"`:

1. **Smart Auto-Trace Lookup:** While the page loaded, `main-hook.ts` kept an in-memory ring buffer of recent JSON API responses received by the tab. When the user clicks an element, the **Auto-Tracer** searches those recent JSON responses for exact matches of that text/number value.
2. **Automatic Rule Creation:**
   * **API Match Found (Preferred):** If the value came from an API endpoint (e.g., `GET /api/dashboard/summary` at JSON path `$.metrics.revenue`), RespLayer automatically creates a `JSON_PATCH` (or `FULL_REPLACE`) rule targeting that exact endpoint and field—without ever showing the user a URL or JSON bracket.
   * **Static / SSR Fallback:** If the text was server-rendered HTML with no backing JSON API call, RespLayer automatically saves a `DOM_PATCH` rule using a resilient CSS selector and re-applies it via `MutationObserver` on every refresh.
3. **Zero-Flicker Reload Persistence:** On the next page refresh, `main-hook.ts` runs at `document_start` (before the site's JavaScript executes), reads the active session synchronously from `localStorage` (`__resplayer_v1_session__`), and delivers the modified data immediately.

### 4.2 Browser Storage Tiers (Translated for Normal Users)

| Storage Driver | Plain-English UI Label | Technical Behavior | Quota |
| :--- | :--- | :--- | :--- |
| **`localStorage`** | *"Keep saved on this browser"* | Synchronous `document_start` reads; persists across restarts | \~5 MB |
| **`IndexedDB`** | *(Automatic for large edits)* | Transparently stores large API payloads (>64 KB) without user setup | Hundreds of MB |
| **`sessionStorage`** | *"Temporary (clear when tab closes)"* | Ephemeral sandbox mode for one-off experiments | \~5 MB |
| **`chrome.storage.local`** | *(Automatic cross-tab sync)* | Keeps the Floating Pill, Side Panel, and GitHub Pages Studio in sync | 10 MB+ (`unlimitedStorage`) |

### 4.3 Interception Modes

| Internal Mode | Plain-English Behavior | Network Call to Server? |
| :--- | :--- | :--- |
| **`FULL_REPLACE`** | *"Freeze this section (ignore website updates)"* | **No** — serves saved local data instantly |
| **`JSON_PATCH`** | *"Keep site live, swap only my edits"* | **Yes** — fetches live server data and merges user's edited fields |
| **`DOM_PATCH`** | *"Visual page edit"* | **Yes** — updates rendered text/visibility via `MutationObserver` |
| **`PASS_THROUGH`** | *"Show Original"* | **Yes** — completely bypasses local edits for that item or session |

### 4.4 Core `fetch` & `XMLHttpRequest` Interceptor Pattern

```typescript
// apps/extension/src/content/main-hook.ts
import { matchRule, applyJsonPatch, loadLocalOverride, recordResponseForAutoTrace } from "@resplayer/shared";

interface ActiveSessionSnapshot {
  enabled: boolean;
  livePreviewBypass: boolean;
  sessionId: string;
  rules: SerializedOverrideRule[];
}

const STORAGE_KEY = "__resplayer_v1_session__";

function getSyncSession(): ActiveSessionSnapshot | null {
  try {
    const raw =
      window.sessionStorage.getItem(STORAGE_KEY) ||
      window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ActiveSessionSnapshot) : null;
  } catch {
    return null;
  }
}

const nativeFetch = window.fetch.bind(window);

window.fetch = async function patchedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
  const bodyText = typeof init?.body === "string" ? init.body : undefined;

  const session = getSyncSession();

  // 1. Respect "Show Original" toggle or paused state
  if (!session || !session.enabled || session.livePreviewBypass) {
    const liveRes = await nativeFetch(input, init);
    recordResponseForAutoTrace(url, method, liveRes.clone());
    return liveRes;
  }

  // 2. Match against active session rules
  const matched = matchRule(session.rules, { url, method, bodyText });

  if (!matched || !matched.enabled || matched.mode === "PASS_THROUGH") {
    const liveRes = await nativeFetch(input, init);
    recordResponseForAutoTrace(url, method, liveRes.clone());
    return liveRes;
  }

  // 3. FULL_REPLACE: Ignore remote server completely and serve browser-local data
  if (matched.mode === "FULL_REPLACE") {
    const localPayload = await loadLocalOverride(matched.id, matched.inlinePayload);
    const headers = new Headers(matched.responseHeaders || { "content-type": "application/json" });
    headers.set("x-resplayer-override", "LOCAL_FULL_REPLACE");

    return new Response(
      typeof localPayload === "string" ? localPayload : JSON.stringify(localPayload),
      { status: matched.statusCode ?? 200, headers }
    );
  }

  // 4. JSON_PATCH: Fetch live response, blend user's edited fields, return patched copy
  if (matched.mode === "JSON_PATCH") {
    const liveRes = await nativeFetch(input, init);
    recordResponseForAutoTrace(url, method, liveRes.clone());
    try {
      const liveJson = await liveRes.clone().json();
      const patchData = await loadLocalOverride(matched.id, matched.inlinePayload);
      const patchedJson = applyJsonPatch(liveJson, patchData);

      const headers = new Headers(liveRes.headers);
      headers.set("x-resplayer-override", "LOCAL_JSON_PATCH");
      headers.delete("content-length");

      return new Response(JSON.stringify(patchedJson), {
        status: matched.statusCode ?? liveRes.status,
        headers,
      });
    } catch {
      return liveRes;
    }
  }

  return nativeFetch(input, init);
};
```

## 5. Database Design (Prisma + PostgreSQL)

The PostgreSQL database powers optional cloud sync, undo history, and shareable read-only views.

### Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ WorkspaceMember : "belongs to"
    Workspace ||--o{ WorkspaceMember : "has"
    Workspace ||--o{ TargetOrigin : "tracks"
    TargetOrigin ||--o{ OverrideSession : "contains"
    OverrideSession ||--o{ OverrideRule : "defines"
    OverrideRule ||--o{ RuleRevision : "tracks history"
    OverrideSession ||--o{ SharedSnapshot : "publishes"
    User ||--o{ RefreshToken : "authenticates with"
```

### Complete `schema.prisma` Specification

```prisma
// packages/database/prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum WorkspaceRole {
  OWNER
  EDITOR
  VIEWER
}

enum StorageDriver {
  LOCAL_STORAGE
  INDEXED_DB
  SESSION_STORAGE
}

enum MatchType {
  EXACT
  GLOB
  REGEX
  GRAPHQL_OPERATION
}

enum OverrideMode {
  FULL_REPLACE
  JSON_PATCH
  DOM_PATCH
  PASS_THROUGH
}

model User {
  id            String            @id @default(cuid())
  email         String            @unique
  passwordHash  String
  displayName   String?
  avatarUrl     String?
  createdAt     DateTime          @default(now())
  updatedAt     DateTime          @updatedAt

  memberships   WorkspaceMember[]
  refreshTokens RefreshToken[]
  createdRules  OverrideRule[]    @relation("RuleAuthor")
}

model RefreshToken {
  id         String   @id @default(cuid())
  userId     String
  tokenHash  String   @unique
  deviceName String?
  expiresAt  DateTime
  revokedAt  DateTime?
  createdAt  DateTime @default(now())

  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

model Workspace {
  id        String            @id @default(cuid())
  name      String
  slug      String            @unique
  createdAt DateTime          @default(now())
  updatedAt DateTime          @updatedAt

  members   WorkspaceMember[]
  origins   TargetOrigin[]
}

model WorkspaceMember {
  id          String        @id @default(cuid())
  workspaceId String
  userId      String
  role        WorkspaceRole @default(OWNER)
  joinedAt    DateTime      @default(now())

  workspace   Workspace     @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  user        User          @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([workspaceId, userId])
}

model TargetOrigin {
  id          String            @id @default(cuid())
  workspaceId String
  origin      String            // e.g., "https://shop.example.com"
  label       String?           // Friendly name e.g., "My Online Store"
  faviconUrl  String?           // Shown on consumer dashboard cards
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt

  workspace   Workspace         @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  sessions    OverrideSession[]

  @@unique([workspaceId, origin])
}

model OverrideSession {
  id                String           @id @default(cuid())
  originId          String
  name              String           // Plain-English name e.g., "Client Demo"
  description       String?
  isEnabled         Boolean          @default(true)
  livePreviewBypass Boolean          @default(false)
  storageDriver     StorageDriver    @default(LOCAL_STORAGE)
  version           Int              @default(1)
  createdAt         DateTime         @default(now())
  updatedAt         DateTime         @updatedAt

  origin            TargetOrigin     @relation(fields: [originId], references: [id], onDelete: Cascade)
  rules             OverrideRule[]
  snapshots         SharedSnapshot[]

  @@index([originId, isEnabled])
}

model OverrideRule {
  id               String         @id @default(cuid())
  sessionId        String
  authorId         String?
  name             String         // Friendly label e.g., "Changed Header Price"
  originalPreview  String?        // Human-readable "Before" value for UI cards
  editedPreview    String?        // Human-readable "After" value for UI cards
  enabled          Boolean        @default(true)
  priority         Int            @default(100)
  mode             OverrideMode   @default(JSON_PATCH)

  matchType        MatchType      @default(GLOB)
  urlPattern       String
  httpMethod       String         @default("ANY")
  graphqlOperation String?

  statusCode       Int            @default(200)
  responseHeaders  Json?
  payload          Json?
  latencyMs        Int            @default(0)

  domSelector      String?
  domPatch         Json?

  version          Int            @default(1)
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  session          OverrideSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  author           User?           @relation("RuleAuthor", fields: [authorId], references: [id], onDelete: SetNull)
  revisions        RuleRevision[]

  @@index([sessionId, enabled, priority])
}

model RuleRevision {
  id              String       @id @default(cuid())
  ruleId          String
  versionNumber   Int
  snapshotPayload Json
  changeNote      String?
  createdAt       DateTime     @default(now())

  rule            OverrideRule @relation(fields: [ruleId], references: [id], onDelete: Cascade)

  @@unique([ruleId, versionNumber])
}

model SharedSnapshot {
  id          String          @id @default(cuid())
  sessionId   String
  shareToken  String          @unique
  title       String
  frozenRules Json
  expiresAt   DateTime?
  createdAt   DateTime        @default(now())

  session     OverrideSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
}
```

## 6. Next.js Backend API Specification

The backend runs as a dedicated Next.js App Router deployment (`apps/api`) with strict CORS support for both your GitHub Pages Studio and the browser extension.

### 6.1 REST Endpoint Contract

| Method | Endpoint | Purpose | Auth Required |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Create account + default personal workspace | No |
| `POST` | `/api/v1/auth/login` | Issue Access JWT (15m) + Refresh Token (30d) | No |
| `POST` | `/api/v1/auth/refresh` | Rotate refresh token and issue new Access JWT | Refresh Token |
| `GET` | `/api/v1/origins` | List all websites the user has edited | Yes |
| `POST` | `/api/v1/origins` | Register a website origin + favicon | Yes |
| `GET` | `/api/v1/origins/:originId/sessions` | List all Saved Views and edits for a website | Yes |
| `POST` | `/api/v1/sessions` | Create a new Saved View | Yes |
| `PATCH` | `/api/v1/sessions/:sessionId` | Toggle Active/Original mode or storage preference | Yes |
| `POST` | `/api/v1/sessions/:sessionId/rules` | Save a new click-edit or API rule | Yes |
| `PATCH` | `/api/v1/rules/:ruleId` | Update an edit; automatically records a `RuleRevision` | Yes |
| `POST` | `/api/v1/rules/:ruleId/rollback/:version` | One-click Undo to a previous version | Yes |
| `POST` | `/api/v1/sync/delta` | Offline-first bi-directional sync with optimistic locking | Yes |
| `POST` | `/api/v1/sessions/:sessionId/share` | Create a shareable read-only link for friends/teammates | Yes |
| `GET` | `/api/v1/snapshots/:shareToken` | Fetch a shared Saved View for 1-click browser import | No |

### 6.2 CORS Middleware for GitHub Pages + Browser Extension

```typescript
// apps/api/src/middleware.ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ALLOWED_ORIGINS = new Set([
  process.env.GITHUB_PAGES_ORIGIN,
  process.env.CUSTOM_STUDIO_ORIGIN,
  `chrome-extension://${process.env.CHROME_EXTENSION_ID}`,
  "http://localhost:3000",
]);

export function middleware(request: NextRequest) {
  const origin = request.headers.get("origin") || "";
  const isAllowed = ALLOWED_ORIGINS.has(origin);

  if (request.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": isAllowed ? origin : "",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Client-Version",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  const response = NextResponse.next();
  if (isAllowed) {
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
  }
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
```

## 7. UI/UX Benchmark Research & Consumer-First Philosophy

Because RespLayer's primary users are **everyday, non-technical people**, adopting a stereotypical dark "developer DevTools" interface would immediately intimidate them and cause drop-off. Instead, we researched four of the most widely praised software interfaces in the world and extracted the exact design logic that makes complex tools feel effortless, calm, and joyful.

### 7.1 Benchmark Research Matrix

| Reference Product | Why It Is Universally Praised | Specific Design Pattern We Adopt in RespLayer | What We Intentionally Avoid |
| :--- | :--- | :--- | :--- |
| **Arc Browser (Boosts)** | Widely celebrated for making local website customization playful, human, and accessible to non-coders through floating controls, soft gradients, and direct point-and-click editing ("Zap"). | **Floating Frosted-Glass Pill HUD** that hovers unobtrusively over any webpage, plus direct **Click-to-Edit** highlighting with instant visual delight. | Overly quirky/experimental navigation that breaks familiar mental models for less tech-savvy users. |
| **Stripe** | Praised for **progressive disclosure of complexity**—absorbing backend complexity so the user always sees the simplest path first, backed by high-trust typography and calm conversion flows. | **Progressive Disclosure:** Surface only *"Edit Page"*, *"My Edits"*, and *"Show Original"* on the first layer. Tuck JSON/headers/status codes behind an optional *"Advanced Mode"* toggle. | Developer-centric dark bento grids and monospace-heavy dashboards on the default consumer screen. |
| **Linear** | Revered for **sub-100ms responsiveness**, purposeful spring micro-interactions, glassmorphic depth, and sequential staged user flows that eliminate decision fatigue. | **Staged 1-2-3 flows** and tactile **spring micro-animations** (buttons compress on tap, switches glide smoothly, panels enter/exit with spatial continuity). | High-density keyboard-shortcut-first layouts that assume technical power-user habits. |
| **Apple HIG & Notion** | Gold standard for **clarity, deference, and warmth**—generous whitespace, plain human language, high legibility, and an interface that fades back so the user's content shines. | **Warm Light-First Default Theme**, generous breathing room on a strict `4px / 8px` grid, zero technical jargon, and calm, reassuring undo states. | Cluttered multi-panel toolbars or dense tables with technical metadata columns. |

### 7.2 Plain-English Vocabulary Standard (Zero-Jargon Rule)

Every button, tooltip, and status badge in the default UI **must** use everyday language. Technical terms are strictly forbidden outside of *Advanced Mode*.

| Internal Engineering Concept | Never Show This to Normal Users | Always Show This Instead |
| :--- | :--- | :--- |
| `OverrideSession` | *"Session Config / Profile"* | **Saved View** |
| `OverrideRule` | *"API Intercept Rule / JSON_PATCH"* | **Edit** (e.g., *"Changed `$149` to `$99`"*) |
| `livePreviewBypass = true` | *"Pass-Through / Bypass Proxy"* | **Show Original** (toggle switch) |
| `FULL_REPLACE` | *"Mock Response / Ignore Origin"* | **Lock My Edit** *(stays even if site updates)* |
| `localStorage` | *"Local Storage Driver"* | **Saved on this browser** |
| `sessionStorage` | *"Session Storage Ephemeral"* | **Temporary (clears when tab closes)** |
| `RuleRevision` | *"Revision Diff / Rollback"* | **History / Undo** |
| `SharedSnapshot` | *"Export JSON Schema"* | **Share a Copy** |

### 7.3 The 3-Step "Magic Edit" User Journey (Zero Learning Curve)

A first-time user should complete their first persistent edit in **under 20 seconds** without reading a manual.

```mermaid
flowchart LR
    A["1. Open Any Website"] --> B["2. Click Floating 'Edit Page' Pill"]
    B --> C["3. Hover & Click Any Text or Number"]
    C --> D["4. Type New Value & Press Enter"]
    D --> E["5. Saved Automatically to Browser"]
    E --> F["Refresh Page Anytime (Edits Stay)"]
    E --> G["Flip 1 Switch to 'Show Original'"]
```

## 8. World-Class Design System Specification

This design system synthesizes **Apple/Notion's warm clarity**, **Arc's tactile floating glass**, **Stripe's trust-first hierarchy**, and **Linear's silky motion physics**.

### 8.1 Color Palette Tokens (Light-First Default + Optional Soft Dark Mode)

Light mode is the **default** because warm light surfaces feel significantly more approachable and trustworthy to non-technical users. Every text/surface pair meets **WCAG 2.1 AA (≥ 4.5:1)** or **AAA (≥ 7:1)** contrast.

#### Light Mode (Default — Warm Alabaster & Electric Indigo)

| Token Name | Hex Value | Visual Role |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FAF9F7` | Main studio background (warm paper off-white—never harsh clinical `#FFFFFF`) |
| `--bg-surface` | `#FFFFFF` | Elevated cards, modals, and popover panels |
| `--bg-subtle` | `#F3F2EE` | Secondary containers, pill tracks, hover surfaces |
| `--border-hairline` | `#E6E4DD` | Crisp 1px borders separating cards and rows |
| `--text-primary` | `#18181B` | Primary headlines and body copy (16.4:1 contrast on canvas) |
| `--text-secondary` | `#52525B` | Descriptions, timestamps, helper labels (7.2:1 contrast) |
| `--text-muted` | `#71717A` | Subtle captions and inactive icons |
| `--brand-primary` | `#4F46E5` | Primary action buttons (*"Edit Page"*, *"Save"*), active highlights |
| `--brand-primary-hover` | `#4338CA` | Hover state for primary buttons |
| `--brand-glow` | `rgba(79, 70, 229, 0.14)` | Soft focus ring & Magic Edit hover outline on target page elements |
| `--state-edited` | `#D97706` | Warm amber pill badge indicating **"Your Edits Active"** |
| `--state-edited-bg` | `#FEF3C7` | Soft amber tint for active-edit banners |
| `--state-original` | `#059669` | Calm emerald badge indicating **"Showing Original Site"** |
| `--state-original-bg` | `#D1FAE5` | Soft emerald tint for original-site state |
| `--state-danger` | `#E11D48` | Delete / reset actions (always paired with instant Undo toast) |

#### Soft Dark Mode (Optional User Preference)

| Token Name | Hex Value | Visual Role |
| :--- | :--- | :--- |
| `--bg-canvas-dark` | `#0F1117` | Deep warm charcoal canvas |
| `--bg-surface-dark` | `#171923` | Elevated cards and floating panels |
| `--border-hairline-dark` | `rgba(255, 255, 255, 0.08)` | Subtle luminous hairline border |
| `--text-primary-dark` | `#F4F4F5` | Crisp primary text |
| `--text-secondary-dark` | `#A1A1AA` | Supporting labels |
| `--brand-primary-dark` | `#6366F1` | Luminous indigo primary CTA |

#### Floating Glassmorphism Formula (Arc / Apple Inspired HUD)

Used for the in-page floating pill and inline edit popover so they sit gracefully on top of *any* website (light or dark):

```css
.resplayer-glass-pill {
  background: rgba(255, 255, 255, 0.84);
  backdrop-filter: blur(18px) saturate(180%);
  -webkit-backdrop-filter: blur(18px) saturate(180%);
  border: 1px solid rgba(24, 24, 27, 0.08);
  box-shadow:
    0 12px 32px -8px rgba(15, 23, 42, 0.14),
    0 2px 6px -1px rgba(15, 23, 42, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  border-radius: 9999px;
}
```

### 8.2 Typography System

Pair a friendly, modern geometric display font with the gold-standard screen UI typeface for effortless scannability:

| Role | Font Family | Size / Line-Height | Weight | Tracking | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero / Display** | `Plus Jakarta Sans` | `36px / 44px` | `700` | `-0.025em` | Onboarding welcome, GitHub Pages Studio hero |
| **Page Title** | `Plus Jakarta Sans` | `24px / 32px` | `700` | `-0.02em` | Website view title (e.g., *"My Amazon Edits"*) |
| **Card Title** | `Plus Jakarta Sans` | `16px / 24px` | `600` | `-0.01em` | Saved View cards, Edit item titles |
| **Body / Controls** | `Inter` | `15px / 22px` | `400 / 500` | `0em` | Buttons, explanations, inline edit inputs |
| **Micro / Badges** | `Inter` | `12px / 16px` | `600` | `+0.01em` | Status pills (*"3 Edits Active"*, *"Original"*) |
| **Advanced Only** | `JetBrains Mono` | `13px / 20px` | `400` | `0em` | Hidden unless user enables *Advanced Mode* |

### 8.3 Spacing, Layout Grid & Border Radii

* **Strict `4px / 8px` Spatial Rhythm:** Every margin, padding, and gap must be a multiple of `4px` (`4, 8, 12, 16, 20, 24, 32, 48, 64`).
* **Generous Whitespace Rule:** Studio dashboard cards use `24px` internal padding and `20px` grid gutters. Max content width is `1040px` centered so the eye never scans awkwardly across ultra-wide screens.
* **Tactile Border Radii:**
  * Floating pills & toggle switches: `9999px` (full capsule)
  * Primary cards & modals: `16px` (soft modern squircle feel)
  * Inputs & buttons: `10px`
  * Small status badges & inline highlight boxes: `8px`

### 8.4 Animation & Motion Choreography System

Grounded in the core principles of natural UI motion (**Purpose, Timing, Easing, Spatial Logic, Choreography, Interruptibility, and Consistency**):

1. **Instant Feedback (`< 100ms`):** Every button press, toggle flip, and element click responds immediately (`transform: scale(0.97)` on press) so the interface feels physically alive.
2. **Fast, Natural Durations (`150ms–320ms`):** Routine transitions stay between `150ms` and `320ms`. Nothing ever makes the user wait.
3. **Exits Faster Than Entrances:** Closing popovers and dismissing toasts run **25% faster** than opening them, because the user's attention has already moved on.
4. **Spring Physics & Easing (Never Linear):** Linear animations feel robotic. Use Framer Motion spring presets or custom cubic-bezier curves.
5. **GPU-Only Properties:** Animate **only** `transform` and `opacity` (never `width`, `height`, or `top`) to guarantee locked 60fps/120fps motion with zero layout jank.
6. **Reduced Motion Compliance:** Automatically respect `@media (prefers-reduced-motion: reduce)` by swapping spatial slides/bounces for instant `120ms` opacity crossfades.

#### Exact Motion Tokens & Framer Motion Presets

| Interaction | Duration / Physics | Curve / Spring Spec | Visual Behavior |
| :--- | :--- | :--- | :--- |
| **Button Tap / Press** | `90ms` | `cubic-bezier(0.2, 0, 0, 1)` | Tactile `scale(0.97)` compress on pointer down, crisp spring release |
| **My Edits ↔ Original Switch** | Spring | `{ type: "spring", stiffness: 520, damping: 32 }` | Thumb glides smoothly across track; badge color crossfades (`180ms`) |
| **Floating Pill Expand** | Spring | `{ type: "spring", stiffness: 420, damping: 30 }` | Morphs cleanly from compact status pill into action toolbar (`layoutId`) |
| **Magic Edit Popover Open** | `200ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | Scales `0.95 → 1.0`, translates `Y: 6px → 0`, fades `0 → 1` right above clicked text |
| **Magic Edit Popover Close** | `140ms` | `cubic-bezier(0.4, 0, 1, 1)` | Exits 30% faster: fades `1 → 0`, scales `1.0 → 0.97` |
| **Saved Checkmark Toast** | `240ms` | Spring (`stiffness: 480, damping: 28`) | Slides up from bottom-center with animated SVG checkmark stroke + **"Undo"** button |
| **Dashboard Card Grid Load** | `260ms` + `35ms` stagger | `cubic-bezier(0.16, 1, 0.3, 1)` | Cards enter in a subtle, calm wave (`35ms` offset per card, capped at 5 cards) |
| **Page Element Hover Outline** | `120ms` | `ease-out` | Smooth magnetic highlight box glides to follow hovered text/card on the target site |

### 8.5 Screen-by-Screen Consumer UX Blueprint

#### A. In-Page Floating Glass Pill (On Any Target Website)

* **Resting State:** A tiny, draggable frosted-glass capsule docked at the bottom-right showing a pulsing amber dot + **"3 Edits Active"** (or green dot + **"Original"**). Clicking expands it smoothly.
* **Expanded State:** Contains only **four crystal-clear controls**:
  1. **Edit Page** (Primary Indigo button — activates Magic Click-to-Edit crosshair).
  2. **My Edits / Original** (One-tap segmented pill switch to instantly compare edited vs. real site).
  3. **Saved View Dropdown** (Switch between *"Client Demo"*, *"Clean View"*, or *"+ New View"*).
  4. **Open Studio** (Opens full GitHub Pages dashboard in a new tab).

#### B. Inline "Magic Edit" Popover (When User Clicks Text or a Number)

* Appears cleanly right above the clicked element without covering it.
* Shows a single clean text box pre-filled with the current text, plus a subtle label underneath: *"Original: \$149.00"*.
* Two simple options below:
  * **Save** (Primary button / Enter key)
  * **Reset to Original** (Subtle ghost link)
* One optional checkbox: *"Keep even if this website updates"* (maps silently to `FULL_REPLACE` vs. `JSON_PATCH`).

#### C. GitHub Pages Static Studio (Consumer Home Hub)

* **Hero Status Strip:** Shows a friendly greeting, live **"Extension Connected"** green indicator (or a 1-click **"Install Free Extension"** card if not yet installed), and a quick search bar.
* **My Edited Websites Grid:** Clean visual cards with each website's real favicon, friendly name (e.g., *"ShopExample"*), number of active edits, a direct **On / Off toggle**, and a **"Before → After"** preview list of what was changed (e.g., `"$149.00" → "$99.00"`).
* **20-Second Interactive Sandbox on the Landing Page:** On the GitHub Pages home page itself, first-time visitors can try clicking and editing a live sample card *right on the landing page* (before even installing the extension) so they understand the product in 5 seconds!
* **Settings & Optional Advanced Mode:** At the bottom of Settings, a single toggle **"Enable Advanced Developer Mode"** unlocks raw API endpoint rules, Monaco JSON editing, HTTP status simulation, and HAR import/export—keeping the default experience 100% clutter-free.

### 8.6 GitHub Pages Static Export Configuration

```javascript
// apps/studio/next.config.mjs
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
```

> **Routing Tip for GitHub Pages:** Use query parameters (`/site/?origin=example.com&view=demo`) rather than server-dependent dynamic segments so every screen exports cleanly to static HTML on GitHub Pages. Include an empty `public/.nojekyll` file so `_next/` assets load reliably.

## 9. Security, Privacy & Safeguards

1. **Client-Side Secret Redaction Before Cloud Sync:** Before any captured API payload is saved to the Next.js backend, the extension automatically strips `Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, and token-shaped strings.
2. **Unmistakable Visual Indicator:** Whenever local edits are active on a tab, the floating pill displays an amber **"Edits Active"** dot and the browser toolbar icon shows a subtle amber badge—so users never confuse their local edits with real live server data.
3. **CSP-Safe Injection & Shadow DOM Isolation:** Uses MV3 `world: "MAIN"` scripting (safe under strict Content Security Policies) and mounts all floating UI inside a closed **Shadow DOM** root so target-site CSS can never break RespLayer's layout, and RespLayer's styles never leak onto the website.
4. **No Account Required to Start:** Everyday users can install the extension, edit websites, and keep changes saved in browser `localStorage` **immediately with zero sign-up**. Account creation is only offered if they want cloud backup across devices or shareable links.
5. **Safe Text Rendering:** Visual DOM edits default strictly to `textContent` (never raw `innerHTML`) to prevent self-XSS when importing a friend's shared view.

## 10. Testing Strategy & Quality Assurance

| Test Layer | Tooling | What It Validates |
| :--- | :--- | :--- |
| **Shared Engine Unit Tests** | Vitest | Smart Auto-Trace value-to-JSON-path lookup, Glob/Regex URL matching, RFC 7396 JSON Merge Patch, IndexedDB overflow, secret redaction. |
| **Backend API Integration Tests** | Vitest + Prisma + Test PostgreSQL | Auth token rotation, workspace RBAC isolation, revision undo history, `409 Conflict` sync resolution, CORS headers. |
| **Extension & Reload E2E Tests** | Playwright (`--load-extension`) | Simulates a non-technical user clicking text on a live SPA, typing a change, refreshing the page (`page.reload()`), verifying the edit persists with zero flicker, and flipping *"Show Original"* to restore live data. |
| **Usability & Accessibility Audit** | Axe-Core + Reduced-Motion tests | Verifies WCAG ≥ 4.5:1 contrast across all tokens, full keyboard navigation, and `prefers-reduced-motion` compliance. |

## 11. CI/CD & Deployment Pipeline

### GitHub Actions Workflows

1. **Frontend Studio to GitHub Pages (`.github/workflows/deploy-studio.yml`):**
   * Triggers on push to `main` touching `apps/studio/**` or `packages/**`.
   * Builds `apps/studio` static export (`apps/studio/out`) and deploys via `actions/deploy-pages`.
2. **Next.js API + Prisma Migrations (`.github/workflows/deploy-api.yml`):**
   * Runs typecheck, Vitest suite, and `pnpm --filter @resplayer/database prisma migrate deploy` against production PostgreSQL (Neon, Supabase, or Railway).
   * Deploys `apps/api` to Vercel, Railway, or Docker container.
3. **Browser Extension Release (`.github/workflows/build-extension.yml`):**
   * Packages production Chrome MV3 and Firefox MV3 `.zip` bundles onto GitHub Releases.

### Environment Variables Reference

| Variable | Service | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | `apps/api`, `packages/database` | PostgreSQL connection string (`postgresql://user:pass@host:5432/resplayer?sslmode=require`) |
| `JWT_ACCESS_SECRET` | `apps/api` | 256-bit secret for short-lived access tokens |
| `JWT_REFRESH_SECRET` | `apps/api` | 256-bit secret for rotating refresh tokens |
| `GITHUB_PAGES_ORIGIN` | `apps/api` | Allowed CORS origin for the static Studio (e.g., `https://username.github.io`) |
| `CHROME_EXTENSION_ID` | `apps/api`, `apps/studio` | Published extension ID for CORS and `externally_connectable` messaging |
| `NEXT_PUBLIC_API_URL` | `apps/studio`, `apps/extension` | Base URL of the deployed Next.js API |
| `NEXT_PUBLIC_BASE_PATH` | `apps/studio` | GitHub Pages repository subpath (or empty string for custom domain) |

## 12. Phased Implementation Roadmap

### Phase 1: Effortless Local Editing MVP (Weeks 1–2)

* Scaffold pnpm + Turborepo monorepo (`packages/shared`, `packages/ui`, `apps/extension`).
* Build `MAIN` world `fetch` / `XMLHttpRequest` interceptor + **Smart Auto-Trace** engine + synchronous `localStorage` / `IndexedDB` persistence.
* Build the Shadow-DOM **Floating Glass Pill** and **Inline Magic Edit Popover** with spring animations and the **My Edits ↔ Original** switch.
* **Exit Criteria:** A non-technical tester opens any dynamic website, clicks a number, edits it, refreshes the page, and sees their edit stay automatically with zero server changes.

### Phase 2: GitHub Pages Static Studio & Interactive Sandbox (Weeks 3–4)

* Build `apps/studio` with Next.js (`output: 'export'`) using the warm light-first design system, Framer Motion choreography, and an interactive **"Try It Live"** demo card on the homepage.
* Connect the GitHub Pages Studio to the MV3 Extension via `externally_connectable` messaging.
* Add simple *"Before → After"* edit cards, Saved View switching, and the optional hidden *"Advanced Mode"* toggle.
* Deploy automatically to GitHub Pages via GitHub Actions.

### Phase 3: Next.js Backend, Prisma & PostgreSQL Cloud Sync (Weeks 5–6)

* Implement `packages/database` Prisma schema and PostgreSQL migrations.
* Build `apps/api` Next.js App Router endpoints (Auth, Origins, Saved Views, Edits, History Undo, Delta Sync) with CORS middleware.
* Wire optional cloud sign-in and background delta sync with automatic secret redaction.

### Phase 4: One-Click Sharing, Polish & Store Launch (Weeks 7–8)

* Launch **Share a Copy** (`SharedSnapshot`) links so users can send their customized view to a friend or colleague for 1-click preview.
* Run usability testing with 5–10 non-technical users to polish micro-copy, animation timing, and edge-case SPA sites.
* Complete Playwright E2E suite and publish to Chrome Web Store & Firefox Add-ons.

## 13. Developer Quickstart Checklist

```bash
# 1. Clone and install workspace dependencies
pnpm install

# 2. Configure PostgreSQL and push Prisma schema
cp apps/api/.env.example apps/api/.env
pnpm --filter @resplayer/database prisma migrate dev --name init
pnpm --filter @resplayer/database prisma generate

# 3. Run all three surfaces concurrently in development
#    - Next.js API on http://localhost:4000
#    - Static Studio dev server on http://localhost:3000
#    - Extension MV3 hot-reload bundle in apps/extension/dist
pnpm dev

# 4. Load unpacked extension in Chrome / Brave / Edge
#    Navigate to chrome://extensions -> Enable Developer Mode -> Load Unpacked -> apps/extension/dist
```