/**
 * Scoped Shadow DOM styles implementing Swiss Cobalt & Architectural Daylight tokens:
 * Architectural Daylight light default + Midnight Obsidian dark theme + frosted glass pill +
 * crisp GPU-only motion + prefers-reduced-motion compliance.
 */
export const HUD_SHADOW_CSS = `
:host {
  all: initial;
  --bg-canvas: #F6F7F9;
  --bg-surface: #FFFFFF;
  --bg-subtle: #ECEEF2;
  --border-hairline: #DFE3EA;
  --text-primary: #0F172A;
  --text-secondary: #475569;
  --text-muted: #526073;
  --brand-primary: #0B57D0;
  --brand-primary-hover: #0842A0;
  --brand-btn: #0B57D0;
  --brand-btn-hover: #0842A0;
  --brand-glow: rgba(11, 87, 208, 0.14);
  --text-brand-link: #0842A0;
  --state-edited: #B45309;
  --state-edited-bg: #FEF3C7;
  --state-edited-text: #92400E;
  --state-original: #047857;
  --state-original-bg: #DCFCE7;
  --state-original-text: #065F46;
  --state-danger: #BE123C;
  --state-danger-text: #9F1239;
  --state-danger-bg: #FFE4E6;
  --brand-tint-bg: rgba(11, 87, 208, 0.10);
  --brand-tint-text: #0842A0;
  --font-display: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --ease-press: cubic-bezier(0.2, 0, 0, 1);
  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-exit: cubic-bezier(0.4, 0, 1, 1);
  --shadow-popover: 0 18px 42px -12px rgba(15, 23, 42, 0.20), 0 4px 12px -2px rgba(15, 23, 42, 0.08);
  font-family: var(--font-sans);
  font-size: 14px;
  color: var(--text-primary);
  box-sizing: border-box;
}

:host([data-theme="dark"]) {
  --bg-canvas: #0B0E14;
  --bg-surface: #121722;
  --bg-subtle: #1A2130;
  --border-hairline: rgba(226, 232, 240, 0.10);
  --text-primary: #F1F5F9;
  --text-secondary: #94A3B8;
  --text-muted: #94A3B8;
  --brand-primary: #3B82F6;
  --brand-primary-hover: #60A5FA;
  --brand-btn: #1D4ED8;
  --brand-btn-hover: #1E40AF;
  --brand-glow: rgba(59, 130, 246, 0.22);
  --text-brand-link: #93C5FD;
  --state-edited: #F59E0B;
  --state-edited-bg: rgba(217, 119, 6, 0.18);
  --state-edited-text: #FCD34D;
  --state-original: #10B981;
  --state-original-bg: rgba(5, 150, 105, 0.18);
  --state-original-text: #6EE7B7;
  --state-danger: #F43F5E;
  --state-danger-text: #FDA4AF;
  --state-danger-bg: rgba(225, 29, 72, 0.18);
  --brand-tint-bg: rgba(59, 130, 246, 0.18);
  --brand-tint-text: #BFDBFE;
  --shadow-popover: 0 20px 46px -10px rgba(0, 0, 0, 0.62), 0 4px 12px -2px rgba(0, 0, 0, 0.35);
}

*, *::before, *::after {
  box-sizing: border-box;
}

.hud-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483646;
  font-family: var(--font-sans);
}

.resplayer-glass-pill {
  position: fixed;
  right: 20px;
  bottom: 20px;
  pointer-events: auto;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid rgba(15, 23, 42, 0.09);
  box-shadow:
    0 12px 32px -8px rgba(15, 23, 42, 0.14),
    0 2px 6px -1px rgba(15, 23, 42, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  border-radius: 9999px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  transition: transform 200ms var(--ease-out-expo), opacity 160ms var(--ease-out-expo), box-shadow 180ms var(--ease-out-expo);
  user-select: none;
  touch-action: none;
  max-width: calc(100vw - 24px);
}

:host([data-theme="dark"]) .resplayer-glass-pill {
  background: rgba(18, 23, 34, 0.84);
  border-color: rgba(226, 232, 240, 0.12);
  box-shadow:
    0 14px 36px -8px rgba(0, 0, 0, 0.54),
    0 2px 6px -1px rgba(0, 0, 0, 0.32),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.resplayer-glass-pill--expanded {
  border-radius: 20px;
  padding: 8px 10px;
  gap: 8px;
  flex-wrap: nowrap;
}

.pill-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: none;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  padding: 5px 12px 5px 10px;
  border-radius: 9999px;
  cursor: grab;
  white-space: nowrap;
  transition: transform 90ms var(--ease-press), background-color 140ms var(--ease-press);
}

.pill-trigger:active {
  cursor: grabbing;
  transform: scale(0.97);
}

.pill-trigger:hover {
  background: rgba(11, 87, 208, 0.08);
}

:host([data-theme="dark"]) .pill-trigger:hover {
  background: rgba(59, 130, 246, 0.14);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 9999px;
  flex-shrink: 0;
  background: var(--brand-primary);
}

.status-dot--edited {
  background: var(--state-edited);
  animation: rl-pulse 2.2s ease-in-out infinite;
}

.status-dot--original {
  background: var(--state-original);
}

@keyframes rl-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(217, 119, 6, 0.45); }
  50% { box-shadow: 0 0 0 5px rgba(217, 119, 6, 0); }
}

.pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  padding: 7px 12px;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 90ms var(--ease-press), background-color 140ms var(--ease-press), border-color 140ms var(--ease-press), color 140ms var(--ease-press);
}

.pill-btn:active {
  transform: scale(0.97);
}

.pill-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-glow), 0 0 0 1px var(--brand-primary);
}

.pill-btn--primary {
  background: var(--brand-btn);
  color: #FFFFFF;
}

.pill-btn--primary:hover {
  background: var(--brand-btn-hover);
}

.pill-btn--active-edit {
  background: #B45309;
  color: #FFFFFF;
}

.pill-btn--ghost {
  background: transparent;
  color: var(--text-secondary);
  border-color: var(--border-hairline);
}

.pill-btn--ghost:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.pill-btn--icon {
  padding: 6px;
  border-radius: 9999px;
  border-color: transparent;
  color: var(--text-muted);
  background: transparent;
}

.pill-btn--icon:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.mode-switch {
  display: inline-grid;
  grid-template-columns: 1fr 1fr;
  padding: 3px;
  border-radius: 9999px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-hairline);
  gap: 2px;
}

.mode-switch__btn {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  padding: 5px 10px;
  border-radius: 9999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 180ms var(--ease-out-expo), color 180ms var(--ease-out-expo), transform 90ms var(--ease-press), box-shadow 180ms var(--ease-out-expo);
}

.mode-switch__btn:active {
  transform: scale(0.96);
}

.mode-switch__btn--edited {
  background: var(--bg-surface);
  color: var(--state-edited-text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}

.mode-switch__btn--original {
  background: var(--bg-surface);
  color: var(--state-original-text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}

.view-select {
  appearance: none;
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 10px;
  padding: 6px 26px 6px 10px;
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 18px;
  max-width: 148px;
  cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--text-muted) 50%), linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
  background-position: calc(100% - 14px) 52%, calc(100% - 9px) 52%;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
}

.view-select:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-glow), 0 0 0 1px var(--brand-primary);
}

.divider {
  width: 1px;
  height: 22px;
  background: var(--border-hairline);
  flex-shrink: 0;
}

.drag-grip {
  display: inline-flex;
  align-items: center;
  color: var(--text-muted);
  cursor: grab;
  padding: 4px 2px;
}

.drag-grip:active {
  cursor: grabbing;
}

/* Magic Click-to-Edit Banner */
.edit-banner {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-radius: 9999px;
  background: var(--brand-btn);
  color: #FFFFFF;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: var(--shadow-popover);
  animation: rl-fade-slide-down 180ms var(--ease-out-expo);
}

.edit-banner button {
  background: rgba(255, 255, 255, 0.2);
  border: none;
  color: #FFFFFF;
  border-radius: 9999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.edit-banner button:hover {
  background: rgba(255, 255, 255, 0.3);
}

@keyframes rl-fade-slide-down {
  from { opacity: 0; transform: translate(-50%, -8px) scale(0.97); }
  to { opacity: 1; transform: translate(-50%, 0) scale(1); }
}

/* Magnetic Hover Highlight Box */
.hover-highlight {
  position: fixed;
  pointer-events: none;
  border: 2px solid var(--brand-primary);
  background: rgba(11, 87, 208, 0.08);
  box-shadow: 0 0 0 4px var(--brand-glow);
  border-radius: 8px;
  transition: transform 120ms ease-out, width 120ms ease-out, height 120ms ease-out, opacity 120ms ease-out;
  opacity: 0;
  transform-origin: top left;
}

.hover-highlight--visible {
  opacity: 1;
}

.hover-highlight__tag {
  position: absolute;
  top: -22px;
  left: 0;
  background: var(--brand-btn);
  color: #FFFFFF;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 6px;
  white-space: nowrap;
}

/* Inline Magic Edit Popover */
.edit-popover {
  position: fixed;
  pointer-events: auto;
  width: 308px;
  max-width: calc(100vw - 24px);
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 16px;
  padding: 16px;
  box-shadow: var(--shadow-popover);
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: rl-popover-in 200ms var(--ease-out-expo);
}

@keyframes rl-popover-in {
  from { opacity: 0; transform: translateY(6px) scale(0.95); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.popover-title {
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
  margin: 0;
  color: var(--text-primary);
}

.popover-close {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.popover-close:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.popover-input {
  width: 100%;
  background: var(--bg-canvas);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 10px;
  padding: 9px 12px;
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 20px;
  outline: none;
  transition: border-color 140ms var(--ease-press), box-shadow 140ms var(--ease-press);
}

.popover-input:focus {
  border-color: var(--brand-primary);
  box-shadow: 0 0 0 3px var(--brand-glow);
}

.popover-helper {
  font-size: 12px;
  color: var(--text-secondary);
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.popover-checkbox {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-secondary);
  cursor: pointer;
  user-select: none;
}

.popover-checkbox input {
  width: 15px;
  height: 15px;
  accent-color: var(--brand-primary);
  cursor: pointer;
}

.popover-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}

.popover-reset {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 500;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
}

.popover-reset:hover {
  background: var(--bg-subtle);
  color: var(--state-danger);
}

.popover-save {
  border: none;
  background: var(--brand-btn);
  color: #FFFFFF;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  padding: 8px 16px;
  border-radius: 10px;
  cursor: pointer;
  transition: transform 90ms var(--ease-press), background-color 140ms var(--ease-press);
}

.popover-save:hover {
  background: var(--brand-btn-hover);
}

.popover-save:active {
  transform: scale(0.97);
}

/* Saved Checkmark Toast with Undo */
.toast {
  position: fixed;
  left: 50%;
  bottom: 84px;
  transform: translateX(-50%);
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  border-radius: 9999px;
  background: #0F172A;
  color: #FFFFFF;
  font-size: 13px;
  font-weight: 500;
  box-shadow: var(--shadow-popover);
  animation: rl-toast-in 240ms var(--ease-out-expo);
}

:host([data-theme="dark"]) .toast {
  background: #1A2130;
  color: #F1F5F9;
  border: 1px solid rgba(226, 232, 240, 0.14);
}

@keyframes rl-toast-in {
  from { opacity: 0; transform: translate(-50%, 12px) scale(0.96); }
  to { opacity: 1; transform: translate(-50%, 0) scale(1); }
}

.toast__check {
  width: 18px;
  height: 18px;
  color: #34D399;
  flex-shrink: 0;
}

.toast__check path {
  stroke-dasharray: 24;
  stroke-dashoffset: 24;
  animation: rl-stroke-draw 340ms var(--ease-out-expo) 60ms forwards;
}

@keyframes rl-stroke-draw {
  to { stroke-dashoffset: 0; }
}

.toast__undo {
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.25);
  color: #FFFFFF;
  border-radius: 9999px;
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.toast__undo:hover {
  background: rgba(255, 255, 255, 0.24);
}

.hidden {
  display: none !important;
}

.pill-expanded-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pill-btn--edits {
  background: var(--bg-surface);
  color: var(--text-primary);
  border-color: var(--border-hairline);
}

.pill-btn--edits:hover {
  background: var(--bg-subtle);
}

.pill-btn--edits[aria-expanded="true"] {
  background: var(--brand-tint-bg);
  color: var(--brand-tint-text);
  border-color: rgba(11, 87, 208, 0.28);
}

:host([data-theme="dark"]) .pill-btn--edits[aria-expanded="true"] {
  border-color: rgba(59, 130, 246, 0.36);
}

.pill-edits-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9999px;
  background: var(--state-edited-bg);
  color: var(--state-edited-text);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}

.sheet-handle {
  display: none;
  width: 38px;
  height: 4px;
  border-radius: 9999px;
  background: var(--border-hairline);
  margin: 0 auto 6px;
  flex-shrink: 0;
}

.popover-scrim,
.drawer-scrim {
  position: fixed;
  inset: 0;
  pointer-events: auto;
  background: rgba(15, 23, 42, 0.36);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  animation: rl-scrim-in 180ms var(--ease-out-expo);
}

.drawer-scrim {
  z-index: 10;
}

.popover-scrim {
  z-index: 30;
}

@keyframes rl-scrim-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

.edit-popover {
  z-index: 40;
}

.toast {
  z-index: 50;
}

/* In-Page "My Edits" Drawer (Desktop right-side panel / Mobile bottom sheet) */
.edits-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  width: min(392px, 100vw);
  max-width: 100vw;
  pointer-events: auto;
  background: var(--bg-surface);
  color: var(--text-primary);
  border-left: 1px solid var(--border-hairline);
  box-shadow: var(--shadow-popover);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: rl-drawer-in-right 220ms var(--ease-out-expo);
}

@keyframes rl-drawer-in-right {
  from { opacity: 0; transform: translateX(24px); }
  to { opacity: 1; transform: translateX(0); }
}

@keyframes rl-sheet-in-up {
  from { opacity: 0; transform: translateY(28px); }
  to { opacity: 1; transform: translateY(0); }
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--border-hairline);
  flex-shrink: 0;
}

.drawer-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.drawer-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--text-primary);
}

.drawer-subtitle {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.drawer-header-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.drawer-btn--share {
  padding: 6px 10px;
  font-size: 12.5px;
}

.pill-btn--share[aria-expanded="true"],
.drawer-btn--share[aria-expanded="true"] {
  background: var(--brand-tint-bg);
  color: var(--brand-tint-text);
  border-color: rgba(11, 87, 208, 0.28);
}

:host([data-theme="dark"]) .pill-btn--share[aria-expanded="true"],
:host([data-theme="dark"]) .drawer-btn--share[aria-expanded="true"] {
  border-color: rgba(59, 130, 246, 0.36);
}

/* Inline Share Popover */
.share-popover {
  position: fixed;
  right: 20px;
  bottom: 78px;
  z-index: 42;
  pointer-events: auto;
  width: 356px;
  max-width: calc(100vw - 24px);
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 16px;
  padding: 16px;
  box-shadow: var(--shadow-popover);
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: rl-popover-in 200ms var(--ease-out-expo);
}

.share-popover__desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--text-secondary);
}

.share-popover__check {
  align-items: flex-start;
  font-weight: 500;
  color: var(--text-primary);
}

.share-popover__check input {
  margin-top: 2px;
  flex-shrink: 0;
}

.share-popover__note {
  margin: -4px 0 0;
  font-size: 11.5px;
  line-height: 1.35;
  color: var(--text-muted);
}

.share-popover__url {
  font-size: 12.5px;
  padding: 8px 10px;
}

.share-popover__status {
  margin: 0;
  font-size: 12px;
  line-height: 1.35;
  padding: 6px 9px;
  border-radius: 8px;
}

.share-popover__status--ok {
  color: var(--state-original-text);
  background: var(--state-original-bg);
}

.share-popover__status--error {
  color: var(--state-danger-text);
  background: var(--state-danger-bg);
}

.share-popover__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding-top: 2px;
}

.share-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 10px;
  padding: 9px 10px;
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 16px;
  text-decoration: none;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 90ms var(--ease-press), background-color 140ms var(--ease-press), border-color 140ms var(--ease-press);
}

.share-btn:active {
  transform: scale(0.97);
}

.share-btn:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-glow), 0 0 0 1px var(--brand-primary);
}

.share-btn--primary {
  border: none;
  background: var(--brand-btn);
  color: #FFFFFF;
}

.share-btn--primary:hover {
  background: var(--brand-btn-hover);
}

.share-btn--whatsapp {
  border: 1px solid var(--border-hairline);
  background: var(--bg-canvas);
  color: var(--text-primary);
}

.share-btn--whatsapp:hover {
  background: var(--bg-subtle);
}

.drawer-close {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.drawer-close:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.drawer-controls {
  padding: 12px 18px;
  border-bottom: 1px solid var(--border-hairline);
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex-shrink: 0;
  background: var(--bg-canvas);
}

.drawer-view-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.drawer-select {
  flex: 1;
  min-width: 0;
  appearance: none;
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 10px;
  padding: 8px 30px 8px 12px;
  font-family: var(--font-sans);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--text-secondary) 50%), linear-gradient(135deg, var(--text-secondary) 50%, transparent 50%);
  background-position: calc(100% - 14px) 52%, calc(100% - 9px) 52%;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
}

.drawer-select:focus-visible,
.drawer-btn:focus-visible,
.drawer-close:focus-visible,
.edit-card__switch:focus-visible,
.edit-card__delete:focus-visible,
.drawer-new-view-input:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-glow), 0 0 0 1px var(--brand-primary);
}

.drawer-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid var(--border-hairline);
  background: var(--bg-surface);
  color: var(--text-primary);
  border-radius: 10px;
  padding: 8px 12px;
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.drawer-btn:hover {
  background: var(--bg-subtle);
}

.drawer-btn--primary {
  background: var(--brand-btn);
  color: #FFFFFF;
  border-color: var(--brand-btn);
}

.drawer-btn--primary:hover {
  background: var(--brand-btn-hover);
  border-color: var(--brand-btn-hover);
}

.drawer-new-view-form {
  display: flex;
  align-items: center;
  gap: 6px;
}

.drawer-new-view-input {
  flex: 1;
  min-width: 0;
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 10px;
  padding: 8px 10px;
  font-family: var(--font-sans);
  font-size: 13.5px;
}

.drawer-mode-switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  padding: 4px;
  border-radius: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-hairline);
  gap: 4px;
}

.drawer-toggle-btn {
  border: none;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-size: 13px;
  font-weight: 600;
  padding: 8px 12px;
  border-radius: 9px;
  cursor: pointer;
  transition: background-color 160ms var(--ease-out-expo), color 160ms var(--ease-out-expo);
}

.drawer-toggle-btn--edited {
  background: var(--bg-surface);
  color: var(--state-edited-text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}

.drawer-toggle-btn--original {
  background: var(--bg-surface);
  color: var(--state-original-text);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}

.drawer-list {
  flex: 1;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  padding: 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.drawer-empty {
  border: 1px dashed var(--border-hairline);
  background: var(--bg-canvas);
  border-radius: 14px;
  padding: 20px 16px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.drawer-empty p {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--text-secondary);
}

.edit-card {
  background: var(--bg-canvas);
  border: 1px solid var(--border-hairline);
  border-radius: 14px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.edit-card--paused {
  opacity: 0.78;
}

.edit-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.edit-card__badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.edit-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
}

.edit-badge--active {
  background: var(--state-original-bg);
  color: var(--state-original-text);
}

.edit-badge--paused {
  background: var(--bg-subtle);
  color: var(--text-secondary);
}

.edit-badge--mode {
  background: var(--brand-tint-bg);
  color: var(--brand-tint-text);
}

.edit-card__diff {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
}

.edit-diff__box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px;
  border-radius: 10px;
  min-width: 0;
}

.edit-diff__box--before {
  background: var(--bg-surface);
  border: 1px solid var(--border-hairline);
}

.edit-diff__box--after {
  background: var(--state-edited-bg);
  border: 1px solid rgba(217, 119, 6, 0.24);
}

.edit-diff__label {
  font-size: 10.5px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-secondary);
}

.edit-diff__box--after .edit-diff__label {
  color: var(--state-edited-text);
}

.edit-diff__val {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.edit-diff__box--after .edit-diff__val {
  color: var(--state-edited-text);
}

.edit-diff__arrow {
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 700;
  flex-shrink: 0;
}

.edit-card__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}

.edit-card__switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: none;
  background: transparent;
  padding: 4px 2px;
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.switch-track {
  position: relative;
  width: 36px;
  height: 20px;
  border-radius: 9999px;
  background: #64748B;
  transition: background-color 150ms var(--ease-out-expo);
  flex-shrink: 0;
}

.switch-track--on {
  background: var(--brand-btn);
}

.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 9999px;
  background: #FFFFFF;
  transition: transform 150ms var(--ease-out-expo);
}

.switch-track--on .switch-thumb {
  transform: translateX(16px);
}

.edit-card__delete {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid transparent;
  background: var(--state-danger-bg);
  color: var(--state-danger-text);
  border-radius: 9px;
  padding: 6px 10px;
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.edit-card__delete:hover {
  border-color: rgba(225, 29, 72, 0.35);
}

.drawer-footer {
  padding: 12px 18px calc(14px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border-hairline);
  background: var(--bg-canvas);
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}

.drawer-storage-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.drawer-sync-section {
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--border-hairline);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.drawer-sync-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 1px solid var(--border-hairline);
  background: var(--bg-surface);
  color: var(--text-primary);
  border-radius: 10px;
  padding: 7px 11px;
  font-family: var(--font-sans);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.drawer-sync-toggle:hover {
  background: var(--bg-subtle);
}

.drawer-sync-toggle:focus-visible,
.drawer-sync-input:focus-visible {
  outline: none;
  box-shadow: 0 0 0 3px var(--brand-glow), 0 0 0 1px var(--brand-primary);
}

.drawer-sync-toggle__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.drawer-sync-toggle__meta {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  padding: 2px 7px;
  border-radius: 9999px;
  flex-shrink: 0;
}

.drawer-sync-toggle__meta--connected {
  color: var(--state-original-text);
  background: var(--state-original-bg);
}

.drawer-sync-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 40vh;
  overflow-y: auto;
}

.drawer-sync-connected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.drawer-sync-connected__email {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.drawer-sync-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.drawer-sync-input {
  width: 100%;
  background: var(--bg-surface);
  color: var(--text-primary);
  border: 1px solid var(--border-hairline);
  border-radius: 9px;
  padding: 7px 10px;
  font-family: var(--font-sans);
  font-size: 13px;
}

.drawer-sync-status {
  margin: 0;
  font-size: 12px;
  line-height: 1.35;
  padding: 6px 8px;
  border-radius: 8px;
}

.drawer-sync-status--ok {
  color: var(--state-original-text);
  background: var(--state-original-bg);
}

.drawer-sync-status--error {
  color: var(--state-danger-text);
  background: var(--state-danger-bg);
}

/* Mobile & coarse-pointer touch ergonomics */
@media (max-width: 640px), (pointer: coarse) {
  .pill-trigger,
  .pill-btn,
  .pill-btn--icon,
  .mode-switch__btn,
  .view-select,
  .popover-close,
  .popover-reset,
  .popover-save,
  .edit-banner button,
  .toast__undo,
  .drawer-close,
  .drawer-btn,
  .drawer-toggle-btn,
  .drawer-select,
  .edit-card__switch,
  .edit-card__delete,
  .drawer-sync-toggle,
  .drawer-sync-input {
    min-height: 44px;
  }

  .pill-btn--icon,
  .popover-close,
  .drawer-close {
    min-width: 44px;
  }

  /* Prevent iOS Safari auto-zoom on input focus */
  .popover-input,
  .view-select,
  .drawer-select,
  .drawer-new-view-input,
  .drawer-sync-input {
    font-size: 16px;
  }

  /* Slide-up Mobile Bottom-Sheet Edit Popover */
  .edit-popover {
    position: fixed;
    left: 0 !important;
    right: 0 !important;
    top: auto !important;
    bottom: var(--vv-offset, 0px);
    width: 100%;
    max-width: none;
    border-radius: 20px 20px 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
    padding: 12px 16px calc(16px + env(safe-area-inset-bottom, 0px));
    gap: 12px;
    animation: rl-sheet-in-up 220ms var(--ease-out-expo);
  }

  .edit-popover.keyboard-open {
    padding-bottom: 14px;
  }

  .share-popover {
    left: 0;
    right: 0;
    top: auto;
    bottom: var(--vv-offset, 0px);
    width: 100%;
    max-width: none;
    border-radius: 20px 20px 0 0;
    border-left: none;
    border-right: none;
    border-bottom: none;
    padding: 12px 16px calc(16px + env(safe-area-inset-bottom, 0px));
    animation: rl-sheet-in-up 220ms var(--ease-out-expo);
  }

  .share-btn {
    min-height: 44px;
    font-size: 13.5px;
  }

  .sheet-handle {
    display: block;
  }

  .popover-checkbox {
    min-height: 44px;
  }

  .popover-checkbox input {
    width: 20px;
    height: 20px;
  }

  .popover-save {
    padding: 10px 22px;
    font-size: 15px;
  }

  .popover-reset {
    font-size: 14px;
  }

  .edit-banner {
    top: calc(12px + env(safe-area-inset-top, 0px));
    max-width: calc(100vw - 24px);
    padding: 4px 6px 4px 14px;
    font-size: 13px;
    white-space: nowrap;
  }

  .edit-banner button {
    padding: 8px 14px;
    font-size: 13px;
  }

  .toast {
    bottom: calc(144px + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 24px);
    width: max-content;
    padding: 8px 12px 8px 14px;
  }

  .toast.toast--expanded-pill {
    bottom: calc(204px + env(safe-area-inset-bottom, 0px));
  }

  .resplayer-glass-pill {
    bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  }
}

@media (max-width: 640px) {
  /* Clear Studio mobile bottom navigation bar and phone browser chrome */
  .resplayer-glass-pill {
    right: 12px;
    bottom: calc(76px + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 24px);
  }

  .resplayer-glass-pill--expanded {
    left: 12px;
    right: 12px;
    border-radius: 18px;
    padding: 8px;
  }

  .resplayer-glass-pill--expanded[data-dragged="true"] {
    right: auto;
    width: min(calc(100vw - 24px), 366px);
  }

  .pill-expanded-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    width: 100%;
  }

  .drag-grip,
  .divider {
    display: none;
  }

  .pill-btn--primary,
  .pill-btn--active-edit {
    order: 1;
    flex: 1 1 auto;
    padding: 8px 10px;
    font-size: 13px;
  }

  .pill-btn--edits {
    order: 1;
    padding: 8px 10px;
    font-size: 13px;
  }

  .pill-btn--share {
    order: 1;
    padding: 8px 10px;
    font-size: 13px;
  }

  .share-popover__actions {
    grid-template-columns: 1fr;
  }

  .pill-btn--compact-studio .studio-label {
    display: none;
  }

  .pill-btn--compact-studio {
    order: 1;
    min-width: 44px;
    padding: 8px;
  }

  .pill-btn--icon {
    order: 1;
    flex-shrink: 0;
  }

  .mode-switch {
    order: 2;
    flex: 1 1 56%;
    min-width: 0;
  }

  .mode-switch__btn {
    padding: 8px 8px;
    font-size: 12.5px;
  }

  .view-select {
    order: 2;
    flex: 1 1 38%;
    max-width: none;
    min-width: 104px;
    padding: 8px 26px 8px 10px;
  }

  /* Slide-up Mobile Sheet for "My Edits" Drawer */
  .edits-drawer {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--vv-offset, 0px);
    width: 100%;
    max-height: 82vh;
    border-left: none;
    border-top: 1px solid var(--border-hairline);
    border-radius: 20px 20px 0 0;
    padding-top: 8px;
    animation: rl-sheet-in-up 220ms var(--ease-out-expo);
  }

  .drawer-header {
    padding: 6px 16px 10px;
  }

  .drawer-controls {
    padding: 10px 16px;
  }

  .drawer-list {
    padding: 12px 16px;
  }

  .drawer-footer {
    padding: 10px 16px calc(14px + env(safe-area-inset-bottom, 0px));
  }

  .drawer-footer.keyboard-open {
    padding-bottom: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 120ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 120ms !important;
  }
}
`;
