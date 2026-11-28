// Match each site's native elapsed-time puzzle numbering from its local midnight epoch.
export function nativePuzzleDay(
  now: Date,
  epochYear: number,
  epochMonth: number,
  epochDay: number,
): number {
  return Math.ceil(
    (now.getTime() - new Date(epochYear, epochMonth, epochDay).getTime()) /
      86400000,
  );
}

export function guessTheShare({
  storage,
  day,
  name,
  icon,
  domain,
  ranks,
  member,
  won,
  count,
  feedback,
}: {
  storage: Storage;
  day: number;
  name: string;
  icon: string;
  domain: string;
  ranks: readonly (readonly [number, string])[];
  member: boolean;
  won: boolean;
  count: number;
  feedback: boolean[];
}): string {
  const enabled = (key: string) => storage.getItem(key) !== "false";
  let wins = 0;
  for (let n = 1; n <= day; n++)
    if (storage.getItem(`${n}_gamestate`) === "win") wins++;
  const rank = ranks
    .filter(([n]) => wins >= n)
    .at(-1)![1]
    .replaceAll(" ", "");
  const badge = member ? "🕹️" : "";
  const grid = Array.from({ length: 6 }, (_, i) =>
    i >= count
      ? "⬜"
      : won && i === count - 1
        ? "🟩"
        : enabled("franchiseToggle") && feedback[i]
          ? "🟨"
          : "🟥",
  ).join(" ");
  const url = enabled("linkToPuzzleToggle")
    ? `https://${domain}/p/${day}`
    : domain;
  return `#${name} #${day}\n\n${icon} ${grid}\n\n${enabled("rankToggle") ? `${badge}#${rank}${badge}\n` : ""}${enabled("shareLinkToggle") ? url : ""}`.trimEnd();
}
