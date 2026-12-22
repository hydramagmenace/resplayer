"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  MousePointerClick,
  Pencil,
  RotateCcw,
  X,
} from "lucide-react";
import {
  Button,
  ModeSwitch,
  hoverOutlineTransition,
  pillExpandSpring,
  popoverVariants,
} from "@resplayer/ui";
import { getBasePath } from "@/lib/api-client";
import { SANDBOX_DEFAULTS } from "@/lib/seed";
import { useStudio } from "@/lib/store";
import type { SandboxFieldKey } from "@/lib/types";
import { RespLayerMark } from "./RespLayerMark";

interface HoverRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const FIELD_META: Array<{ key: SandboxFieldKey; label: string; hint: string; isStatus?: boolean }> = [
  { key: "revenue", label: "Price", hint: "Click to change price" },
  { key: "status", label: "Order Status", hint: "Click to update status", isStatus: true },
  { key: "orders", label: "Active Orders", hint: "Click to update count" },
];

export function InteractiveSandbox() {
  const {
    sandboxEdits,
    sandboxMode,
    setSandboxMode,
    saveSandboxField,
    resetSandboxField,
    resetAllSandbox,
    activeSandboxEditCount,
    storageDriver,
  } = useStudio();

  const [editMode, setEditMode] = useState(false);
  const [pillExpanded, setPillExpanded] = useState(false);
  const [selectedKey, setSelectedKey] = useState<SandboxFieldKey | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [draftLocked, setDraftLocked] = useState(false);
  const [justSavedKey, setJustSavedKey] = useState<SandboxFieldKey | null>(null);
  const [hoverRect, setHoverRect] = useState<HoverRect | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [popoverAnchor, setPopoverAnchor] = useState<{ left: number; top: number; placeBelow: boolean } | null>(
    null
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fieldRefs = useRef<Partial<Record<SandboxFieldKey, HTMLButtonElement | null>>>({});

  const basePath = getBasePath();
  const isOriginalView = sandboxMode === "original";

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", sync);
      return () => mq.removeEventListener("change", sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  useEffect(() => {
    if (selectedKey && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [selectedKey]);

  useEffect(() => {
    if (!selectedKey && !editMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (selectedKey) {
          setSelectedKey(null);
          setPopoverAnchor(null);
        } else if (editMode) {
          setEditMode(false);
          setHoverRect(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editMode, selectedKey]);

  const computeRelativeBox = (el: HTMLElement | null) => {
    const stage = stageRef.current;
    if (!el || !stage) return null;
    const sRect = stage.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return {
      left: eRect.left - sRect.left,
      top: eRect.top - sRect.top,
      width: eRect.width,
      height: eRect.height,
      stageWidth: sRect.width,
    };
  };

  const openEditorForField = (key: SandboxFieldKey) => {
    const el = fieldRefs.current[key] ?? null;
    const box = computeRelativeBox(el);
    if (box) {
      const estimatedPopoverWidth = Math.min(312, box.stageWidth - 24);
      const centeredLeft = box.left + box.width / 2 - estimatedPopoverWidth / 2;
      const clampedLeft = Math.max(12, Math.min(centeredLeft, box.stageWidth - estimatedPopoverWidth - 12));
      const placeBelow = box.top < 190;
      setPopoverAnchor({
        left: clampedLeft,
        top: placeBelow ? box.top + box.height + 10 : box.top - 10,
        placeBelow,
      });
    } else {
      setPopoverAnchor({ left: 16, top: 80, placeBelow: true });
    }
    const entry = sandboxEdits[key];
    setDraftValue(entry.editedValue);
    setDraftLocked(entry.locked);
    setSelectedKey(key);
    setSandboxMode("edited");
  };

  const handleFieldClick = (key: SandboxFieldKey) => {
    if (!editMode) {
      setEditMode(true);
    }
    openEditorForField(key);
  };

  const handleFieldHover = (key: SandboxFieldKey) => {
    if (!editMode || selectedKey) return;
    const box = computeRelativeBox(fieldRefs.current[key] ?? null);
    if (box) {
      setHoverRect({ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8 });
    }
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedKey) return;
    const trimmed = draftValue.trim();
    const nextValue = trimmed || SANDBOX_DEFAULTS[selectedKey].value;
    saveSandboxField(selectedKey, nextValue, draftLocked);
    const saved = selectedKey;
    setSelectedKey(null);
    setPopoverAnchor(null);
    setHoverRect(null);
    setJustSavedKey(saved);
    window.setTimeout(() => {
      setJustSavedKey((curr) => (curr === saved ? null : curr));
    }, 1800);
  };

  const handleResetField = () => {
    if (!selectedKey) return;
    resetSandboxField(selectedKey);
    setSelectedKey(null);
    setPopoverAnchor(null);
    setHoverRect(null);
  };

  const displayValue = (key: SandboxFieldKey) =>
    isOriginalView ? sandboxEdits[key].originalValue : sandboxEdits[key].editedValue;

  const isFieldEdited = (key: SandboxFieldKey) =>
    !isOriginalView && sandboxEdits[key].editedValue !== sandboxEdits[key].originalValue;

  const pillLabel =
    isOriginalView || activeSandboxEditCount === 0
      ? isOriginalView
        ? "Original"
        : "No edits yet"
      : `${activeSandboxEditCount} ${activeSandboxEditCount === 1 ? "Edit" : "Edits"} Active`;

  return (
    <section aria-labelledby="sandbox-heading" className="studio-band py-12 sm:py-16 lg:py-20">
      <div className="studio-container space-y-6">
        {/* Quiet Editorial Section Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-xl space-y-1.5">
            <h2
              id="sandbox-heading"
              className="m-0 text-2xl font-bold tracking-tight sm:text-[28px] sm:leading-[34px]"
              style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
            >
              Try editing a live storefront
            </h2>
            <p className="m-0 text-sm leading-6 sm:text-[15px]" style={{ color: "var(--text-secondary)" }}>
              Click any price, status, or order count below to change it. Refresh this page and your edit stays saved in{" "}
              {storageDriver === "SESSION_STORAGE" ? "this tab" : "this browser"}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <ModeSwitch
              value={sandboxMode}
              onChange={(next) => {
                setSandboxMode(next);
                setSelectedKey(null);
                setPopoverAnchor(null);
              }}
              editedLabel="My Edits"
              originalLabel="Original"
              layoutId="sandbox-header-switch"
              ariaLabel="Compare my edits with the original sample page"
            />
            <Button
              variant={editMode ? "secondary" : "primary"}
              size="sm"
              className="min-h-[44px] sm:min-h-[38px]"
              onClick={() => {
                setEditMode((prev) => !prev);
                setSelectedKey(null);
                setPopoverAnchor(null);
                setHoverRect(null);
              }}
            >
              <MousePointerClick className="h-4 w-4" aria-hidden="true" />
              {editMode ? "Done Editing" : "Edit Page"}
            </Button>
          </div>
        </div>

        {/* Single Architectural Storefront Sheet (NO nested rounded cards, NO macOS dots) */}
        <div
          className="relative overflow-visible rounded-xl border"
          style={{
            borderColor: editMode ? "var(--sandbox-ring)" : "var(--border-hairline)",
            background: "var(--surface-browser)",
            boxShadow: editMode ? "0 0 0 3px var(--brand-glow)" : "0 1px 2px rgba(15, 23, 42, 0.04)",
            transition: "border-color 160ms ease-out, box-shadow 160ms ease-out",
          }}
        >
          {/* Minimal Hairline Address Strip */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 sm:px-5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div
              className="flex min-w-0 items-center gap-2 text-xs font-medium"
              style={{ color: "var(--text-secondary)" }}
            >
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate" style={{ color: "var(--text-primary)" }}>
                shop.example.com
              </span>
              <span className="hidden text-[11px] sm:inline" style={{ color: "var(--text-secondary)" }}>
                Sample storefront
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs">
              {editMode ? (
                <span
                  className="inline-flex items-center gap-1.5 font-semibold"
                  style={{ color: "var(--text-brand-link)" }}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Select a value to edit</span>
                </span>
              ) : (
                <span style={{ color: "var(--text-secondary)" }}>
                  {isOriginalView
                    ? "Showing original values"
                    : activeSandboxEditCount > 0
                      ? "Showing local edits"
                      : "Safe preview"}
                </span>
              )}
              {activeSandboxEditCount > 0 ? (
                <button
                  type="button"
                  onClick={resetAllSandbox}
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent px-1 py-0.5 text-xs font-medium transition-colors hover:underline"
                  style={{ color: "var(--text-brand-link)", textUnderlineOffset: "3px" }}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset all
                </button>
              ) : null}
            </div>
          </div>

          {/* Interactive Stage */}
          <div
            ref={stageRef}
            onMouseLeave={() => setHoverRect(null)}
            className={`relative rounded-b-xl ${editMode ? "sandbox-edit-active" : ""}`}
          >
            {/* Magnetic Hover Outline */}
            <AnimatePresence>
              {editMode && hoverRect && !selectedKey ? (
                <motion.div
                  key="hover-outline"
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    x: hoverRect.left,
                    y: hoverRect.top,
                    width: hoverRect.width,
                    height: hoverRect.height,
                  }}
                  exit={{ opacity: 0 }}
                  transition={hoverOutlineTransition}
                  className="pointer-events-none absolute top-0 left-0 z-10 rounded-lg border-2"
                  style={{
                    borderColor: "var(--sandbox-ring)",
                    background: "var(--sandbox-ring-bg)",
                  }}
                />
              ) : null}
            </AnimatePresence>

            <div className="grid md:grid-cols-[1.06fr_1fr]">
              {/* Left: Bespoke Studio Product Photograph */}
              <div
                className="relative aspect-[4/3] overflow-hidden border-b md:aspect-auto md:min-h-[380px] md:rounded-bl-xl md:border-r md:border-b-0"
                style={{
                  borderColor: "var(--border-hairline)",
                  background: "var(--surface-band)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${basePath}/images/demo-store-product.png`}
                  alt="Studio Pour-Over Kettle in brushed aluminum on a light stone plinth"
                  className="h-full w-full object-cover object-center transition-all dark:brightness-[0.88] dark:contrast-[1.03]"
                  style={{
                    display: "block",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 hidden dark:block"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 48%, rgba(11,14,20,0) 45%, rgba(11,14,20,0.44) 100%)",
                  }}
                />
              </div>

              {/* Right: Clean Merchandising & Hairline Editable Ledger */}
              <div className="flex flex-col justify-between p-6 pb-20 sm:p-8 sm:pb-20 lg:p-10 lg:pb-20">
                <div>
                  <div className="space-y-1.5">
                    <h3
                      className="m-0 text-2xl font-bold tracking-tight sm:text-[26px] sm:leading-[32px]"
                      style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
                    >
                      Studio Pour-Over Kettle
                    </h3>
                    <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
                      Brushed aluminum with solid walnut handle
                    </p>
                  </div>

                  {/* Clean Hairline Rows (NO nested cards) */}
                  <div
                    className="mt-7 divide-y border-t border-b"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    {FIELD_META.map(({ key, label, hint, isStatus }) => {
                      const edited = isFieldEdited(key);
                      return (
                        <div
                          key={key}
                          className="flex min-h-[60px] flex-wrap items-center justify-between gap-3 py-3.5"
                          style={{ borderColor: "var(--border-hairline)" }}
                        >
                          <div className="min-w-0">
                            <p
                              className="m-0 text-xs font-medium"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {label}
                            </p>
                            <p
                              className="m-0 mt-0.5 text-[11px]"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {edited ? (
                                <>
                                  Original:{" "}
                                  <span className="line-through">
                                    {sandboxEdits[key].originalValue}
                                  </span>
                                </>
                              ) : (
                                hint
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              ref={(node) => {
                                fieldRefs.current[key] = node;
                              }}
                              type="button"
                              data-testid={`sandbox-metric-${key}`}
                              onMouseEnter={() => handleFieldHover(key)}
                              onFocus={() => handleFieldHover(key)}
                              onClick={() => handleFieldClick(key)}
                              className={`sandbox-editable border-0 text-right ${
                                isStatus
                                  ? "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold"
                                  : "px-2 py-0.5 text-xl font-bold tracking-tight sm:text-2xl"
                              }`}
                              style={{
                                fontFamily: isStatus ? "var(--font-sans)" : "var(--font-display)",
                                color: edited ? "var(--state-edited-text)" : "var(--text-primary)",
                                background: edited
                                  ? "var(--state-edited-bg)"
                                  : isStatus
                                    ? "var(--bg-subtle)"
                                    : "transparent",
                              }}
                            >
                              {isStatus ? (
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{
                                    background: edited ? "var(--state-edited)" : "var(--text-secondary)",
                                  }}
                                  aria-hidden="true"
                                />
                              ) : null}
                              {displayValue(key)}
                            </button>

                            {justSavedKey === key ? (
                              <motion.span
                                initial={{ scale: 0.6, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full"
                                style={{
                                  background: "var(--state-original-bg)",
                                  color: "var(--state-original-text)",
                                }}
                                aria-label="Saved"
                              >
                                <Check className="h-3 w-3" />
                              </motion.span>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Inline Magic Edit Popover (Desktop) / Slide-Up Bottom Sheet (Mobile <= 640px) */}
            <AnimatePresence>
              {selectedKey && isMobileViewport ? (
                <div
                  key={`mobile-sheet-${selectedKey}`}
                  className="fixed inset-0 z-50 flex items-end justify-center"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Edit ${SANDBOX_DEFAULTS[selectedKey].label}`}
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    onClick={() => {
                      setSelectedKey(null);
                      setPopoverAnchor(null);
                    }}
                    className="fixed inset-0"
                    style={{ background: "var(--backdrop)", backdropFilter: "blur(4px)" }}
                  />
                  <motion.form
                    initial={{ y: "100%" }}
                    animate={{ y: 0 }}
                    exit={{ y: "100%" }}
                    transition={{ type: "spring", stiffness: 460, damping: 38 }}
                    onSubmit={handleSave}
                    data-testid="sandbox-mobile-sheet"
                    className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
                    style={{
                      background: "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                      boxShadow: "var(--shadow-popover)",
                    }}
                  >
                    <div
                      className="mx-auto mb-3 h-1 w-10 rounded-full"
                      style={{ background: "var(--border-strong)" }}
                      aria-hidden="true"
                    />
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-2 text-sm font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <RespLayerMark size={16} />
                        Edit {SANDBOX_DEFAULTS[selectedKey].label}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKey(null);
                          setPopoverAnchor(null);
                        }}
                        aria-label="Cancel edit"
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-[var(--bg-subtle)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    <input
                      ref={inputRef}
                      type="text"
                      value={draftValue}
                      onChange={(e) => setDraftValue(e.target.value)}
                      className="studio-input min-h-[44px] text-base"
                      style={{ fontSize: "16px" }}
                      aria-label="New value"
                    />
                    <p className="m-0 mt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                      Original: <strong>{SANDBOX_DEFAULTS[selectedKey].value}</strong>
                    </p>

                    <label
                      className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <input
                        type="checkbox"
                        checked={draftLocked}
                        onChange={(e) => setDraftLocked(e.target.checked)}
                        className="h-5 w-5 rounded"
                        style={{ accentColor: "var(--brand-primary)" }}
                      />
                      <span>Keep even if this website updates</span>
                    </label>

                    <div className="mt-4 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={handleResetField}
                        className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border-0 bg-transparent px-3 text-sm font-medium hover:bg-[var(--bg-subtle)]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Reset to Original
                      </button>
                      <Button type="submit" variant="primary" size="md" className="min-h-[44px] min-w-[104px]">
                        Save
                      </Button>
                    </div>
                  </motion.form>
                </div>
              ) : selectedKey && popoverAnchor ? (
                <motion.form
                  key={`popover-${selectedKey}`}
                  variants={popoverVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  onSubmit={handleSave}
                  className="popover-surface absolute z-30 w-[min(312px,calc(100%-24px))] p-4"
                  style={{
                    left: popoverAnchor.left,
                    top: popoverAnchor.top,
                    transform: popoverAnchor.placeBelow ? "translateY(0)" : "translateY(-100%)",
                  }}
                  aria-label={`Edit ${SANDBOX_DEFAULTS[selectedKey].label}`}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <RespLayerMark size={14} />
                      Edit {SANDBOX_DEFAULTS[selectedKey].label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(null);
                        setPopoverAnchor(null);
                      }}
                      aria-label="Cancel edit"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-[var(--bg-subtle)]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <input
                    ref={inputRef}
                    type="text"
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    className="studio-input"
                    aria-label="New value"
                  />
                  <p className="m-0 mt-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                    Original: <strong>{SANDBOX_DEFAULTS[selectedKey].value}</strong>
                  </p>

                  <label
                    className="mt-3 flex cursor-pointer items-center gap-2 text-xs"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <input
                      type="checkbox"
                      checked={draftLocked}
                      onChange={(e) => setDraftLocked(e.target.checked)}
                      className="h-4 w-4 rounded"
                      style={{ accentColor: "var(--brand-primary)" }}
                    />
                    <span>Keep even if this website updates</span>
                  </label>

                  <div className="mt-3.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleResetField}
                      className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium hover:underline"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Reset to Original
                    </button>
                    <Button type="submit" variant="primary" size="sm">
                      Save
                    </Button>
                  </div>
                </motion.form>
              ) : null}
            </AnimatePresence>

            {/* Embedded Floating Glass Pill */}
            <div className="absolute right-4 bottom-4 left-4 z-20 flex flex-col items-end gap-2 sm:right-5 sm:bottom-5 sm:left-auto">
              <AnimatePresence mode="wait">
                {pillExpanded ? (
                  <motion.div
                    key="pill-expanded"
                    layout
                    transition={pillExpandSpring}
                    initial={{ opacity: 0, scale: 0.94, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 4 }}
                    className="resplayer-glass-pill flex max-w-full flex-wrap items-center justify-end gap-2 px-3 py-2 sm:justify-start"
                    style={{ borderRadius: 16 }}
                  >
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditMode(true);
                        setPillExpanded(false);
                      }}
                    >
                      <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Page
                    </Button>
                    <ModeSwitch
                      value={sandboxMode}
                      onChange={setSandboxMode}
                      editedLabel="My Edits"
                      originalLabel="Original"
                      layoutId="sandbox-pill-switch"
                      ariaLabel="Toggle sandbox preview mode"
                    />
                    <Link
                      href="/playground/"
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
                      style={{ color: "var(--text-brand-link)", textDecoration: "none" }}
                    >
                      Playground
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => setPillExpanded(false)}
                      aria-label="Collapse floating pill"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent hover:bg-[var(--bg-subtle)]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </motion.div>
                ) : (
                  <motion.button
                    key="pill-collapsed"
                    layout
                    transition={pillExpandSpring}
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    type="button"
                    onClick={() => setPillExpanded(true)}
                    className="resplayer-glass-pill flex cursor-pointer items-center gap-2.5 px-4 py-2 text-xs font-semibold"
                    style={{ color: "var(--text-primary)" }}
                    aria-expanded={pillExpanded}
                    aria-label={`${pillLabel}, expand RespLayer floating control pill`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        !isOriginalView && activeSandboxEditCount > 0 ? "studio-dot-pulse" : ""
                      }`}
                      style={{
                        background: isOriginalView
                          ? "var(--state-original)"
                          : activeSandboxEditCount > 0
                            ? "var(--state-edited)"
                            : "var(--brand-primary)",
                        color: isOriginalView ? "var(--state-original)" : "var(--state-edited)",
                      }}
                      aria-hidden="true"
                    />
                    <span data-testid="sandbox-pill-label">{pillLabel}</span>
                    <ChevronUp className="h-3.5 w-3.5" style={{ color: "var(--text-secondary)" }} aria-hidden="true" />
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
