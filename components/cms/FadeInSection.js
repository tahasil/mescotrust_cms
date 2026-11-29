"use client";

import { useState, useEffect, useRef } from "react";

/**
 * Scroll-triggered fade-in animation wrapper.
 * Reads --fade-enabled and --fade-threshold from CSS custom properties (set by theme settings).
 * Shows content straight away when the device asks for reduced motion.
 * CSS lives in globals.css (.fadeEffects / .fadeEffects.is-visible).
 */
export default function FadeInSection({
  children,
  className = "",
  as: Wrapper = "div",
  ...rest
}) {
  const [isVisible, setIsVisible] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const styles = getComputedStyle(document.documentElement);
    const enabled = styles.getPropertyValue("--fade-enabled").trim();
    if (
      enabled === "0" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisabled(true);
      return;
    }

    const threshold = parseFloat(styles.getPropertyValue("--fade-threshold")) || 0.1;
    // Reveals once and stays. Hiding again moved the section back into view,
    // which revealed it, which moved it out: it flickered with no scrolling at all.
    // On phones a flick outruns any fade, so it starts well before the section
    // arrives and is finished by the time it's on screen.
    const rootMargin = window.matchMedia("(max-width: 768px)").matches
      ? "0px 0px 60% 0px"
      : "0px 0px -50px 0px";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const cls = disabled
    ? `fadeEffects fade-disabled ${className}`.trim()
    : `fadeEffects ${isVisible ? "is-visible" : ""} ${className}`.trim();

  return (
    <Wrapper ref={ref} className={cls} {...rest}>
      {children}
    </Wrapper>
  );
}
