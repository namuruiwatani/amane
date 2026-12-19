import { useEffect } from "react";
import { X, Play, Pause, RefreshCw, Loader2 } from "lucide-react";
import { audioPlayer, type PlayerState } from "../../music/audioPlayer.ts";
import { R2_MANIFEST_URL } from "../../music/config.ts";

interface LibraryDrawerProps {
  open: boolean;
  playerState: PlayerState;
  onClose: () => void;
}

function formatDuration(sec: number | undefined): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "—";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function LibraryDrawer({
  open,
  playerState,
  onClose,
}: LibraryDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const {
    tracks,
    libraryStatus,
    libraryError,
    libraryErrorKind,
    currentIndex,
    isPlaying,
    isLoading: isTrackLoading,
    durationsById,
  } = playerState;

  const isLoading = libraryStatus === "idle" || libraryStatus === "loading";
  const isError = libraryStatus === "error";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio library"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <div
        className="absolute inset-0 bg-[#0C0D0F]/14"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative w-full max-w-100 h-full bg-[#FAFAFA] border-l border-[#0C0D0F]/18 flex flex-col">
        <div className="px-7 pt-7 pb-5 border-b border-[#0C0D0F]/14 flex items-start justify-between gap-4">
          <div>
            <p className="font-cjk text-[11px] text-[#5D6368] tracking-[0.22em]">
              雨音
            </p>
            <h2 className="font-editorial text-[28px] leading-tight text-[#0C0D0F] mt-1">
              Library
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library"
            className="p-1.5 text-[#4D5256] hover:text-[#0C0D0F] transition-colors focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#0C0D0F]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-7 py-4">
          {isLoading ? (
            <div className="h-full flex flex-col justify-center max-w-72.5">
              <p className="font-editorial text-[22px] text-[#0C0D0F] leading-snug">
                Loading library…
              </p>
              <p className="font-sans-meta text-[12px] leading-[1.6] text-[#5D6368] mt-2">
                Loading tracks…
              </p>
            </div>
          ) : isError ? (
            <div className="h-full flex flex-col justify-center max-w-75">
              <div className="w-7 h-7 border border-[#8C3B32]/75 text-[#8C3B32] text-[12px] font-cjk flex items-center justify-center leading-none mb-5">
                音
              </div>
              <p className="font-editorial text-[22px] text-[#0C0D0F] leading-snug">
                {libraryErrorKind === "missing"
                  ? "Library not found."
                  : "Collection unavailable."}
              </p>
              <p className="font-sans-meta text-[12.5px] leading-[1.65] text-[#5D6368] mt-3">
                {libraryErrorKind === "missing"
                  ? "No tracks found at "
                  : `${libraryError || "Unable to load the library."} `}
                {libraryErrorKind === "missing" && (
                  <span className="text-[#0C0D0F] break-all">
                    {R2_MANIFEST_URL}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() => void audioPlayer.loadLibrary(true)}
                className="mt-6 w-fit inline-flex items-center gap-2 font-sans-meta text-[11px] tracking-[0.12em] uppercase text-[#0C0D0F] border-b border-[#0C0D0F]/40 hover:border-[#0C0D0F] pb-1 transition-colors focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-[#0C0D0F]"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : tracks.length === 0 ? (
            <div className="h-full flex flex-col justify-center max-w-72.5">
              <div className="w-7 h-7 border border-[#8C3B32]/75 text-[#8C3B32] text-[12px] font-cjk flex items-center justify-center leading-none mb-5">
                音
              </div>
              <p className="font-editorial text-[22px] text-[#0C0D0F] leading-snug">
                This room is quiet.
              </p>
              <p className="font-sans-meta text-[12.5px] leading-[1.65] text-[#5D6368] mt-3">
                No tracks yet.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#0C0D0F]/10">
              {tracks.map((track, idx) => {
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() =>
                      isCurrent
                        ? audioPlayer.togglePlay()
                        : void audioPlayer.playIndex(idx)
                    }
                    className="w-full py-3.5 flex items-center gap-3.5 text-left group hover:opacity-80 transition-opacity focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#0C0D0F]"
                  >
                    <span className="font-sans-meta text-[10px] tabular-nums text-[#5D6368] w-5 shrink-0">
                      {isCurrent ? (
                        isTrackLoading ? (
                          <Loader2
                            className="w-3 h-3 animate-spin text-[#0C0D0F]"
                            aria-hidden="true"
                          />
                        ) : isPlaying ? (
                          <Pause
                            className="w-3 h-3 text-[#0C0D0F]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Play
                            className="w-3 h-3 text-[#0C0D0F] translate-x-[0.5px]"
                            aria-hidden="true"
                          />
                        )
                      ) : (
                        String(idx + 1).padStart(2, "0")
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`font-editorial text-[16px] leading-snug truncate ${
                          isCurrent ? "text-[#0C0D0F]" : "text-[#0C0D0F]/82"
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="font-sans-meta text-[11px] text-[#5D6368] truncate mt-0.5">
                        {track.artist ? `${track.artist} · ` : ""}
                        {track.format}
                      </p>
                    </div>

                    <span className="font-sans-meta text-[10px] tabular-nums text-[#5D6368] shrink-0">
                      {formatDuration(durationsById[track.id])}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-7 py-4 border-t border-[#0C0D0F]/10 flex items-center justify-between text-[11px] font-sans-meta text-[#5D6368]">
          <span>Collection</span>
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
            </span>
            {!isLoading && !isError && (
              <button
                type="button"
                onClick={() => void audioPlayer.loadLibrary(true)}
                aria-label="Refresh library"
                className="p-0.5 text-[#5D6368] hover:text-[#0C0D0F] transition-colors"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
