import { fetchR2Manifest } from "./r2Manifest.ts";
import type { AudioTrack, LibraryStatus } from "./types.ts";

export interface PlayerState {
  tracks: AudioTrack[];
  libraryStatus: LibraryStatus;
  libraryError: string | null;
  libraryErrorKind: "missing" | "network" | "format" | null;
  currentIndex: number;
  currentTrack: AudioTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  isMuted: boolean;
  volume: number;
  elapsedSec: number;
  durationSec: number;
  durationsById: Record<string, number>;
  error: string | null;
  trackSequence: number;
}

const VOLUME_STORAGE_KEY = "amane_volume";
const MUTED_STORAGE_KEY = "amane_muted";

function readSessionValue(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch (error) {
    console.warn("Unable to read session storage key:", key, error);
    return null;
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error) {
    console.warn("Unable to write session storage key:", key, error);
  }
}

function describePlaybackError(error: unknown, fallback: string): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "Playback was blocked by the browser. Click play again.";
    }
    if (error.name === "NotSupportedError") {
      return "This audio format is not supported by the browser.";
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

class R2AudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private state: PlayerState;
  private listeners = new Set<() => void>();
  private lastEmitTime = 0;
  private loadStarted = false;
  private playRequestId = 0;
  private loadRequestId = 0;

  constructor() {
    let volume = 0.72;
    let isMuted = false;

    if (typeof window !== "undefined") {
      const storedVol = readSessionValue(VOLUME_STORAGE_KEY);
      const storedMute = readSessionValue(MUTED_STORAGE_KEY);
      if (storedVol !== null) {
        const parsed = parseFloat(storedVol);
        if (Number.isFinite(parsed)) volume = Math.min(1, Math.max(0, parsed));
      }
      if (storedMute !== null) isMuted = storedMute === "true";
    }

    this.state = {
      tracks: [],
      libraryStatus: "idle",
      libraryError: null,
      libraryErrorKind: null,
      currentIndex: -1,
      currentTrack: null,
      isPlaying: false,
      isLoading: false,
      isMuted,
      volume,
      elapsedSec: 0,
      durationSec: 0,
      durationsById: {},
      error: null,
      trackSequence: 0,
    };

    if (typeof window !== "undefined") {
      const audio = new Audio();
      audio.preload = "none";
      audio.volume = isMuted ? 0 : volume;

      audio.addEventListener("loadedmetadata", () => {
        const dur =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : 0;
        const current = this.state.currentTrack;
        const durationsById =
          current && dur > 0
            ? { ...this.state.durationsById, [current.id]: dur }
            : this.state.durationsById;
        this.state = {
          ...this.state,
          durationSec: dur > 0 ? dur : this.state.durationSec,
          durationsById,
        };
        this.emit();
      });

      audio.addEventListener("timeupdate", () => {
        const now = performance.now();
        if (now - this.lastEmitTime < 200 && audio.currentTime > 0.2) return;
        this.lastEmitTime = now;
        this.state = {
          ...this.state,
          elapsedSec: audio.currentTime || 0,
          durationSec:
            Number.isFinite(audio.duration) && audio.duration > 0
              ? audio.duration
              : this.state.durationSec,
        };
        this.emit();
      });

      audio.addEventListener("waiting", () => {
        if (this.state.isPlaying && !this.state.isLoading) {
          this.state = { ...this.state, isLoading: true };
          this.emit();
        }
      });

      audio.addEventListener("playing", () => {
        this.state = {
          ...this.state,
          isPlaying: true,
          isLoading: false,
          error: null,
        };
        this.emit();
      });

      audio.addEventListener("canplay", () => {
        if (this.state.isLoading || this.state.error) {
          this.state = { ...this.state, isLoading: false, error: null };
          this.emit();
        }
      });

      audio.addEventListener("pause", () => {
        if (this.state.isPlaying && !audio.ended && !this.state.isLoading) {
          this.state = { ...this.state, isPlaying: false };
          this.emit();
        }
      });

      audio.addEventListener("ended", () => {
        if (this.state.tracks.length <= 1) {
          audio.currentTime = 0;
          this.state = { ...this.state, isPlaying: false, elapsedSec: 0 };
          this.emit();
          return;
        }
        void this.next();
      });

      audio.addEventListener("error", () => {
        if (!this.state.currentTrack) return;
        const mediaError = audio.error;
        console.error(
          "Audio element error:",
          mediaError?.code,
          mediaError?.message,
          this.state.currentTrack.url,
        );
        const format = this.state.currentTrack.format || "audio";
        this.state = {
          ...this.state,
          isPlaying: false,
          isLoading: false,
          error: `Unable to stream this ${format} file.`,
        };
        this.emit();
      });

      this.audio = audio;
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getState(): PlayerState {
    return this.state;
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  public async loadLibrary(forceRefresh = false): Promise<void> {
    if (this.loadStarted && !forceRefresh) return;
    this.loadStarted = true;
    const requestId = ++this.loadRequestId;

    this.state = {
      ...this.state,
      libraryStatus: "loading",
      libraryError: null,
      libraryErrorKind: null,
    };
    this.emit();

    const result = await fetchR2Manifest(forceRefresh);
    if (requestId !== this.loadRequestId) return;
    const durationsById = { ...this.state.durationsById };
    for (const track of result.tracks) {
      if (track.durationSec && !durationsById[track.id]) {
        durationsById[track.id] = track.durationSec;
      }
    }

    const preserveCurrent =
      this.state.currentTrack &&
      result.tracks.findIndex((t) => t.id === this.state.currentTrack?.id);

    const hasSelection =
      typeof preserveCurrent === "number" && preserveCurrent >= 0;
    const nextIndex = hasSelection
      ? preserveCurrent
      : result.tracks.length > 0
        ? 0
        : -1;
    const nextTrack = nextIndex >= 0 ? result.tracks[nextIndex] : null;

    this.state = {
      ...this.state,
      tracks: result.tracks,
      libraryStatus: result.status,
      libraryError: result.error,
      libraryErrorKind: result.errorKind ?? null,
      currentIndex: nextIndex,
      currentTrack: nextTrack,
      durationSec: nextTrack
        ? (durationsById[nextTrack.id] ?? 0)
        : this.state.durationSec,
      durationsById,
      error: result.tracks.length === 0 ? null : this.state.error,
    };
    this.emit();
  }

  public sampleMotionEnergy(timeSec: number): {
    energy: number;
    active: boolean;
  } {
    if (!this.state.isPlaying || !this.state.currentTrack) {
      return { energy: 0, active: false };
    }
    const elapsed = this.audio ? this.audio.currentTime || timeSec : timeSec;
    const swell = 0.5 + 0.5 * Math.sin(elapsed * 1.15);
    const shimmer = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
    const volScale = this.state.isMuted ? 0.2 : 0.4 + this.state.volume * 0.6;
    return {
      energy: (0.2 + swell * 0.35 + shimmer * 0.25) * volScale,
      active: true,
    };
  }

  public async playIndex(index: number): Promise<void> {
    if (!this.audio || index < 0 || index >= this.state.tracks.length) return;
    const requestId = ++this.playRequestId;
    const track = this.state.tracks[index];
    const knownDuration =
      this.state.durationsById[track.id] ?? track.durationSec ?? 0;

    this.state = {
      ...this.state,
      currentIndex: index,
      currentTrack: track,
      elapsedSec: 0,
      durationSec: knownDuration,
      isLoading: true,
      isPlaying: true,
      error: null,
      trackSequence: this.state.trackSequence + 1,
    };
    this.emit();

    this.audio.preload = "metadata";
    this.audio.src = track.url;
    this.audio.volume = this.state.isMuted ? 0 : this.state.volume;

    try {
      await this.audio.play();
      if (requestId !== this.playRequestId) return;
      this.state = {
        ...this.state,
        isPlaying: true,
        isLoading: false,
        error: null,
      };
      this.emit();
    } catch (error) {
      if (requestId !== this.playRequestId) return;
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Audio playback failed for track:", track.url, error);
      this.state = {
        ...this.state,
        isPlaying: false,
        isLoading: false,
        error: describePlaybackError(
          error,
          "Unable to start playback for this file.",
        ),
      };
      this.emit();
    }
  }

  public togglePlay(): void {
    if (!this.audio || this.state.tracks.length === 0) return;

    if (this.state.currentIndex < 0) {
      void this.playIndex(0);
      return;
    }

    if (this.state.isPlaying) {
      this.playRequestId++;
      this.audio.pause();
      this.state = { ...this.state, isPlaying: false, isLoading: false };
      this.emit();
      return;
    }

    const track = this.state.tracks[this.state.currentIndex];
    if ((!this.audio.src || this.audio.error) && track) {
      void this.playIndex(this.state.currentIndex);
      return;
    }

    const requestId = ++this.playRequestId;
    this.state = {
      ...this.state,
      isPlaying: true,
      isLoading: true,
      error: null,
    };
    this.emit();
    void this.audio
      .play()
      .then(() => {
        if (requestId !== this.playRequestId) return;
        this.state = {
          ...this.state,
          isPlaying: true,
          isLoading: false,
          error: null,
        };
        this.emit();
      })
      .catch((error: unknown) => {
        if (requestId !== this.playRequestId) return;
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        console.error("Audio resume failed:", error);
        this.state = {
          ...this.state,
          isPlaying: false,
          isLoading: false,
          error: describePlaybackError(error, "Playback could not start."),
        };
        this.emit();
      });
  }

  public async next(): Promise<void> {
    if (this.state.tracks.length === 0) return;
    const nextIdx =
      (this.state.currentIndex + 1 + this.state.tracks.length) %
      this.state.tracks.length;
    await this.playIndex(nextIdx);
  }

  public async prev(): Promise<void> {
    if (this.state.tracks.length === 0) return;
    if (this.state.elapsedSec > 3) {
      this.seekTo(0);
      return;
    }
    const prevIdx =
      (this.state.currentIndex - 1 + this.state.tracks.length) %
      this.state.tracks.length;
    await this.playIndex(prevIdx);
  }

  public seekTo(seconds: number): void {
    if (!this.audio || !this.state.currentTrack || this.audio.readyState === 0)
      return;
    const max = this.state.durationSec || 0;
    if (max <= 0) return;
    const clamped = Math.max(0, Math.min(max, seconds));
    this.audio.currentTime = clamped;
    this.state = { ...this.state, elapsedSec: clamped };
    this.emit();
  }

  public setVolume(val: number): void {
    const clamped = Math.min(1, Math.max(0, val));
    const isMuted = clamped === 0;
    if (this.audio) this.audio.volume = isMuted ? 0 : clamped;
    this.state = { ...this.state, volume: clamped, isMuted };
    writeSessionValue(VOLUME_STORAGE_KEY, String(clamped));
    writeSessionValue(MUTED_STORAGE_KEY, String(isMuted));
    this.emit();
  }

  public toggleMute(): void {
    const nextMuted = !this.state.isMuted;
    const nextVolume =
      !nextMuted && this.state.volume === 0 ? 0.5 : this.state.volume;
    if (this.audio) this.audio.volume = nextMuted ? 0 : nextVolume;
    this.state = { ...this.state, isMuted: nextMuted, volume: nextVolume };
    writeSessionValue(VOLUME_STORAGE_KEY, String(nextVolume));
    writeSessionValue(MUTED_STORAGE_KEY, String(nextMuted));
    this.emit();
  }
}

export const audioPlayer = new R2AudioPlayer();
