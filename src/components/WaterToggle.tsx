interface WaterToggleProps {
  enabled: boolean;
  onToggle: () => void;
}

export function WaterToggle({ enabled, onToggle }: WaterToggleProps) {
  const label = enabled
    ? "Disable water distortion"
    : "Enable water distortion";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      aria-label={label}
      title={label}
      className="fixed right-4 top-14.5 sm:right-7 sm:top-[calc(26%+210px)] lg:right-11 lg:top-[calc(26%+222px)] z-40 group flex flex-col items-center justify-center gap-1.5 min-w-9 min-h-9 cursor-pointer select-none focus-visible:outline focus-visible:outline-offset-4 focus-visible:outline-[#0C0D0F]/60 transition-opacity duration-300"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={`transition-opacity duration-300 ${
          enabled
            ? "opacity-58 group-hover:opacity-95"
            : "opacity-28 group-hover:opacity-72"
        }`}
      >
        <circle cx="12" cy="12" r="1.6" fill="#0C0D0F" />
        <circle
          cx="12"
          cy="12"
          r="5.6"
          stroke="#0C0D0F"
          strokeWidth="1"
          className="transition-opacity duration-300"
          strokeOpacity={enabled ? 0.9 : 0.45}
        />
        <circle
          cx="12"
          cy="12"
          r="9.5"
          stroke="#0C0D0F"
          strokeWidth="0.9"
          strokeDasharray={enabled ? undefined : "2.2 3.2"}
          className="transition-opacity duration-300"
          strokeOpacity={enabled ? 0.6 : 0.4}
        />
        {!enabled && (
          <line
            x1="5.5"
            y1="18.5"
            x2="18.5"
            y2="5.5"
            stroke="#0C0D0F"
            strokeWidth="0.9"
            strokeOpacity="0.55"
          />
        )}
      </svg>

      <span
        className={`font-sans-meta text-[9px] tracking-[0.16em] uppercase leading-none transition-opacity duration-300 ${
          enabled
            ? "text-[#0C0D0F]/52 group-hover:text-[#0C0D0F]/90"
            : "text-[#0C0D0F]/28 group-hover:text-[#0C0D0F]/70"
        }`}
      >
        {enabled ? "Ripple" : "Still"}
      </span>
    </button>
  );
}
