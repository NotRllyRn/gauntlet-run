import { scoreRun, points } from "../scoring";
import { api } from "../browser/api";
import type { Command, Run, Settings } from "../types";
import { games } from "../games";
import { isActiveRun, projected } from "../run/engine";
import { duration, errorMessage } from "../utils";

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

export function showActionError(message: string): void {
  const el = document.getElementById("action-error");
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

export async function send(command: Command): Promise<{ run?: Run | null }> {
  const response = (await api.runtime.sendMessage(command)) as {
    error?: string;
    run?: Run | null;
  };
  if (response?.error) throw new Error(response.error);
  return response || {};
}

export function onClick(id: string, callback: () => unknown): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.onclick = async () => {
    showActionError("");
    try {
      await callback();
    } catch (error) {
      showActionError(errorMessage(error));
    }
  };
}

export function button(
  label: string,
  action: () => unknown,
  cls = "btn sm",
): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.className = cls;
  b.onclick = async () => {
    showActionError("");
    try {
      await action();
    } catch (error) {
      showActionError(errorMessage(error));
    }
  };
  return b;
}

export function wireTabKeyboard(
  tabIds: readonly string[],
  activate: (index: number) => void,
): void {
  tabIds.forEach((id, idx) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.onkeydown = (e) => {
      let next = -1;
      if (e.key === "ArrowRight") next = (idx + 1) % tabIds.length;
      else if (e.key === "ArrowLeft")
        next = (idx - 1 + tabIds.length) % tabIds.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabIds.length - 1;
      if (next < 0) return;
      e.preventDefault();
      activate(next);
      document.getElementById(tabIds[next])?.focus();
    };
  });
}

export function selectedGameIds(settings?: Settings): string[] {
  const valid = new Set(games.map((g) => g.id));
  if (settings && Array.isArray(settings.selected)) {
    const picked = new Set(settings.selected);
    const order = settings.order?.length
      ? settings.order
      : games.map((g) => g.id);
    return order.filter((id) => valid.has(id) && picked.has(id));
  }
  return games.map((g) => g.id);
}

export async function startRun(
  ids: string[],
  random: boolean,
  force = false,
): Promise<void> {
  if (!(await api.permissions.request({ origins: ["<all_urls>"] })))
    throw new Error("Screenshot access is required. No run started.");
  await send({ type: "start", ids, random, force });
}

const shortName = (name: string) =>
  name.replace("Guess the ", "Guess ").replace("GuessThe.Game", "Guess Game");

