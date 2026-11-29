// The admin's Wrapped desk: build a year's draft (every member's story
// computed and frozen, AI verdicts written), watch any member's story exactly
// as they will, fix a verdict, then publish — which is what puts the greeting
// in front of everyone. A published edition can be retracted, and only then
// rebuilt. "Cards" lists everything a member's story could tell — kept and
// cut — to add a card back or take one out by hand (drafts only).

import {
  type WrappedAdminMember,
  WrappedBuildBodySchema,
  type WrappedEditionSummary,
  type WrappedStory,
} from "@boardgames/core/protocol";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { errorMessageOf } from "../../lib/error-message";
import { qk } from "../../lib/query-keys";
import {
  buildWrapped,
  fetchAdminWrapped,
  fetchWrappedCards,
  fetchWrappedPreview,
  setWrappedCard,
  setWrappedStatus,
  setWrappedVerdict,
} from "../../lib/wrapped";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Checkbox";
import { ErrorAlert } from "../ui/ErrorAlert";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Modal, ModalBody, ModalFooter } from "../ui/Modal";
import { Spinner } from "../ui/Spinner";
import { Textarea } from "../ui/Textarea";
import { useConfirm } from "../ui/useConfirm";
import { StoryPlayer } from "../wrapped/StoryPlayer";
import { WrappedCardsEditor } from "../wrapped/WrappedCardsEditor";
import { AdminSection } from "./AdminSection";

const WHEN = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
const when = (iso: string | null) => (iso ? WHEN.format(new Date(iso)) : "—");

function defaultCutoff(): string {
  const now = new Date();
  // December builds count up to today; earlier ones up to the year's end.
  return now.getMonth() === 11 ? now.toISOString().slice(0, 10) : `${now.getFullYear()}-12-31`;
}

function statusLine(e: WrappedEditionSummary): string {
  const counts = `${e.stories} stories · ${e.seen} opened · ${e.finished} watched to the end`;
  switch (e.status) {
    case "draft":
      return `Draft built ${when(e.computedAt)} — members can't see it yet. ${counts}`;
    case "published":
      return `Published ${when(e.publishedAt)}. ${counts}`;
    case "retracted":
      return `Retracted — hidden from members. ${counts}`;
  }
}

