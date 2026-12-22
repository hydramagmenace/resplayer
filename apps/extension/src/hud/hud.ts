import type {
  ActiveSessionSnapshot,
  AutoTraceMatch,
  SerializedOverrideRule,
  StorageDriver,
} from "@resplayer/shared";
import { ORIGINAL_TEXT_ATTR } from "../shared/dom-patch";
import { countActiveEdits, countEnabledRules, DEFAULT_API_URL } from "../shared/types";
import { HUD_SHADOW_CSS } from "./hud-styles";

export const HUD_HOST_ID = "resplayer-hud-root";

export interface HudCallbacks {
  onToggleBypass(livePreviewBypass: boolean): void;
  onSwitchView(sessionId: string): void;
  onCreateView(name: string): void;
  onOpenStudio(): void;
  onFindAutoTrace(clickedText: string): Promise<AutoTraceMatch[]>;
  onSaveEdit(input: {
    element: Element;
    originalText: string;
    newText: string;
    lockFullReplace: boolean;
    matches: AutoTraceMatch[];
  }): Promise<{ undo: () => void; source: string }>;
  onResetElement(input: {
    element: Element;
    originalText: string;
  }): Promise<{ undo: () => void }>;
  onToggleRule?(ruleId: string, enabled: boolean): void | Promise<void>;
  onDeleteRule?(ruleId: string): void | { undo?: () => void } | Promise<{ undo?: () => void } | void>;
  onSetStorageDriver?(driver: StorageDriver): void | Promise<void>;
  onCloudSync?(opts?: {
    apiUrl?: string;
    email?: string;
    password?: string;
  }): Promise<{ ok: boolean; message: string; syncedEmail?: string }>;
  onCreateShareLink?(opts: { includeSnapshot: boolean }): Promise<{
    shareUrl: string;
    whatsappUrl: string;
    mode: "hosted" | "encoded";
    hasCapturedHtml: boolean;
  }>;
  onEditModeChange?(active: boolean): void;
  onDrawerOpenChange?(open: boolean): void;
}

export interface HudState {
  activeSession: ActiveSessionSnapshot | null;
  sessions: ActiveSessionSnapshot[];
  theme: "light" | "dark";
  hideStudioButton?: boolean;
  cloudSyncEmail?: string | null;
}

