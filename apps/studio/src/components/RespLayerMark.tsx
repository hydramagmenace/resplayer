import React from "react";

export function RespLayerMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="32" height="32" rx="7" fill="#0B57D0" />
      <rect x="6.5" y="6.5" width="14" height="14" rx="3.2" fill="#FFFFFF" fillOpacity="0.42" />
      <rect x="10.7" y="10.7" width="15.6" height="15.6" rx="4" fill="#0B57D0" />
      <rect x="11.5" y="11.5" width="14" height="14" rx="3.2" fill="#FFFFFF" />
    </svg>
  );
}
