import { useSearchParams } from "react-router-dom";
import { CaptureScreen } from "../trainers/quiz/capture/CaptureScreen";

/**
 * `/admin/quiz-capture` — the phone screen for a pub quiz (admin only, via `AuthLayout mode="admin"`).
 * `?mode=music` for a music round (12 songs by default), `?n=` to change the round size.
 * Full screen on purpose: six questions must fit a phone without scrolling, and the screen has to stay
 * in front while it listens (Android silences a background tab's microphones).
 */
export default function QuizCapturePage() {
  const [params] = useSearchParams();
  const mode = params.get("mode") === "music" ? "music" : "quiz";
  const n = Math.min(30, Math.max(1, Number(params.get("n")) || (mode === "music" ? 12 : 6)));
  // The picture round comes after this round (3 at our pub); ?pictureAfter= changes it.
  const pictureAfter = Math.min(29, Math.max(1, Number(params.get("pictureAfter")) || 3));
  // The music round comes after this many question rounds (6 at our pub); ?musicAfter= changes it.
  const musicAfter = Math.min(29, Math.max(1, Number(params.get("musicAfter")) || 6));
  return (
    <CaptureScreen
      key={`${mode}-${n}-${pictureAfter}-${musicAfter}`}
      mode={mode}
      slots={n}
      pictureAfter={pictureAfter}
      musicAfter={musicAfter}
    />
  );
}
