import { api } from "../browser/api";
import { games } from "../games";
import type { CompletionAction, Settings, UiStyle } from "../types";
import { errorMessage } from "../utils";
import { checkForUpdatesNow } from "./update-notice";

export function normalizeSettings(raw?: Settings): Required<Settings> {
  const catalogIds = games.map((g) => g.id);
  const rank = (id: string) => {
    const idx = raw?.order?.indexOf(id) ?? -1;
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
  };
  const order = [...catalogIds].sort((a, b) => rank(a) - rank(b));
  const selected = Array.isArray(raw?.selected)
    ? raw.selected.filter((id) => order.includes(id))
    : [...order];
  const onComplete: CompletionAction =
    raw?.onComplete === "dashboard" ||
    raw?.onComplete === "banner" ||
    raw?.onComplete === "none"
      ? raw.onComplete
      : "popup";
  const uiStyle: UiStyle = raw?.uiStyle === "swiss" ? "swiss" : "keycap";
  return {
    order,
    selected,
    random: Boolean(raw?.random),
    onComplete,
    uiStyle,
  };
}

export function applyUiStyle(style: UiStyle): void {
  document.documentElement.dataset.theme = style;
  try {
    localStorage.setItem("gauntletUiStyle", style);
  } catch {
    /* Ignore storage restrictions. */
  }
}

