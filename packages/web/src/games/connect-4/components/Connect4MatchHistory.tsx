import { connect4Manifest } from "@boardgames/core/games/connect-4/manifest";
import type { CompanionRecordEntry, Connect4BgaRecord } from "@boardgames/core/protocol";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MatchHistory } from "../../../components/match-history";
import {
  type MatchColumn,
  MatchResultsLayout,
  MatchResultsTable,
} from "../../../components/match-history/MatchResultsTable";
import { Button } from "../../../components/ui/Button";
import { EmptyState } from "../../../components/ui/EmptyState";
import { LoadingState } from "../../../components/ui/LoadingState";
import { QueryBoundary } from "../../../components/ui/QueryBoundary";
import { SegmentedControl } from "../../../components/ui/SegmentedControl";
import { companionRecordsQueryFn } from "../../../lib/companion-records";
import { qk } from "../../../lib/query-keys";
import { endWords, openingName } from "../logic/text";
import { AnalysisScreen } from "./analysis/AnalysisScreen";

type HistoryTab = "online" | "bga";
type BgaRow = Omit<CompanionRecordEntry, "record"> & { record: Connect4BgaRecord };

/**
 * `/play/connect-4/match-history`: the games played here (the generic
 * history, replays on the analysis board) and the Board Game Arena tables
 * mirrored through the BGA bridge, saved when each ended — a pick opens it
 * on the same analysis board.
 */
export default function Connect4MatchHistory({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<HistoryTab>("online");
  const [picked, setPicked] = useState<BgaRow | null>(null);

  if (picked) return <BgaRecordReplay row={picked} onBack={() => setPicked(null)} />;
  return (
    <div className="mx-auto w-full max-w-4xl px-6 py-8">
      <SegmentedControl<HistoryTab>
        selectionMode="tabs"
        aria-label="History type"
        options={[
          { value: "online", label: "Played here" },
          { value: "bga", label: "BGA tables" },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-6"
      />
      {tab === "online" ? (
        <MatchHistory
          gameSlug="connect-4"
          manifest={connect4Manifest}
          onBack={onBack}
          onSelectReplay={(id) => navigate(`/play/connect-4/match-history/${id}`)}
        />
      ) : (
        <BgaTables onBack={onBack} onPick={setPicked} />
      )}
    </div>
  );
}

const winnerName = (r: Connect4BgaRecord) =>
  r.result.winner === null ? "Draw" : r.players[r.result.winner].name;

const COLUMNS: MatchColumn<BgaRow>[] = [
  {
    id: "date",
    header: "Date",
    cellClassName: "tabular-nums text-fg-secondary",
    cell: (row) => new Date(row.record.endedAt).toLocaleDateString(),
  },
  {
    id: "players",
    header: "Players",
    cell: (row) => row.record.players.map((p) => p.name).join(" vs "),
  },
  {
    id: "board",
    header: "Board",
    cellClassName: "text-fg-secondary",
    cell: (row) =>
      `${row.record.cols}×${row.record.rows} · ${openingName(row.record.result.opening)}`,
  },
  { id: "winner", header: "Winner", cell: (row) => winnerName(row.record) },
  {
    id: "moves",
    header: "Moves",
    align: "right",
    cellClassName: "tabular-nums",
    cell: (row) => row.record.result.moves.length,
  },
];

function BgaTables({ onBack, onPick }: { onBack: () => void; onPick: (row: BgaRow) => void }) {
  const query = useQuery({
    queryKey: qk.companionRecords("connect-4"),
    queryFn: companionRecordsQueryFn("connect-4"),
    select: (entries) =>
      entries.flatMap((entry): BgaRow[] =>
        entry.record.game === "connect-4" ? [{ ...entry, record: entry.record }] : [],
      ),
  });
  return (
    <MatchResultsLayout
      title="BGA tables"
      footer={
        <Button variant="link" onClick={onBack} className="mt-2 text-sm">
          Back
        </Button>
      }
    >
      <QueryBoundary
        query={query}
        loading={<LoadingState />}
        isEmpty={(rows) => rows.length === 0}
        empty={
          <EmptyState
            title="No BGA tables yet"
            description="Bridge a Board Game Arena Connect Four table (the Companion card): each game is saved here when it ends."
          />
        }
      >
        {(rows) => (
          <MatchResultsTable
            columns={COLUMNS}
            rows={rows}
            rowKey={(row) => row.id}
            onSelectRow={onPick}
          />
        )}
      </QueryBoundary>
    </MatchResultsLayout>
  );
}

/** A saved BGA table on the analysis board. */
function BgaRecordReplay({ row, onBack }: { row: BgaRow; onBack: () => void }) {
  const { record } = row;
  const names = record.players.map((p) => p.name);
  return (
    <AnalysisScreen
      title={`${names[0]} vs ${names[1]}`}
      tone="neutral"
      detail={`BGA · ${endWords(record.result, names).brief} · ${record.cols}×${record.rows}`}
      games={[record.result]}
      cols={record.cols}
      rows={record.rows}
      popOut={false}
      names={names}
      practiceSeats={[0, 1]}
      ungraded={record.ungraded}
      menu={[{ id: "back-to-history", label: "Back to history", group: "end", onSelect: onBack }]}
      actions={[{ label: "Back to history", onClick: onBack, variant: "secondary" }]}
    />
  );
}
