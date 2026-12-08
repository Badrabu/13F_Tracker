import { useEffect, useRef, useState, type ReactNode } from "react";

/** Measured width of the wrapper; 0 until measured, so charts never draw at a guessed size. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { const n = Math.round(el.getBoundingClientRect().width); if (n > 0) setW(n); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export type Tip = { x: number; y: number; node: ReactNode };
export function VizTip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x, 120), Math.max(120, width - 120));
  return <div className="viz-tip" role="tooltip" style={{ left, top: tip.y }}>{tip.node}</div>;
}
