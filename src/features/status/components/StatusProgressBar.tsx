import React from 'react';

export interface StatusProgressBarProps {
  count: number;
  activeIndex: number;
  progress: number; // 0 to 100
  isPaused?: boolean;
}

export const StatusProgressBar: React.FC<StatusProgressBarProps> = React.memo(({
  count,
  activeIndex,
  progress,
  isPaused = false
}) => {
  if (count <= 0) return null;

  return (
    <div
      className="flex gap-1.5 w-full px-4 pt-3 pb-1 select-none z-30 pointer-events-none"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      aria-label={`Story segment ${activeIndex + 1} of ${count}`}
    >
      {Array.from({ length: count }).map((_, idx) => {
        let pct = 0;
        if (idx < activeIndex) {
          pct = 100;
        } else if (idx === activeIndex) {
          pct = Math.min(100, Math.max(0, progress));
        }

        return (
          <div
            key={idx}
            className="h-1 flex-1 bg-white/25 rounded-full overflow-hidden backdrop-blur-sm"
          >
            <div
              className={`h-full bg-white transition-[width] ${
                isPaused ? 'duration-0' : 'duration-100 ease-linear'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        );
      })}
    </div>
  );
});

StatusProgressBar.displayName = 'StatusProgressBar';
