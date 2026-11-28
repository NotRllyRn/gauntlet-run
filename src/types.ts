export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export type Outcome = "won" | "lost" | "completed";
export interface Observation {
  game: string;
  puzzleId: string;
  loadedDay?: string;
  progress: number;
  complete: boolean;
  checkpoint?: Json;
  outcome?: Outcome;
  score?: string;
  guesses?: number;
  shareText?: string;
  shareSource?: string;
  metrics?: Record<string, number>;
  spoiler?: Json;
}
export interface Adapter {
  captureBackground: boolean;
  boardSelector: string;
  resultSelector?: string;
  scrollContainerSelector?: string;
  overlays: string;
  revealSelector?: string;
  isStale?(loadedAt: Date, now: Date): boolean;
  read(document: Document, storage: Storage, now: Date): Observation | null;
}
export interface Game {
  id: string;
  name: string;
  url: string;
  matches: string[];
  aliases?: string[];
  excludedQueryParams?: string[];
  adapter: Adapter;
}
export interface Result {
  outcome: Outcome;
  score: string;
  guesses?: number;
  shareText: string;
  shareSource: string;
  metrics?: Record<string, number>;
  spoiler: Json;
  completedAt: number;
  preexisting: boolean;
}
export interface GameProgress {
  puzzleId: string | null;
  seen: boolean;
  progress: number;
  checkpoint: Json;
  activeMs: number;
  result: Result | null;
  screenshotKey: string | null;
  captureAttempts: number;
  advanced?: boolean;
  error: string | null;
}
export interface RunTransition {
  completedGameId: string;
  nextGameId: string;
  startedAt: number;
}
export interface Run {
  scoring?: import("./scoring").ScoringConfig;
  version: 2;
  id: string;
  createdAt: number;
  updatedAt: number;
  status: "running" | "paused" | "complete" | "stopped";
  pauseReason: string | null;
  completionNotified?: boolean;
  transition?: RunTransition | null;
  order: string[];
  currentGameId: string | null;
  games: Record<string, GameProgress>;
  clock: {
    totalMs: number;
    checkpointAt: number;
    activeGameId: string | null;
    activeTabId: number | null;
    leaseUntil: number;
  };
}
export interface Focus {
  gameId: string;
  tabId: number;
}
export interface CaptureRect {
  offsetY: number;
  totalHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  href: string;
}
export type CompletionAction = "popup" | "dashboard" | "banner" | "none";
export type UiStyle = "keycap" | "swiss";
export type Command =
  | { type: "start"; ids: string[]; random: boolean; force?: boolean }
  | { type: "openGame" | "retryCapture"; gameId: string }
  | { type: "deleteRun"; runId: string }
  | { type: "heartbeat"; loadedDay?: string; stale?: boolean }
  | { type: "ping" }
  | {
      type: "next" | "pause" | "resume" | "stop" | "getRun" | "openDashboard";
    }
  | { type: "observation"; snapshot: Observation };

export interface Settings {
  order: string[];
  selected: string[];
  random: boolean;
  onComplete?: CompletionAction;
  uiStyle?: UiStyle;
}
