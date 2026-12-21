"use client";

import React, { useId } from "react";
import { motion } from "framer-motion";
import { modeSwitchSpring } from "../motion";

export type PreviewMode = "edited" | "original";

export interface ModeSwitchProps {
  value: PreviewMode;
  onChange: (next: PreviewMode) => void;
  editedLabel?: string;
  originalLabel?: string;
  layoutId?: string;
  className?: string;
  ariaLabel?: string;
}

export function ModeSwitch({
  value,
  onChange,
  editedLabel = "My Edits",
  originalLabel = "Original",
  layoutId,
  className = "",
  ariaLabel = "Preview mode",
}: ModeSwitchProps) {
  const generatedId = useId();
  const thumbLayoutId = layoutId ?? `rl-mode-thumb-${generatedId}`;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`rl-mode-switch ${className}`.trim()}
    >
      <button
        type="button"
        aria-pressed={value === "edited"}
        onClick={() => onChange("edited")}
        className={`rl-mode-switch__option ${
          value === "edited" ? "rl-mode-switch__option--active-edited" : ""
        }`.trim()}
      >
        {value === "edited" ? (
          <motion.span
            layoutId={thumbLayoutId}
            transition={modeSwitchSpring}
            className="rl-mode-switch__thumb"
            aria-hidden="true"
          />
        ) : null}
        <span
          className="rl-badge__dot"
          style={{
            background: value === "edited" ? "var(--state-edited)" : "var(--text-muted)",
          }}
          aria-hidden="true"
        />
        <span>{editedLabel}</span>
      </button>

      <button
        type="button"
        aria-pressed={value === "original"}
        onClick={() => onChange("original")}
        className={`rl-mode-switch__option ${
          value === "original" ? "rl-mode-switch__option--active-original" : ""
        }`.trim()}
      >
        {value === "original" ? (
          <motion.span
            layoutId={thumbLayoutId}
            transition={modeSwitchSpring}
            className="rl-mode-switch__thumb"
            aria-hidden="true"
          />
        ) : null}
        <span
          className="rl-badge__dot"
          style={{
            background: value === "original" ? "var(--state-original)" : "var(--text-muted)",
          }}
          aria-hidden="true"
        />
        <span>{originalLabel}</span>
      </button>
    </div>
  );
}
