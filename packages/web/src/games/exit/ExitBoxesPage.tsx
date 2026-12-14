import { exitGameTitle } from "@boardgames/core/games/exit-games";
import { useNavigate } from "react-router-dom";
import { CampaignGallery, SetupBriefing, SetupSection } from "../../components/setup";
import thumbnail from "./assets/thumbnail.webp";
import { boxKicker, galleryBoxes } from "./boxes";
import { exitBoxArt } from "./campaign-art";

/**
 * EXIT's main screen, built as if the game were playable online: every box
 * as a big painted button, filtered by difficulty or found by name (in either
 * language). Not linked from the game lists yet — reachable at /play/exit.
 */
export default function ExitBoxesPage() {
  const navigate = useNavigate();
  const boxes = galleryBoxes();
  return (
    <div className="flex min-h-below-nav flex-col">
      <SetupBriefing
        title="EXIT: The Game"
        eyebrow="Escape room in a box · cooperative"
        blurb="Pick a box: the group is locked in, and only its chain of riddles gets you out."
        art={thumbnail}
        actions={null}
      >
        <SetupSection label={`Boxes · ${boxes.length}`}>
          <CampaignGallery
            noun="box"
            searchable
            filters={[
              { value: "beginner", label: "Beginner" },
              { value: "advanced", label: "Advanced" },
              { value: "expert", label: "Expert" },
            ]}
            campaigns={boxes.map((g) => ({
              id: g.slug,
              title: exitGameTitle(g),
              kicker: boxKicker(g),
              blurb: g.titleEn && g.titleEn !== g.titleDe ? g.titleDe : undefined,
              art: exitBoxArt(g.slug),
              filter: g.difficulty ?? undefined,
              searchText: g.titleDe,
            }))}
            onOpen={(slug) => navigate(`/play/exit/box/${slug}`)}
          />
        </SetupSection>
      </SetupBriefing>
    </div>
  );
}
