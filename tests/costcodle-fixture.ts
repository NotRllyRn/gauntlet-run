import type { AdapterFixture, PageFixture } from "./adapter-fixtures";

export function costcodlePage(
  diffs = [200, 300, 150, 250, 100],
  phase: "guessing" | "awaitingNext" | "complete" = "complete",
  gameNumber = 1166,
): PageFixture {
  const checkoutNum = Math.max(1, gameNumber - 1148 + 1);
  const rounds = diffs.map((diffCents, i) => ({
    productId: 1257 + i,
    name: `Secret Costco Product ${i + 1}`,
    short: `ITEM ${i + 1}`,
    guessCents: 1000 + diffCents,
    actualCents: 1000,
    diffCents,
  }));
  const totalCents = rounds.reduce((s, r) => s + r.diffCents, 0);
  const formatted =
    "$" +
    (totalCents / 100).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  return {
    html: `<section class="view" data-mode="checkout" data-view="game"><div id="board"></div></section><div id="end-modal"${phase === "complete" ? "" : " hidden"}><div class="paper-card final"><div id="final-sheet"><div id="f-title">DAILY RECEIPT #${checkoutNum}</div><div class="f-total"><span>TOTAL OFF</span><span class="f-amt">${formatted}</span></div></div></div></div>`,
    storage: {
      checkoutState: {
        version: 1,
        gameNumber,
        productIds: [1257, 1258, 1259, 1260, 1261],
        rounds,
        phase,
        completedAt: phase === "complete" ? "2026-11-28T03:21:32.471Z" : null,
        totalCents,
      },
    },
  };
}

export const adapterFixture: AdapterFixture = {
  now: new Date(2026, 10, 28, 12, 0, 0),
  storageRequired: true,
  unfinished: costcodlePage([200, 300], "guessing"),
  complete: costcodlePage([200, 300, 150, 250, 100], "complete"),
  expected: {
    outcome: "completed",
    score: "$10.00 off",
    metrics: { totalOffCents: 1000, rounds: 5 },
    shareText: [
      "I earned my Costcodle Gold Star on today's Costcodle with a total off of $10.00!",
      "",
      "Costcodle Checkout #19",
      "1. ITEM 1 — off $2.00",
      "2. ITEM 2 — off $3.00",
      "3. ITEM 3 — off $1.50",
      "4. ITEM 4 — off $2.50",
      "5. ITEM 5 — off $1.00",
      "",
      "Play now at https://www.costcodle.com",
    ].join("\n"),
  },
  spoilers: ["Secret Costco Product", "10.000"],
};
