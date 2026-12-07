// Shared scroll-edge fade helper for builder scroll areas (panels, conversation view,
// split pane, version list). Hides native scrollbars via CSS and shows a soft mask fade
// only on edges that still have content to scroll in that direction.

export type ScrollAxis = 'y' | 'x';

const updaters = new WeakMap<HTMLElement, () => void>();

/** Attach a scroll + resize + mutation listener that toggles edge-fade classes on `el`. */
export function attachScrollFade(el: HTMLElement, axis: ScrollAxis = 'y'): () => void {
  const existing = updaters.get(el);
  if (existing) {
    existing();
    return () => {};
  }

  el.classList.add(axis === 'y' ? 'scroll-fade' : 'scroll-fade-x');

  let raf = 0;
  const measure = () => {
    raf = 0;
    if (!el.isConnected) return;
    if (axis === 'y') {
      const moreTop = el.scrollTop > 2;
      const moreBottom = el.scrollHeight - el.clientHeight - el.scrollTop > 2;
      el.classList.toggle('fade-top', moreTop);
      el.classList.toggle('fade-bottom', moreBottom);
    } else {
      const moreLeft = el.scrollLeft > 2;
      const moreRight = el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
      el.classList.toggle('fade-left', moreLeft);
      el.classList.toggle('fade-right', moreRight);
    }
  };

  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(measure);
  };

  el.addEventListener('scroll', schedule, { passive: true });
  const ro = new ResizeObserver(schedule);
  ro.observe(el);
  const mo = new MutationObserver(schedule);
  mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden', 'class'] });
  window.addEventListener('resize', schedule);

  updaters.set(el, schedule);
  schedule();

  return () => {
    if (raf) cancelAnimationFrame(raf);
    el.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    ro.disconnect();
    mo.disconnect();
    updaters.delete(el);
  };
}

/** Trigger an immediate edge-fade recomputation for a previously attached container. */
export function refreshScrollFade(el: HTMLElement | null | undefined): void {
  if (!el) return;
  updaters.get(el)?.();
}
