import type { Adapter } from "../types";
import { readJSON } from "../utils";

interface CheckoutRound {
  productId: number;
  name?: string;
  short?: string;
  image?: string;
  guessCents: number;
  actualCents: number;
  diffCents: number;
}
interface CheckoutState {
  version?: number;
  gameNumber: number;
  productIds?: number[];
  rounds: CheckoutRound[];
  phase: "guessing" | "awaitingNext" | "complete";
  completedAt?: string | null;
  totalCents?: number;
  rating?: string;
}

const COSTCODLE_EPOCH_UTC = Date.UTC(2023, 8, 21);
export const CHECKOUT_LAUNCH_GAME = 1148;

export const RATINGS: ReadonlyArray<readonly [number, string]> = [
  [500, "EXECUTIVE MEMBER"],
  [1500, "GOLD STAR MEMBER"],
  [3000, "BULK BUYER"],
  [6000, "FREE SAMPLE HUNTER"],
  [15000, "LOST IN AISLE 12"],
  [Infinity, "FORGOT YOUR CARD"],
];

export function costcodleNumber(now: Date): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((today - COSTCODLE_EPOCH_UTC) / 86400000) + 2;
}

export function checkoutGameNumber(gameNumber: number): number {
  return Math.max(1, gameNumber - CHECKOUT_LAUNCH_GAME + 1);
}

export function ratingForTotal(totalCents: number): string {
  return RATINGS.find(([max]) => totalCents <= max)![1];
}

function formatMoney(cents: number): string {
  return (
    "$" +
    (cents / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function shareLead(rating: string, totalCents: number): string {
  const off = formatMoney(totalCents);
  switch (rating) {
    case "EXECUTIVE MEMBER":
      return `I became a Costcodle Executive Member with a total off of ${off}!`;
    case "GOLD STAR MEMBER":
      return `I earned my Costcodle Gold Star on today's Costcodle with a total off of ${off}!`;
    case "BULK BUYER":
      return `Went full Bulk Buyer on today's Costcodle and walked out ${off} off the mark!`;
    case "FREE SAMPLE HUNTER":
      return `Today's Costcodle had me hunting free samples with a ${off} total off!`;
    case "LOST IN AISLE 12":
      return `Today's Costcodle had me lost in aisle 12 with a ${off} total off!`;
    case "FORGOT YOUR CARD":
      return `Forgot my Costcodle card on today's Costcodle and left ${off} on the table!`;
    default:
      return `I earned ${rating} on today's Costcodle with a total off of ${off}!`;
  }
}

function buildShareText(checkoutNum: number, rounds: CheckoutRound[]): string {
  const totalCents = rounds.reduce((sum, r) => sum + r.diffCents, 0);
  const rating = ratingForTotal(totalCents);
  const lines = rounds.map(
    (r, i) =>
      `${i + 1}. ${r.short || r.name || `Item ${r.productId || i + 1}`} — off ${formatMoney(r.diffCents)}`,
  );
  return [
    shareLead(rating, totalCents),
    "",
    `Costcodle Checkout #${checkoutNum}`,
    ...lines,
    "",
    "Play now at https://www.costcodle.com",
  ].join("\n");
}

function validRound(r: unknown): r is CheckoutRound {
  if (!r || typeof r !== "object") return false;
  const round = r as CheckoutRound;
  return (
    Number.isInteger(round.guessCents) &&
    round.guessCents >= 0 &&
    Number.isInteger(round.actualCents) &&
    round.actualCents > 0 &&
    Number.isInteger(round.diffCents) &&
    round.diffCents === Math.abs(round.guessCents - round.actualCents)
  );
}

export const costcodle: Adapter = {
  captureBackground: false,
  boardSelector: 'section.view[data-mode="checkout"] #board',
  resultSelector: "#end-modal:not([hidden]) .paper-card.final",
  overlays: "",
  read(doc, storage, now) {
    if (!doc.querySelector('section.view[data-mode="checkout"] #board'))
      return null;
    const expectedGame = costcodleNumber(now);
    const state = ["checkoutState", "checkoutState:bak"]
      .map((key) => readJSON<CheckoutState>(storage, key))
      .find(
        (candidate): candidate is CheckoutState =>
          !!candidate &&
          candidate.gameNumber === expectedGame &&
          Array.isArray(candidate.rounds) &&
          candidate.rounds.length <= 5 &&
          ["guessing", "awaitingNext", "complete"].includes(candidate.phase) &&
          candidate.rounds.every(validRound),
      );
    if (!state) return null;

    const checkoutNum = checkoutGameNumber(state.gameNumber);
    const base = {
      game: "costcodle",
      puzzleId: `costcodle-checkout:${checkoutNum}`,
      progress: state.rounds.length,
      complete: false,
      checkpoint: {
        phase: state.phase,
        rounds: state.rounds.map((r) => ({
          productId: r.productId,
          diffCents: r.diffCents,
        })),
      },
    };

    if (state.phase !== "complete" || state.rounds.length !== 5) return base;

    const modal = doc.querySelector("#end-modal:not([hidden]) #final-sheet");
    if (!modal) return base;
    const title = modal.querySelector("#f-title")?.textContent?.trim() ?? "";
    const totalText =
      modal.querySelector(".f-total .f-amt")?.textContent?.trim() ?? "";
    const totalCents = state.rounds.reduce((sum, r) => sum + r.diffCents, 0);
    const formattedTotal = formatMoney(totalCents);
    const receipt = title.match(/#(\d+)\b/);
    if (
      !receipt ||
      Number(receipt[1]) !== checkoutNum ||
      totalText !== formattedTotal
    )
      return base;

    const rating = ratingForTotal(totalCents);
    return {
      ...base,
      complete: true,
      outcome: "completed",
      score: `${formattedTotal} off`,
      metrics: {
        totalOffCents: totalCents,
        rounds: state.rounds.length,
      },
      shareText: buildShareText(checkoutNum, state.rounds),
      shareSource: "reconstructed-from-saved-results",
      spoiler: {
        rating,
        totalCents,
        rounds: state.rounds.map((r) => ({
          productId: r.productId,
          name: r.name ?? "",
          guessCents: r.guessCents,
          actualCents: r.actualCents,
          diffCents: r.diffCents,
        })),
      },
    };
  },
};
