import type { BgaFoldState } from "@boardgames/core/games/7-wonders/bga/adapter";
import {
  applyBgaEvent,
  initBgaFold,
  toSpectatorView,
} from "@boardgames/core/games/7-wonders/bga/adapter";
import type { BgaSpectatorView } from "@boardgames/core/games/7-wonders/bga/types";
import { useRef, useState } from "react";
import {
  BgaBridgeHeader,
  BgaBridgeScreen,
  type BgaLiveProps,
} from "../../../components/bga/BgaBridgeScreen";
import { useBgaStream } from "../../../components/bga/useBgaStream";
import BgaBoard from "./BgaBoard";

/** "Connect to BGA" for 7 Wonders: the shared bridge screen, then the read-only board. */
export default function BgaScreen() {
  return <BgaBridgeScreen game="7-wonders" gameName="7 Wonders" Live={BgaSpectateView} />;
}

function BgaSpectateView({ session, ingestToken, onLeave }: BgaLiveProps) {
  const foldRef = useRef<BgaFoldState>(initBgaFold());
  const [view, setView] = useState<BgaSpectatorView | null>(null);
  const connected = useBgaStream(
    session.id,
    (event) => {
      foldRef.current = applyBgaEvent(foldRef.current, event);
      setView(toSpectatorView(foldRef.current));
    },
    () => {
      foldRef.current = initBgaFold();
      setView(null);
    },
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-3 py-4 sm:px-6">
      <BgaBridgeHeader
        session={session}
        ingestToken={ingestToken}
        onLeave={onLeave}
        connected={connected}
        gameName="7 Wonders"
      />

      {view ? (
        <BgaBoard view={view} />
      ) : (
        <div className="flex h-48 items-center justify-center rounded-lg border border-line bg-surface-900/60">
          <p className="text-sm italic text-fg-disabled">
            Waiting for the first game snapshot from BGA…
          </p>
        </div>
      )}
    </div>
  );
}
