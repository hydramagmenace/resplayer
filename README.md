# RespLayer

Client-side website & API override platform built with a zero-server-mutation, consumer-first design:

- **Instant on the web (`/open/`):** Open any public website or 1-tap demo on your phone or computer — zero install, tap to edit, reload with edits saved, and share an edited preview link in one tap.
- **Browser-local persistence:** Saves changes locally in your browser (with automatic `IndexedDB` spillover for large payloads over 64 KB).
- **One-switch preview:** Flip between **My Edits** and **Original** at any time.
- **Browser Helper & optional cloud sync:** Use the extension or mobile helper on logged-in sites, backed by optional Next.js, Prisma, and PostgreSQL sync.

## Fastest Way to Try It: Zero-Install Live Website Editor (`/open/`)

Open RespLayer Studio and launch **`/open/`** directly from the homepage URL launcher or 1-tap demos (**Online Store**, **Analytics Dashboard**, **News Article**):

- **Nothing to install** — works on iPhone, Android, and desktop browsers.
- **Tap, type, save** — edit any visible text, price, or number inside a touch-friendly bottom sheet (phone) or inline popover (desktop).
- **Persists across reloads** — edits are stored safely per target site in your browser and never touch the real website.
- **One-tap share links** — tap **Share** to copy an `/open/...#edits=...` link right away, or grab the short hosted `?s=<token>&client=1` link and tap **Share on WhatsApp** so recipients open your edited view distraction-free on stock Chrome on phones.
- **Read-only & SSRF-protected** — external web previews run through a strict read-only proxy that strips cookies, blocks private/local addresses, and falls back smoothly to the Browser Helper when a site requires login.

## Logged-In Websites & Same-URL Pages

To keep your passwords private, websites you log into are edited **directly inside your own browser** using the Browser Helper (Chrome/Edge/Brave extension, Safari userscript, or Firefox add-on) — never through the read-only `/open/` web preview.

- **Safe on same-URL login screens:** Visual page edits remember both the page path and the original text, so signing out leaves login screens untouched and signing back in automatically brings your edits right back.
- **Unified with Studio:** Edits made in `/open/` sync straight into Studio's **My Edited Websites** list and your connected Browser Helper keyed by the website's real origin — click **Open Site Directly ↗** to view them on the actual site.
- **Try it risk-free:** Open **`/playground/?auth=required`** (same-URL login) or **`/playground/?auth=redirect`** (redirect login) to test signing in, editing API-backed and static text fields, reloading, signing out, and signing back in.

## Monorepo Structure

```text
apps/
  api/          # @resplayer/api       — Next.js App Router API + read-only /api/v1/preview proxy (port 4000)
  studio/       # @resplayer/studio    — Static Next.js export PWA with /open/ Live Editor & /mobile/ setup (port 3000)
  extension/    # @resplayer/extension — Manifest V3 extension, userscript runtime & bookmarklet (dist/ & release/)
packages/
  database/     # @resplayer/database  — Prisma schema, migrations, client, and seed
  shared/       # @resplayer/shared    — Browser-safe types, schemas, matcher, JSON patcher, Auto-Trace, storage, redaction, HAR
  ui/           # @resplayer/ui        — Design tokens, Framer Motion presets, and shared UI components
```

## Quickstart

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Configure PostgreSQL and push Prisma schema
cp apps/api/.env.example apps/api/.env
cp packages/database/.env.example packages/database/.env
pnpm db:migrate
pnpm db:generate
pnpm db:seed

# 3. Run all three surfaces concurrently in development
#    - Next.js API + /api/v1/preview on http://localhost:4000
#    - Static Studio dev server on http://localhost:3000
#    - Extension MV3 hot-reload bundle in apps/extension/dist
pnpm dev

# 4. Try the Zero-Install Live Website Editor
#    Open http://localhost:3000/open/?demo=storefront

# 5. (Optional) Load unpacked extension for logged-in sites in Chrome / Brave / Edge
#    chrome://extensions -> Enable Developer Mode -> Load Unpacked -> apps/extension/dist
```

## Desktop Extension Download & Laptop-to-WhatsApp Share

Download the desktop Chrome extension in one click from Studio without digging through developer menus:

- **Where to download:** Click **Install extension** in the top bar (or open **Get App** at `/mobile/` on the **Desktop** tab, or use the hero **Download Chrome Extension** link on `/`).
- **3-step Chrome install:**
  1. Unzip `resplayer-chrome-mv3.zip`.
  2. Open `chrome://extensions` and turn on Developer mode.
  3. Click **Load unpacked** and choose the unzipped folder.
- **Firefox and Safari packages:** Quiet secondary links alongside the Chrome download provide `resplayer-firefox-mv3.zip` and `resplayer-ios-safari-mv3.zip`.

### Sharing Edits From Laptop to WhatsApp on Phones

1. Edit any public or signed-in page on your laptop using the RespLayer extension (or `/open/` live editor).
2. Click **Share** to mint a short hosted preview link (`/open/?s=<shareToken>&client=1`, valid for 14 days) with automatic fallback to a self-contained `#edits=...` URL if offline. Optionally include a sanitized page snapshot when sharing logged-in views (scripts, event handlers, and password values are stripped before upload).
3. Tap **Share on WhatsApp** to send the link via `wa.me` or click **Copy link** to paste it anywhere.
4. Opening the link on stock Chrome on a phone launches the slim **Clean Client View** (`44px` top bar) with `localStorage`-first edit persistence across reloads, an **Edited / Original** toggle, **Clear saved edits**, and an **Editor** button to reveal full controls.

## Using RespLayer on Phones (`/mobile/`)

- **Zero-Install Web Editor (recommended):** Open `/open/` right from the homepage launcher or **Get App** (`/mobile/`) and tap **Add to Home Screen** to install the Studio PWA.
- **For Websites You're Logged Into:**
  - **iPhone & iPad (Safari):** Install the free **Userscripts** app from the App Store, tap to add `resplayer.user.js`, and enable it in Safari Settings (Mac + Xcode users can also run `apps/extension/scripts/ios-safari-setup.sh`).
  - **Android:** Copy the **1-Tap Quick Editor** bookmarklet for Chrome, or download `resplayer-firefox-mv3.zip` for Firefox / Edge Canary / Kiwi.
  - **Desktop:** Click **Download Chrome Extension** (or **Download for Firefox**) right at the top of the **Desktop** tab, unzip and load unpacked, or copy the local `apps/extension/dist` path when building from source.

Manual downloads (`resplayer.user.js`, `resplayer-firefox-mv3.zip`, bookmarklet) live inside the collapsed **Developer & Manual Downloads** section on `/mobile/`.

To regenerate PWA icons and sync mobile extension release downloads into Studio's static `public/` folder:

```bash
node apps/studio/scripts/generate-pwa-icons.mjs
node apps/studio/scripts/sync-mobile-assets.mjs
```

## Common Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run API, Studio, and Extension watcher concurrently |
| `pnpm build` | Build all packages and apps via Turborepo |
| `pnpm typecheck` | Run TypeScript checks across the workspace |
| `pnpm test` | Run Vitest unit and integration tests |
| `pnpm test:e2e` | Run Playwright end-to-end and accessibility tests |
| `pnpm db:migrate` | Run Prisma development migrations |
| `pnpm db:generate` | Regenerate Prisma Client |
| `pnpm db:seed` | Run idempotent demo seed |
