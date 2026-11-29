# Gauntlet Run

**10 daily puzzles. One clock. One 10,000-point score.**

A free **Chrome & Edge** extension that turns Wordle, Globle, and 8 more daily games into one timed run — click **Start run**, play normally, and get automatic board capture plus one-click share cards.

**[Install for Chrome / Edge](#install-chrome--edge)** · **[Download latest ZIP](https://github.com/NotRllyRn/gauntlet-run/releases/latest/download/gauntlet-chrome.zip)**

![Gauntlet Run 16:9 board export card showing all ten daily games, final score, and timings](docs/assets/export-card.png)

## Why play with Gauntlet Run

- **10 daily games, zero tab juggling:** Wordle, Globle, Krillion, Minecraftle, Lewdle, Angle, Costcodle, Guess the Audio, GuessThe.Game, and Poople. Play in any order, shuffle, or pick just your favorites.
- **Auto-saves & opens the next game:** Finish a puzzle and Gauntlet Run records your score, captures the board, and opens the next game automatically.
- **Fair dual timers & 10,000-point score:** Total time tracks the run (pauses excluded); each game's timer counts only while its tab is focused. Up to 1,000 pts per game — fewer guesses earn more points ([scoring rules](docs/scoring.md)).
- **Share with or without spoilers:** Copy a spoiler-free score list for group chats, or copy/download the 16:9 board card above.

*Privacy: Runs and screenshots stay on your device — no account, no telemetry, no uploads (only a once-daily GitHub release check; no game data sent).*

![Gauntlet Run in play, auto-advance transition, and spoiler-free sharing](docs/assets/extension-states.png)

## Install (Chrome / Edge)

> Requires Chrome or Edge 120+. Distributed via GitHub Releases (not yet on the Chrome Web Store) — nothing is installed outside your browser.

![Chrome Extensions page highlighting Developer mode and Load unpacked](docs/assets/install-steps.png)

1. **[Download gauntlet-chrome.zip](https://github.com/NotRllyRn/gauntlet-run/releases/latest/download/gauntlet-chrome.zip)** and **extract** it into a permanent folder you won't delete, such as `Documents/gauntlet-run` *(Windows: right-click → **Extract All…** — don't just open the ZIP)*.
2. Copy-paste `chrome://extensions` *(Edge: `edge://extensions`)* into your address bar and turn on **Developer mode** *(top-right in Chrome; left sidebar in Edge)*.
3. Click **Load unpacked** and select the folder directly **containing `manifest.json`** *(if unzipping created a nested folder, open the inner one)*.
4. Click your toolbar's puzzle-piece icon, pin **Gauntlet Run**, open it, and press **Start run**.

> **Permissions & Chrome banner:** Clicking **Start run** prompts for "all websites" access — click **Allow** (used solely to screenshot finished boards; game scripts run only on the 10 supported sites). If Chrome later shows a *"Disable developer mode extensions"* banner on restart, just dismiss it.

<details>
<summary><strong>Firefox (temporary install — 142+)</strong></summary>

1. **[Download gauntlet-firefox.zip](https://github.com/NotRllyRn/gauntlet-run/releases/latest/download/gauntlet-firefox.zip)** and extract it.
2. Paste `about:debugging#/runtime/this-firefox` into your address bar.
3. Click **Load Temporary Add-on…** and select `manifest.json` inside the extracted folder.
4. Open **Gauntlet Run** from the extensions menu and press **Start run**.

> **Heads up:** Firefox removes unsigned temporary add-ons (and their local data) when Firefox closes. Export your run before closing until a Mozilla-signed build is available.

</details>

## Updating

When **⬆ Update extension** appears in the popup, download the new ZIP, replace the files in your extracted folder, and click **Reload** on `chrome://extensions` — this **keeps all your saved runs**. *(On Firefox, export your runs first, then reload the new `manifest.json`.)*

---

[All releases](https://github.com/NotRllyRn/gauntlet-run/releases) · [Detailed guide](docs/guide.md) · [Scoring rules](docs/scoring.md)
