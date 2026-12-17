import type { Purchases } from "@boardgames/core/games/7-wonders/payment";
import type { CardId, Fleet, Payment, ResourceType } from "@boardgames/core/games/7-wonders/types";
import { Button } from "../../../components/ui";
import { paymentKey, paymentTotal } from "../logic/affordability";
import { artUrl } from "../logic/art";
import { cardLabel, FLEET_LABEL } from "../logic/expansions";
import CardArt from "./CardArt";
import ChoiceOverlay from "./ChoiceOverlay";
import SevenIcon from "./SevenIcon";

interface PaymentModalProps {
  cardId: CardId;
  /** What the payment buys — shown in the title. */
  intent: "play" | "wonder";
  /** Already sorted cheapest first. */
  options: Payment[];
  leftName: string;
  rightName: string;
  /** What each option buys from each side, aligned with `options` (public). */
  bought?: readonly (Purchases | null)[];
  /** The card's own printed coin cost, paid to the bank with any way of paying coins. */
  bankCoins?: number;
  /** Armada: the build also advances this Fleet (its step is in the price). */
  fleet?: Fleet;
  onPick: (payment: Payment) => void;
  onClose: () => void;
}

/**
 * Shown when a build has more than one way to pay: a chain or Olympia's free
 * build against coins, or the same goods bought from different neighbours.
 * One row per way: each neighbour paid on a line of its own — who, the
 * goods bought from them, the coins — and the total at the end.
 */
export default function PaymentModal({
  cardId,
  intent,
  options,
  leftName,
  rightName,
  bought,
  bankCoins = 0,
  fleet,
  onPick,
  onClose,
}: PaymentModalProps) {
  return (
    <ChoiceOverlay
      eyebrow="Choose how to pay"
      title={
        (intent === "play" ? `Build ${cardLabel(cardId)}` : "Build a wonder stage") +
        (fleet ? ` + ${FLEET_LABEL[fleet]}` : "")
      }
      returnLabel="Back to paying"
      className="max-w-lg"
      footer={
        <Button variant="link" size="sm" onClick={onClose}>
          Cancel
        </Button>
      }
    >
      <div className="flex gap-4">
        <div className="w-16 shrink-0 sm:w-24">
          <CardArt cardId={cardId} variant="stack" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {options.map((payment, i) => (
            <Button
              key={key(payment)}
              variant={i === 0 ? "tinted" : "secondary"}
              tone={i === 0 ? "emerald" : undefined}
              size="md"
              block
              autoFocus={i === 0}
              onClick={() => onPick(payment)}
              className="h-auto justify-between py-2"
            >
              <PaymentRow
                payment={payment}
                leftName={leftName}
                rightName={rightName}
                bought={bought?.[i] ?? null}
                bankCoins={bankCoins}
              />
            </Button>
          ))}
        </div>
      </div>
    </ChoiceOverlay>
  );
}

const key = paymentKey;

function PaymentRow({
  payment,
  leftName,
  rightName,
  bought,
  bankCoins,
}: {
  payment: Payment;
  bankCoins: number;
  leftName: string;
  rightName: string;
  bought: Purchases | null;
}) {
  if (payment.kind === "chain") {
    return (
      <span className="flex w-full items-center gap-2">
        <SevenIcon name="chain" className="h-5 w-5" />
        Free — chained
      </span>
    );
  }
  if (payment.kind === "free-build") {
    return (
      <span className="flex w-full items-center gap-2">
        <SevenIcon name="cards" className="h-5 w-5" />
        Free — Statue of Zeus
      </span>
    );
  }
  const total = paymentTotal(payment) + bankCoins;
  if (total === 0) return <span>Free</span>;
  return (
    <span className="flex w-full items-center gap-3 text-sm">
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {payment.left > 0 && (
          <SideLine side="left" name={leftName} goods={bought?.left} coins={payment.left} />
        )}
        {payment.right > 0 && (
          <SideLine side="right" name={rightName} goods={bought?.right} coins={payment.right} />
        )}
        {(payment.farLeft ?? 0) > 0 && (
          <PlainLine text="Two seats to your left" coins={payment.farLeft ?? 0} />
        )}
        {(payment.farRight ?? 0) > 0 && (
          <PlainLine text="Two seats to your right" coins={payment.farRight ?? 0} />
        )}
        {(payment.bank ?? 0) > 0 && (
          <PlainLine text="Goods bought from the bank" coins={payment.bank ?? 0} />
        )}
        {bankCoins > 0 && (
          <span className="flex items-center gap-1.5 text-xs text-fg-secondary">
            <span className="min-w-0 flex-1 truncate text-left">
              The card's own cost, to the bank
            </span>
            <Coins n={bankCoins} />
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-0.5 font-bold tabular-nums">
        −{total}
        <SevenIcon name="coin" className="h-4 w-4" />
      </span>
    </span>
  );
}

/** Coins to someone who isn't a neighbour (Armada's Emporiums, Bilkis's reserve). */
function PlainLine({ text, coins }: { text: string; coins: number }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-fg-secondary">
      <span className="min-w-0 flex-1 truncate text-left">{text}</span>
      <Coins n={coins} />
    </span>
  );
}

/** One neighbour paid: which side and who, what is bought from them, and for how much. */
function SideLine({
  side,
  name,
  goods,
  coins,
}: {
  side: "left" | "right";
  name: string;
  goods?: readonly ResourceType[];
  coins: number;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      <span className="sr-only">
        {`${coins} to ${name}, your ${side} neighbour${goods?.length ? `, for ${goods.join(", ")}` : ""}:`}
      </span>
      <span aria-hidden className="shrink-0 text-accent-300">
        {side === "left" ? "◂" : "▸"}
      </span>
      <span className="min-w-0 truncate text-left text-fg-primary">{name}</span>
      {goods && goods.length > 0 && (
        <span className="flex shrink-0 items-center gap-0.5">
          {goods.map((r, k) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: repeated goods are interchangeable
            <SevenIcon key={k} name={r} className="h-4 w-4" />
          ))}
        </span>
      )}
      <span className="ml-auto shrink-0">
        <Coins n={coins} />
      </span>
    </span>
  );
}

/** The coins going to one neighbour, as silver pieces. */
function Coins({ n }: { n: number }) {
  if (n === 0) return <span className="w-8" />;
  const silver = artUrl("coin-1");
  return (
    <span className="flex w-8 items-center gap-0.5 tabular-nums text-amber-200">
      {n}
      {silver ? (
        <img
          src={silver}
          alt=""
          aria-hidden
          draggable={false}
          className="h-4 w-4 select-none object-contain drop-shadow"
        />
      ) : (
        <SevenIcon name="coin" className="h-3.5 w-3.5" />
      )}
    </span>
  );
}
