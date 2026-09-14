import React from 'react';
import { ChevronDown, Loader2, Minus, Pause, Play, Plus, RotateCcw, SlidersHorizontal, Share2, Sun, Award, Calculator, Cloud, CloudRain, Wind, Droplets, RefreshCw, Tv, Maximize2, Minimize2, Radio, MapPin, Volume2, VolumeX, Download } from 'lucide-react';
import { useWeather } from '../../../hooks/useWeather';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/lib/supabase';
import { playWarningBeep, playBuzzer, playFanfare, playOutSound, playScoreDing, setSoundEnabled, isSoundEnabled } from '@/lib/gameSoundEngine';
import { generateMatchShareCard } from '@/lib/shareCardGenerator';
import { PUBLIC_SITE_URL } from '@/lib/shareLinks';
import { parseVillageRules } from '@/types/villageGamesRules';

type GameRow = {
  id: string;
  title: string;
  venue: string | null;
  status: 'planned' | 'ongoing' | 'completed';
  target_score: number | null;
  rules_summary?: string | null;
  max_players_per_team?: number | null;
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
  onStartMatch?: () => void;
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
  onStartMatch,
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
    if (!latest) return { latest: null, team: null, label: 'No scoring event recorded yet' };

    const teamName = team?.name ?? 'Match';
    const pts = Number(latest.points || 0);
    const ptsStr = pts > 0 ? `+${pts}` : `${pts}`;
    let rawDesc = (latest.description || formatEventType(latest.score_type)).trim();
    // Strip leading duplicate point strings like "+1 " or "+2 "
    rawDesc = rawDesc.replace(/^[+-]?\d+\s*/i, '').trim();
    if (!rawDesc) rawDesc = formatEventType(latest.score_type);

    const label = `⚡ ${teamName} (${ptsStr} Pts) · ${rawDesc}`;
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

  // 🚨 Phase 2: Do-or-Die Raid Auto-Detection (2 consecutive empty raids = 3rd raid is Do-or-Die)
  const consecutiveEmptyRaids = React.useMemo(() => {
    const counts = new Map<string, number>();
    teams.forEach(t => counts.set(t.id, 0));
    const ordered = [...scores].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    for (const score of ordered) {
      if (!score.team_id) continue;
      if (score.score_type === 'empty_raid' || (score.score_type === 'points' && Number(score.points) === 0)) {
        counts.set(score.team_id, (counts.get(score.team_id) ?? 0) + 1);
      } else if (Number(score.points) > 0) {
        counts.set(score.team_id, 0);
      }
    }
    return counts;
  }, [scores, teams]);

  // Calculate Kabaddi Raid Timer & Rules based on configured village rules
  const villageRules = React.useMemo(() => parseVillageRules(game.rules_summary), [game.rules_summary]);
  const doOrDieThreshold = villageRules.kabaddi?.doOrDieThreshold ?? 2;
  const doOrDieEnabled = villageRules.kabaddi?.doOrDieEnabled !== false;
  const activeTeamEmptyCount = selectedTeamId ? (consecutiveEmptyRaids.get(selectedTeamId) ?? 0) : 0;
  const isDoOrDieRaid = doOrDieEnabled && activeTeamEmptyCount >= doOrDieThreshold;

  // ⏱️ Phase 3: Match Period Switcher (1st Half / Halftime / 2nd Half / Extra Time)
  const [matchPeriod, setMatchPeriod] = React.useState<'1st_half' | 'halftime' | '2nd_half' | 'extra_time'>('1st_half');

  // Local live clock for real-time high-speed ticking in KabaddiTVPanel and headers
  const [localClock, setLocalClock] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!kabaddiState?.raid_timer_is_active) return;
    const intervalId = window.setInterval(() => setLocalClock(Date.now()), 200);
    return () => window.clearInterval(intervalId);
  }, [kabaddiState?.raid_timer_is_active, kabaddiState?.raid_timer_started_at]);

  const defaultRaidSeconds = villageRules.kabaddi?.raidTimerSeconds ?? 30;
  const currentNow = kabaddiState?.raid_timer_is_active ? Math.max(now || 0, localClock) : (now || Date.now());
  const raidDuration = kabaddiState?.raid_timer_duration_seconds ?? defaultRaidSeconds;
  const raidStartedAt = kabaddiState?.raid_timer_started_at ? new Date(kabaddiState.raid_timer_started_at).getTime() : null;
  const raidElapsed = kabaddiState?.raid_timer_is_active && raidStartedAt ? Math.max(0, Math.floor((currentNow - raidStartedAt) / 1000)) : 0;
  const raidSecondsLeft = kabaddiState?.raid_timer_is_active
    ? Math.max(0, raidDuration - raidElapsed)
    : (kabaddiState?.raid_timer_paused_remaining_seconds ?? raidDuration);
  const raidTimerLabel = `0:${String(raidSecondsLeft).padStart(2, '0')}`;
  const isRaidRunning = !!kabaddiState?.raid_timer_is_active && raidSecondsLeft > 0;

  // Sound cues on timer countdown (5s, 4s, 3s, 2s, 1s) and buzzer (0s)
  const lastSoundSecRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (isRaidRunning && raidSecondsLeft <= 5 && raidSecondsLeft > 0) {
      if (lastSoundSecRef.current !== raidSecondsLeft) {
        lastSoundSecRef.current = raidSecondsLeft;
        playWarningBeep(raidSecondsLeft);
      }
    } else if (isRaidRunning && raidSecondsLeft === 0) {
      if (lastSoundSecRef.current !== 0) {
        lastSoundSecRef.current = 0;
        playBuzzer();
      }
    } else {
      lastSoundSecRef.current = null;
    }
  }, [isRaidRunning, raidSecondsLeft]);

  // WhatsApp Scorecard Export
  const handleExportShareCard = async () => {
    try {
      toast.loading('Generating WhatsApp Match Card...', { id: 'share-card' });
      const teamA = teams[0] ? { name: teams[0].name, score: getTeamTotal(teams[0].id), color: teams[0].color_tag ?? '#38bdf8' } : { name: 'Team A', score: 0, color: '#38bdf8' };
      const teamB = teams[1] ? { name: teams[1].name, score: getTeamTotal(teams[1].id), color: teams[1].color_tag ?? '#fb7185' } : undefined;
      
      const blob = await generateMatchShareCard({
        villageName: 'Varadayapalli',
        gameTitle: game.title,
        gameType: 'Kabaddi',
        venue: game.venue || 'Village Ground',
        status: game.status,
        teamA,
        teamB,
        matchLead: leadLabel,
        mvp: topRaiders[0]?.name,
      });

      const file = new File([blob], `${game.title.replace(/\s+/g, '_')}_scorecard.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${game.title} - Live Scorecard`,
          text: `🔥 ${game.title} Live Scorecard! Check out the current match lead: ${leadLabel}\n${PUBLIC_SITE_URL}/games/${game.id}`,
        });
        toast.success('Shared successfully!', { id: 'share-card' });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${game.title.replace(/\s+/g, '_')}_scorecard.png`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success('Downloaded WhatsApp Match Card!', { id: 'share-card' });
      }
    } catch (e) {
      toast.error('Failed to generate card', { id: 'share-card' });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* === MOBILE-OPTIMIZED MATCH HEADER === */}
      <div style={{ padding: '16px', borderRadius: 20, background: 'linear-gradient(135deg, #1f1305 0%, #7c2d12 52%, #111827 100%)', color: '#fff7ed', border: '1px solid #9a3412' }}>
        {/* Top row: title + status */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#fdba74', marginBottom: 4 }}>Live Kabaddi Match</div>
            <h3 style={{ margin: '0 0 2px', fontSize: 20, fontWeight: 900, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{game.title}</h3>
            <div style={{ color: '#fed7aa', fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
              <MapPin size={11} style={{ flexShrink: 0 }} />
              {game.venue || 'Village Ground'}
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {canScores && game.status === 'planned' && (
                <button
                  onClick={() => onStartMatch?.()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999, background: '#22c55e', color: '#fff', fontSize: 11, fontWeight: 900, border: 'none', cursor: 'pointer', boxShadow: '0 2px 8px rgba(34,197,94,0.4)' }}
                >
                  <Play size={12} fill="#fff" /> Start Match
                </button>
              )}
              <div style={{ display: 'inline-flex', padding: '4px 10px', borderRadius: 999, background: game.status === 'ongoing' ? '#22c55e22' : '#ffffff22', color: game.status === 'ongoing' ? '#86efac' : '#e5e7eb', fontSize: 11, fontWeight: 900, textTransform: 'uppercase', alignItems: 'center', gap: 5 }}>
                {game.status === 'ongoing' && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e', display: 'inline-block', animation: 'pulse 1s infinite' }} />}
                {game.status === 'ongoing' ? 'Live' : game.status}
              </div>
            </div>
            {/* Timers & Utility Buttons */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
              <button
                onClick={() => {
                  const next = !isSoundEnabled();
                  setSoundEnabled(next);
                  toast.info(next ? '🔊 Sound FX Enabled' : '🔇 Sound FX Muted');
                }}
                style={{ padding: '5px 9px', borderRadius: 8, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#fff', fontSize: 12, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                title="Toggle Sound Effects"
              >
                {isSoundEnabled() ? <Volume2 size={13} style={{ color: '#22c55e' }} /> : <VolumeX size={13} style={{ color: '#ef4444' }} />}
              </button>
              <button
                onClick={handleExportShareCard}
                style={{ padding: '5px 9px', borderRadius: 8, background: 'rgba(37,99,235,0.25)', border: '1px solid rgba(59,130,246,0.4)', color: '#93c5fd', fontSize: 11, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                title="Export WhatsApp Scorecard"
              >
                <Share2 size={13} /> Share Card
              </button>
              <div style={{ padding: '4px 9px', borderRadius: 8, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', fontSize: 12, fontWeight: 900, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 4 }}>
                ⏱️ {timerLabel ?? '--:--'}
              </div>
              <div style={{ padding: '4px 9px', borderRadius: 8, background: isRaidRunning ? 'rgba(34, 197, 94, 0.2)' : 'rgba(249, 115, 22, 0.2)', border: isRaidRunning ? '1px solid #22c55e' : '1px solid #f97316', color: isRaidRunning ? '#86efac' : '#fdba74', fontSize: 12, fontWeight: 900, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 4 }}>
                ⚡ {raidTimerLabel}
              </div>
            </div>
          </div>
        </div>

        {/* Score cards */}
        {teams.length === 0 ? (
          <div style={{ padding: 26, textAlign: 'center', color: '#fed7aa' }}>Add teams before starting the match.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: teams.length === 2 ? '1fr auto 1fr' : 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, alignItems: 'center' }}>
            {teams.map((team, index) => {
              const total = getTeamTotal(team.id);
              const alignRight = teams.length === 2 && index === 1;
              const color = team.color_tag ?? (index === 0 ? '#38bdf8' : '#fb7185');
              return (
                <React.Fragment key={team.id}>
                  {index === 1 && teams.length === 2 && (
                    <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 900, color: '#fdba74' }}>VS</div>
                  )}
                  <div style={{ textAlign: alignRight ? 'right' : 'left', padding: '10px 12px', borderRadius: 14, background: 'rgba(0,0,0,0.28)', border: `1px solid ${color}30` }}>
                    <div style={{ fontSize: 11, fontWeight: 900, color, textTransform: 'uppercase', letterSpacing: '0.06em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{team.name}</div>
                    <div style={{ marginTop: 2, fontSize: 40, fontWeight: 900, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{total}</div>
                    {team.captain_name && <div style={{ fontSize: 10, color: '#fed7aa80', marginTop: 2 }}>C: {team.captain_name}</div>}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Info tiles */}
        {teams.length >= 2 && (
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <KabaddiInfoTile label="🎯 Active Raider" value={currentRaider ? `${currentRaider.member_name}${currentRaider.jersey_number ? ` #${currentRaider.jersey_number}` : ''}` : 'Not set'} accent="#f97316" />
            <KabaddiInfoTile label="🛡️ Defender" value={currentDefender?.member_name ?? firstOutLabel} accent="#38bdf8" />
            <KabaddiInfoTile label="🏆 Match Lead" value={leadLabel} accent="#fdba74" />
            <KabaddiInfoTile label="📊 Events" value={String(scores.length)} accent="#86efac" />
          </div>
        )}
      </div>

      {/* ⚡ QUICK OPERATIONS HUB — Fast live match control */}
      {canScores && game.status !== 'completed' && (
        <KabaddiQuickHub
          game={game}
          onStartMatch={onStartMatch}
          teams={teams}
          members={members}
          kabaddiState={kabaddiState}
          selectedTeamId={selectedTeamId}
          setSelectedTeamId={setSelectedTeamId}
          actions={actions}
          pending={addScorePending}
          pendingScoreActionKey={pendingScoreActionKey}
          onAction={onAction}
          onKabaddiStatePatch={onKabaddiStatePatch}
          now={now}
          isDoOrDieRaid={isDoOrDieRaid}
          activeTeamEmptyCount={activeTeamEmptyCount}
          doOrDieThreshold={doOrDieThreshold}
        />
      )}

      <KabaddiTVPanel
        teams={teams}
        members={members}
        scores={scores}
        timerLabel={timerLabel}
        raidTimerLabel={raidTimerLabel}
        isRaidRunning={isRaidRunning}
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

function KabaddiInfoTile({ label, value, accent = '#f97316' }: { label: string; value: string; accent?: string }) {
  return (
    <div style={{ padding: '10px 12px', borderRadius: 12, background: '#02061766', border: `1px solid ${accent}44`, minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 900, color: accent, letterSpacing: '0.08em', marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 900, color: '#fff7ed', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  );
}

function KabaddiTVPanel({
  teams,
  members,
  scores,
  timerLabel,
  raidTimerLabel,
  isRaidRunning,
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
  raidTimerLabel: string;
  isRaidRunning: boolean;
  currentRaider: MemberRow | null;
  currentDefender: MemberRow | null;
  latestEventLabel: string;
  leadLabel: string;
  topRaiders: Array<{ name: string; points: number }>;
  firstOutLabel: string;
  game: GameRow;
}) {
  const [tvMode, setTvMode] = React.useState(false);
  const teamTotal = (teamId: string) => scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);
  const substitutes = members.filter(m => m.role === 'substitute');
  const venueParts = (game.venue ?? '').split('|');
  const venueName = venueParts[0]?.trim() || 'Village Ground';
  const locationCity = venueParts[1]?.trim() || '';

  // ---- Compact broadcast card (visible in page) ----
  return (
    <>
      {/* === BROADCAST CONSOLE CARD === */}
      <div
        className="glass-premium"
        style={{
          borderRadius: 20,
          overflow: 'hidden',
          background: 'linear-gradient(145deg, #0f0b06 0%, #1c0e03 50%, #0c0703 100%)',
          color: '#fff',
          border: '1.5px solid #7c2d12',
          boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
          position: 'relative',
        }}
      >
        {/* decorative glow */}
        <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'radial-gradient(circle, rgba(249,115,22,0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />

        {/* Header band */}
        <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.3)', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={14} style={{ color: '#f97316', animation: game.status === 'ongoing' ? 'pulse 1s infinite' : undefined }} />
            <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.14em', color: '#fdba74', textTransform: 'uppercase' }}>Kabaddi Broadcast Console</span>
          </div>
          <button
            onClick={() => setTvMode(true)}
            title="Launch TV Widescreen Scoreboard"
            style={{ background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.4)', borderRadius: 8, padding: '5px 12px', color: '#fbbf24', fontSize: 11, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Tv size={13} /> Open TV Overlay
          </button>
        </div>

        {/* Score band */}
        {teams.length >= 2 && (
          <div style={{ padding: '16px', display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center', background: 'rgba(255,255,255,0.02)' }}>
            {/* Team A */}
            <div>
              <div style={{ fontSize: 11, color: teams[0].color_tag ?? '#38bdf8', fontWeight: 950, letterSpacing: '0.1em', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{teams[0].name}</div>
              <div style={{ fontSize: 48, fontWeight: 950, fontVariantNumeric: 'tabular-nums', lineHeight: 1, color: '#fff', textShadow: `0 0 20px ${teams[0].color_tag ?? '#38bdf8'}55` }}>{teamTotal(teams[0].id)}</div>
            </div>

            {/* Center: raid timer */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '0 8px' }}>
              <div style={{ fontSize: 9, color: isRaidRunning ? '#22c55e' : '#f97316', fontWeight: 950, letterSpacing: '0.1em', textTransform: 'uppercase' }}>⚡ RAID</div>
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: isRaidRunning ? 'rgba(34,197,94,0.15)' : 'rgba(249,115,22,0.12)',
                border: isRaidRunning ? '2.5px solid #22c55e' : '2px dashed #f97316',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 20, fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff',
                boxShadow: isRaidRunning ? '0 0 18px rgba(34,197,94,0.4)' : '0 0 14px rgba(249,115,22,0.25)',
                transition: 'all .2s'
              }}>{raidTimerLabel}</div>
              <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 800 }}>⏱ {timerLabel ?? '--:--'}</div>
            </div>

            {/* Team B */}
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: teams[1].color_tag ?? '#fb7185', fontWeight: 950, letterSpacing: '0.1em', textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{teams[1].name}</div>
              <div style={{ fontSize: 48, fontWeight: 950, fontVariantNumeric: 'tabular-nums', lineHeight: 1, color: '#fff', textShadow: `0 0 20px ${teams[1].color_tag ?? '#fb7185'}55` }}>{teamTotal(teams[1].id)}</div>
            </div>
          </div>
        )}

        {/* Player cards row */}
        <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, background: 'rgba(0,0,0,0.2)', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
          {/* Raider */}
          <div style={{ background: 'linear-gradient(135deg, rgba(249,115,22,0.18) 0%, rgba(20,10,4,0.8) 100%)', border: '1px solid rgba(249,115,22,0.35)', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 9, color: '#fdba74', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4 }}>🎯 Active Raider</div>
            <div style={{ fontSize: 14, fontWeight: 900, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentRaider ? currentRaider.member_name : 'Not selected'}
            </div>
            {currentRaider?.jersey_number && (
              <div style={{ fontSize: 10, color: '#fdba74', marginTop: 2 }}>Jersey #{currentRaider.jersey_number}</div>
            )}
          </div>

          {/* Defender */}
          <div style={{ background: 'linear-gradient(135deg, rgba(56,189,248,0.14) 0%, rgba(10,20,30,0.8) 100%)', border: '1px solid rgba(56,189,248,0.3)', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 9, color: '#7dd3fc', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 4 }}>🛡️ Defender / Out</div>
            <div style={{ fontSize: 14, fontWeight: 900, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentDefender ? currentDefender.member_name : firstOutLabel}
            </div>
            {currentDefender?.jersey_number && (
              <div style={{ fontSize: 10, color: '#bae6fd', marginTop: 2 }}>#{currentDefender.jersey_number}</div>
            )}
          </div>
        </div>

        {/* Ticker & top raiders */}
        <div style={{ padding: '10px 14px', background: 'rgba(0,0,0,0.4)', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ fontSize: 9, color: '#f97316', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 3 }}>Latest Event</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#fed7aa', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{latestEventLabel}</div>
            </div>
            <div style={{ flex: '1 1 120px', minWidth: 0 }}>
              <div style={{ fontSize: 9, color: '#38bdf8', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 3 }}>Match Lead</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{leadLabel}</div>
            </div>
          </div>
          {topRaiders.length > 0 && (
            <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 9, color: '#eab308', fontWeight: 950, textTransform: 'uppercase', letterSpacing: '0.1em', alignSelf: 'center' }}>Top Raiders:</span>
              {topRaiders.slice(0, 3).map(r => (
                <span key={r.name} style={{ padding: '2px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', fontSize: 10, fontWeight: 800, border: '1px solid rgba(255,255,255,0.08)', color: '#fbbf24' }}>{r.name} · {r.points}p</span>
              ))}
            </div>
          )}
        </div>

        {/* Substitutes */}
        {substitutes.length > 0 && (
          <div style={{ padding: '8px 14px', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', background: 'rgba(0,0,0,0.5)', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <span style={{ fontSize: 9, color: '#eab308', fontWeight: 950, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Substitutes:</span>
            {substitutes.map(m => {
              const team = teams.find(t => t.id === m.team_id);
              return (
                <span key={m.id} style={{ padding: '2px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', color: team?.color_tag ?? '#e5e7eb', fontSize: 10, fontWeight: 800 }}>
                  {m.member_name}{m.jersey_number ? ` #${m.jersey_number}` : ''}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* ====== FULL-SCREEN TV OVERLAY ====== */}
      {tvMode && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'linear-gradient(160deg, #050201 0%, #0d0603 60%, #030202 100%)',
            zIndex: 9999,
            display: 'flex', flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* ── Top control bar ── */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px', background: 'rgba(0,0,0,0.6)', borderBottom: '1px solid rgba(255,255,255,0.07)', flexShrink: 0, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Radio size={16} style={{ color: '#f97316' }} />
              <span style={{ fontWeight: 900, letterSpacing: '0.12em', color: '#fff', fontSize: 13, textTransform: 'uppercase' }}>Kabaddi Broadcast</span>
              <span style={{ padding: '2px 7px', borderRadius: 999, background: '#22c55e20', color: '#86efac', fontSize: 9, fontWeight: 900, border: '1px solid #22c55e40' }}>● LIVE</span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                onClick={() => {
                  if (document.fullscreenElement) {
                    document.exitFullscreen().catch(() => {});
                  } else {
                    document.documentElement.requestFullscreen().catch(() => {});
                  }
                }}
                style={{ border: '1px solid rgba(249,115,22,0.4)', borderRadius: 8, padding: '6px 14px', fontSize: 12, background: 'rgba(249,115,22,0.18)', color: '#fdba74', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Maximize2 size={13} /> Fullscreen TV
              </button>
              <button
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                  setTvMode(false);
                }}
                style={{ border: '1px solid rgba(255,255,255,0.15)', borderRadius: 8, padding: '6px 14px', fontSize: 12, background: 'rgba(255,255,255,0.07)', color: '#fff', fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <Minimize2 size={13} /> Close
              </button>
            </div>
          </div>

          {/* ── Scrollable content ── */}
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px 20px' }}>

            {/* ── Match title row ── */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: '#f97316', color: '#fff', fontSize: 9, fontWeight: 950, padding: '3px 8px', borderRadius: 5, letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>
                  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#fff', display: 'inline-block' }} /> LIVE RAID
                </div>
                <div style={{ fontSize: 'clamp(16px, 3vw, 36px)', fontWeight: 950, color: '#fff', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{game.title}</div>
                <div style={{ marginTop: 3, fontSize: 'clamp(10px, 1.2vw, 13px)', color: '#fdba74', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={10} /> {venueName}{locationCity ? ` · ${locationCity}` : ''}
                </div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(249,115,22,0.3)', padding: '6px 14px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <span style={{ fontSize: 9, color: '#fef08a', fontWeight: 900, letterSpacing: '0.1em' }}>⏱ MATCH TIME</span>
                <span style={{ fontSize: 'clamp(14px, 2vw, 24px)', fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff' }}>{timerLabel ?? '--:--'}</span>
              </div>
            </div>

            {/* ══════════ RAID TIMER — HERO ELEMENT ══════════ */}
            <div style={{
              background: isRaidRunning
                ? 'linear-gradient(135deg, rgba(34,197,94,0.12) 0%, rgba(10,5,2,0.98) 100%)'
                : 'linear-gradient(135deg, rgba(249,115,22,0.12) 0%, rgba(10,5,2,0.98) 100%)',
              border: isRaidRunning ? '2.5px solid #22c55e' : '2px solid #f97316',
              borderRadius: 20,
              padding: '16px 20px',
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              boxShadow: isRaidRunning
                ? '0 0 40px rgba(34,197,94,0.25), inset 0 0 40px rgba(34,197,94,0.05)'
                : '0 0 24px rgba(249,115,22,0.2)',
              transition: 'all .3s',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
            }}>
              {/* Left: labels */}
              <div>
                <div style={{ fontSize: 9, color: isRaidRunning ? '#86efac' : '#fdba74', fontWeight: 950, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 4 }}>
                  ⚡ {isRaidRunning ? 'RAID IN PROGRESS' : 'RAID TIMER'}
                </div>
                <div style={{ fontSize: 10, color: '#64748b' }}>30-second countdown</div>
                {currentRaider && (
                  <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 8, background: 'rgba(249,115,22,0.15)', border: '1px solid rgba(249,115,22,0.3)', fontSize: 11, fontWeight: 800, color: '#fdba74' }}>
                    🎯 {currentRaider.member_name}{currentRaider.jersey_number ? ` #${currentRaider.jersey_number}` : ''}
                  </div>
                )}
              </div>

              {/* Center: Big clock */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{
                  width: 'clamp(80px, 15vw, 130px)',
                  height: 'clamp(80px, 15vw, 130px)',
                  borderRadius: '50%',
                  background: isRaidRunning ? 'rgba(34,197,94,0.15)' : 'rgba(249,115,22,0.12)',
                  border: isRaidRunning ? '4px solid #22c55e' : '3px dashed #f97316',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 'clamp(24px, 6vw, 52px)',
                  fontWeight: 950,
                  fontVariantNumeric: 'tabular-nums',
                  color: isRaidRunning ? '#fff' : '#fdba74',
                  boxShadow: isRaidRunning
                    ? '0 0 50px rgba(34,197,94,0.6), inset 0 0 30px rgba(34,197,94,0.1)'
                    : '0 0 30px rgba(249,115,22,0.4)',
                  transition: 'all .2s',
                  letterSpacing: '-0.03em',
                }}>
                  {raidTimerLabel}
                </div>
                {/* Status pill */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{
                    padding: '5px 12px', borderRadius: 8,
                    background: isRaidRunning ? 'rgba(34,197,94,0.2)' : 'rgba(249,115,22,0.15)',
                    border: `1px solid ${isRaidRunning ? '#22c55e' : '#f97316'}`,
                    fontSize: 12, fontWeight: 900,
                    color: isRaidRunning ? '#86efac' : '#fdba74',
                    letterSpacing: '0.06em',
                  }}>
                    {isRaidRunning ? '▶ RUNNING' : '⏸ READY'}
                  </div>
                  {currentDefender && (
                    <div style={{ padding: '4px 10px', borderRadius: 8, background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.3)', fontSize: 10, fontWeight: 800, color: '#7dd3fc' }}>
                      🛡️ {currentDefender.member_name}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ── Player info cards ── */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
              <div style={{ background: 'linear-gradient(135deg, rgba(249,115,22,0.2) 0%, rgba(15,8,3,0.95) 100%)', border: '1.5px solid rgba(249,115,22,0.45)', borderRadius: 14, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 8, color: '#fdba74', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 4 }}>🎯 Active Raider</div>
                  {currentRaider ? (
                    <>
                      {/* Raiding team name */}
                      {(() => {
                        const raidTeam = teams.find(t => t.id === currentRaider.team_id);
                        return raidTeam ? (
                          <div style={{ fontSize: 8, fontWeight: 900, letterSpacing: '0.1em', textTransform: 'uppercase', color: raidTeam.color_tag ?? '#f97316', marginBottom: 3 }}>
                            {raidTeam.name}
                          </div>
                        ) : null;
                      })()}
                      <div style={{ fontSize: 'clamp(14px, 2vw, 20px)', fontWeight: 950, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.1 }}>
                        {currentRaider.member_name}
                      </div>
                      <div style={{ marginTop: 5, display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 5, background: isRaidRunning ? 'rgba(34,197,94,0.2)' : 'rgba(249,115,22,0.15)', border: `1px solid ${isRaidRunning ? '#22c55e' : '#f97316'}`, fontSize: 9, fontWeight: 900, color: isRaidRunning ? '#86efac' : '#fdba74' }}>
                          {isRaidRunning ? '⚡ RAIDING' : '⏸ READY'}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 'clamp(13px, 2vw, 18px)', fontWeight: 950, color: '#64748b' }}>Not selected</div>
                      <div style={{ fontSize: 9, color: '#475569', marginTop: 2 }}>Tap a player in Quick Controls</div>
                    </>
                  )}
                </div>
                {currentRaider?.jersey_number && (
                  <div style={{ background: 'linear-gradient(135deg, #f97316 0%, #c2410c 100%)', borderRadius: 10, padding: '6px 12px', fontSize: 'clamp(14px, 2.5vw, 22px)', fontWeight: 950, color: '#fff', flexShrink: 0, marginLeft: 8, textAlign: 'center', lineHeight: 1 }}>
                    #{currentRaider.jersey_number}
                  </div>
                )}
              </div>

              <div style={{ background: 'linear-gradient(135deg, rgba(56,189,248,0.15) 0%, rgba(8,15,25,0.95) 100%)', border: '1.5px solid rgba(56,189,248,0.38)', borderRadius: 14, padding: '10px 14px' }}>
                <div style={{ fontSize: 8, color: '#7dd3fc', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 4 }}>🛡️ Defender / Out</div>
                {currentDefender ? (
                  <>
                    <div style={{ fontSize: 'clamp(13px, 2vw, 20px)', fontWeight: 950, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.1 }}>{currentDefender.member_name}</div>
                    <div style={{ marginTop: 5, display: 'flex', gap: 5, alignItems: 'center' }}>
                      {currentDefender.jersey_number && (
                        <div style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(56,189,248,0.15)', border: '1px solid rgba(56,189,248,0.35)', fontSize: 9, fontWeight: 900, color: '#7dd3fc' }}>#{currentDefender.jersey_number}</div>
                      )}
                      <div style={{ fontSize: 9, color: '#64748b' }}>On defense mat</div>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 'clamp(13px, 2vw, 18px)', fontWeight: 950, color: '#64748b' }}>{firstOutLabel ?? 'Not recorded yet'}</div>
                    <div style={{ fontSize: 9, color: '#475569', marginTop: 2 }}>Live defense</div>
                  </>
                )}
              </div>

              {topRaiders.length > 0 && (
                <div style={{ background: 'rgba(234,179,8,0.08)', border: '1.5px solid rgba(234,179,8,0.3)', borderRadius: 14, padding: '10px 14px' }}>
                  <div style={{ fontSize: 8, color: '#eab308', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 5 }}>🏆 Top Raiders</div>
                  {topRaiders.slice(0, 3).map((r, i) => (
                    <div key={r.name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                      <span style={{ color: i === 0 ? '#fbbf24' : '#e5e7eb' }}>{i + 1}. {r.name}</span>
                      <span style={{ fontWeight: 900, color: '#fbbf24' }}>{r.points}p</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ── TV SCOREBOARD STRIP ── */}
            <div style={{ borderRadius: 18, overflow: 'hidden', border: '2px solid rgba(249,115,22,0.18)', boxShadow: '0 8px 30px rgba(0,0,0,0.8)' }}>
              {/* Ticker */}
              <div style={{ background: 'linear-gradient(90deg, #7c2d12 0%, #1c0a03 100%)', borderLeft: '5px solid #f97316', padding: '8px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 'clamp(10px, 1.5vw, 13px)', fontWeight: 900, color: '#fef08a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 180px' }}>⚡ {latestEventLabel}</span>
                <span style={{ fontSize: 'clamp(10px, 1.5vw, 12px)', fontWeight: 900, color: '#f97316', flexShrink: 0 }}>{leadLabel}</span>
              </div>

              {/* Score row */}
              {teams.length >= 2 ? (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto 1fr',
                  background: 'rgba(8,4,2,0.99)',
                  padding: 'clamp(10px, 2vw, 20px) clamp(12px, 3vw, 28px)',
                  alignItems: 'center',
                  gap: 10,
                }}>
                  {/* Team A */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 4, height: 'clamp(36px, 5vw, 60px)', borderRadius: 999, background: teams[0].color_tag ?? '#38bdf8', boxShadow: `0 0 12px ${teams[0].color_tag ?? '#38bdf8'}`, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 'clamp(9px, 1.2vw, 13px)', color: teams[0].color_tag ?? '#38bdf8', fontWeight: 950, textTransform: 'uppercase', letterSpacing: '0.08em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{teams[0].name}</div>
                      {teams[0].captain_name && <div style={{ fontSize: 8, color: '#475569' }}>C: {teams[0].captain_name}</div>}
                      <div style={{ fontSize: 'clamp(26px, 6vw, 70px)', fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff', lineHeight: 1, textShadow: `0 0 30px ${teams[0].color_tag ?? '#38bdf8'}55` }}>{teamTotal(teams[0].id)}</div>
                    </div>
                  </div>

                  {/* Center: Active Raider info (no duplicate timer) */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '0 6px', minWidth: 0 }}>
                    {/* Raid status badge */}
                    <div style={{
                      fontSize: 7, fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase',
                      padding: '2px 8px', borderRadius: 5,
                      background: isRaidRunning ? 'rgba(34,197,94,0.2)' : 'rgba(249,115,22,0.15)',
                      border: `1px solid ${isRaidRunning ? '#22c55e' : '#f97316'}`,
                      color: isRaidRunning ? '#86efac' : '#fdba74',
                      whiteSpace: 'nowrap',
                    }}>
                      {isRaidRunning ? '⚡ RAIDING' : '⏸ READY'}
                    </div>
                    {/* Raider avatar circle */}
                    <div style={{
                      width: 'clamp(42px, 7vw, 72px)',
                      height: 'clamp(42px, 7vw, 72px)',
                      borderRadius: '50%',
                      background: currentRaider
                        ? `linear-gradient(135deg, ${teams.find(t => t.id === teams.find(tm => tm.id === currentRaider?.team_id)?.id)?.color_tag ?? '#f97316'}55 0%, rgba(10,5,2,0.9) 100%)`
                        : 'rgba(255,255,255,0.05)',
                      border: `3px solid ${isRaidRunning ? '#22c55e' : 'rgba(249,115,22,0.5)'}`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
                      boxShadow: isRaidRunning ? '0 0 22px rgba(34,197,94,0.45)' : '0 0 12px rgba(249,115,22,0.25)',
                      transition: 'all .2s',
                      padding: 3,
                    }}>
                      <div style={{ fontSize: 'clamp(7px, 1.4vw, 12px)', fontWeight: 950, color: '#fff', textAlign: 'center', lineHeight: 1.1, overflow: 'hidden', maxWidth: '100%', wordBreak: 'break-word' }}>
                        {currentRaider ? currentRaider.member_name : '—'}
                      </div>
                      {currentRaider?.jersey_number && (
                        <div style={{ fontSize: 7, color: '#f97316', fontWeight: 900 }}>#{currentRaider.jersey_number}</div>
                      )}
                    </div>
                    {/* Match timer below */}
                    <div style={{ fontSize: 7, color: '#475569', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{timerLabel ?? '--:--'}</div>
                  </div>

                  {/* Team B */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end' }}>
                    <div style={{ textAlign: 'right', minWidth: 0 }}>
                      <div style={{ fontSize: 'clamp(9px, 1.2vw, 13px)', color: teams[1].color_tag ?? '#fb7185', fontWeight: 950, textTransform: 'uppercase', letterSpacing: '0.08em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{teams[1].name}</div>
                      {teams[1].captain_name && <div style={{ fontSize: 8, color: '#475569' }}>C: {teams[1].captain_name}</div>}
                      <div style={{ fontSize: 'clamp(26px, 6vw, 70px)', fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: '#fff', lineHeight: 1, textShadow: `0 0 30px ${teams[1].color_tag ?? '#fb7185'}55` }}>{teamTotal(teams[1].id)}</div>
                    </div>
                    <div style={{ width: 4, height: 'clamp(36px, 5vw, 60px)', borderRadius: 999, background: teams[1].color_tag ?? '#fb7185', boxShadow: `0 0 12px ${teams[1].color_tag ?? '#fb7185'}`, flexShrink: 0 }} />
                  </div>
                </div>
              ) : (
                <div style={{ padding: 20, textAlign: 'center', color: '#64748b', background: 'rgba(8,4,2,0.99)' }}>Waiting for teams...</div>
              )}
            </div>

          </div>
        </div>
      )}
    </>
  );
}

function BroadcastTile({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ marginTop: 3, fontSize: 13, fontWeight: 950, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#fff' }}>{value}</div>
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

// ══════════════════════════════════════════════════════════════════
// ⚡ KABADDI QUICK HUB — Fast-paced live match control panel
// ══════════════════════════════════════════════════════════════════
function KabaddiQuickHub({
  game,
  onStartMatch,
  teams,
  members,
  kabaddiState,
  selectedTeamId,
  setSelectedTeamId,
  actions,
  pending,
  pendingScoreActionKey,
  onAction,
  onKabaddiStatePatch,
  now: _now,
  isDoOrDieRaid,
  activeTeamEmptyCount,
  doOrDieThreshold,
}: {
  game?: GameRow;
  onStartMatch?: () => void;
  teams: TeamRow[];
  members: MemberRow[];
  kabaddiState: KabaddiStateRow | null;
  selectedTeamId: string;
  setSelectedTeamId: (id: string) => void;
  actions: ScoreAction[];
  pending: boolean;
  pendingScoreActionKey: string | null;
  onAction: (teamId: string, action: ScoreAction, meta?: { raiderName?: string | null; defenderName?: string | null }) => void;
  onKabaddiStatePatch: (patch: Partial<KabaddiStateRow>) => void;
  now: number;
  isDoOrDieRaid: boolean;
  activeTeamEmptyCount: number;
  doOrDieThreshold?: number;
}) {
  const [localNow, setLocalNow] = React.useState(() => Date.now());
  const [localPatch, setLocalPatch] = React.useState<Partial<KabaddiStateRow> | null>(null);
  const [validationError, setValidationError] = React.useState('');

  // 🌾 Village Match Custom Rules State
  const configuredVillageRules = React.useMemo(() => parseVillageRules(game?.rules_summary), [game?.rules_summary]);
  const defaultRaidTimerSec = configuredVillageRules.kabaddi?.raidTimerSeconds ?? 30;
  const superTackleThreshold = configuredVillageRules.kabaddi?.superTackleDefenders ?? 3;
  const currentDoOrDieThreshold = (doOrDieThreshold ?? configuredVillageRules.kabaddi?.doOrDieThreshold ?? 2) as 2 | 3;

  const [enableDoOrDie, setEnableDoOrDie] = React.useState(() => configuredVillageRules.kabaddi?.doOrDieEnabled !== false);
  const [localDoOrDieThreshold, setLocalDoOrDieThreshold] = React.useState<2 | 3>(currentDoOrDieThreshold);
  const [enablePlayerRevival, setEnablePlayerRevival] = React.useState(true);
  const [enableBonus, setEnableBonus] = React.useState(() => configuredVillageRules.kabaddi?.bonusPointEnabled !== false);
  const [enableSuperTackle, setEnableSuperTackle] = React.useState(true);
  const [enableAllOutExtraPoints, setEnableAllOutExtraPoints] = React.useState(true);
  const [autoSwitchTeam, setAutoSwitchTeam] = React.useState(true);
  const [showRulesConfig, setShowRulesConfig] = React.useState(false);
  const [manualPointsDraft, setManualPointsDraft] = React.useState('');

  const saveVillageRulesLive = async (patch: Partial<VillageKabaddiRules>) => {
    if (!game?.id) return;
    try {
      const currentConfig = parseVillageRules(game.rules_summary);
      const updatedConfig: VillageRulesConfig = {
        ...currentConfig,
        kabaddi: {
          ...(currentConfig.kabaddi ?? {}),
          ...patch,
        },
      };
      await supabase.from('games').update({ rules_summary: serializeVillageRules(updatedConfig) }).eq('id', game.id);
      toast.success('⚙️ Village rules synced live to match!');
    } catch (e) {
      console.error('Failed to sync live village rules:', e);
    }
  };

  // ⏱️ Phase 3 & 4: Match Period & Timeout State
  const [matchPeriod, setMatchPeriod] = React.useState<'1st_half' | 'halftime' | '2nd_half' | 'extra_time'>('1st_half');
  const [timeoutsRemaining, setTimeoutsRemaining] = React.useState<Record<string, number>>({});

  const getTeamTimeouts = (teamId: string) => timeoutsRemaining[teamId] ?? 2;

  const callOfficialTimeout = (teamId: string) => {
    const current = getTeamTimeouts(teamId);
    if (current <= 0) {
      toast.error('No official timeouts remaining for this half!');
      return;
    }
    setTimeoutsRemaining(prev => ({ ...prev, [teamId]: current - 1 }));
    pauseTimer();
    const teamName = teams.find(t => t.id === teamId)?.name ?? 'Team';
    toast.info(`⏸ Official Timeout called by ${teamName}! (30s clock)`);
  };

  // 🤼 Out Bench Queues Per Team (Record<teamId, memberId[]>)
  const [outBenchQueuesByTeam, setOutBenchQueuesByTeam] = React.useState<Record<string, string[]>>({});

  const currentTeamOutQueue = outBenchQueuesByTeam[selectedTeamId] ?? [];
  const selectedTeamMembers = members.filter(m => m.team_id === selectedTeamId && m.role !== 'substitute');
  const onMatPlayers = selectedTeamMembers.filter(m => !currentTeamOutQueue.includes(m.id));
  const outBenchPlayers = currentTeamOutQueue
    .map(id => selectedTeamMembers.find(m => m.id === id))
    .filter((m): m is MemberRow => !!m);

  const toggleManualOut = async (member: MemberRow) => {
    const teamId = member.team_id;
    const queue = outBenchQueuesByTeam[teamId] ?? [];
    const isOut = queue.includes(member.id);
    const nextQueue = isOut ? queue.filter(id => id !== member.id) : [...queue, member.id];
    const newIsPlaying = isOut; // if currently out, reviving means is_playing = true

    setOutBenchQueuesByTeam(prev => ({ ...prev, [teamId]: nextQueue }));

    try {
      await supabase
        .from('game_team_members')
        .update({ is_playing: newIsPlaying })
        .eq('id', member.id);
      if (isOut) {
        toast.success(`🟢 ${member.member_name} revived back to Mat!`);
      } else {
        toast.info(`🔴 ${member.member_name} sent to Out Bench.`);
      }
    } catch (e) {
      console.error('Failed to sync member status:', e);
    }
  };

  const reviveNextInQueue = async () => {
    if (currentTeamOutQueue.length === 0) {
      toast.info('All players are already on Mat!');
      return;
    }
    const [revivedId, ...rest] = currentTeamOutQueue;
    const revivedMember = selectedTeamMembers.find(m => m.id === revivedId);
    setOutBenchQueuesByTeam(prev => ({ ...prev, [selectedTeamId]: rest }));

    try {
      await supabase
        .from('game_team_members')
        .update({ is_playing: true })
        .eq('id', revivedId);
      toast.success(`🟢 ${revivedMember?.member_name ?? 'Player'} revived!`);
    } catch (e) {
      console.error('Failed to sync member status:', e);
    }
  };

  const reviveAllOut = async () => {
    const outIds = currentTeamOutQueue;
    setOutBenchQueuesByTeam(prev => ({ ...prev, [selectedTeamId]: [] }));

    try {
      if (outIds.length > 0) {
        await supabase
          .from('game_team_members')
          .update({ is_playing: true })
          .in('id', outIds);
      }
      toast.success('🔄 All players revived back to Mat!');
    } catch (e) {
      console.error('Failed to sync member status:', e);
    }
  };

  const effectiveState = localPatch ? ({ ...(kabaddiState ?? {}), ...localPatch } as KabaddiStateRow) : kabaddiState;
  const duration = effectiveState?.raid_timer_duration_seconds ?? 30;
  const startedAt = effectiveState?.raid_timer_started_at ? new Date(effectiveState.raid_timer_started_at).getTime() : null;
  const elapsed = effectiveState?.raid_timer_is_active && startedAt ? Math.max(0, Math.floor((localNow - startedAt) / 1000)) : 0;
  const secondsLeft = effectiveState?.raid_timer_is_active
    ? Math.max(0, duration - elapsed)
    : (effectiveState?.raid_timer_paused_remaining_seconds ?? duration);
  const isRunning = !!effectiveState?.raid_timer_is_active && secondsLeft > 0;

  // Auto-tick local clock
  React.useEffect(() => {
    if (!effectiveState?.raid_timer_is_active) return;
    const id = window.setInterval(() => setLocalNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [effectiveState?.raid_timer_is_active, effectiveState?.raid_timer_started_at]);

  // Sync when server state updates
  React.useEffect(() => { setLocalPatch(null); }, [kabaddiState?.updated_at]);

  // Auto-stop when time runs out
  React.useEffect(() => {
    if (effectiveState?.raid_timer_is_active && secondsLeft === 0) {
      applyPatch({ raid_timer_is_active: false, raid_timer_paused_remaining_seconds: 0, raid_timer_started_at: null });
    }
  }, [secondsLeft, effectiveState?.raid_timer_is_active]);

  const applyPatch = (patch: Partial<KabaddiStateRow>) => {
    setLocalNow(Date.now());
    setLocalPatch(prev => ({ ...(prev ?? {}), ...patch }));
    onKabaddiStatePatch(patch);
  };

  const startTimer = () => {
    if (game?.status === 'planned') {
      onStartMatch?.();
    }
    const remaining = secondsLeft > 0 ? secondsLeft : defaultRaidTimerSec;
    applyPatch({
      raid_timer_duration_seconds: remaining,
      raid_timer_paused_remaining_seconds: remaining,
      raid_timer_started_at: new Date().toISOString(),
      raid_timer_is_active: true,
    });
  };

  const pauseTimer = () => {
    applyPatch({ raid_timer_is_active: false, raid_timer_started_at: null, raid_timer_paused_remaining_seconds: secondsLeft });
  };

  const adjustRaidSeconds = (deltaSeconds: number) => {
    const nextSec = Math.max(1, Math.min(60, secondsLeft + deltaSeconds));
    applyPatch({
      raid_timer_duration_seconds: nextSec,
      raid_timer_paused_remaining_seconds: nextSec,
      raid_timer_started_at: isRunning ? new Date().toISOString() : null,
    });
    toast.info(`Raid Timer adjusted: ${nextSec}s`);
  };

  // "New Raid" = reset timer + clear current raider so next one can be tapped
  const newRaid = () => {
    applyPatch({
      raid_timer_duration_seconds: defaultRaidTimerSec,
      raid_timer_paused_remaining_seconds: defaultRaidTimerSec,
      raid_timer_started_at: null,
      raid_timer_is_active: false,
      current_raider_member_id: null,
    });
    setValidationError('');
  };

  const selectRaiderAndStart = (memberId: string) => {
    if (game?.status === 'planned') {
      onStartMatch?.();
    }
    // Select raider AND immediately start the configured raid timer
    const patch: Partial<KabaddiStateRow> = {
      current_raider_member_id: memberId,
      raid_timer_duration_seconds: defaultRaidTimerSec,
      raid_timer_paused_remaining_seconds: defaultRaidTimerSec,
      raid_timer_started_at: new Date().toISOString(),
      raid_timer_is_active: true,
    };
    applyPatch(patch);
    setValidationError('');
  };

  const selectedTeam = teams.find(t => t.id === selectedTeamId) ?? null;
  const selectedColor = selectedTeam?.color_tag ?? '#f97316';
  const raidingMembers = members.filter(m => m.team_id === selectedTeamId && m.role !== 'substitute');
  const defenseMembers = members.filter(m => m.team_id !== selectedTeamId && m.role !== 'substitute');
  const currentRaider = members.find(m => m.id === effectiveState?.current_raider_member_id) ?? null;

  // ── Raid Outcome Builder state ──
  // raidMode: 'success' | 'empty' | 'tackle'
  const [raidMode, setRaidMode] = React.useState<'success' | 'empty' | 'tackle'>('success');
  const [defendersOut, setDefendersOut] = React.useState(0);
  const [bonusPoint, setBonusPoint] = React.useState(false);
  const [raiderCaught, setRaiderCaught] = React.useState(false);
  const [superTackle, setSuperTackle] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  // Reset builder when raid mode changes
  React.useEffect(() => {
    setDefendersOut(0);
    setBonusPoint(false);
    setRaiderCaught(false);
    setSuperTackle(false);
  }, [raidMode, selectedTeamId]);

  // All-out auto-detect: if defenders_out equals all non-substitute opposing players
  const allOutThreshold = defenseMembers.length;
  const isAllOut = raidMode === 'success' && allOutThreshold > 0 && defendersOut >= allOutThreshold;

  // Live points calculation
  const raidingTeamPts = raidMode === 'success'
    ? defendersOut + (bonusPoint ? 1 : 0) + (isAllOut ? 2 : 0)
    : raidMode === 'tackle'
    ? 0
    : 0; // empty raid
  const defenseTeamPts = raidMode === 'tackle'
    ? (superTackle ? 2 : 1)
    : (raidMode === 'success' && raiderCaught ? 1 : 0);

  const submitRaidOutcome = async () => {
    if (!selectedTeamId) return;
    if (game?.status === 'planned') {
      onStartMatch?.();
    }
    // Require raider for success/tackle modes ONLY if player revival/sit-out tracking is enabled
    if (enablePlayerRevival && raidMode !== 'empty' && !effectiveState?.current_raider_member_id) {
      setValidationError('Tap a raider first!');
      return;
    }
    setValidationError('');
    setSubmitting(true);

    // 1. Auto-pause raid timer immediately
    if (isRunning) {
      applyPatch({ raid_timer_is_active: false, raid_timer_started_at: null, raid_timer_paused_remaining_seconds: secondsLeft });
    }

    const raiderName = currentRaider?.member_name ?? null;

    try {
      if (raidMode === 'empty') {
        onAction(selectedTeamId, { label: 'Empty Raid', points: 0, type: 'empty_raid', color: '#64748b' }, { raiderName });
      } else if (raidMode === 'tackle') {
        // Defense team scores
        const defenseTeam = teams.find(t => t.id !== selectedTeamId);
        if (defenseTeam) {
          const tackleAction = superTackle
            ? { label: '+2 Super Tackle', points: 2, type: 'super_tackle', color: '#ea580c' }
            : { label: '+1 Tackle', points: 1, type: 'tackle', color: '#f97316' };
          onAction(defenseTeam.id, tackleAction, { raiderName });
        }
      } else {
        // Raid success — raiding team scores
        if (raidingTeamPts > 0) {
          const desc = [
            defendersOut > 0 ? `${defendersOut} out` : null,
            bonusPoint ? 'bonus' : null,
            isAllOut ? 'all out +2' : null,
          ].filter(Boolean).join(', ');
          const type = isAllOut ? 'all_out' : defendersOut >= 3 ? 'super_raid' : 'raid';
          onAction(selectedTeamId,
            { label: `+${raidingTeamPts} Raid (${desc})`, points: raidingTeamPts, type, color: '#3b82f6' },
            { raiderName }
          );
        } else {
          // Raid happened but 0 pts (e.g. only raider caught)
          onAction(selectedTeamId, { label: 'Raid (0 pts)', points: 0, type: 'raid', color: '#64748b' }, { raiderName });
        }
        // Also defense scores if raider caught
        if (raiderCaught) {
          const defenseTeam = teams.find(t => t.id !== selectedTeamId);
          if (defenseTeam) {
            onAction(defenseTeam.id, { label: '+1 Raider Caught', points: 1, type: 'tackle', color: '#f97316' }, { raiderName });
          }
        }
      }

      // Automatic FIFO Revival Popping & Tackle Out Management
      if (enablePlayerRevival) {
        setOutBenchQueuesByTeam(prev => {
          const updated = { ...prev };
          const raidingQueue = updated[selectedTeamId] ?? [];
          const defenseTeam = teams.find(t => t.id !== selectedTeamId);
          const defenseQueue = defenseTeam ? (updated[defenseTeam.id] ?? []) : [];

          // 1. If raider was caught/tackled -> send raider to raiding team's out bench
          if (effectiveState?.current_raider_member_id && (raidMode === 'tackle' || raiderCaught)) {
            const raiderId = effectiveState.current_raider_member_id;
            if (!raidingQueue.includes(raiderId)) {
              updated[selectedTeamId] = [...raidingQueue, raiderId];
            }
            // Sync raider out state to Supabase DB
            supabase.from('game_team_members').update({ is_playing: false }).eq('id', raiderId).then(() => {});

            // Defense team revives 1 player
            if (defenseTeam && defenseQueue.length > 0) {
              const [revived, ...restDef] = defenseQueue;
              updated[defenseTeam.id] = restDef;
              const revivedMember = members.find(m => m.id === revived);
              if (revivedMember) toast.success(`🟢 ${defenseTeam.name}: ${revivedMember.member_name} revived!`);
              // Sync revived defender to Supabase DB
              supabase.from('game_team_members').update({ is_playing: true }).eq('id', revived).then(() => {});
            }
          }

          // 2. If raiding team scored touch points -> revive raiding team players
          if (raidingTeamPts > 0 && raidingQueue.length > 0) {
            const reviveCount = Math.min(raidingTeamPts, raidingQueue.length);
            const revivedIds = raidingQueue.slice(0, reviveCount);
            updated[selectedTeamId] = raidingQueue.slice(reviveCount);
            const revivedNames = revivedIds
              .map(id => selectedTeamMembers.find(m => m.id === id)?.member_name)
              .filter(Boolean)
              .join(', ');
            if (revivedNames) toast.success(`🟢 Revived back to Mat: ${revivedNames}`);
            // Sync revived raiders to Supabase DB
            supabase.from('game_team_members').update({ is_playing: true }).in('id', revivedIds).then(() => {});
          }

          return updated;
        });
      }

      // Audio FX automation based on raid result
      if (isAllOut || defendersOut >= 3) {
        playFanfare();
      } else if (raidMode === 'tackle' || raiderCaught) {
        playOutSound();
      } else if (raidingTeamPts > 0) {
        playScoreDing();
      }
    } finally {
      setSubmitting(false);
      // Prepare for next raid
      newRaid();

      // 🤖 AUTOMATION: Auto-switch to opposing team & select next raider
      if (autoSwitchTeam) {
        const opposingTeam = teams.find(t => t.id !== selectedTeamId);
        if (opposingTeam) {
          setSelectedTeamId(opposingTeam.id);
          const nextTeamMembers = members.filter(m => m.team_id === opposingTeam.id && m.role !== 'substitute');
          if (nextTeamMembers.length > 0) {
            // Pick next raider in rotation
            const nextRaider = nextTeamMembers[0];
            onKabaddiStatePatch({ current_raider_member_id: nextRaider.id });
          }
        }
      }
    }
  };

  const timerColor = secondsLeft <= 5 ? '#ef4444' : secondsLeft <= 10 ? '#f97316' : '#22c55e';
  const timerBg = secondsLeft <= 5 ? 'rgba(239,68,68,0.15)' : secondsLeft <= 10 ? 'rgba(249,115,22,0.12)' : 'rgba(34,197,94,0.12)';

  return (
    <div style={{
      borderRadius: 20,
      background: 'linear-gradient(145deg, #0a0604 0%, #160a02 100%)',
      border: '1.5px solid rgba(249,115,22,0.35)',
      overflow: 'hidden',
      boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
    }}>
      {/* ── Header ── */}
      <div style={{ padding: '10px 16px', background: 'rgba(249,115,22,0.12)', borderBottom: '1px solid rgba(249,115,22,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 950, color: '#fdba74', letterSpacing: '0.12em', textTransform: 'uppercase' }}>⚡ Quick Match Controls</span>
          <span style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>— Tap raider chip to auto-start timer</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => setShowRulesConfig(!showRulesConfig)}
            style={{ padding: '4px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.15)', color: '#fdba74', fontSize: 10, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            ⚙️ Village Rules ({enablePlayerRevival ? 'Revival' : 'Points Only'})
          </button>
          {enableDoOrDie && activeTeamEmptyCount > 0 && (
            <span style={{ fontSize: 10, fontWeight: 900, color: activeTeamEmptyCount >= localDoOrDieThreshold ? '#fca5a5' : '#fef08a', background: activeTeamEmptyCount >= localDoOrDieThreshold ? 'rgba(239,68,68,0.2)' : 'rgba(234,179,8,0.15)', padding: '2px 8px', borderRadius: 6, border: `1px solid ${activeTeamEmptyCount >= localDoOrDieThreshold ? '#ef4444' : '#eab308'}` }}>
              {activeTeamEmptyCount >= localDoOrDieThreshold ? '🚨 DO-OR-DIE RAID' : `Empty Raids: ${activeTeamEmptyCount}/${localDoOrDieThreshold}`}
            </span>
          )}
        </div>
      </div>

      {/* ── MATCH PERIOD & TIMEOUT CONTROL BAR ── */}
      <div style={{ padding: '8px 16px', background: 'rgba(0,0,0,0.3)', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 9, color: '#94a3b8', fontWeight: 900, textTransform: 'uppercase', marginRight: 4 }}>Period:</span>
          {([
            { id: '1st_half', label: '1st Half' },
            { id: 'halftime', label: '⏸ Halftime' },
            { id: '2nd_half', label: '2nd Half' },
            { id: 'extra_time', label: '⚡ Extra Time' },
          ] as const).map(p => (
            <button
              key={p.id}
              onClick={() => {
                setMatchPeriod(p.id);
                toast.info(`Match Period: ${p.label}`);
              }}
              style={{
                padding: '4px 8px', borderRadius: 6,
                border: matchPeriod === p.id ? '1.5px solid #f97316' : '1px solid rgba(255,255,255,0.1)',
                background: matchPeriod === p.id ? 'rgba(249,115,22,0.2)' : 'rgba(255,255,255,0.04)',
                color: matchPeriod === p.id ? '#fdba74' : '#94a3b8',
                fontWeight: matchPeriod === p.id ? 950 : 700, fontSize: 10, cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        {selectedTeamId && (
          <button
            onClick={() => callOfficialTimeout(selectedTeamId)}
            style={{ padding: '4px 10px', borderRadius: 8, border: '1.5px solid rgba(234,179,8,0.4)', background: 'rgba(234,179,8,0.15)', color: '#fde047', fontWeight: 950, fontSize: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            ⏸ Call Timeout ({getTeamTimeouts(selectedTeamId)} Left)
          </button>
        )}
      </div>

      {/* ── VILLAGE MATCH RULES CONFIGURATOR PANEL ── */}
      {showRulesConfig && (
        <div style={{ padding: '14px 16px', background: 'rgba(0,0,0,0.6)', borderBottom: '1px solid rgba(255,255,255,0.15)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#cbd5e1', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={enableDoOrDie} onChange={e => { setEnableDoOrDie(e.target.checked); saveVillageRulesLive({ doOrDieEnabled: e.target.checked }); }} style={{ width: 15, height: 15 }} />
              🚨 Do-or-Die Raids
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#cbd5e1', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={enablePlayerRevival} onChange={e => setEnablePlayerRevival(e.target.checked)} style={{ width: 15, height: 15 }} />
              🔄 Player Revival (FIFO)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#cbd5e1', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={enableBonus} onChange={e => { setEnableBonus(e.target.checked); saveVillageRulesLive({ bonusPointEnabled: e.target.checked }); }} style={{ width: 15, height: 15 }} />
              🎁 Bonus Line
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#cbd5e1', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={enableSuperTackle} onChange={e => { setEnableSuperTackle(e.target.checked); saveVillageRulesLive({ superTackleEnabled: e.target.checked }); }} style={{ width: 15, height: 15 }} />
              💥 Super Tackle (+2)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#93c5fd', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={enableAllOutExtraPoints} onChange={e => setEnableAllOutExtraPoints(e.target.checked)} style={{ width: 15, height: 15 }} />
              ⚡ All-Out (+2 Lona Points)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#86efac', fontWeight: 800, cursor: 'pointer' }}>
              <input type="checkbox" checked={autoSwitchTeam} onChange={e => setAutoSwitchTeam(e.target.checked)} style={{ width: 15, height: 15 }} />
              🤖 Auto Team Switch on Raid End
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, paddingTop: 10, borderTop: '1px dashed rgba(255,255,255,0.1)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 10, color: '#fdba74', fontWeight: 800 }}>🚨 Empty Raids Before DOD</span>
              <select
                value={localDoOrDieThreshold}
                onChange={e => {
                  const val = Number(e.target.value) as 2 | 3;
                  setLocalDoOrDieThreshold(val);
                  saveVillageRulesLive({ doOrDieThreshold: val, doOrDieEnabled: enableDoOrDie });
                }}
                style={{ padding: '6px 10px', borderRadius: 8, background: '#1e1e2e', color: '#fff', border: '1px solid rgba(255,255,255,0.2)', fontSize: 11, fontWeight: 700 }}
              >
                <option value={2}>2 Empty Raids → 3rd DOD (Standard)</option>
                <option value={3}>3 Empty Raids → 4th DOD (Extended)</option>
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 10, color: '#fdba74', fontWeight: 800 }}>⏱️ Raid Timer Duration</span>
              <select
                value={defaultRaidTimerSec}
                onChange={e => {
                  const sec = Number(e.target.value);
                  saveVillageRulesLive({ raidTimerSeconds: sec });
                }}
                style={{ padding: '6px 10px', borderRadius: 8, background: '#1e1e2e', color: '#fff', border: '1px solid rgba(255,255,255,0.2)', fontSize: 11, fontWeight: 700 }}
              >
                <option value={0}>0s (Unlimited / No Timer)</option>
                <option value={15}>15s (Lightning)</option>
                <option value={20}>20s (Village Quick)</option>
                <option value={25}>25s</option>
                <option value={30}>30s (PKL Standard)</option>
                <option value={45}>45s</option>
              </select>
            </div>
          </div>
        </div>
      )}

      <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* ── DO-OR-DIE RAID BANNER ── */}
        {enableDoOrDie && isDoOrDieRaid && (
          <div style={{
            padding: '10px 14px', borderRadius: 14,
            background: 'linear-gradient(135deg, rgba(239,68,68,0.25) 0%, rgba(220,38,38,0.1) 100%)',
            border: '2px solid #ef4444',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
            boxShadow: '0 0 20px rgba(239,68,68,0.3)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18 }}>🚨</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 950, color: '#fca5a5', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  DO-OR-DIE RAID ACTIVE!
                </div>
                <div style={{ fontSize: 10, color: '#fecaca', fontWeight: 700 }}>
                  {localDoOrDieThreshold} consecutive empty raids recorded. Raider MUST score or is OUT!
                </div>
              </div>
            </div>
            <span style={{ padding: '4px 10px', borderRadius: 6, background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 950, flexShrink: 0 }}>
              MUST SCORE
            </span>
          </div>
        )}

        {/* ── SECTION 1: Team Toggle ── */}
        <div>
          <div style={{ fontSize: 9, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.12em', marginBottom: 8 }}>Scoring Team (Raiding)</div>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${teams.length}, 1fr)`, gap: 8 }}>
            {teams.map((team, i) => {
              const color = team.color_tag ?? (i === 0 ? '#38bdf8' : '#fb7185');
              const active = selectedTeamId === team.id;
              return (
                <button
                  key={team.id}
                  onClick={() => { setSelectedTeamId(team.id); setValidationError(''); }}
                  style={{
                    padding: '14px 10px',
                    borderRadius: 14,
                    border: `2.5px solid ${color}`,
                    background: active ? `linear-gradient(135deg, ${color}ee 0%, ${color}99 100%)` : `${color}14`,
                    color: active ? '#fff' : color,
                    fontWeight: 950, fontSize: 14, cursor: 'pointer',
                    transition: 'all .15s',
                    boxShadow: active ? `0 0 20px ${color}55` : 'none',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                  }}
                >
                  <span>{team.name}</span>
                  {team.captain_name && <span style={{ fontSize: 9, opacity: 0.7, fontWeight: 700 }}>C: {team.captain_name}</span>}
                  {active && <span style={{ fontSize: 8, marginTop: 2, background: 'rgba(255,255,255,0.25)', padding: '1px 6px', borderRadius: 4 }}>RAIDING ▶</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── DIRECT MANUAL SCORE ENTRY (WRITE BY HAND OR TAP) ── */}
        <div style={{
          padding: '10px 14px',
          borderRadius: 14,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.1)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
            <span style={{ fontSize: 10, fontWeight: 900, color: '#fed7aa', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              ✍️ Direct Points Override ({selectedTeam?.name ?? 'Selected Team'})
            </span>
            <span style={{ fontSize: 9, color: '#94a3b8' }}>Instant tap or type with hands</span>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {[1, 2, 3, 5, -1].map(pts => (
              <button
                key={pts}
                type="button"
                disabled={pending}
                onClick={() => {
                  if (game?.status === 'planned') onStartMatch?.();
                  onAction(selectedTeamId, {
                    label: pts > 0 ? `+${pts} Quick Point${pts > 1 ? 's' : ''}` : `-1 Point Correction`,
                    points: pts,
                    type: 'points',
                    color: pts > 0 ? '#22c55e' : '#ef4444',
                  });
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: `1px solid ${pts > 0 ? 'rgba(34,197,94,0.4)' : 'rgba(239,68,68,0.4)'}`,
                  background: pts > 0 ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                  color: pts > 0 ? '#86efac' : '#fca5a5',
                  fontWeight: 950,
                  fontSize: 12,
                  cursor: 'pointer',
                  transition: 'all .1s',
                }}
              >
                {pts > 0 ? `+${pts}` : pts}
              </button>
            ))}

            {/* Hand-written point input */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, minWidth: 140 }}>
              <input
                type="number"
                placeholder="✍️ Type points..."
                value={manualPointsDraft}
                onChange={e => setManualPointsDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && manualPointsDraft.trim()) {
                    const num = Number(manualPointsDraft);
                    if (!isNaN(num) && num !== 0) {
                      if (game?.status === 'planned') onStartMatch?.();
                      onAction(selectedTeamId, {
                        label: num > 0 ? `+${num} Points (Hand Entry)` : `${num} Points (Hand Adjustment)`,
                        points: num,
                        type: 'points',
                        color: num > 0 ? '#22c55e' : '#ef4444',
                      });
                      setManualPointsDraft('');
                    }
                  }
                }}
                style={{
                  width: 90,
                  padding: '6px 8px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: 'rgba(0,0,0,0.4)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 800,
                  textAlign: 'center',
                }}
              />
              <button
                type="button"
                disabled={!manualPointsDraft.trim() || pending}
                onClick={() => {
                  const num = Number(manualPointsDraft);
                  if (!isNaN(num) && num !== 0) {
                    if (game?.status === 'planned') onStartMatch?.();
                    onAction(selectedTeamId, {
                      label: num > 0 ? `+${num} Points (Hand Entry)` : `${num} Points (Hand Adjustment)`,
                      points: num,
                      type: 'points',
                      color: num > 0 ? '#22c55e' : '#ef4444',
                    });
                    setManualPointsDraft('');
                  }
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(34,197,94,0.5)',
                  background: 'rgba(34,197,94,0.25)',
                  color: '#86efac',
                  fontWeight: 900,
                  fontSize: 11,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                ✓ Add
              </button>
            </div>
          </div>
        </div>

        {/* ── SECTION 2: MAT ROSTER & REVIVAL QUEUE MANAGER (PRO UI OVERHAUL) ── */}
        <div style={{ borderRadius: 18, border: '1.5px solid rgba(255,255,255,0.12)', background: 'linear-gradient(145deg, rgba(20,20,30,0.6) 0%, rgba(10,10,18,0.8) 100%)', padding: 14, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }}>
          {/* Top Arena Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingBottom: 10, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 14 }}>🤼</span>
              <div>
                <div style={{ fontSize: 11, color: '#fdba74', fontWeight: 950, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                  Mat Roster & Revival Queue
                </div>
                <div style={{ fontSize: 9, color: '#94a3b8', fontWeight: 700 }}>
                  Tap player to Raider/Out or Revive in exact order
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={reviveNextInQueue}
                disabled={currentTeamOutQueue.length === 0}
                style={{ padding: '6px 12px', borderRadius: 10, background: currentTeamOutQueue.length > 0 ? 'linear-gradient(135deg, #15803d 0%, #166534 100%)' : 'rgba(255,255,255,0.05)', border: `1.5px solid ${currentTeamOutQueue.length > 0 ? '#22c55e' : 'rgba(255,255,255,0.1)'}`, color: currentTeamOutQueue.length > 0 ? '#fff' : '#64748b', fontSize: 11, fontWeight: 950, cursor: currentTeamOutQueue.length > 0 ? 'pointer' : 'not-allowed', boxShadow: currentTeamOutQueue.length > 0 ? '0 0 12px rgba(34,197,94,0.4)' : 'none' }}
              >
                ⚡ Revive #1 Next
              </button>
              <button
                onClick={reviveAllOut}
                disabled={currentTeamOutQueue.length === 0}
                style={{ padding: '6px 12px', borderRadius: 10, background: currentTeamOutQueue.length > 0 ? 'linear-gradient(135deg, #1d4ed8 0%, #1e40af 100%)' : 'rgba(255,255,255,0.05)', border: `1.5px solid ${currentTeamOutQueue.length > 0 ? '#3b82f6' : 'rgba(255,255,255,0.1)'}`, color: currentTeamOutQueue.length > 0 ? '#fff' : '#64748b', fontSize: 11, fontWeight: 950, cursor: currentTeamOutQueue.length > 0 ? 'pointer' : 'not-allowed' }}
              >
                🔄 All-Out Reset
              </button>
            </div>
          </div>

          {/* On Mat Section */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 10, color: '#86efac', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 8px #22c55e' }} />
                🟢 ON MAT PLAYERS ({onMatPlayers.length} Active)
              </div>
              <span style={{ fontSize: 9, color: '#64748b', fontWeight: 700 }}>Tap name = Raider | Tap ❌ = Out</span>
            </div>

            {onMatPlayers.length === 0 ? (
              <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(239,68,68,0.15)', border: '1.5px solid #ef4444', color: '#fca5a5', fontSize: 12, fontWeight: 950, textAlign: 'center' }}>
                🚨 ENTIRE TEAM IS OUT! (All Out) — Tap "All-Out Reset" to revive all players.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8 }}>
                {onMatPlayers.map(member => {
                  const isSelected = effectiveState?.current_raider_member_id === member.id;
                  return (
                    <div
                      key={member.id}
                      style={{
                        padding: '8px 10px', borderRadius: 12,
                        border: isSelected ? `2.5px solid ${selectedColor}` : '1.5px solid rgba(34,197,94,0.35)',
                        background: isSelected ? `linear-gradient(135deg, ${selectedColor}dd 0%, ${selectedColor}77 100%)` : 'rgba(34,197,94,0.08)',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6,
                        boxShadow: isSelected ? `0 0 20px ${selectedColor}66` : 'none',
                        transition: 'all .15s',
                      }}
                    >
                      <button
                        onClick={() => selectRaiderAndStart(member.id)}
                        style={{ border: 'none', background: 'transparent', color: isSelected ? '#fff' : '#86efac', fontWeight: 950, fontSize: 12, textAlign: 'left', cursor: 'pointer', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        <div>{member.member_name} {member.jersey_number ? `#${member.jersey_number}` : ''}</div>
                        {isSelected && <div style={{ fontSize: 8, color: '#fef08a', fontWeight: 900, marginTop: 1 }}>⚡ RAIDING NOW</div>}
                      </button>
                      <button
                        onClick={() => toggleManualOut(member)}
                        title="Send player to Out Bench"
                        style={{ padding: '4px 8px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.2)', color: '#fca5a5', fontSize: 10, fontWeight: 950, cursor: 'pointer', flexShrink: 0 }}
                      >
                        ❌ Out
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Out Bench Section */}
          <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 10, color: '#fca5a5', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 8px #ef4444' }} />
                🔴 OUT BENCH & REVIVAL QUEUE ({outBenchPlayers.length} Sitting Out)
              </div>
              <span style={{ fontSize: 9, color: '#64748b', fontWeight: 700 }}>Tap player card to Revive</span>
            </div>

            {outBenchPlayers.length === 0 ? (
              <div style={{ fontSize: 11, color: '#64748b', fontStyle: 'italic', padding: '4px 0' }}>
                ✓ No players sitting out. Full team on mat!
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}>
                {outBenchPlayers.map((member, idx) => {
                  const isNextIn = idx === 0;
                  return (
                    <button
                      key={member.id}
                      onClick={() => toggleManualOut(member)}
                      style={{
                        padding: '8px 10px', borderRadius: 12,
                        border: isNextIn ? '2px solid #22c55e' : '1.5px solid rgba(239,68,68,0.4)',
                        background: isNextIn ? 'linear-gradient(135deg, rgba(34,197,94,0.25) 0%, rgba(22,101,52,0.15) 100%)' : 'rgba(239,68,68,0.1)',
                        color: isNextIn ? '#86efac' : '#fca5a5',
                        fontWeight: 950, fontSize: 12, cursor: 'pointer', textAlign: 'left',
                        boxShadow: isNextIn ? '0 0 16px rgba(34,197,94,0.3)' : 'none',
                        transition: 'all .15s',
                        display: 'flex', flexDirection: 'column', gap: 2,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span>{member.member_name}</span>
                        {member.jersey_number && <span style={{ fontSize: 9, opacity: 0.7 }}>#{member.jersey_number}</span>}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <span style={{ fontSize: 8, padding: '2px 6px', borderRadius: 6, background: isNextIn ? '#22c55e' : 'rgba(239,68,68,0.3)', color: isNextIn ? '#000' : '#fecaca', fontWeight: 950 }}>
                          {isNextIn ? '🟢 #1 NEXT TO REVIVE' : `#${idx + 1} OUT IN BENCH`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {validationError && (
            <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(239,68,68,0.2)', border: '1.5px solid #ef4444', fontSize: 11, fontWeight: 950, color: '#fca5a5' }}>
              ⚠️ {validationError}
            </div>
          )}
        </div>

        {/* ── SECTION 3: Raid Timer ── */}
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12, alignItems: 'center' }}>
          <div style={{
            width: 80, height: 80, borderRadius: '50%',
            background: timerBg, border: `3px solid ${timerColor}`,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            boxShadow: `0 0 24px ${timerColor}55`, transition: 'all .2s',
          }}>
            <div style={{ fontSize: 22, fontWeight: 950, fontVariantNumeric: 'tabular-nums', color: timerColor, lineHeight: 1 }}>
              {formatRaidSeconds(secondsLeft)}
            </div>
            <div style={{ fontSize: 7, color: timerColor, fontWeight: 900, opacity: 0.7, marginTop: 2 }}>RAID CLOCK</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
              <button onClick={startTimer} disabled={isRunning || secondsLeft === 0}
                style={{ padding: '10px 6px', borderRadius: 10, border: 'none', background: isRunning || secondsLeft === 0 ? 'rgba(34,197,94,0.2)' : '#22c55e', color: '#fff', fontWeight: 900, fontSize: 12, cursor: isRunning || secondsLeft === 0 ? 'not-allowed' : 'pointer', opacity: isRunning || secondsLeft === 0 ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
              >
                <Play size={13} /> Start
              </button>
              <button onClick={pauseTimer} disabled={!isRunning}
                style={{ padding: '10px 6px', borderRadius: 10, border: 'none', background: !isRunning ? 'rgba(249,115,22,0.2)' : '#f97316', color: '#fff', fontWeight: 900, fontSize: 12, cursor: !isRunning ? 'not-allowed' : 'pointer', opacity: !isRunning ? 0.5 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
              >
                <Pause size={13} /> Pause
              </button>
              <button onClick={newRaid}
                style={{ padding: '10px 6px', borderRadius: 10, border: '1.5px solid #f97316', background: 'rgba(249,115,22,0.15)', color: '#f97316', fontWeight: 900, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
              >
                <RotateCcw size={13} /> New Raid
              </button>
            </div>
            {/* Quick Timer Adjust & Retake Raid bar */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button onClick={() => adjustRaidSeconds(5)} style={{ flex: 1, padding: '5px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#86efac', fontWeight: 900, fontSize: 11, cursor: 'pointer' }}>
                +5s
              </button>
              <button onClick={() => adjustRaidSeconds(-5)} style={{ flex: 1, padding: '5px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fca5a5', fontWeight: 900, fontSize: 11, cursor: 'pointer' }}>
                -5s
              </button>
              <button
                onClick={() => {
                  newRaid();
                  toast.info('↩️ Raid reset! Points & Time negotiable for Re-Raid.');
                }}
                style={{ flex: 2, padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(234,179,8,0.4)', background: 'rgba(234,179,8,0.18)', color: '#fde047', fontWeight: 900, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                title="Reset for Umpire Re-Raid / Negotiable Retake"
              >
                ↩️ Retake Raid
              </button>
            </div>
          </div>
        </div>

        {/* ── SECTION 4 + 5: RAID OUTCOME BUILDER ── */}
        <div style={{ borderRadius: 16, border: '1.5px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', overflow: 'hidden' }}>

          {/* Sub-header */}
          <div style={{ padding: '8px 14px', background: 'rgba(255,255,255,0.04)', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: 9, fontWeight: 900, color: '#94a3b8', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
            📋 Raid Outcome Builder
          </div>

          <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>

            {/* Step 1: Raid mode selector */}
            <div>
              <div style={{ fontSize: 9, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>What happened this raid?</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                {([
                  { mode: 'success' as const, label: '🎯 Raid', sub: 'Raider scores', color: '#3b82f6' },
                  { mode: 'empty' as const,   label: '↩ Empty',  sub: 'No points',    color: '#64748b' },
                  { mode: 'tackle' as const,  label: '🛡️ Tackle', sub: 'Caught!',     color: '#f97316' },
                ] as const).map(({ mode, label, sub, color }) => (
                  <button key={mode} onClick={() => setRaidMode(mode)}
                    style={{
                      padding: '10px 6px', borderRadius: 12, cursor: 'pointer',
                      border: raidMode === mode ? `2.5px solid ${color}` : '1.5px solid rgba(255,255,255,0.1)',
                      background: raidMode === mode ? `linear-gradient(135deg, ${color}33 0%, ${color}11 100%)` : 'rgba(255,255,255,0.03)',
                      color: raidMode === mode ? color : '#64748b',
                      fontWeight: raidMode === mode ? 950 : 700, fontSize: 12,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                      transition: 'all .12s',
                      boxShadow: raidMode === mode ? `0 0 12px ${color}33` : 'none',
                    }}
                  >
                    <span>{label}</span>
                    <span style={{ fontSize: 9, opacity: 0.7 }}>{sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Step 2A: Raid Success details */}
            {raidMode === 'success' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* Defenders out stepper */}
                <div>
                  <div style={{ fontSize: 9, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Defenders Out (each = +1 pt)</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button onClick={() => setDefendersOut(Math.max(0, defendersOut - 1))}
                      style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 22, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      −
                    </button>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <div style={{ fontSize: 36, fontWeight: 950, color: defendersOut > 0 ? '#3b82f6' : '#475569', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{defendersOut}</div>
                      <div style={{ fontSize: 9, color: '#475569', marginTop: 2 }}>{isAllOut ? '🔥 ALL OUT!' : `of ${allOutThreshold}`}</div>
                    </div>
                    <button onClick={() => setDefendersOut(Math.min(allOutThreshold || 7, defendersOut + 1))}
                      style={{ width: 44, height: 44, borderRadius: 12, border: '1.5px solid #3b82f6', background: 'rgba(59,130,246,0.15)', color: '#3b82f6', fontSize: 22, fontWeight: 900, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      +
                    </button>
                  </div>
                </div>

                {/* Toggles: Bonus + Raider caught */}
                <div style={{ display: 'grid', gridTemplateColumns: enableBonus ? '1fr 1fr' : '1fr', gap: 8 }}>
                  {enableBonus && (
                    <button onClick={() => setBonusPoint(!bonusPoint)}
                      style={{
                        padding: '10px 8px', borderRadius: 12, cursor: 'pointer',
                        border: bonusPoint ? '2px solid #22c55e' : '1.5px solid rgba(255,255,255,0.1)',
                        background: bonusPoint ? 'rgba(34,197,94,0.18)' : 'rgba(255,255,255,0.03)',
                        color: bonusPoint ? '#86efac' : '#64748b',
                        fontWeight: 900, fontSize: 12, transition: 'all .12s',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                      }}
                    >
                      <span>🎁 Bonus</span>
                      <span style={{ fontSize: 9, opacity: 0.8 }}>{bonusPoint ? '✓ +1 pt' : 'Crossed baulk?'}</span>
                    </button>
                  )}
                  <button onClick={() => setRaiderCaught(!raiderCaught)}
                    style={{
                      padding: '10px 8px', borderRadius: 12, cursor: 'pointer',
                      border: raiderCaught ? '2px solid #f97316' : '1.5px solid rgba(255,255,255,0.1)',
                      background: raiderCaught ? 'rgba(249,115,22,0.18)' : 'rgba(255,255,255,0.03)',
                      color: raiderCaught ? '#fdba74' : '#64748b',
                      fontWeight: 900, fontSize: 12, transition: 'all .12s',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2,
                    }}
                  >
                    <span>🪤 Raider Out</span>
                    <span style={{ fontSize: 9, opacity: 0.8 }}>{raiderCaught ? '✓ Def +1 pt' : 'Also caught?'}</span>
                  </button>
                </div>

                {isAllOut && (
                  <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)', fontSize: 11, fontWeight: 800, color: '#fca5a5', textAlign: 'center' }}>
                    🔥 ALL OUT! +2 bonus points auto-added
                  </div>
                )}
              </div>
            )}

            {/* Step 2B: Tackle details */}
            {raidMode === 'tackle' && (
              <div>
                <div style={{ fontSize: 9, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Tackle type</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button onClick={() => setSuperTackle(false)}
                    style={{ padding: '12px 8px', borderRadius: 12, cursor: 'pointer', border: !superTackle ? '2.5px solid #f97316' : '1.5px solid rgba(255,255,255,0.1)', background: !superTackle ? 'rgba(249,115,22,0.2)' : 'rgba(255,255,255,0.03)', color: !superTackle ? '#fdba74' : '#64748b', fontWeight: 900, fontSize: 13, transition: 'all .12s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                    <span>🛡️ Tackle</span>
                    <span style={{ fontSize: 10, opacity: 0.8 }}>+1 pt</span>
                  </button>
                  <button onClick={() => setSuperTackle(true)}
                    style={{ padding: '12px 8px', borderRadius: 12, cursor: 'pointer', border: superTackle ? '2.5px solid #ea580c' : '1.5px solid rgba(255,255,255,0.1)', background: superTackle ? 'rgba(234,88,12,0.2)' : 'rgba(255,255,255,0.03)', color: superTackle ? '#fb923c' : '#64748b', fontWeight: 900, fontSize: 13, transition: 'all .12s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                    <span>💥 Super Tackle</span>
                    <span style={{ fontSize: 10, opacity: 0.8 }}>+2 pts (≤{superTackleThreshold} def)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Live points preview + Submit */}
            <div style={{ borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', padding: '10px 14px' }}>
              <div style={{ fontSize: 9, color: '#64748b', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Points Preview</div>
              <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                {/* Raiding team points */}
                <div style={{ flex: 1, textAlign: 'center', padding: '8px', borderRadius: 10, background: raidingTeamPts > 0 ? 'rgba(59,130,246,0.15)' : 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: 9, color: '#64748b', marginBottom: 2 }}>{selectedTeam?.name ?? 'Raid Team'}</div>
                  <div style={{ fontSize: 28, fontWeight: 950, color: raidingTeamPts > 0 ? '#60a5fa' : '#475569', lineHeight: 1 }}>
                    {raidingTeamPts > 0 ? `+${raidingTeamPts}` : '0'}
                  </div>
                </div>
                {defenseTeamPts > 0 && (
                  <div style={{ flex: 1, textAlign: 'center', padding: '8px', borderRadius: 10, background: 'rgba(249,115,22,0.15)', border: '1px solid rgba(249,115,22,0.25)' }}>
                    <div style={{ fontSize: 9, color: '#64748b', marginBottom: 2 }}>{teams.find(t => t.id !== selectedTeamId)?.name ?? 'Defense'}</div>
                    <div style={{ fontSize: 28, fontWeight: 950, color: '#fb923c', lineHeight: 1 }}>+{defenseTeamPts}</div>
                  </div>
                )}
              </div>
              <button
                onClick={submitRaidOutcome}
                disabled={submitting || pending}
                className="active:scale-[0.98] transition-all duration-150 cursor-pointer"
                style={{
                  width: '100%', minHeight: 52, padding: '14px', borderRadius: 14, border: '1.5px solid rgba(255,255,255,0.2)',
                  background: submitting || pending
                    ? 'rgba(255,255,255,0.1)'
                    : 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
                  color: '#fff', fontWeight: 950, fontSize: 16, cursor: submitting || pending ? 'wait' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  boxShadow: submitting || pending ? 'none' : '0 6px 24px rgba(37,99,235,0.45)',
                  letterSpacing: '0.02em',
                }}
              >
                {(submitting || pending) ? <Loader2 size={20} className="animate-spin" /> : null}
                {submitting || pending ? 'Recording...' : `⚡ Record Raid Outcome`}
              </button>
            </div>

          </div>
        </div>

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
    if (canControl && effectiveState?.raid_timer_is_active && secondsLeft === 0) {
      applyPatch({ raid_timer_is_active: false, raid_timer_paused_remaining_seconds: 0, raid_timer_started_at: null });
    }
  }, [canControl, secondsLeft, effectiveState?.raid_timer_is_active]);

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
