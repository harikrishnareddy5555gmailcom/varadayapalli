import React from 'react';
import { CricketPlayerStatsRow, CricketTeamScoreSummary, GameRow, MemberRow, TeamRow } from './types';

type Props = {
  game: GameRow;
  teams: TeamRow[];
  battingTeam: TeamRow | null;
  bowlingTeam: TeamRow | null;
  inningsRuns: number;
  inningsWickets: number;
  inningsOvers: string;
  runRate: string;
  timerLabel: string | null;
  striker: MemberRow | null;
  nonStriker: MemberRow | null;
  strikerStats: CricketPlayerStatsRow | null;
  nonStrikerStats: CricketPlayerStatsRow | null;
  currentBowler: MemberRow | null;
  bowlerStats: CricketPlayerStatsRow | null;
  teamSummaries: CricketTeamScoreSummary[];
  tieStatus: string | null;
};

export function CricketScoreboard({
  game,
  teams,
  battingTeam,
  bowlingTeam,
  inningsRuns,
  inningsWickets,
  inningsOvers,
  runRate,
  timerLabel,
  striker,
  nonStriker,
  strikerStats,
  nonStrikerStats,
  currentBowler,
  bowlerStats,
  teamSummaries,
  tieStatus,
}: Props) {
  const headerChipColor = game.status === 'ongoing' ? '#fca5a5' : '#cbd5e1';

  return (
    <>
      <div style={{ padding: '18px 18px 20px', color: '#e2e8f0', borderRadius: 20, background: 'linear-gradient(135deg, #07111f 0%, #102542 50%, #0b1728 100%)', border: '1px solid #1e3a5f' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#7dd3fc' }}>Live Cricket Match</div>
            <h3 style={{ margin: '6px 0 4px', fontSize: 24, fontWeight: 900 }}>{game.title}</h3>
            <div style={{ fontSize: 14, color: '#bfdbfe', fontWeight: 600 }}>
              {teams[0]?.name ?? 'Team A'} vs {teams[1]?.name ?? 'Team B'}
            </div>
          </div>
          <div style={{ textAlign: 'right', minWidth: 150 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 999, background: game.status === 'ongoing' ? '#ef444422' : '#334155', color: headerChipColor, fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {game.status === 'ongoing' ? 'Live' : game.status}
            </div>
            {timerLabel && <div style={{ marginTop: 8, fontSize: 24, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{timerLabel}</div>}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <InfoCard label="Venue" value={game.venue || 'Village Ground'} />
          <InfoCard label="Match Format" value={game.overs_limit ? `${game.overs_limit} Over Match` : 'Open Overs'} />
          <InfoCard label="Current Over" value={inningsOvers} />
          <InfoCard label="Target" value={game.target_score ? String(game.target_score) : 'Not set'} />
          <InfoCard label="Decision" value={tieStatus ?? (game.status === 'completed' ? 'Result locked' : 'In progress')} />
        </div>
      </div>

      <div style={{ padding: '22px 18px', color: '#f8fafc', borderRadius: 20, background: 'linear-gradient(135deg, #0f172a 0%, #111827 100%)', border: '1px solid #1f2937' }}>
        {!battingTeam || !bowlingTeam ? (
          <div style={{ textAlign: 'center', padding: '28px 12px', color: '#94a3b8' }}>
            Save batting team, bowling team, and active players to unlock the live scoreboard.
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: battingTeam.color_tag ?? '#7dd3fc' }}>{battingTeam.name}</div>
                <div style={{ marginTop: 4, fontSize: 52, lineHeight: 0.95, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                  {inningsRuns}<span style={{ color: '#64748b' }}>/{inningsWickets}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right', display: 'grid', gap: 8 }}>
                <Metric label="Overs" value={inningsOvers} />
                <Metric label="Run Rate" value={runRate} />
              </div>
            </div>
            <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <InfoCard label="Batting" value={battingTeam.name} dark />
              <InfoCard label="Bowling" value={bowlingTeam.name} dark />
              <InfoCard label="Target" value={game.target_score ? `${game.target_score} to win` : 'Set target if needed'} dark />
            </div>
            <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              <PlayerScoreCard label="Striker" player={striker} stats={strikerStats} active />
              <PlayerScoreCard label="Non Striker" player={nonStriker} stats={nonStrikerStats} />
              <BowlerScoreCard bowler={currentBowler} stats={bowlerStats} />
            </div>
            {teamSummaries.length > 0 && (
              <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
                {teamSummaries.map(summary => (
                  <div key={summary.teamId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: summary.isBatting ? '#1e3a8a66' : '#111c31', border: summary.isBatting ? '1px solid #60a5fa' : '1px solid #243041' }}>
                    <span style={{ fontSize: 13, fontWeight: 800 }}>{summary.teamName}{summary.isBatting ? ' batting' : ''}</span>
                    <span style={{ fontSize: 18, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{summary.runs}/{summary.wickets} <span style={{ fontSize: 12, color: '#94a3b8' }}>({summary.overs})</span></span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function formatOversFromBalls(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function InfoCard({ label, value, dark = false }: { label: string; value: string; dark?: boolean }) {
  return (
    <div style={{ padding: '12px 14px', borderRadius: 14, background: dark ? '#111c31' : '#0f2239', border: dark ? '1px solid #243041' : undefined }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#94a3b8' }}>{label}</div>
      <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700 }}>{value}</div>
    </div>
  );
}

function PlayerScoreCard({
  label,
  player,
  stats,
  active = false,
}: {
  label: string;
  player: MemberRow | null;
  stats: CricketPlayerStatsRow | null;
  active?: boolean;
}) {
  const runs = stats?.runs_scored ?? 0;
  const balls = stats?.balls_faced ?? 0;
  const boundaries = `${stats?.fours ?? 0}x4 ${stats?.sixes ?? 0}x6`;

  return (
    <div style={{ padding: '12px 14px', borderRadius: 14, background: active ? '#1e3a8a66' : '#111c31', border: active ? '1px solid #60a5fa' : '1px solid #243041' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: active ? '#93c5fd' : '#94a3b8', fontWeight: 900 }}>{label}</div>
          <div style={{ marginTop: 4, fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{player?.member_name ?? 'Select batter'}</div>
        </div>
        <div style={{ fontSize: 24, lineHeight: 1, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
          {runs}<span style={{ fontSize: 13, color: '#94a3b8' }}>({balls})</span>
        </div>
      </div>
      <div style={{ marginTop: 8, fontSize: 12, color: '#cbd5e1', fontWeight: 700 }}>{boundaries}</div>
    </div>
  );
}

function BowlerScoreCard({ bowler, stats }: { bowler: MemberRow | null; stats: CricketPlayerStatsRow | null }) {
  return (
    <div style={{ padding: '12px 14px', borderRadius: 14, background: '#111c31', border: '1px solid #243041' }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#94a3b8', fontWeight: 900 }}>Bowler</div>
      <div style={{ marginTop: 4, fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bowler?.member_name ?? 'Select bowler'}</div>
      <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: '#cbd5e1', fontWeight: 800 }}>
        <span>{formatOversFromBalls(stats?.overs_bowled_balls ?? 0)} ov</span>
        <span>{stats?.runs_conceded ?? 0} r</span>
        <span>{stats?.wickets_taken ?? 0} w</span>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#94a3b8' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800 }}>{value}</div>
    </div>
  );
}
