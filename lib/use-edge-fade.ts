"use client";
import { useEffect, useState, type CSSProperties, type RefObject } from "react";

export interface Edges {
  left: boolean;
  right: boolean;
}

const TOLERANCE = 2;
const FADE = 28;

/** Which edges of a sideways scroller have more content beyond them (2px tolerance for sub-pixel widths). */
export function fadeEdges(scrollLeft: number, clientWidth: number, scrollWidth: number): Edges {
  return { left: scrollLeft > TOLERANCE, right: scrollLeft + clientWidth < scrollWidth - TOLERANCE };
}

/** A 28px mask fade on each edge that has more content beyond it; nothing when everything fits. */
export function edgeMask({ left, right }: Edges): CSSProperties {
  if (!left && !right) return {};
  const g = `linear-gradient(to right, ${left ? "transparent 0" : "#000 0"}, #000 ${FADE}px, #000 calc(100% - ${FADE}px), ${right ? "transparent 100%" : "#000 100%"})`;
  return { maskImage: g, WebkitMaskImage: g };
}

/** Tracks `fadeEdges` for the scroller in `ref`, on scroll and on resize of the scroller or its content. */
export function useEdgeFade(ref: RefObject<HTMLElement | null>): Edges {
  const [edges, setEdges] = useState<Edges>({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const next = fadeEdges(el.scrollLeft, el.clientWidth, el.scrollWidth);
      setEdges((cur) => (cur.left === next.left && cur.right === next.right ? cur : next));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(read);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    return () => {
      el.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [ref]);
  return edges;
}