export interface HudController {
  update(state: HudState): void;
  setEditMode(active: boolean): void;
  setDrawerOpen(open: boolean): void;
  showToast(message: string, onUndo?: () => void): void;
  ensureMounted(): void;
  destroy(): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

function makeIcon(name: "grip" | "edit" | "close" | "studio" | "check" | "edits" | "plus" | "trash" | "share" | "copy" | "message"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", name === "check" ? "18" : "14");
  svg.setAttribute("height", name === "check" ? "18" : "14");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2.2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  if (name === "grip") {
    for (const [cx, cy] of [
      ["9", "6"],
      ["15", "6"],
      ["9", "12"],
      ["15", "12"],
      ["9", "18"],
      ["15", "18"],
    ] as const) {
      svg.appendChild(svgEl("circle", { cx, cy, r: "1", fill: "currentColor" }));
    }
  } else if (name === "edit") {
    svg.appendChild(
      svgEl("path", { d: "M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" })
    );
  } else if (name === "edits") {
    svg.appendChild(svgEl("path", { d: "m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" }));
    svg.appendChild(svgEl("path", { d: "m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" }));
    svg.appendChild(svgEl("path", { d: "m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" }));
  } else if (name === "plus") {
    svg.appendChild(svgEl("path", { d: "M12 5v14M5 12h14" }));
  } else if (name === "trash") {
    svg.appendChild(svgEl("path", { d: "M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" }));
  } else if (name === "close") {
    svg.appendChild(svgEl("path", { d: "M18 6 6 18M6 6l12 12" }));
  } else if (name === "studio") {
    svg.appendChild(
      svgEl("path", {
        d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3",
      })
    );
  } else if (name === "check") {
    svg.classList.add("toast__check");
    svg.appendChild(svgEl("path", { d: "M20 6 9 17l-5-5" }));
  } else if (name === "share") {
    svg.appendChild(svgEl("circle", { cx: "18", cy: "5", r: "3" }));
    svg.appendChild(svgEl("circle", { cx: "6", cy: "12", r: "3" }));
    svg.appendChild(svgEl("circle", { cx: "18", cy: "19", r: "3" }));
    svg.appendChild(svgEl("line", { x1: "8.59", y1: "13.51", x2: "15.42", y2: "17.49" }));
    svg.appendChild(svgEl("line", { x1: "15.41", y1: "6.51", x2: "8.59", y2: "10.49" }));
  } else if (name === "copy") {
    svg.appendChild(svgEl("rect", { x: "9", y: "9", width: "13", height: "13", rx: "2" }));
    svg.appendChild(svgEl("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }));
  } else if (name === "message") {
    svg.appendChild(svgEl("path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }));
  }

  return svg;
}

function formatRuleModeBadge(rule: SerializedOverrideRule): string {
  if (rule.mode === "FULL_REPLACE") return "Locked";
  if (rule.mode === "JSON_PATCH") return "Live edit";
  if (rule.mode === "DOM_PATCH") return "Visual edit";
  return "Original";
}

function isBottomSheetViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(max-width: 640px), (pointer: coarse)").matches;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SKIP_TAGS = new Set([
  "HTML",
  "BODY",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "META",
  "LINK",
  "HEAD",
  "IFRAME",
  "SVG",
  "PATH",
  "INPUT",
  "TEXTAREA",
  "SELECT",
]);

function pickEditableElement(target: EventTarget | null, host: HTMLElement): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  if (target === host || host.contains(target)) return null;

  let cur: Element | null = target;
  // Walk up from SVG children if needed
  if (cur instanceof SVGElement && cur.parentElement) {
    cur = cur.parentElement;
  }

  if (!(cur instanceof HTMLElement)) return null;
  if (SKIP_TAGS.has(cur.tagName)) return null;

  const text = (cur.textContent ?? "").trim();
  if (!text || text.length > 260) return null;

  const rect = cur.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return null;

  return cur;
}

/**
 * Mounts the RespLayer Floating Glass Pill, Magic Click-to-Edit magnetic highlight,
 * Inline Popover, and Saved Checkmark Toast inside a closed Shadow DOM root.
 */
export function mountHud(callbacks: HudCallbacks, initialState: HudState): HudController {
  const existing = document.getElementById(HUD_HOST_ID);
  if (existing) {
    existing.remove();
  }

  const host = document.createElement("div");
  host.id = HUD_HOST_ID;
  host.setAttribute("data-theme", initialState.theme);
  // Ensure closed Shadow DOM isolation so target-site CSS/JS cannot leak in or break HUD
  const shadow = host.attachShadow({ mode: "closed" });

  const style = document.createElement("style");
  style.textContent = HUD_SHADOW_CSS;
  shadow.appendChild(style);

  const layer = el("div", "hud-layer");
  shadow.appendChild(layer);

  // State
  let state: HudState = initialState;
  let expanded = false;
  let editMode = false;
  let drawerOpen = false;
  let sharePopoverOpen = false;
  let shareBusy = false;
  let shareStatusText = "";
  let shareStatusTone: "ok" | "err" | "" = "";
  let lastShareResult: {
    includeSnapshot: boolean;
    shareUrl: string;
    whatsappUrl: string;
    mode: "hosted" | "encoded";
    hasCapturedHtml: boolean;
  } | null = null;
  let creatingViewInDrawer = false;
  let syncPanelOpen = false;
  let syncBusy = false;
  let syncStatusMessage = "";
  let syncStatusOk = true;
  let hoveredEl: HTMLElement | null = null;
  let editingEl: HTMLElement | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  // --- Hover highlight box ---
  const highlightBox = el("div", "hover-highlight");
  const highlightTag = el("span", "hover-highlight__tag", "Click to edit");
  highlightBox.appendChild(highlightTag);
  layer.appendChild(highlightBox);

  // --- Edit mode top banner ---
  const editBanner = el("div", "edit-banner hidden");
  const editBannerText = el(
    "span",
    undefined,
    isBottomSheetViewport()
      ? "Tap text to edit"
      : "Click any text or number to edit · Esc to stop"
  );
  editBanner.appendChild(editBannerText);
  const stopEditBtn = el("button", undefined, "Done");
  stopEditBtn.type = "button";
  stopEditBtn.addEventListener("click", () => setEditMode(false));
  editBanner.appendChild(stopEditBtn);
  layer.appendChild(editBanner);

  // --- Floating Glass Pill ---
  const pill = el("div", "resplayer-glass-pill");
  pill.setAttribute("data-testid", "resplayer-pill");
  pill.setAttribute("role", "region");
  pill.setAttribute("aria-label", "RespLayer controls");

  const triggerBtn = el("button", "pill-trigger");
  triggerBtn.type = "button";
  triggerBtn.setAttribute("aria-expanded", "false");
  const statusDot = el("span", "status-dot");
  const statusText = el("span", undefined, "RespLayer");
  triggerBtn.append(statusDot, statusText);

  const expandedRow = el("div", "pill-expanded-row hidden");

  const grip = el("span", "drag-grip");
  grip.setAttribute("title", "Drag toolbar");
  grip.appendChild(makeIcon("grip"));

  const editPageBtn = el("button", "pill-btn pill-btn--primary");
  editPageBtn.type = "button";
  editPageBtn.append(makeIcon("edit"), el("span", undefined, "Edit Page"));

  const editsBtn = el("button", "pill-btn pill-btn--edits");
  editsBtn.type = "button";
  editsBtn.setAttribute("data-testid", "resplayer-edits-btn");
  editsBtn.setAttribute("aria-expanded", "false");
  const editsBtnCount = el("span", "pill-edits-count hidden", "0");
  editsBtn.append(makeIcon("edits"), el("span", undefined, "Edits"), editsBtnCount);

  const shareBtn = el("button", "pill-btn pill-btn--ghost pill-btn--share");
  shareBtn.type = "button";
  shareBtn.setAttribute("data-testid", "resplayer-share-btn");
  shareBtn.setAttribute("aria-expanded", "false");
  shareBtn.append(makeIcon("share"), el("span", undefined, "Share"));

  const modeSwitch = el("div", "mode-switch");
  modeSwitch.setAttribute("role", "group");
  modeSwitch.setAttribute("aria-label", "Preview mode");
  const myEditsBtn = el("button", "mode-switch__btn", "My Edits");
  myEditsBtn.type = "button";
  const originalBtn = el("button", "mode-switch__btn", "Original");
  originalBtn.type = "button";
  modeSwitch.append(myEditsBtn, originalBtn);

  const viewSelect = el("select", "view-select");
  viewSelect.setAttribute("aria-label", "Saved View");

  const studioDivider = el("span", "divider");

  const studioBtn = el("button", "pill-btn pill-btn--ghost pill-btn--compact-studio");
  studioBtn.type = "button";
  studioBtn.setAttribute("aria-label", "Open Studio");
  const studioLabel = el("span", "studio-label", "Open Studio");
  studioBtn.append(makeIcon("studio"), studioLabel);

  const collapseBtn = el("button", "pill-btn pill-btn--icon");
  collapseBtn.type = "button";
  collapseBtn.setAttribute("aria-label", "Collapse toolbar");
  collapseBtn.appendChild(makeIcon("close"));

  expandedRow.append(
    grip,
    editPageBtn,
    editsBtn,
    shareBtn,
    modeSwitch,
    viewSelect,
    studioDivider,
    studioBtn,
    collapseBtn
  );

  pill.append(triggerBtn, expandedRow);
  layer.appendChild(pill);

  // --- In-Page "My Edits" Drawer (closed Shadow DOM) ---
  const drawerScrim = el("div", "drawer-scrim hidden");
  const drawer = el("aside", "edits-drawer hidden");
  drawer.setAttribute("data-testid", "resplayer-edits-drawer");
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "My Edits");

  const drawerHandle = el("div", "sheet-handle");
  drawerHandle.setAttribute("aria-hidden", "true");

  const drawerHeader = el("div", "drawer-header");
  const drawerTitleGroup = el("div", "drawer-title-group");
  drawerTitleGroup.appendChild(el("h2", "drawer-title", "My Edits"));
  const drawerSubtitle = el("p", "drawer-subtitle", "0 edits saved on this site");
  drawerTitleGroup.appendChild(drawerSubtitle);

  const drawerHeaderActions = el("div", "drawer-header-actions");
  const drawerShareBtn = el("button", "drawer-btn drawer-btn--share");
  drawerShareBtn.type = "button";
  drawerShareBtn.setAttribute("data-testid", "resplayer-drawer-share-btn");
  drawerShareBtn.setAttribute("aria-expanded", "false");
  drawerShareBtn.append(makeIcon("share"), el("span", undefined, "Share"));

  const drawerCloseBtn = el("button", "drawer-close");
  drawerCloseBtn.type = "button";
  drawerCloseBtn.setAttribute("aria-label", "Close My Edits");
  drawerCloseBtn.appendChild(makeIcon("close"));
  drawerHeaderActions.append(drawerShareBtn, drawerCloseBtn);
  drawerHeader.append(drawerTitleGroup, drawerHeaderActions);

  const drawerControls = el("div", "drawer-controls");
  const drawerViewRow = el("div", "drawer-view-row");
  const drawerViewSelect = el("select", "drawer-select");
  drawerViewSelect.setAttribute("aria-label", "Saved View");

  const drawerNewViewBtn = el("button", "drawer-btn");
  drawerNewViewBtn.type = "button";
  drawerNewViewBtn.setAttribute("data-testid", "resplayer-drawer-new-view");
  drawerNewViewBtn.append(makeIcon("plus"), el("span", undefined, "New View"));
  drawerViewRow.append(drawerViewSelect, drawerNewViewBtn);

  const drawerNewViewForm = el("form", "drawer-new-view-form hidden");
  const drawerNewViewInput = el("input", "drawer-new-view-input");
  drawerNewViewInput.type = "text";
  drawerNewViewInput.placeholder = "View name (e.g. Client Demo)";
  drawerNewViewInput.setAttribute("aria-label", "New view name");
  const drawerNewViewSave = el("button", "drawer-btn drawer-btn--primary", "Add");
  drawerNewViewSave.type = "submit";
  const drawerNewViewCancel = el("button", "drawer-btn", "Cancel");
  drawerNewViewCancel.type = "button";
  drawerNewViewForm.append(drawerNewViewInput, drawerNewViewSave, drawerNewViewCancel);

  const drawerModeSwitch = el("div", "drawer-mode-switch");
  drawerModeSwitch.setAttribute("role", "group");
  drawerModeSwitch.setAttribute("aria-label", "Edits preview mode");
  const drawerMyEditsBtn = el("button", "drawer-toggle-btn", "My Edits");
  drawerMyEditsBtn.type = "button";
  const drawerOriginalBtn = el("button", "drawer-toggle-btn", "Original");
  drawerOriginalBtn.type = "button";
  drawerModeSwitch.append(drawerMyEditsBtn, drawerOriginalBtn);

  drawerControls.append(drawerViewRow, drawerNewViewForm, drawerModeSwitch);

  const drawerList = el("div", "drawer-list");

  const drawerFooter = el("div", "drawer-footer");
  const storageLabel = el("label", "drawer-storage-label", "Where edits are kept");
  const storageSelectId = "resplayer-drawer-storage";
  storageLabel.setAttribute("for", storageSelectId);
  const storageSelect = el("select", "drawer-select");
  storageSelect.id = storageSelectId;
  const optLocal = el("option", undefined, "Saved on this browser");
  optLocal.value = "LOCAL_STORAGE";
  const optSession = el("option", undefined, "Temporary (clears when tab closes)");
  optSession.value = "SESSION_STORAGE";
  storageSelect.append(optLocal, optSession);
  drawerFooter.append(storageLabel, storageSelect);

  // Collapsible "Sync across my devices" section inside In-Page Drawer footer
  const syncSection = el("div", "drawer-sync-section hidden");
  const syncToggleBtn = el("button", "drawer-sync-toggle");
  syncToggleBtn.type = "button";
  syncToggleBtn.setAttribute("aria-expanded", "false");
  syncToggleBtn.setAttribute("data-testid", "resplayer-sync-toggle");
  const syncToggleLabel = el("span", "drawer-sync-toggle__label", "Sync across my devices");
  const syncToggleMeta = el("span", "drawer-sync-toggle__meta", "Show");
  syncToggleBtn.append(syncToggleLabel, syncToggleMeta);

  const syncPanel = el("div", "drawer-sync-panel hidden");

  const syncConnectedBox = el("div", "drawer-sync-connected hidden");
  const syncConnectedText = el("p", "drawer-sync-connected__email", "");
  const syncNowBtn = el("button", "drawer-btn drawer-btn--primary", "Sync Now");
  syncNowBtn.type = "button";
  syncNowBtn.setAttribute("data-testid", "resplayer-sync-now");
  syncConnectedBox.append(syncConnectedText, syncNowBtn);

  const syncForm = el("form", "drawer-sync-form");
  syncForm.setAttribute("data-testid", "resplayer-sync-form");

  const syncApiInput = el("input", "drawer-sync-input");
  syncApiInput.type = "url";
  syncApiInput.value = DEFAULT_API_URL;
  syncApiInput.placeholder = `API URL (${DEFAULT_API_URL})`;
  syncApiInput.setAttribute("aria-label", "Sync API URL");

  const syncEmailInput = el("input", "drawer-sync-input");
  syncEmailInput.type = "email";
  syncEmailInput.autocomplete = "email";
  syncEmailInput.placeholder = "Email";
  syncEmailInput.setAttribute("aria-label", "Sync account email");

  const syncPasswordInput = el("input", "drawer-sync-input");
  syncPasswordInput.type = "password";
  syncPasswordInput.autocomplete = "current-password";
  syncPasswordInput.placeholder = "Password";
  syncPasswordInput.setAttribute("aria-label", "Sync account password");

  const syncConnectBtn = el("button", "drawer-btn drawer-btn--primary", "Connect & Sync");
  syncConnectBtn.type = "submit";
  syncConnectBtn.setAttribute("data-testid", "resplayer-sync-connect");
  syncForm.append(syncApiInput, syncEmailInput, syncPasswordInput, syncConnectBtn);

  const syncStatusEl = el("p", "drawer-sync-status hidden");
  syncStatusEl.setAttribute("role", "status");
  syncStatusEl.setAttribute("aria-live", "polite");

  syncPanel.append(syncConnectedBox, syncForm, syncStatusEl);
  syncSection.append(syncToggleBtn, syncPanel);
  drawerFooter.appendChild(syncSection);

  drawer.append(drawerHandle, drawerHeader, drawerControls, drawerList, drawerFooter);
  layer.append(drawerScrim, drawer);

  // --- Inline Magic Edit Popover (+ Mobile Scrim & Handle) ---
  const popoverScrim = el("div", "popover-scrim hidden");
  const popover = el("div", "edit-popover hidden");
  popover.setAttribute("data-testid", "resplayer-edit-popover");
  popover.setAttribute("role", "dialog");
  popover.setAttribute("aria-label", "Edit page text");

  const popoverHandle = el("div", "sheet-handle");
  popoverHandle.setAttribute("aria-hidden", "true");

  const popHeader = el("div", "popover-header");
  popHeader.appendChild(el("h3", "popover-title", "Edit this text"));
  const popCloseBtn = el("button", "popover-close");
  popCloseBtn.type = "button";
  popCloseBtn.setAttribute("aria-label", "Close");
  popCloseBtn.appendChild(makeIcon("close"));
  popHeader.appendChild(popCloseBtn);

  const popInput = el("input", "popover-input");
  popInput.type = "text";
  popInput.setAttribute("aria-label", "New text value");

  const popHelper = el("p", "popover-helper", "Original: ");

  const popLockLabel = el("label", "popover-checkbox");
  const popLockCheck = document.createElement("input");
  popLockCheck.type = "checkbox";
  popLockLabel.append(popLockCheck, el("span", undefined, "Keep even if this website updates"));

  const popActions = el("div", "popover-actions");
  const popResetBtn = el("button", "popover-reset", "Reset to Original");
  popResetBtn.type = "button";
  const popSaveBtn = el("button", "popover-save", "Save");
  popSaveBtn.type = "button";
  popActions.append(popResetBtn, popSaveBtn);

  popover.append(popoverHandle, popHeader, popInput, popHelper, popLockLabel, popActions);
  layer.append(popoverScrim, popover);

  // --- Inline Share Popover (+ Mobile Scrim & Handle) ---
  const shareScrim = el("div", "popover-scrim hidden");
  const sharePopover = el("div", "share-popover hidden");
  sharePopover.setAttribute("data-testid", "resplayer-share-popover");
  sharePopover.setAttribute("role", "dialog");
  sharePopover.setAttribute("aria-label", "Share this view");

  const shareHandle = el("div", "sheet-handle");
  shareHandle.setAttribute("aria-hidden", "true");

  const shareHeader = el("div", "popover-header");
  shareHeader.appendChild(el("h3", "popover-title", "Share this view"));
  const shareCloseBtn = el("button", "popover-close");
  shareCloseBtn.type = "button";
  shareCloseBtn.setAttribute("aria-label", "Close share dialog");
  shareCloseBtn.appendChild(makeIcon("close"));
  shareHeader.appendChild(shareCloseBtn);

  const shareSubtitle = el(
    "p",
    "share-popover__desc",
    "Opens directly in phone Chrome and saves edits on reload."
  );

  const shareSnapLabel = el("label", "popover-checkbox share-popover__check");
  const shareSnapCheck = document.createElement("input");
  shareSnapCheck.type = "checkbox";
  shareSnapCheck.setAttribute("data-testid", "resplayer-share-snapshot-checkbox");
  shareSnapLabel.append(
    shareSnapCheck,
    el("span", undefined, "Include page snapshot (for logged-in pages)")
  );

  const shareSnapNote = el(
    "p",
    "share-popover__note",
    "Scripts and password values are stripped automatically before sharing."
  );

  const shareUrlInput = el("input", "popover-input share-popover__url hidden");
  shareUrlInput.type = "text";
  shareUrlInput.readOnly = true;
  shareUrlInput.setAttribute("aria-label", "Generated share link");

  const shareStatusEl = el("p", "share-popover__status hidden");
  shareStatusEl.setAttribute("role", "status");
  shareStatusEl.setAttribute("aria-live", "polite");

  const shareActions = el("div", "share-popover__actions");
  const shareCopyBtn = el("button", "share-btn share-btn--primary");
  shareCopyBtn.type = "button";
  shareCopyBtn.setAttribute("data-testid", "resplayer-share-copy-btn");
  shareCopyBtn.append(makeIcon("copy"), el("span", undefined, "Copy share link"));

  const shareWhatsappLink = el("a", "share-btn share-btn--whatsapp");
  shareWhatsappLink.href = "https://wa.me/";
  shareWhatsappLink.target = "_blank";
  shareWhatsappLink.rel = "noopener noreferrer";
  shareWhatsappLink.setAttribute("data-testid", "resplayer-share-whatsapp-btn");
  shareWhatsappLink.append(makeIcon("message"), el("span", undefined, "Share on WhatsApp"));

  shareActions.append(shareCopyBtn, shareWhatsappLink);
  sharePopover.append(
    shareHandle,
    shareHeader,
    shareSubtitle,
    shareSnapLabel,
    shareSnapNote,
    shareUrlInput,
    shareStatusEl,
    shareActions
  );
  layer.append(shareScrim, sharePopover);

  // --- Toast container ---
  const toast = el("div", "toast hidden");
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  layer.appendChild(toast);

  // --- Dragging logic for pill ---
  let dragStartX = 0;
  let dragStartY = 0;
  let pillStartLeft = 0;
  let pillStartTop = 0;
  let dragging = false;
  let movedDuringDrag = false;
  let activePointerId: number | null = null;
  let capturedPointer = false;

  const beginDrag = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as Element | null;
    if (
      target &&
      (target.closest(".pill-btn") ||
        target.closest(".mode-switch") ||
        target.closest(".view-select"))
    ) {
      return;
    }
    const rect = pill.getBoundingClientRect();
    dragging = true;
    movedDuringDrag = false;
    activePointerId = e.pointerId;
    capturedPointer = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    pillStartLeft = rect.left;
    pillStartTop = rect.top;
  };

