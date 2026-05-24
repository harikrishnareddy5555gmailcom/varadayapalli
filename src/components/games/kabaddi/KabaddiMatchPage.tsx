import React from 'react';
import { Loader2 } from 'lucide-react';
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

type ScoreRow = {
  id: string;
  team_id: string | null;
  points: number;
  description: string | null;
  score_type: string;
  timestamp: string;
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

type Props = {
  game: GameRow;
  teams: TeamRow[];
  scores: ScoreRow[];
  timerLabel: string | null;
  selectedTeamId: string;
  setSelectedTeamId: (teamId: string) => void;
  canScores: boolean;
  canCommentary: boolean;
  actions: ScoreAction[];
  addScorePending: boolean;
  pendingScoreActionKey: string | null;
  onAction: (teamId: string, action: ScoreAction) => void;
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
  scores,
  timerLabel,
  selectedTeamId,
  setSelectedTeamId,
  canScores,
  canCommentary,
  actions,
  addScorePending,
  pendingScoreActionKey,
  onAction,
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ padding: '18px', borderRadius: 20, background: 'linear-gradient(135deg, #1f1305 0%, #7c2d12 52%, #111827 100%)', color: '#fff7ed', border: '1px solid #9a3412' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#fdba74' }}>Live Kabaddi Match</div>
            <h3 style={{ margin: '6px 0 4px', fontSize: 28, fontWeight: 900, letterSpacing: '-0.03em' }}>{game.title}</h3>
            <div style={{ color: '#fed7aa', fontWeight: 700, fontSize: 13 }}>{game.venue || 'Village Ground'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ display: 'inline-flex', padding: '8px 12px', borderRadius: 999, background: game.status === 'ongoing' ? '#22c55e22' : '#ffffff22', color: game.status === 'ongoing' ? '#86efac' : '#e5e7eb', fontSize: 12, fontWeight: 900, textTransform: 'uppercase' }}>
              {game.status === 'ongoing' ? 'Live' : game.status}
            </div>
            {timerLabel && <div style={{ marginTop: 10, fontSize: 32, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{timerLabel}</div>}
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
                    <div style={{ marginTop: 6, fontSize: 64, lineHeight: 0.95, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{total}</div>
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
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <KabaddiControls
          teams={teams}
          selectedTeamId={selectedTeamId}
          setSelectedTeamId={setSelectedTeamId}
          canScores={canScores && game.status === 'ongoing'}
          actions={actions}
          pending={addScorePending}
          pendingScoreActionKey={pendingScoreActionKey}
          onAction={onAction}
        />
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

function KabaddiControls({
  teams,
  selectedTeamId,
  setSelectedTeamId,
  canScores,
  actions,
  pending,
  pendingScoreActionKey,
  onAction,
}: {
  teams: TeamRow[];
  selectedTeamId: string;
  setSelectedTeamId: (teamId: string) => void;
  canScores: boolean;
  actions: ScoreAction[];
  pending: boolean;
  pendingScoreActionKey: string | null;
  onAction: (teamId: string, action: ScoreAction) => void;
}) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Raid And Defense Controls</h3>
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10 }}>
              {actions.map(action => {
                const isPressed = pendingScoreActionKey === `${action.type}:${action.points}`;
                return (
                  <button key={`${action.type}-${action.points}`} onClick={() => onAction(selectedTeamId, action)} disabled={!selectedTeamId || pending} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, padding: '14px 8px', borderRadius: 14, border: `1.5px solid ${action.color}55`, background: `${action.color}18`, color: action.color, fontWeight: 900, cursor: pending ? 'wait' : 'pointer', opacity: !selectedTeamId ? 0.55 : 1, transform: isPressed ? 'scale(0.98)' : undefined }}>
                    {isPressed && <Loader2 size={15} className="animate-spin" />}
                    {action.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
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
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{event.description || event.score_type.replace('_', ' ')}</div>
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
