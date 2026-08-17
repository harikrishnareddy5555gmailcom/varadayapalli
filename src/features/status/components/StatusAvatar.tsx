import React from 'react';

export interface StatusAvatarProps {
  avatarUrl?: string | null;
  name: string;
  size?: number;
  showPlus?: boolean;
  onPlusClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export const StatusAvatar: React.FC<StatusAvatarProps> = React.memo(({
  avatarUrl,
  name,
  size = 48,
  showPlus = false,
  onPlusClick,
  className = ''
}) => {
  const initial = (name || 'V').charAt(0).toUpperCase();

  return (
    <div className={`relative flex-shrink-0 ${className}`} style={{ width: size, height: size }}>
      <div
        className="w-full h-full rounded-full bg-emerald-600/20 dark:bg-emerald-950/40 flex items-center justify-center overflow-hidden border-2 border-card shadow-inner"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={name}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <span className="text-emerald-700 dark:text-emerald-300 font-bold text-sm select-none">
            {initial}
          </span>
        )}
      </div>

      {showPlus && (
        <button
          onClick={onPlusClick}
          className="absolute -bottom-0.5 -right-0.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-card shadow-sm active:scale-90 transition-transform"
          title="Add Status"
          aria-label="Add Status"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      )}
    </div>
  );
});

StatusAvatar.displayName = 'StatusAvatar';
