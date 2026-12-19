import { useEffect, useRef } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ListMusic,
  Loader2,
} from "lucide-react";
import { audioPlayer, type PlayerState } from "../music/audioPlayer.ts";

interface FloatingMusicIdentityProps {
  playerState: PlayerState;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onOpenLibrary: () => void;
}

function formatTime(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return "00:00";
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function FloatingMusicIdentity({
  playerState,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onOpenLibrary,
}: FloatingMusicIdentityProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = waveRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 52;
    const h = 16;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let phase = 0;
    let lastNow = performance.now();
    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      const motion = audioPlayer.sampleMotionEnergy(phase);
      phase += motion.active ? dt * 5.1 : 0;
      ctx.beginPath();
      const mid = h / 2;
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = t * w;
        const env = Math.sin(t * Math.PI);
        const amp = motion.active
          ? 1.8 + 3.6 * motion.energy * Math.abs(Math.sin(phase * 0.9 + t * 5))
          : 0.65;
        const y = mid + Math.sin(t * 14 + phase) * amp * env;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = motion.active
        ? "rgba(12,13,15,0.85)"
        : "rgba(12,13,15,0.28)";
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    drawFrame(0);
    if (!playerState.isPlaying) return;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      drawFrame(dt);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playerState.isPlaying]);

  const hasTracks = playerState.tracks.length > 0;
  const track = playerState.currentTrack;
  const duration = playerState.durationSec || track?.durationSec || 0;
  const progress =
    duration > 0
      ? Math.min(1, Math.max(0, playerState.elapsedSec / duration))
      : 0;
  const isLibraryLoading =
    playerState.libraryStatus === "idle" ||
    playerState.libraryStatus === "loading";
  const showSpinner = playerState.isLoading || (!hasTracks && isLibraryLoading);

  const subtitle = track
    ? playerState.error || track.artist || track.format
    : isLibraryLoading
      ? "Loading library…"
      : playerState.libraryStatus === "error"
        ? playerState.libraryError || "Library unavailable"
        : "No tracks in library";

  const handlePrimaryClick = () => {
    if (hasTracks) {
      onTogglePlay();
    } else if (playerState.libraryStatus === "error") {
      void audioPlayer.loadLibrary(true);
    } else {
      onOpenLibrary();
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = barRef.current;
    if (!el || duration <= 0) return;
    const rect = el.getBoundingClientRect();
    onSeek(
      Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * duration,
    );
  };

  return (
    <aside
      aria-label="AMANE audio player"
      className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-7 sm:right-9 z-40 sm:w-[320px] pointer-events-auto"
    >
      <div className="bg-[#FAFAFA]/95 border-t border-b sm:border border-[#0C0D0F]/14 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handlePrimaryClick}
              aria-label={
                hasTracks
                  ? playerState.isPlaying
                    ? "Pause"
                    : "Play"
                  : playerState.libraryStatus === "error"
                    ? "Retry loading library"
                    : "Open library"
              }
              className="w-8 h-8 rounded-full border border-[#0C0D0F] flex items-center justify-center shrink-0 text-[#0C0D0F] hover:bg-[#0C0D0F] hover:text-[#FAFAFA] transition-colors focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#0C0D0F]"
            >
              {showSpinner ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : playerState.isPlaying ? (
                <Pause className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Play
                  className="w-3 h-3 translate-x-[0.5px]"
                  aria-hidden="true"
                />
              )}
            </button>

            <div className="min-w-0">
              <p className="font-editorial text-[14px] text-[#0C0D0F] leading-tight truncate">
                {track ? track.title : "AMANE"}
              </p>
              <p
                className={`font-sans-meta text-[11px] truncate mt-0.5 ${
                  playerState.error ||
                  (!track && playerState.libraryStatus === "error")
                    ? "text-[#8C3B32]"
                    : "text-[#5D6368]"
                }`}
              >
                {subtitle}
              </p>
            </div>
          </div>

          <canvas
            ref={waveRef}
            aria-hidden="true"
            className="w-13 h-4 shrink-0 hidden sm:block"
          />
        </div>

        <div
          ref={barRef}
          onClick={handleScrub}
          role="slider"
          aria-label="Playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 100)}
          aria-valuenow={Math.round(playerState.elapsedSec)}
          aria-disabled={duration <= 0}
          tabIndex={duration > 0 ? 0 : -1}
          onKeyDown={(e) => {
            if (duration <= 0) return;
            if (e.key === "ArrowRight") onSeek(playerState.elapsedSec + 10);
            if (e.key === "ArrowLeft") onSeek(playerState.elapsedSec - 10);
          }}
          className={`mt-2 py-1 ${duration > 0 ? "cursor-pointer" : "cursor-default"}`}
        >
          <div className="relative h-px w-full bg-[#0C0D0F]/15">
            <div
              className="absolute left-0 top-0 h-[1.5px] bg-[#0C0D0F]"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] font-sans-meta text-[#5D6368]">
          <span className="tabular-nums">
            {formatTime(playerState.elapsedSec)} / {formatTime(duration)}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPrev}
              disabled={!hasTracks}
              aria-label="Previous track"
              className="p-0.5 text-[#4D5256] hover:text-[#0C0D0F] disabled:opacity-35 disabled:cursor-default transition-colors"
            >
              <SkipBack className="w-3 h-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!hasTracks}
              aria-label="Next track"
              className="p-0.5 text-[#4D5256] hover:text-[#0C0D0F] disabled:opacity-35 disabled:cursor-default transition-colors"
            >
              <SkipForward className="w-3 h-3" aria-hidden="true" />
            </button>

            <div className="hidden sm:flex items-center gap-1 ml-0.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={playerState.isMuted ? "Unmute" : "Mute"}
                className="p-0.5 text-[#4D5256] hover:text-[#0C0D0F]"
              >
                {playerState.isMuted || playerState.volume === 0 ? (
                  <VolumeX className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={playerState.isMuted ? 0 : playerState.volume}
                aria-label="Volume"
                onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                className="amane-slider w-12"
              />
            </div>

            <button
              type="button"
              onClick={onOpenLibrary}
              aria-label="Open library"
              className="p-0.5 ml-0.5 text-[#4D5256] hover:text-[#0C0D0F] transition-colors"
            >
              <ListMusic className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
