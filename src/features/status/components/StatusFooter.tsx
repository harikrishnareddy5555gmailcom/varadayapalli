import React from 'react';
import { Eye, Send } from 'lucide-react';
import { StatusReactionBar } from './StatusReactionBar';
import { StatusViewTracker, StatusView, StatusReaction } from './StatusViewTracker';

export interface StatusFooterProps {
  caption?: string | null;
  isOwnStatus: boolean;
  replyExpanded: boolean;
  onExpandToggle: (expanded: boolean) => void;
  views: StatusView[];
  reactions: StatusReaction[];
  onReact: (emoji: string) => void;
  onReply: (message: string) => void;
}

export const StatusFooter: React.FC<StatusFooterProps> = React.memo(({
  caption,
  isOwnStatus,
  replyExpanded,
  onExpandToggle,
  views,
  reactions,
  onReact,
  onReply,
}) => {
  const [replyText, setReplyText] = React.useState('');

  const handleSend = () => {
    if (replyText.trim()) {
      onReply(replyText.trim());
      setReplyText('');
      onExpandToggle(false);
    }
  };

  const [isCaptionExpanded, setIsCaptionExpanded] = React.useState(false);

  const trimmedCaption = caption?.trim() ?? '';
  const isLongCaption = trimmedCaption.length > 120 || trimmedCaption.split('\n').length > 3;

  return (
    <div
      className="absolute bottom-0 inset-x-0 z-50 bg-gradient-to-t from-black via-black/85 to-transparent px-4 pb-6 pt-16 pointer-events-auto transition-all duration-300"
      style={{
        paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      {/* Always Visible & Expandable WhatsApp-style Story Caption */}
      {trimmedCaption.length > 0 && (
        <div className="mb-3 text-center pointer-events-auto px-2 select-text animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="inline-block max-w-full bg-black/75 backdrop-blur-md border border-white/20 shadow-[0_4px_20px_rgba(0,0,0,0.7)] px-4 py-2.5 rounded-2xl text-left sm:text-center">
            <p className={`text-xs sm:text-sm font-semibold text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] leading-relaxed break-words max-w-xs sm:max-w-md mx-auto whitespace-pre-wrap ${!isCaptionExpanded && isLongCaption ? 'line-clamp-2' : ''}`}>
              {trimmedCaption}
            </p>
            {isLongCaption && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCaptionExpanded(!isCaptionExpanded);
                }}
                className="mt-1 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 underline block mx-auto active:scale-95 transition-all"
              >
                {isCaptionExpanded ? 'Show Less ▲' : '... Read More ▼'}
              </button>
            )}
          </div>
        </div>
      )}

      {!replyExpanded ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onExpandToggle(true);
          }}
          className="flex flex-col items-center justify-center w-full gap-1 text-white/70 hover:text-white transition-colors py-2 active:scale-95 duration-200"
        >
          <span className="text-[10px] font-bold uppercase tracking-widest flex items-center gap-1.5 animate-bounce">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3">
              <polyline points="18 15 12 9 6 15" />
            </svg>
            {isOwnStatus ? (
              <span className="flex items-center gap-1">
                <Eye size={12} className="text-emerald-400" />
                <span>{views.length} Views</span>
              </span>
            ) : (
              <span>Reply</span>
            )}
          </span>
        </button>
      ) : (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-6 duration-300" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white/50 uppercase tracking-wider">
              {isOwnStatus ? 'Status Views' : 'Reply Privately'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onExpandToggle(false);
              }}
              className="text-white/60 hover:text-white bg-white/10 hover:bg-white/20 p-1.5 rounded-full transition-colors"
              title="Back to status"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </div>

          {isOwnStatus ? (
            /* Views List for Owner */
            <StatusViewTracker views={views} reactions={reactions} />
          ) : (
            /* Reactions & Reply Input for Viewers */
            <>
              <StatusReactionBar onReact={onReact} />

              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="Type a message..."
                  autoFocus
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className="flex-1 rounded-full bg-white/15 border border-white/10 px-4 py-2 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSend();
                  }}
                />
                {replyText.trim() && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSend();
                    }}
                    className="h-9 w-9 bg-emerald-600 hover:bg-emerald-500 text-white rounded-full flex items-center justify-center shrink-0 active:scale-90 transition-transform"
                  >
                    <Send size={14} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
});

StatusFooter.displayName = 'StatusFooter';


