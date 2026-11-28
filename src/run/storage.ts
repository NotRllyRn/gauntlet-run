import { api } from "../browser/api";
import type { Run, Result, Json, Settings } from "../types";
import { emptyProgress, isFromPreviousDay, recover } from "./engine";
interface LegacyRun {
  version?: number;
  id: string;
  createdAt: number;
  startedAt: number;
  finishedAt?: number;
  status: string;
  order: string[];
  stage?: {
    game: string;
    progress?: number;
    puzzleId?: string;
    launchedAt: number;
  };
  results: Record<string, Result & { elapsedMs?: number; screenshot?: string }>;
}
async function migrate(old: LegacyRun): Promise<Run> {
  const run: Run = {
    version: 2,
    id: old.id,
    createdAt: old.createdAt,
    updatedAt: Date.now(),
    status:
      old.status === "complete"
        ? "complete"
        : old.status === "stopped"
          ? "stopped"
          : "paused",
    pauseReason:
      "Upgraded run. Earlier timings used wall clock; new game timers start at zero.",
    order: old.order,
    currentGameId: old.stage?.game || old.order[0],
    games: Object.fromEntries(old.order.map((id) => [id, emptyProgress()])),
    clock: {
      totalMs: Math.max(
        0,
        (old.finishedAt || old.stage?.launchedAt || old.startedAt) -
          old.startedAt,
      ),
      checkpointAt: Date.now(),
      activeGameId: null,
      activeTabId: null,
      leaseUntil: 0,
    },
  };
  for (const [id, result] of Object.entries(old.results)) {
    if (!run.games[id]) continue;
    const { screenshot, ...rest } = result;
    run.games[id].result = rest;
    if (screenshot) {
      run.games[id].screenshotKey = imageKey(run.id, id);
      await api.storage.local.set({ [imageKey(run.id, id)]: screenshot });
    }
  }
  if (old.stage && run.games[old.stage.game]) {
    const item = run.games[old.stage.game];
    item.puzzleId = old.stage.puzzleId || null;
    item.progress = old.stage.progress || 0;
    item.seen = Boolean(item.puzzleId);
  }
  return run;
}
export const imageKey = (runId: string, gameId: string): string =>
  `screenshot:${runId}:${gameId}`;
export async function loadRun(): Promise<Run | null> {
  return (
    ((await api.storage.local.get("activeRun")) as { activeRun?: Run })
      .activeRun || null
  );
}
export async function clearActiveRun(): Promise<void> {
  await api.storage.local.remove("activeRun");
}
const MIDNIGHT_GRACE_MS = 60_000;
/**
 * Finished runs stay in activeRun for the rest of the day so sharing is immediate,
 * then clear on the next local day (while remaining preserved in history).
 * Keeps a short grace window across midnight so pending final capture/notification can finish.
 */
export async function loadCurrentRun(now = Date.now()): Promise<Run | null> {
  const run = await loadRun();
  if (
    run &&
    (run.status === "complete" || run.status === "stopped") &&
    isFromPreviousDay(run, now)
  ) {
    // Fixed grace window after completion so pending capture/notification and popup open work across midnight.
    if (run.status === "complete" && now - run.updatedAt < MIDNIGHT_GRACE_MS)
      return run;
    await saveRun(run);
    await clearActiveRun();
    return null;
  }
  return run;
}
export async function loadSettings(): Promise<Settings | undefined> {
  return ((await api.storage.local.get("settings")) as { settings?: Settings })
    .settings;
}
export async function saveRun(run: Run): Promise<void> {
  if (run.status === "complete" || run.status === "stopped") {
    const history: Run[] =
      ((await api.storage.local.get("history")) as { history?: Run[] })
        .history || [];
    await api.storage.local.set({
      activeRun: run,
      history: [run, ...history.filter((r) => r.id !== run.id)],
    });
  } else await api.storage.local.set({ activeRun: run });
}
export async function deleteRun(runId: string): Promise<void> {
  const data = await api.storage.local.get(null);
  const history = (data.history as Run[] | undefined) ?? [];
  await api.storage.local.set({
    history: history.filter((run) => run.id !== runId),
  });
  const keys = Object.keys(data).filter((key) =>
    key.startsWith(`screenshot:${runId}:`),
  );
  if ((data.activeRun as Run | undefined)?.id === runId) keys.push("activeRun");
  if (keys.length) await api.storage.local.remove(keys);
}
export async function initializeStorage(): Promise<void> {
  const data = (await api.storage.local.get(["activeRun", "history"])) as {
    activeRun?: Run | LegacyRun;
    history?: (Run | LegacyRun)[];
  };
  if (
    (data.activeRun && data.activeRun.version !== 2) ||
    data.history?.some((run) => run.version !== 2)
  ) {
    // Preserve the original records, including old timing values, before conversion.
    await api.storage.local.set({ legacyV1Backup: data });
    const history = await Promise.all(
      (data.history || []).map((run) =>
        run.version === 2 ? (run as Run) : migrate(run as LegacyRun),
      ),
    );
    const updates: { activeRun?: Run; history: Run[] } = { history };
    if (data.activeRun && data.activeRun.version !== 2)
      updates.activeRun = await migrate(data.activeRun as LegacyRun);
    await api.storage.local.set(updates);
  }
  const { sessionReady } = await api.storage.session.get("sessionReady");
  if (!sessionReady) {
    const run = await loadRun();
    if (run?.status === "running") {
      recover(run);
      await saveRun(run);
    }
    await api.storage.session.set({ sessionReady: true });
  }
}
export async function saveImage(
  run: Run,
  gameId: string,
  screenshot: string,
): Promise<void> {
  const key = imageKey(run.id, gameId);
  await api.storage.local.set({ [key]: screenshot });
  run.games[gameId].screenshotKey = key;
  await saveRun(run);
}
export async function imagesFor(run: Run): Promise<Record<string, string>> {
  const keys = Object.values(run.games).flatMap((g) =>
    g.screenshotKey ? [g.screenshotKey] : [],
  );
  return keys.length
    ? ((await api.storage.local.get(keys)) as Record<string, string>)
    : {};
}
export async function exportRun(run: Run): Promise<Json> {
  return { ...run, screenshots: await imagesFor(run) } as unknown as Json;
}
