import React from 'react';
import { ChevronDown, Loader2, Minus, Pause, Play, Plus, RotateCcw, SlidersHorizontal, Share2, Sun, Award, Calculator, Cloud, CloudRain, Wind, Droplets, RefreshCw, Tv, Maximize2, Minimize2, Radio, MapPin } from 'lucide-react';
import { useWeather } from '../../../hooks/useWeather';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';

type GameRow = {
  id: string;
  title: string;
  venue: string | null;
  status: 'planned' | 'ongoing' | 'completed';
  target_score: number | null;
};

type TeamRow = {
  id: string;
  name: string;
  captain_name?: string | null;
  color_tag: string | null;
};

type MemberRow = {
  id: string;
  team_id: string;
  member_name: string;
  jersey_number: string | null;
  role?: string;
};

type ScoreRow = {
  id: string;
  team_id: string | null;
  points: number;
  description: string | null;
  score_type: string;
  batter_name?: string | null;
  bowler_name?: string | null;
  timestamp: string;
};

type KabaddiStateRow = {
  id: string; game_id: string; current_raider_member_id: string | null;
  current_defender_member_id: string | null; raid_timer_duration_seconds: number;
  raid_timer_started_at: string | null; raid_timer_paused_remaining_seconds: number;
  raid_timer_is_active: boolean; updated_at: string;
};

type CommentaryRow = {
  id: string;
  commentary: string;
  created_by: string;
  created_at: string;
};

type VillageMember = {
  user_id: string;
  full_name: string | null;
};

type ScoreAction = {
  label: string;
  points: number;
  type: string;
  color: string;
};

type KabaddiActionGroup = 'raid' | 'defense' | 'match';

const selectStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1.5px solid var(--border)',
  background: 'var(--background)',
  color: 'var(--foreground)',
  fontSize: 14,
};

const KABADDI_MANUAL_TYPES = [
  { value: 'raid', label: 'Raid' },
  { value: 'super_raid', label: 'Super Raid' },
  { value: 'bonus', label: 'Bonus' },
  { value: 'tackle', label: 'Tackle' },
  { value: 'super_tackle', label: 'Super Tackle' },
  { value: 'all_out', label: 'All Out' },
  { value: 'technical', label: 'Technical' },
  { value: 'penalty', label: 'Penalty' },
  { value: 'note', label: 'Note' },
];

function getKabaddiActionGroup(type: string): KabaddiActionGroup {
  if (['empty_raid', 'raid', 'super_raid', 'bonus'].includes(type)) return 'raid';
  if (['tackle', 'super_tackle'].includes(type)) return 'defense';
  return 'match';
}

function formatEventType(type: string): string {
  return type.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
}

function formatRaidSeconds(seconds: number): string {
  return `0:${String(Math.max(0, seconds)).padStart(2, '0')}`;
}

type Props = {
  game: GameRow;
  teams: TeamRow[];
  members: MemberRow[];
  scores: ScoreRow[];
  timerLabel: string | null;
  now: number;
  kabaddiState: KabaddiStateRow | null;
  selectedTeamId: string;
  setSelectedTeamId: (teamId: string) => void;
  canScores: boolean;
  canCommentary: boolean;
  actions: ScoreAction[];
  addScorePending: boolean;
  pendingScoreActionKey: string | null;
  onAction: (teamId: string, action: ScoreAction, meta?: { raiderName?: string | null; defenderName?: string | null }) => void;
  onKabaddiStatePatch: (patch: Partial<KabaddiStateRow>) => void;
  commentaryText: string;
  setCommentaryText: (value: string) => void;
  postCommentaryPending: boolean;
  onPostCommentary: () => void;
  commentary: CommentaryRow[];
  villageMembers: VillageMember[];
};

