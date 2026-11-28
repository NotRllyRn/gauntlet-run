import { showUpdateNotice } from "./update-notice";
import {
  wireShareControls,
  renderShareControls,
  projectedRunSnapshot,
} from "./share-controls";
import { mountSettingsPanel } from "./settings-panel";
import { api } from "../browser/api";
import { games } from "../games";
import { isActiveRun } from "../run/engine";
import { summary, spoilerImage } from "../sharing";
import { imagesFor, exportRun } from "../run/storage";
import { errorMessage } from "../utils";
import type { Run, Settings } from "../types";
import {
  element,
  button,
  onClick,
  renderRun,
  renderTimers,
  selectedGameIds,
  send,
  showActionError,
  startRun,
  wireRunControls,
  wireTabKeyboard,
} from "./common";

let active: Run | null = null;
let lastActiveId: string | undefined;
let runs: Run[] = [];
let chosen: string | undefined;
let resultSignature = "";
let renderGen = 0;
let confirmingStop = false;
let deleteArmed = false;

const settingsPanel = mountSettingsPanel(
  element("dash-settings-root"),
  (msg, isError) => {
    const el = element("settings-status");
    el.textContent = msg;
    el.classList.toggle("error", Boolean(isError));
  },
);

const TABS = ["run", "boards", "share", "settings"] as const;
type DashTab = (typeof TABS)[number];

function setDashTab(tab: DashTab): void {
  for (const t of TABS) {
    element(`pane-${t}`).hidden = t !== tab;
    const btn = element(`dtab-${t}`);
    btn.classList.toggle("active", t === tab);
    btn.setAttribute("aria-selected", String(t === tab));
    btn.tabIndex = t === tab ? 0 : -1;
  }
}

function syncDashStopConfirm(): void {
  if (!isActiveRun(active)) confirmingStop = false;
  element("dash-transport").hidden = confirmingStop;
  element("stop-confirm").hidden = !confirmingStop;
}

function resetDeleteArm(): void {
  deleteArmed = false;
  const btn = document.getElementById("delete-run");
  if (btn) {
    btn.textContent = "Delete run";
    btn.classList.remove("armed");
  }
}

function chosenRun(): Run | undefined {
  return runs.find((r) => r.id === chosen) || active || undefined;
}

function renderShare(): void {
  const run = chosenRun();
  resetDeleteArm();
  element("summary").textContent = run
    ? summary(run)
    : "Start a run to save results.";
  void renderResults(run);
  renderShareControls(run);
  for (const id of ["image", "json", "delete-run"]) {
    const btn = document.getElementById(id) as HTMLButtonElement | null;
    if (btn) btn.disabled = !run;
  }
}

