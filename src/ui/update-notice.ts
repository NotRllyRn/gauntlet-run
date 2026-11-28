import { api } from "../browser/api";
import {
  checkRelease,
  isNewerRelease,
  releaseDownloadURL,
  releasesURL,
  type ReleaseUpdate,
} from "../updates";

const isFirefox =
  typeof navigator !== "undefined" && /\bFirefox\//i.test(navigator.userAgent);

export function renderUpdateNotice(
  link: HTMLAnchorElement,
  latest: string | null,
  installed: string,
): void {
  const newer = isNewerRelease(latest, installed);
  const banner =
    typeof document !== "undefined"
      ? document.getElementById("update-banner")
      : null;
  const text =
    typeof document !== "undefined"
      ? document.getElementById("update-text")
      : null;
  const downloadLink =
    typeof document !== "undefined"
      ? (document.getElementById("update-download") as HTMLAnchorElement | null)
      : null;

  if (banner) banner.hidden = !newer;
  link.href = releasesURL;
  link.hidden = !newer;
  link.textContent = "⬆ Update extension";
  const cleanVer = latest ? latest.replace(/^v/, "") : "";
  link.title = cleanVer ? `Version ${cleanVer} is available` : "";

  if (text && cleanVer) text.textContent = `v${cleanVer} available`;
  if (downloadLink) {
    downloadLink.hidden = !newer;
    downloadLink.href = releaseDownloadURL(isFirefox);
    downloadLink.textContent = cleanVer
      ? `Download v${cleanVer} ZIP`
      : "Download ZIP";
    downloadLink.title = `Download ${isFirefox ? "Firefox" : "Chrome"} extension ZIP`;
  }
}

export async function showUpdateNotice(): Promise<void> {
  const link = document.getElementById("update-link") as HTMLAnchorElement | null;
  if (!link) return;
  const installed = api.runtime.getManifest().version;
  try {
    const { releaseUpdate } = (await api.storage.local.get(
      "releaseUpdate",
    )) as { releaseUpdate?: ReleaseUpdate };
    renderUpdateNotice(link, releaseUpdate?.latestVersion ?? null, installed);
    const latest = await checkRelease(releaseUpdate);
    renderUpdateNotice(link, latest.latestVersion, installed);
    if (latest !== releaseUpdate)
      await api.storage.local.set({ releaseUpdate: latest });
  } catch {
    /* Updates are optional; storage/network failures do not block the UI. */
  }
}

export async function checkForUpdatesNow(): Promise<{
  newer: boolean;
  latestVersion: string | null;
}> {
  const link = document.getElementById("update-link") as HTMLAnchorElement | null;
  const installed = api.runtime.getManifest().version;
  const { releaseUpdate } = (await api.storage.local.get("releaseUpdate")) as {
    releaseUpdate?: ReleaseUpdate;
  };
  const latest = await checkRelease(releaseUpdate, Date.now(), fetch, true);
  await api.storage.local.set({ releaseUpdate: latest });
  if (link) renderUpdateNotice(link, latest.latestVersion, installed);
  return {
    newer: isNewerRelease(latest.latestVersion, installed),
    latestVersion: latest.latestVersion,
  };
}
