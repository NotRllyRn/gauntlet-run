import type { Run } from "../types";
import { summary, spoilerImage } from "../sharing";
import { imagesFor } from "../run/storage";
import { projected } from "../run/engine";
import { element, onClick } from "./common";

export function projectedRunSnapshot(
  getRun: () => Run | null | undefined,
): Run {
  const run = getRun();
  if (!run) throw new Error("Start a run first.");
  return projected(run, Date.now());
}

export function renderShareControls(run: Run | null | undefined): void {
  for (const id of ["copy", "copy-image"]) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (btn) btn.disabled = !run;
  }
}

export function wireShareControls(getRun: () => Run | null | undefined): void {
  onClick("copy", async () => {
    await navigator.clipboard.writeText(summary(projectedRunSnapshot(getRun)));
    element("copy-status").textContent = "Summary copied (no spoilers).";
  });
  onClick("copy-image", async () => {
    const run = projectedRunSnapshot(getRun);
    // Start the clipboard write during the click; PNG rendering can finish later.
    const png = imagesFor(run).then((images) => spoilerImage(run, images));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    element("copy-status").textContent = "Spoiler image copied.";
  });
}
