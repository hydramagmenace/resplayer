import path from "node:path";
import type { CDPSession, Page } from "@playwright/test";

export const REPO_ROOT = path.resolve(__dirname, "..");
export const CHROME_EXECUTABLE =
  process.env.CHROME_EXECUTABLE ||
  "/home/elvin/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome";
export const EXTENSION_DIST = path.join(REPO_ROOT, "apps/extension/dist");
export const STUDIO_URL = "http://localhost:3000";
export const API_URL = "http://localhost:4000";
export const SCREENSHOT_DIR =
  "/home/elvin/.gemini/antigravity-cli/brain/81504b86-5c45-4da1-abab-1506b67baf07";

export interface CdpNode {
  nodeId: number;
  backendNodeId: number;
  nodeType: number;
  nodeName: string;
  nodeValue?: string;
  attributes?: string[];
  children?: CdpNode[];
  shadowRoots?: CdpNode[];
}

export function getAttr(node: CdpNode, name: string): string | undefined {
  const attrs = node.attributes;
  if (!attrs) return undefined;
  for (let i = 0; i < attrs.length; i += 2) {
    if (attrs[i] === name) return attrs[i + 1];
  }
  return undefined;
}

export function hasClass(node: CdpNode, className: string): boolean {
  const cls = getAttr(node, "class") ?? "";
  return cls.split(/\s+/).includes(className);
}

export function collectText(node: CdpNode): string {
  if (node.nodeType === 3) return node.nodeValue ?? "";
  let out = "";
  for (const child of node.children ?? []) {
    out += collectText(child);
  }
  return out.trim();
}

export function findInTree(
  root: CdpNode,
  predicate: (node: CdpNode) => boolean
): CdpNode | null {
  if (predicate(root)) return root;
  for (const child of root.children ?? []) {
    const found = findInTree(child, predicate);
    if (found) return found;
  }
  for (const sr of root.shadowRoots ?? []) {
    const found = findInTree(sr, predicate);
    if (found) return found;
  }
  return null;
}

export async function getHudShadowRoot(cdp: CDPSession): Promise<CdpNode | null> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: CdpNode };

  const host = findInTree(root, (n) => getAttr(n, "id") === "resplayer-hud-root");
  if (!host || !host.shadowRoots || host.shadowRoots.length === 0) return null;
  return host.shadowRoots[0];
}

export async function waitForHudNode(
  cdp: CDPSession,
  predicate: (node: CdpNode) => boolean,
  timeoutMs = 10_000
): Promise<CdpNode> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const shadow = await getHudShadowRoot(cdp);
    if (shadow) {
      const node = findInTree(shadow, predicate);
      if (node) return node;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for HUD node inside closed shadow root (${timeoutMs}ms)`);
}

export async function isNodeVisibleInCdp(cdp: CDPSession, node: CdpNode): Promise<boolean> {
  if (hasClass(node, "hidden")) return false;
  try {
    const { model } = (await cdp.send("DOM.getBoxModel", {
      backendNodeId: node.backendNodeId,
    })) as { model: { width: number; height: number } };
    return model.width > 0 && model.height > 0;
  } catch {
    return false;
  }
}

export async function getHudNodeBox(
  cdp: CDPSession,
  node: CdpNode
): Promise<{ left: number; top: number; right: number; bottom: number; width: number; height: number } | null> {
  try {
    const { model } = (await cdp.send("DOM.getBoxModel", {
      backendNodeId: node.backendNodeId,
    })) as { model: { border: number[]; width: number; height: number } };
    const xs = [model.border[0], model.border[2], model.border[4], model.border[6]];
    const ys = [model.border[1], model.border[3], model.border[5], model.border[7]];
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  } catch {
    return null;
  }
}

export async function tapHudNode(
  page: Page,
  cdp: CDPSession,
  predicate: (node: CdpNode) => boolean,
  timeoutMs = 10_000
): Promise<CdpNode> {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      const shadow = await getHudShadowRoot(cdp);
      if (shadow) {
        const node = findInTree(shadow, predicate);
        if (node && !hasClass(node, "hidden")) {
          const { model } = (await cdp.send("DOM.getBoxModel", {
            backendNodeId: node.backendNodeId,
          })) as { model: { content: number[]; width: number; height: number } };
          if (model.width > 0 && model.height > 0) {
            const xs = [model.content[0], model.content[2], model.content[4], model.content[6]];
            const ys = [model.content[1], model.content[3], model.content[5], model.content[7]];
            const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
            const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
            await page.touchscreen.tap(cx, cy);
            return node;
          }
        }
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(
    `Timed out tapping HUD node inside closed shadow root: ${lastError instanceof Error ? lastError.message : "not found"}`
  );
}

export async function clickHudNode(
  page: Page,
  cdp: CDPSession,
  predicate: (node: CdpNode) => boolean,
  timeoutMs = 10_000
): Promise<CdpNode> {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      const shadow = await getHudShadowRoot(cdp);
      if (shadow) {
        const node = findInTree(shadow, predicate);
        if (node && !hasClass(node, "hidden")) {
          const { model } = (await cdp.send("DOM.getBoxModel", {
            backendNodeId: node.backendNodeId,
          })) as { model: { content: number[]; width: number; height: number } };
          if (model.width > 0 && model.height > 0) {
            const xs = [model.content[0], model.content[2], model.content[4], model.content[6]];
            const ys = [model.content[1], model.content[3], model.content[5], model.content[7]];
            const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
            const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
            await page.mouse.click(cx, cy);
            return node;
          }
        }
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(
    `Timed out clicking HUD node inside closed shadow root: ${lastError instanceof Error ? lastError.message : "not found"}`
  );
}
