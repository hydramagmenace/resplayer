import type { Transition, Variants } from "framer-motion";

/**
 * RespLayer Motion Choreography Presets (Section 8.4).
 * Animates exclusively GPU-friendly `transform` and `opacity`.
 */

export const buttonTap = {
  whileTap: { scale: 0.97 },
  transition: { duration: 0.09, ease: [0.2, 0, 0, 1] as const },
};

export const modeSwitchSpring: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 32,
};

export const pillExpandSpring: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 30,
};

export const popoverVariants: Variants = {
  initial: {
    opacity: 0,
    scale: 0.95,
    y: 6,
  },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: [0.16, 1, 0.3, 1],
    },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 4,
    transition: {
      duration: 0.14,
      ease: [0.4, 0, 1, 1],
    },
  },
};

export const toastVariants: Variants = {
  initial: {
    opacity: 0,
    y: 16,
    scale: 0.96,
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 480,
      damping: 28,
    },
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.97,
    transition: {
      duration: 0.16,
      ease: [0.4, 0, 1, 1],
    },
  },
};

export const cardGridVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.035,
    },
  },
};

export const cardItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: (index = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.26,
      delay: Math.min(index, 5) * 0.035,
      ease: [0.16, 1, 0.3, 1],
    },
  }),
};

export const hoverOutlineTransition: Transition = {
  duration: 0.12,
  ease: "easeOut",
};
