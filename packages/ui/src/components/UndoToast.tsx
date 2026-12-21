"use client";

import React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { toastVariants } from "../motion";

export interface UndoToastProps {
  open: boolean;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
}

export function UndoToast({
  open,
  message,
  actionLabel = "Undo",
  onAction,
  onDismiss,
}: UndoToastProps) {
  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="status"
          aria-live="polite"
          className="rl-toast"
          variants={toastVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <span
            aria-hidden="true"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              borderRadius: 9999,
              background: "var(--state-original)",
              color: "#FFFFFF",
              flexShrink: 0,
            }}
          >
            <Check size={13} strokeWidth={2.5} />
          </span>
          <span>{message}</span>
          {onAction ? (
            <button type="button" onClick={onAction} className="rl-toast__action">
              {actionLabel}
            </button>
          ) : null}
          {onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="rl-toast__close"
            >
              <X size={15} strokeWidth={2} />
            </button>
          ) : null}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
