// The share card: the closing summary drawn as a 1080×1920 PNG (a phone
// story's shape) with Canvas 2D — no DOM capture, no dependency. Colours come
// from the live theme tokens, so the card wears the member's theme. Images
// that can't be drawn (a cross-origin avatar) are left out, never fatal.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { resolveGame } from "../../lib/games-by-slug.ts";
import { archetypeEmblem, posterBackdrop } from "./wrapped-art.ts";

type Summary = Extract<WrappedSlide, { kind: "summary" }>;

const W = 1080;
const H = 1920;
const SERIF = '"Playfair Display Variable", Georgia, serif';
const SANS = '"Inter Variable", Inter, system-ui, sans-serif';

/** A theme colour as canvas can paint it, or the fallback. */
function token(ctx: CanvasRenderingContext2D, name: string, fallback: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  // An unparseable colour leaves fillStyle at the fallback.
  ctx.fillStyle = fallback;
  ctx.fillStyle = raw;
  return String(ctx.fillStyle);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink the font until `text` fits `max` px. */
function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (px: number) => string,
  start: number,
  max: number,
) {
  let px = start;
  ctx.font = font(px);
  while (px > 18 && ctx.measureText(text).width > max) {
    px -= 2;
    ctx.font = font(px);
  }
  return px;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/** Up to `maxLines` lines of `text` at the largest size ≤ `start` that fits `width`. */
function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (px: number) => string,
  start: number,
  width: number,
  maxLines: number,
): string[] {
  for (let px = start; px >= 22; px -= 2) {
    ctx.font = font(px);
    const lines: string[] = [];
    let cur = "";
    for (const word of text.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width <= width || !cur) cur = next;
      else {
        lines.push(cur);
        cur = word;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines) return lines;
  }
  return [text];
}

/** `#rrggbb` at an alpha (canvas reports opaque colours that way). */
function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  return `${color}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")}`;
}