export function renderRun(run: Run | null): void {
  const active = isActiveRun(run);
  const finished = Boolean(
    run && (run.status === "complete" || run.status === "stopped"),
  );
  const scores = run ? scoreRun(run) : null;
  const totalGames = run ? run.order.length : games.length;
  const doneCount = run
    ? run.order.filter((id) => Boolean(run.games[id]?.result)).length
    : 0;

  const titleEl = document.getElementById("run-title");
  if (titleEl) {
    titleEl.textContent = !run
      ? "Ready to play"
      : run.status === "running"
        ? "Running"
        : run.status === "paused"
          ? "Paused"
          : run.status === "complete"
            ? "Run complete"
            : "Run ended";
  }

  const led = document.getElementById("status-led");
  if (led) led.className = `led ${run?.status ?? ""}`;

  const dateEl = document.getElementById("run-date");
  if (dateEl) {
    const d = run ? new Date(run.createdAt) : new Date();
    dateEl.textContent = d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  }

  const scoreVal = document.getElementById("score-val");
  if (scoreVal)
    scoreVal.textContent = scores
      ? Number(points(scores.total)).toLocaleString()
      : "0";

  const solvedVal = document.getElementById("solved-val");
  if (solvedVal) solvedVal.textContent = `${doneCount}/${totalGames}`;

  const pauseBanner = document.getElementById("pause-banner");
  if (pauseBanner) {
    pauseBanner.textContent = run?.pauseReason || "";
    pauseBanner.hidden = !run?.pauseReason;
  }

  const nextBtn = document.getElementById("next") as HTMLButtonElement | null;
  if (nextBtn) nextBtn.disabled = !active;
  const pauseBtn = document.getElementById("pause") as HTMLButtonElement | null;
  if (pauseBtn) {
    pauseBtn.disabled = !active;
    pauseBtn.textContent = run?.status === "paused" ? "Resume" : "Pause";
  }
  const stopBtn = document.getElementById("stop") as HTMLButtonElement | null;
  if (stopBtn) stopBtn.disabled = !active;
  const stopAsk = document.getElementById("stop-ask") as HTMLButtonElement | null;
  if (stopAsk) stopAsk.disabled = !active;
  const startBtn = document.getElementById("start") as HTMLButtonElement | null;
  if (startBtn) {
    startBtn.disabled = active;
    startBtn.textContent = finished ? "Start new run" : "Start run";
  }

  const list = document.getElementById("game-list");
  if (list) {
    const prevFocusKey =
      document.activeElement && list.contains(document.activeElement)
        ? (document.activeElement.getAttribute("data-tile-focus") ?? undefined)
        : undefined;
    list.replaceChildren();
    const order = run ? run.order : games.map((g) => g.id);
    order.forEach((id, idx) => {
      const game = games.find((g) => g.id === id);
      if (!game) return;
      const item = run?.games[id];
      const isCurrent = Boolean(
        active && (run?.clock.activeGameId === id || run?.currentGameId === id),
      );
      const outcomeClass = item?.result
        ? item.result.outcome === "lost"
          ? "lost"
          : "won"
        : isCurrent
          ? "active"
          : "pending";

      const wrap = document.createElement("div");
      wrap.className = "game-tile-wrap";

      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `game-tile ${outcomeClass}`;
      tile.dataset.tileFocus = `tile-${id}`;
      tile.disabled = !run;

      const statusWord =
        outcomeClass === "won"
          ? "solved"
          : outcomeClass === "lost"
            ? "missed"
            : outcomeClass === "active"
              ? "playing now"
              : "not started";
      const gs = scores?.games[id];
      const ptsNum = item?.result && gs?.score ? points(gs.points) : "";
      const timeLabel = item?.result?.preexisting
        ? "untimed"
        : item?.activeMs
          ? duration(item.activeMs)
          : "";
      const missingShot = Boolean(item?.result && !item.screenshotKey);
      tile.setAttribute(
        "aria-label",
        `${game.name}, ${statusWord}${ptsNum ? `, ${ptsNum} points` : ""}${timeLabel ? `, ${timeLabel}` : ""}${missingShot ? ", screenshot pending" : ""}`,
      );
      tile.title = item?.error ? `${game.name} — ${item.error}` : game.name;
      tile.onclick = async () => {
        if (!run) return;
        showActionError("");
        try {
          await send({ type: "openGame", gameId: id });
        } catch (error) {
          showActionError(errorMessage(error));
        }
      };

      const top = document.createElement("div");
      top.className = "gt-top";
      const slot = document.createElement("span");
      slot.className = "gt-idx";
      slot.textContent = String(idx + 1).padStart(2, "0");

      const statusWrap = document.createElement("span");
      statusWrap.className = "gt-status";
      statusWrap.setAttribute("aria-hidden", "true");
      const glyph = document.createElement("span");
      glyph.className = "gt-glyph";
      glyph.textContent =
        outcomeClass === "won"
          ? "✓"
          : outcomeClass === "lost"
            ? "×"
            : outcomeClass === "active"
              ? "LIVE"
              : "";
      const tileLed = document.createElement("span");
      tileLed.className = "gt-led";
      statusWrap.append(glyph, tileLed);
      top.append(slot, statusWrap);

      const nm = document.createElement("div");
      nm.className = "gt-name";
      nm.textContent = shortName(game.name);

      const foot = document.createElement("div");
      foot.className = "gt-foot";
      const ptsEl = document.createElement("span");
      ptsEl.className = "gt-pts";
      if (item?.result) {
        ptsEl.textContent = ptsNum || "—";
      } else if (isCurrent) {
        ptsEl.textContent = "live";
      } else if (item?.progress) {
        ptsEl.textContent = `${item.progress}g`;
      } else {
        ptsEl.textContent = "";
      }

      const tmEl = document.createElement("span");
      tmEl.id = `time-${id}`;
      tmEl.textContent = timeLabel;
      foot.append(ptsEl, tmEl);

      tile.append(top, nm, foot);
      wrap.append(tile);

      // Sibling button (never nested inside tile button) for keyboard accessibility.
      if (item?.result && !item.screenshotKey) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "retry-chip";
        retry.dataset.tileFocus = `retry-${id}`;
        retry.textContent = "Retry";
        retry.setAttribute("aria-label", `Retry ${game.name} screenshot`);
        retry.onclick = async () => {
          showActionError("");
          try {
            await send({ type: "retryCapture", gameId: id });
          } catch (error) {
            showActionError(errorMessage(error));
          }
        };
        wrap.append(retry);
      }

      list.append(wrap);
    });
    if (prevFocusKey) {
      const target =
        list.querySelector<HTMLElement>(`[data-tile-focus="${prevFocusKey}"]`) ??
        (prevFocusKey.startsWith("retry-")
          ? list.querySelector<HTMLElement>(
              `[data-tile-focus="tile-${prevFocusKey.slice(6)}"]`,
            )
          : null);
      target?.focus();
    }
  }

  renderTimers(run);
}

