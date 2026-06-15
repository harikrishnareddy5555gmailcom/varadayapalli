import React from 'react';
import { ChevronDown, Loader2, Minus, Pause, Play, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';

type GameRow = {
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
  const getTeamTotal = (teamId: string) =>
    scores.filter(score => score.team_id === teamId).reduce((sum, score) => sum + Number(score.points || 0), 0);
  const maxScore = Math.max(...teams.map(team => getTeamTotal(team.id)), 1);
  const leadingScore = Math.max(...teams.map(team => getTeamTotal(team.id)), 0);
  const leaders = teams.filter(team => getTeamTotal(team.id) === leadingScore && leadingScore > 0);
  const recentEvents = scores.slice(0, 10);
  const selectedTeam = teams.find(team => team.id === selectedTeamId) ?? null;
  const latestEvent = scores[0] ?? null;
  const latestEventTeam = teams.find(team => team.id === latestEvent?.team_id) ?? null;
  const rankedTeams = teams
    .map(team => ({ team, total: getTeamTotal(team.id) }))
    .sort((a, b) => b.total - a.total);
  const leadMargin = rankedTeams.length > 1 ? rankedTeams[0].total - rankedTeams[1].total : rankedTeams[0]?.total ?? 0;
  const leadLabel = rankedTeams.length > 1
    ? leadMargin === 0
      ? 'Scores level'
      : `${rankedTeams[0].team.name} leads by ${leadMargin}`
    : rankedTeams[0]
      ? `${rankedTeams[0].team.name} ${rankedTeams[0].total}`
      : 'No score yet';
  const latestEventLabel = latestEvent
    ? `${latestEventTeam?.name ?? 'Match'} ${latestEvent.points >= 0 ? '+' : ''}${latestEvent.points} - ${latestEvent.description || formatEventType(latestEvent.score_type)}`
    : 'No scoring event yet';
  const currentRaider = members.find(member => member.id === kabaddiState?.current_raider_member_id) ?? null;
  const currentDefender = members.find(member => member.id === kabaddiState?.current_defender_member_id) ?? null;
  const raiderTotals = scores.reduce((map, score) => {
    const label = `${score.description ?? ''} ${score.score_type}`.toLowerCase();
    if (!score.batter_name || (!label.includes('raid') && !label.includes('bonus'))) return map;
    map.set(score.batter_name, (map.get(score.batter_name) ?? 0) + Number(score.points || 0));
    return map;
  }, new Map<string, number>());
  const topRaiders = Array.from(raiderTotals.entries())
    .map(([name, points]) => ({ name, points }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 4);
  const firstOutEvent = [...scores].reverse().find(score => {
    const label = `${score.description ?? ''} ${score.score_type}`.toLowerCase();
    return label.includes('tackle') || label.includes('out');
  }) ?? null;
  const firstOutLabel = firstOutEvent
    ? firstOutEvent.batter_name || firstOutEvent.bowler_name || firstOutEvent.description || 'First out recorded'
    : 'Not recorded yet';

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
}) {
  const teamTotal = (teamId: string) => scores.filter(score => score.team_id === teamId).reduce((sum, score) => sum + Number(score.points || 0), 0);
  const substitutes = members.filter(member => member.role === 'substitute');

  return (
    <div style={{ borderRadius: 18, overflow: 'hidden', background: '#050505', color: '#fff', border: '1px solid #262626' }}>
      <div style={{ padding: '14px 16px', display: 'grid', gridTemplateColumns: teams.length === 2 ? '1fr auto 1fr' : 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, alignItems: 'center', background: 'linear-gradient(90deg, #111827, #7c2d12, #111827)' }}>
        {teams.map((team, index) => {
          const color = team.color_tag ?? (index === 0 ? '#38bdf8' : '#fb7185');
          return (
            <React.Fragment key={team.id}>
              {index === 1 && teams.length === 2 && <div style={{ fontSize: 12, fontWeight: 950, color: '#fbbf24', textAlign: 'center' }}>VS</div>}
              <div style={{ textAlign: teams.length === 2 && index === 1 ? 'right' : 'left' }}>
                <div style={{ fontSize: 11, color, fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{team.name}</div>
                <div style={{ marginTop: 2, fontSize: 42, lineHeight: 1, fontWeight: 950, fontVariantNumeric: 'tabular-nums' }}>{teamTotal(team.id)}</div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ padding: '12px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, background: '#0f172a' }}>
        <BroadcastTile label="Match Time" value={timerLabel ?? '--:--'} />
        <BroadcastTile label="Current Raider" value={currentRaider ? `${currentRaider.member_name}${currentRaider.jersey_number ? ` #${currentRaider.jersey_number}` : ''}` : 'Select raider'} />
        <BroadcastTile label="Out / Defender" value={currentDefender?.member_name ?? firstOutLabel} />
        <BroadcastTile label="Lead" value={leadLabel} />
      </div>
      <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: 'minmax(180px, 1.4fr) minmax(160px, 1fr)', gap: 10, background: '#030712' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, color: '#fbbf24', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Latest</div>
          <div style={{ marginTop: 4, fontSize: 14, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{latestEventLabel}</div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, color: '#93c5fd', fontWeight: 950, letterSpacing: '0.14em', textTransform: 'uppercase' }}>Top Raiders</div>
          <div style={{ marginTop: 4, display: 'flex', gap: 6, overflowX: 'auto' }}>
            {topRaiders.length > 0 ? topRaiders.map(raider => (
              <span key={raider.name} style={{ flex: '0 0 auto', padding: '4px 8px', borderRadius: 999, background: '#1e293b', fontSize: 12, fontWeight: 900 }}>{raider.name} {raider.points}</span>
            )) : <span style={{ color: '#94a3b8', fontSize: 12 }}>No raider points yet</span>}
          </div>
        </div>
      </div>
      {substitutes.length > 0 && (
        <div style={{ padding: '9px 14px', display: 'flex', gap: 8, alignItems: 'center', overflowX: 'auto', background: '#111827', borderTop: '1px solid #1f2937' }}>
          <span style={{ flex: '0 0 auto', fontSize: 10, color: '#fbbf24', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>Substitutes</span>
          {substitutes.map(member => {
            const team = teams.find(entry => entry.id === member.team_id);
            return (
              <span key={member.id} style={{ flex: '0 0 auto', padding: '4px 8px', borderRadius: 999, background: '#1f2937', color: team?.color_tag ?? '#e5e7eb', fontSize: 12, fontWeight: 900 }}>
                {member.member_name}{member.jersey_number ? ` #${member.jersey_number}` : ''}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BroadcastTile({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, color: '#94a3b8', fontWeight: 950, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{label}</div>
      <div style={{ marginTop: 4, fontSize: 15, fontWeight: 950, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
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
  const visibleActions = actions.filter(action => getKabaddiActionGroup(action.type) === activeGroup);
  const selectedTeam = teams.find(team => team.id === selectedTeamId) ?? null;
  const selectedColor = selectedTeam?.color_tag ?? '#f97316';
  const selectedRaider = members.find(member => member.id === kabaddiState?.current_raider_member_id) ?? null;
  const selectedDefender = members.find(member => member.id === kabaddiState?.current_defender_member_id) ?? null;
  const selectedTeamMembers = members.filter(member => member.team_id === selectedTeamId);

  const addManualEvent = () => {
    const points = Number(manualPoints);
    if (!selectedTeamId || manualPoints.trim() === '' || !Number.isFinite(points)) return;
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
                  <button key={team.id} onClick={() => setSelectedTeamId(team.id)} style={{ padding: '8px 12px', borderRadius: 999, border: `1.5px solid ${color}`, background: active ? color : 'transparent', color: active ? '#fff' : color, fontWeight: 800, cursor: 'pointer' }}>
                    {team.name}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
              <Field label="Current Raider">
                <select
                  style={selectStyle}
                  value={kabaddiState?.current_raider_member_id ?? ''}
                  onChange={e => onKabaddiStatePatch({ current_raider_member_id: e.target.value || null })}
                >
                  <option value="">Select raider</option>
                  {selectedTeamMembers.map(member => (
                    <option key={member.id} value={member.id}>{member.member_name}{member.jersey_number ? ` #${member.jersey_number}` : ''}</option>
                  ))}
                </select>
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
                  style={{
                    minHeight: 42,
                    borderRadius: 10,
                    border: activeGroup === value ? '1.5px solid #f97316' : '1px solid var(--border)',
                    background: activeGroup === value ? '#ffedd5' : 'var(--background)',
                    color: activeGroup === value ? '#c2410c' : 'var(--foreground)',
                    fontWeight: 900,
                    cursor: 'pointer',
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
                  <button key={`${action.type}-${action.points}`} onClick={() => onAction(selectedTeamId, action, { raiderName: selectedRaider?.member_name ?? null, defenderName: selectedDefender?.member_name ?? null })} disabled={!selectedTeamId} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, padding: '12px 8px', borderRadius: 12, border: `1.5px solid ${action.color}55`, background: `${action.color}18`, color: action.color, fontWeight: 900, cursor: !selectedTeamId ? 'not-allowed' : 'pointer', opacity: !selectedTeamId ? 0.55 : 1, transform: isPressed ? 'scale(0.98)' : undefined }}>
                    {isPressed && <Loader2 size={15} className="animate-spin" />}
                    {action.label}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <button
                onClick={() => setShowManualEntry(prev => !prev)}
                style={{ width: '100%', minHeight: 42, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', fontWeight: 900, cursor: 'pointer' }}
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
