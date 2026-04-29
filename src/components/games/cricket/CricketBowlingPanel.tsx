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
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Bowling Panel</h3>
        <div style={{ padding: '14px', borderRadius: 14, background: 'var(--muted)', border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Current Bowler</div>
          <div style={{ marginTop: 4, fontSize: 18, fontWeight: 800 }}>{currentBowler?.member_name ?? 'Select bowler'}</div>
          <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <Metric label="Overs" value={formatOversFromBalls(bowlerStats?.overs_bowled_balls ?? 0)} />
            <Metric label="Runs" value={String(bowlerStats?.runs_conceded ?? 0)} />
            <Metric label="Wickets" value={String(bowlerStats?.wickets_taken ?? 0)} />
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)', marginBottom: 8 }}>Bowler History</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {bowlerHistoryRows.length > 0 ? bowlerHistoryRows.slice(0, 6).map((row) => (
              <div key={`${row.over}-${row.bowlerName}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 10, background: 'var(--muted)' }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Over {row.over}</span>
                <span style={{ fontSize: 13 }}>{row.bowlerName}</span>
              </div>
            )) : <div style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>Bowler history will build as overs are completed.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800 }}>{value}</div>
    </div>
  );
}
