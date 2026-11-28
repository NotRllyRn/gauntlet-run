import { api } from "./browser/api";
import { captureBoard } from "./browser/screenshot";
import { games, gameForURL } from "./games";
import {
  initializeStorage,
  loadCurrentRun,
  loadSettings,
  saveRun,
  saveImage,
  deleteRun,
} from "./run/storage";
import {
  isActiveRun,
  newRun,
  nextGame,
  observe,
  pause,
  resume,
  setFocus,
  settle,
  stop,
} from "./run/engine";
import { validObservation } from "./run/validation";
import { scoreLabel } from "./scoring";
import { duration, errorMessage, localDay } from "./utils";
import type { Focus, Run, Command } from "./types";

let queue: Promise<unknown> = Promise.resolve();
let initialization: Promise<void> | null = null;
const reloadedTabs = new Map<number, number>();
async function withTimeout<T>(operation: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Game tab did not respond.")),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const result = queue.then(async () => {
    initialization ??= initializeStorage().catch((error) => {
      initialization = null;
      throw error;
    });
    await initialization;
    return fn();
  });
  queue = result.catch(console.error);
  return result;
}
async function syncBadge(run: Run | null): Promise<void> {
  if (!api.action?.setBadgeText) return;
  try {
    if (!run || run.status === "stopped") {
      await api.action.setBadgeText({ text: "" });
      return;
    }
    if (run.status === "complete") {
      await api.action.setBadgeText({ text: "✓" });
      await api.action.setBadgeBackgroundColor?.({ color: "#15803d" });
      return;
    }
    if (run.status === "paused") {
      await api.action.setBadgeText({ text: "||" });
      await api.action.setBadgeBackgroundColor?.({ color: "#d97706" });
      return;
    }
    const done = run.order.filter((id) =>
      Boolean(run.games[id]?.result),
    ).length;
    await api.action.setBadgeText({ text: `${done}/${run.order.length}` });
    await api.action.setBadgeBackgroundColor?.({ color: "#1d5bd6" });
  } catch {
    // Badge APIs may be unavailable in restricted contexts.
  }
}
async function focusedTab(): Promise<chrome.tabs.Tab | undefined> {
  const windows = await api.windows.getAll({ windowTypes: ["normal"] });
  const focused = windows.find((w) => w.focused);
  return focused?.id === undefined
    ? undefined
    : (await api.tabs.query({ active: true, windowId: focused.id }))[0];
}
function focusFor(tab: chrome.tabs.Tab | undefined, run: Run): Focus | null {
  const game = gameForURL(tab?.url);
  return game && run.games[game.id] && tab?.id !== undefined
    ? { gameId: game.id, tabId: tab.id }
    : null;
}
async function openOrFocusDashboard(): Promise<void> {
  const url = api.runtime.getURL("dashboard.html");
  const existing = (await api.tabs.query({})).find(
    (tab) => tab.id !== undefined && tab.url?.startsWith(url),
  );
  if (existing?.id !== undefined) {
    try {
      await api.tabs.update(existing.id, { active: true });
      await api.windows.update(existing.windowId, { focused: true });
      return;
    } catch {
      // Tab may have closed between discovery and activation.
    }
  }
  await api.tabs.create({ url, active: true });
}
async function sendCompletionBanner(
  run: Run,
  tabId: number | undefined,
): Promise<boolean> {
  if (tabId === undefined) return false;
  try {
    const response = await withTimeout(
      api.tabs.sendMessage(tabId, {
        type: "runCompleteBanner",
        scoreLabel: scoreLabel(run),
        totalTime: duration(run.clock.totalMs),
        completedCount: run.order.filter((id) => Boolean(run.games[id]?.result))
          .length,
        totalCount: run.order.length,
      }),
      1500,
    );
    return response?.ok === true;
  } catch {
    return false;
  }
}
async function openPopupSafe(): Promise<boolean> {
  if (typeof api.action?.openPopup !== "function") return false;
  try {
    await api.action.openPopup();
    return true;
  } catch {
    return false;
  }
}
async function notifyRunComplete(
  run: Run,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  if (run.status !== "complete" || run.completionNotified) return;
  const action = (await loadSettings())?.onComplete ?? "popup";
  if (action === "dashboard") {
    await openOrFocusDashboard();
  } else if (action === "banner") {
    if (!(await sendCompletionBanner(run, tab?.id)))
      await openOrFocusDashboard();
  } else if (action !== "none") {
    // Default "popup": fall back when the browser requires a user gesture.
    if (!(await openPopupSafe()) && !(await sendCompletionBanner(run, tab?.id)))
      await openOrFocusDashboard();
  }
  run.completionNotified = true;
  run.transition = null;
  await saveRun(run);
}
async function openGame(run: Run, id: string): Promise<void> {
  const game = games.find((g) => g.id === id);
  if (!game || !run.games[id])
    throw new Error("This game is not selected for this run.");
  settle(run, Date.now());
  run.currentGameId = id;
  run.transition = null;
  await saveRun(run);
  // Discover live tabs rather than persisting IDs that become stale after restart.
  const item = run.games[id];
  const existing = !item.result
    ? (await api.tabs.query({}))
        .filter((tab) => tab.id !== undefined && gameForURL(tab.url)?.id === id)
        .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
    : undefined;
  if (existing?.id !== undefined) {
    try {
      await api.tabs.update(existing.id, { active: true });
      await api.windows.update(existing.windowId, { focused: true });
      try {
        const response = await withTimeout(
          api.tabs.sendMessage(existing.id, { type: "ping" }),
          1500,
        );
        if (!response?.ok) throw new Error("Content script unavailable.");
      } catch {
        await api.tabs.reload(existing.id);
      }
      return;
    } catch {
      // The tab may have closed between discovery and activation.
    }
  }
  await api.tabs.create({ url: game.url, active: true });
}
type CaptureOutcome = "saved" | "pending" | "failed" | "skipped";
async function captureResult(
  run: Run,
  gameId: string,
  tab: chrome.tabs.Tab,
): Promise<CaptureOutcome> {
  const item = run.games[gameId];
  if (!item.result || item.screenshotKey || run.status === "paused")
    return "skipped";
  if (item.captureAttempts >= 3) return "failed";
  if (Date.now() - item.result.completedAt < 3500) return "pending";
  const focused = await focusedTab();
  if (focused?.id !== tab.id || gameForURL(focused?.url)?.id !== gameId)
    return "pending";
  item.captureAttempts++;
  await saveRun(run);
  try {
    const image = await captureBoard(tab);
    item.error = null;
    await saveImage(run, gameId, image);
    return "saved";
  } catch (error) {
    item.error = `Screenshot pending: ${errorMessage(error)} Return to this game and retry.`;
    await saveRun(run);
    return item.captureAttempts >= 3 ? "failed" : "pending";
  }
}
async function maybeNotifyPendingCompletion(
  run: Run | null,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  if (!run || run.status !== "complete" || run.completionNotified) return;
  const focusedGame = gameForURL(tab?.url);
  // Defer focus-changing completion UI while the user is on an unrelated site.
  if (!focusedGame || !run.games[focusedGame.id]) return;
  const newestCompletedAt = Math.max(
    0,
    ...Object.values(run.games).map((g) => g.result?.completedAt ?? 0),
  );
  const awaitingFocusedCapture = Boolean(
    run.games[focusedGame.id]?.result &&
      !run.games[focusedGame.id].screenshotKey &&
      run.games[focusedGame.id].captureAttempts < 3 &&
      Date.now() - newestCompletedAt < 4500,
  );
  if (!awaitingFocusedCapture) await notifyRunComplete(run, tab);
}
async function scheduleCompletionFallback(): Promise<void> {
  try {
    await api.alarms.create("completeNotify", { when: Date.now() + 5000 });
  } catch {
    // Alarm creation may be unavailable in restricted contexts.
  }
}
async function scheduleTransitionFallback(): Promise<void> {
  try {
    await api.alarms.create("transitionAdvance", { when: Date.now() + 5000 });
  } catch {
    // Alarm creation may be unavailable in restricted contexts.
  }
}
async function finishPendingTransition(run: Run): Promise<void> {
  const transition = run.transition;
  if (!transition || run.status !== "running") return;
  const focused = await focusedTab();
  const focusedGame = gameForURL(focused?.url);
  // Require the completed game tab to remain focused before auto-advancing.
  if (focusedGame?.id !== transition.completedGameId) {
    run.transition = null;
    await saveRun(run);
    return;
  }
  const completed = run.games[transition.completedGameId];
  run.transition = null;
  if (completed) completed.advanced = true;
  await saveRun(run);
  const next = run.games[transition.nextGameId]?.result
    ? nextGame(run)
    : transition.nextGameId;
  if (next) await openGame(run, next);
}
async function updateFocus(renew = true): Promise<void> {
  const run = await loadCurrentRun();
  if (!run) return;
  const tab = await focusedTab();
  if (run.status === "complete" && !run.completionNotified) {
    await maybeNotifyPendingCompletion(run, tab);
    return;
  }
  if (run.status !== "running") return;
  const focusedGame = gameForURL(tab?.url);
  if (
    run.transition &&
    focusedGame &&
    focusedGame.id !== run.transition.completedGameId
  )
    run.transition = null;
  setFocus(run, focusFor(tab, run), Date.now(), renew);
  await saveRun(run);
}
async function handleInternal(
  message: Command,
  run: Run | null,
): Promise<unknown> {
  if (message.type === "getRun") {
    await syncBadge(run);
    return { run };
  }
  if (message.type === "openDashboard") {
    await openOrFocusDashboard();
    return { ok: true };
  }
  if (message.type === "deleteRun") {
    if (typeof message.runId !== "string") throw new Error("Invalid run ID.");
    await deleteRun(message.runId);
    await syncBadge(await loadCurrentRun());
    return { ok: true };
  }
  if (message.type === "start") {
    if (isActiveRun(run) && !message.force)
      throw new Error("Resume or end the existing run first.");
    if (
      !Array.isArray(message.ids) ||
      message.ids.some((id) => typeof id !== "string")
    )
      throw new Error("Invalid game selection.");
    const now = Date.now();
    // Validate and construct the replacement before ending an active run.
    const fresh = newRun(message.ids, Boolean(message.random), games, now);
    if (isActiveRun(run)) {
      stop(run!, now);
      await saveRun(run!);
    }
    await saveRun(fresh);
    await syncBadge(fresh);
    await openGame(fresh, fresh.order[0]);
    return { ok: true, run: fresh };
  }
  if (!run) throw new Error("Start a run first.");
  if (message.type === "openGame") await openGame(run, message.gameId);
  if (message.type === "next") {
    const next = nextGame(run);
    if (next) await openGame(run, next);
  }
  if (message.type === "pause") {
    pause(run, Date.now());
    await saveRun(run);
  }
  if (message.type === "resume") {
    const now = Date.now();
    resume(run, now);
    setFocus(run, focusFor(await focusedTab(), run), now);
    if (run.transition) {
      run.transition.startedAt = now;
      await scheduleTransitionFallback();
    }
    await saveRun(run);
  }
  if (message.type === "stop") {
    stop(run, Date.now());
    await saveRun(run);
  }
  if (message.type === "retryCapture") {
    const item = run.games[message.gameId];
    if (!item?.result) throw new Error("This game has no detected result yet.");
    item.captureAttempts = 0;
    item.error = null;
    await saveRun(run);
    await openGame(run, message.gameId);
  }
  await syncBadge(run);
  return { ok: true };
}
async function handle(
  raw: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  if (!raw || typeof raw !== "object" || !("type" in raw)) return;
  const message = raw as Command;
  const internal =
    sender.id === api.runtime.id &&
    Boolean(sender.url?.startsWith(api.runtime.getURL("")));
  const run = await loadCurrentRun();
  if (internal) return handleInternal(message, run);

  if (
    sender.id !== api.runtime.id ||
    sender.frameId !== 0 ||
    sender.tab?.id === undefined
  )
    return;
  if (message.type === "openDashboard") {
    await openOrFocusDashboard();
    return { ok: true };
  }
  const game = gameForURL(sender.url);
  if (!game || !run || !run.games[game.id]) return { status: "idle" };
  const item = run.games[game.id];
  const now = Date.now();
  const loadedDay =
    message.type === "observation"
      ? message.snapshot?.loadedDay
      : message.type === "heartbeat"
        ? message.loadedDay
        : undefined;
  const staleHeartbeat = message.type === "heartbeat" && Boolean(message.stale);
  const runDay = localDay(new Date(run.createdAt));
  if (
    staleHeartbeat ||
    (loadedDay && loadedDay !== runDay && localDay(new Date(now)) === runDay)
  ) {
    // Both observations and empty/stale adapters must recover stale daily pages.
    const lastReload = reloadedTabs.get(sender.tab.id) ?? 0;
    if (now - lastReload > 15_000) {
      reloadedTabs.set(sender.tab.id, now);
      try {
        await api.tabs.reload(sender.tab.id);
      } catch {
        // Tab may have closed.
      }
    }
    return { status: run.status };
  }
  if (run.status === "paused") return { status: run.status };
  const captureFinished = Boolean(
    item.screenshotKey || item.captureAttempts >= 3,
  );
  if (
    (run.status === "stopped" && (!item.result || captureFinished)) ||
    (run.status === "complete" && captureFinished && run.completionNotified)
  )
    return { status: run.status };

  const tab = await focusedTab();
  // Background tabs may supply completion, but never earn focus time or renew another tab's lease.
  if (run.status === "running")
    setFocus(run, focusFor(tab, run), Date.now(), tab?.id === sender.tab.id);

  if (
    message.type === "observation" &&
    validObservation(message.snapshot) &&
    message.snapshot.game === game.id
  ) {
    const hadResult = Boolean(item.result);
    observe(run, message.snapshot, now);
    const isFocusedGameTab =
      tab?.id === sender.tab.id && gameForURL(tab.url)?.id === game.id;
    // Immediately open the popup in "saving result, opening next game" state only when focused on the finished game.
    if (
      isFocusedGameTab &&
      !hadResult &&
      item.result &&
      run.status === "running" &&
      !item.advanced
    ) {
      const next = nextGame(run);
      if (next) {
        run.transition = {
          completedGameId: game.id,
          nextGameId: next,
          startedAt: now,
        };
        await saveRun(run);
        await syncBadge(run);
        await scheduleTransitionFallback();
        await openPopupSafe();
      } else {
        await saveRun(run);
        await syncBadge(run);
      }
    } else if (run.status === "running" || !hadResult) {
      await saveRun(run);
      await syncBadge(run);
    }
    if (
      item.result &&
      message.snapshot.complete &&
      message.snapshot.puzzleId === item.puzzleId
    ) {
      if (tab?.id === sender.tab.id && gameForURL(tab.url)?.id === game.id) {
        const outcome = await captureResult(run, game.id, tab);
        if (outcome !== "pending") {
          if (
            run.status === "running" &&
            !item.advanced &&
            run.transition?.completedGameId === game.id
          ) {
            await finishPendingTransition(run);
          } else if (run.status === "complete") {
            await maybeNotifyPendingCompletion(run, await focusedTab());
          }
        } else if (run.status === "complete" && !run.completionNotified) {
          // Ensure completion still notifies if tab closes or stops observing during capture delay.
          await scheduleCompletionFallback();
        }
      } else if (run.status === "complete" && !run.completionNotified) {
        await maybeNotifyPendingCompletion(run, tab);
        if (!run.completionNotified) await scheduleCompletionFallback();
      }
    }
  } else if (run.status === "running") {
    await saveRun(run);
  }
  const capturePending = Boolean(
    item.result && !item.screenshotKey && item.captureAttempts < 3,
  );
  return { status: run.status, capturePending };
}
api.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  serial(() => handle(message, sender)).then(
    (value) => respond(value ?? { ok: true }),
    (error) => respond({ error: errorMessage(error) }),
  );
  return true;
});
api.tabs.onActivated.addListener(() => {
  void serial(() => updateFocus());
});
api.tabs.onUpdated.addListener((_id, change) => {
  if (change.url || change.status === "complete")
    void serial(() => updateFocus(false));
});
api.tabs.onRemoved.addListener((tabId) => {
  reloadedTabs.delete(tabId);
  void serial(() => updateFocus(false));
});
api.windows.onFocusChanged.addListener(() => {
  void serial(() => updateFocus());
});
api.windows.onRemoved.addListener(() => {
  void serial(async () => {
    if ((await api.windows.getAll({ windowTypes: ["normal"] })).length) {
      await updateFocus(false);
      return;
    }
    const run = await loadCurrentRun();
    if (run && run.status === "running") {
      pause(run, Date.now(), "Browser windows closed. Resume when ready.");
      await saveRun(run);
      await syncBadge(run);
    }
  });
});
// Alarms survive worker suspension. A new browser session recovers paused, unlike a worker restart.
api.alarms.onAlarm.addListener((alarm) => {
  if (
    alarm.name === "checkpoint" ||
    alarm.name === "completeNotify" ||
    alarm.name === "transitionAdvance"
  )
    void serial(async () => {
      const run = await loadCurrentRun();
      if (alarm.name === "transitionAdvance") {
        if (run?.transition && Date.now() - run.transition.startedAt >= 4500)
          await finishPendingTransition(run);
        return;
      }
      if (run?.status === "running" && alarm.name === "checkpoint") {
        settle(run, Date.now());
        if (run.transition && Date.now() - run.transition.startedAt >= 4500)
          await finishPendingTransition(run);
        else await saveRun(run);
      } else if (run?.status === "complete" && !run.completionNotified) {
        await maybeNotifyPendingCompletion(run, await focusedTab());
      } else {
        await syncBadge(run);
      }
    });
});
api.runtime.onStartup.addListener(() => {
  void serial(async () => {
    await syncBadge(await loadCurrentRun());
  });
});
void serial(async () => {
  await api.alarms.create("checkpoint", { periodInMinutes: 0.5 });
  await syncBadge(await loadCurrentRun());
});