  const moveDrag = (e: PointerEvent) => {
    if (!dragging || activePointerId !== e.pointerId) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (!movedDuringDrag && Math.hypot(dx, dy) > 4) {
      movedDuringDrag = true;
      // Defer pointer capture until an actual drag occurs so clicks on .pill-trigger fire normally
      try {
        pill.setPointerCapture?.(e.pointerId);
        capturedPointer = true;
      } catch {
        capturedPointer = false;
      }
    }
    if (!movedDuringDrag) return;
    const rect = pill.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    const left = Math.min(maxLeft, Math.max(8, pillStartLeft + dx));
    const top = Math.min(maxTop, Math.max(8, pillStartTop + dy));
    pill.dataset.dragged = "true";
    pill.style.left = `${left}px`;
    pill.style.top = `${top}px`;
    pill.style.right = "auto";
    pill.style.bottom = "auto";
  };

  const endDrag = (e: PointerEvent) => {
    if (!dragging || activePointerId !== e.pointerId) return;
    dragging = false;
    if (capturedPointer) {
      try {
        pill.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore
      }
    }
    activePointerId = null;
    capturedPointer = false;
  };

  pill.addEventListener("pointerdown", beginDrag);
  pill.addEventListener("pointermove", moveDrag);
  pill.addEventListener("pointerup", endDrag);

