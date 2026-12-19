import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useOptionalGameShell } from "../../hooks/useGameShell";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/cn";
import { DEBUG_LAYOUT } from "../../lib/debug";
import {
  BookIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  PauseIcon,
  PlayIcon,
} from "../icons";
import { Button } from "../ui/Button";
import { Drawer } from "../ui/Drawer";
import { IconButton } from "../ui/IconButton";
import { Eyebrow } from "../ui/Label";
import { GameActionBar } from "./GameActionBar";
import { endActionItems, GameMenu, type GameMenuItem } from "./GameMenu";
import { useGameChrome } from "./game-chrome";
import { type MoveNav, NO_MOVE_NAV } from "./move-nav";
import { PhoneBar, type PhoneBarMode } from "./PhoneBar";

// ── GameScreen ───────────────────────────────────────────────────────────
//
// The one board layout. Every playable game renders this as its root and
// fills the slots; GameScreen owns all shared chrome — rails, padding, the
// fan tray, and what happens to the rails when the viewport can't fit them.
//
// PHONE-SAFE BY DEFAULT. Below `lg` (64rem) the two rails leave the board
// row entirely and re-surface in a bottom sheet behind the PHONE BAR — one
// row of five big buttons, the same in every game (`PhoneBar.tsx`):
//   live    ☰ Menu · side panel · History · ‹ · ›
//   review  ☰ Menu · Analysis · ▶ Play · ‹ · ›
// It replaces the `actionBar` on a phone: a game's bar buttons go into the
// ☰ sheet as `menu` items, an answer-now prompt (accept a draw?) into
// `notice`. ‹ › step through `nav` — by default the shell's live look-back,
// so every live game can look back with no code of its own. The board gets
// the full width, and the rails are one tap away. On a
// 360px phone the old always-visible rails spent 544px on chrome before the
// board got a pixel. A game does nothing to get this; the rails are mounted
// in exactly one place at a time (row OR sheet, decided by a media query in
// JS, never both), so stateful rail content is never double-mounted.
//
//   mobileRails="none"  — the game re-surfaces its rail content itself inside
//                         the board (the bar's panel slots stay, disabled).
//   pinSidebars         — legacy escape hatch: keep both rails in the row at
//                         every width. No game uses it; it exists so a board
//                         whose rail IS the game (a status track that must
//                         stay visible) has a sanctioned way to say so.
//
// Rail widths are the `--layout-board-rail-w` / `--layout-history-rail-w`
// constants (index.css), consumed as `w-board-rail` / `w-history-rail`.
//
// ONE GUTTER. Every block — the two rails, the board, the action row, the
// fan — is separated from its neighbours and from the screen edge by the
// same `gap-2` / `p-2` (8px), spelled once on the containers, never as
// per-block margins or paddings. That is what makes the rails' top and
// bottom edges line up with the board's and the fan's, and the gap beside
// History equal the gap above the action row. A block's INTERNAL padding
// (`p-4` inside a rail) is its own business; its distance to anything else
// is the gutter.

export type GameScreenMobileRails = "sheet" | "none";

