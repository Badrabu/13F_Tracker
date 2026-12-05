import { useSyncExternalStore } from "react";
import { Activity, GitCompareArrows, Layers, Users, Ellipsis } from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { CONGRESS_NAME, viewLabel } from "@shared/labels";
import { MOBILE_MORE, MOBILE_PRIMARY } from "@/lib/nav";

const mobile = window.matchMedia("(max-width: 700px)");
const subscribe = (fn: () => void) => {
  mobile.addEventListener("change", fn);
  return () => mobile.removeEventListener("change", fn);
};
export const useMobileNavigation = () => useSyncExternalStore(subscribe, () => mobile.matches);
const primary = [
  [MOBILE_PRIMARY[0], "Moves", Activity], [MOBILE_PRIMARY[1], "Crowd", GitCompareArrows],
  [MOBILE_PRIMARY[2], "Options", Layers], [MOBILE_PRIMARY[3], "Watchlist", Users],
] as const;
export function MobileNav({ current, onGo }: { current: string; onGo: (key: string) => void }) {
  const moreCurrent = [...MOBILE_MORE, "Dossier"].includes(current);
  return <nav className="mobile-tabs" aria-label="Primary">
    {primary.map(([key, label, Icon]) => <button key={key} data-testid={`nav-${key}`}
      aria-current={current === key ? "page" : undefined} onClick={() => onGo(key)}>
      <Icon aria-hidden="true" size={19}/><span>{label}</span>
    </button>)}
    <Menu.Root>
      <Menu.Trigger asChild><button data-testid="nav-more" aria-current={moreCurrent ? "location" : undefined}>
        <Ellipsis aria-hidden="true" size={19}/><span>More</span>
      </button></Menu.Trigger>
      <Menu.Portal><Menu.Content className="mobile-more" side="top" align="end" sideOffset={8} collisionPadding={8}>
        <Menu.Item disabled className="mobile-private">Private preview</Menu.Item>
        {MOBILE_MORE.map(key => <Menu.Item key={key} data-testid={`nav-${key}`}
          aria-current={current === key ? "page" : undefined} onSelect={() => onGo(key)}>
          {key === "Congress" ? CONGRESS_NAME : viewLabel(key)}
        </Menu.Item>)}
      </Menu.Content></Menu.Portal>
    </Menu.Root>
  </nav>;
}
