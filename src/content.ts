import { api } from "./browser/api";
import { gameForURL } from "./games";
import {
  captureActive,
  prepareCapture,
  restoreCapture,
  captureSlice,
  capturePosition,
} from "./capture";
import { errorMessage, localDay } from "./utils";

interface CompleteBannerMessage {
  type: "runCompleteBanner";
  scoreLabel: string;
  totalTime: string;
  completedCount: number;
  totalCount: number;
}

const BANNER_HOST_ID = "gauntlet-run-complete-banner";
function showRunCompleteBanner(info: CompleteBannerMessage): void {
  document.getElementById(BANNER_HOST_ID)?.remove();
  const host = document.createElement("div");
  host.id = BANNER_HOST_ID;
  host.style.cssText =
    "all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;";
  if (captureActive) host.style.display = "none";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `
    .card {
      font-family: system-ui, -apple-system, sans-serif;
      background: #14191f;
      color: #f2f4f0;
      border: 1px solid #303b46;
      border-radius: 12px;
      padding: 14px 16px;
      width: 296px;
      box-shadow: 0 12px 32px rgba(0,0,0,0.45);
      display: grid;
      gap: 8px;
    }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .tag { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #b7e383; }
    .close { background: none; border: none; color: #96a7ae; cursor: pointer; font-size: 16px; line-height: 1; padding: 2px 4px; }
    .meta { font-size: 14px; font-weight: 600; }
    .sub { font-size: 12px; color: #b8c5c9; }
    .actions { display: flex; gap: 8px; margin-top: 4px; }
    .btn {
      flex: 1; border: none; border-radius: 8px; padding: 8px 12px;
      font: 600 13px/1.2 system-ui, sans-serif; cursor: pointer;
      background: #c4ef93; color: #14220c;
    }
    .btn.secondary { background: #243340; color: #e4ede9; flex: 0 0 auto; }
  `;
  const card = document.createElement("div");
  card.className = "card";
  const top = document.createElement("div");
  top.className = "top";
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = `Gauntlet Run Complete · ${info.completedCount}/${info.totalCount}`;
  const close = document.createElement("button");
  close.className = "close";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "×";
  close.onclick = () => host.remove();
  top.append(tag, close);

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = info.scoreLabel || "All games completed";
  const sub = document.createElement("div");
  sub.className = "sub";
  sub.textContent = `Total time: ${info.totalTime}`;

  const actions = document.createElement("div");
  actions.className = "actions";
  const openBtn = document.createElement("button");
  openBtn.className = "btn";
  openBtn.textContent = "Open results";
  openBtn.onclick = () => {
    void api.runtime.sendMessage({ type: "openDashboard" });
    host.remove();
  };
  const dismissBtn = document.createElement("button");
  dismissBtn.className = "btn secondary";
  dismissBtn.textContent = "Close";
  dismissBtn.onclick = () => host.remove();
  actions.append(openBtn, dismissBtn);

  card.append(top, meta, sub, actions);
  shadow.append(style, card);
  document.documentElement.appendChild(host);
}

{
  const pageLoadedAt = new Date();
  const pageLoadedDay = localDay(pageLoadedAt);
  let busy = false;
  let pollDelay = 1000;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  api.runtime.onMessage.addListener(
    (
      message: { type?: string; offsetY?: number } | CompleteBannerMessage,
      _sender,
      respond,
    ) => {
      const game = gameForURL(location.href);
      if (message.type === "ping") {
        respond({ ok: true });
        return;
      }
      if (message.type === "runCompleteBanner") {
        showRunCompleteBanner(message as CompleteBannerMessage);
        respond({ ok: true });
        return;
      }
      if (message.type === "prepareCapture" && game) {
        prepareCapture(game.adapter).then(
          (rect) => respond({ rect }),
          (error) => respond({ error: errorMessage(error) }),
        );
        return true;
      }
      if (
        message.type === "captureSlice" ||
        message.type === "capturePosition"
      ) {
        Promise.resolve()
          .then(() =>
            message.type === "captureSlice"
              ? captureSlice((message as { offsetY?: number }).offsetY)
              : capturePosition(),
          )
          .then(
            (rect) => respond({ rect }),
            (error) => respond({ error: errorMessage(error) }),
          );
        return true;
      }
      if (message.type === "restoreCapture") {
        restoreCapture();
        respond({ ok: true });
      }
    },
  );
  async function inspect(): Promise<void> {
    const game = gameForURL(location.href);
    if (!game || busy || captureActive || document.hidden) return;
    busy = true;
    try {
      const now = new Date();
      const stale = Boolean(game.adapter.isStale?.(pageLoadedAt, now));
      const snapshot = stale
        ? null
        : game.adapter.read(document, localStorage, now);
      const response = await api.runtime.sendMessage(
        snapshot
          ? {
              type: "observation",
              snapshot: { ...snapshot, loadedDay: pageLoadedDay },
            }
          : { type: "heartbeat", loadedDay: pageLoadedDay, stale },
      );
      if (response?.status === "running" || response?.capturePending)
        pollDelay = 1000;
      else if (
        ["idle", "complete", "stopped", "paused"].includes(response?.status)
      )
        pollDelay = 5000;
    } catch {
      /* A reload invalidates the old content context. */
    } finally {
      busy = false;
    }
  }
  // Visible-page heartbeat supplies a short, renewable game-time lease.
  async function poll(): Promise<void> {
    clearTimeout(pollTimer);
    await inspect();
    clearTimeout(pollTimer);
    if (!document.hidden) pollTimer = setTimeout(poll, pollDelay);
  }
  document.addEventListener("visibilitychange", () => {
    clearTimeout(pollTimer);
    if (!document.hidden) {
      pollDelay = 1000;
      void poll();
    }
  });
  void poll();
}
