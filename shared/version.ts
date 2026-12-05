/** Latest README changelog was v1.18. This release is the next minor. */
export const APP_VERSION = "1.19.0";

export function versionLabel(sha = "dev"): string {
  return `Filing Watch v${APP_VERSION} · ${sha}`;
}
