import { scoreRun, points } from "../scoring";
import { api } from "../browser/api";
import type { Command, Run, Settings } from "../types";
import { games } from "../games";
import { isActiveRun, projected } from "../run/engine";
import { duration, errorMessage } from "../utils";

const SVG_NS = "http://www.w3.org/2000/svg";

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
  cls = "btn btn-sec sm",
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

type SegState = "ok" | "miss" | "act" | "idle";

function arcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startDeg));
  const y1 = cy + r * Math.sin(rad(startDeg));
  const x2 = cx + r * Math.cos(rad(endDeg));
  const y2 = cy + r * Math.sin(rad(endDeg));
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function renderProgressRing(states: SegState[], doneCount: number): void {
  const svg = document.getElementById("progress-ring-svg");
  const ringWrap = document.getElementById("progress-ring");
  const doneEl = document.getElementById("ring-done");
  const totalEl = document.getElementById("ring-total");
  const n = Math.max(1, states.length);

  if (doneEl) doneEl.textContent = String(doneCount);
  if (totalEl) totalEl.textContent = `/${n}`;

  if (ringWrap) {
    const ok = states.filter((s) => s === "ok").length;
    const miss = states.filter((s) => s === "miss").length;
    const act = states.filter((s) => s === "act").length;
    const idle = states.length - ok - miss - act;
    ringWrap.setAttribute(
      "aria-label",
      `${doneCount} of ${n} games done: ${ok} solved, ${miss} missed, ${act} playing, ${idle} not started`,
    );
  }

  if (!svg) return;
  svg.replaceChildren();
  const step = 360 / n;
  const gap = n === 1 ? 0 : Math.min(4.5, step * 0.2);

  states.forEach((st, i) => {
    const start = i * step + gap / 2;
    const end = (i + 1) * step - gap / 2;
    const d =
      n === 1 ? arcPath(30, 30, 25, 0, 359.9) : arcPath(30, 30, 25, start, end);

    const makePath = (cls: string, withPathLen = false) => {
      const p = document.createElementNS(SVG_NS, "path");
      p.setAttribute("class", `seg ${cls}`);
      p.setAttribute("d", d);
      if (withPathLen) p.setAttribute("pathLength", "1");
      return p;
    };

    if (st === "act") {
      svg.append(makePath("seg-idle"), makePath("seg-act", true));
    } else {
      svg.append(makePath(`seg-${st}`));
    }
  });
}

function makeBadgeSvg(kind: "ok" | "miss"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "10");
  svg.setAttribute("height", "10");
  svg.setAttribute("viewBox", "0 0 10 10");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    kind === "ok"
      ? "M2.2 5.3l1.9 1.9 3.8-4.2"
      : "M3.2 3.2l3.6 3.6M6.8 3.2l-3.6 3.6",
  );
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", kind === "ok" ? "1.8" : "1.7");
  path.setAttribute("stroke-linecap", "round");
  if (kind === "ok") path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

