'use client';

import { forwardRef, useLayoutEffect, useRef } from 'react';

// A textarea that grows to fit its content instead of scrolling inside a fixed
// box. Sizes itself on mount (so values seeded from the server show in full), on
// every change, when its width changes and when web fonts finish loading. CSS supplies the min-height (so empty fields still look like
// inputs) and a max-height safety valve for runaway content.
export const AutoGrowTextarea = forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function AutoGrowTextarea({ value, className, ...rest }, forwarded) {
  const innerRef = useRef<HTMLTextAreaElement>(null);

  const setRefs = (el: HTMLTextAreaElement | null) => {
    innerRef.current = el;
    if (typeof forwarded === 'function') forwarded(el);
    else if (forwarded) forwarded.current = el;
  };

  const fit = () => {
    const el = innerRef.current;
    // A textarea in a hidden pane measures 0: leave it until it has a width.
    if (!el || el.clientWidth === 0) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useLayoutEffect(fit, [value]);

  // The same text takes more lines in a narrower box or once the real font
  // replaces the fallback. Re-fit on a width change (not on the height change
  // fit() itself makes) and when the page's fonts finish loading; otherwise the
  // box keeps the height of the first measurement and cuts the text off.
  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) fit();
    });
    if (typeof ResizeObserver === 'undefined') return () => { cancelled = true; };
    let lastWidth = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === lastWidth) return;
      lastWidth = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
    // fit reads the element live, so this runs once.
  }, []);

  return <textarea ref={setRefs} value={value} className={className} {...rest} />;
});
