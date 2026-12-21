import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const rootDir = path.resolve(__dirname, "..", "..");
const manifestPath = path.join(rootDir, "manifest.json");

describe("Manifest V3 validation", () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;

  it("declares manifest_version 3 and required metadata", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe("RespLayer");
    expect(typeof manifest.version).toBe("string");
  });

  it("includes required MV3 permissions and <all_urls> host_permissions", () => {
    const perms = manifest.permissions as string[];
    expect(perms).toEqual(
      expect.arrayContaining(["storage", "unlimitedStorage", "activeTab", "sidePanel", "tabs"])
    );
    expect(manifest.host_permissions).toEqual(["<all_urls>"]);
  });

  it("registers document_start MAIN and ISOLATED content scripts", () => {
    const scripts = manifest.content_scripts as Array<{
      matches: string[];
      js: string[];
      run_at: string;
      world: string;
    }>;
    const mainScript = scripts.find((s) => s.world === "MAIN");
    const isoScript = scripts.find((s) => s.world === "ISOLATED");

    expect(mainScript).toBeDefined();
    expect(mainScript?.run_at).toBe("document_start");
    expect(mainScript?.js).toEqual(["content/main-hook.js"]);
    expect(mainScript?.matches).toEqual(["<all_urls>"]);

    expect(isoScript).toBeDefined();
    expect(isoScript?.run_at).toBe("document_start");
    expect(isoScript?.js).toEqual(["content/isolated.js"]);
    expect(isoScript?.matches).toEqual(["<all_urls>"]);
  });

  it("configures module service worker, side_panel, popup, icons, and externally_connectable", () => {
    expect(manifest.background).toEqual({
      service_worker: "background/service-worker.js",
      type: "module",
    });
    expect(manifest.side_panel).toEqual({
      default_path: "sidepanel/index.html",
    });
    const action = manifest.action as { default_popup: string; default_icon: Record<string, string> };
    expect(action.default_popup).toBe("popup/index.html");
    for (const size of ["16", "32", "48", "128"]) {
      expect((manifest.icons as Record<string, string>)[size]).toBe(`icons/icon-${size}.png`);
      expect(action.default_icon[size]).toBe(`icons/icon-${size}.png`);
    }

    const extConnect = manifest.externally_connectable as { matches: string[] };
    expect(extConnect.matches).toEqual(
      expect.arrayContaining([
        "http://localhost:3000/*",
        "http://127.0.0.1:3000/*",
        "https://*.github.io/*",
      ])
    );
  });
});
