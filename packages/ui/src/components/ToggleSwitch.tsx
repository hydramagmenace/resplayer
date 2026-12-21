"use client";

import React from "react";
import { motion } from "framer-motion";
import { modeSwitchSpring } from "../motion";

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
  ariaLabel?: string;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
  id,
  className = "",
  ariaLabel,
}: ToggleSwitchProps) {
  return (
    <label className={`rl-toggle ${className}`.trim()} htmlFor={id}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        className={`rl-toggle__track ${checked ? "rl-toggle__track--checked" : ""}`.trim()}
      >
        <motion.span
          className="rl-toggle__thumb"
          animate={{ x: checked ? 20 : 0 }}
          transition={modeSwitchSpring}
        />
      </button>
      {label ? <span>{label}</span> : null}
    </label>
  );
}
