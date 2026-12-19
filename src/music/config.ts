const DEFAULT_R2_BASE_URL =
  "https://pub-a6cb373b20de4d3eb1c84ff25e2e049d.r2.dev";

const envBase = (
  import.meta.env.VITE_R2_BASE_URL as string | undefined
)?.trim();
export const R2_BASE_URL = (envBase || DEFAULT_R2_BASE_URL).replace(/\/+$/, "");

const envManifest = (
  import.meta.env.VITE_R2_MANIFEST_URL as string | undefined
)?.trim();
export const R2_MANIFEST_URL = envManifest || `${R2_BASE_URL}/manifest.json`;

export function resolveR2ObjectUrl(keyOrUrl: string): string | null {
  const raw = keyOrUrl.trim();
  if (!raw) return null;

  let baseOrigin: string;
  try {
    baseOrigin = new URL(R2_BASE_URL).origin;
  } catch (error) {
    console.warn("Invalid R2 base URL:", R2_BASE_URL, error);
    return null;
  }

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.origin !== baseOrigin) return null;
      return parsed.toString();
    } catch (error) {
      console.warn("Invalid R2 object URL:", raw, error);
      return null;
    }
  }

  const normalizedKey = raw.replace(/^\/+/, "");
  if (!normalizedKey || normalizedKey.includes("\\")) return null;

  const encodedSegments: string[] = [];
  for (const seg of normalizedKey.split("/")) {
    if (!seg) return null;
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch (error) {
      console.warn("Failed to decode R2 path segment:", seg, error);
    }
    if (
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\")
    ) {
      return null;
    }
    encodedSegments.push(encodeURIComponent(decoded));
  }

  const resolvedUrl = `${R2_BASE_URL}/${encodedSegments.join("/")}`;
  try {
    return new URL(resolvedUrl).origin === baseOrigin ? resolvedUrl : null;
  } catch (error) {
    console.warn("Invalid resolved R2 object URL:", resolvedUrl, error);
    return null;
  }
}