interface GameScreenProps {
  /** Background class applied to the root container (e.g. "bg-black"). */
  background?: string;
  /**
   * A CSS `background-image` under the whole board (a table surface, with any
   * darkening layers in front of it), drawn over `background`.
   */
  backdrop?: string;
  /** Extra classes on the content area (e.g. "mx-auto max-w-2xl"). Gap and padding are built-in. */
  contentClassName?: string;
  /** History log content (right rail). GameScreen provides the rail chrome. */
  sidebar?: ReactNode;
  /** The right rail's heading and phone sheet name. Default "History". */
  sidebarTitle?: string;
  /** The right rail's width: `history` (`--layout-history-rail-w`, default) or
   *  `explorer` (`--layout-explorer-rail-w`, for a table such as the chess
   *  trainer's move explorer). */
  sidebarWidth?: "history" | "explorer";
  /** Left rail content (score, status, approach track, …). Spans the board
   *  height, not the fan row. */
  leftSidebar?: ReactNode;
  /** Heading shown above the left rail on wide screens (e.g. "Score",
   *  "Approach"). Also names the rail's phone sheet unless `leftSidebarLabel`
   *  overrides it. */
  leftSidebarTitle?: string;
  /** The left rail's width: `board` (`--layout-board-rail-w`, default) or
   *  `wide` (`--layout-history-rail-w`, for a folder tree with counts). */
  leftSidebarWidth?: "board" | "wide";
  /** Name for the left rail's phone button + sheet when the wide rail should
   *  carry no heading (a panel that draws its own). Defaults to
   *  `leftSidebarTitle`, then "Score". */
  leftSidebarLabel?: string;
  /** Card hand component (CardFan, PlayerHand, etc.). Pinned to the bottom
   *  in a row of fixed height (`--layout-fan-h`); shorter content centres. */
  fan?: ReactNode;
  /** Controls above the card fan (Confirm button, Pass/Take, status, etc.).
   *  ONE row of fixed height (`--layout-actions-h`); never wrap. */
  fanActions?: ReactNode;
  /**
   * Phones (below `lg`) drop the `fanActions` row altogether: the game's
   * controls open in a sheet from the hand there, so a row that would always
   * be empty gives its height to the board. Still fixed — the row is never
   * there on a phone, in any phase, so nothing moves.
   */
  fanActionsWideOnly?: boolean;
  /**
   * Phones (below `lg`): the fan slot is as tall as the `fan` itself instead
   * of the fixed `h-fan`, and the hand runs down to the phone bar with no
   * gutter under it — for a `CardFan`, whose cards shrink with the screen's
   * width (and only with it, so the slot still never moves mid-game).
   */
  fanFitsPhone?: boolean;
  /** A game-wide control bar pinned to the very bottom of the column — from
   *  the screen edge (under the left rail) to the History rail — on every
   *  view, fan or no fan. For games whose controls outgrow one fixed
   *  `fanActions` row or that show no hand most of the time (The Hunger). */
  actionBar?: ReactNode;
  /** Main game board content. */
  children: ReactNode;
  /** Skip content-area padding and flex-col (for edge-to-edge canvas games). */
  noPadding?: boolean;
  /** What the rails become below `lg`. Default "sheet". */
  mobileRails?: GameScreenMobileRails;
  /** Legacy: keep both rails in the row at every viewport width. */
  pinSidebars?: boolean;
  /**
   * Scale the whole wide layout to the space it is given, as one picture:
   * the board is designed on a `width` × `height` canvas (CSS px, the area
   * under the top nav) and `zoom`ed by min(available / canvas) — clamped to
   * `min`..`max` so text never gets unreadably small (below `min` the layout
   * reflows instead). Every screen then shows the same proportions: map,
   * rails and History keep their share instead of the fixed-width rails
   * eating a small screen. Phones (below `lg`) keep the sheet layout.
   */
  fitTo?: { width: number; height: number; min?: number; max?: number };
  /** Which phone bar: `live` (default) or `review` (a finished game's review, a replay). */
  mode?: PhoneBarMode;
  /**
   * What the phone bar's ‹ › step through. Default: in live mode the shell's
   * look-back over this game's positions; in review mode nothing (disabled).
   */
  nav?: MoveNav;
  /** The ☰ sheet's items: the game's own bar buttons (resign, flip, PGN…). */
  menu?: readonly GameMenuItem[];
  /** Phones: a slim strip above the bar for something to answer now (a draw offer). */
  notice?: ReactNode;
  /** Phones: no bar at all — for table companions, which are tools, not games. */
  noPhoneBar?: boolean;
}

const HISTORY_LABEL = "History";
const DEFAULT_LEFT_LABEL = "Score";

type OpenRail = "left" | "right" | null;

