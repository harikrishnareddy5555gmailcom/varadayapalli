import React from 'react';
import { Eye } from 'lucide-react';

export interface StatusView {
  user_id: string;
  viewed_at: string;
  watched_duration?: number;
  completed?: boolean;
  rewatch_count?: number;
  profiles?: { full_name: string | null; avatar_url: string | null } | null;
}

export interface StatusReaction {
  user_id: string;
  reaction: string;
  profiles?: { full_name: string | null; avatar_url: string | null } | null;
}

export interface StatusViewTrackerProps {
  views: StatusView[];
  reactions: StatusReaction[];
}

function formatSeenTime(viewedAt: string): string {
  if (!viewedAt) return 'Seen recently';
  const date = new Date(viewedAt);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 10) return 'Seen just now';
  if (diffSec < 60) return `Seen ${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Seen ${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return `Seen at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  return `Seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export const StatusViewTracker: React.FC<StatusViewTrackerProps> = React.memo(({
  views,
  reactions,
}) => {
  const visibleViews = views.filter(v => (v as any).user_role !== 'super_admin' && (v as any).role !== 'super_admin');

  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 p-4 shadow-inner max-h-60 overflow-y-auto select-none">
      <div className="mb-3 flex items-center justify-between text-xs text-white/60 font-semibold uppercase tracking-wider">
        <span className="flex items-center gap-1.5">
          <Eye size={14} className="text-emerald-400" />
          <span>Viewed by {visibleViews.length}</span>
        </span>
        <span>{reactions.length} reactions</span>
      </div>
      <div className="space-y-2 text-xs pr-1 scrollbar-thin scrollbar-thumb-white/10">
        {visibleViews.map((view) => {
          const userReaction = reactions.find((r) => r.user_id === view.user_id)?.reaction;
          return (
            <div
              key={view.user_id}
              className="flex items-center justify-between rounded-xl bg-white/5 border border-white/5 px-3 py-2 transition-colors hover:bg-white/10"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-6 w-6 rounded-full bg-emerald-600/30 flex items-center justify-center text-[10px] text-white font-bold shrink-0 overflow-hidden ring-1 ring-white/10">
                  {view.profiles?.avatar_url ? (
                    <img src={view.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span>{(view.profiles?.full_name ?? 'V').charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="truncate text-white font-medium block">
                    {view.profiles?.full_name ?? 'Village member'}
                  </span>
                  <span className="text-[10px] text-emerald-400/90 font-medium block">
                    {formatSeenTime(view.viewed_at)}
                  </span>
                </div>
              </div>
              {userReaction && (
                <span className="text-sm bg-white/10 rounded-full px-1.5 py-0.5 leading-none shrink-0">
                  {userReaction}
                </span>
              )}
            </div>
          );
        })}
        {views.length === 0 && (
          <p className="text-white/40 text-center py-4 italic">No views yet</p>
        )}
      </div>
    </div>
  );
});

StatusViewTracker.displayName = 'StatusViewTracker';

