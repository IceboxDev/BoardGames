import { useCallback } from "react";
import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useGameShell } from "../../../hooks/useGameShell";
import { GroupStart, LobbyScreen } from "./Lobby";
import { PlayScreen } from "./PlayScreen";
import { AdventureSetup } from "./Setup";
import { AdventureShelf } from "./Shelf";

// D&D Singleplayer — an AI Dungeon Master over the preloaded adventures, mounted at
// `/play/:slug/solo/adventure/*` (inside the DM tool's solo splat):
//   .              — the shelf: continue a run, or choose an adventure
//   new/:packId    — your hero, companions and options for that adventure
//   run/:runId     — the adventure itself (solo or a party)
//   group          — Multiplayer: start a party or join one by code
//   group/:lobbyId — the party forming: heroes, companions, options, Start
export default function AdventureApp() {
  return (
    <Routes>
      <Route index element={<ShelfRoute />} />
      <Route path="new/:packId" element={<SetupRoute />} />
      <Route path="run/:runId" element={<RunRoute />} />
      <Route path="group" element={<GroupRoute />} />
      <Route path="group/:lobbyId" element={<LobbyRoute />} />
      <Route path="*" element={<ShelfRoute />} />
    </Routes>
  );
}

function useBase(): string {
  const { def } = useGameShell();
  return `/play/${def.slug}/solo/adventure`;
}

function ShelfRoute() {
  const navigate = useNavigate();
  const base = useBase();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <AdventureShelf
        onChoose={(packId) => navigate(`${base}/new/${packId}`)}
        onContinue={(id) => navigate(`${base}/run/${id}`)}
      />
    </div>
  );
}

function SetupRoute() {
  const { packId } = useParams<{ packId: string }>();
  const navigate = useNavigate();
  const base = useBase();
  if (!packId) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <AdventureSetup packId={packId} onStarted={(id) => navigate(`${base}/run/${id}`)} />
    </div>
  );
}

function RunRoute() {
  const { runId } = useParams<{ runId: string }>();
  const navigate = useNavigate();
  const base = useBase();
  if (!runId) return null;
  return <PlayScreen runId={runId} onExit={() => navigate(base)} />;
}

function GroupRoute() {
  const navigate = useNavigate();
  const base = useBase();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <GroupStart onLobby={(id) => navigate(`${base}/group/${id}`)} />
    </div>
  );
}

function LobbyRoute() {
  const { lobbyId } = useParams<{ lobbyId: string }>();
  const navigate = useNavigate();
  const base = useBase();
  const onStarted = useCallback(
    (runId: string) => navigate(`${base}/run/${runId}`, { replace: true }),
    [navigate, base],
  );
  if (!lobbyId) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <LobbyScreen
        lobbyId={lobbyId}
        onStarted={onStarted}
        onLeft={() => navigate(`${base}/group`)}
      />
    </div>
  );
}
