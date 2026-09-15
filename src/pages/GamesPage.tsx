import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ChevronRight, ChevronDown, ChevronUp, Clock, Edit2, Play, Pause, Square,
  Plus, Minus, Trash2, Trophy, Zap, RotateCcw, Radio, Shield, Loader2,
  Camera, Users, Link, Star, BarChart2, UserCheck, AlertTriangle, Settings, RefreshCw,
} from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { supabase } from '@/services/supabaseService';
import { toast } from 'sonner';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { useTranslation } from '@/contexts/LanguageContext';
import { CricketMatchPage } from '@/components/games/cricket/CricketMatchPage';
import { CricketBallEditDraft } from '@/components/games/cricket/types';
import { KabaddiMatchPage } from '@/components/games/kabaddi/KabaddiMatchPage';
import { compressImage } from '@/lib/imageCompression';
import { StatusCompressionService } from '@/features/status/services/StatusCompressionService';
import { uploadFile } from '@/services/storageService';
import { deleteCloudinaryAsset, deleteCloudinaryAssets } from '@/services/cloudinaryDeleteService';
import {
  parseVillageRules,
  serializeVillageRules,
  VillageRulesConfig,
  VILLAGE_RULE_PRESETS,
} from '@/types/villageGamesRules';
import { broadcastVillageNotification } from '@/lib/notifications';

// ─── Types ────────────────────────────────────────────────────────────────────

type GameRow = {
  id: string; title: string; description: string | null;
  created_by: string;
  festival_date: string | null; venue: string | null;
  game_type: string; scoring_mode: string; target_score: number | null;
  match_duration_minutes: number | null; overs_limit: number | null;
  max_players_per_team?: number | null; rules_summary: string | null;
  status: 'planned' | 'ongoing' | 'completed'; winner_team_id: string | null;
  village_id?: string;
};

type TeamRow = {
  id: string; game_id: string; name: string; captain_name: string | null;
  color_tag: string | null; score_adjustment: number; wickets: number;
  overs: number; is_winner: boolean;
};

type MemberRow = {
  id: string; game_id: string; team_id: string; member_name: string;
  role: string; jersey_number: string | null; is_playing?: boolean;
  photo_url?: string | null;
  linked_user_id?: string | null;
};

type ScoreRow = {
  id: string; game_id: string; team_id: string | null; points: number;
  description: string | null; score_type: string; over_marker: string | null;
  batter_name?: string | null; bowler_name?: string | null; timestamp: string;
};

type CommentaryRow = {
  id: string; game_id: string; team_id: string | null; commentary: string;
  over_marker: string | null; created_by: string; created_at: string;
};

type CricketStateRow = {
  id: string; game_id: string; batting_team_id: string | null;
  bowling_team_id: string | null; striker_member_id: string | null;
  non_striker_member_id: string | null; bowler_member_id: string | null;
  current_over: number; current_ball_in_over: number;
  last_wicket_type: string | null; last_out_member_id: string | null; updated_at: string;
};

type CricketPlayerStatsRow = {
  id: string; game_id: string; member_id: string; team_id: string;
  runs_scored: number; balls_faced: number; fours: number; sixes: number;
  is_out: boolean; wicket_type: string | null; dismissed_by_member_id: string | null;
  overs_bowled_balls: number; maidens: number; runs_conceded: number; wickets_taken: number;
  wides: number; no_balls: number; run_outs_involved: number; updated_at: string;
};

type KabaddiStateRow = {
  id: string; game_id: string; current_raider_member_id: string | null;
  current_defender_member_id: string | null; raid_timer_duration_seconds: number;
  raid_timer_started_at: string | null; raid_timer_paused_remaining_seconds: number;
  raid_timer_is_active: boolean; updated_at: string;
};

type TimerRow = {
  id: string; game_id: string; start_time: string | null;
  end_time: string | null; duration: string | null; is_active: boolean;
  paused_elapsed_seconds?: number | null; timer_mode?: 'countdown' | 'running' | null;
};

type PermissionRow = {
  id: string; game_id: string; user_id: string;
  can_manage_game: boolean; can_manage_teams: boolean;
  can_update_scores: boolean; can_add_commentary: boolean;
  can_upload_memories: boolean; can_control_timer?: boolean;
};

type VillageMember = { user_id: string; full_name: string | null; role?: string | null };

type GameMemoryRow = {
  id: string; game_id: string; user_id: string;
  image_url: string | null; description: string | null; created_at: string;
};

const makeLocalId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

// ─── Constants ────────────────────────────────────────────────────────────────

const GAME_TYPES = [
  { value: 'kabaddi', label: 'Kabaddi', emoji: '🤼', defaultPlayers: 7 },
  { value: 'cricket', label: 'Cricket', emoji: '🏏', defaultPlayers: 11 },
  { value: 'volleyball', label: 'Volleyball', emoji: '🏐', defaultPlayers: 6 },
  { value: 'kho_kho', label: 'Kho Kho', emoji: '🏃', defaultPlayers: 9 },
  { value: 'running', label: 'Running', emoji: '🏅', defaultPlayers: 1 },
  { value: 'custom', label: 'Custom', emoji: '🎮', defaultPlayers: 5 },
];

const TEAM_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6',
];

const SCORE_ACTIONS: Record<string, { label: string; points: number; type: string; color: string }[]> = {
  kabaddi: [
    { label: 'Empty Raid', points: 0, type: 'empty_raid', color: '#64748b' },
    { label: '+1 Raid', points: 1, type: 'raid', color: '#3b82f6' },
    { label: '+2 Raid', points: 2, type: 'raid', color: '#2563eb' },
    { label: '+2 Super Raid', points: 2, type: 'super_raid', color: '#8b5cf6' },
    { label: '+1 Bonus', points: 1, type: 'bonus', color: '#22c55e' },
    { label: '+1 Tackle', points: 1, type: 'tackle', color: '#f97316' },
    { label: '+2 Super Tackle', points: 2, type: 'super_tackle', color: '#ea580c' },
    { label: '+2 All Out', points: 2, type: 'all_out', color: '#dc2626' },
    { label: '+1 Technical', points: 1, type: 'technical', color: '#0f766e' },
    { label: '-1 Penalty', points: -1, type: 'penalty', color: '#ef4444' },
  ],
  cricket: [
    { label: '0 Dot', points: 0, type: 'run', color: '#6b7280' },
    { label: '1 Run', points: 1, type: 'run', color: '#6b7280' },
    { label: '2 Runs', points: 2, type: 'run', color: '#6b7280' },
    { label: '3 Runs', points: 3, type: 'run', color: '#6b7280' },
    { label: '4 Boundary', points: 4, type: 'four', color: '#3b82f6' },
    { label: '6 Six!', points: 6, type: 'six', color: '#8b5cf6' },
    { label: 'Wide +1', points: 1, type: 'wide', color: '#f97316' },
    { label: 'No Ball', points: 1, type: 'no_ball', color: '#eab308' },
    { label: 'Bye', points: 1, type: 'bye', color: '#14b8a6' },
    { label: 'Leg Bye', points: 1, type: 'leg_bye', color: '#06b6d4' },
  ],
  volleyball: [
    { label: '+1 Point', points: 1, type: 'point', color: '#3b82f6' },
  ],
  kho_kho: [
    { label: '+1 Tag', points: 1, type: 'tag', color: '#3b82f6' },
    { label: '+1 Bonus', points: 1, type: 'bonus', color: '#22c55e' },
  ],
  running: [
    { label: '1st Place', points: 3, type: 'place', color: '#eab308' },
    { label: '2nd Place', points: 2, type: 'place', color: '#6b7280' },
    { label: '3rd Place', points: 1, type: 'place', color: '#f97316' },
  ],
  custom: [
    { label: '+1', points: 1, type: 'point', color: '#3b82f6' },
    { label: '+2', points: 2, type: 'point', color: '#22c55e' },
    { label: '+5', points: 5, type: 'point', color: '#8b5cf6' },
    { label: '-1', points: -1, type: 'penalty', color: '#ef4444' },
  ],
};

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket', 'retired_hurt'];

const DB_SCORE_TYPES = new Set(['points', 'bonus', 'wicket', 'over', 'note']);

function normalizeScoreType(type: string): string {
  if (DB_SCORE_TYPES.has(type)) return type;
  if (type === 'bonus') return 'bonus';
  if (type === 'wicket') return 'wicket';
  return 'points';
}

function getActionDescription(type: string, points: number): string | undefined {
  for (const actions of Object.values(SCORE_ACTIONS)) {
    const action = actions.find((entry) => entry.type === type && entry.points === points);
    if (action) return action.label;
  }
  return undefined;
}

function scoreActionKey(type: string, points: number) {
  return `${type}:${points}`;
}

function formatOvers(over: number, ball: number): string {
  return `${over}.${ball}`;
}