export function renderTimers(run: Run | null): void {
  const display = run ? projected(run, Date.now()) : null;
  const elapsedEl = document.getElementById("elapsed");
  if (elapsedEl)
    elapsedEl.textContent = display ? duration(display.clock.totalMs) : "00:00";

  const nowPlaying = document.getElementById("now-playing");
  const nowClock = document.getElementById("now-clock");
  if (nowPlaying && nowClock) {
    if (!display) {
      nowPlaying.textContent = "Start a run to begin today's gauntlet";
      nowClock.textContent = "";
    } else if (isActiveRun(display)) {
      const curId = display.clock.activeGameId ?? display.currentGameId;
      const curGame = games.find((g) => g.id === curId);
      const curItem = curId ? display.games[curId] : undefined;
      nowPlaying.textContent = curGame
        ? `${display.status === "paused" ? "Paused on" : "Playing"} ${curGame.name}`
        : "Switch to any game tile";
      nowClock.textContent = curItem ? duration(curItem.activeMs) : "";
    } else {
      const solved = display.order
        .map((id) => ({ id, item: display.games[id] }))
        .filter((x) => x.item?.result && !x.item.result.preexisting)
        .sort((a, b) => a.item.activeMs - b.item.activeMs);
      const fastest = solved[0];
      const fg = fastest ? games.find((g) => g.id === fastest.id) : undefined;
      nowPlaying.textContent = fg
        ? `Fastest solve: ${fg.name}`
        : "All finished results saved locally";
      nowClock.textContent = fastest ? duration(fastest.item.activeMs) : "";
    }
  }

  if (display) {
    for (const [id, item] of Object.entries(display.games)) {
      const el = document.getElementById(`time-${id}`);
      if (!el) continue;
      el.textContent = item.result?.preexisting
        ? "untimed"
        : item.activeMs > 0 || display.clock.activeGameId === id
          ? duration(item.activeMs)
          : "";
    }
  }
}

export function wireRunControls(getRun: () => Run | null): void {
  onClick("next", () => send({ type: "next" }));
  onClick("pause", () =>
    send({ type: getRun()?.status === "paused" ? "resume" : "pause" }),
  );
  onClick("stop", () => send({ type: "stop" }));
}
