# RespLayer on Phones & Tablets

RespLayer works on iPhone, iPad, and Android phones with touch-friendly `44px+` controls, slide-up bottom sheets, keyboard-aware spacing, and an in-page **My Edits** drawer — no desktop browser needed.

---

## Option 1: iPhone & iPad Safari (Recommended — No Mac Required)

Use the free **Userscripts** (or **Stay**) extension from the App Store with our universal userscript:

1. Install **Userscripts** (free, open source) or **Stay** from the iOS App Store.
2. Open **Settings → Safari → Extensions → Userscripts** and enable it, granting access to websites.
3. Download [`release/resplayer.user.js`](./release/resplayer.user.js) to your iPhone/iPad Files folder configured as the Userscripts directory (or import it into Stay).
4. Visit any webpage in Safari and reload. You will see the floating **RespLayer** pill.
5. Tap the pill → **Edit Page** → tap any text or number → save in the slide-up bottom sheet.
6. Tap **Edits** in the expanded pill to open the **My Edits** drawer, switch **Saved Views**, toggle **My Edits / Original**, pause or remove edits, or pick **Saved on this browser** vs **Temporary (clears when tab closes)**.

### Optional: Native iOS Safari Web Extension (Mac + Xcode)

If you have a Mac with Xcode installed, you can compile the MV3 bundle as a native Safari Web Extension:

```bash
pnpm --filter @resplayer/extension build
pnpm --filter @resplayer/extension zip
./apps/extension/scripts/ios-safari-setup.sh
```

This unpacks `release/resplayer-ios-safari-mv3.zip` (with Safari-compatible manifest — no `side_panel`/`sidePanel` declarations, preserving `document_start` `MAIN`/`ISOLATED` scripts) and runs `xcrun safari-web-extension-converter`.

---

## Option 2: Firefox for Android (Full MV3 Extension)

Our Firefox bundle declares `browser_specific_settings.gecko_android.strict_min_version = "121.0"` and works natively on Firefox for Android:

1. Install **Firefox for Android** (version 121 or newer; Nightly or custom add-on collection support for unsigned zips).
2. Download [`release/resplayer-firefox-mv3.zip`](./release/resplayer-firefox-mv3.zip).
3. Load the extension (via Firefox Nightly debug menu / `about:debugging` over USB, or your signed AMO listing).
4. Open any webpage to see the floating glass pill and in-page **My Edits** drawer.

---

## Option 3: Edge Canary / Kiwi Browser on Android

Chromium-based Android browsers with extension support can load our full MV3 build:

- **Kiwi Browser / Edge Canary**: Open Extensions → enable Developer mode → load [`release/resplayer-chrome-mv3.zip`](./release/resplayer-chrome-mv3.zip) (or unzip it and load unpacked).
- **Tampermonkey / Violentmonkey**: Install [`release/resplayer.user.js`](./release/resplayer.user.js) for automatic `document-start` injection without developer mode.

---

## Option 4: Mobile Chrome Zero-Install Bookmarklet

For quick one-tap visual edits in Mobile Chrome (iOS or Android) with nothing to install:

1. Copy the single-line URI from [`release/resplayer-bookmarklet.txt`](./release/resplayer-bookmarklet.txt) (or use the **Copy Mobile Bookmarklet** button on Studio's `/mobile/` page).
2. Create any bookmark in Chrome, edit it, name it `RespLayer`, and paste the copied `javascript:(()=>{...})()` URI as the URL.
3. On any webpage, tap the Chrome address bar, type `RespLayer`, and select the bookmark.
4. Use the floating pill to tap-to-edit text, flip **My Edits / Original**, and persist changes in `localStorage`.

---

## Privacy & Storage Notes

- All edits stay **100% inside your phone's browser** (`localStorage`, `sessionStorage`, and `IndexedDB` for large responses > 64 KB).
- Switching **Where edits are kept** to **Temporary (clears when tab closes)** keeps edits only in `sessionStorage` so closing the tab wipes them cleanly.
- RespLayer never changes the real website server and never writes raw HTML (`textContent` only).
- If both the browser extension and `resplayer.user.js` are present on the same page, the userscript automatically skips mounting a duplicate toolbar or hook.
