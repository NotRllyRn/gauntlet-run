try {
  const saved = localStorage.getItem("gauntletUiStyle");
  if (saved === "swiss" || saved === "keycap")
    document.documentElement.dataset.theme = saved;
} catch {
  /* Ignore storage restrictions before DOM load. */
}
