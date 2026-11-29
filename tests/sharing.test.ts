import test from "node:test";
import assert from "node:assert/strict";
import { newRun } from "../src/run/engine";
import { games } from "../src/games";
import {
  exportDimensions,
  shareHeader,
  summary,
  spoilerImage,
} from "../src/sharing";
import { adapterFixtures } from "./adapter-fixtures";

test("compact daily share uses one header, colored point rows, and no native grids or answers", () => {
  const run = newRun(
    ["wordle", "globle", "krillion"],
    false,
    games,
    new Date(2026, 9, 30, 12).getTime(),
  );
  run.clock.totalMs = 950000;
  run.games.wordle.result = {
    ...adapterFixtures.wordle.expected,
    outcome: "won",
    score: "1/6",
    shareText: adapterFixtures.wordle.expected.shareText!,
    shareSource: "native",
    completedAt: 1,
    preexisting: false,
    spoiler: "CRANE",
  };
  assert.equal(
    shareHeader(run),
    "GAUNTLET RUN · v7 Oct 30 26 · score: 1000 · time: 15:50",
  );
  const text = summary(run);
  assert(text.includes("🟩 Wordle: 1000 pts"));
  assert(text.includes("⏳ Globle: Unfinished"));
  assert(text.includes("⬜ Minecraftle: Not included"));
  for (const hidden of ["Status:", "/ 10000", "CRANE", "1/6", "🟩🟩🟩🟩🟩"])
    assert(!text.includes(hidden));
  assert(text.includes("Provisional score"));
  run.games.wordle.result.outcome = "lost";
  assert(summary(run).includes("🟨 Wordle:"));
  run.games.wordle.result.shareText = "unsupported";
  assert(summary(run).includes("❔ Wordle: score unavailable"));
});

test("exportDimensions produces 4K 16:9 for 10 games and adapts cleanly for smaller lineups", () => {
  assert.deepEqual(exportDimensions(10), {
    width: 3840,
    height: 2160,
    cols: 5,
    rows: 2,
    scale: 2,
  });
  assert.equal(exportDimensions(6).cols, 3);
  assert.equal(exportDimensions(4).cols, 2);
  assert.equal(exportDimensions(0).rows, 0);
});

test("image header awaits fonts, shows dynamic score maximum, shows 0/0 on empty catalog, and omits spoiler/running", async () => {
  const run = newRun(
    ["wordle"],
    false,
    games,
    new Date(2026, 9, 30, 12).getTime(),
  );
  run.scoring = { ...run.scoring!, referenceMax: 2000 };
  const drawn: string[] = [];
  const loadedFonts: string[] = [];
  const original = globalThis.document;
  const context = {
    fillRect() {},
    fillText(text: string) {
      drawn.push(text);
    },
  };
  globalThis.document = {
    fonts: {
      load: async (font: string) => {
        loadedFonts.push(font);
        return [];
      },
      ready: Promise.resolve(),
    },
    createElement: () => ({
      getContext: () => context,
      toBlob: (callback: (blob: Blob) => void) =>
        callback(new Blob(["png"], { type: "image/png" })),
    }),
  } as unknown as Document;
  try {
    const blob = await spoilerImage(run, {}, []);
    assert.equal(blob.type, "image/png");
    assert(loadedFonts.length > 0, "Awaits explicit document.fonts.load");
    assert(drawn.includes("Gauntlet Run"));
    assert(drawn.includes("0/0"), "Empty catalog displays 0/0, not 0/1");
    assert(
      drawn.includes("/ 20,000 · v7"),
      "Displays saved scoring configuration maximum",
    );
    assert(!drawn.join(" ").toLowerCase().includes("spoiler"));
    assert(!drawn.join(" ").toLowerCase().includes("running"));
  } finally {
    globalThis.document = original;
  }
});

test("share header follows local date on both sides of UTC midnight", () => {
  const timezone = process.env.TZ;
  try {
    const run = newRun(["wordle"], false, games, Date.UTC(2026, 9, 30, 0, 30));
    process.env.TZ = "America/Los_Angeles";
    assert(shareHeader(run).includes("Oct 29 26"));
    process.env.TZ = "Asia/Tokyo";
    run.createdAt = Date.UTC(2026, 9, 30, 23, 30);
    assert(shareHeader(run).includes("Oct 31 26"));
  } finally {
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  }
});

test("ultra-tall screenshots auto-split into two halves only when scale meaningfully improves", async () => {
  const run = newRun(["krillion", "wordle"], false, games, 0);
  run.games.krillion.screenshotKey = "tall";
  run.games.wordle.screenshotKey = "square";
  const drawCalls: { src: string; args: number[] }[] = [];
  const originalDocument = globalThis.document,
    originalImage = globalThis.Image;
  const context = {
    fillRect() {},
    fillText() {},
    drawImage(image: { src: string }, ...args: number[]) {
      drawCalls.push({ src: image.src, args });
    },
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => context,
      toBlob: (callback: (blob: Blob) => void) =>
        callback(new Blob(["png"], { type: "image/png" })),
    }),
  } as unknown as Document;
  globalThis.Image = class {
    src = "";
    width = 400;
    height = 400;
    async decode() {
      if (this.src === "tall-img") {
        this.width = 400;
        this.height = 1200;
      }
    }
  } as unknown as typeof Image;
  try {
    await spoilerImage(
      run,
      { tall: "tall-img", square: "square-img" },
      [
        games.find((g) => g.id === "krillion")!,
        games.find((g) => g.id === "wordle")!,
      ],
    );
    const tallCalls = drawCalls.filter((c) => c.src === "tall-img");
    const squareCalls = drawCalls.filter((c) => c.src === "square-img");
    assert.equal(tallCalls.length, 2, "Ultra-tall board splits into 2 halves");
    assert.equal(tallCalls[0].args[1], 0);
    assert.equal(tallCalls[0].args[3], 600);
    assert.equal(tallCalls[1].args[1], 600);
    assert.equal(tallCalls[1].args[3], 600);
    assert.equal(squareCalls.length, 1, "Normal board draws once");
  } finally {
    globalThis.document = originalDocument;
    globalThis.Image = originalImage;
  }
});

