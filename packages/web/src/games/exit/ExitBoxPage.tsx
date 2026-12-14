import { EXIT_GAMES, exitGameTitle } from "@boardgames/core/games/exit-games";
import { useNavigate, useParams } from "react-router-dom";
import { SetupBriefing, SetupFooter, SetupSection } from "../../components/setup";
import { Button, EmptyState } from "../../components/ui";
import thumbnail from "./assets/thumbnail.webp";
import { boxKicker } from "./boxes";
import { exitBoxArt } from "./campaign-art";

/**
 * One EXIT box's briefing, as its setup screen will be once the game plays
 * online: the box's painting as the hero, what kind of box it is, and Start —
 * disabled until there is a game behind it.
 */
export default function ExitBoxPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const box = EXIT_GAMES.find((g) => g.slug === slug);
  if (!box) {
    return (
      <EmptyState
        title="No such box"
        description="That EXIT box isn't on the list."
        action={<Button onClick={() => navigate("/play/exit")}>All boxes</Button>}
      />
    );
  }
  return (
    <div className="flex min-h-below-nav flex-col">
      <SetupBriefing
        title={exitGameTitle(box)}
        eyebrow={`EXIT: The Game · ${boxKicker(box)}`}
        blurb={box.titleEn && box.titleEn !== box.titleDe ? box.titleDe : null}
        art={exitBoxArt(box.slug) ?? thumbnail}
        actions={
          <Button variant="secondary" size="xs" shape="pill" onClick={() => navigate("/play/exit")}>
            All boxes
          </Button>
        }
        footer={<SetupFooter disabled startLabel="Online play is coming" onStart={() => {}} />}
      >
        <SetupSection label="How it plays">
          <p className="max-w-2xl text-fg-secondary text-sm">
            Everyone works on the same riddles at once: crack a code on the decoder disk, check it,
            and the story opens the next room. Hints are free but cost stars at the end.
          </p>
        </SetupSection>
      </SetupBriefing>
    </div>
  );
}
