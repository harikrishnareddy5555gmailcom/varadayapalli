import React from 'react';
import { CricketBallView, CricketOverHistoryRow } from './types';

type Props = {
  overProgress: CricketBallView[];
  recentBallViews: CricketBallView[];
  overHistoryRows: CricketOverHistoryRow[];
  canEditBalls?: boolean;
  onBallClick?: (ball: CricketBallView) => void;
};

export function CricketOverHistory({ overProgress, recentBallViews, overHistoryRows, canEditBalls = false, onBallClick }: Props) {
  return (
    <>
      <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <div style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Current Over</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {overProgress.length > 0 ? overProgress.map((ball) => (
              <div key={ball.id} style={{ width: 38, height: 38, borderRadius: '50%', background: ball.scoreType === 'wicket' ? '#fee2e2' : '#e2e8f0', color: ball.scoreType === 'wicket' ? '#b91c1c' : '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>
                {ball.code}
              </div>
            )) : <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No balls recorded in this over yet.</div>}
          </div>
        </div>
      </div>

      <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <div style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Recent Ball Events</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentBallViews.length > 0 ? recentBallViews.map((event) => (
              <button key={event.id} onClick={() => canEditBalls && onBallClick?.(event)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 12, background: 'hsl(var(--muted))', gap: 10, border: canEditBalls ? '1px solid hsl(var(--border))' : 'none', width: '100%', textAlign: 'left', cursor: canEditBalls ? 'pointer' : 'default' }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{event.overMarker}</span>
                <span style={{ fontSize: 14, fontWeight: 800 }}>{event.code}</span>
                <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', maxWidth: '55%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{event.description}</span>
              </button>
            )) : <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No recent ball events yet.</div>}
          </div>
          {canEditBalls && recentBallViews.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>Tap any recent ball to edit it.</div>
          )}
        </div>
      </div>

      <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <div style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Over History</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {overHistoryRows.length > 0 ? overHistoryRows.slice(0, 8).map((row) => (
              <div key={row.over} style={{ padding: '10px 12px', borderRadius: 12, background: 'hsl(var(--muted))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>Over {row.over}</span>
                  <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>{row.bowlerName ?? 'Bowler not recorded'}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {row.balls.map((ball, index) => (
                    <span key={`${row.over}-${index}`} style={{ minWidth: 28, height: 28, borderRadius: 999, background: '#0f172a', color: '#f8fafc', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>
                      {ball}
                    </span>
                  ))}
                </div>
              </div>
            )) : <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>Over history will appear as the innings grows.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
