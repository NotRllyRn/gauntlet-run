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

function flashButton(id: string, ok: boolean): void {
  const btn = document.getElementById(id);
  if (!btn) return;
  const lab = btn.querySelector<HTMLElement>(".lab");
  const orig = btn.dataset.label;
  btn.classList.remove("is-ok", "is-err");
  btn.classList.add(ok ? "is-ok" : "is-err");
  if (lab && orig) lab.textContent = ok ? "Copied" : "Couldn’t copy";
  window.setTimeout(() => {
    btn.classList.remove("is-ok", "is-err");
    if (lab && orig) lab.textContent = orig;
  }, 1800);
}

export function wireShareControls(getRun: () => Run | null | undefined): void {
  onClick("copy", async () => {
    try {
      await navigator.clipboard.writeText(summary(projectedRunSnapshot(getRun)));
      element("copy-status").textContent = "Summary copied (no spoilers).";
      flashButton("copy", true);
    } catch (error) {
      flashButton("copy", false);
      throw error;
    }
  });
  onClick("copy-image", async () => {
    try {
      const run = projectedRunSnapshot(getRun);
      // Start the clipboard write during the click; PNG rendering can finish later.
      const png = imagesFor(run).then((images) => spoilerImage(run, images));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      element("copy-status").textContent = "Spoiler image copied.";
      flashButton("copy-image", true);
    } catch (error) {
      flashButton("copy-image", false);
      throw error;
    }
  });
}