function formatOversFromBalls(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function isLegalCricketDelivery(type: string): boolean {
  return type !== 'wide' && type !== 'no_ball';
}

function isCricketExtra(type: string): boolean {
  return type === 'wide' || type === 'no_ball' || type === 'bye' || type === 'leg_bye';
}

function inferCricketEventType(score: Pick<ScoreRow, 'description' | 'score_type'>): string {
  const label = (score.description ?? '').toLowerCase();
  if (score.score_type === 'wicket' || label.includes('wicket')) return 'wicket';
  if (label.includes('wide')) return 'wide';
  if (label.includes('no ball')) return 'no_ball';
  if (label.includes('leg bye')) return 'leg_bye';
  if (label.includes('bye')) return 'bye';
  if (label.includes('six')) return 'six';
  if (label.includes('boundary') || label.includes('four')) return 'four';
  if (score.score_type === 'points') return 'run';
  return score.score_type;
}

function cricketBatterRuns(type: string, points: number): number {
  if (type === 'no_ball') return Math.max(0, Number(points) - 1);
  if (type === 'run' || type === 'four' || type === 'six') return Number(points);
  return 0;
}

function cricketActionDescription(type: string, points: number): string {
  const total = Number(points);
  if (type === 'no_ball') {
    const batRuns = cricketBatterRuns(type, total);
    return batRuns > 0 ? `No Ball +${batRuns}` : 'No Ball';
  }
  if (type === 'wide') return total > 1 ? `Wide +${total}` : 'Wide';
  return getActionDescription(type, total) ?? type.replace('_', ' ');
}

function cricketEventCode(score: ScoreRow): string {
  const eventType = inferCricketEventType(score);
  if (eventType === 'wicket') return 'W';
  if (eventType === 'wide') return Number(score.points ?? 0) > 1 ? `${score.points}Wd` : 'Wd';
  if (eventType === 'no_ball') {
    const batRuns = cricketBatterRuns(eventType, Number(score.points ?? 0));
    return batRuns > 0 ? `Nb+${batRuns}` : 'Nb';
  }
  if (eventType === 'leg_bye') return 'Lb';
  if (eventType === 'bye') return 'B';
  if (eventType === 'six') return '6';
  if (eventType === 'four') return '4';
  return String(score.points ?? 0);
}

function cricketRunRate(totalRuns: number, over: number, ball: number): string {
  const balls = over * 6 + ball;
  if (balls <= 0) return '0.00';
  return ((totalRuns * 6) / balls).toFixed(2);
}

const PERMISSION_LABELS = [
  { key: 'can_manage_game' as const, label: '🎮 Manage Game' },
  { key: 'can_manage_teams' as const, label: '🛡️ Teams' },
  { key: 'can_update_scores' as const, label: '⚡ Scores' },
  { key: 'can_control_timer' as const, label: '⏱️ Timer' },
  { key: 'can_add_commentary' as const, label: '🎙️ Commentary' },
  { key: 'can_upload_memories' as const, label: '📸 Memories' },
];

// ─── Utility ──────────────────────────────────────────────────────────────────

function formatSecs(secs: number | null): string {
  if (secs === null) return '--:--';
  const s = Math.max(0, secs);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function parseIntervalSeconds(value?: string | null): number | null {
  if (!value) return null;
  const simpleTime = value.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (simpleTime) {
    return Number(simpleTime[1]) * 3600 + Number(simpleTime[2]) * 60 + Number(simpleTime[3]);
  }

  let total = 0;
  const dayMatch = value.match(/(\d+)\s+days?/i);
  const hourMatch = value.match(/(\d+)\s+hours?/i);
  const minuteMatch = value.match(/(\d+)\s+mins?|(\d+)\s+minutes?/i);
  const secondMatch = value.match(/(\d+)\s+secs?|(\d+)\s+seconds?/i);
  if (dayMatch) total += Number(dayMatch[1]) * 86400;
  if (hourMatch) total += Number(hourMatch[1]) * 3600;
  if (minuteMatch) total += Number(minuteMatch[1] ?? minuteMatch[2]) * 60;
  if (secondMatch) total += Number(secondMatch[1] ?? secondMatch[2]);
  return total > 0 ? total : null;
}

function timerDurationSeconds(game: GameRow, timer: TimerRow | null): number | null {
  return parseIntervalSeconds(timer?.duration) ?? (game.match_duration_minutes ? game.match_duration_minutes * 60 : null);
}

function timerElapsedSeconds(timer: TimerRow | null, now: number): number {
  if (!timer) return 0;
  const activeElapsed = timer.is_active && timer.start_time
    ? Math.max(0, Math.floor((now - new Date(timer.start_time).getTime()) / 1000))
    : 0;
  return (timer.paused_elapsed_seconds ?? 0) + activeElapsed;
}

function timerRemainingSeconds(game: GameRow, timer: TimerRow | null, now: number): number | null {
  const mode = timer?.timer_mode ?? (timerDurationSeconds(game, timer) ? 'countdown' : 'running');
  const elapsed = timerElapsedSeconds(timer, now);
  if (mode === 'running') return elapsed;
  const total = timerDurationSeconds(game, timer);
  if (total === null) return elapsed;
  return Math.max(0, total - elapsed);
}

function statusColor(s: GameRow['status']) {
  if (s === 'ongoing') return '#22c55e';
  if (s === 'completed') return '#6b7280';
  return '#f59e0b';
}

function statusLabel(s: GameRow['status']) {
  if (s === 'ongoing') return '● LIVE';
  if (s === 'completed') return '✓ Done';
  return '○ Upcoming';
}

function gameEmoji(type: string) {
  return GAME_TYPES.find(g => g.value === type)?.emoji ?? '🎮';
}

// ─── Small reusable UI atoms ──────────────────────────────────────────────────

const Badge: React.FC<{ color?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ color = '#6b7280', children, style }) => (
  <span style={{
    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 10px',
    borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: '0.05em',
    color, border: `1.5px solid ${color}33`, background: `${color}15`, ...style,
  }}>{children}</span>
);

const Card: React.FC<{ children: React.ReactNode; style?: React.CSSProperties; onClick?: () => void }> = ({ children, style, onClick }) => (
  <div onClick={onClick} style={{
    background: 'hsl(var(--card))', border: '1.5px solid hsl(var(--border))', borderRadius: 16,
    overflow: 'hidden', cursor: onClick ? 'pointer' : undefined, ...style,
  }}>{children}</div>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
    {children}
  </div>
);

const SmallSpinner = ({ size = 14, color }: { size?: number; color?: string }) => (
  <Loader2 size={size} color={color} style={{ animation: 'spin 0.8s linear infinite' }} />
);

const IconBtn: React.FC<{ icon: React.ReactNode; onClick: () => void; color?: string; title?: string; size?: number; disabled?: boolean; loading?: boolean }> = ({ icon, onClick, color, title, size = 32, disabled, loading }) => (
  <button onClick={onClick} title={title} disabled={disabled || loading} style={{
    width: size, height: size, borderRadius: 8, border: '1.5px solid hsl(var(--border))',
    background: 'hsl(var(--background))', cursor: disabled || loading ? 'wait' : 'pointer', display: 'flex',
    alignItems: 'center', justifyContent: 'center', color: color ?? 'hsl(var(--muted-foreground))',
    transition: 'all .15s', flexShrink: 0, opacity: disabled ? 0.55 : 1,
  }}>{loading ? <SmallSpinner size={Math.max(12, size - 18)} color={color ?? 'hsl(var(--muted-foreground))'} /> : icon}</button>
);

const Divider: React.FC = () => (
  <div style={{ height: 1, background: 'hsl(var(--border))', margin: '0 -1px' }} />
);

const selectStyle: React.CSSProperties = {
  height: 40, borderRadius: 8, border: '1.5px solid hsl(var(--border))',
  background: 'hsl(var(--background))', padding: '0 10px', fontSize: 13, width: '100%',
  color: 'hsl(var(--foreground))',
};

// ─── Screen type ──────────────────────────────────────────────────────────────

type Screen =
  | { type: 'dashboard' }
  | { type: 'create'; editing?: GameRow }
  | { type: 'match'; gameId: string; tab: 'live' | 'teams' | 'players' | 'commentary' | 'rules' | 'memories' | 'permissions' | 'result' };

// ─── Main component ───────────────────────────────────────────────────────────

const GamesPage: React.FC = () => {
  const { user, role } = useAuth();
  const { t } = useTranslation();
  const { currentVillage } = useVillage();
  const qc = useQueryClient();
  const villageId = currentVillage?.id ?? null;
  const isAdminLevel = role === 'super_admin' || role === 'admin';

  const [screen, setScreen] = React.useState<Screen>({ type: 'dashboard' });
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'ongoing' | 'planned' | 'completed'>('ongoing');
  const [deleteGameId, setDeleteGameId] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(Date.now);
  const [serverNowOffsetMs, setServerNowOffsetMs] = React.useState(0);

  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const serverTimeQuery = useQuery({
    queryKey: ['server-time'],
    enabled: !!user?.id,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_server_time');
      if (error) throw error;
      return data as string;
    },
  });

  React.useEffect(() => {
    if (!serverTimeQuery.data) return;
    const serverMs = new Date(serverTimeQuery.data).getTime();
    if (Number.isFinite(serverMs)) {
      setServerNowOffsetMs(serverMs - Date.now());
    }
  }, [serverTimeQuery.data]);

  const syncedNow = now + serverNowOffsetMs;

  const gamesQuery = useQuery({
    queryKey: ['games', villageId],
    enabled: !!villageId,
    queryFn: async () => {
      const { data, error } = await supabase.from('games').select('*')
        .eq('village_id', villageId)
        .order('festival_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as GameRow[];
    },
  });

  const games = gamesQuery.data ?? [];
  const gameIds = games.map(g => g.id);

  const allTeamsQuery = useQuery({
    queryKey: ['game-teams-all', gameIds],
    enabled: gameIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('game_teams').select('*').in('game_id', gameIds).order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as TeamRow[];
    },
  });

  const allScoresQuery = useQuery({
    queryKey: ['game-scores-all', gameIds],
    enabled: gameIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('scores').select('*').in('game_id', gameIds).order('timestamp', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ScoreRow[];
    },
  });

  const timersQuery = useQuery({
    queryKey: ['game-timers-all', gameIds],
    enabled: gameIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('game_timers').select('*').in('game_id', gameIds);
      if (error) throw error;
      return (data ?? []) as TimerRow[];
    },
  });

  // Supabase Realtime subscription for game_timers in main match list
  React.useEffect(() => {
    const channel = supabase
      .channel('realtime-game-timers-dashboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_timers' },
        () => {
          qc.invalidateQueries({ queryKey: ['game-timers-all'] });
          qc.invalidateQueries({ queryKey: ['game-timer'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  const allTeams = allTeamsQuery.data ?? [];
  const allScores = allScoresQuery.data ?? [];
  const timers = timersQuery.data ?? [];

  const teamsForGame = (id: string) => allTeams.filter(t => t.game_id === id);
  const scoresForGame = (id: string) => allScores.filter(s => s.game_id === id);
  const timerForGame = (id: string) => timers.find(t => t.game_id === id) ?? null;

  const getTeamTotal = (teamId: string, gameId: string) => {
    const team = allTeams.find(t => t.id === teamId);
    return (team?.score_adjustment ?? 0) + scoresForGame(gameId).filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);
  };

  const getTimerSeconds = (game: GameRow, timer: TimerRow | null): number | null => {
    return timerRemainingSeconds(game, timer, syncedNow);
  };

  const deleteGame = useMutation({
    mutationFn: async (gameId: string) => {
      // ── Step 1: Collect all Cloudinary URLs before deleting from DB ───────────
      const [memoriesRes, membersRes] = await Promise.all([
        supabase.from('game_memories' as never).select('image_url').eq('game_id', gameId),
        supabase.from('game_team_members').select('photo_url').eq('game_id', gameId),
      ]);
      const cloudinaryUrls: (string | null)[] = [
        ...((memoriesRes.data ?? []) as { image_url: string | null }[]).map(r => r.image_url),
        ...((membersRes.data ?? []) as { photo_url: string | null }[]).map(r => r.photo_url),
      ];

      // ── Step 2: Delete all DB child tables (game_permissions MUST be deleted last) ─
      const tables = [
        'game_cricket_player_stats',
        'game_cricket_states',
        'game_substitutions',
        'scores',
        'game_commentary',
        'game_timers',
        'game_memories',
        'game_team_members',
        'game_teams',
        'game_permissions',
      ];
      for (const table of tables) {
        const { error } = await supabase.from(table as never).delete().eq('game_id', gameId);
        if (error) {
          console.warn(`[deleteGame] Warning deleting table ${table}:`, error);
        }
      }
      const { error } = await supabase.from('games').delete().eq('id', gameId);
      if (error) throw error;

      // ── Step 3: Clean up Cloudinary assets (fire-and-forget after DB success) ─
      deleteCloudinaryAssets(cloudinaryUrls).catch(console.warn);
    },
    onSuccess: () => {
      setDeleteGameId(null);
      if (screen.type === 'match' && screen.gameId === deleteGameId) setScreen({ type: 'dashboard' });
      qc.invalidateQueries({ queryKey: ['games'] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      qc.invalidateQueries({ queryKey: ['game-timers-all'] });
      toast.success('Game deleted (media cleaned up from Cloudinary)');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to delete game'),
  });

  const superAdminBulkDeleteCompleted = useMutation({
    mutationFn: async () => {
      const completedGameIds = games.filter(g => g.status === 'completed').map(g => g.id);
      if (completedGameIds.length === 0) throw new Error('No completed games to delete');
      // Collect Cloudinary URLs
      const [memoriesRes, membersRes] = await Promise.all([
        supabase.from('game_memories' as never).select('image_url').in('game_id', completedGameIds),
        supabase.from('game_team_members').select('photo_url').in('game_id', completedGameIds),
      ]);
      const urls: (string | null)[] = [
        ...((memoriesRes.data ?? []) as any[]).map((r: any) => r.image_url),
        ...((membersRes.data ?? []) as any[]).map((r: any) => r.photo_url),
      ];
      const tables = [
        'game_cricket_player_stats',
        'game_cricket_states',
        'game_substitutions',
        'scores',
        'game_commentary',
        'game_timers',
        'game_memories',
        'game_team_members',
        'game_teams',
        'game_permissions',
      ];
      for (const table of tables) {
        await supabase.from(table as never).delete().in('game_id', completedGameIds as string[]);
      }
      await supabase.from('games').delete().in('id', completedGameIds as string[]);
      deleteCloudinaryAssets(urls).catch(console.warn);
      return completedGameIds.length;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ['games'] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      toast.success(`Deleted ${count} completed game(s) + all media from Cloudinary`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Bulk delete failed'),
  });

  const filteredGames = games.filter(g => statusFilter === 'all' ? true : g.status === statusFilter);
  const isDeleteDialogOpen = !!deleteGameId;
  const closeDeleteDialog = React.useCallback(() => setDeleteGameId(null), []);
  useOverlayBackNavigation(isDeleteDialogOpen, closeDeleteDialog, 'delete-game-dialog');

  if (screen.type === 'create') {
    return (
      <GameCreateScreen
        editing={screen.editing}
        villageId={villageId ?? ''}
        userId={user?.id ?? ''}
        onBack={() => setScreen({ type: 'dashboard' })}
        onSaved={(id) => setScreen({ type: 'match', gameId: id, tab: 'teams' })}
      />
    );
  }

  if (screen.type === 'match') {
    const game = games.find(g => g.id === screen.gameId);
    if (!game) { setScreen({ type: 'dashboard' }); return null; }
    return (
      <MatchScreen
        game={game}
        tab={screen.tab}
        onTabChange={(tab) => setScreen({ type: 'match', gameId: screen.gameId, tab })}
        onBack={() => setScreen({ type: 'dashboard' })}
        onEdit={() => setScreen({ type: 'create', editing: game })}
        onDelete={() => setDeleteGameId(game.id)}
        userId={user?.id ?? ''}
        isAdminLevel={isAdminLevel}
        isSuperAdmin={role === 'super_admin'}
        now={syncedNow}
      />
    );
  }

  // ── Dashboard ──
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '16px 12px 80px' }}>

      {/* ── Hero Header ─────────────────────────────────────────────────── */}
      <div style={{
        borderRadius: 20, marginBottom: 24, overflow: 'hidden', position: 'relative',
        background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 40%, #1e3a5f 100%)',
        padding: '28px 24px',
      }}>
        {/* decorative circles */}
        <div style={{ position: 'absolute', top: -40, right: -40, width: 160, height: 160, borderRadius: '50%', background: 'rgba(139,92,246,0.15)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: -30, left: 60, width: 100, height: 100, borderRadius: '50%', background: 'rgba(59,130,246,0.12)', pointerEvents: 'none' }} />
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.04em', margin: 0, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 32 }}>🏆</span> Village Games
            </h1>
            <p style={{ fontSize: 13, color: '#94a3b8', margin: '6px 0 0', fontWeight: 500 }}>
              {games.length} match{games.length !== 1 ? 'es' : ''} · {games.filter(g => g.status === 'ongoing').length} live now
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {isAdminLevel && (
              <button
                onClick={() => setScreen({ type: 'create' })}
                style={{
                  display: 'flex', alignItems: 'center', gap: 7, padding: '11px 20px',
                  background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                  color: '#fff', border: 'none', borderRadius: 12, fontWeight: 700,
                  fontSize: 14, cursor: 'pointer', boxShadow: '0 4px 15px rgba(139,92,246,0.4)',
                  transition: 'all .2s',
                }}
              >
                <Plus size={16} /> New Game
              </button>
            )}
          </div>
        </div>

        {/* Stats row inside header */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 20, position: 'relative' }}>
          {([
            ['ongoing', '🟢', 'LIVE', '#22c55e'],
            ['planned', '🟡', 'UPCOMING', '#f59e0b'],
            ['completed', '✓', 'DONE', '#94a3b8'],
          ] as const).map(([status, emoji, label, color]) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              style={{
                padding: '14px 10px', borderRadius: 14, textAlign: 'center',
                border: `1.5px solid ${statusFilter === status ? color : color + '30'}`,
                background: statusFilter === status ? `${color}25` : `${color}10`,
                cursor: 'pointer', transition: 'all .2s',
                transform: statusFilter === status ? 'scale(1.03)' : 'scale(1)',
              }}
            >
              <div style={{ fontSize: 26, fontWeight: 900, color, lineHeight: 1 }}>
                {games.filter(g => g.status === status).length}
              </div>
              <div style={{ fontSize: 10, color: color + 'cc', fontWeight: 700, letterSpacing: '0.12em', marginTop: 4 }}>
                {emoji} {label}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* ── Super Admin Controls ────────────────────────────────────────── */}
      {role === 'super_admin' && (
        <div style={{
          borderRadius: 16, marginBottom: 20, padding: '16px 20px',
          background: 'linear-gradient(135deg, #7c2d1220, #b4510820)',
          border: '1.5px solid #f97316aa',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Settings size={16} style={{ color: '#f97316' }} />
            <span style={{ fontWeight: 800, fontSize: 14, color: '#f97316', letterSpacing: '0.04em' }}>MATCH MANAGEMENT CONTROLS</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              onClick={() => {
                if (!window.confirm(`Delete ALL ${games.filter(g => g.status === 'completed').length} completed games? This will also remove all Cloudinary media. CANNOT be undone!`)) return;
                superAdminBulkDeleteCompleted.mutate();
              }}
              disabled={superAdminBulkDeleteCompleted.isPending || games.filter(g => g.status === 'completed').length === 0}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px',
                borderRadius: 10, background: '#dc26261a', border: '1.5px solid #dc262650',
                color: '#ef4444', fontWeight: 700, fontSize: 13, cursor: 'pointer',
                opacity: games.filter(g => g.status === 'completed').length === 0 ? 0.4 : 1,
              }}
            >
              {superAdminBulkDeleteCompleted.isPending ? <SmallSpinner size={14} color="#ef4444" /> : <Trash2 size={14} />}
              Delete All Completed ({games.filter(g => g.status === 'completed').length}) + Media
            </button>
            <button
              onClick={() => {
                qc.invalidateQueries({ queryKey: ['games'] });
                qc.invalidateQueries({ queryKey: ['game-teams-all'] });
                qc.invalidateQueries({ queryKey: ['game-scores-all'] });
                qc.invalidateQueries({ queryKey: ['game-timers-all'] });
                toast.success('All game data refreshed');
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px',
                borderRadius: 10, background: '#3b82f61a', border: '1.5px solid #3b82f640',
                color: '#3b82f6', fontWeight: 700, fontSize: 13, cursor: 'pointer',
              }}
            >
              <RefreshCw size={14} /> Force Refresh All
            </button>
            <button
              onClick={() => setStatusFilter('all')}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px',
                borderRadius: 10, background: '#8b5cf61a', border: '1.5px solid #8b5cf640',
                color: '#8b5cf6', fontWeight: 700, fontSize: 13, cursor: 'pointer',
              }}
            >
              <BarChart2 size={14} /> View All ({games.length})
            </button>
          </div>
          <p style={{ margin: '12px 0 0', fontSize: 11, color: '#f97316bb', fontWeight: 500 }}>
            ⚠️ Destructive actions cannot be undone. Cloudinary assets are permanently deleted.
          </p>
        </div>
      )}

      {/* ── Filter Tabs ────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, overflowX: 'auto', padding: '2px 2px 8px' }}>
        {([
          ['all', 'All Games', games.length],
          ['ongoing', '🟢 Live', games.filter(g => g.status === 'ongoing').length],
          ['planned', '🟡 Upcoming', games.filter(g => g.status === 'planned').length],
          ['completed', '✓ Done', games.filter(g => g.status === 'completed').length],
        ] as const).map(([v, l, count]) => (
          <button key={v} onClick={() => setStatusFilter(v as typeof statusFilter)} style={{
            padding: '9px 16px', borderRadius: 999, fontWeight: 700, fontSize: 13, minHeight: 38,
            border: '1.5px solid', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all .15s',
            background: statusFilter === v ? 'hsl(var(--primary))' : 'hsl(var(--card))',
            color: statusFilter === v ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
            borderColor: statusFilter === v ? 'hsl(var(--primary))' : 'hsl(var(--border))',
            boxShadow: statusFilter === v ? '0 0 0 3px color-mix(in srgb, hsl(var(--primary)) 24%, transparent)' : 'none',
            display: 'flex', alignItems: 'center', gap: 7,
          }}>
            {l}
            <span style={{
              fontSize: 11, fontWeight: 900, padding: '1px 7px', borderRadius: 999,
              background: statusFilter === v ? 'rgba(255,255,255,0.2)' : 'hsl(var(--muted))',
              color: statusFilter === v ? '#fff' : 'hsl(var(--muted-foreground))',
              minWidth: 20, textAlign: 'center',
            }}>{count}</span>
          </button>
        ))}
      </div>

      {/* ── Games list ──────────────────────────────────────────────────── */}
      {gamesQuery.isLoading ? (
        <div style={{ textAlign: 'center', marginTop: 60, color: 'hsl(var(--muted-foreground))' }}>
          <SmallSpinner size={28} />
          <p style={{ marginTop: 12, fontWeight: 600 }}>Loading games…</p>
        </div>
      ) : filteredGames.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 20px', color: 'hsl(var(--muted-foreground))' }}>
          <div style={{ fontSize: 56, marginBottom: 12 }}>🏆</div>
          <p style={{ fontWeight: 700, fontSize: 16, margin: '0 0 8px' }}>No games found</p>
          <p style={{ fontSize: 13 }}>{isAdminLevel ? 'Create the first game using the button above.' : 'Check back soon!'}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredGames.map(game => {
            const gTeams = teamsForGame(game.id);
            const timer = timerForGame(game.id);
            const timerSecs = getTimerSeconds(game, timer);
            const canEditGameCard = isAdminLevel || game.created_by === user?.id;
            const isLive = game.status === 'ongoing';
            const sc = statusColor(game.status);

            return (
              <div
                key={game.id}
                style={{
                  borderRadius: 18, overflow: 'hidden',
                  border: `1.5px solid ${sc}30`,
                  background: 'hsl(var(--card))',
                  boxShadow: isLive ? `0 0 0 2px ${sc}40, 0 4px 20px ${sc}15` : '0 2px 8px rgba(0,0,0,0.06)',
                  transition: 'all .2s',
                }}
              >
                {/* Status bar at top */}
                <div style={{
                  height: 4,
                  background: isLive
                    ? `linear-gradient(90deg, ${sc}, ${sc}aa, ${sc})`
                    : sc,
                  backgroundSize: isLive ? '200% 100%' : undefined,
                  animation: isLive ? 'shimmer 2s linear infinite' : undefined,
                }} />

                <div style={{ padding: '16px 20px' }}>
                  {/* Top row: title + timer */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                        <span style={{ fontSize: 22 }}>{gameEmoji(game.game_type)}</span>
                        <span style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.02em', color: 'hsl(var(--foreground))' }}>{game.title}</span>
                        <Badge color={sc}>{statusLabel(game.status)}</Badge>
                        {isLive && <span style={{ fontSize: 10, fontWeight: 900, color: '#22c55e', animation: 'pulse 1.5s ease-in-out infinite', letterSpacing: '0.1em' }}>● LIVE</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        {game.venue && <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>📍 {game.venue}</span>}
                        {game.festival_date && <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>📅 {new Date(game.festival_date).toLocaleDateString('en-IN')}</span>}
                        <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                          {GAME_TYPES.find(g => g.value === game.game_type)?.label ?? game.game_type}
                        </span>
                      </div>
                    </div>
                    {timerSecs !== null && (
                      <div style={{
                        textAlign: 'center', flexShrink: 0, padding: '8px 12px', borderRadius: 12,
                        background: timer?.is_active ? '#22c55e15' : 'hsl(var(--muted))',
                        border: `1.5px solid ${timer?.is_active ? '#22c55e40' : 'hsl(var(--border))'}`,
                      }}>
                        <div style={{ fontSize: 22, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: timer?.is_active ? '#22c55e' : 'hsl(var(--foreground))' }}>
                          {formatSecs(timerSecs)}
                        </div>
                        <div style={{ fontSize: 9, color: timer?.is_active ? '#22c55e' : 'hsl(var(--muted-foreground))', fontWeight: 700, letterSpacing: '0.1em' }}>
                          {timer?.is_active ? '▶ RUNNING' : '⏸ PAUSED'}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Team scores */}
                  {gTeams.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: gTeams.length >= 2 ? '1fr auto 1fr' : '1fr', gap: 8, marginBottom: 14, alignItems: 'center' }}>
                      {gTeams.slice(0, 2).map((team, i) => {
                        const total = getTeamTotal(team.id, game.id);
                        const teamColor = team.color_tag ?? (i === 0 ? '#3b82f6' : '#ef4444');
                        const isWinner = game.winner_team_id === team.id;
                        return (
                          <React.Fragment key={team.id}>
                            <div style={{
                              padding: '12px 16px', borderRadius: 14,
                              background: `linear-gradient(135deg, ${teamColor}18, ${teamColor}08)`,
                              border: `1.5px solid ${teamColor}35`,
                              display: 'flex', alignItems: 'center',
                              justifyContent: i === 0 ? 'space-between' : 'space-between',
                              flexDirection: i === 0 ? 'row' : 'row-reverse',
                              gap: 8,
                            }}>
                              <div style={{ textAlign: i === 0 ? 'left' : 'right' }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: teamColor, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                  {isWinner ? '🏆 ' : ''}{team.name}
                                </div>
                                {team.captain_name && <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>C: {team.captain_name}</div>}
                                {game.game_type === 'cricket' && (
                                  <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>
                                    {team.wickets ?? 0}wkts · {team.overs ?? 0}ovs
                                  </div>
                                )}
                              </div>
                              <div style={{ fontSize: 36, fontWeight: 900, color: teamColor, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                                {total}
                              </div>
                            </div>
                            {i === 0 && gTeams.length >= 2 && (
                              <div style={{ textAlign: 'center', fontWeight: 900, fontSize: 14, color: 'hsl(var(--muted-foreground))', padding: '0 4px' }}>
                                VS
                              </div>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 12, background: 'hsl(var(--muted))', fontSize: 13, color: 'hsl(var(--muted-foreground))', textAlign: 'center' }}>
                      No teams set up yet
                    </div>
                  )}

                  {/* Action buttons */}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => setScreen({ type: 'match', gameId: game.id, tab: game.status === 'ongoing' ? 'live' : 'teams' })}
                      style={{
                        flex: 1, padding: '10px 0', borderRadius: 11, fontWeight: 700, fontSize: 13,
                        background: isLive ? 'linear-gradient(135deg, #22c55e, #16a34a)' : 'hsl(var(--primary))',
                        color: '#fff', border: 'none', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                        boxShadow: isLive ? '0 4px 12px rgba(34,197,94,0.35)' : undefined,
                      }}
                    >
                      {game.status === 'ongoing' ? <><Radio size={14} /> View Live</> : <><ChevronRight size={14} /> Open Match</>}
                    </button>
                    {canEditGameCard && (
                      <>
                        <IconBtn icon={<Edit2 size={14} />} onClick={() => setScreen({ type: 'create', editing: game })} title="Edit Game" />
                        <IconBtn icon={<Trash2 size={14} />} onClick={() => setDeleteGameId(game.id)} color="#ef4444" title="Delete Game + All Media" />
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete confirm dialog */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={open => !open && closeDeleteDialog()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertTriangle size={18} color="#ef4444" /> Delete Game?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the game, all scores, commentary, player records, match memories — and remove all photos and images from Cloudinary. <strong>This cannot be undone.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteGame.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={e => { e.preventDefault(); if (deleteGameId) deleteGame.mutate(deleteGameId); }}
            >
              {deleteGame.isPending ? 'Deleting…' : 'Delete Everything'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <style>{`
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
      `}</style>
    </div>
  );
};

// ─── GameCreateScreen ─────────────────────────────────────────────────────────

const GameCreateScreen: React.FC<{
  editing?: GameRow; villageId: string; userId: string;
  onBack: () => void; onSaved: (id: string) => void;
}> = ({ editing, villageId, userId, onBack, onSaved }) => {
  const qc = useQueryClient();
  const { t } = useTranslation();
  const [form, setForm] = React.useState({
    title: editing?.title ?? '',
    game_type: editing?.game_type ?? 'kabaddi',
    festival_date: editing?.festival_date ? new Date(editing.festival_date).toISOString().slice(0, 10) : '',
    venue: editing?.venue ?? '',
    match_duration_minutes: editing?.match_duration_minutes?.toString() ?? '',
    overs_limit: editing?.overs_limit?.toString() ?? '',
    max_players_per_team: editing?.max_players_per_team?.toString() ?? '',
    scoring_mode: editing?.scoring_mode ?? 'points',
    rules_summary: editing?.rules_summary ?? '',
  });

  const [villageRules, setVillageRules] = React.useState<VillageRulesConfig>(() =>
    parseVillageRules(editing?.rules_summary)
  );

  const selectedType = GAME_TYPES.find(g => g.value === form.game_type);

  React.useEffect(() => {
    if (!editing) {
      const t = GAME_TYPES.find(g => g.value === form.game_type);
      setForm(f => ({ ...f, max_players_per_team: t?.defaultPlayers.toString() ?? '' }));
    }
  }, [form.game_type, editing]);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        title: form.title.trim(),
        game_type: form.game_type,
        festival_date: form.festival_date ? new Date(`${form.festival_date}T00:00:00`).toISOString() : null,
        venue: form.venue.trim() || null,
        match_duration_minutes: form.match_duration_minutes ? Number(form.match_duration_minutes) : null,
        overs_limit: form.overs_limit ? Number(form.overs_limit) : null,
        max_players_per_team: form.max_players_per_team ? Number(form.max_players_per_team) : null,
        scoring_mode: form.scoring_mode,
        rules_summary: serializeVillageRules(villageRules),
      };
      if (editing) {
        const { error } = await supabase.from('games').update(payload).eq('id', editing.id);
        if (error) throw error;
        return editing.id;
      } else {
        const { data, error } = await supabase.from('games').insert({ ...payload, village_id: villageId, created_by: userId, status: 'planned' }).select('id').single();
        if (error) throw error;
        if (data?.id) {
          broadcastVillageNotification({
            villageId,
            title: `🎮 New Match Scheduled: ${payload.title}`,
            message: `${payload.title} (${payload.game_type || 'Game'}) scheduled. Tap to view teams & details!`,
            type: 'game',
            actionUrl: `/games?gameId=${data.id}`,
            referenceId: data.id,
            excludeUserId: userId,
          }).catch(err => console.warn('Failed to broadcast new match scheduled:', err));
        }
        return data.id as string;
      }
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ['games'] });
      toast.success(editing ? 'Game updated' : 'Game created!');
      onSaved(id);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save'),
  });

  const inp = (field: keyof typeof form) => ({
    value: form[field],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [field]: e.target.value })),
  });

  return (
    <div style={{ maxWidth: 620, margin: '0 auto', padding: '16px 12px 80px' }}>
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--muted-foreground))', fontWeight: 600, fontSize: 14, marginBottom: 20, padding: 0 }}>
        <ArrowLeft size={16} /> {t('back')}
      </button>

      <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 24px', letterSpacing: '-0.02em' }}>
        {editing ? '✏️ ' + t('editGame') : '🆕 ' + t('newGame')}
      </h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <Field label="Game Name *">
          <Input placeholder="e.g. Kabaddi Finals 2025" {...inp('title')} />
        </Field>

        <Field label="Game Type *">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {GAME_TYPES.map(g => (
              <button key={g.value} onClick={() => setForm(f => ({ ...f, game_type: g.value }))}
                style={{
                  padding: '12px 8px', borderRadius: 12, border: '2px solid',
                  borderColor: form.game_type === g.value ? 'hsl(var(--primary))' : 'hsl(var(--border))',
                  background: form.game_type === g.value ? 'hsl(var(--primary))' : 'hsl(var(--background))',
                  color: form.game_type === g.value ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                  cursor: 'pointer', fontWeight: 700, fontSize: 13, display: 'flex',
                  flexDirection: 'column', alignItems: 'center', gap: 4, transition: 'all .15s',
                }}>
                <span style={{ fontSize: 22 }}>{g.emoji}</span>
                {g.label}
              </button>
            ))}
          </div>
        </Field>

        {form.game_type === 'cricket' && (
          <div style={{ padding: 14, borderRadius: 12, background: '#3b82f610', border: '1.5px solid #3b82f630', fontSize: 13 }}>
            🏏 <strong>Cricket mode:</strong> Full ball-by-ball controls with bowling/batting team, striker, bowler, wicket tracking.
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field label="Festival Date">
            <Input type="date" {...inp('festival_date')} />
          </Field>
          <Field label="Venue">
            <Input placeholder="Ground / Hall name" {...inp('venue')} />
          </Field>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <Field label={form.game_type === 'cricket' ? 'Overs Limit' : 'Match Duration (min)'}>
            <Input type="number" placeholder={form.game_type === 'cricket' ? 'e.g. 20' : 'e.g. 40'} {...inp(form.game_type === 'cricket' ? 'overs_limit' : 'match_duration_minutes')} />
          </Field>
          <Field label="Players Per Team">
            <Input
              type="number"
              min={1}
              max={50}
              placeholder="e.g. 7, 8, 10 (or leave empty for open squad)"
              value={form.max_players_per_team}
              onChange={e => {
                const val = e.target.value;
                setForm(f => ({ ...f, max_players_per_team: val }));
                const num = Number(val);
                if (num > 0) {
                  setVillageRules(prev => {
                    const next = { ...prev };
                    if (form.game_type === 'kabaddi') {
                      next.kabaddi = { ...(next.kabaddi ?? {}), playersPerTeam: num };
                    } else if (form.game_type === 'cricket') {
                      next.cricket = { ...(next.cricket ?? {}), playersPerTeam: num };
                    }
                    return next;
                  });
                }
              }}
            />
          </Field>
        </div>

        {/* 🌾 Village Rules Preset Profile */}
        <div style={{
          borderRadius: 14,
          border: '1.5px solid hsl(var(--primary) / 0.25)',
          background: 'hsl(var(--card))',
          padding: '14px 16px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 20 }}>🌾</span>
              <div>
                <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Village Rules Preset</h4>
                <p style={{ margin: 0, fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>
                  Choose preset or customize live rules anytime inside the match (⚙️ Rules tab)
                </p>
              </div>
            </div>
            <select
              style={{ ...selectStyle, width: 'auto', minWidth: 200, padding: '7px 12px', fontSize: 12 }}
              value={villageRules.preset}
              onChange={e => {
                const selectedKey = e.target.value;
                const presetData = VILLAGE_RULE_PRESETS[selectedKey];
                if (presetData?.config) {
                  setVillageRules(prev => ({
                    ...prev,
                    ...presetData.config,
                    preset: selectedKey as any,
                  }));
                  if (presetData.config.kabaddi?.playersPerTeam) {
                    setForm(f => ({ ...f, max_players_per_team: String(presetData.config.kabaddi?.playersPerTeam) }));
                  } else if (presetData.config.cricket?.playersPerTeam) {
                    setForm(f => ({ ...f, max_players_per_team: String(presetData.config.cricket?.playersPerTeam) }));
                  }
                }
              }}
            >
              {Object.entries(VILLAGE_RULE_PRESETS).map(([key, item]) => (
                <option key={key} value={key}>{item.label}</option>
              ))}
            </select>
          </div>
        </div>

        <Field label="Notes / Custom Tournament Rules">
          <Textarea
            placeholder="Any special ground rules, umpire notes, or local village rules…"
            rows={2}
            value={villageRules.customNotes ?? ''}
            onChange={e => setVillageRules(r => ({ ...r, customNotes: e.target.value }))}
          />
        </Field>

        <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
          <button onClick={onBack} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', fontWeight: 700, cursor: 'pointer' }}>
            {t('cancel')}
          </button>
          <button
            onClick={() => save.mutate()}
            disabled={!form.title.trim() || save.isPending}
            style={{
              flex: 2, padding: '12px 0', borderRadius: 12, border: 'none',
              background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))',
              fontWeight: 700, fontSize: 15, cursor: 'pointer', opacity: !form.title.trim() ? 0.5 : 1,
            }}
          >
            {save.isPending ? t('loading') : editing ? t('saveChanges') : '→ ' + t('createMatch')}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── MatchScreen ──────────────────────────────────────────────────────────────

const MatchScreen: React.FC<{
  game: GameRow; tab: string;
  onTabChange: (t: 'live' | 'teams' | 'players' | 'commentary' | 'rules' | 'memories' | 'permissions' | 'result') => void;
  onBack: () => void; onEdit: () => void; onDelete: () => void;
  userId: string; isAdminLevel: boolean; isSuperAdmin: boolean; now: number;
}> = ({ game, tab, onTabChange, onBack, onEdit, onDelete, userId, isAdminLevel, isSuperAdmin, now }) => {
  const qc = useQueryClient();
  const { t } = useTranslation();

  const teamsQuery = useQuery({
    queryKey: ['game-teams', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_teams').select('*').eq('game_id', game.id).order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as TeamRow[];
    },
  });

  const scoresQuery = useQuery({
    queryKey: ['game-scores', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('scores').select('*').eq('game_id', game.id).order('timestamp', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ScoreRow[];
    },
  });

  const membersQuery = useQuery({
    queryKey: ['game-team-members', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_team_members').select('*').eq('game_id', game.id).order('created_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as MemberRow[];
    },
  });

  const commentaryQuery = useQuery({
    queryKey: ['game-commentary', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_commentary').select('*').eq('game_id', game.id).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as CommentaryRow[];
    },
  });

  const timerQuery = useQuery({
    queryKey: ['game-timer', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_timers').select('*').eq('game_id', game.id).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? null) as TimerRow | null;
    },
  });

  // Supabase Realtime subscription for active match state, team members, scores, and timers
  React.useEffect(() => {
    const channel = supabase
      .channel(`realtime-match-hub-${game.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_timers', filter: `game_id=eq.${game.id}` },
        (payload) => {
          if (payload.new) {
            qc.setQueryData(['game-timer', game.id], payload.new as TimerRow);
          } else {
            qc.setQueryData(['game-timer', game.id], null);
          }
          qc.invalidateQueries({ queryKey: ['game-timer', game.id] });
          qc.invalidateQueries({ queryKey: ['game-timers-all'] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_team_members', filter: `game_id=eq.${game.id}` },
        () => {
          qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_kabaddi_states', filter: `game_id=eq.${game.id}` },
        (payload) => {
          if (payload.new) {
            qc.setQueryData(['game-kabaddi-state', game.id], payload.new as KabaddiStateRow);
          }
          qc.invalidateQueries({ queryKey: ['game-kabaddi-state', game.id] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scores', filter: `game_id=eq.${game.id}` },
        () => {
          qc.invalidateQueries({ queryKey: ['game-scores', game.id] });
          qc.invalidateQueries({ queryKey: ['game-scores-all'] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [game.id, qc]);

  const permissionsQuery = useQuery({
    queryKey: ['game-permissions', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_permissions').select('*').eq('game_id', game.id);
      if (error) throw error;
      return (data ?? []) as PermissionRow[];
    },
  });

  const memoriesQuery = useQuery({
    queryKey: ['game-memories', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_memories' as never).select('*').eq('game_id', game.id).order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as GameMemoryRow[];
    },
  });

  const cricketStateQuery = useQuery({
    queryKey: ['game-cricket-state', game.id],
    enabled: game.game_type === 'cricket',
    queryFn: async () => {
      const { data, error } = await supabase.from('game_cricket_states').select('*').eq('game_id', game.id).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? null) as CricketStateRow | null;
    },
  });

  const cricketPlayerStatsQuery = useQuery({
    queryKey: ['game-cricket-player-stats', game.id],
    enabled: game.game_type === 'cricket',
    queryFn: async () => {
      const { data, error } = await supabase.from('game_cricket_player_stats').select('*').eq('game_id', game.id);
      if (error) throw error;
      return (data ?? []) as CricketPlayerStatsRow[];
    },
  });

  const kabaddiStateQuery = useQuery({
    queryKey: ['game-kabaddi-state', game.id],
    enabled: game.game_type === 'kabaddi',
    queryFn: async () => {
      const { data, error } = await supabase.from('game_kabaddi_states' as never).select('*').eq('game_id', game.id).maybeSingle();
      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? null) as KabaddiStateRow | null;
    },
  });

  const villageMembersQuery = useQuery({
    queryKey: ['village-members-game'],
    queryFn: async () => {
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('user_id, full_name')
        .eq('status', 'active')
        .order('full_name');
      if (profilesError) throw profilesError;

      // In stealth mode, super_admin identity is completely secret and not exposed in member lists
      return (profiles ?? []).map((member: any) => ({
        ...member,
        role: null,
      })) as VillageMember[];
    },
  });

  const teams = teamsQuery.data ?? [];
  const scores = scoresQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const commentary = commentaryQuery.data ?? [];
  const timer = timerQuery.data ?? null;
  const permissions = permissionsQuery.data ?? [];
  const memories = memoriesQuery.data ?? [];
  const cricketState = cricketStateQuery.data ?? null;
  const cricketPlayerStats = cricketPlayerStatsQuery.data ?? [];
  const kabaddiState = kabaddiStateQuery.data ?? null;
  const villageMembers = villageMembersQuery.data ?? [];

  const myPerm = permissions.find(p => p.user_id === userId);
  const isGameCreator = game.created_by === userId;
  const canManage = isAdminLevel || isGameCreator || !!myPerm?.can_manage_game;
  const canGrantPermissions = isSuperAdmin || isGameCreator;
  const canScores = canManage || !!myPerm?.can_update_scores;
  const canCommentary = canManage || !!myPerm?.can_add_commentary;
  const canMemories = canManage || !!myPerm?.can_upload_memories || !!userId;
  const canTimer = canManage || !!myPerm?.can_control_timer;
  const canTeams = canManage || !!myPerm?.can_manage_teams;

  const getTeamTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const getTimerSecs = (): number | null => {
    return timerRemainingSeconds(game, timer, now);
  };

  const timerSecs = getTimerSecs();
  const leadingTeam = teams.length > 0 ? teams.reduce((best, t) => getTeamTotal(t.id) > getTeamTotal(best.id) ? t : best, teams[0]) : null;
  const [timerMinutesDraft, setTimerMinutesDraft] = React.useState(() => String(game.match_duration_minutes ?? 30));
  const [timerSecondsDraft, setTimerSecondsDraft] = React.useState('');
  const [pendingTimerAction, setPendingTimerAction] = React.useState<string | null>(null);

  React.useEffect(() => {
    const seconds = timerDurationSeconds(game, timer);
    setTimerMinutesDraft(String(seconds ? Math.max(1, Math.round(seconds / 60)) : game.match_duration_minutes ?? 30));
  }, [game.id, game.match_duration_minutes, timer?.duration]);

  const invalidateTimerQueries = () => {
    qc.invalidateQueries({ queryKey: ['game-timer', game.id] });
    qc.invalidateQueries({ queryKey: ['game-timers-all'] });
    qc.invalidateQueries({ queryKey: ['games'] });
  };

  const startTimer = useMutation({
    onMutate: async () => {
      setPendingTimerAction('start');
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      const optimisticTimer: TimerRow = {
        id: timer?.id ?? `local-${game.id}`,
        game_id: game.id,
        start_time: new Date(now).toISOString(),
        end_time: null,
        duration: timer?.duration ?? (game.match_duration_minutes ? `${game.match_duration_minutes} minutes` : `${Math.max(1, Number(timerMinutesDraft) || 30)} minutes`),
        is_active: true,
        paused_elapsed_seconds: timer?.paused_elapsed_seconds ?? 0,
        timer_mode: timer?.timer_mode ?? 'countdown',
      };
      qc.setQueryData(['game-timer', game.id], optimisticTimer);
      return { previous };
    },
    mutationFn: async () => {
      const nowIso = new Date(now).toISOString();
      if (timer) {
        const { data, error } = await supabase.from('game_timers').update({ is_active: true, start_time: nowIso }).eq('id', timer.id).select('*').single();
        if (error) throw error;
        return data as TimerRow;
      } else {
        const minutes = Math.max(1, Number(timerMinutesDraft) || game.match_duration_minutes || 30);
        const { data, error } = await supabase.from('game_timers').insert({
          game_id: game.id,
          is_active: true,
          start_time: nowIso,
          paused_elapsed_seconds: 0,
          timer_mode: 'countdown',
          duration: `${minutes} minutes`,
        }).select('*').single();
        if (error) throw error;
        return data as TimerRow;
      }
    },
    onSuccess: (data) => {
      qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const pauseTimer = useMutation({
    onMutate: async () => {
      setPendingTimerAction('pause');
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      if (timer) {
        qc.setQueryData(['game-timer', game.id], {
          ...timer,
          is_active: false,
          start_time: null,
          paused_elapsed_seconds: timerElapsedSeconds(timer, now),
        });
      }
      return { previous };
    },
    mutationFn: async () => {
      if (!timer) return;
      const elapsed = timerElapsedSeconds(timer, now);
      const { data, error } = await supabase.from('game_timers').update({ is_active: false, start_time: null, paused_elapsed_seconds: elapsed }).eq('id', timer.id).select('*').single();
      if (error) throw error;
      return data as TimerRow;
    },
    onSuccess: (data) => {
      if (data) qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const resetTimer = useMutation({
    onMutate: async () => {
      setPendingTimerAction('reset');
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      if (timer) {
        qc.setQueryData(['game-timer', game.id], { ...timer, is_active: false, start_time: null, paused_elapsed_seconds: 0 });
      }
      return { previous };
    },
    mutationFn: async () => {
      if (!timer) return;
      const { data, error } = await supabase.from('game_timers').update({ is_active: false, start_time: null, paused_elapsed_seconds: 0 }).eq('id', timer.id).select('*').single();
      if (error) throw error;
      return data as TimerRow;
    },
    onSuccess: (data) => {
      if (data) qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const setTimerDuration = useMutation({
    onMutate: async (minutes: number) => {
      const safeMinutes = Math.max(1, Math.min(240, Math.round(minutes)));
      setPendingTimerAction(`duration:${safeMinutes}`);
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      const currentTimer = timer;
      const elapsed = timerElapsedSeconds(currentTimer, now);
      qc.setQueryData(['game-timer', game.id], {
        id: currentTimer?.id ?? `local-${game.id}`,
        game_id: game.id,
        end_time: null,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: Math.min(elapsed, safeMinutes * 60),
        timer_mode: 'countdown',
        duration: `${safeMinutes} minutes`,
      } as TimerRow);
      return { previous };
    },
    mutationFn: async (minutes: number) => {
      const safeMinutes = Math.max(1, Math.min(240, Math.round(minutes)));
      const currentTimer = timer;
      const elapsed = timerElapsedSeconds(currentTimer, now);
      const payload = {
        game_id: game.id,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: Math.min(elapsed, safeMinutes * 60),
        timer_mode: 'countdown',
        duration: `${safeMinutes} minutes`,
      };
      const { data, error } = await supabase.from('game_timers').upsert(payload, { onConflict: 'game_id' }).select('*').single();
      if (error) throw error;
      return data as TimerRow;
    },
    onSuccess: (data) => {
      qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
      toast.success('Timer duration set');
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const adjustTimerSeconds = useMutation({
    onMutate: async (deltaSeconds: number) => {
      setPendingTimerAction(`adjust:${deltaSeconds}`);
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      const currentTimer = timer;
      const total = timerDurationSeconds(game, currentTimer);
      const mode = currentTimer?.timer_mode ?? (total ? 'countdown' : 'running');
      const elapsed = timerElapsedSeconds(currentTimer, now);
      const nextElapsed = mode === 'countdown'
        ? Math.max(0, Math.min(total ?? 0, elapsed - deltaSeconds))
        : Math.max(0, elapsed + deltaSeconds);
      qc.setQueryData(['game-timer', game.id], {
        id: currentTimer?.id ?? `local-${game.id}`,
        game_id: game.id,
        end_time: null,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: nextElapsed,
        timer_mode: mode,
        duration: currentTimer?.duration ?? (game.match_duration_minutes ? `${game.match_duration_minutes} minutes` : null),
      } as TimerRow);
      return { previous };
    },
    mutationFn: async (deltaSeconds: number) => {
      const currentTimer = timer;
      const total = timerDurationSeconds(game, currentTimer);
      const mode = currentTimer?.timer_mode ?? (total ? 'countdown' : 'running');
      const elapsed = timerElapsedSeconds(currentTimer, now);
      const nextElapsed = mode === 'countdown'
        ? Math.max(0, Math.min(total ?? 0, elapsed - deltaSeconds))
        : Math.max(0, elapsed + deltaSeconds);
      const payload = {
        game_id: game.id,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: nextElapsed,
        timer_mode: mode,
        duration: currentTimer?.duration ?? (game.match_duration_minutes ? `${game.match_duration_minutes} minutes` : null),
      };
      const { data, error } = await supabase.from('game_timers').upsert(payload, { onConflict: 'game_id' }).select('*').single();
      if (error) throw error;
      return data as TimerRow;
    },
    onSuccess: (data) => {
      qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const setTimerRemainingSeconds = useMutation({
    onMutate: async (seconds: number) => {
      const safeSeconds = Math.max(0, Math.min(24 * 60 * 60, Math.round(seconds)));
      setPendingTimerAction(`set-seconds:${safeSeconds}`);
      await qc.cancelQueries({ queryKey: ['game-timer', game.id] });
      const previous = qc.getQueryData<TimerRow | null>(['game-timer', game.id]);
      const currentTimer = timer;
      const currentTotal = timerDurationSeconds(game, currentTimer);
      const nextTotal = Math.max(currentTotal ?? safeSeconds, safeSeconds, 1);
      qc.setQueryData(['game-timer', game.id], {
        id: currentTimer?.id ?? `local-${game.id}`,
        game_id: game.id,
        end_time: null,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: Math.max(0, nextTotal - safeSeconds),
        timer_mode: 'countdown',
        duration: `${nextTotal} seconds`,
      } as TimerRow);
      return { previous };
    },
    mutationFn: async (seconds: number) => {
      const safeSeconds = Math.max(0, Math.min(24 * 60 * 60, Math.round(seconds)));
      const currentTimer = timer;
      const currentTotal = timerDurationSeconds(game, currentTimer);
      const nextTotal = Math.max(currentTotal ?? safeSeconds, safeSeconds, 1);
      const payload = {
        game_id: game.id,
        is_active: currentTimer?.is_active ?? false,
        start_time: currentTimer?.is_active ? new Date(now).toISOString() : null,
        paused_elapsed_seconds: Math.max(0, nextTotal - safeSeconds),
        timer_mode: 'countdown',
        duration: `${nextTotal} seconds`,
      };
      const { data, error } = await supabase.from('game_timers').upsert(payload, { onConflict: 'game_id' }).select('*').single();
      if (error) throw error;
      return data as TimerRow;
    },
    onSuccess: (data) => {
      qc.setQueryData(['game-timer', game.id], data);
      invalidateTimerQueries();
    },
    onSettled: () => setPendingTimerAction(null),
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-timer', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const setStatus = useMutation({
    mutationFn: async (status: 'planned' | 'ongoing' | 'completed') => {
      const patch: Record<string, unknown> = { status };
      if (status === 'completed') {
        const topScore = teams.length > 0 ? Math.max(...teams.map(t => getTeamTotal(t.id))) : 0;
        const topTeams = teams.filter(t => getTeamTotal(t.id) === topScore);
        patch.winner_team_id = topTeams.length === 1 ? topTeams[0].id : null;
      } else if (status === 'ongoing') {
        patch.winner_team_id = null;
      }
      const { error } = await supabase.from('games').update(patch).eq('id', game.id);
      if (error) throw error;

      if (status === 'ongoing' && game.status !== 'ongoing') {
        const targetVillageId = (game as any).village_id || '';
        if (targetVillageId) {
          broadcastVillageNotification({
            villageId: targetVillageId,
            title: `🏆 Match is LIVE: ${game.title}`,
            message: `${game.title} has just started! Tap to follow live scores and commentary.`,
            type: 'game',
            actionUrl: `/games?gameId=${game.id}`,
            referenceId: game.id,
            excludeUserId: userId,
          }).catch(err => console.warn('Failed to broadcast live game start:', err));
        }
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['games'] }); toast.success('Match status updated'); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const adjustTeamScore = useMutation({
    mutationFn: async ({ teamId, delta, reason }: { teamId: string; delta: number; reason: string }) => {
      const team = teams.find(t => t.id === teamId);
      if (!team) throw new Error('Team not found');
      const currentAdj = team.score_adjustment ?? 0;
      const { error: teamErr } = await supabase
        .from('game_teams')
        .update({ score_adjustment: currentAdj + delta })
        .eq('id', teamId);
      if (teamErr) throw teamErr;

      // Log to game commentary audit
      await supabase.from('game_commentary').insert({
        game_id: game.id,
        team_id: teamId,
        commentary: `⚡ [Match Control] Score adjusted by ${delta > 0 ? `+${delta}` : delta} for ${team.name}: ${reason}`,
        created_by: userId,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-commentary', game.id] });
      toast.success('Score adjusted successfully');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Adjustment failed'),
  });

  const activeVillageRules = parseVillageRules(game.rules_summary);
  const canEditRules = canManage || (canScores && !!activeVillageRules.delegation?.canAdminEditRules);

  const TABS = [
    { key: 'live', label: '📊 ' + t('scoreboard') },
    { key: 'teams', label: '🛡️ ' + t('teams') },
    { key: 'players', label: '👤 ' + t('players') },
    { key: 'commentary', label: '🎙️ ' + t('commentary') },
    { key: 'rules', label: '⚙️ ' + (t('rules') || 'Rules') },
    { key: 'memories', label: t('memories') },
    ...(canGrantPermissions ? [{ key: 'permissions', label: '🔑 ' + t('permissions') }] : []),
    { key: 'result', label: t('result') },
  ];

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '16px 12px 80px' }}>
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'hsl(var(--muted-foreground))', fontWeight: 600, fontSize: 14, marginBottom: 16, padding: 0 }}>
        <ArrowLeft size={16} /> {t('allGames')}
      </button>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 22 }}>{gameEmoji(game.game_type)}</span>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{game.title}</h2>
            <Badge color={statusColor(game.status)}>{statusLabel(game.status)}</Badge>
          </div>
          {game.venue && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>📍 {game.venue}</p>}
        </div>
        {canManage && (
          <div style={{ display: 'flex', gap: 6 }}>
            <IconBtn icon={<Edit2 size={14} />} onClick={onEdit} title="Edit" />
            <IconBtn icon={<Trash2 size={14} />} onClick={onDelete} color="#ef4444" title="Delete" />
          </div>
        )}
      </div>

      {/* Match controls */}
      {canManage && (
        <div style={{ display: 'flex', gap: 8, margin: '14px 0', flexWrap: 'wrap' }}>
          {game.status === 'planned' && (
            <button onClick={() => setStatus.mutate('ongoing')} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, background: '#22c55e', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
              <Play size={14} /> Start Match
            </button>
          )}
          {game.status === 'ongoing' && (
            <button onClick={() => setStatus.mutate('completed')} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, background: '#6b7280', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
              <Square size={14} /> End Match
            </button>
          )}
          {game.status === 'completed' && (
            <button onClick={() => setStatus.mutate('ongoing')} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 10, background: '#f59e0b', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
              <Play size={14} /> Resume
            </button>
          )}
        </div>
      )}

      {/* Super Admin Controls — Match Command Center */}
      {isSuperAdmin && (
        <div style={{
          margin: '6px 0 16px',
          padding: '16px 18px',
          borderRadius: 16,
          border: '1.5px solid #ef444440',
          background: 'linear-gradient(135deg, #ef44440f, #7f1d1d0a)',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 4px 20px rgba(239,68,68,0.08)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 16 }}>⚡</span>
              <span style={{ fontSize: 12, fontWeight: 900, color: '#ef4444', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Match Command Center
              </span>
              <span style={{ fontSize: 9, fontWeight: 900, padding: '2px 6px', borderRadius: 4, background: '#ef444420', color: '#f87171' }}>
                ADVANCED CONTROLS
              </span>
            </div>
          </div>

          {/* Direct Team Score Overrides */}
          {teams.length > 0 && (
            <div style={{ marginBottom: 14, padding: 10, borderRadius: 12, background: 'rgba(0,0,0,0.25)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: '#fed7aa', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                🎯 Direct Score Overrides (Instant with Audit)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {teams.map(team => (
                  <div key={team.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: team.color_tag ?? '#fff' }}>
                      {team.name}: <strong>{getTeamTotal(team.id)} pts</strong>
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {[-5, -1, 1, 2, 5].map(d => (
                        <button
                          key={d}
                          onClick={() => {
                            const reason = window.prompt(`Reason for ${d > 0 ? `+${d}` : d} adjustment to ${team.name}:`, 'Umpire correction') ?? '';
                            if (!reason.trim()) return;
                            adjustTeamScore.mutate({ teamId: team.id, delta: d, reason: reason.trim() });
                          }}
                          style={{
                            padding: '4px 8px', borderRadius: 6,
                            border: `1px solid ${d > 0 ? '#22c55e50' : '#ef444450'}`,
                            background: d > 0 ? '#22c55e15' : '#ef444415',
                            color: d > 0 ? '#86efac' : '#fca5a5',
                            fontSize: 11, fontWeight: 900, cursor: 'pointer',
                          }}
                        >
                          {d > 0 ? `+${d}` : d}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              onClick={() => { if (!window.confirm('Force set this match to PLANNED? This will reset the status and clear winner.')) return; setStatus.mutate('planned'); }}
              style={{ padding: '7px 14px', borderRadius: 9, border: '1.5px solid #f59e0b50', background: '#f59e0b12', color: '#f59e0b', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              ⏮ Reset to Planned
            </button>
            <button
              onClick={() => { if (!window.confirm('Force END match and auto-calculate winner?')) return; setStatus.mutate('completed'); }}
              style={{ padding: '7px 14px', borderRadius: 9, border: '1.5px solid #ef444450', background: '#ef444412', color: '#ef4444', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              ⛔ Force End Match
            </button>
            <button
              onClick={async () => {
                if (!window.confirm('Delete ALL scores for this match? This cannot be undone.')) return;
                const { error } = await supabase.from('scores').delete().eq('game_id', game.id);
                if (error) { toast.error('Failed to clear scores'); return; }
                qc.invalidateQueries({ queryKey: ['scores', game.id] });
                toast.success('All scores cleared');
              }}
              style={{ padding: '7px 14px', borderRadius: 9, border: '1.5px solid #8b5cf650', background: '#8b5cf612', color: '#8b5cf6', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              🗑 Clear All Scores
            </button>
            <button
              onClick={async () => {
                if (!window.confirm('Delete ALL commentary for this match?')) return;
                const { error } = await supabase.from('game_commentary').delete().eq('game_id', game.id);
                if (error) { toast.error('Failed to clear commentary'); return; }
                qc.invalidateQueries({ queryKey: ['game-commentary', game.id] });
                toast.success('Commentary cleared');
              }}
              style={{ padding: '7px 14px', borderRadius: 9, border: '1.5px solid #3b82f650', background: '#3b82f612', color: '#3b82f6', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
              🗑 Clear Commentary
            </button>
          </div>
        </div>
      )}

      {canTimer && (
        <TimerControlPanel
          timer={timer}
          timerSecs={timerSecs}
          timerMinutesDraft={timerMinutesDraft}
          setTimerMinutesDraft={setTimerMinutesDraft}
          timerSecondsDraft={timerSecondsDraft}
          setTimerSecondsDraft={setTimerSecondsDraft}
          onStart={() => startTimer.mutate()}
          onPause={() => pauseTimer.mutate()}
          onReset={() => resetTimer.mutate()}
          onSetDuration={(minutes) => setTimerDuration.mutate(minutes)}
          onAdjustSeconds={(seconds) => adjustTimerSeconds.mutate(seconds)}
          onSetRemainingSeconds={(seconds) => setTimerRemainingSeconds.mutate(seconds)}
          pendingAction={pendingTimerAction}
        />
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 4, marginBottom: 20, borderBottom: '2px solid hsl(var(--border))' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => onTabChange(t.key as never)} style={{
            padding: '8px 14px', borderRadius: '10px 10px 0 0', fontWeight: 600, fontSize: 13,
            border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all .15s',
            background: tab === t.key ? 'hsl(var(--primary))' : 'transparent',
            color: tab === t.key ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
            borderBottom: tab === t.key ? '2px solid hsl(var(--primary))' : '2px solid transparent',
            marginBottom: -2,
          }}>{t.label}</button>
        ))}
      </div>

      {tab === 'live' && (
        <LiveTab game={game} teams={teams} scores={scores} timer={timer} timerSecs={timerSecs} members={members} cricketState={cricketState} cricketPlayerStats={cricketPlayerStats} kabaddiState={kabaddiState} commentary={commentary} villageMembers={villageMembers} canScores={canScores} canCommentary={canCommentary} userId={userId} qc={qc} now={now} onStartMatch={() => { if (game.status === 'planned') setStatus.mutate('ongoing'); if (!timer?.is_active) startTimer.mutate(); }} />
      )}
      {tab === 'teams' && (
        <TeamsTab game={game} teams={teams} canTeams={canTeams} userId={userId} qc={qc} />
      )}
      {tab === 'players' && (
        <PlayersTab game={game} teams={teams} members={members} canTeams={canTeams} userId={userId} qc={qc} villageMembers={villageMembers} isSuperAdmin={isSuperAdmin} />
      )}
      {tab === 'commentary' && (
        <CommentaryTab game={game} teams={teams} commentary={commentary} villageMembers={villageMembers} canCommentary={canCommentary} userId={userId} qc={qc} />
      )}
      {tab === 'rules' && (
        <MatchRulesTab game={game} canManageRules={canEditRules} isSuperAdmin={isSuperAdmin} qc={qc} />
      )}
      {tab === 'memories' && (
        <GameMemoriesTab game={game} memories={memories} villageMembers={villageMembers} canMemories={canMemories} canManage={canManage} userId={userId} qc={qc} />
      )}
      {tab === 'permissions' && canGrantPermissions && (
        <PermissionsTab game={game} permissions={permissions} villageMembers={villageMembers} userId={userId} isAdminLevel={isAdminLevel} qc={qc} />
      )}
      {tab === 'result' && (
        <ResultTab game={game} teams={teams} scores={scores} members={members} canEditResult={canManage} qc={qc} />
      )}
    </div>
  );
};

// ─── LiveTab ──────────────────────────────────────────────────────────────────

const TimerControlPanel: React.FC<{
  timer: TimerRow | null;
  timerSecs: number | null;
  timerMinutesDraft: string;
  setTimerMinutesDraft: (value: string) => void;
  timerSecondsDraft: string;
  setTimerSecondsDraft: (value: string) => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onSetDuration: (minutes: number) => void;
  onAdjustSeconds: (seconds: number) => void;
  onSetRemainingSeconds: (seconds: number) => void;
  pendingAction?: string | null;
}> = ({
  timer,
  timerSecs,
  timerMinutesDraft,
  setTimerMinutesDraft,
  timerSecondsDraft,
  setTimerSecondsDraft,
  onStart,
  onPause,
  onReset,
  onSetDuration,
  onAdjustSeconds,
  onSetRemainingSeconds,
  pendingAction,
}) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const quickMinutes = [10, 15, 20, 30, 45, 60];
  const currentMinutes = Math.max(1, Number(timerMinutesDraft) || 30);
  const manualSeconds = Math.max(0, Math.round(Number(timerSecondsDraft) || 0));
  const isRunning = !!timer?.is_active;

  return (
    <Card style={{ margin: '14px 0 18px', borderRadius: 16, overflow: 'hidden', border: '1.5px solid hsl(var(--border))' }}>
      {/* Header bar (always visible, collapsible toggle) */}
      <div 
        onClick={() => setIsOpen(!isOpen)}
        style={{ 
          padding: '12px 14px', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between', 
          cursor: 'pointer',
          background: 'hsl(var(--card))',
          borderBottom: isOpen ? '1px solid hsl(var(--border))' : 'none',
          userSelect: 'none'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16 }}>⏱️</span>
          <span style={{ fontSize: 13, fontWeight: 800, color: 'hsl(var(--foreground))' }}>
            Match Timer Settings
          </span>
          <span style={{ 
            fontSize: 10, 
            fontWeight: 900, 
            padding: '2px 6px', 
            borderRadius: 6,
            background: isRunning ? '#22c55e1c' : '#f59e0b1c',
            color: isRunning ? '#22c55e' : '#f59e0b',
          }}>
            {timerSecs !== null ? formatSecs(timerSecs) : '--:--'} ({isRunning ? 'ACTIVE' : 'PAUSED'})
          </span>
        </div>
        <div style={{ color: 'hsl(var(--muted-foreground))', display: 'flex', alignItems: 'center' }}>
          {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </div>

      {/* Expanded panel controls */}
      {isOpen && (
        <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, background: 'hsl(var(--background))' }}>
          {/* Main Action buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {isRunning ? (
              <button onClick={onPause} style={timerButtonStyle('#f59e0b')}>
                {pendingAction === 'pause' ? <SmallSpinner size={16} color="#fff" /> : <Pause size={16} />} Pause Timer
              </button>
            ) : (
              <button onClick={onStart} style={timerButtonStyle('#22c55e')}>
                {pendingAction === 'start' ? <SmallSpinner size={16} color="#fff" /> : <Play size={16} />} {timer ? 'Resume Timer' : 'Start Timer'}
              </button>
            )}
            <button onClick={onReset} disabled={!timer} style={timerOutlineButtonStyle}>
              {pendingAction === 'reset' ? <SmallSpinner size={16} /> : <RotateCcw size={16} />} Reset
            </button>
          </div>

          <div style={{ borderTop: '1px solid hsl(var(--border))', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {/* Manual seconds setting */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(120px, 0.9fr)', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <Clock size={15} style={{ color: 'hsl(var(--muted-foreground))', flexShrink: 0 }} />
                <Input
                  type="number"
                  min={0}
                  max={86400}
                  value={timerSecondsDraft}
                  onChange={e => setTimerSecondsDraft(e.target.value)}
                  placeholder={timerSecs !== null ? String(timerSecs) : 'Seconds'}
                  style={{ height: 40, fontSize: 14, fontWeight: 700 }}
                  aria-label="Set remaining timer seconds"
                />
              </label>
              <button onClick={() => onSetRemainingSeconds(manualSeconds)} disabled={timerSecondsDraft.trim() === ''} style={{ ...timerButtonStyle('#0f766e'), width: '100%', minHeight: 40 }}>
                {pendingAction === `set-seconds:${manualSeconds}` && <SmallSpinner size={15} color="#fff" />} Set to {manualSeconds}s
              </button>
            </div>

            {/* Manual minutes setting */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(120px, 0.9fr)', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <Clock size={15} style={{ color: 'hsl(var(--muted-foreground))', flexShrink: 0 }} />
                <Input
                  type="number"
                  min={1}
                  max={240}
                  value={timerMinutesDraft}
                  onChange={e => setTimerMinutesDraft(e.target.value)}
                  style={{ height: 40, fontSize: 14, fontWeight: 700 }}
                  aria-label="Timer duration minutes"
                />
              </label>
              <button onClick={() => onSetDuration(currentMinutes)} style={{ ...timerButtonStyle('#3b82f6'), width: '100%', minHeight: 40 }}>
                {pendingAction === `duration:${currentMinutes}` && <SmallSpinner size={15} color="#fff" />} Save {currentMinutes}m
              </button>
            </div>

            {/* Quick minute selection chips */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {quickMinutes.map(minutes => (
                <button
                  key={minutes}
                  onClick={() => {
                    setTimerMinutesDraft(String(minutes));
                    onSetDuration(minutes);
                  }}
                  style={{
                    ...timerChipStyle(false),
                    flex: '1 1 calc(33.33% - 6px)',
                    minWidth: 70,
                    height: 36
                  }}
                >
                  {pendingAction === `duration:${minutes}` ? <SmallSpinner size={12} /> : null}
                  {minutes} min
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};

const timerButtonStyle = (background: string): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 36,
  padding: '10px 12px',
  borderRadius: 10,
  border: 'none',
  background,
  color: '#fff',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
});

const timerOutlineButtonStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 42,
  padding: '10px 11px',
  borderRadius: 10,
  border: '1.5px solid hsl(var(--border))',
  background: 'hsl(var(--background))',
  color: 'hsl(var(--foreground))',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
};

const timerChipStyle = (pending: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  minHeight: 38,
  padding: '8px 6px',
  borderRadius: 10,
  border: '1px solid hsl(var(--border))',
  background: 'hsl(var(--background))',
  color: 'hsl(var(--foreground))',
  fontSize: 12,
  fontWeight: 900,
  cursor: pending ? 'not-allowed' : 'pointer',
  opacity: pending ? 0.55 : 1,
});

interface GameLiveQuickPanelProps {
  game: GameRow;
  teams: TeamRow[];
  members: MemberRow[];
  selectedTeamId: string;
  setSelectedTeamId: (id: string) => void;
  scoreActions: { label: string; points: number; type: string; color: string }[];
  addScore: any;
  pendingScoreActionKey: string | null;
}

const GameLiveQuickPanel: React.FC<GameLiveQuickPanelProps> = ({
  game,
  teams,
  selectedTeamId,
  setSelectedTeamId,
  scoreActions,
  addScore,
  pendingScoreActionKey,
}) => {
  const activeTeamId = selectedTeamId || teams[0]?.id || '';
  const activeTeam = teams.find(t => t.id === activeTeamId) ?? teams[0];

  return (
    <Card>
      <div style={{ padding: '16px 20px' }}>
        <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
          ⚡ Quick Score
          {activeTeam && (
            <span style={{ fontSize: 12, fontWeight: 600, color: activeTeam.color_tag ?? '#3b82f6', marginLeft: 'auto' }}>
              Scoring for: {activeTeam.name}
            </span>
          )}
        </h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {teams.map(t => (
            <button
              key={t.id}
              onClick={() => setSelectedTeamId(t.id)}
              style={{
                padding: '7px 14px',
                borderRadius: 8,
                border: activeTeamId === t.id ? `2px solid ${t.color_tag ?? '#3b82f6'}` : '1.5px solid hsl(var(--border))',
                background: activeTeamId === t.id ? `${t.color_tag ?? '#3b82f6'}20` : 'hsl(var(--card))',
                color: activeTeamId === t.id ? (t.color_tag ?? '#3b82f6') : 'hsl(var(--foreground))',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {t.name}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(85px, 1fr))', gap: 8 }}>
          {scoreActions.map(action => (
            <button
              key={`${action.type}-${action.points}`}
              onClick={() => {
                if (!activeTeamId) {
                  toast.error('Select a team first');
                  return;
                }
                addScore.mutate({ teamId: activeTeamId, points: action.points, type: action.type, description: action.label });
              }}
              disabled={addScore.isPending}
              style={{
                padding: '14px 8px',
                borderRadius: 12,
                fontWeight: 800,
                fontSize: 14,
                border: `1.5px solid ${action.color}40`,
                background: `${action.color}15`,
                color: action.color,
                cursor: addScore.isPending ? 'wait' : 'pointer',
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
};

const LiveTab: React.FC<{
  game: GameRow; teams: TeamRow[]; scores: ScoreRow[]; timer: TimerRow | null;
  timerSecs: number | null; members: MemberRow[]; cricketState: CricketStateRow | null;
  cricketPlayerStats: CricketPlayerStatsRow[]; kabaddiState: KabaddiStateRow | null; commentary: CommentaryRow[]; villageMembers: VillageMember[];
  canScores: boolean; canCommentary: boolean; userId: string; qc: ReturnType<typeof useQueryClient>; now: number;
  onStartMatch?: () => void;
}> = ({ game, teams, scores, timer, timerSecs, members, cricketState, cricketPlayerStats, kabaddiState, commentary, villageMembers, canScores, canCommentary, userId, qc, now, onStartMatch }) => {
  const { t } = useTranslation();
  const [selectedTeamId, setSelectedTeamId] = React.useState<string>('');

  const handleStartMatch = React.useCallback(() => {
    if (onStartMatch) {
      onStartMatch();
    } else {
      if (game.status === 'planned') {
        supabase.from('games').update({ status: 'ongoing', winner_team_id: null }).eq('id', game.id).then(() => {
          qc.invalidateQueries({ queryKey: ['games'] });
          const targetVillageId = (game as any).village_id || '';
          if (targetVillageId) {
            broadcastVillageNotification({
              villageId: targetVillageId,
              title: `🏆 Match is LIVE: ${game.title}`,
              message: `${game.title} has just started! Tap to follow live scores and commentary.`,
              type: 'game',
              actionUrl: `/games?gameId=${game.id}`,
              referenceId: game.id,
              excludeUserId: userId,
            }).catch(err => console.warn('Failed to broadcast live game start:', err));
          }
        });
      }
      if (!timer?.is_active) {
        const nowIso = new Date(now).toISOString();
        if (timer) {
          supabase.from('game_timers').update({ is_active: true, start_time: nowIso }).eq('id', timer.id).then(() => {
            qc.invalidateQueries({ queryKey: ['game-timer', game.id] });
            qc.invalidateQueries({ queryKey: ['game-timers-all'] });
          });
        } else {
          const minutes = Math.max(1, game.match_duration_minutes || 30);
          supabase.from('game_timers').insert({
            game_id: game.id,
            is_active: true,
            start_time: nowIso,
            paused_elapsed_seconds: 0,
            timer_mode: 'countdown',
            duration: `${minutes} minutes`,
          }).then(() => {
            qc.invalidateQueries({ queryKey: ['game-timer', game.id] });
            qc.invalidateQueries({ queryKey: ['game-timers-all'] });
          });
        }
      }
    }
  }, [onStartMatch, game.id, game.status, game.match_duration_minutes, timer, now, qc]);
  // Wicket dialog state
  const [wicketDialog, setWicketDialog] = React.useState(false);
  const [wicketType, setWicketType] = React.useState('bowled');
  const [outPlayerId, setOutPlayerId] = React.useState('');
  const [nextBatsmanId, setNextBatsmanId] = React.useState('');
  const [ballEditorOpen, setBallEditorOpen] = React.useState(false);
  const [ballEditDraft, setBallEditDraft] = React.useState<CricketBallEditDraft | null>(null);
  const isWicketDialogOpen = wicketDialog;
  const closeWicketDialog = React.useCallback(() => setWicketDialog(false), []);
  useOverlayBackNavigation(isWicketDialogOpen, closeWicketDialog, 'wicket-dialog');
  const [targetScoreInput, setTargetScoreInput] = React.useState(game.target_score?.toString() ?? '');
  // Cricket setup state
  const [cricketSetup, setCricketSetup] = React.useState({
    batting_team_id: cricketState?.batting_team_id ?? '',
    bowling_team_id: cricketState?.bowling_team_id ?? '',
    striker_member_id: cricketState?.striker_member_id ?? '',
    non_striker_member_id: cricketState?.non_striker_member_id ?? '',
    bowler_member_id: cricketState?.bowler_member_id ?? '',
  });
  const [commentaryText, setCommentaryText] = React.useState('');

  React.useEffect(() => {
    if (teams.length > 0 && !selectedTeamId) setSelectedTeamId(teams[0].id);
  }, [teams, selectedTeamId]);

  // Sync cricket setup when state loads
  React.useEffect(() => {
    if (cricketState) {
      setCricketSetup({
        batting_team_id: cricketState.batting_team_id ?? '',
        bowling_team_id: cricketState.bowling_team_id ?? '',
        striker_member_id: cricketState.striker_member_id ?? '',
        non_striker_member_id: cricketState.non_striker_member_id ?? '',
        bowler_member_id: cricketState.bowler_member_id ?? '',
      });
    }
  }, [cricketState]);

  React.useEffect(() => {
    setTargetScoreInput(game.target_score?.toString() ?? '');
  }, [game.target_score]);

  const getTeamTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const getTeamWickets = (teamId: string) =>
    scores.filter(s => s.team_id === teamId && s.score_type === 'wicket').length;

  const getPlayingMembers = (teamId: string) => {
    const outIds = new Set(
      cricketPlayerStats
        .filter((entry) => entry.is_out && members.some((member) => member.id === entry.member_id && member.team_id === teamId))
        .map((entry) => entry.member_id)
    );
    return members.filter(m => m.team_id === teamId && !outIds.has(m.id));
  };
  const getAvailableBatters = (teamId: string) => {
    return getPlayingMembers(teamId);
  };
  const getBowlingMembers = (teamId: string) => members.filter(m => m.team_id === teamId);

  const getRemainingNextBatters = (teamId: string, outMemberId: string | null | undefined) =>
    getAvailableBatters(teamId).filter(m =>
      m.id !== cricketState?.striker_member_id &&
      m.id !== cricketState?.non_striker_member_id &&
      m.id !== outMemberId
    );

  const endCurrentCricketInnings = async (targetScore: number) => {
    if (!cricketState?.batting_team_id || !cricketState?.bowling_team_id) {
      throw new Error('Set batting and bowling teams first');
    }

    const { error: gameError } = await supabase
      .from('games')
      .update({ target_score: targetScore })
      .eq('id', game.id);
    if (gameError) throw gameError;

    const { error: stateError } = await supabase.from('game_cricket_states').update({
      batting_team_id: cricketState.bowling_team_id,
      bowling_team_id: cricketState.batting_team_id,
      striker_member_id: null,
      non_striker_member_id: null,
      bowler_member_id: null,
      current_over: 0,
      current_ball_in_over: 0,
      last_wicket_type: null,
      last_out_member_id: null,
    }).eq('id', cricketState.id);
    if (stateError) throw stateError;
  };

  const completeCricketMatch = async (winnerTeamId: string | null) => {
    const { error } = await supabase
      .from('games')
      .update({ status: 'completed', winner_team_id: winnerTeamId })
      .eq('id', game.id);
    if (error) throw error;
  };

  const patchCricketPlayerStats = async (memberId: string | null | undefined, teamId: string, patch: Partial<CricketPlayerStatsRow>) => {
    if (!memberId) return;
    const { data: existing, error: readError } = await supabase
      .from('game_cricket_player_stats')
      .select('*')
      .eq('game_id', game.id)
      .eq('member_id', memberId)
      .maybeSingle();
    if (readError) throw readError;

    if (existing) {
      const { error: updateError } = await supabase
        .from('game_cricket_player_stats')
        .update(patch)
        .eq('id', existing.id);
      if (updateError) throw updateError;
      return;
    }

    const { error: insertError } = await supabase.from('game_cricket_player_stats').insert({
      game_id: game.id,
      member_id: memberId,
      team_id: teamId,
      runs_scored: 0,
      balls_faced: 0,
      fours: 0,
      sixes: 0,
      is_out: false,
      wicket_type: null,
      dismissed_by_member_id: null,
      overs_bowled_balls: 0,
      maidens: 0,
      runs_conceded: 0,
      wickets_taken: 0,
      wides: 0,
      no_balls: 0,
      run_outs_involved: 0,
      ...patch,
    });
    if (insertError) throw insertError;
  };

  const rebuildCricketDerivedData = async (overrideScores?: ScoreRow[]) => {
    const orderedScores = overrideScores
      ? [...overrideScores].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
      : await (async () => {
          const { data, error } = await supabase.from('scores').select('*').eq('game_id', game.id).order('timestamp', { ascending: true });
          if (error) throw error;
          return (data ?? []) as ScoreRow[];
        })();

    const wicketCounts = new Map<string, number>();
    const playerStats = new Map<string, Partial<CricketPlayerStatsRow> & { team_id: string }>();
    const currentInningsTeamId = cricketState?.batting_team_id ?? null;
    let legalBalls = 0;

    for (const score of orderedScores) {
      if (score.team_id) {
        if (score.score_type === 'wicket') {
          wicketCounts.set(score.team_id, (wicketCounts.get(score.team_id) ?? 0) + 1);
        }
      }

      const batterMember = members.find((member) => member.member_name === score.batter_name && member.team_id === score.team_id);
      if (batterMember && score.team_id) {
        const current = playerStats.get(batterMember.id) ?? {
          team_id: score.team_id,
          runs_scored: 0,
          balls_faced: 0,
          fours: 0,
          sixes: 0,
          is_out: false,
        };
        const normalizedEventType = inferCricketEventType(score);
        if (isLegalCricketDelivery(normalizedEventType)) {
          current.balls_faced = (current.balls_faced ?? 0) + 1;
        }
        const batterRuns = cricketBatterRuns(normalizedEventType, Number(score.points ?? 0));
        if (normalizedEventType === 'four' || (normalizedEventType === 'no_ball' && batterRuns === 4)) current.fours = (current.fours ?? 0) + 1;
        if (normalizedEventType === 'six' || (normalizedEventType === 'no_ball' && batterRuns === 6)) current.sixes = (current.sixes ?? 0) + 1;
        if (!isCricketExtra(normalizedEventType) || normalizedEventType === 'no_ball') {
          current.runs_scored = (current.runs_scored ?? 0) + batterRuns;
        }
        if (score.score_type === 'wicket') {
          current.is_out = true;
        }
        playerStats.set(batterMember.id, current);
      }

      const bowlerMember = members.find((member) => member.member_name === score.bowler_name);
      if (bowlerMember) {
        const current = playerStats.get(bowlerMember.id) ?? {
          team_id: bowlerMember.team_id,
          overs_bowled_balls: 0,
          runs_conceded: 0,
          wickets_taken: 0,
          wides: 0,
          no_balls: 0,
        };
        const normalizedEventType = inferCricketEventType(score);
        if (isLegalCricketDelivery(normalizedEventType)) {
          current.overs_bowled_balls = (current.overs_bowled_balls ?? 0) + 1;
          if (!currentInningsTeamId || score.team_id === currentInningsTeamId) {
            legalBalls += 1;
          }
        }
        if (['run', 'four', 'six', 'wide', 'no_ball', 'points'].includes(normalizedEventType)) {
          current.runs_conceded = (current.runs_conceded ?? 0) + Number(score.points ?? 0);
        }
        if (normalizedEventType === 'wide') current.wides = (current.wides ?? 0) + 1;
        if (normalizedEventType === 'no_ball') current.no_balls = (current.no_balls ?? 0) + 1;
        if (score.score_type === 'wicket') current.wickets_taken = (current.wickets_taken ?? 0) + 1;
        playerStats.set(bowlerMember.id, current);
      } else if (isLegalCricketDelivery(inferCricketEventType(score)) && (!currentInningsTeamId || score.team_id === currentInningsTeamId)) {
        legalBalls += 1;
      }
    }

    for (const team of teams) {
      await supabase.from('game_teams').update({ wickets: wicketCounts.get(team.id) ?? 0 }).eq('id', team.id);
    }

    await supabase.from('game_cricket_player_stats').delete().eq('game_id', game.id);
    const statsPayload = Array.from(playerStats.entries()).map(([memberId, stat]) => ({
      game_id: game.id,
      member_id: memberId,
      team_id: stat.team_id,
      runs_scored: stat.runs_scored ?? 0,
      balls_faced: stat.balls_faced ?? 0,
      fours: stat.fours ?? 0,
      sixes: stat.sixes ?? 0,
      is_out: stat.is_out ?? false,
      wicket_type: stat.wicket_type ?? null,
      dismissed_by_member_id: stat.dismissed_by_member_id ?? null,
      overs_bowled_balls: stat.overs_bowled_balls ?? 0,
      maidens: 0,
      runs_conceded: stat.runs_conceded ?? 0,
      wickets_taken: stat.wickets_taken ?? 0,
      wides: stat.wides ?? 0,
      no_balls: stat.no_balls ?? 0,
      run_outs_involved: 0,
    }));
    if (statsPayload.length > 0) {
      const { error } = await supabase.from('game_cricket_player_stats').insert(statsPayload);
      if (error) throw error;
    }

    if (cricketState) {
      const nextOver = Math.floor(legalBalls / 6);
      const nextBall = legalBalls % 6;
      const shouldRequireNewBowler = legalBalls > 0 && nextBall === 0;
      const { error } = await supabase.from('game_cricket_states').update({
        current_over: nextOver,
        current_ball_in_over: nextBall,
        bowler_member_id: shouldRequireNewBowler ? null : cricketState.bowler_member_id,
      }).eq('id', cricketState.id);
      if (error) throw error;
    }
  };

  // ── Score insert - FIX: timestamp is generated server-side via DEFAULT now() ──
  // The 400 error was caused by missing required fields or wrong column names.
  // We send only the fields the table expects; timestamp uses DB default.
  const addScore = useMutation({
    onMutate: async (variables: { teamId: string; points: number; type: string; description?: string; raiderName?: string | null; defenderName?: string | null }) => {
      if (game.game_type === 'cricket') return {};

      const optimisticScore: ScoreRow = {
        id: `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        game_id: game.id,
        team_id: variables.teamId,
        points: Number(variables.points),
        description: variables.description ?? getActionDescription(variables.type, variables.points) ?? null,
        score_type: normalizeScoreType(variables.type),
        over_marker: null,
        batter_name: variables.raiderName ?? null,
        bowler_name: variables.defenderName ?? null,
        timestamp: new Date().toISOString(),
      };

      await qc.cancelQueries({ queryKey: ['game-scores', game.id] });
      await qc.cancelQueries({ queryKey: ['game-scores-all'] });

      const previousScores = qc.getQueryData<ScoreRow[]>(['game-scores', game.id]);
      const previousAllScores = qc.getQueriesData<ScoreRow[]>({ queryKey: ['game-scores-all'] });

      qc.setQueryData<ScoreRow[]>(['game-scores', game.id], (old = []) => [optimisticScore, ...old]);
      qc.setQueriesData<ScoreRow[]>({ queryKey: ['game-scores-all'] }, (old = []) => [optimisticScore, ...old]);

      return { previousScores, previousAllScores };
    },
    mutationFn: async ({ teamId, points, type, description, raiderName, defenderName }: { teamId: string; points: number; type: string; description?: string; raiderName?: string | null; defenderName?: string | null }) => {
      if (!teamId) throw new Error('Select a team first');
      const activeRules = parseVillageRules(game.rules_summary);
      const ballsPerOver = activeRules.cricket?.ballsPerOver ?? 6;
      const consecutiveWideLimit = activeRules.cricket?.consecutiveWideLimit ?? 0;
      const normalizedType = normalizeScoreType(type);
      const resolvedDescription = description ?? (game.game_type === 'cricket' ? cricketActionDescription(type, points) : getActionDescription(type, points)) ?? null;
      const legalBall = isLegalCricketDelivery(type);
      const currentOver = cricketState?.current_over ?? 0;
      const currentBall = cricketState?.current_ball_in_over ?? 0;
      const completedOver = legalBall && currentBall + 1 >= ballsPerOver;
      const battingTeamId = cricketState?.batting_team_id ?? teamId;
      const bowlingTeamId = cricketState?.bowling_team_id ?? '';
      const strikerId = cricketState?.striker_member_id ?? null;
      const nonStrikerId = cricketState?.non_striker_member_id ?? null;
      const bowlerId = cricketState?.bowler_member_id ?? null;
      const validNextBatsmanId = getRemainingNextBatters(battingTeamId, outPlayerId).some(m => m.id === nextBatsmanId)
        ? nextBatsmanId
        : '';
      const inningsRunsAfterEvent = getTeamTotal(battingTeamId) + (teamId === battingTeamId ? Number(points) : 0);
      const targetAfterEvent = inningsRunsAfterEvent + 1;
      const nextOverNumber = completedOver ? currentOver + 1 : currentOver;
      const oversLimitReached = !game.target_score && legalBall && !!game.overs_limit && completedOver && nextOverNumber >= game.overs_limit;
      const inningsAllOut = !game.target_score && type === 'wicket' && getRemainingNextBatters(battingTeamId, outPlayerId).length === 0;
      const shouldAutoEndInnings = oversLimitReached || inningsAllOut;
      const chaseReachedTarget = !!game.target_score && inningsRunsAfterEvent >= game.target_score;
      const chaseInningsEnded = !!game.target_score && (
        (legalBall && !!game.overs_limit && completedOver && nextOverNumber >= game.overs_limit) ||
        (type === 'wicket' && getRemainingNextBatters(battingTeamId, outPlayerId).length === 0)
      );
      const payload: Record<string, unknown> = {
        game_id: game.id,
        team_id: teamId,
        points: Number(points),
        score_type: normalizedType,
        description: resolvedDescription,
        created_by: userId,
      };
      // Include over_marker for cricket
      if (game.game_type === 'cricket' && cricketState) {
        payload.over_marker = `${currentOver}.${currentBall + 1}`;
        payload.batter_name = striker?.member_name ?? null;
        payload.bowler_name = currentBowler?.member_name ?? null;
      }
      if (game.game_type === 'kabaddi') {
        payload.batter_name = raiderName ?? null;
        payload.bowler_name = defenderName ?? null;
      }
      const { error } = await supabase.from('scores').insert(payload);
      if (error) throw error;

      if (game.game_type === 'cricket' && cricketState) {
        if (strikerId) {
          const currentStats = cricketPlayerStats.find(s => s.member_id === strikerId);
          const batterPatch: Partial<CricketPlayerStatsRow> = {};
          const batterRuns = cricketBatterRuns(type, points);
          if (legalBall) batterPatch.balls_faced = (currentStats?.balls_faced ?? 0) + 1;
          if (batterRuns > 0) {
            batterPatch.runs_scored = (currentStats?.runs_scored ?? 0) + batterRuns;
          }
          if (type === 'four' || (type === 'no_ball' && batterRuns === 4)) batterPatch.fours = (currentStats?.fours ?? 0) + 1;
          if (type === 'six' || (type === 'no_ball' && batterRuns === 6)) batterPatch.sixes = (currentStats?.sixes ?? 0) + 1;
          if (type === 'wicket') {
            batterPatch.is_out = true;
            batterPatch.wicket_type = wicketType;
            batterPatch.dismissed_by_member_id = bowlerId;
          }
          if (Object.keys(batterPatch).length > 0) {
            await patchCricketPlayerStats(strikerId, battingTeamId, batterPatch);
          }
        }

        if (bowlerId && bowlingTeamId) {
          const currentBowlerStats = cricketPlayerStats.find(s => s.member_id === bowlerId);
          const concededRuns = ['run', 'four', 'six', 'wide', 'no_ball'].includes(type) ? points : 0;
          const bowlerPatch: Partial<CricketPlayerStatsRow> = {};
          if (legalBall) bowlerPatch.overs_bowled_balls = (currentBowlerStats?.overs_bowled_balls ?? 0) + 1;
          if (concededRuns > 0) bowlerPatch.runs_conceded = (currentBowlerStats?.runs_conceded ?? 0) + concededRuns;
          if (type === 'wide') bowlerPatch.wides = (currentBowlerStats?.wides ?? 0) + 1;
          if (type === 'no_ball') bowlerPatch.no_balls = (currentBowlerStats?.no_balls ?? 0) + 1;
          if (type === 'wicket' && wicketType !== 'run_out') {
            bowlerPatch.wickets_taken = (currentBowlerStats?.wickets_taken ?? 0) + 1;
          }
          if (Object.keys(bowlerPatch).length > 0) {
            await patchCricketPlayerStats(bowlerId, bowlingTeamId, bowlerPatch);
          }
        }

        // 🚨 Village Rule: Consecutive Wide Penalty Detection
        if (type === 'wide' && consecutiveWideLimit > 0) {
          const currentOverPrefix = `${currentOver}.`;
          const currentOverWides = scores
            .filter(s => s.team_id === teamId && s.over_marker?.startsWith(currentOverPrefix) && inferCricketEventType(s) === 'wide')
            .length + 1;
          if (currentOverWides >= consecutiveWideLimit) {
            toast.warning(`⚠️ Village Rule Alert: ${currentOverWides} consecutive wides bowled in Over ${currentOver + 1}!`);
          }
        }
      }

      // Update wickets count on game_teams if this is a wicket event
      if (type === 'wicket') {
        const team = teams.find(t => t.id === teamId);
        if (team) {
          await supabase.from('game_teams').update({ wickets: (team.wickets ?? 0) + 1 }).eq('id', teamId);
        }
        if (outPlayerId) {
          await supabase.from('game_team_members').update({ is_playing: false }).eq('id', outPlayerId);
        }
      }

      // Advance cricket ball counter
      if (game.game_type === 'cricket' && cricketState && legalBall) {
        let nextStrikerId = strikerId;
        let nextNonStrikerId = nonStrikerId;
        const oddRunSwap = points % 2 === 1 && (type === 'run' || type === 'bye' || type === 'leg_bye');

        if (oddRunSwap) {
          nextStrikerId = nonStrikerId;
          nextNonStrikerId = strikerId;
        }
        if (type === 'wicket') {
          if (outPlayerId && outPlayerId === nextStrikerId) nextStrikerId = validNextBatsmanId || null;
          else if (outPlayerId && outPlayerId === nextNonStrikerId) nextNonStrikerId = validNextBatsmanId || null;
          else nextStrikerId = validNextBatsmanId || null;
        }
        if (completedOver) {
          const prevStriker = nextStrikerId;
          nextStrikerId = nextNonStrikerId;
          nextNonStrikerId = prevStriker;
        }
        await supabase.from('game_cricket_states').update({
          current_ball_in_over: completedOver ? 0 : currentBall + 1,
          current_over: completedOver ? currentOver + 1 : currentOver,
          striker_member_id: nextStrikerId,
          non_striker_member_id: nextNonStrikerId,
          bowler_member_id: completedOver ? null : bowlerId,
          ...(type === 'wicket' ? { last_wicket_type: wicketType, last_out_member_id: outPlayerId || null } : {}),
        }).eq('id', cricketState.id);
      }

      if (game.game_type === 'cricket' && cricketState && shouldAutoEndInnings) {
        await endCurrentCricketInnings(targetAfterEvent);
      }

      if (game.game_type === 'cricket' && cricketState && game.target_score && (chaseReachedTarget || chaseInningsEnded)) {
        const targetToTie = game.target_score - 1;
        const winnerTeamId = inningsRunsAfterEvent >= game.target_score
          ? battingTeamId
          : inningsRunsAfterEvent === targetToTie
            ? null
            : bowlingTeamId || null;
        await completeCricketMatch(winnerTeamId);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-scores', game.id] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      qc.invalidateQueries({ queryKey: ['games'] });
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] });
      qc.invalidateQueries({ queryKey: ['game-cricket-player-stats', game.id] });
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
    },
    onError: (e, _variables, context) => {
      if (context?.previousScores) {
        qc.setQueryData(['game-scores', game.id], context.previousScores);
      }
      if (context?.previousAllScores) {
        context.previousAllScores.forEach(([queryKey, data]) => {
          qc.setQueryData(queryKey, data);
        });
      }
      toast.error(e instanceof Error ? e.message : 'Failed to add score');
    },
  });

  const pendingScoreActionKey = addScore.isPending && addScore.variables
    ? scoreActionKey(addScore.variables.type, addScore.variables.points)
    : null;

  const undoScore = useMutation({
    mutationFn: async (scoreId: string) => {
      const { error } = await supabase.from('scores').delete().eq('id', scoreId);
      if (error) throw error;
      await rebuildCricketDerivedData();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-scores', game.id] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      toast.success('Score undone');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const saveCricketSetup = useMutation({
    mutationFn: async () => {
      if (!cricketSetup.batting_team_id || !cricketSetup.bowling_team_id)
        throw new Error('Select batting and bowling teams');
      const inningsTeamChanged = !!cricketState && (
        cricketSetup.batting_team_id !== (cricketState.batting_team_id ?? '') ||
        cricketSetup.bowling_team_id !== (cricketState.bowling_team_id ?? '')
      );
      const payload = {
        game_id: game.id,
        batting_team_id: cricketSetup.batting_team_id || null,
        bowling_team_id: cricketSetup.bowling_team_id || null,
        striker_member_id: cricketSetup.striker_member_id || null,
        non_striker_member_id: cricketSetup.non_striker_member_id || null,
        bowler_member_id: cricketSetup.bowler_member_id || null,
        current_over: inningsTeamChanged ? 0 : (cricketState?.current_over ?? 0),
        current_ball_in_over: inningsTeamChanged ? 0 : (cricketState?.current_ball_in_over ?? 0),
        last_wicket_type: inningsTeamChanged ? null : (cricketState?.last_wicket_type ?? null),
        last_out_member_id: inningsTeamChanged ? null : (cricketState?.last_out_member_id ?? null),
      };
      const { error } = await supabase.from('game_cricket_states').upsert(payload, { onConflict: 'game_id' });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] });
      toast.success('Cricket setup saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save cricket setup'),
  });

  const swapBatters = useMutation({
    mutationFn: async () => {
      if (!cricketState) throw new Error('No cricket state found');
      const { error } = await supabase.from('game_cricket_states').update({
        striker_member_id: cricketState.non_striker_member_id,
        non_striker_member_id: cricketState.striker_member_id,
      }).eq('id', cricketState.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] }); toast.success('Batters swapped'); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const endInnings = useMutation({
    mutationFn: async () => {
      if (!cricketState?.batting_team_id || !cricketState?.bowling_team_id) {
        throw new Error('Set batting and bowling teams first');
      }
      const firstInningsRuns = getTeamTotal(cricketState.batting_team_id);
      await endCurrentCricketInnings(firstInningsRuns + 1);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['games'] });
      qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] });
      toast.success('Innings ended. Opposite team can bat now.');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to switch innings'),
  });

  const saveTarget = useMutation({
    mutationFn: async () => {
      const trimmed = targetScoreInput.trim();
      const nextTarget = trimmed ? Number(trimmed) : null;
      if (trimmed && (!Number.isFinite(nextTarget) || nextTarget < 0)) {
        throw new Error('Enter a valid target score');
      }
      const { error } = await supabase
        .from('games')
        .update({ target_score: nextTarget })
        .eq('id', game.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['games'] });
      toast.success('Target score saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save target'),
  });

  const editBall = useMutation({
    mutationFn: async () => {
      if (!ballEditDraft) throw new Error('Select a ball first');
      const normalizedType = normalizeScoreType(ballEditDraft.type);
      const description = ballEditDraft.description.trim() || cricketActionDescription(ballEditDraft.type, ballEditDraft.points);
      const payload: Record<string, unknown> = {
        points: Number(ballEditDraft.points),
        score_type: normalizedType,
        description,
      };
      const { error } = await supabase.from('scores').update(payload).eq('id', ballEditDraft.id);
      if (error) throw error;
      await rebuildCricketDerivedData();
    },
    onSuccess: () => {
      setBallEditorOpen(false);
      setBallEditDraft(null);
      qc.invalidateQueries({ queryKey: ['game-scores', game.id] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] });
      qc.invalidateQueries({ queryKey: ['game-cricket-player-stats', game.id] });
      toast.success('Ball updated');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to update ball'),
  });

  const updateKabaddiState = useMutation({
    onMutate: async (patch: Partial<KabaddiStateRow>) => {
      await qc.cancelQueries({ queryKey: ['game-kabaddi-state', game.id] });
      const previous = qc.getQueryData<KabaddiStateRow | null>(['game-kabaddi-state', game.id]);
      const nextState = {
        id: previous?.id ?? `local-${game.id}`,
        game_id: game.id,
        current_raider_member_id: previous?.current_raider_member_id ?? null,
        current_defender_member_id: previous?.current_defender_member_id ?? null,
        raid_timer_duration_seconds: previous?.raid_timer_duration_seconds ?? 30,
        raid_timer_started_at: previous?.raid_timer_started_at ?? null,
        raid_timer_paused_remaining_seconds: previous?.raid_timer_paused_remaining_seconds ?? 30,
        raid_timer_is_active: previous?.raid_timer_is_active ?? false,
        updated_at: new Date().toISOString(),
        ...patch,
      } as KabaddiStateRow;
      qc.setQueryData(['game-kabaddi-state', game.id], nextState);
      return { previous };
    },
    mutationFn: async (patch: Partial<KabaddiStateRow>) => {
      if (!canScores) {
        throw new Error('Permission denied: Only authorized scorekeepers can update raid state.');
      }
      const payload = {
        game_id: game.id,
        ...patch,
      };
      const { data, error } = await supabase.from('game_kabaddi_states' as never).upsert(payload as never, { onConflict: 'game_id' }).select('*').single();
      if (error) throw error;
      return data as unknown as KabaddiStateRow;
    },
    onSuccess: (data) => {
      qc.setQueryData(['game-kabaddi-state', game.id], data);
      qc.invalidateQueries({ queryKey: ['game-kabaddi-state', game.id] });
    },
    onError: (e, _patch, context) => {
      qc.setQueryData(['game-kabaddi-state', game.id], context?.previous ?? null);
      toast.error(e instanceof Error ? e.message : 'Failed to update raid timer');
    },
  });

  const postCommentary = useMutation({
    mutationFn: async () => {
      if (!commentaryText.trim()) throw new Error('Write commentary first');
      const { error } = await supabase.from('game_commentary').insert({
        game_id: game.id,
        team_id: game.game_type === 'cricket' ? (cricketState?.batting_team_id ?? null) : null,
        over_marker: game.game_type === 'cricket' && cricketState ? formatOvers(cricketState.current_over, cricketState.current_ball_in_over) : null,
        commentary: commentaryText.trim(),
        created_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setCommentaryText('');
      qc.invalidateQueries({ queryKey: ['game-commentary', game.id] });
      toast.success('Commentary posted');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const actions = SCORE_ACTIONS[game.game_type] ?? SCORE_ACTIONS.custom;
  const scoreActions = actions.filter(a => a.type !== 'wicket');
  const maxScore = teams.length > 0 ? Math.max(...teams.map(t => getTeamTotal(t.id)), 1) : 1;

  const scoreEventLabel = (s: ScoreRow) => {
    if (s.description && (s.score_type === 'points' || s.score_type === 'bonus')) {
      return s.description;
    }
    const icons: Record<string, string> = {
      six: '💥 Six!', four: '🔵 Four', wicket: '🔴 Wicket', run: '🏃 Run',
      raid: '⚡ Raid', super_raid: '🚀 Super Raid', tackle: '💪 Tackle', bonus: '⭐ Bonus',
      point: '✅ Point', wide: '↔️ Wide', no_ball: '🚫 No Ball', tag: '🏃 Tag', place: '🏅 Place',
    };
    icons.points = s.points >= 0 ? `+${s.points}` : `${s.points}`;
    return icons[s.score_type] ?? `+${s.points}`;
  };

  const handleWicketClick = () => {
    if (game.game_type === 'cricket') {
      setWicketDialog(true);
    } else {
      addScore.mutate({ teamId: selectedTeamId, points: 0, type: 'wicket', description: 'Wicket' });
    }
  };

  const confirmWicket = () => {
    const battingTeamId = cricketState?.batting_team_id ?? selectedTeamId;
    const nextBatterRequired = getRemainingNextBatters(battingTeamId, outPlayerId).length > 0;
    if (!outPlayerId) {
      toast.error('Select the player who is out');
      return;
    }
    if (nextBatterRequired && !nextBatsmanId) {
      toast.error('Select the next batsman');
      return;
    }
    const outPlayerName = members.find(m => m.id === outPlayerId)?.member_name ?? '';
    addScore.mutate({
      teamId: battingTeamId,
      points: 0,
      type: 'wicket',
      description: `Wicket: ${wicketType.replace('_', ' ')}${outPlayerName ? ` — ${outPlayerName}` : ''}`,
    });
    setWicketDialog(false);
    setOutPlayerId('');
    setNextBatsmanId('');
    setWicketType('bowled');
  };

  const battingTeam = teams.find(t => t.id === cricketState?.batting_team_id) ?? null;
  const battingMembers = battingTeam ? members.filter(m => m.team_id === battingTeam.id) : [];
  const villageRules = parseVillageRules(game.rules_summary);
  const bowlingTeam = teams.find(t => t.id === cricketState?.bowling_team_id) ?? null;
  const striker = members.find(m => m.id === cricketState?.striker_member_id) ?? null;
  const nonStriker = members.find(m => m.id === cricketState?.non_striker_member_id) ?? null;
  const currentBowler = members.find(m => m.id === cricketState?.bowler_member_id) ?? null;
  const strikerStats = cricketPlayerStats.find(s => s.member_id === striker?.id) ?? null;
  const nonStrikerStats = cricketPlayerStats.find(s => s.member_id === nonStriker?.id) ?? null;
  const bowlerStats = cricketPlayerStats.find(s => s.member_id === currentBowler?.id) ?? null;
  const inningsRuns = battingTeam ? getTeamTotal(battingTeam.id) : 0;
  const inningsWickets = battingTeam ? getTeamWickets(battingTeam.id) : 0;
  const inningsOvers = formatOvers(cricketState?.current_over ?? 0, cricketState?.current_ball_in_over ?? 0);
  const runRate = cricketRunRate(inningsRuns, cricketState?.current_over ?? 0, cricketState?.current_ball_in_over ?? 0);
  const target = game.target_score;
  const getTeamLegalBalls = (teamId: string) =>
    scores.filter(s => s.team_id === teamId && isLegalCricketDelivery(inferCricketEventType(s))).length;
  const teamSummaries = teams.map(team => ({
    teamId: team.id,
    teamName: team.name,
    runs: getTeamTotal(team.id),
    wickets: getTeamWickets(team.id),
    overs: formatOversFromBalls(getTeamLegalBalls(team.id)),
    isBatting: cricketState?.batting_team_id === team.id,
  }));
  const topScore = teamSummaries.length > 0 ? Math.max(...teamSummaries.map(summary => summary.runs)) : 0;
  const tiedTeams = teamSummaries.filter(summary => summary.runs === topScore);
  const tieStatus = game.status === 'completed' && teamSummaries.length > 1 && tiedTeams.length > 1
    ? `Match tied between ${tiedTeams.map(team => team.teamName).join(' and ')}`
    : null;
  const scoreActionsCricket = [
    { label: '+1 Run', points: 1, type: 'run', color: '#e2e8f0' },
    { label: '+2 Runs', points: 2, type: 'run', color: '#bfdbfe' },
    { label: '+3 Runs', points: 3, type: 'run', color: '#93c5fd' },
    { label: '+4 Four', points: 4, type: 'four', color: '#60a5fa' },
    { label: '+6 Six', points: 6, type: 'six', color: '#a78bfa' },
    { label: 'Dot Ball', points: 0, type: 'run', color: '#94a3b8' },
    { label: 'Wide', points: 1, type: 'wide', color: '#fed7aa' },
    { label: 'Wide +2', points: 2, type: 'wide', color: '#fb923c' },
    { label: 'Wide +3', points: 3, type: 'wide', color: '#fdba74' },
    { label: 'Wide +4', points: 4, type: 'wide', color: '#f97316' },
    { label: 'No Ball', points: 1, type: 'no_ball', color: '#fef08a' },
    { label: 'No Ball +1', points: 2, type: 'no_ball', color: '#fde047' },
    { label: 'No Ball +2', points: 3, type: 'no_ball', color: '#facc15' },
    { label: 'No Ball +3', points: 4, type: 'no_ball', color: '#eab308' },
    { label: 'No Ball +4', points: 5, type: 'no_ball', color: '#ca8a04' },
    { label: 'No Ball +6', points: 7, type: 'no_ball', color: '#a16207' },
    { label: 'Bye', points: 1, type: 'bye', color: '#2dd4bf' },
    { label: 'Leg Bye', points: 1, type: 'leg_bye', color: '#22d3ee' },
  ];
  const overProgress = (() => {
    if (!cricketState?.current_over && cricketState?.current_over !== 0) return [];
    if (!battingTeam || cricketState.current_ball_in_over === 0) return [];
    const activeOver = cricketState.current_over;
    return [...scores]
      .reverse()
      .filter(s => s.team_id === battingTeam.id && s.over_marker?.startsWith(`${activeOver}.`))
      ;
  })();
  const currentInningsEvents = battingTeam ? scores.filter(s => s.team_id === battingTeam.id) : [];
  const recentBallEvents = currentInningsEvents.slice(0, 12);
  const overProgressView = overProgress.map(ball => ({
    id: ball.id,
    overMarker: ball.over_marker ?? '',
    code: cricketEventCode(ball),
    description: ball.description ?? scoreEventLabel(ball),
    scoreType: ball.score_type,
    points: ball.points,
  }));
  const recentBallViews = recentBallEvents.slice(0, 5).map(event => ({
    id: event.id,
    overMarker: event.over_marker ?? inningsOvers,
    code: cricketEventCode(event),
    description: event.description ?? scoreEventLabel(event),
    scoreType: event.score_type,
    points: event.points,
  }));
  const overHistoryRows = (() => {
    const grouped = new Map<string, { balls: string[]; bowlerName: string | null }>();
    [...currentInningsEvents].reverse().forEach((event) => {
      const overKey = event.over_marker?.split('.')[0];
      if (!overKey) return;
      const existing = grouped.get(overKey) ?? { balls: [], bowlerName: event.bowler_name ?? null };
      existing.balls.push(cricketEventCode(event));
      if (!existing.bowlerName && event.bowler_name) {
        existing.bowlerName = event.bowler_name;
      }
      grouped.set(overKey, existing);
    });
    return Array.from(grouped.entries())
      .map(([over, data]) => ({ over, balls: data.balls, bowlerName: data.bowlerName }))
      .sort((a, b) => Number(b.over) - Number(a.over));
  })();
  const bowlerHistoryRows = overHistoryRows
    .filter(row => row.bowlerName)
    .map(row => ({ over: row.over, bowlerName: row.bowlerName as string }));
  const resultWinner = game.winner_team_id
    ? teams.find(t => t.id === game.winner_team_id)
    : tiedTeams.length === 1
      ? teams.find(t => t.id === tiedTeams[0].teamId) ?? null
      : null;
  const allowSoloBatting = !!villageRules.cricket?.lastManStanding || (battingMembers.length <= 1);
  const nonStrikerReady = allowSoloBatting || !!(cricketState?.non_striker_member_id || cricketSetup.non_striker_member_id);
  const scoreboardReady = !!battingTeam && !!bowlingTeam && !!(cricketState?.striker_member_id || cricketSetup.striker_member_id) && nonStrikerReady && !!(cricketState?.bowler_member_id || cricketSetup.bowler_member_id);
  const waitingForBowlerChange = game.status === 'ongoing' && !!cricketState && cricketState.current_over + cricketState.current_ball_in_over > 0 && cricketState.current_ball_in_over === 0 && !cricketState.bowler_member_id;
  const otherTeamsHaveScores = !!battingTeam && teams.some(team => team.id !== battingTeam.id && scores.some(score => score.team_id === team.id));
  const canEndInnings = !!cricketState?.batting_team_id && !!cricketState?.bowling_team_id && currentInningsEvents.length > 0 && (!game.target_score || !otherTeamsHaveScores);
  const inningsSwitchLabel = battingTeam && bowlingTeam
    ? `End ${battingTeam.name} innings - ${bowlingTeam.name} batting`
    : 'End innings - switch batting team';
  const inningsSwitchHint = game.target_score
    ? `Chase is active. Target: ${game.target_score}`
    : battingTeam
      ? `${battingTeam.name} innings score will become the target for the next team.`
      : 'Set batting and bowling teams before ending the innings.';

  if (game.game_type === 'cricket') {
    return (
      <CricketMatchPage
        game={game}
        teams={teams}
        battingTeam={battingTeam}
        bowlingTeam={bowlingTeam}
        inningsRuns={inningsRuns}
        inningsWickets={inningsWickets}
        inningsOvers={inningsOvers}
        runRate={runRate}
        timerLabel={timerSecs !== null ? formatSecs(timerSecs) : null}
        teamSummaries={teamSummaries}
        tieStatus={tieStatus}
        striker={striker}
        nonStriker={nonStriker}
        strikerStats={strikerStats}
        nonStrikerStats={nonStrikerStats}
        currentBowler={currentBowler}
        bowlerStats={bowlerStats}
        members={members}
        playerStats={cricketPlayerStats}
        bowlerHistoryRows={bowlerHistoryRows}
        formatOversFromBalls={formatOversFromBalls}
        overProgressView={overProgressView}
        recentBallViews={recentBallViews}
        overHistoryRows={overHistoryRows}
        canEditBalls={canScores}
        onBallClick={(ball) => {
          setBallEditDraft({
            id: ball.id,
            overMarker: ball.overMarker,
            type: inferCricketEventType({ description: ball.description, score_type: ball.scoreType }),
            points: ball.points ?? 0,
            description: ball.description,
          });
          setBallEditorOpen(true);
        }}
        ballEditorOpen={ballEditorOpen}
        onBallEditorOpenChange={(open) => {
          setBallEditorOpen(open);
          if (!open) setBallEditDraft(null);
        }}
        ballEditDraft={ballEditDraft}
        onBallEditDraftChange={setBallEditDraft}
        onSaveBallEdit={() => editBall.mutate()}
        saveBallEditPending={editBall.isPending}
        canScores={canScores}
        canCommentary={canCommentary}
        scoreboardReady={scoreboardReady}
        waitingForBowlerChange={waitingForBowlerChange}
        scoreActionsCricket={scoreActionsCricket}
        onAction={(action) => {
          const teamId = cricketState?.batting_team_id ?? '';
          if (!teamId) { toast.error('Select batting team first'); return; }
          addScore.mutate({ teamId, points: action.points, type: action.type, description: action.label });
        }}
        onWicket={handleWicketClick}
        addScorePending={addScore.isPending}
        pendingScoreActionKey={pendingScoreActionKey}
        cricketSetup={cricketSetup}
        setCricketSetup={setCricketSetup}
        getPlayingMembers={getPlayingMembers}
        getBowlingMembers={getBowlingMembers}
        saveCricketSetup={saveCricketSetup}
        swapBatters={swapBatters}
        endInnings={endInnings}
        saveTarget={saveTarget}
        onSaveSetup={() => saveCricketSetup.mutate()}
        onSwapBatters={() => swapBatters.mutate()}
        onEndInnings={() => endInnings.mutate()}
        onSaveTarget={() => saveTarget.mutate()}
        canEndInnings={canEndInnings}
        inningsSwitchLabel={inningsSwitchLabel}
        inningsSwitchHint={inningsSwitchHint}
        targetScoreInput={targetScoreInput}
        setTargetScoreInput={setTargetScoreInput}
        wicketDialog={wicketDialog}
        setWicketDialog={setWicketDialog}
        wicketType={wicketType}
        setWicketType={setWicketType}
        outPlayerId={outPlayerId}
        setOutPlayerId={setOutPlayerId}
        nextBatsmanId={nextBatsmanId}
        setNextBatsmanId={setNextBatsmanId}
        confirmWicket={confirmWicket}
        wicketTypes={WICKET_TYPES}
        battingCandidates={members.filter(m => m.team_id === (cricketState?.batting_team_id ?? '') && (m.id === cricketState?.striker_member_id || m.id === cricketState?.non_striker_member_id))}
        nextBatsmanCandidates={getRemainingNextBatters(cricketState?.batting_team_id ?? '', outPlayerId)}
        commentaryText={commentaryText}
        setCommentaryText={setCommentaryText}
        postCommentaryPending={postCommentary.isPending}
        onPostCommentary={() => postCommentary.mutate()}
        commentary={commentary}
        villageMembers={villageMembers}
        resultWinner={resultWinner ?? null}
        winnerScore={resultWinner ? getTeamTotal(resultWinner.id) : 0}
        winnerWickets={resultWinner ? getTeamWickets(resultWinner.id) : 0}
        lastWicketLabel={cricketState?.last_wicket_type ? `Last wicket: ${cricketState.last_wicket_type.replace('_', ' ')}${cricketState.last_out_member_id ? ` - ${members.find(m => m.id === cricketState.last_out_member_id)?.member_name ?? ''}` : ''}` : null}
      />
    );
  }

  if (game.game_type === 'kabaddi') {
    return (
      <KabaddiMatchPage
        game={game}
        teams={teams}
        members={members}
        scores={scores}
        timerLabel={timerSecs !== null ? formatSecs(timerSecs) : null}
        now={now}
        kabaddiState={kabaddiState}
        selectedTeamId={selectedTeamId}
        setSelectedTeamId={setSelectedTeamId}
        canScores={canScores}
        canCommentary={canCommentary}
        actions={scoreActions}
        addScorePending={addScore.isPending}
        pendingScoreActionKey={pendingScoreActionKey}
        onKabaddiStatePatch={(patch) => updateKabaddiState.mutate(patch)}
        onStartMatch={handleStartMatch}
        onAction={(teamId, action, meta) => {
          if (!teamId) { toast.error('Select a team first'); return; }
          if (game.status === 'planned') {
            handleStartMatch();
          }
          addScore.mutate({ teamId, points: action.points, type: action.type, description: action.label, raiderName: meta?.raiderName, defenderName: meta?.defenderName });
        }}
        commentaryText={commentaryText}
        setCommentaryText={setCommentaryText}
        postCommentaryPending={postCommentary.isPending}
        onPostCommentary={() => postCommentary.mutate()}
        commentary={commentary}
        villageMembers={villageMembers}
      />
    );
  }

  const recentEvents = scores.slice(0, 8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Big Scoreboard */}
      <Card style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', border: 'none' }}>
        <div style={{ padding: '24px 20px' }}>
          {timerSecs !== null && (
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{ fontSize: 44, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: timer?.is_active ? '#22c55e' : '#f59e0b', letterSpacing: '-0.02em' }}>
                {formatSecs(timerSecs)}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: '#94a3b8', textTransform: 'uppercase' }}>
                {timer?.is_active ? '⏱ RUNNING' : '⏸ PAUSED'}
              </div>
            </div>
          )}

          {teams.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '20px 0' }}>
              <p style={{ fontSize: 15, fontWeight: 600 }}>No teams yet</p>
              <p style={{ fontSize: 13 }}>Go to Teams tab to add teams</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: teams.length === 2 ? '1fr auto 1fr' : `repeat(${teams.length}, 1fr)`, gap: 12, alignItems: 'center' }}>
              {teams.map((team, i) => {
                const total = getTeamTotal(team.id);
                const color = team.color_tag ?? (i === 0 ? '#3b82f6' : '#ef4444');
                const barW = Math.round((total / maxScore) * 100);
                const isWinning = teams.length > 1 && total === Math.max(...teams.map(t => getTeamTotal(t.id))) && total > 0;
                const isBatting = cricketState?.batting_team_id === team.id;
                const isBowling = cricketState?.bowling_team_id === team.id;
                return (
                  <React.Fragment key={team.id}>
                    <div style={{ textAlign: i % 2 === 0 && teams.length === 2 ? 'left' : (i === 1 && teams.length === 2 ? 'right' : 'center') }}>
                      {isWinning && <div style={{ fontSize: 11, fontWeight: 700, color: '#fbbf24', letterSpacing: '0.1em', marginBottom: 4 }}>⭐ LEADING</div>}
                      {game.game_type === 'cricket' && isBatting && <div style={{ fontSize: 10, fontWeight: 700, color: '#60a5fa', marginBottom: 2 }}>🏏 BATTING</div>}
                      {game.game_type === 'cricket' && isBowling && <div style={{ fontSize: 10, fontWeight: 700, color: '#f97316', marginBottom: 2 }}>⚾ BOWLING</div>}
                      <div style={{ fontSize: 13, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                        {team.name}
                      </div>
                      <div style={{ fontSize: 52, fontWeight: 900, color: '#f1f5f9', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{total}</div>
                      {game.game_type === 'cricket' && (
                        <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
                          {getTeamWickets(team.id)} wkts · {team.overs ?? 0} ovs
                        </div>
                      )}
                      {team.captain_name && <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>C: {team.captain_name}</div>}
                      <div style={{ marginTop: 8, height: 4, borderRadius: 4, background: '#1e293b', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${barW}%`, background: color, borderRadius: 4, transition: 'width .5s' }} />
                      </div>
                    </div>
                    {i === 0 && teams.length === 2 && (
                      <div style={{ textAlign: 'center', color: '#475569', fontWeight: 800, fontSize: 18 }}>VS</div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Cricket live info bar */}
          {game.game_type === 'cricket' && cricketState && (
            <div style={{ marginTop: 16, padding: '12px 16px', borderRadius: 12, background: '#0f172a80', display: 'flex', gap: 16, flexWrap: 'wrap', justifyContent: 'center' }}>
              {cricketState.striker_member_id && (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  🏏 <span style={{ color: '#f1f5f9', fontWeight: 700 }}>{members.find(m => m.id === cricketState.striker_member_id)?.member_name ?? 'Striker'}</span> (batting)
                </div>
              )}
              {cricketState.non_striker_member_id && (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  🏃 <span style={{ color: '#f1f5f9', fontWeight: 700 }}>{members.find(m => m.id === cricketState.non_striker_member_id)?.member_name ?? 'Non-striker'}</span>
                </div>
              )}
              {cricketState.bowler_member_id && (
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  ⚾ <span style={{ color: '#f1f5f9', fontWeight: 700 }}>{members.find(m => m.id === cricketState.bowler_member_id)?.member_name ?? 'Bowler'}</span> (bowling)
                </div>
              )}
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                Over: <span style={{ color: '#fbbf24', fontWeight: 700 }}>{cricketState.current_over}.{cricketState.current_ball_in_over}</span>
              </div>
              {cricketState.last_wicket_type && (
                <div style={{ fontSize: 12, color: '#ef4444' }}>
                  Last wicket: <span style={{ fontWeight: 700 }}>{cricketState.last_wicket_type.replace('_', ' ')}</span>
                  {cricketState.last_out_member_id && <span> — {members.find(m => m.id === cricketState.last_out_member_id)?.member_name}</span>}
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Cricket Control Room */}
      {canScores && game.game_type === 'cricket' && game.status === 'ongoing' && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              🏏 Cricket Control Room
              {cricketState && (
                <span style={{ fontSize: 12, fontWeight: 600, color: '#fbbf24', marginLeft: 'auto' }}>
                  Over {cricketState.current_over}.{cricketState.current_ball_in_over}
                </span>
              )}
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <Field label="Batting Team">
                <select style={selectStyle} value={cricketSetup.batting_team_id} onChange={e => setCricketSetup(s => ({ ...s, batting_team_id: e.target.value }))}>
                  <option value="">Select batting team</option>
                  {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
              <Field label="Bowling Team">
                <select style={selectStyle} value={cricketSetup.bowling_team_id} onChange={e => setCricketSetup(s => ({ ...s, bowling_team_id: e.target.value }))}>
                  <option value="">Select bowling team</option>
                  {teams.filter(t => t.id !== cricketSetup.batting_team_id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
              <Field label="Striker (Batter)">
                <select style={selectStyle} value={cricketSetup.striker_member_id} onChange={e => setCricketSetup(s => ({ ...s, striker_member_id: e.target.value }))}>
                  <option value="">Select striker</option>
                  {getPlayingMembers(cricketSetup.batting_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
                </select>
              </Field>
              <Field label="Non-Striker">
                <select style={selectStyle} value={cricketSetup.non_striker_member_id} onChange={e => setCricketSetup(s => ({ ...s, non_striker_member_id: e.target.value }))}>
                  <option value="">Select non-striker</option>
                  {getPlayingMembers(cricketSetup.batting_team_id).filter(m => m.id !== cricketSetup.striker_member_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
                </select>
              </Field>
              <Field label="Current Bowler">
                <select style={selectStyle} value={cricketSetup.bowler_member_id} onChange={e => setCricketSetup(s => ({ ...s, bowler_member_id: e.target.value }))}>
                  <option value="">Select bowler</option>
                  {getBowlingMembers(cricketSetup.bowling_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
                </select>
              </Field>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                <button
                  onClick={() => saveCricketSetup.mutate()}
                  disabled={saveCricketSetup.isPending}
                  style={{ flex: 1, padding: '10px 0', borderRadius: 10, background: '#3b82f6', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}
                >
                  {saveCricketSetup.isPending ? 'Saving…' : '💾 Save Setup'}
                </button>
                <button
                  onClick={() => swapBatters.mutate()}
                  disabled={swapBatters.isPending || !cricketState?.striker_member_id}
                  style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}
                >
                  ↕️ Swap
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* ⚡ Game-specific quick scoring panel */}
      {canScores && teams.length > 0 && game.status === 'ongoing' && game.game_type !== 'cricket' && (
        <GameLiveQuickPanel
          game={game}
          teams={teams}
          members={members}
          selectedTeamId={selectedTeamId}
          setSelectedTeamId={setSelectedTeamId}
          scoreActions={scoreActions}
          addScore={addScore}
          pendingScoreActionKey={pendingScoreActionKey}
        />
      )}

      <AlertDialog open={wicketDialog} onOpenChange={open => !open && closeWicketDialog()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>🔴 Record Wicket</AlertDialogTitle>
            <AlertDialogDescription>Select dismissal type and the player who is out.</AlertDialogDescription>
          </AlertDialogHeader>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
            <Field label="Wicket Type">
              <select style={selectStyle} value={wicketType} onChange={e => setWicketType(e.target.value)}>
                {WICKET_TYPES.map(wt => <option key={wt} value={wt}>{wt.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
              </select>
            </Field>
            <Field label="Player Out">
              <select style={selectStyle} value={outPlayerId} onChange={e => setOutPlayerId(e.target.value)}>
                <option value="">— Select player —</option>
                {members.filter(m => m.team_id === (cricketState?.batting_team_id ?? '')).map(m => (
                  <option key={m.id} value={m.id}>{m.member_name} {m.jersey_number ? `#${m.jersey_number}` : ''}</option>
                ))}
              </select>
            </Field>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmWicket} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Confirm Wicket
                </AlertDialogAction>
              </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

{/* Recent Events */}
      {recentEvents.length > 0 && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 12px', fontWeight: 700, fontSize: 15 }}>⚡ Recent Events</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentEvents.map(s => {
                const label = scoreEventLabel(s);
                const team = teams.find(t => t.id === s.team_id);
                const color = team?.color_tag ?? '#6b7280';
                return (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 10, background: 'hsl(var(--muted))', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: s.score_type === 'wicket' ? '#ef4444' : color }}>{label}</span>
                      {team && <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>{team.name}</span>}
                      {s.description && <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.description}</span>}
                      {s.over_marker && <span style={{ fontSize: 11, color: '#fbbf24' }}>({s.over_marker})</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>{new Date(s.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                      {canScores && <IconBtn icon={<RotateCcw size={12} />} onClick={() => undoScore.mutate(s.id)} title="Undo" size={26} loading={undoScore.isPending && undoScore.variables === s.id} disabled={undoScore.isPending} />}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};

// ─── CustomScoreInput ─────────────────────────────────────────────────────────

const CustomScoreInput: React.FC<{
  game: GameRow; teams: TeamRow[]; selectedTeamId: string;
  cricketState: CricketStateRow | null;
  addScore: ReturnType<typeof useMutation<void, Error, { teamId: string; points: number; type: string; description?: string; raiderName?: string | null; defenderName?: string | null }>>;
}> = ({ game, teams, selectedTeamId, cricketState, addScore }) => {
  const [pts, setPts] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [teamOverride, setTeamOverride] = React.useState('');

  const effectiveTeam = game.game_type === 'cricket' ? (cricketState?.batting_team_id ?? '') : (teamOverride || selectedTeamId);

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', paddingTop: 4, borderTop: '1px solid hsl(var(--border))' }}>
      <p style={{ width: '100%', margin: 0, fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Custom Score Entry</p>
      {game.game_type !== 'cricket' && (
        <select style={{ ...selectStyle, flex: '0 0 140px' }} value={teamOverride} onChange={e => setTeamOverride(e.target.value)}>
          <option value="">Auto (selected)</option>
          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}
      <Input style={{ flex: '0 0 80px' }} type="number" placeholder="Points" value={pts} onChange={e => setPts(e.target.value)} />
      <Input style={{ flex: 1, minWidth: 120 }} placeholder="Description (optional)" value={desc} onChange={e => setDesc(e.target.value)} />
      <button
        onClick={() => {
          if (!pts || !effectiveTeam) { toast.error('Enter points and select a team'); return; }
          addScore.mutate({ teamId: effectiveTeam, points: Number(pts), type: 'points', description: desc.trim() || undefined });
          setPts(''); setDesc('');
        }}
        disabled={!pts || !effectiveTeam || addScore.isPending}
        style={{ padding: '8px 16px', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !pts || !effectiveTeam ? 0.5 : 1 }}
      >
        Add
      </button>
    </div>
  );
};

// ─── TeamsTab ─────────────────────────────────────────────────────────────────

const TeamsTab: React.FC<{
  game: GameRow; teams: TeamRow[]; canTeams: boolean; userId: string; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, teams, canTeams, userId, qc }) => {
  const { t } = useTranslation();
  const [form, setForm] = React.useState({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] });
  const [editId, setEditId] = React.useState<string | null>(null);

  const save = useMutation({
    onMutate: async () => {
      const existingTeam = teams.find(team => team.id === editId);
      const optimisticTeam: TeamRow = {
        id: editId ?? makeLocalId('team'),
        game_id: game.id,
        name: form.name.trim(),
        captain_name: form.captain_name.trim() || null,
        color_tag: form.color_tag,
        score_adjustment: existingTeam?.score_adjustment ?? 0,
        wickets: existingTeam?.wickets ?? 0,
        overs: existingTeam?.overs ?? 0,
        is_winner: existingTeam?.is_winner ?? false,
      };
      await qc.cancelQueries({ queryKey: ['game-teams', game.id] });
      await qc.cancelQueries({ queryKey: ['game-teams-all'] });
      const previousTeams = qc.getQueryData<TeamRow[]>(['game-teams', game.id]);
      const previousAllTeams = qc.getQueriesData<TeamRow[]>({ queryKey: ['game-teams-all'] });
      qc.setQueryData<TeamRow[]>(['game-teams', game.id], (old = []) =>
        editId ? old.map(team => team.id === editId ? optimisticTeam : team) : [...old, optimisticTeam]
      );
      qc.setQueriesData<TeamRow[]>({ queryKey: ['game-teams-all'] }, (old = []) =>
        editId ? old.map(team => team.id === editId ? optimisticTeam : team) : [...old, optimisticTeam]
      );
      return { previousTeams, previousAllTeams, localId: optimisticTeam.id };
    },
    mutationFn: async () => {
      if (editId) {
        const { data, error } = await supabase.from('game_teams').update({ name: form.name.trim(), captain_name: form.captain_name.trim() || null, color_tag: form.color_tag }).eq('id', editId).select('*').single();
        if (error) throw error;
        return data as TeamRow;
      } else {
        const { data, error } = await supabase.from('game_teams').insert({ game_id: game.id, name: form.name.trim(), captain_name: form.captain_name.trim() || null, color_tag: form.color_tag, created_by: userId }).select('*').single();
        if (error) throw error;
        return data as TeamRow;
      }
    },
    onSuccess: (savedTeam, _vars, context) => {
      qc.setQueryData<TeamRow[]>(['game-teams', game.id], (old = []) =>
        old.map(team => team.id === context?.localId || team.id === savedTeam.id ? savedTeam : team)
      );
      qc.setQueriesData<TeamRow[]>({ queryKey: ['game-teams-all'] }, (old = []) =>
        old.map(team => team.id === context?.localId || team.id === savedTeam.id ? savedTeam : team)
      );
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      setForm({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] });
      setEditId(null);
      toast.success(editId ? 'Team updated' : 'Team added');
    },
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-teams', game.id], context?.previousTeams ?? []);
      context?.previousAllTeams?.forEach(([queryKey, data]) => qc.setQueryData(queryKey, data));
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const del = useMutation({
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ['game-teams', game.id] });
      await qc.cancelQueries({ queryKey: ['game-teams-all'] });
      await qc.cancelQueries({ queryKey: ['game-team-members', game.id] });
      const previousTeams = qc.getQueryData<TeamRow[]>(['game-teams', game.id]);
      const previousAllTeams = qc.getQueriesData<TeamRow[]>({ queryKey: ['game-teams-all'] });
      const previousMembers = qc.getQueryData<MemberRow[]>(['game-team-members', game.id]);
      qc.setQueryData<TeamRow[]>(['game-teams', game.id], (old = []) => old.filter(team => team.id !== id));
      qc.setQueriesData<TeamRow[]>({ queryKey: ['game-teams-all'] }, (old = []) => old.filter(team => team.id !== id));
      qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) => old.filter(member => member.team_id !== id));
      return { previousTeams, previousAllTeams, previousMembers };
    },
    mutationFn: async (id: string) => {
      // Collect player photos before deleting
      const { data: memberPhotos } = await supabase.from('game_team_members').select('photo_url').eq('team_id', id);
      const photoUrls = (memberPhotos ?? []).map((m: any) => m.photo_url as string | null);

      // Clean up child tables in proper reverse dependency order
      const childTables = ['game_cricket_player_stats', 'game_substitutions', 'game_commentary', 'scores', 'game_team_members'];
      for (const table of childTables) {
        await supabase.from(table as never).delete().eq('team_id', id);
      }
      const { error } = await supabase.from('game_teams').delete().eq('id', id);
      if (error) throw error;

      // Clean Cloudinary after DB delete succeeds
      deleteCloudinaryAssets(photoUrls).catch(console.warn);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      toast.success('Team deleted (player photos removed from Cloudinary)');
    },
    onError: (e, _id, context) => {
      qc.setQueryData(['game-teams', game.id], context?.previousTeams ?? []);
      qc.setQueryData(['game-team-members', game.id], context?.previousMembers ?? []);
      context?.previousAllTeams?.forEach(([queryKey, data]) => qc.setQueryData(queryKey, data));
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {canTeams && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>
              {editId ? '✏️ Edit Team' : '➕ Add Team'}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Input placeholder="Team name *" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              <Input placeholder="Captain name (optional)" value={form.captain_name} onChange={e => setForm(f => ({ ...f, captain_name: e.target.value }))} />
              <div>
                <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Team Color</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))', gap: 10 }}>
                  {TEAM_COLORS.map(c => (
                    <button key={c} onClick={() => setForm(f => ({ ...f, color_tag: c }))} style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: c,
                      border: form.color_tag === c ? '3px solid hsl(var(--foreground))' : '2px solid hsl(var(--border))',
                      cursor: 'pointer',
                      transition: 'all .15s',
                      color: '#fff',
                      fontWeight: 900,
                      boxShadow: form.color_tag === c ? `0 0 0 3px ${c}55` : 'none',
                    }}>
                      {form.color_tag === c ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {editId && (
                  <button onClick={() => { setEditId(null); setForm({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] }); }} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', fontWeight: 700, cursor: 'pointer' }}>
                    Cancel
                  </button>
                )}
                <button onClick={() => save.mutate()} disabled={!form.name.trim() || save.isPending} style={{ flex: 2, padding: '10px 0', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !form.name.trim() ? 0.5 : 1 }}>
                  {save.isPending ? 'Saving…' : editId ? 'Save Changes' : 'Add Team'}
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {teams.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'hsl(var(--muted-foreground))', padding: 40 }}>No teams yet. {canTeams ? 'Add a team above.' : ''}</p>
      ) : (
        teams.map(team => {
          const color = team.color_tag ?? '#3b82f6';
          return (
            <Card key={team.id} style={{ borderLeft: `4px solid ${color}` }}>
              <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 12, background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 18, fontWeight: 800 }}>
                    {team.name[0]}
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 16 }}>{team.name}</div>
                    {team.captain_name && <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>Captain: {team.captain_name}</div>}
                    {game.game_type === 'cricket' && (
                      <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                        Wickets: {team.wickets ?? 0} · Overs: {team.overs ?? 0}
                      </div>
                    )}
                  </div>
                </div>
                {canTeams && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <IconBtn icon={<Edit2 size={14} />} onClick={() => { setEditId(team.id); setForm({ name: team.name, captain_name: team.captain_name ?? '', color_tag: team.color_tag ?? TEAM_COLORS[0] }); }} title="Edit" />
                    <IconBtn icon={<Trash2 size={14} />} onClick={() => del.mutate(team.id)} color="#ef4444" title="Delete" loading={del.isPending && del.variables === team.id} disabled={del.isPending} />
                  </div>
                )}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
};

// ─── PlayersTab ───────────────────────────────────────────────────────────────

const PlayersTab: React.FC<{
  game: GameRow; teams: TeamRow[]; members: MemberRow[];
  canTeams: boolean; userId: string; qc: ReturnType<typeof useQueryClient>;
  villageMembers: VillageMember[];
  isSuperAdmin: boolean;
}> = ({ game, teams, members, canTeams, userId, qc, villageMembers, isSuperAdmin }) => {
  const [drafts, setDrafts] = React.useState<Record<string, {
    member_name: string; role: string; jersey_number: string;
    photoFile: File | null; photoPreview: string | null;
    linked_user_id: string | null;
  }>>({});
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editDraft, setEditDraft] = React.useState({
    member_name: '', role: 'player', jersey_number: '',
    photoFile: null as File | null, photoPreview: null as string | null,
    linked_user_id: null as string | null,
  });
  const [uploadProgress, setUploadProgress] = React.useState<Record<string, number>>({});
  const [userSearch, setUserSearch] = React.useState('');
  const [editUserSearch, setEditUserSearch] = React.useState('');
  const [batchModalTeamId, setBatchModalTeamId] = React.useState<string | null>(null);
  const [pasteNamesText, setPasteNamesText] = React.useState('');

  const addMultipleMembers = useMutation({
    mutationFn: async ({ teamId, names }: { teamId: string; names: string[] }) => {
      if (!userId) throw new Error('User session not found. Please log in again.');
      const cleaned = names.map(n => n.trim()).filter(Boolean);
      if (cleaned.length === 0) throw new Error('Please provide at least one player name.');
      const teamExisting = members.filter(m => m.team_id === teamId);
      const startNum = teamExisting.length + 1;
      const toInsert = cleaned.map((name, i) => ({
        game_id: game.id,
        team_id: teamId,
        member_name: name,
        role: 'player',
        jersey_number: String(startNum + i),
        created_by: userId,
        is_playing: true,
      }));
      const { data, error } = await supabase.from('game_team_members').insert(toInsert).select('*');
      if (error) throw error;
      return data as MemberRow[];
    },
    onSuccess: (newMembers) => {
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      setBatchModalTeamId(null);
      setPasteNamesText('');
      toast.success(`⚡ Added ${newMembers.length} players to squad!`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to batch add players'),
  });

  const getDraft = (teamId: string) => drafts[teamId] ?? {
    member_name: '', role: 'player', jersey_number: '',
    photoFile: null, photoPreview: null, linked_user_id: null,
  };

  const roleIcons: Record<string, string> = {
    captain: '⭐', vice_captain: '🥈', wicket_keeper: '🧤', substitute: '🔄', player: '👤'
  };
  const roleColors: Record<string, string> = {
    captain: '#eab308', vice_captain: '#94a3b8', wicket_keeper: '#06b6d4',
    substitute: '#8b5cf6', player: '#3b82f6',
  };

  const addMember = useMutation({
    onMutate: async ({ teamId }: { teamId: string }) => {
      const d = getDraft(teamId);
      const optimisticMember: MemberRow = {
        id: makeLocalId('member'), game_id: game.id, team_id: teamId,
        member_name: d.member_name.trim(), role: d.role,
        jersey_number: d.jersey_number.trim() || null, is_playing: true,
        photo_url: d.photoPreview ?? undefined,
        linked_user_id: d.linked_user_id ?? undefined,
      };
      await qc.cancelQueries({ queryKey: ['game-team-members', game.id] });
      const previousMembers = qc.getQueryData<MemberRow[]>(['game-team-members', game.id]);
      qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) => [...old, optimisticMember]);
      return { previousMembers, localId: optimisticMember.id };
    },
    mutationFn: async ({ teamId }: { teamId: string }) => {
      const d = getDraft(teamId);
      if (!d.member_name.trim()) throw new Error('Enter player name');
      if (!userId || userId.trim() === '') throw new Error('User session not found. Please log in again.');

      // Upload photo if provided
      let photoUrl: string | null = null;
      if (d.photoFile) {
        setUploadProgress(p => ({ ...p, [teamId]: 0 }));
        const compressed = await compressImage(d.photoFile, 'avatar');
        photoUrl = await uploadFile(compressed, (pct: number) => setUploadProgress(p => ({ ...p, [teamId]: pct })));
        setUploadProgress(p => ({ ...p, [teamId]: 100 }));
      }

      const { data, error } = await supabase.from('game_team_members').insert({
        game_id: game.id, team_id: teamId,
        member_name: d.member_name.trim(), role: d.role,
        jersey_number: d.jersey_number.trim() || null, created_by: userId,
        photo_url: photoUrl,
        linked_user_id: d.linked_user_id || null,
      }).select('*').single();
      if (error) throw error;
      return data as MemberRow;
    },
    onSuccess: (savedMember, { teamId }, context) => {
      qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) =>
        old.map(m => m.id === context?.localId || m.id === savedMember.id ? savedMember : m)
      );
      setDrafts(d => ({ ...d, [teamId]: { member_name: '', role: 'player', jersey_number: '', photoFile: null, photoPreview: null, linked_user_id: null } }));
      setUploadProgress(p => { const n = { ...p }; delete n[teamId]; return n; });
      setUserSearch('');
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player added');
    },
    onError: (e, { teamId }, context) => {
      qc.setQueryData(['game-team-members', game.id], context?.previousMembers ?? []);
      setUploadProgress(p => { const n = { ...p }; delete n[teamId]; return n; });
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const updateMember = useMutation({
    onMutate: async () => {
      if (!editingId) return {};
      await qc.cancelQueries({ queryKey: ['game-team-members', game.id] });
      const previousMembers = qc.getQueryData<MemberRow[]>(['game-team-members', game.id]);
      qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) =>
        old.map(m => m.id === editingId ? {
          ...m, member_name: editDraft.member_name.trim(),
          role: editDraft.role, jersey_number: editDraft.jersey_number.trim() || null,
          linked_user_id: editDraft.linked_user_id,
        } : m)
      );
      return { previousMembers };
    },
    mutationFn: async () => {
      if (!editingId) return;
      // Upload new photo if changed
      let photoUrl: string | undefined = undefined;
      if (editDraft.photoFile) {
        const compressed = await compressImage(editDraft.photoFile, 'avatar');
        photoUrl = await uploadFile(compressed, (pct: number) => setUploadProgress(p => ({ ...p, [`edit-${editingId}`]: pct })));
      }

      const updatePayload: Record<string, unknown> = {
        member_name: editDraft.member_name.trim(), role: editDraft.role,
        jersey_number: editDraft.jersey_number.trim() || null,
        linked_user_id: editDraft.linked_user_id || null,
      };
      if (photoUrl !== undefined) updatePayload.photo_url = photoUrl;

      const { data, error } = await supabase.from('game_team_members')
        .update(updatePayload).eq('id', editingId).select('*').single();
      if (error) throw error;
      return data as MemberRow;
    },
    onSuccess: (savedMember) => {
      if (savedMember) {
        qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) =>
          old.map(m => m.id === savedMember.id ? savedMember : m)
        );
      }
      setEditingId(null);
      setEditUserSearch('');
      setUploadProgress(p => { const n = { ...p }; if (editingId) delete n[`edit-${editingId}`]; return n; });
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player updated');
    },
    onError: (e, _vars, context) => {
      qc.setQueryData(['game-team-members', game.id], context?.previousMembers ?? []);
      toast.error(e instanceof Error ? e.message : 'Failed');
    },
  });

  const deleteMember = useMutation({
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: ['game-team-members', game.id] });
      const previousMembers = qc.getQueryData<MemberRow[]>(['game-team-members', game.id]);
      qc.setQueryData<MemberRow[]>(['game-team-members', game.id], (old = []) => old.filter(m => m.id !== id));
      return { previousMembers };
    },
    mutationFn: async (id: string) => {
      // Get photo URL before deleting from DB
      const memberToDelete = members.find(m => m.id === id);

      // 1. Delete associated stats & substitutions referencing this member
      await supabase.from('game_cricket_player_stats').delete().eq('member_id', id);
      await supabase.from('game_substitutions').delete().or(`in_member_id.eq.${id},out_member_id.eq.${id}`);

      // 2. Delete member row from game_team_members
      const { error } = await supabase.from('game_team_members').delete().eq('id', id);

      // 3. If direct REST delete fails, invoke edge function fallback
      if (error) {
        console.warn('[deleteMember] Direct REST delete failed, attempting Edge Function fallback:', error.message);
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData?.session?.access_token;
        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

        const res = await fetch(`${supabaseUrl}/functions/v1/game-player-delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': anonKey,
            'Authorization': `Bearer ${token ?? anonKey}`,
          },
          body: JSON.stringify({ memberId: id }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || error.message);
        }
      }

      // Delete Cloudinary asset after successful DB delete
      if (memberToDelete?.photo_url) {
        deleteCloudinaryAsset(memberToDelete.photo_url).catch(console.warn);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player removed (photo deleted from Cloudinary)');
    },
    onError: (e, _id, context) => {
      qc.setQueryData(['game-team-members', game.id], context?.previousMembers ?? []);
      toast.error(e instanceof Error ? e.message : 'Failed to delete player');
    },
  });

  const filteredVillageMembers = villageMembers.filter(vm =>
    (vm.full_name ?? '').toLowerCase().includes(userSearch.toLowerCase())
  ).slice(0, 8);

  const editFilteredVillageMembers = villageMembers.filter(vm =>
    (vm.full_name ?? '').toLowerCase().includes(editUserSearch.toLowerCase())
  ).slice(0, 8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {teams.map(team => {
        const color = team.color_tag ?? '#3b82f6';
        const teamMembers = members.filter(m => m.team_id === team.id);
        const draft = getDraft(team.id);
        const isFull = !!(game.max_players_per_team && teamMembers.length >= game.max_players_per_team);
        const prog = uploadProgress[team.id];

        return (
          <div key={team.id} style={{
            borderRadius: 18, overflow: 'hidden',
            border: `1.5px solid ${color}35`,
            background: 'hsl(var(--card))',
            boxShadow: '0 2px 10px rgba(0,0,0,0.06)',
          }}>
            {/* Team header */}
            <div style={{
              padding: '14px 20px',
              background: `linear-gradient(135deg, ${color}22, ${color}08)`,
              borderBottom: `1px solid ${color}25`,
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <div>
                <h3 style={{ margin: 0, fontWeight: 800, fontSize: 16, color }}>{team.name}</h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                  {teamMembers.length}{game.max_players_per_team ? `/${game.max_players_per_team}` : ''} players
                  {team.captain_name && ` · C: ${team.captain_name}`}
                </p>
              </div>
              <div style={{
                fontSize: 26, fontWeight: 900, color,
                padding: '4px 12px', borderRadius: 10,
                background: `${color}15`,
              }}>{teamMembers.length}</div>
            </div>

            <div style={{ padding: '16px 20px' }}>
              {/* Player list */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                {teamMembers.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '20px 0', color: 'hsl(var(--muted-foreground))', fontSize: 13, fontStyle: 'italic' }}>
                    No players added yet. Add your first player below.
                  </div>
                )}
                {teamMembers.map(m => {
                  const isEditing = editingId === m.id;
                  const rColor = roleColors[m.role] ?? '#3b82f6';
                  const linkedUser = m.linked_user_id ? villageMembers.find(vm => vm.user_id === m.linked_user_id) : null;
                  const isCurrentUser = m.linked_user_id === userId;

                  return (
                    <div key={m.id} style={{
                      borderRadius: 12, background: 'hsl(var(--muted))',
                      border: isCurrentUser ? '1.5px solid #22c55e40' : '1px solid hsl(var(--border))',
                      overflow: 'hidden',
                      boxShadow: isCurrentUser ? '0 0 0 2px #22c55e15' : undefined,
                    }}>
                      {isEditing ? (
                        <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <Input style={{ flex: 2, minWidth: 100 }} value={editDraft.member_name}
                              onChange={e => setEditDraft(d => ({ ...d, member_name: e.target.value }))} placeholder="Name" />
                            <select style={{ ...selectStyle, flex: 1, minWidth: 80 }} value={editDraft.role}
                              onChange={e => setEditDraft(d => ({ ...d, role: e.target.value }))}>
                              <option value="player">Player</option>
                              <option value="captain">Captain</option>
                              <option value="vice_captain">Vice Captain</option>
                              <option value="wicket_keeper">WK</option>
                              <option value="substitute">Sub</option>
                            </select>
                            <Input style={{ width: 60 }} value={editDraft.jersey_number}
                              onChange={e => setEditDraft(d => ({ ...d, jersey_number: e.target.value }))} placeholder="#" />
                          </div>

                          {/* Edit photo */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div style={{
                              width: 44, height: 44, borderRadius: '50%', overflow: 'hidden',
                              background: `${rColor}20`, border: `2px solid ${rColor}40`,
                              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            }}>
                              {editDraft.photoPreview || m.photo_url ? (
                                <img src={editDraft.photoPreview ?? m.photo_url ?? ''} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <span style={{ fontWeight: 800, color: rColor, fontSize: 16 }}>
                                  {m.member_name[0]?.toUpperCase()}
                                </span>
                              )}
                            </div>
                            <label style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: '1.5px solid hsl(var(--border))', fontSize: 12, fontWeight: 600 }}>
                              <Camera size={13} /> Change Photo
                              <input type="file" accept="image/*" style={{ display: 'none' }}
                                onChange={e => {
                                  const f = e.target.files?.[0] ?? null;
                                  if (f) {
                                    const url = URL.createObjectURL(f);
                                    setEditDraft(d => ({ ...d, photoFile: f, photoPreview: url }));
                                  }
                                }} />
                            </label>
                          </div>

                          {/* Edit user link */}
                          <div>
                            <p style={{ fontSize: 11, fontWeight: 600, color: 'hsl(var(--muted-foreground))', margin: '0 0 6px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                              <Link size={10} style={{ display: 'inline', marginRight: 4 }} />
                              Link to Village User (optional)
                            </p>
                            <Input placeholder="Search village member…" value={editUserSearch}
                              onChange={e => setEditUserSearch(e.target.value)}
                              style={{ marginBottom: 4 }} />
                            {editUserSearch && (
                              <div style={{ border: '1.5px solid hsl(var(--border))', borderRadius: 10, overflow: 'hidden', maxHeight: 140, overflowY: 'auto', background: 'hsl(var(--card))' }}>
                                <div onClick={() => { setEditDraft(d => ({ ...d, linked_user_id: null })); setEditUserSearch(''); }}
                                  style={{ padding: '8px 12px', cursor: 'pointer', fontSize: 13, color: '#ef4444', fontWeight: 600, background: 'hsl(var(--muted))' }}>
                                  ✕ Remove link
                                </div>
                                {editFilteredVillageMembers.map(vm => (
                                  <div key={vm.user_id}
                                    onClick={() => { setEditDraft(d => ({ ...d, linked_user_id: vm.user_id })); setEditUserSearch(vm.full_name ?? ''); }}
                                    style={{
                                      padding: '8px 12px', cursor: 'pointer', fontSize: 13,
                                      fontWeight: editDraft.linked_user_id === vm.user_id ? 700 : 400,
                                      background: editDraft.linked_user_id === vm.user_id ? 'hsl(var(--primary))' : 'hsl(var(--background))',
                                      color: editDraft.linked_user_id === vm.user_id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                                    }}>
                                    {vm.full_name ?? vm.user_id}
                                  </div>
                                ))}
                              </div>
                            )}
                            {editDraft.linked_user_id && (
                              <p style={{ margin: '4px 0 0', fontSize: 11, color: '#22c55e', fontWeight: 600 }}>
                                ✓ Linked to: {villageMembers.find(vm => vm.user_id === editDraft.linked_user_id)?.full_name ?? editDraft.linked_user_id}
                              </p>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => updateMember.mutate()} disabled={updateMember.isPending} style={{ flex: 1, padding: '9px 0', borderRadius: 10, background: '#22c55e', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
                              {updateMember.isPending ? 'Saving…' : 'Save Changes'}
                            </button>
                            <button onClick={() => { setEditingId(null); setEditUserSearch(''); }} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {/* Avatar */}
                            <div style={{
                              width: 44, height: 44, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
                              background: `${rColor}20`, border: `2px solid ${rColor}50`,
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}>
                              {m.photo_url ? (
                                <img src={m.photo_url} alt={m.member_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <span style={{ fontWeight: 900, color: rColor, fontSize: 17 }}>
                                  {m.member_name[0]?.toUpperCase()}
                                </span>
                              )}
                            </div>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 700, fontSize: 14 }}>{m.member_name}</span>
                                {m.jersey_number && <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: rColor, padding: '1px 6px', borderRadius: 6 }}>#{m.jersey_number}</span>}
                                {isCurrentUser && <span style={{ fontSize: 10, fontWeight: 700, color: '#22c55e', background: '#22c55e15', padding: '1px 6px', borderRadius: 6 }}>YOU</span>}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                <span style={{ fontSize: 11, color: rColor, fontWeight: 600 }}>{roleIcons[m.role]} {m.role.replace('_', ' ')}</span>
                                {linkedUser && (
                                  <span style={{ fontSize: 10, color: '#8b5cf6', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                                    <UserCheck size={10} /> {linkedUser.full_name}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          {canTeams && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <IconBtn icon={<Edit2 size={12} />}
                                onClick={() => {
                                  setEditingId(m.id);
                                  setEditDraft({
                                    member_name: m.member_name, role: m.role,
                                    jersey_number: m.jersey_number ?? '',
                                    photoFile: null, photoPreview: null,
                                    linked_user_id: m.linked_user_id ?? null,
                                  });
                                  const linked = m.linked_user_id ? villageMembers.find(vm => vm.user_id === m.linked_user_id) : null;
                                  if (linked) setEditUserSearch(linked.full_name ?? '');
                                  else setEditUserSearch('');
                                }}
                                title="Edit Player" size={30} />
                              <IconBtn icon={<Trash2 size={12} />}
                                onClick={() => {
                                  if (!window.confirm(`Remove "${m.member_name}"? This will also delete their photo from Cloudinary.`)) return;
                                  deleteMember.mutate(m.id);
                                }}
                                color="#ef4444" title="Delete Player + Photo"
                                size={30} loading={deleteMember.isPending && deleteMember.variables === m.id}
                                disabled={deleteMember.isPending} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add player form */}
              {canTeams && !isFull && (
                <div style={{
                  borderRadius: 12, border: '1.5px dashed hsl(var(--border))',
                  padding: '14px 16px', background: 'hsl(var(--background))',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                    <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      ➕ Add Player to {team.name}
                    </p>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setBatchModalTeamId(batchModalTeamId === team.id ? null : team.id)}
                        style={{ padding: '4px 10px', borderRadius: 8, background: `${color}18`, border: `1px solid ${color}40`, color, fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                      >
                        📋 Paste Names
                      </button>
                      {[5, 7, 8, 10].map(cnt => (
                        <button
                          key={cnt}
                          type="button"
                          disabled={addMultipleMembers.isPending}
                          onClick={() => {
                            const currentCount = teamMembers.length;
                            const needed = Math.max(0, cnt - currentCount);
                            if (needed === 0) {
                              toast.info(`Already has ${currentCount} players!`);
                              return;
                            }
                            const names = Array.from({ length: needed }, (_, i) => `Player ${currentCount + i + 1}`);
                            addMultipleMembers.mutate({ teamId: team.id, names });
                          }}
                          style={{ padding: '4px 8px', borderRadius: 8, background: 'hsl(var(--muted) / 0.7)', border: '1px solid hsl(var(--border))', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}
                        >
                          ⚡ Auto-Fill {cnt}
                        </button>
                      ))}
                    </div>
                  </div>

                  {batchModalTeamId === team.id && (
                    <div style={{ padding: 10, borderRadius: 10, background: 'hsl(var(--muted) / 0.5)', border: '1px solid hsl(var(--border))', marginBottom: 12 }}>
                      <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, color: 'hsl(var(--foreground))' }}>
                        📋 Paste multiple player names (separated by comma or new lines):
                      </p>
                      <Textarea
                        rows={3}
                        placeholder="e.g. Ramesh, Suresh, Naresh, Shiva, Anil, Mahesh, Harish, Kiran"
                        value={pasteNamesText}
                        onChange={e => setPasteNamesText(e.target.value)}
                        style={{ marginBottom: 8, fontSize: 12 }}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          disabled={!pasteNamesText.trim() || addMultipleMembers.isPending}
                          onClick={() => {
                            const names = pasteNamesText.split(/[\n,]+/).map(n => n.trim()).filter(Boolean);
                            if (names.length > 0) {
                              addMultipleMembers.mutate({ teamId: team.id, names });
                            }
                          }}
                          style={{ flex: 1, padding: '8px 0', borderRadius: 8, background: '#22c55e', color: '#fff', border: 'none', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}
                        >
                          {addMultipleMembers.isPending ? 'Adding all...' : '✓ Add All Pasted Players'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setBatchModalTeamId(null); setPasteNamesText(''); }}
                          style={{ padding: '8px 12px', borderRadius: 8, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', fontSize: 12, cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Name + role + number */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <Input style={{ flex: 2, minWidth: 120 }} placeholder="Player name * (Press Enter to add)"
                      value={draft.member_name}
                      onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), member_name: e.target.value } }))}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && draft.member_name.trim()) {
                          e.preventDefault();
                          addMember.mutate({ teamId: team.id });
                        }
                      }} />
                    <select style={{ ...selectStyle, flex: 1, minWidth: 90 }} value={draft.role}
                      onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), role: e.target.value } }))}>
                      <option value="player">Player</option>
                      <option value="captain">Captain</option>
                      <option value="vice_captain">Vice Captain</option>
                      <option value="wicket_keeper">WK</option>
                      <option value="substitute">Sub</option>
                    </select>
                    <Input style={{ width: 60 }} placeholder="#"
                      value={draft.jersey_number}
                      onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), jersey_number: e.target.value } }))} />
                  </div>

                  {/* Photo + user link + add button row */}
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 10 }}>
                    {/* Photo picker */}
                    <label style={{
                      cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                      padding: '8px 12px', borderRadius: 10,
                      border: `1.5px solid ${draft.photoPreview ? color : 'hsl(var(--border))'}`,
                      background: draft.photoPreview ? `${color}15` : 'hsl(var(--muted))',
                      minWidth: 70,
                    }}>
                      {draft.photoPreview ? (
                        <img src={draft.photoPreview} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <Camera size={18} color="hsl(var(--muted-foreground))" />
                      )}
                      <span style={{ fontSize: 10, fontWeight: 600, color: 'hsl(var(--muted-foreground))' }}>
                        {draft.photoPreview ? 'Change' : 'Photo'}
                      </span>
                      <input type="file" accept="image/*" style={{ display: 'none' }}
                        onChange={e => {
                          const f = e.target.files?.[0] ?? null;
                          if (f) {
                            const url = URL.createObjectURL(f);
                            setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), photoFile: f, photoPreview: url } }));
                          }
                        }} />
                    </label>

                    {/* User link */}
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <Input
                        placeholder="🔗 Link village user (optional)"
                        value={userSearch}
                        onChange={e => { setUserSearch(e.target.value); }}
                        style={{ marginBottom: 4, fontSize: 12 }}
                      />
                      {userSearch && (
                        <div style={{ border: '1.5px solid hsl(var(--border))', borderRadius: 10, overflow: 'hidden', maxHeight: 130, overflowY: 'auto', background: 'hsl(var(--card))' }}>
                          {filteredVillageMembers.map(vm => (
                            <div key={vm.user_id}
                              onClick={() => {
                                setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), linked_user_id: vm.user_id } }));
                                setUserSearch(vm.full_name ?? '');
                              }}
                              style={{
                                padding: '7px 12px', cursor: 'pointer', fontSize: 13,
                                fontWeight: draft.linked_user_id === vm.user_id ? 700 : 400,
                                background: draft.linked_user_id === vm.user_id ? 'hsl(var(--primary))' : 'hsl(var(--background))',
                                color: draft.linked_user_id === vm.user_id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                              }}>
                              {vm.full_name ?? vm.user_id}
                            </div>
                          ))}
                        </div>
                      )}
                      {draft.linked_user_id && (
                        <p style={{ margin: '4px 0 0', fontSize: 11, color: '#22c55e', fontWeight: 600 }}>
                          ✓ Linked: {villageMembers.find(vm => vm.user_id === draft.linked_user_id)?.full_name}
                          <button onClick={() => { setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), linked_user_id: null } })); setUserSearch(''); }}
                            style={{ marginLeft: 6, border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>✕</button>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Progress bar */}
                  {prog !== undefined && prog > 0 && prog < 100 && (
                    <div style={{ height: 4, borderRadius: 4, background: 'hsl(var(--muted))', marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${prog}%`, background: color, borderRadius: 4, transition: 'width .2s' }} />
                    </div>
                  )}

                  <button
                    onClick={() => addMember.mutate({ teamId: team.id })}
                    disabled={!draft.member_name.trim() || addMember.isPending}
                    style={{
                      width: '100%', padding: '10px 0', borderRadius: 10,
                      background: `linear-gradient(135deg, ${color}, ${color}cc)`,
                      color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer',
                      opacity: !draft.member_name.trim() ? 0.5 : 1,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    }}
                  >
                    {addMember.isPending ? (prog !== undefined ? `Uploading ${prog}%…` : 'Adding…') : <><Plus size={15} /> Add Player</>}
                  </button>
                </div>
              )}

              {isFull && canTeams && (
                <p style={{ fontSize: 12, color: '#f59e0b', fontWeight: 600, textAlign: 'center', margin: '8px 0 0' }}>
                  ⚠️ Team is full ({game.max_players_per_team} players max)
                </p>
              )}
            </div>
          </div>
        );
      })}
      {teams.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 20px', color: 'hsl(var(--muted-foreground))' }}>
          <Users size={32} style={{ marginBottom: 10, opacity: 0.4 }} />
          <p style={{ fontWeight: 600, margin: 0 }}>Add teams first before adding players.</p>
        </div>
      )}
    </div>
  );
};

