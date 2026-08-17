import React from 'react';

export interface StatusReactionBarProps {
  onReact: (emoji: string) => void;
  emojis?: string[];
}

export const StatusReactionBar: React.FC<StatusReactionBarProps> = React.memo(({
  onReact,
  emojis = ['❤️', '👍', '😂', '😮', '😢', '🔥'],
}) => {
  return (
    <div className="flex flex-wrap justify-center items-center gap-3 select-none">
      {emojis.map((reaction) => (
        <button
          key={reaction}
          onClick={(e) => {
            e.stopPropagation();
            onReact(reaction);
          }}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/5 hover:border-white/10 active:scale-90 transition-all text-2xl duration-200 shadow-md hover:shadow-white/5"
        >
          {reaction}
        </button>
      ))}
    </div>
  );
});

StatusReactionBar.displayName = 'StatusReactionBar';

