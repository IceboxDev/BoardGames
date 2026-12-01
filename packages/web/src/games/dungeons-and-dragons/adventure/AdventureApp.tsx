import { Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useGameShell } from "../../../hooks/useGameShell";
import { PlayScreen } from "./PlayScreen";
import { AdventureSetup } from "./Setup";

// D&D Singleplayer — an AI Dungeon Master over the preloaded adventures, mounted at
// `/play/:slug/solo/adventure/*` (inside the DM tool's solo splat):
//   .            — the shelf: continue a run, or set up a new one (the Briefing)
//   run/:runId   — the adventure itself
export default function AdventureApp() {
  return (
    <Routes>
      <Route index element={<SetupRoute />} />
      <Route path="run/:runId" element={<RunRoute />} />
      <Route path="*" element={<SetupRoute />} />
    </Routes>
  );
}

function useBase(): string {
  const { def } = useGameShell();
  return `/play/${def.slug}/solo/adventure`;
}

function SetupRoute() {
  const navigate = useNavigate();
  const base = useBase();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <AdventureSetup
        onStarted={(id) => navigate(`${base}/run/${id}`)}
        onContinue={(id) => navigate(`${base}/run/${id}`)}
      />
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
