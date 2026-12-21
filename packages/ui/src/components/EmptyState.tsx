"use client";

import React from "react";

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
  ...props
}: EmptyStateProps) {
  return (
    <div className={`rl-empty ${className}`.trim()} {...props}>
      {icon ? (
        <div className="rl-empty__icon" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <h3 className="rl-empty__title">{title}</h3>
      <p className="rl-empty__description">{description}</p>
      {action ? <div style={{ marginTop: 8 }}>{action}</div> : null}
    </div>
  );
}
