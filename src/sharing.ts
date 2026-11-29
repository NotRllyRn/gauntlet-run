import type { Game, Run } from "./types";
import { games } from "./games";
import { scoreRun, points } from "./scoring";
import { duration } from "./utils";

export function shareHeader(run: Run): string {
  const date = new Date(run.createdAt)
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "2-digit",
    })
    .replace(",", "");
  return `GAUNTLET RUN · v7 ${date} · score: ${points(scoreRun(run).total)} · time: ${duration(run.clock.totalMs)}`;
}

export function summary(run: Run, catalog: Game[] = games): string {
  const scores = scoreRun(run);
  const lines = [shareHeader(run), ""];
  for (const game of catalog) {
    const item = run.games[game.id];
    const scored = scores.games[game.id];
    const icon = !item
      ? "⬜"
      : !item.result
        ? "⏳"
        : !scored?.score
          ? "❔"
          : item.result.outcome === "lost"
            ? "🟨"
            : "🟩";
    const label = !item
      ? "Not included"
      : !item.result
        ? "Unfinished"
        : !scored?.score
          ? "score unavailable"
          : `${points(scored.points)} pts`;
    lines.push(`${icon} ${game.name}: ${label}`);
  }
  if (run.status !== "complete" || scores.unavailable.length)
    lines.push(
      "",
      "⏳ Provisional score · unfinished or unavailable results excluded",
    );
  return lines.join("\n");
}

const EXPORT_SCALE = 2;
const LOGICAL_W = 1920;
const PAD_X = 32;
const PAD_TOP = 28;
const PAD_BOTTOM = 26;
const HERO_H = 118;
const HERO_GAP = 20;
const GRID_GAP = 16;
const CARD_H = 436;
const TALL_SPLIT_RATIO = 2.0;
const SPLIT_GAIN_MIN = 1.25;

const EXPORT_FONTS = [
  '700 28px "Space Grotesk"',
  '700 16px "Space Grotesk"',
  '700 12px "DM Sans"',
  '600 13px "DM Sans"',
  '500 14px "DM Sans"',
  '600 13px "JetBrains Mono"',
  '500 13px "JetBrains Mono"',
];

async function ensureExportFonts(): Promise<void> {
  const fonts =
    typeof document !== "undefined"
      ? (document as Document & { fonts?: FontFaceSet }).fonts
      : undefined;
  if (!fonts) return;
  try {
    if (typeof fonts.load === "function") {
      await Promise.allSettled(EXPORT_FONTS.map((f) => fonts.load(f)));
    }
    if (fonts.ready) await fonts.ready;
  } catch {
    /* Fall back gracefully if FontFaceSet rejects in restricted environments. */
  }
}

export function exportDimensions(count: number): {
  width: number;
  height: number;
  cols: number;
  rows: number;
  scale: number;
} {
  const cols =
    count <= 1 ? 1 : count <= 4 ? 2 : count <= 6 ? 3 : count <= 8 ? 4 : 5;
  const rows = count > 0 ? Math.ceil(count / cols) : 0;
  const logicalH =
    rows > 0
      ? PAD_TOP +
        HERO_H +
        HERO_GAP +
        rows * CARD_H +
        (rows - 1) * GRID_GAP +
        PAD_BOTTOM
      : PAD_TOP + HERO_H + PAD_BOTTOM;
  return {
    width: LOGICAL_W * EXPORT_SCALE,
    height: logicalH * EXPORT_SCALE,
    cols,
    rows,
    scale: EXPORT_SCALE,
  };
}