test("a corrupt screenshot leaves a fallback and later tiles still render", async () => {
  const run = newRun(["wordle", "globle"], false, games, 0);
  run.games.wordle.screenshotKey = "bad";
  run.games.globle.screenshotKey = "good";
  const drawn: string[] = [],
    images: string[] = [];
  const originalDocument = globalThis.document,
    originalImage = globalThis.Image;
  const context = {
    fillRect() {},
    fillText(text: string) {
      drawn.push(text);
    },
    drawImage(image: { src: string }) {
      images.push(image.src);
    },
  };
  globalThis.document = {
    createElement: () => ({
      getContext: () => context,
      toBlob: (callback: (blob: Blob) => void) =>
        callback(new Blob(["png"], { type: "image/png" })),
    }),
  } as unknown as Document;
  globalThis.Image = class {
    src = "";
    width = 100;
    height = 100;
    async decode() {
      if (this.src === "broken") throw new Error("Corrupt PNG");
    }
  } as unknown as typeof Image;
  try {
    const blob = await spoilerImage(
      run,
      { bad: "broken", good: "valid" },
      games.slice(0, 2),
    );
    assert.equal(blob.type, "image/png");
    assert(drawn.includes("Screenshot unavailable"));
    assert.deepEqual(images, ["valid"]);
  } finally {
    globalThis.document = originalDocument;
    globalThis.Image = originalImage;
  }
});

test("board analyzer preserves full odd-aspect bounds and picks clean blank seam over occupied midpoint", async () => {
  const run = newRun(["krillion", "minecraftle"], false, games, 0);
  run.games.krillion.screenshotKey = "odd";
  run.games.minecraftle.screenshotKey = "seam";
  const mainDraws: { src: string; args: number[] }[] = [];
  const originalDocument = globalThis.document,
    originalImage = globalThis.Image;

  let canvasCount = 0;
  globalThis.document = {
    createElement: () => {
      const idx = canvasCount++;
      if (idx === 0) {
        return {
          getContext: () => ({
            fillRect() {},
            fillText() {},
            drawImage(image: { src: string }, ...args: number[]) {
              mainDraws.push({ src: image.src, args });
            },
          }),
          toBlob: (callback: (blob: Blob) => void) =>
            callback(new Blob(["png"], { type: "image/png" })),
        };
      }
      // Probe canvas with real getImageData pixels.
      let drawnSrc = "";
      const probe = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage(image: { src: string }) {
            drawnSrc = image.src;
          },
          getImageData(_x: number, _y: number, w: number, h: number) {
            const data = new Uint8ClampedArray(w * h * 4);
            if (drawnSrc === "odd-img") {
              // Non-uniform corners -> no trim; full 403x1200 must stay unclipped.
              data.fill(255);
              data[0] = 10;
            } else {
              // 100x320 white image: blank row 140 (variance 0), then gently ramping
              // variance by <0.5/row up to occupied midpoint 160 so epsilon drift is caught.
              data.fill(255);
              for (let y = 0; y < h; y++) {
                if (y === 140) continue;
                const delta =
                  y > 140 && y <= 160 ? (y - 140) * 6 : 180;
                const k = (y * w + 25) * 4;
                data[k] = Math.max(0, 255 - delta);
                data[k + 1] = Math.max(0, 255 - delta);
                data[k + 2] = Math.max(0, 255 - delta);
              }
            }
            return { data };
          },
        }),
      };
      return probe;
    },
  } as unknown as Document;

  globalThis.Image = class {
    src = "";
    width = 0;
    height = 0;
    async decode() {
      if (this.src === "odd-img") {
        this.width = 403;
        this.height = 1200;
      } else {
        this.width = 100;
        this.height = 320;
      }
    }
  } as unknown as typeof Image;

  try {
    await spoilerImage(
      run,
      { odd: "odd-img", seam: "seam-img" },
      [
        games.find((g) => g.id === "krillion")!,
        games.find((g) => g.id === "minecraftle")!,
      ],
    );
    const oddDraws = mainDraws.filter((d) => d.src === "odd-img");
    assert.equal(oddDraws.length, 2);
    assert.equal(oddDraws[0].args[2], 403, "Must not clip odd-aspect width");
    assert.equal(
      oddDraws[0].args[3] + oddDraws[1].args[3],
      1200,
      "Top + bottom halves must preserve full source height",
    );
    const seamDraws = mainDraws.filter((d) => d.src === "seam-img");
    assert.equal(seamDraws.length, 2);
    assert.equal(
      seamDraws[0].args[3],
      141,
      "Must stay within global minVar + 0.5 near blank seam 140 and reject drifted midpoint 160",
    );
  } finally {
    globalThis.document = originalDocument;
    globalThis.Image = originalImage;
  }
});
