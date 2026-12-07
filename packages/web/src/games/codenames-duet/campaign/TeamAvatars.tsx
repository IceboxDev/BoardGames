import type { CampaignSummary } from "@boardgames/core/protocol";
import { BotIcon } from "../../../components/icons";
import { Avatar, type AvatarSize } from "../../../components/ui";
import { cn } from "../../../lib/cn";

type Team = Pick<CampaignSummary, "members" | "partnerKind" | "guestName">;

const BOT_SIZE: Partial<Record<AvatarSize, string>> = {
  xs: "h-7 w-7",
  sm: "h-9 w-9",
  md: "h-12 w-12",
};

/** The AI partner's face: an opaque disc with the bot glyph, ringed like a person's avatar. */
function AiPartnerAvatar({ size }: { size: AvatarSize }) {
  return (
    <span
      role="img"
      aria-label="AI partner"
      className={cn(
        BOT_SIZE[size] ?? BOT_SIZE.sm,
        "inline-flex shrink-0 items-center justify-center rounded-full bg-surface-800 text-accent-300 ring-2 ring-accent-400/60 ring-offset-2 ring-offset-surface-950",
      )}
    >
      <BotIcon className="h-[58%] w-[58%]" />
    </span>
  );
}

/** The campaign's pair as overlapping avatars: its members, plus a guest or the AI partner. */
export function TeamAvatars({ campaign, size = "xs" }: { campaign: Team; size?: AvatarSize }) {
  return (
    <span className={cn("flex shrink-0", size === "xs" ? "-space-x-2" : "-space-x-3")}>
      {campaign.members.map((m) => (
        <Avatar key={m.userId} name={m.name} image={m.image} size={size} ring />
      ))}
      {campaign.partnerKind === "guest" && campaign.guestName && (
        <Avatar name={campaign.guestName} size={size} ring />
      )}
      {campaign.partnerKind === "ai" && <AiPartnerAvatar size={size} />}
    </span>
  );
}