function measureWidth(ctx: CanvasRenderingContext2D, text: string): number {
  if (typeof ctx.measureText === "function") return ctx.measureText(text).width;
  return text.length * 8;
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (typeof ctx.measureText !== "function" || maxWidth <= 0) return text;
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(text.slice(0, end - 1) + "…").width > maxWidth)
    end--;
  return text.slice(0, Math.max(1, end - 1)) + "…";
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.beginPath !== "function") return;
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1,
): void {
  if (typeof ctx.beginPath !== "function") {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    return;
  }
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawProgressRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  states: ("ok" | "miss" | "idle")[],
  doneCount: number,
): void {
  const total = states.length;
  const n = Math.max(1, total);
  if (typeof ctx.beginPath === "function" && typeof ctx.arc === "function") {
    const step = (Math.PI * 2) / n;
    const gap = n === 1 ? 0 : Math.min(0.08, step * 0.2);
    ctx.lineWidth = 5.5;
    ctx.lineCap = "butt";
    const segs = total > 0 ? states : (["idle"] as const);
    segs.forEach((st, i) => {
      const a1 = -Math.PI / 2 + i * step + gap / 2;
      const a2 = -Math.PI / 2 + (i + 1) * step - gap / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a1, a2);
      ctx.strokeStyle =
        st === "ok" ? "#3FBF84" : st === "miss" ? "#F27A8C" : "#29353A";
      ctx.stroke();
    });
  }
  const prevAlign = ctx.textAlign;
  ctx.textAlign = "center";
  ctx.fillStyle = "#F2F5F6";
  ctx.font = '700 17px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText(`${doneCount}/${total}`, cx, cy + 2);
  ctx.fillStyle = "#9DA9AE";
  ctx.font = '700 10px "DM Sans", system-ui, sans-serif';
  ctx.fillText("DONE", cx, cy + 16);
  ctx.textAlign = prevAlign;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  kind: "ok" | "miss" | "idle",
): void {
  if (typeof ctx.beginPath !== "function" || typeof ctx.arc !== "function")
    return;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fillStyle =
    kind === "ok" ? "#15803D" : kind === "miss" ? "#BE123C" : "#E9EEEE";
  ctx.fill();
  ctx.strokeStyle = kind === "idle" ? "#6C787B" : "#FFFFFF";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "ok") {
    ctx.beginPath();
    ctx.moveTo(cx - 4.5, cy + 0.5);
    ctx.lineTo(cx - 1.2, cy + 3.8);
    ctx.lineTo(cx + 4.8, cy - 3.4);
    ctx.stroke();
  } else if (kind === "miss") {
    ctx.beginPath();
    ctx.moveTo(cx - 3.8, cy - 3.8);
    ctx.lineTo(cx + 3.8, cy + 3.8);
    ctx.moveTo(cx + 3.8, cy - 3.8);
    ctx.lineTo(cx - 3.8, cy + 3.8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = "#6C787B";
    ctx.fill();
  }
}

interface ImageBounds {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  seamOffset: number;
}

/**
 * Samples the decoded image on a small scratch canvas to:
 * 1) Auto-trim uniform outer margins (e.g. Poople's wide white margins) with a 4px safety pad.
 * 2) Pick the cleanest low-variance horizontal seam in the 40%–60% band so 2-column splits
 *    fall between rows/items instead of slicing through text or crafting grids.
 */