  // --- Viewport keyboard offset (iOS/Android mobile keyboard handling) ---
  const updateViewportOffset = () => {
    const vv = window.visualViewport;
    if (!vv) {
      host.style.setProperty("--vv-offset", "0px");
      popover.classList.remove("keyboard-open");
      drawerFooter.classList.remove("keyboard-open");
      return;
    }
    const offset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
    host.style.setProperty("--vv-offset", `${offset}px`);
    const kbOpen = offset > 40;
    popover.classList.toggle("keyboard-open", kbOpen);
    drawerFooter.classList.toggle("keyboard-open", kbOpen);
  };

  const clampPillToViewport = () => {
    if (!pill.style.left) return;
    const rect = pill.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    if (rect.right > window.innerWidth - 8) {
      pill.style.left = `${maxLeft}px`;
    }
    if (rect.bottom > window.innerHeight - 8) {
      pill.style.top = `${maxTop}px`;
    }
  };

  function renderDrawer() {
    const session = state.activeSession;
    const isBypass = Boolean(session?.livePreviewBypass);
    const rules = session?.rules ?? [];
    const totalCount = rules.filter((r) => r.mode !== "PASS_THROUGH").length;
    const activeCount = countActiveEdits(session);

    drawerSubtitle.textContent =
      totalCount === 0
        ? "No edits saved on this site yet"
        : isBypass
          ? `${totalCount} saved · Showing original site`
          : `${activeCount} of ${totalCount} active on this site`;

    // Saved View select inside drawer
    drawerViewSelect.textContent = "";
    const sessions = state.sessions.length > 0 ? state.sessions : session ? [session] : [];
    if (sessions.length === 0) {
      const opt = el("option", undefined, "My View");
      opt.value = "";
      drawerViewSelect.appendChild(opt);
    } else {
      for (const s of sessions) {
        const opt = el("option", undefined, s.sessionName || "Saved View");
        opt.value = s.sessionId;
        if (session && s.sessionId === session.sessionId) {
          opt.selected = true;
        }
        drawerViewSelect.appendChild(opt);
      }
    }

    drawerNewViewForm.classList.toggle("hidden", !creatingViewInDrawer);

    // Prominent My Edits / Original toggle inside drawer
    drawerMyEditsBtn.className = isBypass
      ? "drawer-toggle-btn"
      : "drawer-toggle-btn drawer-toggle-btn--edited";
    drawerMyEditsBtn.setAttribute("aria-pressed", String(!isBypass));
    drawerOriginalBtn.className = isBypass
      ? "drawer-toggle-btn drawer-toggle-btn--original"
      : "drawer-toggle-btn";
    drawerOriginalBtn.setAttribute("aria-pressed", String(isBypass));

    // Storage driver & optional Cloud Sync footer
    const hasStorage = Boolean(callbacks.onSetStorageDriver);
    const hasSync = Boolean(callbacks.onCloudSync);
    storageLabel.classList.toggle("hidden", !hasStorage);
    storageSelect.classList.toggle("hidden", !hasStorage);
    syncSection.classList.toggle("hidden", !hasSync);

    if (hasStorage) {
      const driver = session?.storageDriver ?? "LOCAL_STORAGE";
      storageSelect.value = driver === "SESSION_STORAGE" ? "SESSION_STORAGE" : "LOCAL_STORAGE";
    }

    if (hasSync) {
      const syncedEmail = state.cloudSyncEmail?.trim() || "";
      syncToggleBtn.setAttribute("aria-expanded", String(syncPanelOpen));
      syncToggleMeta.textContent = syncedEmail
        ? syncPanelOpen
          ? "Hide"
          : "Connected"
        : syncPanelOpen
          ? "Hide"
          : "Optional";
      syncToggleMeta.className = syncedEmail
        ? "drawer-sync-toggle__meta drawer-sync-toggle__meta--connected"
        : "drawer-sync-toggle__meta";
      syncPanel.classList.toggle("hidden", !syncPanelOpen);
      syncConnectedBox.classList.toggle("hidden", !syncedEmail);
      syncForm.classList.toggle("hidden", Boolean(syncedEmail));
      if (syncedEmail) {
        syncConnectedText.textContent = `Signed in as ${syncedEmail}`;
      }
      syncNowBtn.disabled = syncBusy;
      syncNowBtn.textContent = syncBusy ? "Syncing…" : "Sync Now";
      syncConnectBtn.disabled = syncBusy;
      syncConnectBtn.textContent = syncBusy ? "Connecting…" : "Connect & Sync";
      if (syncStatusMessage) {
        syncStatusEl.textContent = syncStatusMessage;
        syncStatusEl.className = syncStatusOk
          ? "drawer-sync-status drawer-sync-status--ok"
          : "drawer-sync-status drawer-sync-status--error";
      } else {
        syncStatusEl.className = "drawer-sync-status hidden";
      }
    }

    drawerFooter.classList.toggle("hidden", !hasStorage && !hasSync);

    // Edits list as Before -> After cards
    drawerList.textContent = "";
    if (rules.length === 0) {
      const empty = el("div", "drawer-empty");
      empty.appendChild(
        el(
          "p",
          undefined,
          "No edits here yet. Tap Edit Page, then tap any text or number on the page to change it."
        )
      );
      const startBtn = el("button", "drawer-btn drawer-btn--primary", "Edit Page");
      startBtn.type = "button";
      startBtn.addEventListener("click", () => {
        setDrawerOpen(false);
        setEditMode(true);
      });
      empty.appendChild(startBtn);
      drawerList.appendChild(empty);
      return;
    }

    for (const rule of rules) {
      const card = el("div", rule.enabled && !isBypass ? "edit-card" : "edit-card edit-card--paused");
      card.setAttribute("data-testid", `resplayer-edit-card-${rule.id}`);

      const top = el("div", "edit-card__top");
      const badges = el("div", "edit-card__badges");
      const statusBadge = el(
        "span",
        rule.enabled && !isBypass ? "edit-badge edit-badge--active" : "edit-badge edit-badge--paused",
        !rule.enabled ? "Paused" : isBypass ? "Hidden" : "Active"
      );
      const modeBadge = el("span", "edit-badge edit-badge--mode", formatRuleModeBadge(rule));
      badges.append(statusBadge, modeBadge);
      top.appendChild(badges);

      const diff = el("div", "edit-card__diff");
      const beforeBox = el("div", "edit-diff__box edit-diff__box--before");
      beforeBox.append(
        el("span", "edit-diff__label", "Before"),
        el("span", "edit-diff__val", rule.originalPreview || "Original")
      );
      const arrow = el("span", "edit-diff__arrow", "→");
      arrow.setAttribute("aria-hidden", "true");
      const afterBox = el("div", "edit-diff__box edit-diff__box--after");
      afterBox.append(
        el("span", "edit-diff__label", "After"),
        el("span", "edit-diff__val", rule.editedPreview || rule.name)
      );
      diff.append(beforeBox, arrow, afterBox);

      const actions = el("div", "edit-card__actions");
      if (callbacks.onToggleRule) {
        const switchBtn = el("button", "edit-card__switch");
        switchBtn.type = "button";
        switchBtn.setAttribute("role", "switch");
        switchBtn.setAttribute("aria-checked", String(rule.enabled));
        switchBtn.setAttribute("aria-label", `Toggle edit: ${rule.name}`);
        const track = el("span", rule.enabled ? "switch-track switch-track--on" : "switch-track");
        track.setAttribute("aria-hidden", "true");
        track.appendChild(el("span", "switch-thumb"));
        switchBtn.append(track, el("span", undefined, rule.enabled ? "On" : "Off"));
        switchBtn.addEventListener("click", () => {
          void callbacks.onToggleRule?.(rule.id, !rule.enabled);
        });
        actions.appendChild(switchBtn);
      }

      if (callbacks.onDeleteRule) {
        const delBtn = el("button", "edit-card__delete");
        delBtn.type = "button";
        delBtn.setAttribute("aria-label", `Remove edit: ${rule.name}`);
        delBtn.append(makeIcon("trash"), el("span", undefined, "Remove"));
        delBtn.addEventListener("click", () => {
          void (async () => {
            const res = await callbacks.onDeleteRule?.(rule.id);
            const undoFn =
              res && typeof res === "object" && typeof res.undo === "function"
                ? res.undo
                : undefined;
            showToast("Edit removed.", undoFn);
          })();
        });
        actions.appendChild(delBtn);
      }

      card.append(top, diff);
      if (actions.childNodes.length > 0) {
        card.appendChild(actions);
      }
      drawerList.appendChild(card);
    }
  }