export function WrappedAdminCard() {
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const query = useQuery({
    queryKey: qk.adminWrapped(),
    queryFn: ({ signal }) => fetchAdminWrapped(signal),
  });
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [end, setEnd] = useState(defaultCutoff);
  const [verdicts, setVerdicts] = useState(true);
  const [preview, setPreview] = useState<{ year: number; userId: string; name: string } | null>(
    null,
  );
  const [editing, setEditing] = useState<WrappedAdminMember | null>(null);
  const [cardsFor, setCardsFor] = useState<WrappedAdminMember | null>(null);
  const yearId = useId();
  const endId = useId();

  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.adminWrapped() });
  const build = useMutation({ mutationFn: buildWrapped, onSettled: refresh });
  const status = useMutation({
    mutationFn: ({ y, action }: { y: number; action: "publish" | "retract" }) =>
      setWrappedStatus(y, action),
    onSettled: refresh,
  });

  const data = query.data;
  const latest = data?.editions[0];
  const members = data?.members ?? [];

  const summary = !data
    ? "Loading…"
    : latest
      ? `${latest.year}: ${statusLine(latest)}`
      : "No edition yet. Build a draft, preview it, then publish it to greet everyone.";

  return (
    <>
      <AdminSection
        tone={latest?.status === "draft" ? "amber" : "accent"}
        eyebrow="Board Games Wrapped"
        summary={summary}
      >
        <div className="grid gap-3 sm:grid-cols-[8rem_12rem_1fr] sm:items-end">
          <Field label="Year" htmlFor={yearId}>
            <Input
              id={yearId}
              type="number"
              min={2020}
              max={2100}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </Field>
          <Field label="Counts up to" htmlFor={endId} hint="Nights after this go to next year">
            <Input id={endId} type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Checkbox
              checked={verdicts}
              onChange={(e) => setVerdicts(e.target.checked)}
              disabled={data?.aiAvailable === false}
              label={
                data?.aiAvailable === false ? "AI verdicts (no AI configured)" : "Write AI verdicts"
              }
            />
            <Button
              variant="primary"
              size="sm"
              loading={build.isPending}
              disabled={latest?.year === year && latest.status === "published"}
              onClick={() =>
                build.mutate(
                  WrappedBuildBodySchema.parse({
                    year,
                    end,
                    verdicts: verdicts && data?.aiAvailable !== false,
                  }),
                )
              }
            >
              {latest?.year === year ? "Rebuild draft" : "Build draft"}
            </Button>
            {latest && latest.status !== "published" && latest.stories > 0 && (
              <Button
                variant="success"
                size="sm"
                loading={status.isPending}
                onClick={async () => {
                  const ok = await confirm({
                    title: `Publish Wrapped ${latest.year}?`,
                    description: `Every one of the ${latest.stories} members with a story is greeted with it on their next visit. A published edition can't be rebuilt until it's retracted.`,
                    confirmLabel: "Publish",
                    variant: "primary",
                  });
                  if (ok) status.mutate({ y: latest.year, action: "publish" });
                }}
              >
                Publish {latest.year}
              </Button>
            )}
            {latest?.status === "published" && (
              <Button
                variant="danger"
                size="sm"
                loading={status.isPending}
                onClick={async () => {
                  const ok = await confirm({
                    title: `Retract Wrapped ${latest.year}?`,
                    description:
                      "Members stop seeing it at once. Their progress is kept if you publish again.",
                    confirmLabel: "Retract",
                  });
                  if (ok) status.mutate({ y: latest.year, action: "retract" });
                }}
              >
                Retract
              </Button>
            )}
          </div>
        </div>
        {build.isPending && (
          <p className="flex items-center gap-2 text-sm text-fg-secondary">
            <Spinner /> Computing every story
            {verdicts ? " and writing verdicts — this takes a minute" : ""}…
          </p>
        )}
        {(build.error ?? status.error ?? query.error) && (
          <ErrorAlert
            message={errorMessageOf(
              build.error ?? status.error ?? query.error,
              "Something went wrong.",
            )}
          />
        )}
      </AdminSection>

      {latest && members.length > 0 && (
        <AdminSection
          tone="accent"
          eyebrow={`Members · ${latest.year}`}
          summary="Preview a story exactly as its member will see it, and check each verdict."
        >
          <ul className="divide-y divide-line-soft">
            {members.map((m) => (
              <li key={m.userId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={m.name} image={m.image} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-fg-strong">
                      {m.name}
                      <span className="ml-2 font-normal text-fg-muted">
                        {m.archetype} · {m.slides} slides
                        {m.awards.length > 0 && ` · ${m.awards.join(", ")}`}
                        {m.cardsAdded + m.cardsRemoved > 0 &&
                          ` · ${m.cardsAdded} added, ${m.cardsRemoved} removed by hand`}
                      </span>
                    </div>
                    <div className="truncate text-xs italic text-fg-secondary">
                      {m.verdict
                        ? `“${m.verdict}”`
                        : "No verdict — the archetype's line stands in."}
                      {m.verdictEdited && (
                        <span className="ml-1 not-italic text-fg-muted">(edited)</span>
                      )}
                    </div>
                    <div className="text-2xs text-fg-muted">
                      {m.finishedAt
                        ? `Watched to the end ${when(m.finishedAt)}`
                        : m.seenAt
                          ? `Opened ${when(m.seenAt)}`
                          : "Not opened yet"}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setCardsFor(m)}>
                    Cards
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                    Verdict
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      setPreview({ year: latest.year, userId: m.userId, name: m.name })
                    }
                  >
                    Preview
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </AdminSection>
      )}

      {preview && <PreviewPlayer {...preview} onClose={() => setPreview(null)} />}
      {cardsFor && latest && (
        <CardsModal
          year={latest.year}
          member={cardsFor}
          onClose={() => setCardsFor(null)}
          onChanged={() => void refresh()}
        />
      )}
      {editing && latest && (
        <VerdictModal
          year={latest.year}
          member={editing}
          aiAvailable={data?.aiAvailable ?? false}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
      {confirmDialog}
    </>
  );
}

function PreviewPlayer({
  year,
  userId,
  name,
  onClose,
}: {
  year: number;
  userId: string;
  name: string;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: qk.adminWrappedPreview(year, userId),
    queryFn: ({ signal }) => fetchWrappedPreview(year, userId, signal),
  });
  if (!query.data) {
    return (
      <Modal onClose={onClose} title={`${name}'s Wrapped`} size="xs">
        <ModalBody>
          {query.isError ? <ErrorAlert message="Couldn't load the story." /> : <Spinner />}
        </ModalBody>
      </Modal>
    );
  }
  return (
    <StoryPlayer story={query.data.story} onClose={onClose} previewLabel={`preview: ${name}`} />
  );
}

function CardsModal({
  year,
  member,
  onClose,
  onChanged,
}: {
  year: number;
  member: WrappedAdminMember;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [playing, setPlaying] = useState<WrappedStory | null>(null);
  const key = qk.adminWrappedCards(year, member.userId);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchWrappedCards(year, member.userId, signal),
  });
  const toggle = useMutation({
    mutationFn: (body: { id: string; on: boolean }) => setWrappedCard(year, member.userId, body),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      void queryClient.invalidateQueries({ queryKey: qk.adminWrappedPreview(year, member.userId) });
      onChanged();
    },
  });
  const data = query.data;
  if (playing) {
    return (
      <StoryPlayer
        story={playing}
        onClose={() => setPlaying(null)}
        previewLabel={`preview: ${member.name}`}
      />
    );
  }
  if (!data) {
    return (
      <Modal onClose={onClose} title={`${member.name}'s cards`} size="xs">
        <ModalBody>
          {query.isError ? <ErrorAlert message="Couldn't load the cards." /> : <Spinner />}
        </ModalBody>
      </Modal>
    );
  }
  const inStory = data.cards.filter((c) => c.included).length;
  return (
    <Modal onClose={onClose} title={`${member.name}'s cards`} size="xl">
      <ModalBody>
        <p className="text-sm text-fg-secondary">
          {inStory} of {data.cards.length} cards are in the story.{" "}
          {data.editable
            ? "Tick a cut card to add it back, untick one to take it out. Your picks survive a rebuild."
            : "This edition is published — retract it to change cards."}
        </p>
        {toggle.error && (
          <ErrorAlert message={errorMessageOf(toggle.error, "Couldn't change the card.")} />
        )}
        <WrappedCardsEditor
          cards={data.cards}
          editable={data.editable}
          busyId={(toggle.isPending && toggle.variables?.id) || null}
          onToggle={(id, on) => toggle.mutate({ id, on })}
          onPlay={(slide) => setPlaying({ ...data.story, slides: [slide] })}
        />
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" onClick={() => setPlaying(data.story)}>
          Play the story
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </ModalFooter>
    </Modal>
  );
}

