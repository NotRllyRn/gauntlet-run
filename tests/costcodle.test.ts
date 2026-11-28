import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  costcodle,
  costcodleNumber,
  checkoutGameNumber,
  ratingForTotal,
} from "../src/adapters/costcodle";
import { costcodlePage, adapterFixture } from "./costcodle-fixture";

function read(
  diffs = [200, 300, 150, 250, 100],
  phase: "guessing" | "awaitingNext" | "complete" = "complete",
  mutate = (_w: Window, _s: any) => {},
) {
  const f = costcodlePage(diffs, phase),
    w = new JSDOM(f.html, { url: "https://costcodle.com/" }).window;
  try {
    mutate(w as unknown as Window, f.storage);
    for (const [k, v] of Object.entries(f.storage))
      w.localStorage.setItem(k, JSON.stringify(v));
    return costcodle.read(w.document, w.localStorage, adapterFixture.now);
  } finally {
    w.close();
  }
}

test("Costcodle Checkout detects completion, total off, and native share text", () => {
  const r = read([0, 0, 0, 0, 0], "complete");
  assert.equal(r?.complete, true);
  assert.equal(r?.outcome, "completed");
  assert.equal(r?.score, "$0.00 off");
  assert(r?.shareText?.includes("Executive Member"));
  assert(r?.shareText?.includes("Costcodle Checkout #19"));

  const r2 = read([750, 900, 800, 1850, 200], "complete");
  assert.equal(r2?.complete, true);
  assert.equal(r2?.score, "$45.00 off");
  assert(r2?.shareText?.includes("hunting free samples"));
});

test("Costcodle Checkout refuses stale, invalid, hidden modal, and unfinished states", () => {
  for (const change of [
    (_w: Window, s: any) => {
      s.checkoutState.gameNumber--;
    },
    (_w: Window, s: any) => {
      s.checkoutState.rounds[0].diffCents = 999;
    },
    (_w: Window, s: any) => {
      s.checkoutState.phase = "guessing";
    },
    (w: Window) => {
      w.document.getElementById("end-modal")!.setAttribute("hidden", "");
    },
    (w: Window) => {
      w.document.getElementById("f-title")!.textContent = "DAILY RECEIPT #18";
    },
    (w: Window) => {
      w.document.querySelector(".f-amt")!.textContent = "$99.99";
    },
  ])
    assert.notEqual(
      read([200, 300, 150, 250, 100], "complete", change)?.complete,
      true,
    );
  assert.notEqual(read([200, 300, 150, 250], "complete")?.complete, true);
});

test("Costcodle Checkout numbering and ratings match site rules", () => {
  assert.equal(costcodleNumber(new Date(2026, 10, 28)), 1166);
  assert.equal(checkoutGameNumber(1166), 19);
  assert.equal(ratingForTotal(0), "EXECUTIVE MEMBER");
  assert.equal(ratingForTotal(500), "EXECUTIVE MEMBER");
  assert.equal(ratingForTotal(1500), "GOLD STAR MEMBER");
  assert.equal(ratingForTotal(3000), "BULK BUYER");
  assert.equal(ratingForTotal(6000), "FREE SAMPLE HUNTER");
  assert.equal(ratingForTotal(15000), "LOST IN AISLE 12");
  assert.equal(ratingForTotal(20000), "FORGOT YOUR CARD");
});

test("Costcodle requires an exact receipt number", () => {
  assert.equal(
    read(undefined, "complete", (w) => {
      w.document.getElementById("f-title")!.textContent = "DAILY RECEIPT #190";
    })?.complete,
    false,
  );
});

test("Costcodle validates primary state before falling back to backup", () => {
  for (const invalid of [
    {},
    null,
    { rounds: [] },
    { gameNumber: 1166, rounds: [null], phase: "complete" },
  ]) {
    assert.equal(
      read(undefined, "complete", (_w, s) => {
        s["checkoutState:bak"] = s.checkoutState;
        s.checkoutState = invalid;
      })?.complete,
      true,
    );
  }
  assert.equal(
    read(undefined, "complete", (_w, s) => {
      s["checkoutState:bak"] = {};
      s.checkoutState = {};
    }),
    null,
  );
});

test("Costcodle checkpoint retains diffs without exact or recoverable prices", () => {
  const r = read([0, 100, 0, 200, 0])!;
  assert.equal(r.complete, true);
  assert.deepEqual(r.checkpoint, {
    phase: "complete",
    rounds: [0, 100, 0, 200, 0].map((diffCents, i) => ({
      productId: 1257 + i,
      diffCents,
    })),
  });
  assert.equal((r.spoiler as any).rounds[0].actualCents, 1000);
  assert.equal((r.spoiler as any).rounds[0].guessCents, 1000);
});
