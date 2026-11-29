import { showUpdateNotice } from "./update-notice";
import { wireShareControls, renderShareControls } from "./share-controls";
import { mountSettingsPanel } from "./settings-panel";
import { api } from "../browser/api";
import { games } from "../games";
import { isActiveRun, projected } from "../run/engine";
import { scoreLabel } from "../scoring";
import { duration } from "../utils";
import type { Run, Settings } from "../types";
import {
  element,
  onClick,
  renderRun,
  renderTimers,
  selectedGameIds,
  send,
  showActionError,
  wireRunControls,
  wireTabKeyboard,
} from "./common";

let run: Run | null = null;
let activeTab: "run" | "settings" = "run";
let wasTransitioning = false;
let lastRunStatus: Run["status"] | null = null;
let confirmingStop = false;

const gameName = (id: string) =>
  games.find((g) => g.id === id)?.name ?? id;

const settingsPanel = mountSettingsPanel(
  element("popup-settings-root"),
  (msg, isError) => {
    const el = element("settings-status");
    el.textContent = msg;
    el.classList.toggle("error", Boolean(isError));
  },
);

function renderTransition(current: Run): void {
  const t = current.transition;
  if (!t) return;
  const display = projected(current, Date.now());
  element("transition-title").textContent =
    `Wait — saving ${gameName(t.completedGameId)} result…`;
  element("transition-next").textContent =
    `Automatically opening next game: ${gameName(t.nextGameId)}`;
  element("transition-score").textContent = scoreLabel(display);
  element("transition-elapsed").textContent = duration(display.clock.totalMs);
}

function syncStopConfirm(): void {
  const active = isActiveRun(run);
  if (!active) confirmingStop = false;
  const ask = element("stop-ask");
  const cf = element("stop-confirm");
  const ended = document.getElementById("run-ended-label");
  ask.hidden = !active || confirmingStop;
  cf.hidden = !active || !confirmingStop;
  if (ended) ended.hidden = active || !run;
}

function syncView(): void {
  const transitioning = Boolean(
    run && run.status === "running" && run.transition,
  );
  const justCompleted =
    lastRunStatus !== "complete" && run?.status === "complete";
  lastRunStatus = run?.status ?? null;

  if (justCompleted) activeTab = "run";

  const shouldAutoClose =
    wasTransitioning && !transitioning && run?.status === "running";
  wasTransitioning = transitioning;

  element("popup-tabs").hidden = transitioning;
  element("view-transition").hidden = !transitioning;
  element("view-run").hidden = transitioning || activeTab !== "run";
  element("view-settings").hidden = transitioning || activeTab !== "settings";

  const active = isActiveRun(run);
  element("controls-live").hidden = !active;
  element("controls-idle").hidden = active;
  syncStopConfirm();

  const tabRun = element<HTMLButtonElement>("tab-run");
  const tabSettings = element<HTMLButtonElement>("tab-settings");
  tabRun.setAttribute("aria-selected", String(activeTab === "run"));
  tabSettings.setAttribute("aria-selected", String(activeTab === "settings"));
  tabRun.tabIndex = activeTab === "run" ? 0 : -1;
  tabSettings.tabIndex = activeTab === "settings" ? 0 : -1;

  if (transitioning && run) renderTransition(run);

  if (shouldAutoClose) window.close();
}

function renderAll(): void {
  renderRun(run);
  renderShareControls(run);
  syncView();
}

async function loadSettings(): Promise<void> {
  const { settings } = (await api.storage.local.get("settings")) as {
    settings?: Settings;
  };
  settingsPanel.sync(settings);
}

async function refresh(): Promise<void> {
  run = (await send({ type: "getRun" })).run || null;
  renderAll();
}

wireRunControls(() => run);
wireShareControls(() => run);

onClick("tab-run", () => {
  activeTab = "run";
  syncView();
});
onClick("tab-settings", () => {
  activeTab = "settings";
  syncView();
});
wireTabKeyboard(["tab-run", "tab-settings"], (idx) => {
  activeTab = idx === 0 ? "run" : "settings";
  syncView();
});

onClick("stop-ask", () => {
  confirmingStop = true;
  syncStopConfirm();
  element("stop-cancel").focus();
});
onClick("stop-cancel", () => {
  confirmingStop = false;
  syncStopConfirm();
  element("stop-ask").focus();
});
element("stop-confirm").onkeydown = (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    confirmingStop = false;
    syncStopConfirm();
    element("stop-ask").focus();
  }
};
const openDash = () => send({ type: "openDashboard" });
onClick("dashboard", openDash);
onClick("dashboard-from-settings", openDash);

onClick("start", async () => {
  showActionError("");
  if (!(await api.permissions.request({ origins: ["<all_urls>"] })))
    throw new Error("Screenshot access is required.");
  const { settings } = (await api.storage.local.get("settings")) as {
    settings?: Settings;
  };
  await send({
    type: "start",
    ids: selectedGameIds(settings),
    random: Boolean(settings?.random),
  });
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.activeRun) {
    run = (changes.activeRun.newValue as Run) || null;
    renderAll();
  }
  if (area === "local" && changes.settings) {
    settingsPanel.sync(changes.settings.newValue as Settings | undefined);
  }
});

void loadSettings();
void refresh();
setInterval(() => {
  if (run?.status === "running" && run.transition) renderTransition(run);
  else renderTimers(run);
}, 500);

void showUpdateNotice();