  function setDrawerOpen(open: boolean) {
    const changed = drawerOpen !== open;
    drawerOpen = open;
    drawer.classList.toggle("hidden", !open);
    drawerScrim.classList.toggle("hidden", !open);
    editsBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      creatingViewInDrawer = false;
      closePopover();
      setSharePopoverOpen(false);
      if (editMode) setEditMode(false);
      updateViewportOffset();
      renderDrawer();
      document.addEventListener("keydown", onKeyDown, true);
    } else if (!editMode && !editingEl && !sharePopoverOpen) {
      document.removeEventListener("keydown", onKeyDown, true);
    }
    if (changed && !destroyed) {
      callbacks.onDrawerOpenChange?.(open);
    }
  }

  async function copyTextSafe(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function renderSharePopover() {
    const hasShare = Boolean(callbacks.onCreateShareLink);
    shareBtn.classList.toggle("hidden", !hasShare);
    drawerShareBtn.classList.toggle("hidden", !hasShare);
    shareBtn.setAttribute("aria-expanded", String(sharePopoverOpen));
    drawerShareBtn.setAttribute("aria-expanded", String(sharePopoverOpen));
    shareCopyBtn.disabled = shareBusy;
    const copyLabel = shareCopyBtn.querySelector("span");
    if (copyLabel) {
      copyLabel.textContent = shareBusy ? "Creating link..." : "Copy share link";
    }
    shareWhatsappLink.setAttribute("aria-disabled", String(shareBusy));

    if (lastShareResult && lastShareResult.includeSnapshot === shareSnapCheck.checked) {
      shareUrlInput.value = lastShareResult.shareUrl;
      shareUrlInput.classList.remove("hidden");
      shareWhatsappLink.href = lastShareResult.whatsappUrl;
    } else {
      shareUrlInput.classList.add("hidden");
      shareWhatsappLink.href = "https://wa.me/";
    }

    if (shareStatusText) {
      shareStatusEl.textContent = shareStatusText;
      shareStatusEl.className =
        shareStatusTone === "err"
          ? "share-popover__status share-popover__status--error"
          : "share-popover__status share-popover__status--ok";
    } else {
      shareStatusEl.className = "share-popover__status hidden";
    }
  }

  function setSharePopoverOpen(open: boolean) {
    sharePopoverOpen = open;
    sharePopover.classList.toggle("hidden", !open);
    shareScrim.classList.toggle("hidden", !open || !isBottomSheetViewport());
    if (open) {
      closePopover();
      if (editMode) setEditMode(false);
      shareStatusText = "";
      shareStatusTone = "";
      updateViewportOffset();
      renderSharePopover();
      document.addEventListener("keydown", onKeyDown, true);
    } else if (!editMode && !editingEl && !drawerOpen) {
      document.removeEventListener("keydown", onKeyDown, true);
    }
    renderSharePopover();
  }

  async function ensureShareLink(): Promise<{
    shareUrl: string;
    whatsappUrl: string;
    mode: "hosted" | "encoded";
    hasCapturedHtml: boolean;
  } | null> {
    if (!callbacks.onCreateShareLink) return null;
    const includeSnapshot = shareSnapCheck.checked;
    if (lastShareResult && lastShareResult.includeSnapshot === includeSnapshot) {
      return lastShareResult;
    }
    shareBusy = true;
    shareStatusText = "";
    renderSharePopover();
    try {
      const res = await callbacks.onCreateShareLink({ includeSnapshot });
      lastShareResult = { includeSnapshot, ...res };
      return res;
    } catch (err) {
      shareStatusTone = "err";
      shareStatusText =
        err instanceof Error ? err.message : "Could not create share link.";
      return null;
    } finally {
      shareBusy = false;
      renderSharePopover();
    }
  }

  // --- UI rendering helper ---
  function renderState() {
    host.setAttribute("data-theme", state.theme);

    const session = state.activeSession;
    const isBypass = Boolean(session?.livePreviewBypass);
    const activeCount = countActiveEdits(session);
    const totalEnabled = countEnabledRules(session);
    const savedCount = (session?.rules ?? []).filter((r) => r.mode !== "PASS_THROUGH").length;

    statusDot.className = "status-dot";
    if (isBypass) {
      statusDot.classList.add("status-dot--original");
      statusText.textContent = "Original";
    } else if (activeCount > 0) {
      statusDot.classList.add("status-dot--edited");
      statusText.textContent =
        activeCount === 1 ? "1 Edit Active" : `${activeCount} Edits Active`;
    } else if (totalEnabled > 0) {
      statusDot.classList.add("status-dot--original");
      statusText.textContent = "Original";
    } else {
      statusText.textContent = "RespLayer";
    }

    editsBtnCount.textContent = String(savedCount);
    editsBtnCount.classList.toggle("hidden", savedCount === 0);
    editsBtn.setAttribute("aria-expanded", String(drawerOpen));
    renderSharePopover();

    const hideStudio = Boolean(state.hideStudioButton);
    studioDivider.classList.toggle("hidden", hideStudio);
    studioBtn.classList.toggle("hidden", hideStudio);

    triggerBtn.setAttribute("aria-expanded", String(expanded));
    toast.classList.toggle("toast--expanded-pill", expanded);
    if (expanded) {
      triggerBtn.classList.add("hidden");
      expandedRow.classList.remove("hidden");
      pill.classList.add("resplayer-glass-pill--expanded");
      // Keep expanded pill clamped inside viewport if previously dragged near right edge
      requestAnimationFrame(clampPillToViewport);
    } else {
      triggerBtn.classList.remove("hidden");
      expandedRow.classList.add("hidden");
      pill.classList.remove("resplayer-glass-pill--expanded");
    }

    // Edit Page button state
    editPageBtn.className = editMode
      ? "pill-btn pill-btn--active-edit"
      : "pill-btn pill-btn--primary";
    const editLabel = editPageBtn.querySelector("span");
    if (editLabel) {
      editLabel.textContent = editMode ? "Done Editing" : "Edit Page";
    }

    // Segmented mode switch
    myEditsBtn.className = isBypass
      ? "mode-switch__btn"
      : "mode-switch__btn mode-switch__btn--edited";
    originalBtn.className = isBypass
      ? "mode-switch__btn mode-switch__btn--original"
      : "mode-switch__btn";

    // Saved View dropdown
    viewSelect.textContent = "";
    const sessions = state.sessions.length > 0 ? state.sessions : session ? [session] : [];
    if (sessions.length === 0) {
      const opt = el("option", undefined, "My View");
      opt.value = "";
      viewSelect.appendChild(opt);
    } else {
      for (const s of sessions) {
        const opt = el("option", undefined, s.sessionName || "Saved View");
        opt.value = s.sessionId;
        if (session && s.sessionId === session.sessionId) {
          opt.selected = true;
        }
        viewSelect.appendChild(opt);
      }
    }
    const newOpt = el("option", undefined, "+ New View");
    newOpt.value = "__new__";
    viewSelect.appendChild(newOpt);

    if (drawerOpen) {
      renderDrawer();
    }
  }

  // --- Controls ---
  triggerBtn.addEventListener("click", () => {
    if (movedDuringDrag) {
      movedDuringDrag = false;
      return;
    }
    expanded = true;
    renderState();
  });

  collapseBtn.addEventListener("click", () => {
    expanded = false;
    renderState();
  });

  editPageBtn.addEventListener("click", () => {
    setEditMode(!editMode);
  });

  editsBtn.addEventListener("click", () => {
    setDrawerOpen(!drawerOpen);
  });

  shareBtn.addEventListener("click", () => {
    setSharePopoverOpen(!sharePopoverOpen);
  });

  drawerShareBtn.addEventListener("click", () => {
    setSharePopoverOpen(!sharePopoverOpen);
  });

  shareCloseBtn.addEventListener("click", () => setSharePopoverOpen(false));
  shareScrim.addEventListener("click", () => setSharePopoverOpen(false));

  shareSnapCheck.addEventListener("change", () => {
    lastShareResult = null;
    shareStatusText = "";
    renderSharePopover();
  });

  shareCopyBtn.addEventListener("click", () => {
    void (async () => {
      const res = await ensureShareLink();
      if (!res) return;
      const copied = await copyTextSafe(res.shareUrl);
      shareStatusTone = "ok";
      const kind =
        res.mode === "hosted"
          ? res.hasCapturedHtml
            ? "Short link with snapshot"
            : "Short hosted link"
          : "Self-contained offline link";
      shareStatusText = copied ? `${kind} copied to clipboard.` : `${kind} ready below.`;
      renderSharePopover();
      if (copied) {
        showToast("Share link copied.");
      }
    })();
  });

  shareWhatsappLink.addEventListener("click", (e) => {
    const includeSnapshot = shareSnapCheck.checked;
    if (lastShareResult && lastShareResult.includeSnapshot === includeSnapshot) {
      shareWhatsappLink.href = lastShareResult.whatsappUrl;
      return;
    }
    e.preventDefault();
    void (async () => {
      const res = await ensureShareLink();
      if (!res) return;
      window.open(res.whatsappUrl, "_blank", "noopener,noreferrer");
    })();
  });

  drawerCloseBtn.addEventListener("click", () => setDrawerOpen(false));
  drawerScrim.addEventListener("click", () => setDrawerOpen(false));

  drawerMyEditsBtn.addEventListener("click", () => callbacks.onToggleBypass(false));
  drawerOriginalBtn.addEventListener("click", () => callbacks.onToggleBypass(true));

  drawerViewSelect.addEventListener("change", () => {
    const val = drawerViewSelect.value;
    if (val) callbacks.onSwitchView(val);
  });

  drawerNewViewBtn.addEventListener("click", () => {
    creatingViewInDrawer = !creatingViewInDrawer;
    drawerNewViewForm.classList.toggle("hidden", !creatingViewInDrawer);
    if (creatingViewInDrawer) {
      drawerNewViewInput.value = "";
      setTimeout(() => drawerNewViewInput.focus(), 10);
    }
  });

  drawerNewViewCancel.addEventListener("click", () => {
    creatingViewInDrawer = false;
    drawerNewViewForm.classList.add("hidden");
  });

  drawerNewViewForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = drawerNewViewInput.value.trim();
    if (!name) return;
    creatingViewInDrawer = false;
    drawerNewViewForm.classList.add("hidden");
    callbacks.onCreateView(name);
  });

  storageSelect.addEventListener("change", () => {
    const driver =
      storageSelect.value === "SESSION_STORAGE" ? "SESSION_STORAGE" : "LOCAL_STORAGE";
    void callbacks.onSetStorageDriver?.(driver);
  });

  const runCloudSync = async (opts?: { apiUrl?: string; email?: string; password?: string }) => {
    if (!callbacks.onCloudSync || syncBusy) return;
    syncBusy = true;
    syncStatusMessage = "";
    renderDrawer();
    try {
      const res = await callbacks.onCloudSync(opts);
      syncStatusMessage = res.message;
      syncStatusOk = res.ok;
      if (res.ok) {
        syncPasswordInput.value = "";
        if (res.syncedEmail) {
          state = { ...state, cloudSyncEmail: res.syncedEmail };
        }
        showToast(res.message);
      }
    } catch (err) {
      syncStatusOk = false;
      syncStatusMessage = err instanceof Error ? err.message : "Could not sync right now.";
    } finally {
      syncBusy = false;
      renderDrawer();
    }
  };

  syncToggleBtn.addEventListener("click", () => {
    syncPanelOpen = !syncPanelOpen;
    renderDrawer();
  });

  syncNowBtn.addEventListener("click", () => {
    void runCloudSync();
  });

  syncForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const apiUrl = syncApiInput.value.trim() || DEFAULT_API_URL;
    const email = syncEmailInput.value.trim();
    const password = syncPasswordInput.value;
    if (!email || !password) {
      syncStatusOk = false;
      syncStatusMessage = "Enter both email and password to sync.";
      renderDrawer();
      return;
    }
    void runCloudSync({ apiUrl, email, password });
  });

  myEditsBtn.addEventListener("click", () => {
    callbacks.onToggleBypass(false);
  });

  originalBtn.addEventListener("click", () => {
    callbacks.onToggleBypass(true);
  });

  viewSelect.addEventListener("change", () => {
    const val = viewSelect.value;
    if (val === "__new__") {
      const name = window.prompt("Name your new Saved View:", "Client Presentation")?.trim();
      if (name) {
        callbacks.onCreateView(name);
      } else {
        renderState();
      }
      return;
    }
    if (val) {
      callbacks.onSwitchView(val);
    }
  });

  studioBtn.addEventListener("click", () => {
    callbacks.onOpenStudio();
  });

  // --- Popover helpers ---
  function positionPopoverNear(target: HTMLElement) {
    if (isBottomSheetViewport()) {
      popover.style.left = "";
      popover.style.top = "";
      updateViewportOffset();
      return;
    }
    const rect = target.getBoundingClientRect();
    const popWidth = 308;
    const popHeight = 196;
    const margin = 12;

    let left = rect.left + rect.width / 2 - popWidth / 2;
    left = Math.min(window.innerWidth - popWidth - margin, Math.max(margin, left));

    let top = rect.top - popHeight - 10;
    if (top < margin) {
      top = Math.min(window.innerHeight - popHeight - margin, rect.bottom + 10);
    }

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function closePopover() {
    editingEl = null;
    popover.classList.add("hidden");
    popoverScrim.classList.add("hidden");
  }

  let activeOriginalText = "";

  function openPopoverForElement(target: HTMLElement) {
    editingEl = target;
    const currentText = (target.textContent ?? "").trim();
    const savedOriginal = target.getAttribute(ORIGINAL_TEXT_ATTR);
    activeOriginalText = savedOriginal !== null ? savedOriginal.trim() : currentText;

    popInput.value = currentText;
    popHelper.textContent = `Original: ${activeOriginalText}`;
    popLockCheck.checked = false;
    popover.classList.remove("hidden");
    popoverScrim.classList.toggle("hidden", !isBottomSheetViewport());
    positionPopoverNear(target);

    highlightBox.classList.remove("hover-highlight--visible");
    setTimeout(() => {
      popInput.focus();
      popInput.select();
    }, 10);
  }

  async function savePopover() {
    if (!editingEl) return;
    const target = editingEl;
    const newText = popInput.value;
    const lockFullReplace = popLockCheck.checked;
    const origForMatch = (target.textContent ?? "").trim() || activeOriginalText;

    popSaveBtn.disabled = true;
    popSaveBtn.textContent = "Saving…";

    try {
      const matches = await callbacks.onFindAutoTrace(origForMatch);
      const fallbackMatches =
        matches.length > 0 || origForMatch === activeOriginalText
          ? matches
          : await callbacks.onFindAutoTrace(activeOriginalText);

      const res = await callbacks.onSaveEdit({
        element: target,
        originalText: activeOriginalText,
        newText,
        lockFullReplace,
        matches: fallbackMatches,
      });

      closePopover();
      setEditMode(false);
      showToast(
        res.source === "DOM_PATCH"
          ? "Saved! Stays on refresh."
          : "Saved! Synced to page data.",
        res.undo
      );
    } finally {
      popSaveBtn.disabled = false;
      popSaveBtn.textContent = "Save";
    }
  }

  async function resetPopoverElement() {
    if (!editingEl) return;
    const target = editingEl;
    const orig = activeOriginalText;
    const res = await callbacks.onResetElement({ element: target, originalText: orig });
    closePopover();
    setEditMode(false);
    showToast("Reset to original.", res.undo);
  }

  popCloseBtn.addEventListener("click", closePopover);
  popoverScrim.addEventListener("click", closePopover);
  popSaveBtn.addEventListener("click", () => void savePopover());
  popResetBtn.addEventListener("click", () => void resetPopoverElement());
  popInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void savePopover();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closePopover();
    }
  });

  // --- Toast ---
  function showToast(message: string, onUndo?: () => void) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toast.textContent = "";
    toast.append(makeIcon("check"), el("span", undefined, message));
    if (onUndo) {
      const undoBtn = el("button", "toast__undo", "Undo");
      undoBtn.type = "button";
      undoBtn.addEventListener("click", () => {
        onUndo();
        toast.classList.add("hidden");
        if (toastTimer) {
          clearTimeout(toastTimer);
          toastTimer = null;
        }
      });
      toast.appendChild(undoBtn);
    }
    toast.classList.remove("hidden");
    toastTimer = setTimeout(() => {
      toast.classList.add("hidden");
      toastTimer = null;
    }, 5200);
  }

  // --- Magic Click-to-Edit Listeners ---
  const onPointerMove = (e: MouseEvent) => {
    if (!editMode || editingEl) return;
    const candidate = pickEditableElement(e.target, host);
    hoveredEl = candidate;
    if (!candidate) {
      highlightBox.classList.remove("hover-highlight--visible");
      return;
    }
    const rect = candidate.getBoundingClientRect();
    highlightBox.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
    highlightBox.style.width = `${rect.width}px`;
    highlightBox.style.height = `${rect.height}px`;
    highlightBox.classList.add("hover-highlight--visible");
  };

  const onClickCapture = (e: MouseEvent) => {
    if (!editMode) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (path.includes(host) || e.target === host) return;

    const candidate = pickEditableElement(e.target, host) ?? hoveredEl;
    if (!candidate) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    openPopoverForElement(candidate);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (editingEl) {
        closePopover();
      } else if (sharePopoverOpen) {
        setSharePopoverOpen(false);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else if (editMode) {
        setEditMode(false);
      }
    }
  };

  function setEditMode(active: boolean) {
    const changed = editMode !== active;
    editMode = active;
    if (active) {
      if (drawerOpen) setDrawerOpen(false);
      editBannerText.textContent = isBottomSheetViewport()
        ? "Tap text to edit"
        : "Click any text or number to edit · Esc to stop";
      editBanner.classList.remove("hidden");
      document.addEventListener("mousemove", onPointerMove, true);
      document.addEventListener("click", onClickCapture, true);
      document.addEventListener("keydown", onKeyDown, true);
      document.documentElement.style.cursor = "crosshair";
    } else {
      editBanner.classList.add("hidden");
      highlightBox.classList.remove("hover-highlight--visible");
      hoveredEl = null;
      document.removeEventListener("mousemove", onPointerMove, true);
      document.removeEventListener("click", onClickCapture, true);
      if (!drawerOpen && !sharePopoverOpen) {
        document.removeEventListener("keydown", onKeyDown, true);
      }
      document.documentElement.style.cursor = "";
    }
    renderState();
    if (changed && !destroyed) {
      callbacks.onEditModeChange?.(active);
    }
  }

  window.visualViewport?.addEventListener("resize", updateViewportOffset);
  window.visualViewport?.addEventListener("scroll", updateViewportOffset);
  window.addEventListener("resize", clampPillToViewport);

  // Mount onto documentElement so body replacements by SPAs never unmount HUD,
  // and guard against Next.js / React 19 hydration stripping unexpected children of <html>.
  let destroyed = false;
  const ensureMounted = () => {
    if (destroyed) return;
    if (!host.isConnected) {
      const parent = document.documentElement || document.body;
      if (parent) {
        parent.appendChild(host);
      }
    }
  };

  ensureMounted();
  renderState();

  const remountObserver =
    typeof MutationObserver !== "undefined" && document.documentElement
      ? new MutationObserver(() => {
          ensureMounted();
        })
      : null;
  if (remountObserver && document.documentElement) {
    remountObserver.observe(document.documentElement, { childList: true });
  }

  return {
    update(nextState: HudState) {
      ensureMounted();
      state = nextState;
      renderState();
    },
    setEditMode,
    setDrawerOpen,
    showToast,
    ensureMounted,
    destroy() {
      destroyed = true;
      remountObserver?.disconnect();
      setSharePopoverOpen(false);
      setDrawerOpen(false);
      setEditMode(false);
      if (toastTimer) clearTimeout(toastTimer);
      window.visualViewport?.removeEventListener("resize", updateViewportOffset);
      window.visualViewport?.removeEventListener("scroll", updateViewportOffset);
      window.removeEventListener("resize", clampPillToViewport);
      document.removeEventListener("keydown", onKeyDown, true);
      pill.removeEventListener("pointerdown", beginDrag);
      pill.removeEventListener("pointermove", moveDrag);
      pill.removeEventListener("pointerup", endDrag);
      host.remove();
    },
  };
}
