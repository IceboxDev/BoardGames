import { generateText, generateImage as sdkGenerateImage } from "ai";
import { aiSuspended } from "../ai-suspend";
import { resolveModel } from "./config";
import { suspendedError } from "./errors";
import { imageModel, isImageApiModel, languageModel, requireKey } from "./models";
import { adapterFor } from "./providers";
import { withTransientRetry } from "./retry";

const AVATAR_BUDGET_MS = 3 * 60_000;

function qualityHint(): string {
  const q = (process.env.AI_IMAGE_QUALITY ?? process.env.OPENAI_IMAGE_QUALITY ?? "high")
    .trim()
    .toLowerCase();
  return q === "low" || q === "medium" ? q : "high";
}

/**
 * Avatar generation: a multimodal image model (the profile's `image` role,
 * or AI_MODEL_AVATAR; a profile without one throws AiConfigError → 503)
 * receives the reference photo as an input image part and returns the
 * generated image in `result.files`. Returns raw image bytes; the sharp
 * pipeline in avatar-image.ts turns them into the stored webp data URI.
 */
export async function generateAvatarImage(referencePng: Buffer, prompt: string): Promise<Buffer> {
  if (aiSuspended()) throw suspendedError();
  const ref = resolveModel("avatar");
  requireKey(ref);
  const providerOptions = adapterFor(ref).providerOptions({ feature: "avatar" });
  const result = await withTransientRetry("avatar", () =>
    generateText({
      model: languageModel(ref),
      messages: [
        {
          role: "user",
          content: [
            { type: "file", data: referencePng, mediaType: "image/png" },
            { type: "text", text: `${prompt}\n\nRender at ${qualityHint()} quality, 1024x1024.` },
          ],
        },
      ],
      maxRetries: 0,
      timeout: { totalMs: AVATAR_BUDGET_MS },
      ...(providerOptions ? { providerOptions } : {}),
    }),
  );
  const image = result.files.find((file) => file.mediaType?.startsWith("image/"));
  if (!image) throw new Error("the image model returned no image");
  return Buffer.from(image.uint8Array);
}

const ART_BUDGET_MS = 4 * 60_000;

/**
 * Text-to-image on the `image` role (feature `dnd-art`, pin `AI_MODEL_DND_ART`): adventure
 * scenes, battle maps, portraits and covers for the D&D pipeline. Returns raw image bytes.
 */
export async function generateImage(
  prompt: string,
  opts: { aspect: "16:9" | "1:1" | "3:4" },
): Promise<Buffer> {
  if (aiSuspended()) throw suspendedError();
  const ref = resolveModel("dnd-art");
  requireKey(ref);
  const providerOptions = adapterFor(ref).providerOptions({ feature: "dnd-art" });
  const size =
    opts.aspect === "16:9" ? "1536x864" : opts.aspect === "3:4" ? "864x1152" : "1024x1024";
  if (isImageApiModel(ref)) {
    // OpenAI's images API (AI_MODEL_DND_ART=openai:gpt-image-2): sizes it supports, medium
    // quality by default — art is made once per adventure, but there are ~25 images a module.
    const apiSize =
      opts.aspect === "16:9" ? "1536x1024" : opts.aspect === "3:4" ? "1024x1536" : "1024x1024";
    const quality = process.env.AI_IMAGE_QUALITY?.trim().toLowerCase() || "medium";
    const r = await withTransientRetry("dnd-art", () =>
      sdkGenerateImage({
        model: imageModel(ref),
        prompt: `${prompt}\n\nNo text, no letters, no watermark.`,
        size: apiSize as `${number}x${number}`,
        providerOptions: { openai: { quality } },
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(ART_BUDGET_MS),
      }),
    );
    return Buffer.from(r.image.uint8Array);
  }
  const result = await withTransientRetry("dnd-art", () =>
    generateText({
      model: languageModel(ref),
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `${prompt}\n\nAspect ratio ${opts.aspect}. Render at ${qualityHint()} quality, about ${size}. No text, no letters, no watermark.`,
            },
          ],
        },
      ],
      maxRetries: 0,
      timeout: { totalMs: ART_BUDGET_MS },
      ...(providerOptions ? { providerOptions } : {}),
    }),
  );
  const image = result.files.find((file) => file.mediaType?.startsWith("image/"));
  if (!image) throw new Error("the image model returned no image");
  return Buffer.from(image.uint8Array);
}
