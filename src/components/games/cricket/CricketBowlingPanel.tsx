import React from 'react';
import { CricketPlayerStatsRow, MemberRow } from './types';

type Props = {
  currentBowler: MemberRow | null;
  bowlerStats: CricketPlayerStatsRow | null;
  bowlerHistoryRows: Array<{ over: string; bowlerName: string }>;
  formatOversFromBalls: (balls: number) => string;
};

export function CricketBowlingPanel({ currentBowler, bowlerStats, bowlerHistoryRows, formatOversFromBalls }: Props) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', overflow: 'hidden' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 900 }}>Bowler</h3>
        <div style={{ padding: '14px', borderRadius: 12, background: 'hsl(var(--muted))', border: '1px solid hsl(var(--border))' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' }}>Current Bowler</div>
          <div style={{ marginTop: 4, fontSize: 18, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentBowler?.member_name ?? 'Select bowler'}</div>
          <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            <Metric label="Overs" value={formatOversFromBalls(bowlerStats?.overs_bowled_balls ?? 0)} />
            <Metric label="Runs" value={String(bowlerStats?.runs_conceded ?? 0)} />
            <Metric label="Wickets" value={String(bowlerStats?.wickets_taken ?? 0)} />
          </div>
          <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <Metric label="Wides" value={String(bowlerStats?.wides ?? 0)} />
            <Metric label="No Balls" value={String(bowlerStats?.no_balls ?? 0)} />
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))', marginBottom: 8 }}>Bowler History</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {bowlerHistoryRows.length > 0 ? bowlerHistoryRows.slice(0, 6).map((row) => (
              <div key={`${row.over}-${row.bowlerName}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '8px 10px', borderRadius: 10, background: 'hsl(var(--muted))' }}>
                <span style={{ fontSize: 13, fontWeight: 800 }}>Over {row.over}</span>
                <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.bowlerName}</span>
              </div>
            )) : <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>Bowler history will build as overs are completed.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: '8px', borderRadius: 8, background: 'color-mix(in srgb, hsl(var(--background)) 70%, transparent)', textAlign: 'center' }}>
      <div style={{ fontSize: 10, color: 'hsl(var(--muted-foreground))', fontWeight: 800 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 900 }}>{value}</div>
    </div>
  );
}
