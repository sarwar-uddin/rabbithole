import { createPortal } from 'react-dom';

/** Where to show a tip: the top-centre of an element, in viewport coordinates. */
export function tipAnchor(el: HTMLElement | null): { x: number; y: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top };
}

/** A small tooltip above a point, rendered in a portal so cards can't clip it. */
export function Tip(props: { at: { x: number; y: number } | null; id: string; children: string }) {
  if (!props.at) return null;
  return createPortal(
    <span
      id={props.id}
      role="tooltip"
      className="tip pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-full rounded bg-desk-2 px-2 py-1 font-sans text-xs whitespace-nowrap text-chalk shadow-lg ring-1 ring-desk-line"
      style={{ left: props.at.x, top: props.at.y - 6 }}
    >
      {props.children}
    </span>,
    document.body,
  );
}