export function renderRun(run: Run | null): void {
  const active = isActiveRun(run);
  const finished = Boolean(
    run && (run.status === "complete" || run.status === "stopped"),
  );
  const scores = run ? scoreRun(run) : null;
  const order = run ? run.order : games.map((g) => g.id);
  const doneCount = run
    ? order.filter((id) => Boolean(run.games[id]?.result)).length
    : 0;

  const statusWrap = document.getElementById("status");
  if (statusWrap) {
    statusWrap.classList.toggle("is-paused", run?.status === "paused");
    statusWrap.classList.toggle(
      "is-ended",
      !run || run.status === "stopped" || run.status === "complete",
    );
  }

  const titleEl = document.getElementById("run-title");
  if (titleEl) {
    titleEl.textContent = !run
      ? "Ready"
      : run.status === "running"
        ? "Running"
        : run.status === "paused"
          ? "Paused"
          : run.status === "complete"
            ? "Complete"
            : "Ended";
  }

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

  const segStates: SegState[] = [];
  const list = document.getElementById("game-list");
  if (list) {
    const prevFocusKey =
      document.activeElement && list.contains(document.activeElement)
        ? (document.activeElement.getAttribute("data-tile-focus") ?? undefined)
        : undefined;
    list.replaceChildren();

    order.forEach((id) => {
      const game = games.find((g) => g.id === id);
      if (!game) return;
      const item = run?.games[id];
      const isCurrent = Boolean(
        active && (run?.clock.activeGameId === id || run?.currentGameId === id),
      );
      const state: SegState = item?.result
        ? item.result.outcome === "lost"
          ? "miss"
          : "ok"
        : isCurrent
          ? "act"
          : "idle";
      segStates.push(state);

      const wrap = document.createElement("div");
      wrap.className = "card-wrap";

      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = `card card-${state}`;
      tile.dataset.tileFocus = `tile-${id}`;
      tile.disabled = !run;
      if (state === "act") tile.setAttribute("aria-current", "true");

      const statusWord =
        state === "ok"
          ? "solved"
          : state === "miss"
            ? "missed"
            : state === "act"
              ? "playing"
              : "not started";
      const gs = scores?.games[id];
      const ptsNum = item?.result && gs?.score ? points(gs.points) : "";
      const timeLabel = item?.result?.preexisting
        ? "untimed"
        : item?.activeMs || state === "act"
          ? duration(item?.activeMs ?? 0)
          : "—";
      const missingShot = Boolean(item?.result && !item.screenshotKey);
      tile.setAttribute(
        "aria-label",
        `${game.name}, ${statusWord}${ptsNum ? `, ${ptsNum} points` : ""}${timeLabel !== "—" ? `, ${timeLabel}` : ""}${missingShot ? ", screenshot pending" : ""}`,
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

      const st = document.createElement("span");
      st.className = `st st-${state}`;
      st.setAttribute("aria-hidden", "true");
      if (state === "ok" || state === "miss") {
        st.append(makeBadgeSvg(state));
      } else {
        st.append(document.createElement("i"));
      }

      const body = document.createElement("span");
      body.className = "cbody";
      const nm = document.createElement("span");
      nm.className = "cname";
      nm.textContent = shortName(game.name);

      const meta = document.createElement("span");
      meta.className = "cmeta";
      if (state === "ok" || state === "miss") {
        const b = document.createElement("b");
        b.textContent = ptsNum || (state === "miss" ? "0" : "—");
        const sep = document.createElement("span");
        sep.className = "sep";
        sep.textContent = "·";
        meta.append(b, sep, state === "miss" ? "Missed" : "Solved");
      } else if (state === "act") {
        meta.textContent =
          item?.progress && item.progress > 0
            ? `Playing · ${item.progress}g`
            : "Playing";
      } else if (item?.progress && item.progress > 0) {
        meta.textContent = `${item.progress} guesses`;
      } else {
        meta.textContent = "Not started";
      }
      body.append(nm, meta);

      const tm = document.createElement("span");
      tm.id = `time-${id}`;
      tm.className = "ctime";
      tm.textContent = timeLabel;

      tile.append(st, body, tm);
      wrap.append(tile);

      if (missingShot) {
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
  } else {
    order.forEach((id) => {
      const item = run?.games[id];
      const isCurrent = Boolean(
        active && (run?.clock.activeGameId === id || run?.currentGameId === id),
      );
      segStates.push(
        item?.result
          ? item.result.outcome === "lost"
            ? "miss"
            : "ok"
          : isCurrent
            ? "act"
            : "idle",
      );
    });
  }

  renderProgressRing(segStates, doneCount);
  renderTimers(run);
}

export function renderTimers(run: Run | null): void {
  const display = run ? projected(run, Date.now()) : null;
  const elapsedEl = document.getElementById("elapsed");
  if (elapsedEl)
    elapsedEl.textContent = display ? duration(display.clock.totalMs) : "00:00";

  const strip = document.getElementById("active-strip");
  const nowLabel = document.getElementById("now-label");
  const nowPlaying = document.getElementById("now-playing");
  const nowClock = document.getElementById("now-clock");
  const openBtn = document.getElementById(
    "open-active",
  ) as HTMLButtonElement | null;

  if (nowPlaying && nowClock) {
    if (!display) {
      strip?.classList.add("is-muted");
      if (nowLabel) nowLabel.textContent = "Ready to play";
      nowPlaying.textContent = `${games.length} daily games`;
      nowClock.textContent = "";
      if (openBtn) openBtn.hidden = true;
    } else if (isActiveRun(display)) {
      strip?.classList.remove("is-muted");
      const curId = display.clock.activeGameId ?? display.currentGameId;
      const curGame = games.find((g) => g.id === curId);
      const curItem = curId ? display.games[curId] : undefined;
      if (nowLabel)
        nowLabel.textContent =
          display.status === "paused" ? "Paused" : "Now playing";
      nowPlaying.textContent = curGame ? curGame.name : "Pick any game";
      nowClock.textContent = curItem ? duration(curItem.activeMs) : "";
      if (openBtn) openBtn.hidden = !curGame;
    } else {
      strip?.classList.add("is-muted");
      const solved = display.order
        .map((id) => ({ id, item: display.games[id] }))
        .filter((x) => x.item?.result && !x.item.result.preexisting)
        .sort((a, b) => a.item.activeMs - b.item.activeMs);
      const fastest = solved[0];
      const fg = fastest ? games.find((g) => g.id === fastest.id) : undefined;
      if (nowLabel)
        nowLabel.textContent =
          display.status === "complete" ? "Run complete" : "Run ended";
      nowPlaying.textContent = fg ? `Fastest: ${fg.name}` : "Results saved";
      nowClock.textContent = fastest ? duration(fastest.item.activeMs) : "";
      if (openBtn) openBtn.hidden = true;
    }
  }

  if (display) {
    const active = isActiveRun(display);
    for (const [id, item] of Object.entries(display.games)) {
      const el = document.getElementById(`time-${id}`);
      if (!el) continue;
      const isCur =
        active &&
        (display.clock.activeGameId === id || display.currentGameId === id);
      el.textContent = item.result?.preexisting
        ? "untimed"
        : item.activeMs > 0 || isCur
          ? duration(item.activeMs)
          : "—";
    }
  }
}

export function wireRunControls(getRun: () => Run | null): void {
  onClick("next", () => send({ type: "next" }));
  onClick("pause", () =>
    send({ type: getRun()?.status === "paused" ? "resume" : "pause" }),
  );
  onClick("stop", () => send({ type: "stop" }));
  onClick("open-active", () => {
    const current = getRun();
    const curId = current?.clock.activeGameId ?? current?.currentGameId;
    if (curId) return send({ type: "openGame", gameId: curId });
  });
}
