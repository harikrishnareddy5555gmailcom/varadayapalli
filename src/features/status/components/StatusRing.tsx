import React from 'react';

export interface StatusRingProps {
  hasUnviewed?: boolean;
  isPinned?: boolean;
  segmentCount?: number;
  viewedSegments?: number;
  size?: number;
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent) => void;
}

export const StatusRing: React.FC<StatusRingProps> = React.memo(({
  hasUnviewed = false,
  isPinned = false,
  segmentCount = 1,
  size = 56,
  children,
  onClick
}) => {
  const strokeWidth = 2.5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      onClick={onClick}
      className="relative flex items-center justify-center cursor-pointer select-none group"
      style={{ width: size, height: size }}
      role="button"
      tabIndex={0}
      aria-label="View status updates"
    >
      {/* Dynamic Segmented / Gradient Ring */}
      <svg
        className="absolute inset-0 -rotate-90 pointer-events-none"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
      >
        <defs>
          <linearGradient id="statusUnviewedGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="50%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
          <linearGradient id="statusPinnedGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>

        {segmentCount <= 1 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={
              isPinned
                ? "url(#statusPinnedGradient)"
                : hasUnviewed
                ? "url(#statusUnviewedGradient)"
                : "rgba(156, 163, 175, 0.3)"
            }
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            className="transition-all duration-300"
          />
        ) : (
          Array.from({ length: segmentCount }).map((_, i) => {
            const gap = segmentCount > 1 ? 4 : 0;
            const segmentLength = (circumference - gap * segmentCount) / segmentCount;
            const dashArray = `${segmentLength} ${gap}`;
            const dashOffset = -i * (segmentLength + gap);

            return (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={
                  isPinned
                    ? "url(#statusPinnedGradient)"
                    : hasUnviewed
                    ? "url(#statusUnviewedGradient)"
                    : "rgba(156, 163, 175, 0.3)"
                }
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-all duration-300"
              />
            );
          })
        )}
      </svg>

      {/* Content / Avatar */}
      <div className="relative z-10 p-0.5 w-full h-full flex items-center justify-center">
        {children}
      </div>
    </div>
  );
});

StatusRing.displayName = 'StatusRing';