export function KabaddiMatchPage({
  game,
  teams,
  members,
  scores,
  timerLabel,
  now,
  kabaddiState,
  selectedTeamId,
  setSelectedTeamId,
  canScores,
  canCommentary,
  actions,
  addScorePending,
  pendingScoreActionKey,
  onAction,
  onKabaddiStatePatch,
  commentaryText,
  setCommentaryText,
  postCommentaryPending,
  onPostCommentary,
  commentary,
  villageMembers,
}: Props) {
  const teamTotals = React.useMemo(() => {
    const map = new Map<string, number>();
    teams.forEach(t => {
      const sum = scores.filter(score => score.team_id === t.id).reduce((s, score) => s + Number(score.points || 0), 0);
      map.set(t.id, sum);
    });
    return map;
  }, [teams, scores]);

  const getTeamTotal = React.useCallback((teamId: string) => teamTotals.get(teamId) ?? 0, [teamTotals]);

  const matchRankings = React.useMemo(() => {
    const ranked = teams
      .map(team => ({ team, total: getTeamTotal(team.id) }))
      .sort((a, b) => b.total - a.total);
    const topScore = ranked.length > 0 ? Math.max(...ranked.map(r => r.total)) : 0;
    const matchMax = Math.max(topScore, 1);
    const currentLeaders = teams.filter(team => getTeamTotal(team.id) === topScore && topScore > 0);
    const margin = ranked.length > 1 ? ranked[0].total - ranked[1].total : ranked[0]?.total ?? 0;
    const label = ranked.length > 1
      ? margin === 0
        ? 'Scores level'
        : `${ranked[0].team.name} leads by ${margin}`
      : ranked[0]
        ? `${ranked[0].team.name} ${ranked[0].total}`
        : 'No score yet';

    return { ranked, topScore, matchMax, currentLeaders, margin, label };
  }, [teams, getTeamTotal]);

  const maxScore = matchRankings.matchMax;
  const leadingScore = matchRankings.topScore;
  const leaders = matchRankings.currentLeaders;
  const rankedTeams = matchRankings.ranked;
  const leadLabel = matchRankings.label;

  const recentEvents = React.useMemo(() => scores.slice(0, 10), [scores]);
  const selectedTeam = teams.find(team => team.id === selectedTeamId) ?? null;

  const latestEventState = React.useMemo(() => {
    const latest = scores[0] ?? null;
    const team = latest ? (teams.find(t => t.id === latest.team_id) ?? null) : null;
    const label = latest
      ? `${team?.name ?? 'Match'} ${latest.points >= 0 ? '+' : ''}${latest.points} - ${latest.description || formatEventType(latest.score_type)}`
      : 'No scoring event yet';
    return { latest, team, label };
  }, [scores, teams]);

  const latestEvent = latestEventState.latest;
  const latestEventTeam = latestEventState.team;
  const latestEventLabel = latestEventState.label;

  const currentPlayers = React.useMemo(() => {
    const raider = members.find(member => member.id === kabaddiState?.current_raider_member_id) ?? null;
    const defender = members.find(member => member.id === kabaddiState?.current_defender_member_id) ?? null;
    return { raider, defender };
  }, [members, kabaddiState?.current_raider_member_id, kabaddiState?.current_defender_member_id]);

  const currentRaider = currentPlayers.raider;
  const currentDefender = currentPlayers.defender;

  const mvpStats = React.useMemo(() => {
    const raiderTotals = scores.reduce((map, score) => {
      const label = `${score.description ?? ''} ${score.score_type}`.toLowerCase();
      if (!score.batter_name || (!label.includes('raid') && !label.includes('bonus'))) return map;
      map.set(score.batter_name, (map.get(score.batter_name) ?? 0) + Number(score.points || 0));
      return map;
    }, new Map<string, number>());
    
    const raiders = Array.from(raiderTotals.entries())
      .map(([name, points]) => ({ name, points }))
      .sort((a, b) => b.points - a.points)
      .slice(0, 4);

    const firstOutEvent = [...scores].reverse().find(score => {
      const label = `${score.description ?? ''} ${score.score_type}`.toLowerCase();
      return label.includes('tackle') || label.includes('out');
    }) ?? null;
    
    const outLabel = firstOutEvent
      ? firstOutEvent.batter_name || firstOutEvent.bowler_name || firstOutEvent.description || 'First out recorded'
      : 'Not recorded yet';

    return { raiders, outLabel };
  }, [scores]);

  const topRaiders = mvpStats.raiders;
  const firstOutLabel = mvpStats.outLabel;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ padding: '18px', borderRadius: 20, background: 'linear-gradient(135deg, #1f1305 0%, #7c2d12 52%, #111827 100%)', color: '#fff7ed', border: '1px solid #9a3412' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#fdba74' }}>Live Kabaddi Match</div>
            <h3 style={{ margin: '6px 0 4px', fontSize: 24, fontWeight: 900 }}>{game.title}</h3>
            <div style={{ color: '#fed7aa', fontWeight: 700, fontSize: 13 }}>{game.venue || 'Village Ground'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ display: 'inline-flex', padding: '8px 12px', borderRadius: 999, background: game.status === 'ongoing' ? '#22c55e22' : '#ffffff22', color: game.status === 'ongoing' ? '#86efac' : '#e5e7eb', fontSize: 12, fontWeight: 900, textTransform: 'uppercase' }}>
              {game.status === 'ongoing' ? 'Live' : game.status}
            </div>
            {timerLabel && <div style={{ marginTop: 8, fontSize: 24, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{timerLabel}</div>}
          </div>
        </div>

        {teams.length === 0 ? (
          <div style={{ padding: 26, textAlign: 'center', color: '#fed7aa' }}>Add teams before starting the match.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: teams.length === 2 ? '1fr auto 1fr' : 'repeat(auto-fit, minmax(150px, 1fr))', gap: 14, alignItems: 'center' }}>
            {teams.map((team, index) => {
              const total = getTeamTotal(team.id);
              const color = team.color_tag ?? (index === 0 ? '#38bdf8' : '#fb7185');
              const selected = selectedTeamId === team.id;
              const leading = leaders.some(leader => leader.id === team.id);
              return (
                <React.Fragment key={team.id}>
                  {index === 1 && teams.length === 2 && <div style={{ textAlign: 'center', fontWeight: 900, color: '#fdba74' }}>VS</div>}
                  <button
                    onClick={() => setSelectedTeamId(team.id)}
                    style={{ textAlign: teams.length === 2 && index === 1 ? 'right' : 'left', padding: 16, borderRadius: 16, border: selected ? `2px solid ${color}` : '1px solid #ffffff22', background: selected ? '#ffffff18' : '#02061766', color: '#fff', cursor: 'pointer' }}
                  >
                    {leading && <div style={{ marginBottom: 4, color: '#fde68a', fontSize: 11, fontWeight: 900, letterSpacing: '0.12em' }}>LEADING</div>}
                    <div style={{ color, fontSize: 13, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{team.name}</div>
                    <div style={{ marginTop: 6, fontSize: 52, lineHeight: 0.95, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{total}</div>
                    {team.captain_name && <div style={{ marginTop: 6, color: '#fed7aa', fontSize: 12 }}>Captain: {team.captain_name}</div>}
                    <div style={{ marginTop: 10, height: 5, borderRadius: 999, background: '#ffffff1f', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${Math.round((total / maxScore) * 100)}%`, background: color }} />
                    </div>
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {teams.length > 0 && (
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            <KabaddiInfoTile label="Scoring Team" value={selectedTeam?.name ?? 'Select team'} accent={selectedTeam?.color_tag ?? '#fdba74'} />
            <KabaddiInfoTile label="Lead" value={leadLabel} accent="#fde68a" />
            <KabaddiInfoTile label="Latest Event" value={latestEventLabel} accent={latestEventTeam?.color_tag ?? '#fdba74'} />
            <KabaddiInfoTile label="Events" value={String(scores.length)} accent="#86efac" />
          </div>
        )}
      </div>

      <KabaddiTVPanel
        teams={teams}
        members={members}
        scores={scores}
        timerLabel={timerLabel}
        currentRaider={currentRaider}
        currentDefender={currentDefender}
        latestEventLabel={latestEventLabel}
        leadLabel={leadLabel}
        topRaiders={topRaiders}
        firstOutLabel={firstOutLabel}
        game={game}
      />

      <KabaddiMatchUtilities
        game={game}
        teams={teams}
        selectedTeamId={selectedTeamId}
        scores={scores}
        members={members}
        topRaiders={topRaiders}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <KabaddiControls
          teams={teams}
          members={members}
          kabaddiState={kabaddiState}
          selectedTeamId={selectedTeamId}
          setSelectedTeamId={setSelectedTeamId}
          canScores={canScores && game.status === 'ongoing'}
          actions={actions}
          pending={addScorePending}
          pendingScoreActionKey={pendingScoreActionKey}
          onAction={onAction}
          onKabaddiStatePatch={onKabaddiStatePatch}
        />
        <KabaddiRaidTimer canControl={canScores && game.status === 'ongoing'} state={kabaddiState} now={now} onPatch={onKabaddiStatePatch} />
        <KabaddiMomentum teams={teams} scores={scores} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <KabaddiRecentEvents teams={teams} events={recentEvents} />
        <KabaddiCommentary
          canCommentary={canCommentary}
          commentaryText={commentaryText}
          setCommentaryText={setCommentaryText}
          pending={postCommentaryPending}
          onPost={onPostCommentary}
          commentary={commentary}
          villageMembers={villageMembers}
        />
      </div>
    </div>
  );
}

function KabaddiMatchUtilities({
  game,
  teams,
  selectedTeamId,
  scores,
  members,
  topRaiders,
}: {
  game: GameRow;
  teams: TeamRow[];
  selectedTeamId: string;
  scores: ScoreRow[];
  members: MemberRow[];
  topRaiders: Array<{ name: string; points: number }>;
}) {
  const getTeamTotal = (teamId: string) =>
    scores.filter(score => score.team_id === teamId).reduce((sum, score) => sum + Number(score.points || 0), 0);

  const shareScore = () => {
    let text = `🤼 ${game.title}\n`;
    if (game.venue) text += `📍 Venue: ${game.venue}\n`;
    
    teams.forEach(t => {
      text += `${t.id === selectedTeamId ? '🤼 ' : '🛡️ '}${t.name}: ${getTeamTotal(t.id)} pts\n`;
    });

    if (game.target_score) {
      text += `🎯 Target Score: ${game.target_score} pts\n`;
      const leadingScore = Math.max(...teams.map(t => getTeamTotal(t.id)));
      const leader = teams.find(t => getTeamTotal(t.id) === leadingScore);
      if (leader && leadingScore < game.target_score) {
        text += `👉 ${leader.name} needs ${game.target_score - leadingScore} pts to win!\n`;
      }
    }
    
    if (game.status === 'completed') {
      text += `🏆 Match Completed!`;
      const leadingScore = Math.max(...teams.map(t => getTeamTotal(t.id)));
      const winner = teams.find(t => getTeamTotal(t.id) === leadingScore);
      if (winner) text += ` Winner: ${winner.name}`;
      else text += ` Match Tied!`;
    } else {
      text += `⚡ Live on Village Connect!`;
    }

    navigator.clipboard.writeText(text);
    toast.success('Match summary copied!');
  };

  const hasTarget = !!game.target_score && game.status === 'ongoing';
  const leadingScore = Math.max(...teams.map(t => getTeamTotal(t.id)), 0);
  const runsNeeded = game.target_score ? Math.max(0, game.target_score - leadingScore) : 0;
  
  const raidEvents = scores.filter(s => ['raid', 'super_raid', 'bonus'].includes(s.score_type));
  const totalRaidPoints = raidEvents.reduce((sum, s) => sum + Number(s.points || 0), 0);
  const avgRaidPoints = raidEvents.length > 0 ? (totalRaidPoints / raidEvents.length).toFixed(1) : '0.0';

  // Weather Hook
  const { weather, loading: weatherLoading, refresh: refreshWeather } = useWeather(game.venue ?? '');
  
  // Custom Mat setup
  const [customMat, setCustomMat] = React.useState(() => {
    return localStorage.getItem(`mat_kabaddi_${game.id}`) || 'Standard Synthetic';
  });
  const [isEditingMat, setIsEditingMat] = React.useState(false);

  const saveMat = (val: string) => {
    setCustomMat(val);
    localStorage.setItem(`mat_kabaddi_${game.id}`, val);
    setIsEditingMat(false);
  };

  React.useEffect(() => {
    const handleStorage = () => {
      setCustomMat(localStorage.getItem(`mat_kabaddi_${game.id}`) || 'Standard Synthetic');
    };
    window.addEventListener('storage', handleStorage);
    const interval = setInterval(handleStorage, 2000);
    return () => {
      window.removeEventListener('storage', handleStorage);
      clearInterval(interval);
    };
  }, [game.id]);

  // Memoize topDefenders calculation
  const topDefenders = React.useMemo(() => {
    const defenderTotals = scores.reduce((map, score) => {
      const label = `${score.description ?? ''} ${score.score_type}`.toLowerCase();
      if (!score.bowler_name || (!label.includes('tackle') && !label.includes('defense') && score.score_type !== 'tackle')) return map;
      map.set(score.bowler_name, (map.get(score.bowler_name) ?? 0) + Number(score.points || 0));
      return map;
    }, new Map<string, number>());
    
    return Array.from(defenderTotals.entries())
      .map(([name, points]) => ({ name, points }))
      .sort((a, b) => b.points - a.points)
      .slice(0, 3);
  }, [scores]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
        <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--foreground)' }}>
          <Calculator size={16} style={{ color: '#f97316' }} /> Target Calculator
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: 'var(--muted-foreground)' }}>Avg Points per Raid Event</span>
            <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{avgRaidPoints} pts</span>
          </div>
          {hasTarget && (
            <>
              <div style={{ height: '1px', background: 'var(--border)', margin: '4px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Target Score</span>
                <span style={{ fontWeight: 800 }}>{game.target_score} pts</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Points Needed (Leader)</span>
                <span style={{ fontWeight: 800, color: '#e11d48' }}>{runsNeeded} pts</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sun size={16} style={{ color: '#eab308' }} /> Ground & Weather
            </h4>
            <button 
              onClick={refreshWeather}
              title="Refresh Weather"
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--muted-foreground)' }}
            >
              <RefreshCw size={12} className={weatherLoading ? 'animate-spin' : ''} />
            </button>
          </div>
          {weatherLoading ? (
            <div style={{ fontSize: 12, color: 'var(--muted-foreground)', padding: '10px 0' }}>Loading weather...</div>
          ) : weather ? (
            <div style={{ gridTemplateColumns: '1fr 1fr', display: 'grid', gap: 10, fontSize: 12, color: 'var(--muted-foreground)' }}>
              <div>🌡️ Temp: <strong style={{ color: 'var(--foreground)' }}>{weather.temp}°C ({weather.condition})</strong></div>
              <div>Arena: <strong style={{ color: 'var(--foreground)' }}>Indoor Stadium</strong></div>
              <div>🤼 Mat: {isEditingMat ? (
                <input
                  defaultValue={customMat}
                  onBlur={(e) => saveMat(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveMat(e.currentTarget.value)}
                  autoFocus
                  style={{
                    padding: '2px 4px',
                    borderRadius: 4,
                    border: '1px solid var(--primary)',
                    background: 'var(--background)',
                    color: 'var(--foreground)',
                    fontSize: 11,
                    width: 80
                  }}
                />
              ) : (
                <strong 
                  onClick={() => setIsEditingMat(true)}
                  style={{ color: 'var(--foreground)', cursor: 'pointer', borderBottom: '1px dashed var(--muted-foreground)' }}
                >
                  {customMat}
                </strong>
              )}</div>
              <div>💧 Humidity: <strong style={{ color: 'var(--foreground)' }}>{weather.humidity}%</strong></div>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--muted-foreground)', padding: '10px 0' }}>Weather data unavailable</div>
          )}
        </div>
        <button
          onClick={shareScore}
          className="active:scale-95 transition-transform duration-100 cursor-pointer"
          style={{
            marginTop: 14,
            padding: '10px',
            borderRadius: 10,
            background: 'var(--primary)',
            color: 'var(--primary-foreground)',
            fontWeight: 800,
            fontSize: 13,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6
          }}
        >
          <Share2 size={14} /> Quick Share Score Summary
        </button>
      </div>

      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
        <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Award size={16} style={{ color: '#8b5cf6' }} /> Top Performers (MVP Candidates)
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, color: 'var(--muted-foreground)', textTransform: 'uppercase', marginBottom: 4 }}>Top Raiders</div>
            {topRaiders.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontStyle: 'italic' }}>No raider points yet</span>
            ) : (
              topRaiders.map((raider, i) => (
                <div key={raider.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                  <span>{i + 1}. {raider.name}</span>
                  <span style={{ fontWeight: 800, color: 'var(--primary)' }}>{raider.points} pts</span>
                </div>
              ))
            )}
          </div>
          <div style={{ height: '1px', background: 'var(--border)', margin: '4px 0' }} />
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, color: 'var(--muted-foreground)', textTransform: 'uppercase', marginBottom: 4 }}>Top Defenders</div>
            {topDefenders.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontStyle: 'italic' }}>No tackle points yet</span>
            ) : (
              topDefenders.map((defender, i) => (
                <div key={defender.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                  <span>{i + 1}. {defender.name}</span>
                  <span style={{ fontWeight: 800, color: '#16a34a' }}>{defender.points} pts</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KabaddiInfoTile({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div style={{ padding: '11px 12px', borderRadius: 12, background: '#02061766', border: `1px solid ${accent}55`, minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: accent, letterSpacing: '0.1em', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ marginTop: 4, fontSize: 13, fontWeight: 900, color: '#fff7ed', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  );
}

function KabaddiTVPanel({
  teams,
  members,
  scores,
  timerLabel,
  currentRaider,
  currentDefender,
  latestEventLabel,
  leadLabel,
  topRaiders,
  firstOutLabel,
  game,
}: {
  teams: TeamRow[];
  members: MemberRow[];
  scores: ScoreRow[];
  timerLabel: string | null;
  currentRaider: MemberRow | null;
  currentDefender: MemberRow | null;
  latestEventLabel: string;
  leadLabel: string;
  topRaiders: Array<{ name: string; points: number }>;
  firstOutLabel: string;
  game: GameRow;
}) {
  const [tvMode, setTvMode] = React.useState(false);
  const teamTotal = (teamId: string) => scores.filter(score => score.team_id === teamId).reduce((sum, score) => sum + Number(score.points || 0), 0);
  const substitutes = members.filter(member => member.role === 'substitute');

  // Parse location
  const venueParts = (game.venue ?? '').split('|');
  const venueName = venueParts[0]?.trim() || 'Village Ground';
  const locationCity = venueParts[1]?.trim() || '';

  return (
    <>
      <div 
        className="glass-premium"
        style={{ 
          borderRadius: 20, 
          overflow: 'hidden', 
          background: 'linear-gradient(145deg, #0f0b06 0%, #1c0e03 50%, #0c0703 100%)', 
          color: '#fff', 
          border: '1.5px solid #7c2d12',
          boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
          position: 'relative'
        }}
      >
        {/* Glow effect */}
        <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'radial-gradient(circle, rgba(249, 115, 22, 0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />

        {/* Score header band */}
        <div style={{ padding: '16px 20px', display: 'grid', gridTemplateColumns: teams.length === 2 ? '1fr auto 1fr' : 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, alignItems: 'center', background: 'rgba(255, 255, 255, 0.02)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          {teams.map((team, index) => {
            const color = team.color_tag ?? (index === 0 ? '#38bdf8' : '#fb7185');
            const alignRight = teams.length === 2 && index === 1;
            return (
              <React.Fragment key={team.id}>
                {index === 1 && teams.length === 2 && (
                  <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 10, fontWeight: 950, color: '#f97316', letterSpacing: '0.12em' }}>VS</span>
                    <button 
                      onClick={() => setTvMode(true)}
                      title="Launch TV Widescreen Scoreboard"
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 8px', color: '#fbbf24', fontSize: 10, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      <Tv size={12} /> TV MODE
                    </button>
                  </div>
                )}
                <div style={{ textAlign: alignRight ? 'right' : 'left' }}>
                  <div style={{ fontSize: 11, color, fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{team.name}</div>
                  <div style={{ marginTop: 2, fontSize: 44, lineHeight: 0.95, fontWeight: 950, fontVariantNumeric: 'tabular-nums', textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>{teamTotal(team.id)}</div>
                </div>
              </React.Fragment>
            );
          })}
        </div>

        {/* Info grids */}
        <div style={{ padding: '14px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, background: 'rgba(0,0,0,0.2)' }}>
          <BroadcastTile label="Match Time" value={timerLabel ?? '--:--'} />
          <BroadcastTile label="Current Raider" value={currentRaider ? `${currentRaider.member_name}${currentRaider.jersey_number ? ` #${currentRaider.jersey_number}` : ''}` : 'Select raider'} />
          <BroadcastTile label="Out / Defender" value={currentDefender?.member_name ?? firstOutLabel} />
          <BroadcastTile label="Lead" value={leadLabel} />
        </div>

        {/* bottom ticker */}
        <div style={{ padding: '12px 18px', display: 'grid', gridTemplateColumns: 'minmax(180px, 1.4fr) minmax(160px, 1fr)', gap: 14, background: 'rgba(0,0,0,0.4)', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: '#f97316', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase' }}>LATEST SCORE EVENT</div>
            <div style={{ marginTop: 4, fontSize: 13, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#fed7aa' }}>{latestEventLabel}</div>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 9, color: '#38bdf8', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase' }}>TOP RAID PERFORMANCE</div>
            <div style={{ marginTop: 4, display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {topRaiders.length > 0 ? topRaiders.map(raider => (
                <span key={raider.name} style={{ flex: '0 0 auto', padding: '3px 8px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', fontSize: 11, fontWeight: 800, border: '1px solid rgba(255,255,255,0.04)' }}>{raider.name} {raider.points}p</span>
              )) : <span style={{ color: '#64748b', fontSize: 11 }}>No points yet</span>}
            </div>
          </div>
        </div>

        {/* Substitutes footer */}
        {substitutes.length > 0 && (
          <div style={{ padding: '10px 18px', display: 'flex', gap: 8, alignItems: 'center', overflowX: 'auto', background: 'rgba(0,0,0,0.5)', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <span style={{ flex: '0 0 auto', fontSize: 10, color: '#eab308', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Substitutes:</span>
            {substitutes.map(member => {
              const team = teams.find(entry => entry.id === member.team_id);
              return (
                <span key={member.id} style={{ flex: '0 0 auto', padding: '3px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', color: team?.color_tag ?? '#e5e7eb', fontSize: 11, fontWeight: 800 }}>
                  {member.member_name}{member.jersey_number ? ` #${member.jersey_number}` : ''}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Full-screen overlay cast panel */}
      {tvMode && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(3, 2, 1, 0.97)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
            backdropFilter: 'blur(16px)'
          }}
        >
          {/* Top Bar controls */}
          <div style={{ width: '100%', maxWidth: 1100, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Radio size={20} className="text-orange-500 animate-pulse" />
              <span style={{ fontWeight: 900, letterSpacing: '0.12em', color: '#fff', fontSize: 16 }}>KABADDI BROADCAST CONSOLE</span>
            </div>
            <button 
              onClick={() => setTvMode(false)}
              className="active:scale-95 transition-transform duration-100 bg-slate-800 text-white rounded-10 font-bold p-2 hover:bg-slate-700 cursor-pointer display-flex items-center gap-6"
              style={{ border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Minimize2 size={16} /> CLOSE OVERLAY
            </button>
          </div>

          {/* Main TV Graphic Panel */}
          <div 
            style={{
              width: '100%',
              maxWidth: 1100,
              aspectRatio: '16/9',
              background: '#050301',
              borderRadius: 24,
              border: '4px solid #7c2d12',
              boxShadow: '0 25px 60px -15px rgba(0,0,0,0.9)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: 40,
              backgroundImage: 'radial-gradient(circle at 50% 30%, #3e1b0d 0%, #050301 80%)',
              overflow: 'hidden'
            }}
          >
            {/* Ambient scanlines/grid */}
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.25) 50%)', backgroundSize: '100% 4px', zIndex: 1, pointerEvents: 'none' }} />

            <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
              {/* Upper row: Match details */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span style={{ background: '#f97316', color: '#fff', fontSize: 11, fontWeight: 950, padding: '4px 10px', borderRadius: 6, letterSpacing: '0.12em', display: 'inline-flex', alignItems: 'center', gap: 4, textTransform: 'uppercase', boxShadow: '0 0 12px rgba(249, 115, 22, 0.4)' }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff', animation: 'pulse 1s infinite' }} /> LIVE RAID
                  </span>
                  <h1 style={{ margin: '12px 0 4px', fontSize: 38, fontWeight: 950, letterSpacing: '-0.03em', color: '#fff', textShadow: '0 4px 8px rgba(0,0,0,0.6)' }}>{game.title}</h1>
                  <div style={{ fontSize: 16, color: '#fdba74', fontWeight: 800 }}>📍 {venueName} {locationCity ? `· ${locationCity}` : ''}</div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 14, color: '#94a3b8', fontWeight: 800, letterSpacing: '0.05em' }}>ARENA CLIMATE</div>
                  <div style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', padding: '8px 14px', borderRadius: 12, marginTop: 8, fontSize: 13, color: '#fff', fontWeight: 800 }}>
                    Indoor Synthetic Mat
                  </div>
                </div>
              </div>

              {/* Lower row: Score overlay */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Ticker bar */}
                <div style={{ display: 'flex', background: 'linear-gradient(90deg, #7c2d12, #1c0a03)', borderLeft: '5px solid #f97316', padding: '12px 20px', borderRadius: 12, justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 15px rgba(0,0,0,0.4)' }}>
                  <span style={{ fontSize: 15, fontWeight: 900, color: '#fef08a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {latestEventLabel}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 900, color: '#f97316', letterSpacing: '0.05em' }}>
                    {leadLabel}
                  </span>
                </div>

                {/* Score panel */}
                {teams.length >= 2 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 24, background: 'rgba(15, 10, 5, 0.95)', border: '2px solid rgba(249, 115, 22, 0.15)', borderRadius: 20, padding: '24px 32px', alignItems: 'center', boxShadow: '0 20px 40px rgba(0,0,0,0.8)' }}>
                    
                    {/* Left team */}
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 950, color: teams[0].color_tag ?? '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{teams[0].name}</div>
                      <div style={{ marginTop: 6, fontSize: 62, fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff' }}>{teamTotal(teams[0].id)}</div>
                    </div>

                    {/* Timer Circle */}
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 20px' }}>
                      <div style={{ fontSize: 11, color: '#f97316', fontWeight: 900, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>RAID TIME</div>
                      <div style={{ fontSize: 32, fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff', background: 'rgba(249, 115, 22, 0.12)', border: '2px dashed #f97316', borderRadius: 999, width: 80, height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 20px rgba(249, 115, 22, 0.2)' }}>
                        {timerLabel || '0:30'}
                      </div>
                    </div>

                    {/* Right team */}
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 14, fontWeight: 950, color: teams[1].color_tag ?? '#fb7185', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{teams[1].name}</div>
                      <div style={{ marginTop: 6, fontSize: 62, fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff' }}>{teamTotal(teams[1].id)}</div>
                    </div>

                  </div>
                ) : (
                  <div style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>Waiting for teams configuration...</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function BroadcastTile({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ marginTop: 4, fontSize: 14, fontWeight: 950, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#fff' }}>{value}</div>
    </div>
  );
}

function KabaddiControls({
  teams,
  members,
  kabaddiState,
  selectedTeamId,
  setSelectedTeamId,
  canScores,
  actions,
  pending,
  pendingScoreActionKey,
  onAction,
  onKabaddiStatePatch,
}: {
  teams: TeamRow[];
  members: MemberRow[];
  kabaddiState: KabaddiStateRow | null;
  selectedTeamId: string;
  setSelectedTeamId: (teamId: string) => void;
  canScores: boolean;
  actions: ScoreAction[];
  pending: boolean;
  pendingScoreActionKey: string | null;
  onAction: (teamId: string, action: ScoreAction, meta?: { raiderName?: string | null; defenderName?: string | null }) => void;
  onKabaddiStatePatch: (patch: Partial<KabaddiStateRow>) => void;
}) {
  const [activeGroup, setActiveGroup] = React.useState<KabaddiActionGroup>('raid');
  const [showManualEntry, setShowManualEntry] = React.useState(false);
  const [manualType, setManualType] = React.useState('raid');
  const [manualPoints, setManualPoints] = React.useState('');
  const [manualDescription, setManualDescription] = React.useState('');
  
  // Validation State
  const [validationError, setValidationError] = React.useState('');

  const visibleActions = actions.filter(action => getKabaddiActionGroup(action.type) === activeGroup);
  const selectedTeam = teams.find(team => team.id === selectedTeamId) ?? null;
  const selectedColor = selectedTeam?.color_tag ?? '#f97316';
  const selectedRaider = members.find(member => member.id === kabaddiState?.current_raider_member_id) ?? null;
  const selectedDefender = members.find(member => member.id === kabaddiState?.current_defender_member_id) ?? null;
  const selectedTeamMembers = members.filter(member => member.team_id === selectedTeamId);

  const handleActionClick = (action: ScoreAction) => {
    const isRaidAction = getKabaddiActionGroup(action.type) === 'raid';
    if (isRaidAction && !kabaddiState?.current_raider_member_id) {
      setValidationError('Please select current raider');
      return;
    }
    setValidationError('');
    onAction(selectedTeamId, action, {
      raiderName: selectedRaider?.member_name ?? null,
      defenderName: selectedDefender?.member_name ?? null,
    });
  };

  const addManualEvent = () => {
    const points = Number(manualPoints);
    if (!selectedTeamId || manualPoints.trim() === '' || !Number.isFinite(points)) return;
    
    const isRaidAction = manualType === 'raid' || manualType === 'super_raid' || manualType === 'bonus';
    if (isRaidAction && !kabaddiState?.current_raider_member_id) {
      setValidationError('Please select current raider');
      return;
    }
    
    setValidationError('');
    const selectedType = KABADDI_MANUAL_TYPES.find(option => option.value === manualType);
    const typeLabel = selectedType?.label ?? manualType.replace('_', ' ');
    onAction(selectedTeamId, {
      label: manualDescription.trim() || `${points >= 0 ? '+' : ''}${points} ${typeLabel}`,
      points,
      type: manualType,
      color: manualType === 'penalty' ? '#ef4444' : '#0f766e',
    }, {
      raiderName: selectedRaider?.member_name ?? null,
      defenderName: selectedDefender?.member_name ?? null,
    });
    setManualPoints('');
    setManualDescription('');
  };

  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Kabaddi Score Entry</h3>
          {selectedTeam && (
            <div style={{ padding: '6px 10px', borderRadius: 999, background: `${selectedColor}18`, color: selectedColor, border: `1px solid ${selectedColor}55`, fontSize: 12, fontWeight: 900 }}>
              Scoring: {selectedTeam.name}
            </div>
          )}
        </div>
        {!canScores ? (
          <div style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>Start the match to update Kabaddi scores.</div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {teams.map(team => {
                const color = team.color_tag ?? '#f97316';
                const active = selectedTeamId === team.id;
                return (
                  <button
                    key={team.id}
                    onClick={() => setSelectedTeamId(team.id)}
                    className="active:scale-95 transition-transform duration-100 cursor-pointer"
                    style={{ padding: '8px 12px', borderRadius: 999, border: `1.5px solid ${color}`, background: active ? color : 'transparent', color: active ? '#fff' : color, fontWeight: 800 }}
                  >
                    {team.name}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
              <Field label="Current Raider">
                <select
                  style={{
                    ...selectStyle,
                    borderColor: validationError ? 'var(--destructive)' : undefined,
                    boxShadow: validationError ? '0 0 0 1px var(--destructive)' : undefined,
                  }}
                  value={kabaddiState?.current_raider_member_id ?? ''}
                  onChange={e => {
                    onKabaddiStatePatch({ current_raider_member_id: e.target.value || null });
                    if (e.target.value) setValidationError('');
                  }}
                >
                  <option value="">Select raider</option>
                  {selectedTeamMembers.map(member => (
                    <option key={member.id} value={member.id}>{member.member_name}{member.jersey_number ? ` #${member.jersey_number}` : ''}</option>
                  ))}
                </select>
                {validationError && <span style={{ fontSize: 11, color: 'var(--destructive)', fontWeight: 600, marginTop: 2 }}>{validationError}</span>}
              </Field>
              <Field label="Out / Defender">
                <select
                  style={selectStyle}
                  value={kabaddiState?.current_defender_member_id ?? ''}
                  onChange={e => onKabaddiStatePatch({ current_defender_member_id: e.target.value || null })}
                >
                  <option value="">Optional</option>
                  {members.filter(member => member.team_id !== selectedTeamId).map(member => (
                    <option key={member.id} value={member.id}>{member.member_name}{member.jersey_number ? ` #${member.jersey_number}` : ''}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
              {([
                ['raid', 'Raid'],
                ['defense', 'Defense'],
                ['match', 'Match'],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setActiveGroup(value)}
                  className="active:scale-95 transition-transform duration-100 cursor-pointer"
                  style={{
                    minHeight: 42,
                    borderRadius: 10,
                    border: activeGroup === value ? '1.5px solid #f97316' : '1px solid var(--border)',
                    background: activeGroup === value ? '#ffedd5' : 'var(--background)',
                    color: activeGroup === value ? '#c2410c' : 'var(--foreground)',
                    fontWeight: 900,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', gap: 8 }}>
              {visibleActions.map(action => {
                const isPressed = pendingScoreActionKey === `${action.type}:${action.points}`;
                return (
                  <button
                    key={`${action.type}-${action.points}`}
                    onClick={() => handleActionClick(action)}
                    disabled={!selectedTeamId}
                    className="active:scale-95 transition-transform duration-100 cursor-pointer"
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, padding: '12px 8px', borderRadius: 12, border: `1.5px solid ${action.color}55`, background: `${action.color}18`, color: action.color, fontWeight: 900, cursor: !selectedTeamId ? 'not-allowed' : 'pointer', opacity: !selectedTeamId ? 0.55 : 1 }}
                  >
                    {isPressed && <Loader2 size={15} className="animate-spin" />}
                    {action.label}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button
                onClick={() => setShowManualEntry(prev => !prev)}
                className="active:scale-98 transition-transform duration-100 cursor-pointer"
                style={{ width: '100%', minHeight: 42, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', fontWeight: 900 }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><SlidersHorizontal size={16} /> Manual Kabaddi Entry</span>
                <ChevronDown size={16} style={{ transform: showManualEntry ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
              </button>
              {showManualEntry && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) minmax(90px, 0.7fr)', gap: 10 }}>
                    <Field label="Event Type">
                      <select style={selectStyle} value={manualType} onChange={e => setManualType(e.target.value)}>
                        {KABADDI_MANUAL_TYPES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </Field>
                    <Field label="Points">
                      <input
                        type="number"
                        value={manualPoints}
                        onChange={e => setManualPoints(e.target.value)}
                        style={selectStyle}
                      />
                    </Field>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) auto', gap: 10, marginTop: 10 }}>
                    <input
                      value={manualDescription}
                      onChange={e => setManualDescription(e.target.value)}
                      placeholder="Description"
                      style={selectStyle}
                    />
                    <button
                      onClick={addManualEvent}
                      disabled={!selectedTeamId || manualPoints.trim() === ''}
                      className="active:scale-95 transition-transform duration-100 cursor-pointer"
                      style={{ padding: '10px 16px', borderRadius: 10, border: 'none', background: '#7c2d12', color: '#fff', fontWeight: 900, cursor: !selectedTeamId || manualPoints.trim() === '' ? 'not-allowed' : 'pointer', opacity: !selectedTeamId || manualPoints.trim() === '' ? 0.55 : 1 }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
      {children}
    </div>
  );
}

function KabaddiRaidTimer({
  canControl,
  state,
  now: _now,
  onPatch,
}: {
  canControl: boolean;
  state: KabaddiStateRow | null;
  now: number;
  onPatch: (patch: Partial<KabaddiStateRow>) => void;
}) {
  const [localPatch, setLocalPatch] = React.useState<Partial<KabaddiStateRow> | null>(null);
  const [manualSecondsDraft, setManualSecondsDraft] = React.useState('');
  const [localNow, setLocalNow] = React.useState(() => Date.now());
  const effectiveState = localPatch ? ({ ...(state ?? {}), ...localPatch } as KabaddiStateRow) : state;
  const duration = effectiveState?.raid_timer_duration_seconds ?? 30;
  const startedAt = effectiveState?.raid_timer_started_at ? new Date(effectiveState.raid_timer_started_at).getTime() : null;
  const elapsed = effectiveState?.raid_timer_is_active && startedAt ? Math.max(0, Math.floor((localNow - startedAt) / 1000)) : 0;
  const secondsLeft = effectiveState?.raid_timer_is_active
    ? Math.max(0, duration - elapsed)
    : (effectiveState?.raid_timer_paused_remaining_seconds ?? duration);
  const running = !!effectiveState?.raid_timer_is_active && secondsLeft > 0;
  const manualSeconds = Math.max(0, Math.min(180, Math.round(Number(manualSecondsDraft) || 0)));

  React.useEffect(() => {
    if (!effectiveState?.raid_timer_is_active) return;
    const id = window.setInterval(() => setLocalNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [effectiveState?.raid_timer_is_active, effectiveState?.raid_timer_started_at]);

  React.useEffect(() => {
    setLocalPatch(null);
  }, [state?.updated_at]);

  const applyPatch = (patch: Partial<KabaddiStateRow>) => {
    setLocalNow(Date.now());
    setLocalPatch(current => ({ ...(current ?? {}), ...patch }));
    onPatch(patch);
  };

  React.useEffect(() => {
    if (effectiveState?.raid_timer_is_active && secondsLeft === 0) {
      applyPatch({ raid_timer_is_active: false, raid_timer_paused_remaining_seconds: 0, raid_timer_started_at: null });
    }
  }, [secondsLeft, effectiveState?.raid_timer_is_active]);

  const startRaid = () => {
    const remaining = secondsLeft > 0 ? secondsLeft : duration;
    const startedIso = new Date().toISOString();
    setLocalNow(Date.now());
    applyPatch({
      raid_timer_duration_seconds: remaining,
      raid_timer_paused_remaining_seconds: remaining,
      raid_timer_started_at: startedIso,
      raid_timer_is_active: true,
    });
  };

  const pauseRaid = () => {
    applyPatch({
      raid_timer_is_active: false,
      raid_timer_started_at: null,
      raid_timer_paused_remaining_seconds: secondsLeft,
    });
  };

  const resetRaid = (seconds = 30) => {
    applyPatch({
      raid_timer_duration_seconds: seconds,
      raid_timer_paused_remaining_seconds: seconds,
      raid_timer_started_at: null,
      raid_timer_is_active: false,
    });
  };

  const setRaidSeconds = (seconds: number) => {
    const safeSeconds = Math.max(0, Math.min(180, Math.round(seconds)));
    if (running && startedAt) {
      applyPatch({
        raid_timer_duration_seconds: elapsed + safeSeconds,
        raid_timer_paused_remaining_seconds: safeSeconds,
        raid_timer_started_at: effectiveState?.raid_timer_started_at ?? new Date().toISOString(),
        raid_timer_is_active: safeSeconds > 0,
      });
      return;
    }

    applyPatch({
      raid_timer_duration_seconds: safeSeconds,
      raid_timer_paused_remaining_seconds: safeSeconds,
      raid_timer_started_at: null,
      raid_timer_is_active: false,
    });
  };

  const adjustRaidSeconds = (deltaSeconds: number) => {
    setRaidSeconds(Math.max(0, secondsLeft + deltaSeconds));
  };

  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900 }}>Raid Timer</h3>
          <span style={{ padding: '5px 9px', borderRadius: 999, background: running ? '#22c55e18' : '#f9731618', color: running ? '#16a34a' : '#c2410c', fontSize: 11, fontWeight: 900 }}>
            {running ? 'Running' : secondsLeft === 0 ? 'Time up' : 'Ready'}
          </span>
        </div>
        <div style={{ padding: '16px 12px', borderRadius: 14, background: secondsLeft <= 5 ? '#fee2e2' : '#fff7ed', border: `1.5px solid ${secondsLeft <= 5 ? '#fca5a5' : '#fdba74'}`, textAlign: 'center' }}>
          <div style={{ fontSize: 42, lineHeight: 1, fontWeight: 950, color: secondsLeft <= 5 ? '#b91c1c' : '#7c2d12', fontVariantNumeric: 'tabular-nums' }}>
            {formatRaidSeconds(secondsLeft)}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: '#9a3412', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em' }}>30 second raid</div>
        </div>
        {canControl ? (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <button onClick={startRaid} disabled={running || secondsLeft === 0} style={raidTimerButtonStyle('#22c55e', running || secondsLeft === 0)}>
                <Play size={15} /> Start
              </button>
              <button onClick={pauseRaid} disabled={!running} style={raidTimerButtonStyle('#f97316', !running)}>
                <Pause size={15} /> Pause
              </button>
              <button onClick={() => resetRaid()} style={raidTimerButtonStyle('#7c2d12', false)}>
                <RotateCcw size={15} /> Reset
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <button onClick={() => adjustRaidSeconds(5)} style={raidTimerButtonStyle('#0f766e', false)}>
                <Plus size={15} /> 5s
              </button>
              <button onClick={() => adjustRaidSeconds(-5)} disabled={secondsLeft === 0} style={raidTimerButtonStyle('#b45309', secondsLeft === 0)}>
                <Minus size={15} /> 5s
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(92px, 0.7fr)', gap: 8 }}>
              <input
                type="number"
                min={0}
                max={180}
                value={manualSecondsDraft}
                onChange={e => setManualSecondsDraft(e.target.value)}
                placeholder={String(secondsLeft)}
                aria-label="Set raid timer seconds"
                style={{ height: 40, borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', padding: '0 10px', fontSize: 15, fontWeight: 800 }}
              />
              <button onClick={() => setRaidSeconds(manualSeconds)} disabled={manualSecondsDraft.trim() === ''} style={raidTimerButtonStyle('#3b82f6', manualSecondsDraft.trim() === '')}>
                Set {manualSeconds}s
              </button>
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 10, color: 'var(--muted-foreground)', fontSize: 13 }}>Raid timer controls appear for scorekeepers during a live match.</div>
        )}
      </div>
    </div>
  );
}

function raidTimerButtonStyle(background: string, disabled: boolean): React.CSSProperties {
  return {
    minHeight: 40,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 10,
    border: 'none',
    background,
    color: '#fff',
    fontWeight: 900,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.55 : 1,
  };
}

function KabaddiMomentum({ teams, scores }: { teams: TeamRow[]; scores: ScoreRow[] }) {
  const latest = scores.slice(0, 8).reverse();
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Match Flow</h3>
        {latest.length === 0 ? (
          <div style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>Raid points and tackles will build the match flow here.</div>
        ) : (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', minHeight: 92 }}>
            {latest.map(event => {
              const team = teams.find(t => t.id === event.team_id);
              const color = team?.color_tag ?? '#f97316';
              const height = 22 + Math.min(60, Math.abs(event.points) * 18);
              return (
                <div key={event.id} title={`${team?.name ?? 'Team'} ${event.points}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 6 }}>
                  <div style={{ height, borderRadius: 10, background: event.score_type === 'wicket' ? '#ef4444' : color, opacity: 0.9 }} />
                  <div style={{ textAlign: 'center', fontSize: 11, fontWeight: 800 }}>{event.points >= 0 ? `+${event.points}` : event.points}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function KabaddiRecentEvents({ teams, events }: { teams: TeamRow[]; events: ScoreRow[] }) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Recent Kabaddi Events</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
          {events.length > 0 ? events.map(event => {
            const team = teams.find(t => t.id === event.team_id);
            const color = team?.color_tag ?? '#f97316';
            return (
              <div key={event.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--muted)', borderLeft: `4px solid ${color}` }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{event.description || formatEventType(event.score_type)}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted-foreground)', marginTop: 2 }}>{team?.name ?? 'Match'} · {new Date(event.timestamp).toLocaleTimeString()}</div>
                </div>
                <div style={{ fontSize: 18, fontWeight: 900, color }}>{event.points >= 0 ? `+${event.points}` : event.points}</div>
              </div>
            );
          }) : <div style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>No scoring events yet.</div>}
        </div>
      </div>
    </div>
  );
}

function KabaddiCommentary({
  canCommentary,
  commentaryText,
  setCommentaryText,
  pending,
  onPost,
  commentary,
  villageMembers,
}: {
  canCommentary: boolean;
  commentaryText: string;
  setCommentaryText: (value: string) => void;
  pending: boolean;
  onPost: () => void;
  commentary: CommentaryRow[];
  villageMembers: VillageMember[];
}) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Commentary Feed</h3>
        {canCommentary && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
            <Textarea rows={3} placeholder="Super raid, ankle hold, bonus point..." value={commentaryText} onChange={e => setCommentaryText(e.target.value)} />
            <button onClick={onPost} disabled={!commentaryText.trim() || pending} style={{ alignSelf: 'flex-start', padding: '9px 14px', borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-foreground)', border: 'none', fontWeight: 800, cursor: 'pointer', opacity: !commentaryText.trim() ? 0.5 : 1 }}>
              {pending ? 'Posting...' : 'Post Commentary'}
            </button>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 360, overflowY: 'auto' }}>
          {commentary.length > 0 ? commentary.slice(0, 10).map(entry => (
            <div key={entry.id} style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--muted)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--primary)' }}>{villageMembers.find(m => m.user_id === entry.created_by)?.full_name ?? 'Admin'}</span>
                <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{new Date(entry.created_at).toLocaleTimeString()}</span>
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>{entry.commentary}</div>
            </div>
          )) : <div style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>No commentary yet.</div>}
        </div>
      </div>
    </div>
  );
}