function VerdictModal({
  year,
  member,
  aiAvailable,
  onClose,
  onSaved,
}: {
  year: number;
  member: WrappedAdminMember;
  aiAvailable: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(member.verdict ?? "");
  const verdictId = useId();
  const save = useMutation({
    mutationFn: (value: string | null) => setWrappedVerdict(year, member.userId, { text: value }),
    onSuccess: onSaved,
  });
  return (
    <Modal onClose={onClose} title={`${member.name}'s verdict`} size="md">
      <ModalBody>
        <Field
          label="The last line of their story"
          htmlFor={verdictId}
          hint={`${text.trim().length} / 320`}
        >
          <Textarea
            id={verdictId}
            rows={3}
            maxLength={320}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        {save.error && (
          <ErrorAlert message={errorMessageOf(save.error, "Couldn't save the verdict.")} />
        )}
      </ModalBody>
      <ModalFooter>
        {aiAvailable && (
          <Button
            variant="ghost"
            loading={save.isPending && save.variables === null}
            onClick={() => save.mutate(null)}
          >
            Let the AI write it again
          </Button>
        )}
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={text.trim().length === 0}
          loading={save.isPending && save.variables !== null}
          onClick={() => save.mutate(text.trim())}
        >
          Save
        </Button>
      </ModalFooter>
    </Modal>
  );
}
