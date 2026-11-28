import type { Adapter } from "../types";
import { nativePuzzleDay, guessTheShare } from "./guessthe-common";
const ranks: [number, string][] = [
  [0, "Rookie Guesser"],
  [5, "Gamer"],
  [10, "Game Navigator"],
  [20, "Screenshot Sleuth"],
  [40, "Pro Gamer"],
  [80, "Insightful Guesser"],
  [150, "Visual Virtuoso"],
  [200, "Master Gamer"],
  [250, "Game Guessing Guru"],
  [300, "Distinguished Game Detective"],
  [350, "Elite Guesser"],
  [400, "Exalted Game Guru"],
  [430, "Extraordinary Guesser"],
  [470, "Champion of the Six Screens"],
  [500, "Prodigious Game Guesser"],
  [530, "Masterful Mind of the Six"],
  [560, "Superior Screenshot Strategist"],
  [600, "Grandmaster Guesser"],
  [630, "Supreme Screenshot Savant"],
  [700, "Sovereign of Guess the Game"],
  [750, "Grand Game Guesser"],
  [800, "Ultimate Game Connoisseur"],
  [900, "Eternal Expert of Gaming"],
  [1000, "Omni-Gamer"],
  [1100, "Galactic Guru of Gaming"],
  [1300, "Legendary Game Oracle"],
];
export const guessthegame: Adapter = {
  captureBackground: true,
  boardSelector: ".current-game",
  overlays:
    '.current-game .result, .current-game .footer, .modal, [role="dialog"], .fs-sticky-footer',
  read(doc, storage, now) {
    const board = doc.querySelector(".current-game");
    const id = board
      ?.querySelector(".current-game-number")
      ?.textContent?.match(/^Game #(\d+)/)?.[1];
    const today = nativePuzzleDay(now, 2022, 4, 15);
    if (!id || Number(id) !== today || !board?.querySelector(".Screenshots"))
      return null;
    const state = storage.getItem(`${id}_gamestate`);
    if (!["playing", "win", "lose"].includes(state ?? "")) return null;
    const all = Array.from(
      { length: 6 },
      (_, i) => storage.getItem(`${id}_guess${i + 1}`) ?? "",
    );
    const count = all.filter(Boolean).length;
    if (
      all.some(
        (g, i) => g.length > 500 || (i < count && !g) || (i >= count && !!g),
      )
    )
      return null;
    const guesses = all.slice(0, count);
    const base = {
      game: "guessthegame",
      puzzleId: `guessthegame:${id}`,
      progress: count,
      complete: false,
      checkpoint: { guesses: count },
    };
    const panel = board.querySelector(".result");
    const answer = panel?.querySelector(".answer span")?.textContent?.trim();
    const won = state === "win";
    if (
      !panel ||
      !answer ||
      !count ||
      state === "playing" ||
      (!won && count !== 6) ||
      !panel.querySelector(won ? ".win-msg" : ".lose-msg") ||
      !panel.querySelector("#share-results-btn")
    )
      return base;
    const flags = guesses.map((_, i) =>
      storage.getItem(`${id}_guess${i + 1}_f`),
    );
    if (flags.some((f) => f !== "true" && f !== "false")) return base;
    const member = storage.getItem("user_hint");
    const shareText = guessTheShare({
      storage,
      day: today,
      name: "GuessTheGame",
      icon: "🎮",
      domain: "GuessThe.Game",
      ranks,
      won,
      count,
      feedback: flags.map((flag) => flag === "true"),
      // Keep native rank decoration without retaining account data.
      member: !!member && member !== "null",
    });
    return {
      ...base,
      complete: true,
      outcome: won ? "won" : "lost",
      score: `${won ? count : "X"}/6`,
      guesses: count,
      metrics: { guesses: count, maxGuesses: 6 },
      shareText,
      shareSource: "reconstructed-from-submitted-guesses-and-revealed-result",
      spoiler: { answer, guesses },
    };
  },
};