export default function GameScreen({
  background,
  backdrop,
  contentClassName,
  sidebar,
  sidebarTitle = HISTORY_LABEL,
  sidebarWidth = "history",
  leftSidebar,
  leftSidebarTitle,
  leftSidebarLabel,
  leftSidebarWidth = "board",
  fan,
  fanActions,
  fanActionsWideOnly = false,
  fanFitsPhone = false,
  actionBar,
  children,
  noPadding,
  mobileRails = "sheet",
  pinSidebars = false,
  fitTo,
  mode: modeProp,
  nav,
  menu,
  notice,
  noPhoneBar = false,
}: GameScreenProps) {
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const railsInRow = pinSidebars || wide;
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const zoom = useFitZoom(root, wide ? fitTo : undefined);
  const [openRail, setOpenRail] = useState<OpenRail>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const shell = useOptionalGameShell();
  const chrome = useGameChrome(shell?.chrome ?? null);
  // A saved game shown through the live board (`ViewReplay`) is a review.
  const replay = shell?.replay;
  const mode: PhoneBarMode = modeProp ?? (replay ? "review" : "live");

  // A sheet left open across a rotate/resize into the wide layout would sit
  // over a board that now shows the same rail in its row.
  useEffect(() => {
    if (railsInRow) {
      setOpenRail(null);
      setMenuOpen(false);
    }
  }, [railsInRow]);

  const leftLabel = leftSidebarLabel ?? leftSidebarTitle ?? DEFAULT_LEFT_LABEL;
  const hasRails = leftSidebar != null || sidebar != null;
  const showRailBar = !railsInRow && mobileRails === "sheet" && hasRails && noPhoneBar;
  const showPhoneBar = !wide && !noPhoneBar;
  const sheets = mobileRails === "sheet" && !railsInRow;

  const barNav =
    nav ?? (mode === "live" || replay ? (shell?.lookBack.nav ?? NO_MOVE_NAV) : NO_MOVE_NAV);
  // A live look-back is on an earlier position (`live: false` is only ever a live game's).
  const lookingBack = mode === "live" && !replay && barNav.live === false;
  const rulesUrl = shell?.def.rulesUrl;
  const menuItems = useMemo((): GameMenuItem[] => {
    const own = menu ?? [];
    const back: GameMenuItem[] = replay?.onBack
      ? [{ id: "replay-back", label: "Back to history", group: "end", onSelect: replay.onBack }]
      : [];
    const end = own.some((i) => i.group === "end")
      ? []
      : [...back, ...endActionItems(chrome.endActions)];
    const books =
      rulesUrl === undefined
        ? []
        : typeof rulesUrl === "string"
          ? [{ label: "How to play", url: rulesUrl }]
          : rulesUrl.map((r) => ({ label: `How to play: ${r.label}`, url: r.url }));
    const rules = books.map(
      (b): GameMenuItem => ({
        id: `rules-${b.url}`,
        label: b.label,
        group: "view",
        icon: <BookIcon className="h-4 w-4" />,
        onSelect: () => window.open(b.url, "_blank", "noopener"),
      }),
    );
    return [...end, ...own, ...rules];
  }, [menu, chrome.endActions, rulesUrl, replay]);
  // In review mode the panel slot is the analysis rail (the right one, else the left).
  const panelRail: OpenRail =
    mode === "review"
      ? sidebar != null
        ? "right"
        : leftSidebar != null
          ? "left"
          : null
      : sidebar != null
        ? "right"
        : null;
  const panelLabel = panelRail === "right" ? sidebarTitle : leftLabel;

  return (
    // `relative z-raised` is load-bearing: the theme's ambient layer is fixed
    // at `z-0` over the whole page. Without a positioning context here,
    // GameScreen's static descendants (rails, fan tray, History) paint at
    // CSS-painting step 3 and the fixed layer at step 6 — i.e. it covers
    // them. Raising GameScreen puts its whole subtree above it.
    <div
      ref={setRoot}
      className={cn("relative z-raised flex min-h-0 flex-1 gap-2 p-2", background)}
      style={{
        ...(zoom !== 1 ? { zoom } : {}),
        ...(backdrop
          ? { backgroundImage: backdrop, backgroundSize: "cover", backgroundPosition: "center" }
          : {}),
      }}
      data-zoom={zoom !== 1 ? zoom.toFixed(3) : undefined}
    >
      {/* PC-first layout: the left rail + board sit on top; the fan / controls
          span the full width underneath (from the screen edge to the History
          rail). History itself spans the complete height on the right, so its
          top and bottom edges are the board's top and the fan's bottom. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-h-0 flex-1 gap-2">
          {railsInRow && leftSidebar && (
            <aside
              className={cn(
                "flex shrink-0 flex-col overflow-y-auto rounded-card-xl bg-surface-900/60 p-4",
                leftSidebarWidth === "wide" ? "w-history-rail" : "w-board-rail",
                DEBUG_LAYOUT && "border-2 border-fuchsia-400 bg-fuchsia-400/10",
              )}
            >
              {leftSidebarTitle && (
                <Eyebrow as="h3" size="lg" tone="neutral" className="mb-3 shrink-0 font-bold">
                  {leftSidebarTitle}
                </Eyebrow>
              )}
              {leftSidebar}
            </aside>
          )}
          {noPadding ? (
            <div className="min-h-0 min-w-0 flex-1">{children}</div>
          ) : (
            // Phone boards are taller than the viewport, so the content column
            // scrolls below `lg`; desktop boards are built to fit and keep the
            // overflow visible so nothing inside them gets clipped. No padding
            // of its own: the gutter is its distance to everything.
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto lg:overflow-visible",
                contentClassName,
              )}
            >
              {children}
            </div>
          )}
        </div>
        {showRailBar && (
          <RailBar
            leftLabel={leftSidebar != null ? leftLabel : null}
            historyLabel={sidebar != null ? sidebarTitle : null}
            onOpen={setOpenRail}
          />
        )}
        {fan != null && (
          // The tray is a FIXED-height region — the same in every game and
          // every phase. Both rows are hard heights (`h-actions`, `h-fan`,
          // the layout tokens in index.css), never min-heights: a control
          // that appears, a caption that wraps, a hand that empties into a
          // tray must fit the space it is given, not move the board above
          // it. Content centres inside each row; a card fan lifting on hover
          // may paint over the action row (overflow stays visible).
          <div data-testid="fan-tray" className="flex shrink-0 flex-col gap-2">
            {(wide || !fanActionsWideOnly) && (
              <div
                data-testid="fan-actions"
                className={cn(
                  "flex h-actions shrink-0 items-center justify-center",
                  DEBUG_LAYOUT && "border-2 border-yellow-400 bg-yellow-400/10",
                )}
              >
                {fanActions}
              </div>
            )}
            <div
              data-testid="fan-slot"
              className={cn(
                "flex shrink-0 items-center justify-center",
                wide || !fanFitsPhone ? "h-fan" : "items-end",
                DEBUG_LAYOUT && "border-2 border-pink-400 bg-pink-400/10",
              )}
            >
              {fan}
            </div>
          </div>
        )}
        {wide && replay ? (
          // A saved game through the live board: the live controls mean
          // nothing here, so a wide screen gets the replay's own step bar.
          <div data-testid="action-bar" className="shrink-0">
            <ReplayStepBar nav={barNav} onBack={replay.onBack} />
          </div>
        ) : (
          actionBar != null &&
          (wide || noPhoneBar) && (
            <div data-testid="action-bar" className="shrink-0">
              {actionBar}
            </div>
          )
        )}
        {showPhoneBar && lookingBack ? (
          // Looking back: the game's own notice (its buttons act on the live
          // game) gives way to the way home — nothing played here counts.
          <div
            data-testid="phone-notice"
            className="flex shrink-0 items-center justify-center gap-3 py-1"
          >
            <span className="text-sm text-fg-secondary">You're looking back.</span>
            <Button size="sm" onClick={() => barNav.go(barNav.count)}>
              Back to live
            </Button>
          </div>
        ) : (
          showPhoneBar &&
          notice != null && (
            <div data-testid="phone-notice" className="shrink-0">
              {notice}
            </div>
          )
        )}
        {showPhoneBar && (
          // The bar runs edge to edge under the board: it cancels the
          // gutter's side and bottom padding so it sits on the screen edge.
          // A phone fan meets it with no gap: the hand is held from the bar.
          <div
            className={cn(
              "-mx-2 -mb-2 shrink-0",
              fanFitsPhone && fan != null && notice == null && "-mt-2",
            )}
          >
            <PhoneBar
              mode={mode}
              nav={barNav}
              onMenu={() => setMenuOpen(true)}
              menuDot={chrome.endActions.length > 0}
              again={mode === "review" ? (menuItems.find((i) => i.again) ?? null) : null}
              left={
                mode === "live" && sheets && leftSidebar != null
                  ? { label: leftLabel, onOpen: () => setOpenRail("left") }
                  : null
              }
              panel={
                sheets && panelRail !== null
                  ? { label: panelLabel, onOpen: () => setOpenRail(panelRail) }
                  : null
              }
            />
          </div>
        )}
      </div>
      {railsInRow && sidebar && (
        <aside
          className={cn(
            "flex shrink-0 flex-col overflow-y-auto rounded-card-xl bg-surface-900/60 p-4",
            sidebarWidth === "explorer" ? "w-explorer-rail" : "w-history-rail",
            DEBUG_LAYOUT && "border-2 border-cyan-400 bg-cyan-400/10",
          )}
        >
          <Eyebrow as="h3" size="lg" tone="neutral" className="mb-3 font-bold">
            {sidebarTitle}
          </Eyebrow>
          {sidebar}
        </aside>
      )}
      {openRail === "left" && leftSidebar != null && (
        <Drawer side="bottom" title={leftLabel} onClose={() => setOpenRail(null)}>
          {leftSidebar}
        </Drawer>
      )}
      {openRail === "right" && sidebar != null && (
        <Drawer side="bottom" title={sidebarTitle} onClose={() => setOpenRail(null)}>
          {sidebar}
        </Drawer>
      )}
      {menuOpen && showPhoneBar && (
        <GameMenu items={menuItems} onClose={() => setMenuOpen(false)} />
      )}
    </div>
  );
}

// A wide screen's step bar for a saved game shown through the live board
// (`ViewReplay`): back to history, then first · back · play · forward · last.
function ReplayStepBar({ nav, onBack }: { nav: MoveNav; onBack: (() => void) | null }) {
  const off = nav.disabled === true || nav.count === 0;
  return (
    <GameActionBar
      start={
        onBack && (
          <Button size="xs" variant="ghost" onClick={onBack}>
            ← Back to history
          </Button>
        )
      }
      end={
        <span className="text-xs tabular-nums text-fg-muted">
          {nav.index} / {nav.count}
        </span>
      }
    >
      <IconButton
        size="sm"
        variant="ghost"
        aria-label="First move"
        icon={<ChevronsLeftIcon />}
        disabled={off || nav.index <= 0}
        onClick={() => nav.go(0)}
      />
      <IconButton
        size="sm"
        variant="ghost"
        aria-label="Back"
        icon={<ChevronLeftIcon className="h-4 w-4" />}
        disabled={off || nav.index <= 0}
        onClick={() => nav.step(-1)}
      />
      <IconButton
        size="sm"
        variant="bordered"
        aria-label={nav.playing ? "Pause" : "Play"}
        icon={nav.playing ? <PauseIcon /> : <PlayIcon />}
        disabled={off || !nav.togglePlay}
        onClick={nav.togglePlay}
      />
      <IconButton
        size="sm"
        variant="ghost"
        aria-label="Forward"
        icon={<ChevronRightIcon className="h-4 w-4" />}
        disabled={off || nav.index >= nav.count}
        onClick={() => nav.step(1)}
      />
      <IconButton
        size="sm"
        variant="ghost"
        aria-label="Last move"
        icon={<ChevronsRightIcon />}
        disabled={off || nav.index >= nav.count}
        onClick={() => nav.go(nav.count)}
      />
    </GameActionBar>
  );
}

// The phone rail bar: one pill per rail, sitting between the board and the
// fan tray. Each opens that rail's bottom sheet.
function RailBar({
  leftLabel,
  historyLabel,
  onOpen,
}: {
  leftLabel: string | null;
  historyLabel: string | null;
  onOpen: (rail: OpenRail) => void;
}) {
  return (
    <div
      data-testid="rail-bar"
      className="flex shrink-0 items-center justify-center gap-2 border-t border-line py-1.5"
    >
      {leftLabel && (
        <Button
          variant="secondary"
          size="xs"
          shape="pill"
          aria-haspopup="dialog"
          onClick={() => onOpen("left")}
        >
          {leftLabel}
        </Button>
      )}
      {historyLabel && (
        <Button
          variant="secondary"
          size="xs"
          shape="pill"
          aria-haspopup="dialog"
          onClick={() => onOpen("right")}
        >
          {historyLabel}
        </Button>
      )}
    </div>
  );
}

/**
 * The zoom that fits a `canvas`-sized design into the element's parent.
 * Measures the parent (the space GameScreen is given), never the zoomed
 * element itself, so the value is stable. Rounded to 1/100 so a resize by a
 * pixel does not re-lay the board out.
 */
function useFitZoom(el: HTMLElement | null, canvas: GameScreenProps["fitTo"]): number {
  const [zoom, setZoom] = useState(1);
  const width = canvas?.width;
  const height = canvas?.height;
  const min = canvas?.min ?? 0.8;
  const max = canvas?.max ?? 1.4;
  useEffect(() => {
    const parent = el?.parentElement;
    if (!parent || !width || !height || typeof ResizeObserver === "undefined") {
      setZoom(1);
      return;
    }
    const measure = () => {
      const r = parent.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const fit = Math.min(r.width / width, r.height / height);
      setZoom(Math.round(Math.min(max, Math.max(min, fit)) * 100) / 100);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [el, width, height, min, max]);
  return zoom;
}
