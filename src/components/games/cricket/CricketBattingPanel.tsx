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
    <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', overflow: 'hidden' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 900 }}>Batters</h3>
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
  const runs = stats?.runs_scored ?? 0;
  const balls = stats?.balls_faced ?? 0;
  const strikeRate = balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';

  return (
    <div style={{ padding: '14px', borderRadius: 12, background: live ? 'hsl(var(--primary) / 0.1)' : 'hsl(var(--muted))', border: live ? '1.5px solid hsl(var(--primary))' : '1px solid hsl(var(--border))' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'hsl(var(--muted-foreground))' }}>{label}</div>
          <div style={{ marginTop: 4, fontSize: 17, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {player?.member_name ?? 'Select batter'}{live && player ? ' *' : ''}
          </div>
        </div>
        <div style={{ fontSize: 24, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
          {runs}
          <span style={{ fontSize: 15, color: 'hsl(var(--muted-foreground))' }}> ({balls})</span>
        </div>
      </div>
      <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        <MiniStat label="4s" value={String(stats?.fours ?? 0)} />
        <MiniStat label="6s" value={String(stats?.sixes ?? 0)} />
        <MiniStat label="SR" value={strikeRate} />
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: '7px 8px', borderRadius: 8, background: 'color-mix(in srgb, hsl(var(--background)) 70%, transparent)', textAlign: 'center' }}>
      <div style={{ fontSize: 10, color: 'hsl(var(--muted-foreground))', fontWeight: 800 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 900 }}>{value}</div>
    </div>
  );
}
