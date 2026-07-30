import React from 'react';
import { TeamRow } from './types';

type Props = {
  status: 'planned' | 'ongoing' | 'completed';
  resultWinner: TeamRow | null;
  winnerScore: number;
  winnerWickets: number;
  lastWicketLabel: string | null;
};

export function CricketMatchResult({ status, resultWinner, winnerScore, winnerWickets, lastWicketLabel }: Props) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Match Result</h3>
        {status === 'completed' && resultWinner ? (
          <div style={{ padding: '18px 16px', borderRadius: 16, background: '#fef3c7', color: '#92400e' }}>
            <div style={{ fontSize: 14, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Winner</div>
            <div style={{ marginTop: 8, fontSize: 28, fontWeight: 900 }}>🏆 {resultWinner.name} Won</div>
            <div style={{ marginTop: 8, fontSize: 16, fontWeight: 700 }}>{winnerScore} / {winnerWickets}</div>
          </div>
        ) : status === 'completed' ? (
          <div style={{ padding: '18px 16px', borderRadius: 16, background: '#e0f2fe', color: '#075985' }}>
            <div style={{ fontSize: 14, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Result</div>
            <div style={{ marginTop: 8, fontSize: 28, fontWeight: 900 }}>Match Tied</div>
          </div>
        ) : (
          <div style={{ color: 'hsl(var(--muted-foreground))', fontSize: 14 }}>Finish the match to lock the winner card.</div>
        )}
        {lastWicketLabel && (
          <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 12, background: '#fee2e2', color: '#991b1b', fontSize: 13 }}>
            {lastWicketLabel}
          </div>
        )}
      </div>
    </div>
  );
}
