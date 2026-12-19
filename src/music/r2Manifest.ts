import { R2_MANIFEST_URL, resolveR2ObjectUrl } from "./config.ts";
import type { AudioTrack, R2ManifestResult } from "./types.ts";

const CACHE_KEY = "amane_r2_manifest_cache_v2";
const CACHE_TTL_MS = 5 * 60 * 1000;
const ALLOWED_AUDIO_EXTS = new Set([
  "mp3",
  "wav",
  "ogg",
  "flac",
  "m4a",
  "aac",
  "opus",
  "webm",
]);

let memoryCache: R2ManifestResult | null = null;
let inFlight: Promise<R2ManifestResult> | null = null;
let inFlightId = 0;

function cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function positiveNumber(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
    return undefined;
  return value;
}

function extractFormat(key: string, declared?: unknown): string {
  const fromField = cleanString(declared)?.replace(/^\./, "").toLowerCase();
  if (fromField && ALLOWED_AUDIO_EXTS.has(fromField))
    return fromField.toUpperCase();

  const lastSegment = key.split("?")[0].split("/").pop() || "";
  const dot = lastSegment.lastIndexOf(".");
  if (dot > 0 && dot < lastSegment.length - 1) {
    const ext = lastSegment.slice(dot + 1).toLowerCase();
    if (ALLOWED_AUDIO_EXTS.has(ext)) return ext.toUpperCase();
  }
  return "AUDIO";
}

function deriveTitleFromKey(key: string): string {
  const cleanPath = key.split("?")[0];
  const rawName = cleanPath.split("/").pop() || cleanPath;
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch (error) {
    console.warn("Failed to decode track filename segment:", rawName, error);
  }
  const stem = decoded.replace(/\.[^.]+$/, "").trim();
  return stem || decoded;
}

function stableId(key: string): string {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function normalizeEntry(entry: unknown): AudioTrack | null {
  if (typeof entry === "string") {
    const url = resolveR2ObjectUrl(entry);
    if (!url) return null;
    const key = entry.trim().replace(/^\/+/, "");
    return {
      id: stableId(key),
      key,
      url,
      format: extractFormat(key),
      title: deriveTitleFromKey(key),
    };
  }

  if (!entry || typeof entry !== "object") return null;
  const obj = entry as Record<string, unknown>;
  const rawKey =
    cleanString(obj.key) ||
    cleanString(obj.path) ||
    cleanString(obj.url) ||
    cleanString(obj.filename);
  if (!rawKey) return null;

  const url = resolveR2ObjectUrl(rawKey);
  if (!url) return null;

  const key = rawKey.replace(/^\/+/, "");
  const title = cleanString(obj.title) || deriveTitleFromKey(key);
  const track: AudioTrack = {
    id: cleanString(obj.id) || stableId(key),
    key,
    url,
    format: extractFormat(key, obj.format),
    title,
  };

  const artist = cleanString(obj.artist);
  const album = cleanString(obj.album);
  const year =
    cleanString(obj.year) ??
    (typeof obj.year === "number" ? String(obj.year) : undefined);
  const durationSec = positiveNumber(obj.durationSec ?? obj.duration);
  const sizeBytes = positiveNumber(obj.sizeBytes ?? obj.size);

  if (artist) track.artist = artist;
  if (album) track.album = album;
  if (year) track.year = year;
  if (durationSec) track.durationSec = durationSec;
  if (sizeBytes) track.sizeBytes = sizeBytes;

  return track;
}

function parseManifestJson(payload: unknown): AudioTrack[] | null {
  const rawList = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { tracks?: unknown }).tracks)
      ? (payload as { tracks: unknown[] }).tracks
      : null;

  if (!rawList) return null;

  const seen = new Set<string>();
  const tracks: AudioTrack[] = [];
  for (const item of rawList) {
    const normalized = normalizeEntry(item);
    if (!normalized || seen.has(normalized.url)) continue;
    seen.add(normalized.url);
    tracks.push(normalized);
  }
  return tracks;
}

function readCachedManifest(): R2ManifestResult | null {
  const now = Date.now();
  if (memoryCache && now - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return memoryCache;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as R2ManifestResult;
    if (
      parsed &&
      Array.isArray(parsed.tracks) &&
      typeof parsed.fetchedAt === "number" &&
      now - parsed.fetchedAt < CACHE_TTL_MS
    ) {
      memoryCache = parsed;
      return parsed;
    }
  } catch (error) {
    console.warn(
      "Unable to read cached R2 manifest from sessionStorage:",
      error,
    );
  }
  return null;
}

function writeCachedManifest(result: R2ManifestResult): void {
  memoryCache = result;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(result));
  } catch (error) {
    console.warn(
      "Unable to write cached R2 manifest to sessionStorage:",
      error,
    );
  }
}

export async function fetchR2Manifest(
  forceRefresh = false,
): Promise<R2ManifestResult> {
  if (!forceRefresh) {
    const cached = readCachedManifest();
    if (cached && cached.status !== "error") {
      return cached;
    }
  }

  if (inFlight && !forceRefresh) {
    return inFlight;
  }

  const currentId = ++inFlightId;
  const request = (async (): Promise<R2ManifestResult> => {
    const now = Date.now();
    try {
      const response = await fetch(R2_MANIFEST_URL, {
        method: "GET",
        mode: "cors",
        cache: forceRefresh ? "no-cache" : "default",
        headers: { Accept: "application/json" },
      });

      if (response.status === 404) {
        const result: R2ManifestResult = {
          tracks: [],
          status: "error",
          error: "No library manifest found on R2 yet.",
          errorKind: "missing",
          fetchedAt: now,
        };
        memoryCache = result;
        return result;
      }

      if (!response.ok) {
        const result: R2ManifestResult = {
          tracks: [],
          status: "error",
          error: `Library unavailable (HTTP ${response.status}).`,
          errorKind: "network",
          fetchedAt: now,
        };
        memoryCache = result;
        return result;
      }

      const contentType = response.headers.get("content-type") || "";
      if (
        !contentType.includes("json") &&
        !contentType.includes("text/plain")
      ) {
        const result: R2ManifestResult = {
          tracks: [],
          status: "error",
          error: "Invalid manifest response format.",
          errorKind: "format",
          fetchedAt: now,
        };
        memoryCache = result;
        return result;
      }

      const data = await response.json();
      const tracks = parseManifestJson(data);
      if (!tracks) {
        const result: R2ManifestResult = {
          tracks: [],
          status: "error",
          error: "Manifest format could not be read.",
          errorKind: "format",
          fetchedAt: now,
        };
        memoryCache = result;
        return result;
      }

      const result: R2ManifestResult = {
        tracks,
        status: tracks.length > 0 ? "ready" : "empty",
        error: null,
        fetchedAt: now,
      };
      writeCachedManifest(result);
      return result;
    } catch (error) {
      console.error("Failed to fetch R2 manifest:", error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Unable to reach the R2 library.";
      const result: R2ManifestResult = {
        tracks: [],
        status: "error",
        error: message,
        errorKind: "network",
        fetchedAt: now,
      };
      memoryCache = result;
      return result;
    } finally {
      if (inFlightId === currentId) {
        inFlight = null;
      }
    }
  })();

  inFlight = request;
  return request;
}