export function mountSettingsPanel(
  root: HTMLElement,
  onStatus: (msg: string, isError?: boolean) => void,
): { sync: (raw?: Settings) => void; current: () => Required<Settings> } {
  let state = normalizeSettings();

  async function save(): Promise<void> {
    try {
      await api.storage.local.set({ settings: state });
      onStatus("Settings saved");
    } catch (err) {
      onStatus(`Could not save settings: ${errorMessage(err)}`, true);
    }
  }

  function render(preserveFocusKey?: string): void {
    applyUiStyle(state.uiStyle);
    const prevScroll =
      root.querySelector<HTMLElement>(".lineup-list")?.scrollTop ?? 0;
    const focusKey =
      preserveFocusKey ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.focusKey
        : undefined);

    root.replaceChildren();

    // 1. Menu Style Switcher (Keycap Deck default vs Swiss Stamp Grid)
    const themeCard = document.createElement("div");
    themeCard.className = "setting-card";
    const themeTitle = document.createElement("h3");
    themeTitle.textContent = "Menu style";
    const picker = document.createElement("div");
    picker.className = "style-picker";
    for (const [id, title, desc] of [
      ["keycap", "Keycap Deck", "Dark LCD + 5×2 tactile keys"],
      ["swiss", "Swiss Stamp Grid", "Crisp light 2×5 stamp cards"],
    ] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.focusKey = `style-${id}`;
      btn.className = `style-opt${state.uiStyle === id ? " active" : ""}`;
      btn.setAttribute("aria-pressed", String(state.uiStyle === id));
      const strong = document.createElement("strong");
      strong.textContent = title;
      const span = document.createElement("span");
      span.textContent = desc;
      btn.append(strong, span);
      btn.onclick = () => {
        state = { ...state, uiStyle: id };
        render(`style-${id}`);
        void save();
      };
      picker.append(btn);
    }
    themeCard.append(themeTitle, picker);

    // 2. Daily Lineup
    const lineupCard = document.createElement("div");
    lineupCard.className = "setting-card";
    const lineupHeader = document.createElement("div");
    lineupHeader.className = "setting-card-head";
    const lineupTitle = document.createElement("h3");
    lineupTitle.textContent = `Daily lineup (${state.selected.length}/${state.order.length})`;
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.dataset.focusKey = "lineup-reset";
    resetBtn.className = "lnk";
    resetBtn.textContent = "Reset";
    resetBtn.onclick = () => {
      state = {
        ...state,
        order: games.map((g) => g.id),
        selected: games.map((g) => g.id),
      };
      render("lineup-reset");
      void save();
    };
    lineupHeader.append(lineupTitle, resetBtn);

    const list = document.createElement("div");
    list.className = "lineup-list";
    const selectedSet = new Set(state.selected);
    state.order.forEach((id, i) => {
      const game = games.find((g) => g.id === id);
      if (!game) return;
      const row = document.createElement("div");
      row.className = "lineup-row";
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.focusKey = `chk-${id}`;
      input.checked = selectedSet.has(id);
      input.onchange = () => {
        if (!input.checked && state.selected.length <= 1) {
          input.checked = true;
          onStatus("Keep at least one game selected.", true);
          return;
        }
        const next = new Set(state.selected);
        input.checked ? next.add(id) : next.delete(id);
        state = { ...state, selected: [...next] };
        render(`chk-${id}`);
        void save();
      };
      label.append(input, game.name);
      row.append(label);
      for (const [arrow, delta, dir] of [
        ["↑", -1, "up"],
        ["↓", 1, "down"],
      ] as const) {
        const moveBtn = document.createElement("button");
        moveBtn.type = "button";
        moveBtn.dataset.focusKey = `mv-${id}-${dir}`;
        moveBtn.className = "ord-btn";
        moveBtn.textContent = arrow;
        moveBtn.disabled = i + delta < 0 || i + delta >= state.order.length;
        moveBtn.setAttribute("aria-label", `Move ${game.name} ${dir}`);
        moveBtn.onclick = () => {
          const nextOrder = [...state.order];
          [nextOrder[i], nextOrder[i + delta]] = [
            nextOrder[i + delta],
            nextOrder[i],
          ];
          state = { ...state, order: nextOrder };
          const targetIdx = i + delta;
          const keepKey =
            (dir === "up" && targetIdx === 0) ||
            (dir === "down" && targetIdx === nextOrder.length - 1)
              ? `chk-${id}`
              : `mv-${id}-${dir}`;
          render(keepKey);
          void save();
        };
        row.append(moveBtn);
      }
      list.append(row);
    });

    const shuffleLabel = document.createElement("label");
    shuffleLabel.className = "check-row";
    const shuffleBox = document.createElement("input");
    shuffleBox.type = "checkbox";
    shuffleBox.dataset.focusKey = "shuffle";
    shuffleBox.checked = state.random;
    shuffleBox.onchange = () => {
      state = { ...state, random: shuffleBox.checked };
      void save();
    };
    shuffleLabel.append(shuffleBox, "Shuffle game order on run start");
    lineupCard.append(lineupHeader, list, shuffleLabel);

    // 3. Completion behavior
    const finCard = document.createElement("div");
    finCard.className = "setting-card";
    const finTitle = document.createElement("h3");
    finTitle.textContent = "When final game finishes";
    const finSelect = document.createElement("select");
    finSelect.className = "select-box";
    finSelect.dataset.focusKey = "on-complete";
    finSelect.setAttribute("aria-label", "When final game finishes");
    for (const [val, text] of [
      ["popup", "Auto-open popup (with banner fallback)"],
      ["dashboard", "Open dashboard tab"],
      ["banner", "Show in-page completion banner"],
      ["none", "Toolbar badge only"],
    ] as const) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = text;
      finSelect.append(opt);
    }
    finSelect.value = state.onComplete;
    finSelect.onchange = () => {
      state = {
        ...state,
        onComplete: finSelect.value as CompletionAction,
      };
      void save();
    };
    finCard.append(finTitle, finSelect);

    // 4. GitHub Updates
    const updCard = document.createElement("div");
    updCard.className = "setting-card";
    const updRow = document.createElement("div");
    updRow.className = "setting-card-head";
    const ver = document.createElement("p");
    ver.className = "version-note";
    ver.textContent = `Installed: v${api.runtime.getManifest().version}`;
    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.dataset.focusKey = "check-updates";
    checkBtn.className = "btn sm";
    checkBtn.textContent = "Check for updates";
    checkBtn.onclick = async () => {
      checkBtn.disabled = true;
      onStatus("Checking GitHub releases…");
      try {
        const res = await checkForUpdatesNow();
        onStatus(
          res.newer
            ? `Update ${res.latestVersion} available!`
            : "You are on the latest release.",
        );
      } catch (err) {
        onStatus(`Update check failed: ${errorMessage(err)}`, true);
      } finally {
        checkBtn.disabled = false;
      }
    };
    updRow.append(ver, checkBtn);
    updCard.append(updRow);

    root.append(themeCard, lineupCard, finCard, updCard);

    // Restore scroll position and keyboard focus seamlessly.
    list.scrollTop = prevScroll;
    if (focusKey) {
      const target = root.querySelector<HTMLElement>(
        `[data-focus-key="${focusKey}"]`,
      );
      target?.focus();
    }
  }

  render();
  return {
    sync(raw?: Settings) {
      state = normalizeSettings(raw);
      render();
    },
    current: () => state,
  };
}