// ─── CommentaryTab ────────────────────────────────────────────────────────────


const CommentaryTab: React.FC<{
  game: GameRow; teams: TeamRow[]; commentary: CommentaryRow[];
  villageMembers: VillageMember[]; canCommentary: boolean;
  userId: string; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, teams, commentary, villageMembers, canCommentary, userId, qc }) => {
  const { t } = useTranslation();
  const [text, setText] = React.useState('');
  const [teamId, setTeamId] = React.useState('');

  const post = useMutation({
    mutationFn: async () => {
      if (!text.trim()) throw new Error('Write something first');
      const { error } = await supabase.from('game_commentary').insert({
        game_id: game.id, commentary: text.trim(), team_id: teamId || null, created_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setText(''); setTeamId('');
      qc.invalidateQueries({ queryKey: ['game-commentary', game.id] });
      toast.success('Posted!');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {canCommentary && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>🎙️ Post Live Commentary</h3>
            <Textarea rows={3} placeholder="Ravi makes an amazing raid! Crowd is going wild…" value={text} onChange={e => setText(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <select style={{ ...selectStyle, flex: '0 0 auto', width: 'auto', minWidth: 140 }} value={teamId} onChange={e => setTeamId(e.target.value)}>
                <option value="">Whole match</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button onClick={() => post.mutate()} disabled={!text.trim() || post.isPending} style={{ padding: '8px 20px', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !text.trim() ? 0.5 : 1 }}>
                {post.isPending ? 'Posting…' : 'Post Update'}
              </button>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div style={{ padding: '16px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>📢 Live Feed</h3>
          {commentary.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No commentary yet. Be the first to post!</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {commentary.map(entry => {
                const author = villageMembers.find(m => m.user_id === entry.created_by)?.full_name ?? 'Moderator';
                const team = teams.find(t => t.id === entry.team_id);
                const color = team?.color_tag ?? '#6b7280';
                return (
                  <div key={entry.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'hsl(var(--muted))', borderLeft: team ? `3px solid ${color}` : '3px solid hsl(var(--border))' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--primary))' }}>{author}</span>
                      {team && <Badge color={color} style={{ fontSize: 10 }}>{team.name}</Badge>}
                      <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', marginLeft: 'auto' }}>{new Date(entry.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{entry.commentary}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

// ─── GameMemoriesTab ──────────────────────────────────────────────────────────

const GameMemoriesTab: React.FC<{
  game: GameRow; memories: GameMemoryRow[]; villageMembers: VillageMember[];
  canMemories: boolean; canManage: boolean; userId: string; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, memories, villageMembers, canMemories, canManage, userId, qc }) => {
  const { t } = useTranslation();
  const [description, setDescription] = React.useState('');
  const [file, setFile] = React.useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = React.useState(0);
  const [progress, setProgress] = React.useState(0);
  const [uploadStage, setUploadStage] = React.useState<'idle' | 'compressing' | 'uploading'>('idle');
  const uploadInFlightRef = React.useRef(false);

  const addMemory = useMutation({
    mutationFn: async ({ caption, mediaFile }: { caption: string; mediaFile: File | null }) => {
      if (uploadInFlightRef.current) throw new Error('Upload already in progress');
      uploadInFlightRef.current = true;
      if (!caption.trim() && !mediaFile) throw new Error('Add a caption or media');
      let imageUrl: string | null = null;
      if (mediaFile) {
        let uploadable: File = mediaFile;
        const isVideo = mediaFile.type.startsWith('video/');

        if (isVideo) {
          setUploadStage('compressing');
          setProgress(1);
          try {
            const { file: compressedVideo, wasCompressed } = await StatusCompressionService.compressVideo(
              mediaFile,
              (pct: number) => {
                setProgress(Math.min(45, Math.max(1, Math.round(pct * 0.45))));
              },
              undefined,
              undefined,
              undefined,
              'standard',
              `game_${game.id}_${Date.now()}`
            );
            uploadable = compressedVideo;
            if (wasCompressed) {
              const saved = (((mediaFile.size - compressedVideo.size) / mediaFile.size) * 100).toFixed(0);
              toast.success(`Video optimized: ${(mediaFile.size / (1024 * 1024)).toFixed(1)}MB → ${(compressedVideo.size / (1024 * 1024)).toFixed(1)}MB (${saved}% saved)`);
            }
          } catch (compErr) {
            console.warn('[VME][GAMES] Video compression fallback to original:', compErr);
            uploadable = mediaFile;
          }
        } else if (mediaFile.type.startsWith('image/')) {
          setUploadStage('compressing');
          setProgress(25);
          uploadable = await compressImage(mediaFile, 'memory');
        }

        setUploadStage('uploading');
        imageUrl = await uploadFile(uploadable, (pct: number) => {
          if (isVideo) {
            setProgress(Math.min(99, Math.round(45 + pct * 0.55)));
          } else {
            setProgress(pct);
          }
        });

        if (isVideo && imageUrl && imageUrl.includes('/video/upload/') && !/\.(mp4|webm|mov)(\?|$)/i.test(imageUrl)) {
          const [base, query] = imageUrl.split('?');
          imageUrl = `${base}.mp4${query ? `?${query}` : ''}`;
        }
      }
      const { data, error } = await supabase.from('game_memories' as never).insert({
        game_id: game.id,
        user_id: userId,
        image_url: imageUrl,
        description: caption.trim() || null,
      } as never).select('*').single();
      if (error) throw error;
      return data as unknown as GameMemoryRow;
    },
    onSuccess: (savedMemory) => {
      setDescription('');
      setFile(null);
      setFileInputKey(key => key + 1);
      setProgress(0);
      setUploadStage('idle');
      qc.setQueryData<GameMemoryRow[]>(['game-memories', game.id], (old = []) => [savedMemory, ...old.filter(memory => memory.id !== savedMemory.id)]);
      qc.invalidateQueries({ queryKey: ['game-memories', game.id] });
      toast.success('Memory added to this match');
    },
    onError: (e) => {
      setProgress(0);
      setUploadStage('idle');
      if (!(e instanceof Error && e.message === 'Upload already in progress')) {
        toast.error(e instanceof Error ? e.message : 'Failed to add memory');
      }
    },
    onSettled: () => {
      uploadInFlightRef.current = false;
    },
  });

  const deleteMemory = useMutation({
    mutationFn: async (memoryId: string) => {
      // Get image URL before deleting from DB
      const memoryToDelete = memories.find(m => m.id === memoryId);
      const { error } = await supabase.from('game_memories' as never).delete().eq('id', memoryId);
      if (error) throw error;
      // Clean Cloudinary after successful DB delete
      if (memoryToDelete?.image_url) {
        deleteCloudinaryAsset(memoryToDelete.image_url).catch(console.warn);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-memories', game.id] });
      toast.success('Memory removed (image deleted from Cloudinary)');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to remove memory'),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {canMemories && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>Add Match Memory</h3>
            <Textarea rows={3} placeholder={`Share a moment from ${game.title}`} value={description} onChange={e => setDescription(e.target.value)} disabled={addMemory.isPending} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
              <Input key={fileInputKey} type="file" accept="image/*,video/*" onChange={e => setFile(e.target.files?.[0] ?? null)} disabled={addMemory.isPending} style={{ maxWidth: 280 }} />
              <button
                onClick={() => addMemory.mutate({ caption: description, mediaFile: file })}
                disabled={addMemory.isPending || (!description.trim() && !file)}
                style={{ padding: '9px 18px', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: addMemory.isPending || (!description.trim() && !file) ? 0.55 : 1 }}
              >
                {addMemory.isPending ? (
                  uploadStage === 'compressing'
                    ? `Optimizing ${progress}%…`
                    : `Uploading ${progress}%…`
                ) : 'Add Memory'}
              </button>
            </div>
            {addMemory.isPending && (
              <div style={{ marginTop: 10 }}>
                <div style={{ width: '100%', height: 4, background: 'hsl(var(--muted))', borderRadius: 2, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${progress}%`,
                      height: '100%',
                      background: uploadStage === 'compressing' ? '#06b6d4' : 'hsl(var(--primary))',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: uploadStage === 'compressing' ? '#06b6d4' : 'hsl(var(--muted-foreground))', marginTop: 4, fontWeight: 600 }}>
                  <span>{uploadStage === 'compressing' ? '⚡ VME Optimizing media…' : '⬆ Uploading to cloud…'}</span>
                  <span>{progress}%</span>
                </div>
              </div>
            )}
            {file && !addMemory.isPending && <div style={{ marginTop: 8, fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>{file.name}</div>}
          </div>
        </Card>
      )}

      <Card>
        <div style={{ padding: '16px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>Match Memories</h3>
          {memories.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No memories shared for this match yet.</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {memories.map(memory => {
                const author = villageMembers.find(m => m.user_id === memory.user_id)?.full_name ?? 'Village Member';
                const isVideo = !!memory.image_url && /\.(mp4|webm|mov)(\?|$)/i.test(memory.image_url);
                return (
                  <div key={memory.id} style={{ border: '1px solid hsl(var(--border))', borderRadius: 12, overflow: 'hidden', background: 'hsl(var(--background))' }}>
                    {memory.image_url && (
                      isVideo
                        ? <video src={memory.image_url} controls style={{ width: '100%', height: 180, objectFit: 'cover', display: 'block', background: '#111827' }} />
                        : <img src={memory.image_url} alt="Match memory" style={{ width: '100%', height: 180, objectFit: 'cover', display: 'block' }} />
                    )}
                    <div style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 800 }}>{author}</div>
                          <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', marginTop: 2 }}>{new Date(memory.created_at).toLocaleString()}</div>
                        </div>
                        {(canManage || memory.user_id === userId) && (
                          <button onClick={() => deleteMemory.mutate(memory.id)} disabled={deleteMemory.isPending} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', fontWeight: 800 }}>
                            Remove
                          </button>
                        )}
                      </div>
                      {memory.description && <p style={{ margin: '10px 0 0', fontSize: 13, lineHeight: 1.45 }}>{memory.description}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

// ─── PermissionsTab ───────────────────────────────────────────────────────────

const PermissionsTab: React.FC<{
  game: GameRow; permissions: PermissionRow[]; villageMembers: VillageMember[];
  userId: string; isAdminLevel: boolean; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, permissions, villageMembers, userId, qc }) => {
  const { t } = useTranslation();
  const [search, setSearch] = React.useState('');
  const [assignedSearch, setAssignedSearch] = React.useState('');
  const [memberPickerOpen, setMemberPickerOpen] = React.useState(false);
  const [form, setForm] = React.useState<{
    user_id: string; can_manage_game: boolean; can_manage_teams: boolean;
    can_update_scores: boolean; can_add_commentary: boolean;
    can_upload_memories: boolean; can_control_timer: boolean;
  }>({
    user_id: '', can_manage_game: false, can_manage_teams: false,
    can_update_scores: true, can_add_commentary: true,
    can_upload_memories: false, can_control_timer: false,
  });
  const [editingPermId, setEditingPermId] = React.useState<string | null>(null);

  const memberName = (member: VillageMember) => member.full_name?.trim() || member.user_id;
  const assignableMembers = villageMembers.filter(member => member.role !== 'super_admin' && member.user_id !== userId);
  const visiblePermissions = permissions.filter(perm => {
    const member = villageMembers.find(entry => entry.user_id === perm.user_id);
    return member?.role !== 'super_admin';
  });
  const sortedMembers = [...assignableMembers].sort((a, b) => memberName(a).localeCompare(memberName(b)));
  const filteredMembers = sortedMembers.filter(m =>
    memberName(m).toLowerCase().includes(search.toLowerCase()) &&
    !visiblePermissions.some(p => p.user_id === m.user_id)
  );
  const filteredPermissions = [...visiblePermissions]
    .sort((a, b) => permMemberName(a.user_id).localeCompare(permMemberName(b.user_id)))
    .filter(perm => permMemberName(perm.user_id).toLowerCase().includes(assignedSearch.toLowerCase()));

  const save = useMutation({
    mutationFn: async () => {
      if (!form.user_id) throw new Error('Select a user');
      if (editingPermId) {
        const { error } = await supabase.from('game_permissions').update({
          can_manage_game: form.can_manage_game,
          can_manage_teams: form.can_manage_teams,
          can_update_scores: form.can_update_scores,
          can_add_commentary: form.can_add_commentary,
          can_upload_memories: form.can_upload_memories,
          can_control_timer: form.can_control_timer,
        }).eq('id', editingPermId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('game_permissions').insert({
          game_id: game.id,
          user_id: form.user_id,
          granted_by: userId,
          can_manage_game: form.can_manage_game,
          can_manage_teams: form.can_manage_teams,
          can_update_scores: form.can_update_scores,
          can_add_commentary: form.can_add_commentary,
          can_upload_memories: form.can_upload_memories,
          can_control_timer: form.can_control_timer,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-permissions', game.id] });
      toast.success(editingPermId ? 'Permission updated' : 'Permission assigned');
      setForm({ user_id: '', can_manage_game: false, can_manage_teams: false, can_update_scores: true, can_add_commentary: true, can_upload_memories: false, can_control_timer: false });
      setEditingPermId(null);
      setSearch('');
      setMemberPickerOpen(false);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const revoke = useMutation({
    mutationFn: async (permId: string) => {
      const { error } = await supabase.from('game_permissions').delete().eq('id', permId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-permissions', game.id] });
      toast.success('Permission revoked');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const startEdit = (perm: PermissionRow) => {
    setEditingPermId(perm.id);
    setForm({
      user_id: perm.user_id,
      can_manage_game: perm.can_manage_game,
      can_manage_teams: perm.can_manage_teams,
      can_update_scores: perm.can_update_scores,
      can_add_commentary: perm.can_add_commentary,
      can_upload_memories: perm.can_upload_memories,
      can_control_timer: perm.can_control_timer ?? false,
    });
  };

  function permMemberName(userId: string) {
    return villageMembers.find(m => m.user_id === userId)?.full_name ?? userId;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Info */}
      <div style={{ padding: '12px 16px', borderRadius: 12, background: '#3b82f610', border: '1.5px solid #3b82f630', fontSize: 13 }}>
        <Shield size={14} style={{ display: 'inline', marginRight: 6, color: '#3b82f6' }} />
        The game creator can grant specific permissions to village members for this match. Staff can only use the actions you enable here.
      </div>

      {/* Assign form */}
      <Card>
        <div style={{ padding: '16px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>
            {editingPermId ? '✏️ Edit Permission' : '🔑 Assign Permission'}
          </h3>

          {!editingPermId && (
            <div style={{ marginBottom: 14 }}>
              <Input
                placeholder="Search village member…"
                value={search}
                onFocus={() => setMemberPickerOpen(true)}
                onChange={e => { setSearch(e.target.value); setForm(f => ({ ...f, user_id: '' })); setMemberPickerOpen(true); }}
              />
              {memberPickerOpen && (
                <div style={{ marginTop: 6, border: '1.5px solid hsl(var(--border))', borderRadius: 12, overflow: 'hidden', maxHeight: 240, overflowY: 'auto', background: 'hsl(var(--card))' }}>
                  {filteredMembers.length === 0 ? (
                    <div style={{ padding: '12px 14px', color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No members found</div>
                  ) : filteredMembers.map(m => (
                    <div
                      key={m.user_id}
                      onClick={() => { setForm(f => ({ ...f, user_id: m.user_id })); setSearch(memberName(m)); setMemberPickerOpen(false); }}
                      style={{
                        padding: '10px 14px', cursor: 'pointer', fontSize: 14, fontWeight: form.user_id === m.user_id ? 700 : 400,
                        background: form.user_id === m.user_id ? 'hsl(var(--primary))' : 'hsl(var(--background))',
                        color: form.user_id === m.user_id ? 'hsl(var(--primary-foreground))' : 'hsl(var(--foreground))',
                      }}
                    >
                      {memberName(m)}
                    </div>
                  ))}
                </div>
              )}
              {form.user_id && (
                <p style={{ margin: '6px 0 0', fontSize: 12, color: '#22c55e', fontWeight: 600 }}>
                  ✓ Selected: {permMemberName(form.user_id)}
                </p>
              )}
            </div>
          )}

          {editingPermId && (
            <p style={{ margin: '0 0 14px', fontSize: 13, fontWeight: 600, color: 'hsl(var(--muted-foreground))' }}>
              Editing permissions for: <strong style={{ color: 'hsl(var(--foreground))' }}>{permMemberName(form.user_id)}</strong>
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8, marginBottom: 14 }}>
            {PERMISSION_LABELS.map(({ key, label }) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1.5px solid hsl(var(--border))', cursor: 'pointer', background: (form as Record<string, unknown>)[key] ? '#22c55e15' : 'hsl(var(--background))', borderColor: (form as Record<string, unknown>)[key] ? '#22c55e' : 'hsl(var(--border))', fontSize: 13, fontWeight: 600, transition: 'all .15s' }}>
                <input
                  type="checkbox"
                  checked={(form as Record<string, unknown>)[key] as boolean}
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.checked }))}
                  style={{ width: 16, height: 16 }}
                />
                {label}
              </label>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            {editingPermId && (
              <button onClick={() => { setEditingPermId(null); setForm({ user_id: '', can_manage_game: false, can_manage_teams: false, can_update_scores: true, can_add_commentary: true, can_upload_memories: false, can_control_timer: false }); }} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1.5px solid hsl(var(--border))', background: 'hsl(var(--background))', fontWeight: 700, cursor: 'pointer' }}>
                Cancel
              </button>
            )}
            <button
              onClick={() => save.mutate()}
              disabled={!form.user_id || save.isPending}
              style={{ flex: 2, padding: '10px 0', borderRadius: 10, background: 'hsl(var(--primary))', color: 'hsl(var(--primary-foreground))', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !form.user_id ? 0.5 : 1 }}
            >
              {save.isPending ? 'Saving…' : editingPermId ? 'Save Changes' : 'Assign Permission'}
            </button>
          </div>
        </div>
      </Card>

      {/* Existing permissions */}
      <Card>
        <div style={{ padding: '16px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>👥 Assigned Staff</h3>
          <Input
            placeholder="Search assigned staff..."
            value={assignedSearch}
            onChange={e => setAssignedSearch(e.target.value)}
            style={{ marginBottom: 12 }}
          />
          {visiblePermissions.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No special permissions assigned yet.</p>
          ) : filteredPermissions.length === 0 ? (
            <p style={{ color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>No assigned staff match your search.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 360, overflowY: 'auto', paddingRight: 2 }}>
              {filteredPermissions.map(perm => {
                const memberName = permMemberName(perm.user_id);
                const grantedLabels = PERMISSION_LABELS.filter(({ key }) => (perm as Record<string, unknown>)[key]).map(({ label }) => label);
                return (
                  <div key={perm.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'hsl(var(--muted))', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{memberName}</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {grantedLabels.length > 0
                          ? grantedLabels.map(l => <Badge key={l} color="#22c55e" style={{ fontSize: 10 }}>{l}</Badge>)
                          : <span style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', fontStyle: 'italic' }}>View only</span>
                        }
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <IconBtn icon={<Edit2 size={12} />} onClick={() => startEdit(perm)} title="Edit" size={28} />
                      <IconBtn icon={<Trash2 size={12} />} onClick={() => revoke.mutate(perm.id)} color="#ef4444" title="Revoke" size={28} loading={revoke.isPending && revoke.variables === perm.id} disabled={revoke.isPending} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
};

// ─── ResultTab ────────────────────────────────────────────────────────────────

const ResultTab: React.FC<{
  game: GameRow; teams: TeamRow[]; scores: ScoreRow[]; members: MemberRow[];
  canEditResult: boolean; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, teams, scores, members, canEditResult, qc }) => {
  const { t } = useTranslation();
  const getTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const topScore = teams.length > 0 ? Math.max(...teams.map(t => getTotal(t.id))) : 0;
  const topTeams = teams.filter(t => getTotal(t.id) === topScore);
  const isTie = game.status === 'completed' && !game.winner_team_id && teams.length > 1;
  const winner = game.winner_team_id
    ? teams.find(t => t.id === game.winner_team_id)
    : game.status !== 'completed' && topTeams.length === 1 ? topTeams[0] : null;
  const winnerColor = winner?.color_tag ?? '#eab308';
  const [resultDraft, setResultDraft] = React.useState(game.winner_team_id ?? (isTie ? 'tie' : ''));

  React.useEffect(() => {
    setResultDraft(game.winner_team_id ?? (isTie ? 'tie' : ''));
  }, [game.winner_team_id, isTie]);

  const saveResult = useMutation({
    mutationFn: async () => {
      const winnerTeamId = resultDraft === 'tie'
        ? null
        : resultDraft || (topTeams.length === 1 ? topTeams[0].id : null);
      const { error } = await supabase
        .from('games')
        .update({ status: 'completed', winner_team_id: winnerTeamId })
        .eq('id', game.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['games'] });
      toast.success('Result saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save result'),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 560, margin: '0 auto' }}>
      {canEditResult && (
        <Card>
          <div style={{ padding: '18px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>{t('editResult')}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10 }}>
              <select style={selectStyle} value={resultDraft} onChange={e => setResultDraft(e.target.value)}>
                <option value="">Auto by score</option>
                <option value="tie">Tie</option>
                {teams.map(team => <option key={team.id} value={team.id}>{team.name} wins</option>)}
              </select>
              <button
                onClick={() => saveResult.mutate()}
                disabled={saveResult.isPending}
                style={{ padding: '10px 16px', borderRadius: 10, background: '#2563eb', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer', opacity: saveResult.isPending ? 0.55 : 1 }}
              >
                {saveResult.isPending ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </Card>
      )}

      {isTie && (
        <div style={{
          padding: '32px 20px', borderRadius: 20, textAlign: 'center',
          background: '#e0f2fe',
          border: '2px solid #7dd3fc',
        }}>
          <div style={{ fontSize: 56, marginBottom: 8 }}>âš–ï¸</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--muted-foreground))', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>Result</div>
          <div style={{ fontSize: 32, fontWeight: 900, color: '#075985', letterSpacing: '-0.02em' }}>Match Tied</div>
        </div>
      )}

      {!isTie && winner && (
        <div style={{
          padding: '32px 20px', borderRadius: 20, textAlign: 'center',
          background: `linear-gradient(135deg, ${winnerColor}20, ${winnerColor}05)`,
          border: `2px solid ${winnerColor}40`,
        }}>
          <div style={{ fontSize: 56, marginBottom: 8 }}>🏆</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'hsl(var(--muted-foreground))', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>Winner</div>
          <div style={{ fontSize: 32, fontWeight: 900, color: winnerColor, letterSpacing: '-0.02em' }}>{winner.name}</div>
          {winner.captain_name && <div style={{ marginTop: 6, fontSize: 14, color: 'hsl(var(--muted-foreground))' }}>Captain: {winner.captain_name}</div>}
        </div>
      )}

      <Card>
        <div style={{ padding: '18px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>📊 {t('finalScores')}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[...teams].sort((a, b) => getTotal(b.id) - getTotal(a.id)).map((team, i) => {
              const total = getTotal(team.id);
              const color = team.color_tag ?? '#6b7280';
              const isWinner = team.id === winner?.id;
              const maxT = Math.max(...teams.map(t => getTotal(t.id)), 1);
              return (
                <div key={team.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 800, flexShrink: 0 }}>
                    {i + 1}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{team.name} {isWinner ? '🏆' : ''}</span>
                      <span style={{ fontWeight: 800, fontSize: 18, color }}>{total}</span>
                    </div>
                    {game.game_type === 'cricket' && (
                      <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', marginBottom: 4 }}>
                        {team.wickets ?? 0} wickets · {team.overs ?? 0} overs
                      </div>
                    )}
                    <div style={{ height: 6, borderRadius: 4, background: 'hsl(var(--muted))', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${Math.round(total / maxT * 100)}%`, background: color, borderRadius: 4 }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <Card>
        <div style={{ padding: '18px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>📋 {t('matchSummary')}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>Game Type</span>
              <span style={{ fontWeight: 600 }}>{gameEmoji(game.game_type)} {GAME_TYPES.find(g => g.value === game.game_type)?.label ?? game.game_type}</span>
            </div>
            {game.venue && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'hsl(var(--muted-foreground))' }}>Venue</span><span style={{ fontWeight: 600 }}>{game.venue}</span></div>}
            {game.festival_date && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'hsl(var(--muted-foreground))' }}>Date</span><span style={{ fontWeight: 600 }}>{new Date(game.festival_date).toLocaleDateString('en-IN')}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'hsl(var(--muted-foreground))' }}>Total Events</span><span style={{ fontWeight: 600 }}>{scores.length}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'hsl(var(--muted-foreground))' }}>Players</span><span style={{ fontWeight: 600 }}>{members.length}</span></div>
          </div>
        </div>
      </Card>
    </div>
  );
};

// ─── MatchRulesTab ─────────────────────────────────────────────────────────────

const MatchRulesTab: React.FC<{
  game: GameRow;
  canManageRules: boolean;
  isSuperAdmin: boolean;
  qc: ReturnType<typeof useQueryClient>;
}> = ({ game, canManageRules, isSuperAdmin, qc }) => {
  const initialRules = React.useMemo(() => parseVillageRules(game.rules_summary), [game.rules_summary]);
  const [rules, setRules] = React.useState<VillageRulesConfig>(initialRules);
  const [hasChanges, setHasChanges] = React.useState(false);

  React.useEffect(() => {
    setRules(parseVillageRules(game.rules_summary));
    setHasChanges(false);
  }, [game.rules_summary]);

  const updateRule = (updater: (prev: VillageRulesConfig) => VillageRulesConfig) => {
    setRules(prev => {
      const next = updater(prev);
      setHasChanges(true);
      return next;
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const serialized = serializeVillageRules(rules);
      const { error } = await supabase
        .from('games')
        .update({ rules_summary: serialized })
        .eq('id', game.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['games'] });
      setHasChanges(false);
      toast.success('Village rules saved successfully!');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save rules'),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header & Save Bar */}
      <Card style={{ padding: '16px 18px', background: 'hsl(var(--card))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 24 }}>🌾</span>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Village Rules & Customizations</h3>
              <p style={{ margin: 0, fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
                Adjust local festival rules live. Changes apply immediately to scoring & timer logic.
              </p>
            </div>
          </div>
          {canManageRules && (
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !hasChanges}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '9px 18px',
                borderRadius: 10, border: 'none', cursor: hasChanges ? 'pointer' : 'default',
                background: hasChanges ? 'hsl(var(--primary))' : 'hsl(var(--muted))',
                color: hasChanges ? 'hsl(var(--primary-foreground))' : 'hsl(var(--muted-foreground))',
                fontWeight: 800, fontSize: 13, transition: 'all .15s',
              }}
            >
              {saveMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : '💾'} Save Rules {hasChanges ? '(Unsaved)' : ''}
            </button>
          )}
        </div>
      </Card>

      {/* Presets Profile Selector */}
      {canManageRules && (
        <Card style={{ padding: '14px 18px' }}>
          <Field label="Quick Load Rule Preset">
            <select
              style={selectStyle}
              value={rules.preset}
              onChange={e => {
                const selectedKey = e.target.value;
                const presetData = VILLAGE_RULE_PRESETS[selectedKey];
                if (presetData?.config) {
                  updateRule(prev => ({
                    ...prev,
                    ...presetData.config,
                    preset: selectedKey as any,
                  }));
                }
              }}
            >
              {Object.entries(VILLAGE_RULE_PRESETS).map(([key, item]) => (
                <option key={key} value={key}>{item.label} — {item.description}</option>
              ))}
            </select>
          </Field>
        </Card>
      )}

      {/* Cricket Specific Rules */}
      {game.game_type === 'cricket' && (
        <Card style={{ padding: '16px 18px' }}>
          <h4 style={{ margin: '0 0 14px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            🏏 Cricket Village Rules
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <Field label="Balls Per Over">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.cricket?.ballsPerOver ?? 6}
                onChange={e => updateRule(r => ({
                  ...r,
                  cricket: { ...(r.cricket ?? {}), ballsPerOver: Number(e.target.value) }
                }))}
              >
                <option value="4">4 Balls / Over (Mini Box)</option>
                <option value="5">5 Balls / Over (Village Box)</option>
                <option value="6">6 Balls / Over (Standard)</option>
                <option value="8">8 Balls / Over (Traditional)</option>
              </select>
            </Field>

            <Field label="Solo Batting (Last Man Standing)">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.cricket?.lastManStanding ? 'yes' : 'no'}
                onChange={e => updateRule(r => ({
                  ...r,
                  cricket: { ...(r.cricket ?? {}), lastManStanding: e.target.value === 'yes' }
                }))}
              >
                <option value="no">Disabled (Standard - 2 Batters required)</option>
                <option value="yes">Enabled (1 Player can bat alone till all out)</option>
              </select>
            </Field>

            <Field label="Consecutive Wide Rule">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.cricket?.consecutiveWideLimit ?? 0}
                onChange={e => updateRule(r => ({
                  ...r,
                  cricket: {
                    ...(r.cricket ?? {}),
                    consecutiveWideLimit: Number(e.target.value),
                    consecutiveWideAction: Number(e.target.value) > 0 ? 'penalty_point' : 'none'
                  }
                }))}
              >
                <option value="0">Standard (No consecutive limit)</option>
                <option value="2">2 Continuous Wides = 1 Penalty Point</option>
                <option value="3">3 Continuous Wides = 1 Penalty Point</option>
              </select>
            </Field>

            <Field label="Leg Byes">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.cricket?.allowLegByes !== false ? 'yes' : 'no'}
                onChange={e => updateRule(r => ({
                  ...r,
                  cricket: { ...(r.cricket ?? {}), allowLegByes: e.target.value === 'yes' }
                }))}
              >
                <option value="yes">Allowed (Official)</option>
                <option value="no">Bat-Only (No Leg Byes - Gully Rule)</option>
              </select>
            </Field>

            <Field label="Wide Re-Bowl">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.cricket?.wideReball !== false ? 'yes' : 'no'}
                onChange={e => updateRule(r => ({
                  ...r,
                  cricket: { ...(r.cricket ?? {}), wideReball: e.target.value === 'yes' }
                }))}
              >
                <option value="yes">Re-Bowl Wide (Official)</option>
                <option value="no">1 Run, No Re-Bowl (Quick Box)</option>
              </select>
            </Field>
          </div>
        </Card>
      )}

      {/* Kabaddi Specific Rules */}
      {game.game_type === 'kabaddi' && (
        <Card style={{ padding: '16px 18px' }}>
          <h4 style={{ margin: '0 0 14px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            🤼 Kabaddi Village Rules
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <Field label="Players Per Team (Court Strength)">
              <Input
                disabled={!canManageRules}
                type="number"
                min={1}
                max={50}
                placeholder="e.g. 7, 8, 10"
                value={rules.kabaddi?.playersPerTeam ?? ''}
                onChange={e => {
                  const val = Number(e.target.value);
                  updateRule(r => ({
                    ...r,
                    kabaddi: { ...(r.kabaddi ?? {}), playersPerTeam: val > 0 ? val : undefined }
                  }));
                }}
              />
            </Field>

            <Field label="Raid Timer Duration">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.kabaddi?.raidTimerSeconds ?? 30}
                onChange={e => updateRule(r => ({
                  ...r,
                  kabaddi: { ...(r.kabaddi ?? {}), raidTimerSeconds: Number(e.target.value) }
                }))}
              >
                <option value="0">0s / Unlimited (No Timer / Free Raid)</option>
                <option value="15">15 Seconds (Lightning Raid)</option>
                <option value="20">20 Seconds (Village Quick)</option>
                <option value="25">25 Seconds</option>
                <option value="30">30 Seconds (Standard PKL)</option>
                <option value="45">45 Seconds</option>
              </select>
            </Field>

            <Field label="Bonus Point Line">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.kabaddi?.bonusPointEnabled !== false ? 'yes' : 'no'}
                onChange={e => updateRule(r => ({
                  ...r,
                  kabaddi: { ...(r.kabaddi ?? {}), bonusPointEnabled: e.target.value === 'yes' }
                }))}
              >
                <option value="yes">Enabled (Bonus line active)</option>
                <option value="no">Disabled (Mud Ground - Touches only, No Bonus Point)</option>
              </select>
            </Field>

            <Field label="Super Tackle Threshold">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={rules.kabaddi?.superTackleEnabled === false ? 'disabled' : String(rules.kabaddi?.superTackleDefenders ?? 3)}
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'disabled') {
                    updateRule(r => ({ ...r, kabaddi: { ...(r.kabaddi ?? {}), superTackleEnabled: false } }));
                  } else {
                    updateRule(r => ({ ...r, kabaddi: { ...(r.kabaddi ?? {}), superTackleEnabled: true, superTackleDefenders: Number(val) } }));
                  }
                }}
              >
                <option value="2">2 or fewer defenders</option>
                <option value="3">3 or fewer defenders (Standard)</option>
                <option value="disabled">Disabled (No Super Tackle)</option>
              </select>
            </Field>

            <Field label="Do-or-Die Raid (Empty Raids)">
              <select
                disabled={!canManageRules}
                style={selectStyle}
                value={
                  rules.kabaddi?.doOrDieEnabled === false
                    ? 'disabled'
                    : String(rules.kabaddi?.doOrDieThreshold ?? 2)
                }
                onChange={e => {
                  const val = e.target.value;
                  if (val === 'disabled') {
                    updateRule(r => ({
                      ...r,
                      kabaddi: { ...(r.kabaddi ?? {}), doOrDieEnabled: false }
                    }));
                  } else {
                    updateRule(r => ({
                      ...r,
                      kabaddi: {
                        ...(r.kabaddi ?? {}),
                        doOrDieEnabled: true,
                        doOrDieThreshold: Number(val) as 2 | 3
                      }
                    }));
                  }
                }}
              >
                <option value="2">2 Empty Raids → 3rd is Do-or-Die (Standard)</option>
                <option value="3">3 Empty Raids → 4th is Do-or-Die (Village Extended)</option>
                <option value="disabled">Disabled (Free Raids, No DOD)</option>
              </select>
            </Field>
          </div>
        </Card>
      )}

      {/* Match Control Permissions Delegation (Visible to Admins / Managers) */}
      {(isSuperAdmin || canManageRules) && (
        <Card style={{ padding: '16px 18px', background: 'hsl(var(--muted) / 0.3)', border: '1px dashed hsl(var(--border))' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'hsl(var(--foreground))', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            🔑 Match Control Permissions Delegation
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: canManageRules ? 'pointer' : 'not-allowed', fontWeight: 600 }}>
              <input
                disabled={!canManageRules}
                type="checkbox"
                checked={rules.delegation?.canAdminEditRules ?? false}
                onChange={e => updateRule(r => ({
                  ...r,
                  delegation: { ...(r.delegation ?? {}), canAdminEditRules: e.target.checked }
                }))}
                style={{ width: 16, height: 16 }}
              />
              Allow Match Admins to Edit Rules Live
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: canManageRules ? 'pointer' : 'not-allowed', fontWeight: 600 }}>
              <input
                disabled={!canManageRules}
                type="checkbox"
                checked={rules.delegation?.canAdminAdjustScoreDirectly ?? false}
                onChange={e => updateRule(r => ({
                  ...r,
                  delegation: { ...(r.delegation ?? {}), canAdminAdjustScoreDirectly: e.target.checked }
                }))}
                style={{ width: 16, height: 16 }}
              />
              Allow Match Admins Direct Score Overrides (+/-)
            </label>
          </div>
        </Card>
      )}

      {/* Ground Notes / Custom rules */}
      <Card style={{ padding: '16px 18px' }}>
        <Field label="Local Ground Notes & Special Rules">
          <Textarea
            disabled={!canManageRules}
            rows={3}
            placeholder="e.g. Mud boundary line touches count as out, trees are dead ball..."
            value={rules.customNotes ?? ''}
            onChange={e => updateRule(r => ({ ...r, customNotes: e.target.value }))}
          />
        </Field>
      </Card>
    </div>
  );
};

export default GamesPage;
