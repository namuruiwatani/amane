interface EditorialNavProps {
  trackCount: number;
  onResetView: () => void;
  onOpenLibrary: () => void;
}

export function EditorialNav({
  trackCount,
  onResetView,
  onOpenLibrary,
}: EditorialNavProps) {
  return (
    <header className="fixed top-0 left-0 right-0 z-40 pointer-events-none pt-3.5 sm:pt-5 flex items-start justify-between">
      <div className="pointer-events-auto flex flex-col pl-4 sm:pl-9 w-[54vw] max-w-180">
        <div className="w-full h-px bg-[#0C0D0F] mb-2" />
        <a
          href="#amane-stage"
          onClick={(e) => {
            e.preventDefault();
            onResetView();
          }}
          className="font-sans-meta text-[13px] sm:text-[14px] text-[#0C0D0F] leading-tight tracking-[0.02em] hover:opacity-60 transition-opacity w-fit whitespace-nowrap"
        >
          Amane
        </a>
        <span className="font-cjk text-[11px] text-[#555B60] leading-tight mt-0.5 whitespace-nowrap">
          雨音
        </span>
      </div>

      <div className="pointer-events-auto shrink-0 pt-0 sm:pt-1.5">
        <button
          type="button"
          onClick={onOpenLibrary}
          aria-label="Open library"
          className="bg-[#0C0D0F] text-[#FAFAFA] px-5 sm:px-7 py-2 sm:py-2.5 text-[11px] font-sans-meta tracking-[0.12em] uppercase whitespace-nowrap shrink-0 hover:bg-[#232629] transition-colors focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#0C0D0F] tabular-nums"
        >
          {trackCount > 0 ? `Library · ${trackCount}` : "Library"}
        </button>
      </div>
    </header>
  );
}
