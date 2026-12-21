"use client";

import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  { interactive = false, className = "", ...props },
  ref
) {
  const classes = `rl-card ${interactive ? "rl-card--interactive" : ""} ${className}`.trim();
  return <div ref={ref} className={classes} {...props} />;
});