function download(blob: Blob, name: string): void {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

wireRunControls(() => active);
wireShareControls(chosenRun);

for (const tab of TABS) onClick(`dtab-${tab}`, () => setDashTab(tab));
wireTabKeyboard(
  TABS.map((t) => `dtab-${t}`),
  (idx) => setDashTab(TABS[idx]),
);

onClick("stop-ask", () => {
  confirmingStop = true;
  syncDashStopConfirm();
  element("stop-cancel").focus();
});
onClick("stop-cancel", () => {
  confirmingStop = false;
  syncDashStopConfirm();
  element("stop-ask").focus();
});
element("stop-confirm").onkeydown = (e) => {
  if (e.key === "Escape") {
    confirmingStop = false;
    syncDashStopConfirm();
    element("stop-ask").focus();
  }
};

onClick("start", () => {
  const s = settingsPanel.current();
  return startRun(selectedGameIds(s), s.random);
});

onClick("json", async () => {
  const run = projectedRunSnapshot(chosenRun);
  download(
    new Blob([JSON.stringify(await exportRun(run), null, 2)], {
      type: "application/json",
    }),
    `gauntlet-${run.id}.json`,
  );
});

onClick("image", async () => {
  const run = projectedRunSnapshot(chosenRun);
  download(
    await spoilerImage(run, await imagesFor(run)),
    `gauntlet-spoilers-${run.id}.png`,
  );
});

onClick("delete-run", async () => {
  const run = chosenRun();
  if (!run) return;
  const btn = element("delete-run");
  if (!deleteArmed) {
    deleteArmed = true;
    btn.textContent = "Confirm delete?";
    btn.classList.add("armed");
    return;
  }
  resetDeleteArm();
  await send({ type: "deleteRun", runId: run.id });
});
element("delete-run").onblur = resetDeleteArm;

function syncHistorySelects(): void {
  for (const id of ["history", "boards-history"]) {
    const sel = element<HTMLSelectElement>(id);
    sel.replaceChildren(
      ...runs.map((r) => {
        const o = document.createElement("option");
        o.value = r.id;
        o.textContent = `${new Date(r.createdAt).toLocaleString()} · ${r.status}`;
        return o;
      }),
    );
    if (chosen) sel.value = chosen;
  }
}

for (const id of ["history", "boards-history"]) {
  element<HTMLSelectElement>(id).onchange = (e) => {
    chosen = (e.target as HTMLSelectElement).value;
    for (const other of ["history", "boards-history"])
      element<HTMLSelectElement>(other).value = chosen;
    renderShare();
  };
}

async function refresh(): Promise<void> {
  const data = (await api.storage.local.get(["activeRun", "history"])) as {
    activeRun?: Run;
    history?: Run[];
  };
  const nextActive = data.activeRun || null;
  const activeChanged = nextActive?.id !== lastActiveId;
  lastActiveId = nextActive?.id;
  active = nextActive;
  runs = [
    ...(active ? [active] : []),
    ...((data.history || []) as Run[]).filter((r) => r.id !== active?.id),
  ];
  if ((activeChanged && active) || !runs.some((r) => r.id === chosen))
    chosen = active?.id ?? runs[0]?.id;
  syncHistorySelects();
  renderRun(active);
  syncDashStopConfirm();
  renderShare();
}

async function renderResults(run: Run | undefined): Promise<void> {
  const signature = JSON.stringify(
    run && [
      run.id,
      Object.entries(run.games).map(([id, item]) => [
        id,
        item.result,
        item.screenshotKey,
      ]),
    ],
  );
  if (signature === resultSignature) return;
  const gen = ++renderGen;
  if (!run) {
    resultSignature = signature;
    element("results").replaceChildren();
    return;
  }
  let images: Record<string, string>;
  try {
    images = await imagesFor(run);
  } catch (err) {
    if (gen === renderGen)
      showActionError(`Could not load saved boards: ${errorMessage(err)}`);
    return;
  }
  if (gen !== renderGen) return;
  resultSignature = signature;

  const fragment = document.createDocumentFragment();
  for (const game of games) {
    const item = run.games[game.id];
    if (!item?.result) continue;
    const card = document.createElement("div");
    card.className = "result-card";
    const title = document.createElement("strong");
    title.textContent = `${game.name}: ${item.result.score}`;
    const pre = document.createElement("pre");
    pre.textContent = item.result.shareText;
    const copy = button(`Copy ${game.name} share`, () =>
      navigator.clipboard.writeText(item.result!.shareText),
    );
    card.append(title, pre, copy);
    if (item.screenshotKey && images[item.screenshotKey]) {
      const details = document.createElement("details");
      const caption = document.createElement("summary");
      caption.textContent = "Show saved board (spoiler)";
      const image = document.createElement("img");
      image.src = images[item.screenshotKey];
      image.alt = `${game.name} result board (spoiler)`;
      details.append(caption, image);
      card.append(details);
    }
    fragment.append(card);
  }
  element("results").replaceChildren(fragment);
}

async function init(): Promise<void> {
  await send({ type: "getRun" });
  const { settings } = (await api.storage.local.get("settings")) as {
    settings?: Settings;
  };
  settingsPanel.sync(settings);
  await refresh();
  api.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.activeRun || changes.history))
      void refresh();
    if (area === "local" && changes.settings)
      settingsPanel.sync(changes.settings.newValue as Settings | undefined);
  });
}

void init();
setInterval(() => renderTimers(active), 500);
void showUpdateNotice();
