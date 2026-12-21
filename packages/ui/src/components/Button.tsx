"use client";

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { buttonTap } from "../motion";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends Omit<HTMLMotionProps<"button">, "ref"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", className = "", type = "button", disabled, ...props },
  ref
) {
  const classes = `rl-btn rl-btn--${variant} rl-btn--${size} ${className}`.trim();

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      className={classes}
      whileTap={disabled ? undefined : buttonTap.whileTap}
      transition={buttonTap.transition}
      {...props}
    />
  );
});
