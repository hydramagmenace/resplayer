"use client";

import React from "react";
import { ArrowRight } from "lucide-react";

export interface BeforeAfterChipProps extends React.HTMLAttributes<HTMLDivElement> {
  before: string;
  after: string;
}

export function BeforeAfterChip({
  before,
  after,
  className = "",
  ...props
}: BeforeAfterChipProps) {
  return (
    <div className={`rl-chip ${className}`.trim()} {...props}>
      <span className="rl-chip__before">{before}</span>
      <span className="rl-chip__arrow" aria-hidden="true">
        <ArrowRight size={14} strokeWidth={2} />
      </span>
      <span className="rl-chip__after">{after}</span>
    </div>
  );
}
