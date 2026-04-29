import React from 'react';
import { CricketPlayerStatsRow, MemberRow } from './types';

type Props = {
  striker: MemberRow | null;
  nonStriker: MemberRow | null;
  strikerStats: CricketPlayerStatsRow | null;
  nonStrikerStats: CricketPlayerStatsRow | null;
};

export function CricketBattingPanel({ striker, nonStriker, strikerStats, nonStrikerStats }: Props) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Batting Panel</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <BatterCard label="Striker" player={striker} stats={strikerStats} live />
          <BatterCard label="Non Striker" player={nonStriker} stats={nonStrikerStats} live={false} />
        </div>
      </div>
    </div>
  );
}

function BatterCard({
  label,
  player,
  stats,
  live,
}: {
  label: string;
  player: MemberRow | null;
  stats: CricketPlayerStatsRow | null;
  live: boolean;
}) {
  return (
    <div style={{ padding: '14px', borderRadius: 14, background: live ? '#eff6ff' : 'var(--muted)', border: live ? '1.5px solid #93c5fd' : '1px solid var(--border)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{label}</div>
          <div style={{ marginTop: 4, fontSize: 17, fontWeight: 800 }}>{player?.member_name ?? 'Select batter'} {live && player ? '⭐' : ''}</div>
        </div>
        <div style={{ fontSize: 24, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
          {stats?.runs_scored ?? 0}
          <span style={{ fontSize: 15, color: 'var(--muted-foreground)' }}> ({stats?.balls_faced ?? 0})</span>
        </div>
      </div>
    </div>
  );
}
