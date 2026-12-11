import { type ReactNode, useState } from "react";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../hooks/useMediaQuery";
import { Drawer } from "../ui/Drawer";
import { GameMenu, type GameMenuItem } from "./GameMenu";
import type { MoveNav } from "./move-nav";
import { PhoneBar, type PhoneBarMode } from "./PhoneBar";

/**
 * The phone bar for a screen that is not a `GameScreen`: a match-history
 * replay that lays itself out as a page. Same bar, same ☰ sheet; pinned to
 * the bottom of the screen (with a spacer, so the page's end is never under
 * it). Renders nothing on a wide screen — the page's own controls stay.
 */
export function PhoneBarDock({
  mode = "review",
  nav,
  menu,
  panel,
}: {
  mode?: PhoneBarMode;
  nav: MoveNav;
  menu: readonly GameMenuItem[];
  /** The bar's panel slot (Analysis / History): its sheet's title and content. */
  panel?: { label: string; content: ReactNode };
}) {
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  if (wide) return null;
  return (
    <>
      <div aria-hidden="true" className="h-phone-bar shrink-0" />
      <div className="fixed inset-x-0 bottom-0 z-nav">
        <PhoneBar
          mode={mode}
          nav={nav}
          onMenu={() => setMenuOpen(true)}
          left={null}
          panel={panel ? { label: panel.label, onOpen: () => setPanelOpen(true) } : null}
          again={menu.find((i) => i.again) ?? null}
        />
      </div>
      {menuOpen && <GameMenu items={menu} onClose={() => setMenuOpen(false)} />}
      {panelOpen && panel && (
        <Drawer side="bottom" title={panel.label} onClose={() => setPanelOpen(false)}>
          {panel.content}
        </Drawer>
      )}
    </>
  );
}
