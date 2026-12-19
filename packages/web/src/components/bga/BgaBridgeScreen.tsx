import type { BgaGame, BgaSession } from "@boardgames/core/protocol";
import { type ComponentType, useCallback, useEffect, useState } from "react";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { bgaSessionByCode, createBgaSession, fetchActiveBgaSession } from "../../lib/bga";
import { cn } from "../../lib/cn";
import { CompanionIcon } from "../icons";
import { RoomCodePanel } from "../multiplayer/RoomCodePanel";
import { ROOM_CODE_TEXT } from "../multiplayer/room-code";
import { BriefingCard, BriefingCardRow, SetupSection } from "../setup";
import { Button, ErrorAlert, Input, TONE_COLOR, TONE_TEXT } from "../ui";
import { BgaBriefing } from "./BgaBriefing";

const CODE_KEY = "bga-bridge-code";

export interface BgaLiveProps {
  session: BgaSession;
  /** The userscript's token, shown to the owner who just bridged (null for a spectator). */
  ingestToken: string | null;
  onLeave: () => void;
}

/**
 * "Connect to BGA", for any game with a bridge: bridge a live Board Game
 * Arena table (the owner gets the ingest token for the userscript) or
 * spectate one by code. Both paths end on the game's own live view, which
 * folds the SSE event stream with its core adapter.
 */
export function BgaBridgeScreen({
  game,
  gameName,
  Live,
}: {
  game: BgaGame;
  /** "7 Wonders", "Connect Four": the BGA table's game, in the copy. */
  gameName: string;
  Live: ComponentType<BgaLiveProps>;
}) {
  const [session, setSession] = useState<BgaSession | null>(null);
  const [ingestToken, setIngestToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [code, setCode] = useState(() => localStorage.getItem(CODE_KEY) ?? "");

  // Auto-restore: if a bridge session is already active for this account (the
  // userscript is bridging), jump straight into the spectate view instead of
  // making the user click "Bridge my BGA table" every page load.
  useEffect(() => {
    let cancelled = false;
    fetchActiveBgaSession()
      .then(({ session: active }) => {
        // One bridge per account: another game's bridge isn't this screen's.
        if (!cancelled && active?.game === game) setSession(active);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game]);

  const host = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const { session: created, ingestToken: token } = await createBgaSession(game);
      setSession(created);
      setIngestToken(token);
      localStorage.setItem(CODE_KEY, created.code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create a bridge session");
    } finally {
      setBusy(false);
    }
  }, [game]);

  const spectate = useCallback(async () => {
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length < 4) return;
    setBusy(true);
    setError(null);
    try {
      const { session: found } = await bgaSessionByCode(trimmed);
      if (!found) {
        setError(`No bridge session found for code ${trimmed}`);
        return;
      }
      if (found.game !== game) {
        setError(`Code ${trimmed} is bridging another game`);
        return;
      }
      setSession(found);
      setIngestToken(null);
      localStorage.setItem(CODE_KEY, trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not look up that code");
    } finally {
      setBusy(false);
    }
  }, [code, game]);

  if (!session) {
    // While an active bridge is looked up the same screen shows, inert, so the
    // page doesn't change shape when the answer comes back.
    const idle = restoring || busy;
    return (
      <BgaBriefing
        eyebrow="mirror a table"
        blurb={`Mirror a live Board Game Arena ${gameName} table here`}
      >
        {error && <ErrorAlert message={error} />}

        <SetupSection
          label="Bridge your table"
          aside={restoring ? "Checking for an active bridge…" : undefined}
        >
          <BriefingCardRow>
            <BriefingCard
              kind="mode"
              index={0}
              name="Bridge my BGA table"
              description="Mirror the table you play in a BGA tab, through the userscript"
              meta={
                <span className={cn("flex items-center gap-1.5", TONE_TEXT.rose)}>
                  <CompanionIcon className="h-3.5 w-3.5" />
                  You play on BGA
                </span>
              }
              accentColor={TONE_COLOR.rose}
              onClick={() => {
                if (!idle) void host();
              }}
            />
          </BriefingCardRow>
        </SetupSection>

        <SetupSection label="Watch a bridged table">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!idle) void spectate();
            }}
          >
            <RoomCodePanel
              label="Bridge code"
              code={(labelId) => (
                <Input
                  aria-labelledby={labelId}
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder="K7XMPQ"
                  maxLength={8}
                  width="auto"
                  className={cn(
                    ROOM_CODE_TEXT,
                    "mt-0.5 w-56 max-w-full bg-surface-800/60 px-2 py-1 placeholder:text-fg-disabled",
                  )}
                />
              )}
              note="Spectate a friend's bridged table with the code they share."
              actions={
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={idle || code.trim().length < 4}
                  className="min-w-18 justify-center"
                >
                  Spectate
                </Button>
              }
            />
          </form>
        </SetupSection>
      </BgaBriefing>
    );
  }

  return (
    <Live
      session={session}
      ingestToken={ingestToken}
      onLeave={() => {
        setSession(null);
        setIngestToken(null);
      }}
    />
  );
}

/** The bridge's header: its code and whether it's live, then (for the owner) the userscript setup. */
export function BgaBridgeHeader({
  session,
  ingestToken,
  onLeave,
  connected,
  gameName,
}: BgaLiveProps & { connected: boolean; gameName: string }) {
  const { copied, copy } = useCopyToClipboard();
  const ingestUrl = `${window.location.origin}/api/bga-ingest`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-fg-primary">BGA bridge</h1>
          <span className="rounded-ui-md bg-surface-800 px-2 py-0.5 font-mono text-sm tracking-eyebrow text-emerald-300">
            {session.code}
          </span>
          <span className={`text-xs ${connected ? "text-emerald-400" : "text-rose-400"}`}>
            {connected ? "● live" : "● reconnecting…"}
          </span>
        </div>
        <Button variant="link" size="xs" onClick={onLeave}>
          Change session
        </Button>
      </div>

      {ingestToken && (
        <div className="rounded-card-md border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-fg-secondary">
          <p className="mb-1 font-semibold text-amber-200">Userscript setup (host)</p>
          <p>
            1. Install the Tampermonkey script from <code>tools/bga-userscript</code>. 2. In its
            menu, run "Set bridge server URL + token" with:
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="rounded-ui-md bg-surface-800 px-2 py-1">{ingestUrl}</span>
            <span className="rounded-ui-md bg-surface-800 px-2 py-1">{ingestToken}</span>
            <Button variant="secondary" size="xs" onClick={() => void copy(ingestToken)}>
              {copied ? "Copied" : "Copy token"}
            </Button>
          </div>
          <p className="mt-1">
            3. Open your BGA {gameName} table — the board appears here when the first snapshot
            arrives. Share code <span className="font-mono">{session.code}</span> with anyone who
            wants to watch.
          </p>
        </div>
      )}
    </>
  );
}