/** A circle clip with `img` (or the initial on the colour) drawn cover-fit inside. */
function drawAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  initial: string,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ink: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (img) {
    ctx.clip();
    drawCover(ctx, img, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = ink;
    ctx.font = `800 ${Math.round(r * 0.8)}px ${SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, cx, cy + r * 0.04);
  }
  ctx.restore();
}

/** The laurel medallion the poster falls back to when there is no emblem art. */
function drawMedallion(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  a: string,
  b: string,
  ink: string,
) {
  for (const side of [0, 1]) {
    for (let step = 0; step < 9; step++) {
      const deg = side === 0 ? -200 + step * 22 : 20 - step * 22;
      const rad = (deg * Math.PI) / 180;
      ctx.save();
      ctx.translate(cx + Math.cos(rad) * r * 0.87, cy + Math.sin(rad) * r * 0.87);
      ctx.rotate(rad + Math.PI / 2);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.07, r * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.63, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r * 0.34 : r * 0.15;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(ang) * rr;
    const y = cy + Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

export async function shareCardBlob(story: WrappedStory, slide: Summary): Promise<Blob> {
  await Promise.all([
    document.fonts.load(`700 80px ${SERIF}`),
    document.fonts.load(`italic 700 80px ${SERIF}`),
    document.fonts.load(`900 80px ${SANS}`),
    document.fonts.load(`500 40px ${SANS}`),
  ]).catch(() => undefined);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");

  const bg = token(ctx, "--color-surface-950", "#141210");
  const a = story.accentHex ?? token(ctx, "--color-accent-400", "#c89b5e");
  const b = token(ctx, "--color-neon-purple", "#dab478");
  const strong = token(ctx, "--color-fg-strong", "#ffffff");
  const muted = token(ctx, "--color-fg-secondary", "#9e958a");
  const faint = token(ctx, "--color-fg-muted", "#6f675e");

  const me = story.players[story.userId];
  const games = slide.topGames.slice(0, 3).map((slug) => ({ slug, game: resolveGame(slug) }));
  const backdropSrc = posterBackdrop();
  const emblemSrc = archetypeEmblem(slide.archetypeId);
  const [avatar, backdrop, emblem, ...covers] = await Promise.all([
    me?.image ? loadImage(me.image) : Promise.resolve(null),
    backdropSrc ? loadImage(backdropSrc) : Promise.resolve(null),
    emblemSrc ? loadImage(emblemSrc) : Promise.resolve(null),
    ...games.map(({ game }) => (game ? loadImage(game.thumbnail) : Promise.resolve(null))),
  ]);

  // ── Backdrop: painted art, else the top game blurred; the wash; a fade to the surface.
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const under = backdrop ?? covers[0] ?? null;
  if (under) {
    ctx.save();
    ctx.globalAlpha = backdrop ? 0.7 : 0.45;
    if (!backdrop) ctx.filter = "blur(48px)";
    if (backdrop) drawCover(ctx, under, 0, 0, W, H);
    else drawCover(ctx, under, -120, -120, W + 240, H * 0.66 + 240);
    ctx.restore();
  }
  for (const [cx, cy, r, color] of [
    [160, 140, 1100, a],
    [1000, 1860, 1000, b],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, "transparent");
  fade.addColorStop(0.45, withAlpha(bg, 0.7));
  fade.addColorStop(1, bg);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  // The year as a huge outline behind everything.
  ctx.save();
  ctx.globalAlpha = 0.25;
  const yearGrad = ctx.createLinearGradient(0, 0, W, 0);
  yearGrad.addColorStop(0, a);
  yearGrad.addColorStop(1, b);
  ctx.strokeStyle = yearGrad;
  ctx.lineWidth = 5;
  ctx.font = `900 420px ${SERIF}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.strokeText(String(story.year), W + 30, 470);
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const cx = W / 2;
  let y = 150;
  ctx.fillStyle = muted;
  ctx.font = `700 32px ${SANS}`;
  ctx.fillText(slide.eyebrow.toUpperCase().split("").join(String.fromCharCode(8202)), cx, y);

  // ── The member in a gradient ring, wearing the personality's emblem.
  const r = 170;
  const ay = y + 90 + r;
  const ring = ctx.createConicGradient(Math.PI * 1.1, cx, ay);
  ring.addColorStop(0, a);
  ring.addColorStop(0.5, b);
  ring.addColorStop(1, a);
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(cx, ay, r + 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, ay, r + 4, 0, Math.PI * 2);
  ctx.fill();
  drawAvatar(ctx, avatar, (me?.name ?? slide.headline).slice(0, 1).toUpperCase(), cx, ay, r, a, bg);
  const ex = cx + r * 0.95;
  const ey = ay + r * 0.72;
  if (emblem) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 30;
    ctx.drawImage(emblem, ex - 85, ey - 85, 170, 170);
    ctx.restore();
  } else {
    drawMedallion(ctx, ex, ey, 80, a, b, strong);
  }

  // ── Name and personality.
  y = ay + r + 130;
  ctx.fillStyle = strong;
  fitFont(ctx, slide.headline, (px) => `700 ${px}px ${SERIF}`, 84, W - 160);
  ctx.fillText(slide.headline, cx, y);
  y += 110;
  const archGrad = ctx.createLinearGradient(160, 0, W - 160, 0);
  archGrad.addColorStop(0, a);
  archGrad.addColorStop(1, b);
  ctx.fillStyle = archGrad;
  fitFont(ctx, slide.archetypeName, (px) => `italic 700 ${px}px ${SERIF}`, 104, W - 160);
  ctx.fillText(slide.archetypeName, cx, y);

  // ── The hero number, then four stats between hairlines.
  const [hero, ...rest] = slide.tiles;
  y += 200;
  if (hero) {
    ctx.font = `900 190px ${SANS}`;
    const numW = ctx.measureText(hero.value).width;
    ctx.font = `800 40px ${SANS}`;
    const label = hero.label.toUpperCase();
    const labW = ctx.measureText(label).width;
    const startX = cx - (numW + 24 + labW) / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = strong;
    ctx.font = `900 190px ${SANS}`;
    ctx.fillText(hero.value, startX, y);
    ctx.fillStyle = a;
    ctx.font = `800 40px ${SANS}`;
    ctx.fillText(label, startX + numW + 24, y);
    ctx.textAlign = "center";
  }
  const stats = rest.slice(0, 4);
  if (stats.length) {
    y += 60;
    const line = "rgba(255,255,255,0.14)";
    ctx.fillStyle = line;
    ctx.fillRect(90, y, W - 180, 2);
    const colW = (W - 180) / stats.length;
    stats.forEach((t, i) => {
      const x = 90 + colW * i + colW / 2;
      if (i > 0) ctx.fillRect(90 + colW * i, y + 28, 2, 130);
      ctx.fillStyle = strong;
      fitFont(ctx, t.value, (px) => `900 ${px}px ${SANS}`, 76, colW - 30);
      ctx.fillText(t.value, x, y + 105);
      ctx.fillStyle = faint;
      fitFont(ctx, t.label.toUpperCase(), (px) => `700 ${px}px ${SANS}`, 24, colW - 24);
      ctx.fillText(t.label.toUpperCase(), x, y + 148);
      ctx.fillStyle = line;
    });
    y += 186;
    ctx.fillRect(90, y, W - 180, 2);
  }

  // ── Most played: three covers with their rank.
  if (games.length) {
    y += 80;
    ctx.fillStyle = faint;
    ctx.font = `700 26px ${SANS}`;
    ctx.fillText("MOST PLAYED", cx, y);
    y += 36;
    const gap = 30;
    const cw = (W - 180 - gap * 2) / 3;
    const ch = cw * (9 / 16);
    games.forEach(({ slug, game }, i) => {
      const x = 90 + i * (cw + gap);
      const img = covers[i];
      roundRect(ctx, x, y, cw, ch, 20);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fill();
      if (img) {
        ctx.save();
        roundRect(ctx, x, y, cw, ch, 20);
        ctx.clip();
        drawCover(ctx, img, x, y, cw, ch);
        ctx.restore();
      }
      ctx.fillStyle = a;
      ctx.beginPath();
      ctx.arc(x + 6, y + 6, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.font = `900 34px ${SANS}`;
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), x + 6, y + 8);
      ctx.textBaseline = "alphabetic";
      const title = story.games[slug]?.title ?? game?.title ?? slug;
      ctx.fillStyle = muted;
      fitFont(ctx, title, (px) => `600 ${px}px ${SANS}`, 28, cw);
      ctx.fillText(title, x + cw / 2, y + ch + 44);
    });
  }

  // ── The ticket stub: a perforation, then the verdict line under it.
  const verdict = story.slides.find((s) => s.kind === "verdict");
  const line =
    verdict?.kind === "verdict" ? `“${verdict.text}”` : `BOARD GAMES WRAPPED · ${story.year}`;
  const lines = wrapLines(ctx, line, (px) => `italic 500 ${px}px ${SERIF}`, 40, W - 200, 2);
  const firstBaseline = H - 100 - (lines.length - 1) * 52;
  ctx.setLineDash([14, 12]);
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, firstBaseline - 85);
  ctx.lineTo(W - 60, firstBaseline - 85);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = muted;
  lines.forEach((l, i) => {
    ctx.fillText(l, cx, firstBaseline + i * 52);
  });
  ctx.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))),
      "image/png",
    ),
  );
}

export function downloadShareCard(blob: Blob, year: number): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `board-games-wrapped-${year}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Whether this browser can hand a PNG to the system share sheet. */
export function shareSupported(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}
