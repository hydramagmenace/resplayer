#!/usr/bin/env bash
set -euo pipefail

# Helper script to convert the RespLayer iOS Safari MV3 extension bundle
# into an Xcode project using Apple's safari-web-extension-converter.
# Requires macOS with Xcode installed.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
RELEASE_ZIP="${EXT_DIR}/release/resplayer-ios-safari-mv3.zip"
OUT_DIR="${1:-${EXT_DIR}/release/ios-safari-xcode}"
APP_NAME="RespLayer"
BUNDLE_ID="${RESPLAYER_BUNDLE_ID:-app.resplayer.safari}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: xcrun safari-web-extension-converter requires macOS with Xcode." >&2
  echo "On iPhone/iPad without a Mac, install release/resplayer.user.js using the" >&2
  echo "free Userscripts or Stay Safari extension instead (see MOBILE.md)." >&2
  exit 1
fi

if ! command -v xcrun >/dev/null 2>&1; then
  echo "Error: Xcode Command Line Tools (xcrun) not found." >&2
  exit 1
fi

if [[ ! -f "${RELEASE_ZIP}" ]]; then
  echo "iOS Safari zip not found at ${RELEASE_ZIP}. Building extension first..."
  pnpm --dir "${EXT_DIR}" build
  pnpm --dir "${EXT_DIR}" zip
fi

TMP_SRC="$(mktemp -d "${TMPDIR:-/tmp}/resplayer-safari-src.XXXXXX")"
trap 'rm -rf "${TMP_SRC}"' EXIT

unzip -q "${RELEASE_ZIP}" -d "${TMP_SRC}"
mkdir -p "${OUT_DIR}"

echo "Converting RespLayer MV3 extension into Xcode project at ${OUT_DIR}..."
xcrun safari-web-extension-converter "${TMP_SRC}" \
  --project-location "${OUT_DIR}" \
  --app-name "${APP_NAME}" \
  --bundle-identifier "${BUNDLE_ID}" \
  --swift \
  --no-open \
  --force

cat <<EOF

Done! Next steps in Xcode:
  1. Open ${OUT_DIR}/${APP_NAME}/${APP_NAME}.xcodeproj
  2. Select your Apple Developer Team under Signing & Capabilities for all targets.
  3. Run on your iPhone, iPad, or Mac.
  4. On iOS: open Settings -> Safari -> Extensions -> RespLayer -> Allow on All Websites.
  5. Reload any webpage and tap the RespLayer pill to edit text directly on your phone.
EOF
