import { useEffect } from "react";

/**
 * Makes an Ant Design Carousel wait while the keyboard is on it: spread this on the element around the
 * slider and its buttons, with the Carousel's ref. The Carousel's own `pauseOnFocus` only notices focus
 * on the slide itself, never on a link in it.
 */
export const waitForKeyboard = (carouselRef) => ({
  onFocus: (event) => event.target.matches(":focus-visible") && carouselRef.current?.innerSlider?.onSlideFocus(),
  onBlur: (event) => !event.currentTarget.contains(event.relatedTarget) && carouselRef.current?.innerSlider?.onSlideBlur(),
});

/**
 * Sliders made with Ant Design's Carousel keep copies of their slides beside the visible one. Screen
 * readers don't get those, but Tab stopped at every link in them, out of sight. Each time Tab is
 * pressed, links in hidden slides leave the Tab order and those in the visible slide come back.
 */
export function useSlideTabOrder() {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Tab") return;
      for (const link of document.querySelectorAll(".slick-slide :is(a[href], button, input, select, textarea)")) {
        const hidden = link.closest(".slick-slide").getAttribute("aria-hidden") === "true";
        if (hidden && link.tabIndex >= 0) {
          link.dataset.hiddenSlide = "";
          link.tabIndex = -1;
        } else if (!hidden && "hiddenSlide" in link.dataset) {
          delete link.dataset.hiddenSlide;
          link.removeAttribute("tabindex");
        }
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
