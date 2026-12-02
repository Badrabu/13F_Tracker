import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const query = window.matchMedia("(min-width: 1200px)");
const subscribe = (fn: () => void) => {
  query.addEventListener("change", fn);
  return () => query.removeEventListener("change", fn);
};
export const useDesktopEvidence = () => useSyncExternalStore(subscribe, () => query.matches);

export function EvidenceSurface({ desktop, title, description, selection, close, children }: {
  desktop: boolean; title: string; description: string; selection: string; close: () => void; children: ReactNode;
}) {
  const region = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!desktop || !region.current) return;
    region.current.scrollTop = 0;
    region.current.focus({preventScroll:true});
  }, [selection, desktop]);
  useLayoutEffect(() => {
    if (!desktop) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"],[role="menu"],[role="listbox"]')) return;
      e.preventDefault(); close();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [desktop, close]);
  if (!desktop) return <Dialog open onOpenChange={open => {if (!open) close();}}>
    <DialogContent className="evidence-dialog" data-testid="move-evidence" onCloseAutoFocus={e => e.preventDefault()}>
      <DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription>
      {children}
    </DialogContent>
  </Dialog>;
  return <aside ref={region} className="desktop-evidence" role="region" aria-labelledby="selected-evidence-title"
    tabIndex={-1} data-testid="move-evidence">
    <header className="evidence-heading">
      <div><span className="section-label">FILING EVIDENCE</span><h2 id="selected-evidence-title">{title}</h2></div>
      <button className="icon-button" aria-label="Close evidence" onClick={close}><X size={18}/></button>
    </header>
    <div className="evidence-body"><p className="evidence-identity">{description}</p>{children}</div>
  </aside>;
}