function analyzeBoardImage(image: HTMLImageElement): ImageBounds {
  const fallback: ImageBounds = {
    sx: 0,
    sy: 0,
    sw: image.width,
    sh: image.height,
    seamOffset: Math.ceil(image.height / 2),
  };
  try {
    const probe = document.createElement("canvas");
    const pctx = probe?.getContext?.("2d");
    if (!pctx || typeof pctx.getImageData !== "function") return fallback;

    const maxProbe = 320;
    const scale = Math.min(1, maxProbe / Math.max(image.width, image.height));
    const pw = Math.max(1, Math.round(image.width * scale));
    const ph = Math.max(1, Math.round(image.height * scale));
    probe.width = pw;
    probe.height = ph;
    pctx.drawImage(image, 0, 0, pw, ph);
    const data = pctx.getImageData(0, 0, pw, ph).data;

    // Only trim if all 4 corners share the same uniform RGBA background color.
    const corners = [
      0,
      (pw - 1) * 4,
      (ph - 1) * pw * 4,
      ((ph - 1) * pw + (pw - 1)) * 4,
    ];
    const br = data[0],
      bg = data[1],
      bb = data[2],
      ba = data[3];
    const uniformCorners = corners.every(
      (k) =>
        Math.abs(data[k] - br) <= 10 &&
        Math.abs(data[k + 1] - bg) <= 10 &&
        Math.abs(data[k + 2] - bb) <= 10 &&
        Math.abs(data[k + 3] - ba) <= 10,
    );

    let minX = 0,
      minY = 0,
      maxX = pw - 1,
      maxY = ph - 1;
    let didTrim = false;
    if (uniformCorners && pw >= 16 && ph >= 16) {
      let lx = pw,
        ty = ph,
        rx = -1,
        by = -1;
      for (let y = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++) {
          const k = (y * pw + x) * 4;
          if (
            Math.abs(data[k] - br) > 12 ||
            Math.abs(data[k + 1] - bg) > 12 ||
            Math.abs(data[k + 2] - bb) > 12 ||
            Math.abs(data[k + 3] - ba) > 12
          ) {
            if (x < lx) lx = x;
            if (y < ty) ty = y;
            if (x > rx) rx = x;
            if (y > by) by = y;
          }
        }
      }
      const trimmedW = rx - lx + 1;
      const trimmedH = by - ty + 1;
      if (
        trimmedW >= 8 &&
        trimmedH >= 8 &&
        (trimmedW < pw * 0.9 || trimmedH < ph * 0.9)
      ) {
        minX = Math.max(0, lx - 2);
        minY = Math.max(0, ty - 2);
        maxX = Math.min(pw - 1, rx + 2);
        maxY = Math.min(ph - 1, by + 2);
        didTrim = true;
      }
    }

    const scaleX = image.width / pw;
    const scaleY = image.height / ph;
    const sx = didTrim ? Math.floor(minX * scaleX) : 0;
    const sy = didTrim ? Math.floor(minY * scaleY) : 0;
    const ex = didTrim
      ? Math.min(image.width, Math.ceil((maxX + 1) * scaleX))
      : image.width;
    const ey = didTrim
      ? Math.min(image.height, Math.ceil((maxY + 1) * scaleY))
      : image.height;
    const sw = Math.max(1, ex - sx);
    const sh = Math.max(1, ey - sy);

    // Find global minimum horizontal variance in [40%, 60%] of trimmed height,
    // then break ties within +0.5 of that global minimum by distance to midpoint.
    const trimH = maxY - minY + 1;
    const bandStart = minY + Math.floor(trimH * 0.4);
    const bandEnd = minY + Math.ceil(trimH * 0.6);
    const midY = minY + trimH / 2;
    const bandVars: { y: number; v: number }[] = [];
    let minVar = Infinity;

    for (let y = bandStart; y <= bandEnd && y <= maxY; y++) {
      let sr = 0,
        sg = 0,
        sb = 0,
        sa = 0;
      const count = maxX - minX + 1;
      for (let x = minX; x <= maxX; x++) {
        const k = (y * pw + x) * 4;
        sr += data[k];
        sg += data[k + 1];
        sb += data[k + 2];
        sa += data[k + 3];
      }
      const mr = sr / count,
        mg = sg / count,
        mb = sb / count,
        ma = sa / count;
      let sumDiff = 0;
      for (let x = minX; x <= maxX; x++) {
        const k = (y * pw + x) * 4;
        sumDiff +=
          Math.abs(data[k] - mr) +
          Math.abs(data[k + 1] - mg) +
          Math.abs(data[k + 2] - mb) +
          Math.abs(data[k + 3] - ma);
      }
      const v = sumDiff / count;
      bandVars.push({ y, v });
      if (v < minVar) minVar = v;
    }

    let bestY = Math.round(midY);
    let bestDist = Infinity;
    for (const { y, v } of bandVars) {
      if (v <= minVar + 0.5) {
        const dist = Math.abs(y - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestY = y;
        }
      }
    }

    const seamOffset = Math.max(
      1,
      Math.min(sh - 1, Math.round((bestY - minY) * scaleY)),
    );
    return { sx, sy, sw, sh, seamOffset };
  } catch {
    return fallback;
  }
}

