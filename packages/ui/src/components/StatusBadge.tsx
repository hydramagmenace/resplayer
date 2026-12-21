"use client";

import React from "react";

export type StatusBadgeTone = "edited" | "original" | "brand" | "neutral" | "danger";

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: StatusBadgeTone;
  dot?: boolean;
}

export function StatusBadge({
  tone = "neutral",
  dot = true,
  className = "",
  children,
  ...props
}: StatusBadgeProps) {
  return (
    <span className={`rl-badge rl-badge--${tone} ${className}`.trim()} {...props}>
      {dot ? <span className="rl-badge__dot" aria-hidden="true" /> : null}
      <span className="rl-badge__content">{children}</span>
    </span>
  );
}