export async function spoilerImage(
  run: Run,
  images: Record<string, string>,
  catalog: Game[] = games,
): Promise<Blob> {
  await ensureExportFonts();

  const layout = exportDimensions(catalog.length);
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d")!;
  if (typeof ctx.scale === "function") ctx.scale(layout.scale, layout.scale);
  ctx.imageSmoothingEnabled = true;
  if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "high";

  const logicalH = layout.height / layout.scale;
  const innerW = LOGICAL_W - PAD_X * 2;

  // Mineral Mist outer canvas
  ctx.fillStyle = "#F2F5F6";
  ctx.fillRect(0, 0, LOGICAL_W, logicalH);

  const scores = scoreRun(run);
  const provisional = run.status !== "complete" || scores.unavailable.length > 0;
  const segStates: ("ok" | "miss" | "idle")[] = catalog.map((g) => {
    const res = run.games[g.id]?.result;
    if (!res) return "idle";
    return res.outcome === "lost" ? "miss" : "ok";
  });
  const doneCount = segStates.filter((s) => s !== "idle").length;
  const okCount = segStates.filter((s) => s === "ok").length;
  const missCount = segStates.filter((s) => s === "miss").length;

  // Hero card (#0F171A)
  fillRoundRect(
    ctx,
    PAD_X,
    PAD_TOP,
    innerW,
    HERO_H,
    16,
    "#0F171A",
    "rgba(255,255,255,0.08)",
    1,
  );
  drawProgressRing(
    ctx,
    PAD_X + 66,
    PAD_TOP + HERO_H / 2,
    35,
    segStates,
    doneCount,
  );

  // Brand + Date pill + Subtitle
  const titleX = PAD_X + 126;
  ctx.fillStyle = "#F2F5F6";
  ctx.font = '700 28px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText("Gauntlet Run", titleX, PAD_TOP + 54);

  const titleW = measureWidth(ctx, "Gauntlet Run");
  const dateStr = new Date(run.createdAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
  const dateW = measureWidth(ctx, dateStr);
  const datePillW = Math.ceil(dateW) + 24;
  const datePillX = Math.ceil(titleX + titleW + 16);
  fillRoundRect(ctx, datePillX, PAD_TOP + 30, datePillW, 28, 7, "#0D5F66");
  ctx.fillStyle = "#E4F6F7";
  ctx.textAlign = "center";
  ctx.fillText(dateStr, datePillX + datePillW / 2, PAD_TOP + 49);
  ctx.textAlign = "left";

  ctx.fillStyle = "#9DA9AE";
  ctx.font = '500 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    "Daily gauntlet results · pauses excluded · game timers count only focused tabs",
    titleX,
    PAD_TOP + 86,
  );

  // Right hero telemetry: Total Time | Final Score (balanced divider)
  const scoreRightX = PAD_X + innerW - 28;
  const timeRightX = scoreRightX - 245;

  ctx.textAlign = "right";
  ctx.fillStyle = "#9DA9AE";
  ctx.font = '700 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText("TOTAL TIME", timeRightX, PAD_TOP + 34);
  ctx.fillStyle = "#F2F5F6";
  ctx.font = '700 38px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText(duration(run.clock.totalMs), timeRightX, PAD_TOP + 76);
  ctx.fillStyle = "#9DA9AE";
  ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    `${okCount} cleared · ${missCount} missed`,
    timeRightX,
    PAD_TOP + 98,
  );

  if (typeof ctx.beginPath === "function") {
    ctx.beginPath();
    ctx.moveTo(timeRightX + 34, PAD_TOP + 24);
    ctx.lineTo(timeRightX + 34, PAD_TOP + HERO_H - 24);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = "#9DA9AE";
  ctx.font = '700 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    provisional ? "PROVISIONAL SCORE" : "FINAL SCORE",
    scoreRightX,
    PAD_TOP + 34,
  );
  ctx.fillStyle = "#F2F5F6";
  ctx.font = '700 38px "Space Grotesk", system-ui, sans-serif';
  ctx.fillText(
    Number(points(scores.total)).toLocaleString(),
    scoreRightX,
    PAD_TOP + 76,
  );
  ctx.fillStyle = "#9DA9AE";
  ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText(
    `/ ${Number(points(scores.maximum)).toLocaleString()} · v7`,
    scoreRightX,
    PAD_TOP + 98,
  );
  ctx.textAlign = "left";

  // Adaptive landscape grid (5x2 = 4K 16:9 for 10 games)
  const cardW = (innerW - (layout.cols - 1) * GRID_GAP) / layout.cols;
  const gridTop = PAD_TOP + HERO_H + HERO_GAP;

  for (let i = 0; i < catalog.length; i++) {
    const game = catalog[i];
    const item = run.games[game.id];
    const col = i % layout.cols;
    const row = Math.floor(i / layout.cols);
    const x = PAD_X + col * (cardW + GRID_GAP);
    const y = gridTop + row * (CARD_H + GRID_GAP);

    const isMiss = item?.result?.outcome === "lost";
    const isOk = Boolean(item?.result && !isMiss);
    const kind: "ok" | "miss" | "idle" = isMiss
      ? "miss"
      : isOk
        ? "ok"
        : "idle";

    fillRoundRect(
      ctx,
      x,
      y,
      cardW,
      CARD_H,
      14,
      isMiss ? "#FEF5F6" : "#FFFFFF",
      isMiss ? "#F4C7CF" : "#DEE5E7",
      1,
    );

    // Measure time pill dynamically so long durations (e.g. 100:00) never overflow
    const timeLabel = !item
      ? "—"
      : item.result?.preexisting
        ? "untimed"
        : duration(item.activeMs);
    ctx.font = '600 12px "JetBrains Mono", ui-monospace, monospace';
    const timePillW = Math.max(58, Math.ceil(measureWidth(ctx, timeLabel)) + 20);
    const timePillX = x + cardW - 14 - timePillW;
    fillRoundRect(
      ctx,
      timePillX,
      y + 18,
      timePillW,
      26,
      6,
      isMiss ? "#FCE7EA" : "#EEF2F4",
    );
    ctx.fillStyle = isMiss ? "#9F1239" : "#2E373C";
    ctx.textAlign = "center";
    ctx.fillText(timeLabel, timePillX + timePillW / 2, y + 35);
    ctx.textAlign = "left";

    // Card Header (ellipsis-truncated instead of squished)
    const availW = Math.max(40, timePillX - (x + 48) - 10);
    drawBadge(ctx, x + 26, y + 32, kind);
    ctx.fillStyle = "#0F171A";
    ctx.font = '700 16px "Space Grotesk", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, game.name, availW), x + 48, y + 29);

    const scored = scores.games[game.id];
    const statusText = !item
      ? "Not included"
      : item.result
        ? `${scored?.score ? `${points(scored.points)} pts` : "score unavailable"} · ${
            isMiss
              ? "Missed"
              : item.result.outcome === "completed"
                ? "Done"
                : "Solved"
          }`
        : "Unfinished";
    ctx.fillStyle = isMiss ? "#9F1239" : "#3F4B51";
    ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, statusText, availW), x + 48, y + 49);

    // Dark screenshot stage
    const stageX = x + 14;
    const stageY = y + 66;
    const stageW = cardW - 28;
    const stageH = CARD_H - 80;
    fillRoundRect(
      ctx,
      stageX,
      stageY,
      stageW,
      stageH,
      10,
      "#141B22",
      "rgba(15,23,26,0.08)",
      1,
    );

    const source = item?.screenshotKey && images[item.screenshotKey];
    if (source) {
      const image = new Image();
      image.src = source;
      try {
        await image.decode();
      } catch {
        ctx.fillStyle = "#9DA9AE";
        ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(
          "Screenshot unavailable",
          stageX + stageW / 2,
          stageY + stageH / 2,
        );
        ctx.textAlign = "left";
        continue;
      }
      if (!image.width || !image.height) {
        ctx.fillStyle = "#9DA9AE";
        ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(
          "Screenshot unavailable",
          stageX + stageW / 2,
          stageY + stageH / 2,
        );
        ctx.textAlign = "left";
        continue;
      }

      const bounds = analyzeBoardImage(image);
      const pad = 8;
      const boxX = stageX + pad;
      const boxY = stageY + pad;
      const boxW = stageW - pad * 2;
      const boxH = stageH - pad * 2;

      const splitGap = 10;
      const colW = (boxW - splitGap) / 2;
      const topH = bounds.seamOffset;
      const botH = bounds.sh - topH;
      const singleScale = Math.min(boxW / bounds.sw, boxH / bounds.sh);
      const splitScale =
        topH > 0 && botH > 0
          ? Math.min(colW / bounds.sw, boxH / Math.max(topH, botH))
          : 0;

      if (
        bounds.sh / bounds.sw > TALL_SPLIT_RATIO &&
        splitScale >= singleScale * SPLIT_GAIN_MIN
      ) {
        const dw = bounds.sw * splitScale;
        const dhTop = topH * splitScale;
        const dhBot = botH * splitScale;
        const leftX = boxX + (colW - dw) / 2;
        const rightX = boxX + colW + splitGap + (colW - dw) / 2;
        const topY = boxY + (boxH - dhTop) / 2;
        const botY = boxY + (boxH - dhBot) / 2;

        ctx.drawImage(
          image,
          bounds.sx,
          bounds.sy,
          bounds.sw,
          topH,
          leftX,
          topY,
          dw,
          dhTop,
        );
        ctx.drawImage(
          image,
          bounds.sx,
          bounds.sy + topH,
          bounds.sw,
          botH,
          rightX,
          botY,
          dw,
          dhBot,
        );
        if (typeof ctx.beginPath === "function") {
          const divX = boxX + colW + splitGap / 2;
          const divTop = Math.min(topY, botY);
          const divBot = Math.max(topY + dhTop, botY + dhBot);
          ctx.beginPath();
          ctx.moveTo(divX, divTop);
          ctx.lineTo(divX, divBot);
          ctx.strokeStyle = "rgba(255,255,255,0.16)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      } else {
        const dw = bounds.sw * singleScale;
        const dh = bounds.sh * singleScale;
        ctx.drawImage(
          image,
          bounds.sx,
          bounds.sy,
          bounds.sw,
          bounds.sh,
          boxX + (boxW - dw) / 2,
          boxY + (boxH - dh) / 2,
          dw,
          dh,
        );
      }
    } else if (item?.result) {
      ctx.fillStyle = "#9DA9AE";
      ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(
        "Screenshot pending",
        stageX + stageW / 2,
        stageY + stageH / 2,
      );
      ctx.textAlign = "left";
    }
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Image export failed.")),
      "image/png",
    ),
  );
}
