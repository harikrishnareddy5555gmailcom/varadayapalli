// import React from 'react';
// import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
// import { Calendar, Camera, Clock3, Eye, ImagePlus, MessageSquareText, Pause, Pencil, Play, Plus, Radio, Shield, Square, Trash2, Trophy, Users } from 'lucide-react';
// import {
//   AlertDialog,
//   AlertDialogAction,
//   AlertDialogCancel,
//   AlertDialogContent,
//   AlertDialogDescription,
//   AlertDialogFooter,
//   AlertDialogHeader,
//   AlertDialogTitle,
// } from '@/components/ui/alert-dialog';
// import { Badge } from '@/components/ui/badge';
// import { Button } from '@/components/ui/button';
// import { Card, CardContent } from '@/components/ui/card';
// import { Input } from '@/components/ui/input';
// import { Label } from '@/components/ui/label';
// import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
// import { Textarea } from '@/components/ui/textarea';
// import { useAuth } from '@/contexts/AuthContext';
// import { useVillage } from '@/contexts/VillageContext';
// import { formatIndiaDate, formatIndiaDateTime, formatIndiaTime } from '@/lib/dateTime';
// import { cn } from '@/lib/utils';
// import { uploadFile } from '@/services/storageService';
// import { supabase } from '@/services/supabaseService';
// import { toast } from 'sonner';

// type GameRow = {
//   id: string;
//   title: string;
//   description: string | null;
//   festival_date: string | null;
//   venue: string | null;
//   game_type: string;
//   scoring_mode: string;
//   target_score: number | null;
//   match_duration_minutes: number | null;
//   overs_limit: number | null;
//   max_players_per_team?: number | null;
//   rules_summary: string | null;
//   status: 'planned' | 'ongoing' | 'completed';
//   winner_team_id: string | null;
// };

// type TeamRow = {
//   id: string;
//   game_id: string;
//   name: string;
//   captain_name: string | null;
//   color_tag: string | null;
//   score_adjustment: number;
//   wickets: number;
//   overs: number;
//   is_winner: boolean;
// };

// type MemberRow = {
//   id: string;
//   game_id: string;
//   team_id: string;
//   member_name: string;
//   role: string;
//   jersey_number: string | null;
//   is_playing?: boolean;
// };

// type SubstitutionRow = {
//   id: string;
//   game_id: string;
//   team_id: string;
//   player_out_name: string;
//   player_in_name: string;
//   note: string | null;
//   created_at: string;
// };

// type ScoreRow = {
//   id: string;
//   game_id: string;
//   team_id: string | null;
//   points: number;
//   description: string | null;
//   score_type: string;
//   over_marker: string | null;
//   timestamp: string;
// };

// type CommentaryRow = {
//   id: string;
//   game_id: string;
//   team_id: string | null;
//   commentary: string;
//   over_marker: string | null;
//   created_by: string;
//   created_at: string;
// };

// type CricketStateRow = {
//   id: string;
//   game_id: string;
//   batting_team_id: string | null;
//   bowling_team_id: string | null;
//   striker_member_id: string | null;
//   non_striker_member_id: string | null;
//   bowler_member_id: string | null;
//   current_over: number;
//   current_ball_in_over: number;
//   last_wicket_type: string | null;
//   last_out_member_id: string | null;
//   updated_at: string;
// };

// type CricketPlayerStatsRow = {
//   id: string;
//   game_id: string;
//   member_id: string;
//   team_id: string;
//   runs_scored: number;
//   balls_faced: number;
//   fours: number;
//   sixes: number;
//   is_out: boolean;
//   wicket_type: string | null;
//   dismissed_by_member_id: string | null;
//   overs_bowled_balls: number;
//   maidens: number;
//   runs_conceded: number;
//   wickets_taken: number;
//   wides: number;
//   no_balls: number;
//   run_outs_involved: number;
//   updated_at: string;
// };

// type GameMemoryRow = {
//   id: string;
//   game_id: string;
//   user_id: string;
//   image_url: string | null;
//   description: string | null;
//   created_at: string;
// };

// type PermissionRow = {
//   id: string;
//   game_id: string;
//   user_id: string;
//   can_manage_game: boolean;
//   can_manage_teams: boolean;
//   can_update_scores: boolean;
//   can_add_commentary: boolean;
//   can_upload_memories: boolean;
//   can_control_timer?: boolean;
// };

// type VillageMember = {
//   user_id: string;
//   full_name: string | null;
// };

// type TimerRow = {
//   id: string;
//   game_id: string;
//   start_time: string | null;
//   end_time: string | null;
//   duration: string | null;
//   is_active: boolean;
//   paused_elapsed_seconds?: number | null;
//   timer_mode?: 'countdown' | 'running' | null;
// };

// const blankGame = {
//   title: '',
//   description: '',
//   festival_date: '',
//   venue: '',
//   game_type: 'custom',
//   scoring_mode: 'points',
//   target_score: '',
//   match_duration_minutes: '',
//   overs_limit: '',
//   max_players_per_team: '',
//   rules_summary: '',
// };

// const toGameForm = (game: GameRow) => ({
//   title: game.title ?? '',
//   description: game.description ?? '',
//   festival_date: game.festival_date ? new Date(game.festival_date).toISOString().slice(0, 10) : '',
//   venue: game.venue ?? '',
//   game_type: game.game_type ?? 'custom',
//   scoring_mode: game.scoring_mode ?? 'points',
//   target_score: game.target_score?.toString() ?? '',
//   match_duration_minutes: game.match_duration_minutes?.toString() ?? '',
//   overs_limit: game.overs_limit?.toString() ?? '',
//   max_players_per_team: game.max_players_per_team?.toString() ?? '',
//   rules_summary: game.rules_summary ?? '',
// });

// const blankTeam = { name: '', captain_name: '', color_tag: '#16a34a' };
// const blankScore = { team_id: '', points: '', score_type: 'points', over_marker: '', description: '' };
// const blankCommentary = { team_id: '', over_marker: '', commentary: '' };
// const blankCricketSetup = {
//   batting_team_id: '',
//   bowling_team_id: '',
//   striker_member_id: '',
//   non_striker_member_id: '',
//   bowler_member_id: '',
//   wicket_type: 'bowled',
//   out_player_id: '',
//   notes: '',
// };
// const emptyPermissionForm = { user_id: '', can_manage_game: false, can_manage_teams: false, can_update_scores: true, can_add_commentary: true, can_upload_memories: false, can_control_timer: false };
// const LIVE_SECOND = 1000;

// const suggestedTeamLimits: Record<string, string> = {
//   kabaddi: '7',
//   cricket: '11',
//   volleyball: '6',
//   tug_of_war: '8',
//   kho_kho: '9',
// };

// const permissionLabels = [
//   { key: 'can_manage_game', label: 'Manage game' },
//   { key: 'can_manage_teams', label: 'Teams' },
//   { key: 'can_update_scores', label: 'Scores' },
//   { key: 'can_control_timer', label: 'Timer' },
//   { key: 'can_add_commentary', label: 'Commentary' },
//   { key: 'can_upload_memories', label: 'Memories' },
// ] as const;

// async function invokeGameMemoryDelete(memoryId: string) {
//   const { data: sessionData } = await supabase.auth.getSession();
//   const token = sessionData?.session?.access_token;
//   const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
//   const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

//   const res = await fetch(`${supabaseUrl}/functions/v1/game-memory-delete`, {
//     method: 'POST',
//     headers: {
//       'Content-Type': 'application/json',
//       apikey: anonKey,
//       Authorization: `Bearer ${token ?? anonKey}`,
//     },
//     body: JSON.stringify({ memoryId }),
//   });

//   const data = await res.json();
//   if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
//   if (data?.error) throw new Error(data.error);
// }

// const GamesPage: React.FC = () => {
//   const { user, role } = useAuth();
//   const { currentVillage } = useVillage();
//   const qc = useQueryClient();
//   const villageId = currentVillage?.id ?? null;
//   const isAdminLevel = role === 'super_admin' || role === 'admin';

//   const [showCreateGame, setShowCreateGame] = React.useState(false);
//   const [selectedGameId, setSelectedGameId] = React.useState<string | null>(null);
//   const [editingGameId, setEditingGameId] = React.useState<string | null>(null);
//   const [deleteGameId, setDeleteGameId] = React.useState<string | null>(null);
//   const [statusFilter, setStatusFilter] = React.useState<'all' | 'ongoing' | 'planned' | 'completed'>('ongoing');
//   const [gameForm, setGameForm] = React.useState(blankGame);
//   const [teamForm, setTeamForm] = React.useState(blankTeam);
//   const [editingTeamId, setEditingTeamId] = React.useState<string | null>(null);
//   const [scoreForm, setScoreForm] = React.useState(blankScore);
//   const [commentaryForm, setCommentaryForm] = React.useState(blankCommentary);
//   const [permissionForm, setPermissionForm] = React.useState(emptyPermissionForm);
//   const [permissionSearch, setPermissionSearch] = React.useState('');
//   const [memberDrafts, setMemberDrafts] = React.useState<Record<string, { member_name: string; role: string; jersey_number: string }>>({});
//   const [memberEditDrafts, setMemberEditDrafts] = React.useState<Record<string, { member_name: string; role: string; jersey_number: string }>>({});
//   const [editingMemberId, setEditingMemberId] = React.useState<string | null>(null);
//   const [replacementDrafts, setReplacementDrafts] = React.useState<Record<string, { player_in_name: string; note: string }>>({});
//   const [cricketSetup, setCricketSetup] = React.useState(blankCricketSetup);
//   const [overDrafts, setOverDrafts] = React.useState<Record<string, string>>({});
//   const [memoryDescription, setMemoryDescription] = React.useState('');
//   const [memoryFile, setMemoryFile] = React.useState<File | null>(null);
//   const [now, setNow] = React.useState(() => Date.now());

//   const gamesQuery = useQuery({
//     queryKey: ['games', villageId],
//     enabled: !!villageId,
//     queryFn: async () => {
//       const { data, error } = await supabase
//         .from('games')
//         .select('*')
//         .eq('village_id', villageId)
//         .order('festival_date', { ascending: false, nullsFirst: false })
//         .order('created_at', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as GameRow[];
//     },
//   });

//   const games = gamesQuery.data ?? [];
//   React.useEffect(() => {
//     const interval = window.setInterval(() => setNow(Date.now()), LIVE_SECOND);
//     return () => window.clearInterval(interval);
//   }, []);

//   React.useEffect(() => {
//     if (!games.length) {
//       setSelectedGameId(null);
//       return;
//     }
//     setSelectedGameId((current) => (current && games.some((game) => game.id === current) ? current : games[0].id));
//   }, [games]);

//   const selectedGame = games.find((game) => game.id === selectedGameId) ?? null;

//   const gameIds = React.useMemo(() => games.map((game) => game.id), [games]);

//   const allTeamsQuery = useQuery({
//     queryKey: ['game-teams-all', gameIds],
//     enabled: gameIds.length > 0,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_teams').select('*').in('game_id', gameIds).order('created_at', { ascending: true });
//       if (error) throw error;
//       return (data ?? []) as TeamRow[];
//     },
//   });

//   const allScoresQuery = useQuery({
//     queryKey: ['game-scores-all', gameIds],
//     enabled: gameIds.length > 0,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('scores').select('*').in('game_id', gameIds).order('timestamp', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as ScoreRow[];
//     },
//   });

//   const timersQuery = useQuery({
//     queryKey: ['game-timers-all', gameIds],
//     enabled: gameIds.length > 0,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_timers').select('*').in('game_id', gameIds);
//       if (error) throw error;
//       return (data ?? []) as TimerRow[];
//     },
//   });

//   const teamsQuery = useQuery({
//     queryKey: ['game-teams', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_teams').select('*').eq('game_id', selectedGameId).order('created_at', { ascending: true });
//       if (error) throw error;
//       return (data ?? []) as TeamRow[];
//     },
//   });

//   const membersQuery = useQuery({
//     queryKey: ['game-team-members', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_team_members').select('*').eq('game_id', selectedGameId).order('created_at', { ascending: true });
//       if (error) throw error;
//       return (data ?? []) as MemberRow[];
//     },
//   });

//   const scoresQuery = useQuery({
//     queryKey: ['game-scores', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('scores').select('*').eq('game_id', selectedGameId).order('timestamp', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as ScoreRow[];
//     },
//   });

//   const commentaryQuery = useQuery({
//     queryKey: ['game-commentary', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_commentary').select('*').eq('game_id', selectedGameId).order('created_at', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as CommentaryRow[];
//     },
//   });

//   const substitutionsQuery = useQuery({
//     queryKey: ['game-substitutions', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_substitutions').select('*').eq('game_id', selectedGameId).order('created_at', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as SubstitutionRow[];
//     },
//   });

//   const permissionsQuery = useQuery({
//     queryKey: ['game-permissions', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_permissions').select('*').eq('game_id', selectedGameId);
//       if (error) throw error;
//       return (data ?? []) as PermissionRow[];
//     },
//   });

//   const memoriesQuery = useQuery({
//     queryKey: ['game-memories', selectedGameId],
//     enabled: !!selectedGameId,
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_memories').select('*').eq('game_id', selectedGameId).order('created_at', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as GameMemoryRow[];
//     },
//   });

//   const cricketStateQuery = useQuery({
//     queryKey: ['game-cricket-state', selectedGameId],
//     enabled: !!selectedGameId && selectedGame?.game_type === 'cricket',
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_cricket_states').select('*').eq('game_id', selectedGameId).maybeSingle();
//       if (error) throw error;
//       return (data ?? null) as CricketStateRow | null;
//     },
//   });

//   const cricketStatsQuery = useQuery({
//     queryKey: ['game-cricket-player-stats', selectedGameId],
//     enabled: !!selectedGameId && selectedGame?.game_type === 'cricket',
//     queryFn: async () => {
//       const { data, error } = await supabase.from('game_cricket_player_stats').select('*').eq('game_id', selectedGameId);
//       if (error) throw error;
//       return (data ?? []) as CricketPlayerStatsRow[];
//     },
//   });

//   const villageMembersQuery = useQuery({
//     queryKey: ['game-village-members', villageId],
//     enabled: !!villageId,
//     queryFn: async () => {
//       const { data, error } = await supabase
//         .from('profiles')
//         .select('user_id, full_name')
//         .eq('village_id', villageId)
//         .eq('status', 'active')
//         .order('full_name', { ascending: true });
//       if (error) throw error;
//       return (data ?? []) as VillageMember[];
//     },
//   });

//   const teams = teamsQuery.data ?? [];
//   const allTeams = allTeamsQuery.data ?? [];
//   const members = membersQuery.data ?? [];
//   const scores = scoresQuery.data ?? [];
//   const allScores = allScoresQuery.data ?? [];
//   const commentary = commentaryQuery.data ?? [];
//   const substitutions = substitutionsQuery.data ?? [];
//   const permissions = permissionsQuery.data ?? [];
//   const memories = memoriesQuery.data ?? [];
//   const cricketState = cricketStateQuery.data ?? null;
//   const cricketPlayerStats = cricketStatsQuery.data ?? [];
//   const villageMembers = villageMembersQuery.data ?? [];
//   const timers = timersQuery.data ?? [];

//   const myPermission = permissions.find((permission) => permission.user_id === user?.id);
//   const canManageGame = isAdminLevel || !!myPermission?.can_manage_game;
//   const canManageTeams = canManageGame || !!myPermission?.can_manage_teams;
//   const canUpdateScores = canManageGame || !!myPermission?.can_update_scores;
//   const canAddCommentary = canManageGame || !!myPermission?.can_add_commentary;
//   const canUploadMemories = canManageGame || !!myPermission?.can_upload_memories;
//   const canControlTimer = canManageGame || !!myPermission?.can_control_timer || canUpdateScores;
//   const canAssignPermissions = isAdminLevel;

//   const selectedTimer = timers.find((timer) => timer.game_id === selectedGameId) ?? null;

//   const getTeamName = (teamId: string | null) => teams.find((team) => team.id === teamId)?.name ?? 'Match update';
//   const getTeamMembers = (teamId: string) => members.filter((member) => member.team_id === teamId);
//   const getPlayingMembers = (teamId: string) => members.filter((member) => member.team_id === teamId && member.is_playing !== false);
//   const getOppositeTeams = (teamId: string) => teams.filter((team) => team.id !== teamId).map((team) => team.name).join(' / ') || 'Opponent not set';
//   const getMemberName = (memberId: string | null) => members.find((member) => member.id === memberId)?.member_name ?? 'Not set';
//   const getCricketStats = (memberId: string | null) => cricketPlayerStats.find((entry) => entry.member_id === memberId) ?? null;
//   const getTeamTotal = (teamId: string) =>
//     (teams.find((team) => team.id === teamId)?.score_adjustment ?? 0) +
//     scores.filter((score) => score.team_id === teamId).reduce((sum, score) => sum + Number(score.points || 0), 0);
//   const currentOverBallLabel = cricketState ? `${cricketState.current_over}.${cricketState.current_ball_in_over}` : '0.0';

//   const getTimerSeconds = React.useCallback((game: GameRow, timer: TimerRow | null) => {
//     if (!timer) return game.match_duration_minutes ? game.match_duration_minutes * 60 : null;
//     const baseElapsed = timer.paused_elapsed_seconds ?? 0;
//     const liveElapsed = timer.is_active && timer.start_time ? Math.max(0, Math.floor((now - new Date(timer.start_time).getTime()) / 1000)) : 0;
//     const totalElapsed = baseElapsed + liveElapsed;
//     const mode = timer.timer_mode ?? (game.match_duration_minutes ? 'countdown' : 'running');
//     if (mode === 'running') return totalElapsed;
//     const totalDuration = game.match_duration_minutes ? game.match_duration_minutes * 60 : 0;
//     return Math.max(0, totalDuration - totalElapsed);
//   }, [now]);

//   const formatSeconds = (seconds: number | null) => {
//     if (seconds === null) return 'No timer';
//     const safe = Math.max(0, seconds);
//     const mins = Math.floor(safe / 60);
//     const secs = safe % 60;
//     return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
//   };

//   const teamsForGame = (gameId: string) => allTeams.filter((team) => team.game_id === gameId);
//   const scoresForGame = (gameId: string) => allScores.filter((score) => score.game_id === gameId);
//   const timerForGame = (gameId: string) => timers.find((timer) => timer.game_id === gameId) ?? null;
//   const filteredGames = games.filter((game) => (statusFilter === 'all' ? true : game.status === statusFilter));

//   const getGameScoreSummary = (gameId: string) => {
//     const gameTeams = teamsForGame(gameId);
//     if (!gameTeams.length) return 'Teams not added';
//     return gameTeams
//       .slice(0, 2)
//       .map((team) => {
//         const total = (team.score_adjustment ?? 0) + scoresForGame(gameId).filter((score) => score.team_id === team.id).reduce((sum, score) => sum + Number(score.points || 0), 0);
//         return `${team.name} ${total}`;
//       })
//       .join('  |  ');
//   };

//   const getStatusBadgeClass = (status: GameRow['status']) => {
//     if (status === 'ongoing') return 'bg-destructive/15 text-destructive border-destructive/20';
//     if (status === 'completed') return 'bg-success/15 text-success border-success/20';
//     return 'bg-muted text-muted-foreground border-border';
//   };

//   const leadingTeamId = selectedGame
//     ? teams.reduce<string | null>((leader, team) => {
//         if (!leader) return team.id;
//         return getTeamTotal(team.id) > getTeamTotal(leader) ? team.id : leader;
//       }, null)
//     : null;

//   const maxPlayersPerTeam = selectedGame?.max_players_per_team ?? null;
//   const teamIsFull = (teamId: string) => (maxPlayersPerTeam ? getTeamMembers(teamId).length >= maxPlayersPerTeam : false);
//   const filteredPermissionMembers = villageMembers.filter((member) => {
//     if (member.user_id === user?.id) return false;
//     const query = permissionSearch.trim().toLowerCase();
//     if (!query) return true;
//     return (member.full_name ?? '').toLowerCase().includes(query) || member.user_id.toLowerCase().includes(query);
//   });
//   const latestWicketEventByTeam = React.useMemo(() => {
//     return teams.reduce<Record<string, ScoreRow | null>>((acc, team) => {
//       acc[team.id] = scores.find((entry) => entry.team_id === team.id && entry.score_type === 'wicket') ?? null;
//       return acc;
//     }, {});
//   }, [scores, teams]);

//   React.useEffect(() => {
//     if (selectedGame?.game_type !== 'cricket') {
//       setCricketSetup(blankCricketSetup);
//       return;
//     }
//     setCricketSetup((current) => ({
//       ...current,
//       batting_team_id: cricketState?.batting_team_id ?? '',
//       bowling_team_id: cricketState?.bowling_team_id ?? '',
//       striker_member_id: cricketState?.striker_member_id ?? '',
//       non_striker_member_id: cricketState?.non_striker_member_id ?? '',
//       bowler_member_id: cricketState?.bowler_member_id ?? '',
//       out_player_id: cricketState?.last_out_member_id ?? current.out_player_id,
//     }));
//   }, [cricketState, selectedGame?.game_type]);

//   const createGame = useMutation({
//     mutationFn: async () => {
//       if (!user?.id || !villageId) throw new Error('Village or user is missing');
//       const { data, error } = await supabase.from('games').insert({
//         village_id: villageId,
//         created_by: user.id,
//         title: gameForm.title.trim(),
//         description: gameForm.description.trim() || null,
//         festival_date: gameForm.festival_date ? new Date(`${gameForm.festival_date}T00:00:00`).toISOString() : null,
//         venue: gameForm.venue.trim() || null,
//         game_type: gameForm.game_type,
//         scoring_mode: gameForm.scoring_mode,
//         target_score: gameForm.target_score ? Number(gameForm.target_score) : null,
//         match_duration_minutes: gameForm.match_duration_minutes ? Number(gameForm.match_duration_minutes) : null,
//         overs_limit: gameForm.overs_limit ? Number(gameForm.overs_limit) : null,
//         max_players_per_team: gameForm.max_players_per_team ? Number(gameForm.max_players_per_team) : null,
//         rules_summary: gameForm.rules_summary.trim() || null,
//       }).select('*').single();
//       if (error) throw error;
//       return data as GameRow;
//     },
//     onSuccess: (game) => {
//       setShowCreateGame(false);
//       setGameForm(blankGame);
//       setSelectedGameId(game.id);
//       qc.invalidateQueries({ queryKey: ['games'] });
//       toast.success('Game created');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to create game'),
//   });

//   const updateGame = useMutation({
//     mutationFn: async () => {
//       if (!editingGameId) throw new Error('Choose a game to edit');
//       const { error } = await supabase.from('games').update({
//         title: gameForm.title.trim(),
//         description: gameForm.description.trim() || null,
//         festival_date: gameForm.festival_date ? new Date(`${gameForm.festival_date}T00:00:00`).toISOString() : null,
//         venue: gameForm.venue.trim() || null,
//         game_type: gameForm.game_type,
//         scoring_mode: gameForm.scoring_mode,
//         target_score: gameForm.target_score ? Number(gameForm.target_score) : null,
//         match_duration_minutes: gameForm.match_duration_minutes ? Number(gameForm.match_duration_minutes) : null,
//         overs_limit: gameForm.overs_limit ? Number(gameForm.overs_limit) : null,
//         max_players_per_team: gameForm.max_players_per_team ? Number(gameForm.max_players_per_team) : null,
//         rules_summary: gameForm.rules_summary.trim() || null,
//       }).eq('id', editingGameId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setShowCreateGame(false);
//       setEditingGameId(null);
//       setGameForm(blankGame);
//       qc.invalidateQueries({ queryKey: ['games'] });
//       toast.success('Game updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update game'),
//   });

//   const createTeam = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       const { error } = await supabase.from('game_teams').insert({
//         game_id: selectedGameId,
//         name: teamForm.name.trim(),
//         captain_name: teamForm.captain_name.trim() || null,
//         color_tag: teamForm.color_tag || null,
//         created_by: user.id,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setTeamForm(blankTeam);
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       toast.success('Team added');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to add team'),
//   });

//   const updateTeam = useMutation({
//     mutationFn: async () => {
//       if (!editingTeamId) throw new Error('Choose a team');
//       const { error } = await supabase.from('game_teams').update({
//         name: teamForm.name.trim(),
//         captain_name: teamForm.captain_name.trim() || null,
//         color_tag: teamForm.color_tag || null,
//       }).eq('id', editingTeamId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setEditingTeamId(null);
//       setTeamForm(blankTeam);
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       toast.success('Team updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update team'),
//   });

//   const deleteTeam = useMutation({
//     mutationFn: async (teamId: string) => {
//       const results = await Promise.all([
//         supabase.from('game_team_members').delete().eq('team_id', teamId),
//         supabase.from('scores').delete().eq('team_id', teamId),
//         supabase.from('game_commentary').delete().eq('team_id', teamId),
//         supabase.from('game_substitutions').delete().eq('team_id', teamId),
//       ]);
//       const childError = results.find((result) => result.error)?.error;
//       if (childError) throw childError;
//       const { error } = await supabase.from('game_teams').delete().eq('id', teamId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-scores', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-commentary', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-substitutions', selectedGameId] });
//       toast.success('Team deleted');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to delete team'),
//   });

//   const addMember = useMutation({
//     mutationFn: async ({ teamId, member }: { teamId: string; member: { member_name: string; role: string; jersey_number: string } }) => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       if (teamIsFull(teamId)) throw new Error('Team has reached the player limit');
//       const { error } = await supabase.from('game_team_members').insert({
//         game_id: selectedGameId,
//         team_id: teamId,
//         member_name: member.member_name.trim(),
//         role: member.role.trim() || 'player',
//         jersey_number: member.jersey_number.trim() || null,
//         created_by: user.id,
//       });
//       if (error) throw error;
//     },
//     onSuccess: (_, variables) => {
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       setMemberDrafts((current) => ({ ...current, [variables.teamId]: { member_name: '', role: 'player', jersey_number: '' } }));
//       toast.success('Member added');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to add member'),
//   });

//   const updateMember = useMutation({
//     mutationFn: async ({ memberId, member }: { memberId: string; member: { member_name: string; role: string; jersey_number: string } }) => {
//       const { error } = await supabase.from('game_team_members').update({
//         member_name: member.member_name.trim(),
//         role: member.role.trim() || 'player',
//         jersey_number: member.jersey_number.trim() || null,
//       }).eq('id', memberId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setEditingMemberId(null);
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       toast.success('Player updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update player'),
//   });

//   const deleteMember = useMutation({
//     mutationFn: async (memberId: string) => {
//       const { error } = await supabase.from('game_team_members').delete().eq('id', memberId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       toast.success('Player removed');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to remove player'),
//   });

//   const substituteMember = useMutation({
//     mutationFn: async ({ member, replacement }: { member: MemberRow; replacement: { player_in_name: string; note: string } }) => {
//       if (!user?.id) throw new Error('Missing user');
//       const trimmedName = replacement.player_in_name.trim();
//       if (!trimmedName) throw new Error('Replacement player name is required');
//       const replacementInsert = await supabase.from('game_team_members').insert({
//         game_id: member.game_id,
//         team_id: member.team_id,
//         member_name: trimmedName,
//         role: member.role,
//         jersey_number: member.jersey_number,
//         created_by: user.id,
//       });
//       if (replacementInsert.error) throw replacementInsert.error;

//       const removeCurrent = await supabase.from('game_team_members').delete().eq('id', member.id);
//       if (removeCurrent.error) throw removeCurrent.error;

//       const substitutionLog = await supabase.from('game_substitutions').insert({
//         game_id: member.game_id,
//         team_id: member.team_id,
//         player_out_name: member.member_name,
//         player_in_name: trimmedName,
//         note: replacement.note.trim() || null,
//         created_by: user.id,
//       });
//       if (substitutionLog.error) throw substitutionLog.error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-substitutions', selectedGameId] });
//       toast.success('Substitution saved');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to substitute player'),
//   });

//   const addScore = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       const { error } = await supabase.from('scores').insert({
//         game_id: selectedGameId,
//         team_id: scoreForm.team_id || null,
//         points: Number(scoreForm.points || 0),
//         description: scoreForm.description.trim() || null,
//         created_by: user.id,
//         score_type: scoreForm.score_type,
//         over_marker: scoreForm.over_marker.trim() || null,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setScoreForm(blankScore);
//       qc.invalidateQueries({ queryKey: ['game-scores', selectedGameId] });
//       toast.success('Score updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to save score'),
//   });

//   const updateTeamOvers = useMutation({
//     mutationFn: async ({ teamId, overs }: { teamId: string; overs: number }) => {
//       const { error } = await supabase
//         .from('game_teams')
//         .update({ overs: Math.max(0, Number(overs.toFixed(1))) })
//         .eq('id', teamId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       toast.success('Overs updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update overs'),
//   });

//   const updatePlayerStatus = useMutation({
//     mutationFn: async ({ memberId, isPlaying }: { memberId: string; isPlaying: boolean }) => {
//       const { error } = await supabase.from('game_team_members').update({ is_playing: isPlaying }).eq('id', memberId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       toast.success('Player status updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update player status'),
//   });

//   const saveCricketSetup = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || selectedGame?.game_type !== 'cricket') throw new Error('Select a cricket game first');
//       if (!cricketSetup.batting_team_id || !cricketSetup.bowling_team_id) throw new Error('Choose batting and bowling teams');
//       const { error } = await supabase.from('game_cricket_states').upsert({
//         game_id: selectedGameId,
//         batting_team_id: cricketSetup.batting_team_id || null,
//         bowling_team_id: cricketSetup.bowling_team_id || null,
//         striker_member_id: cricketSetup.striker_member_id || null,
//         non_striker_member_id: cricketSetup.non_striker_member_id || null,
//         bowler_member_id: cricketSetup.bowler_member_id || null,
//         last_wicket_type: cricketState?.last_wicket_type ?? null,
//         last_out_member_id: cricketState?.last_out_member_id ?? null,
//         current_over: cricketState?.current_over ?? 0,
//         current_ball_in_over: cricketState?.current_ball_in_over ?? 0,
//       }, { onConflict: 'game_id' });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-cricket-state', selectedGameId] });
//       toast.success('Cricket setup saved');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to save cricket setup'),
//   });

//   const swapBatters = useMutation({
//     mutationFn: async () => {
//       if (!cricketState) throw new Error('Cricket state is missing');
//       const { error } = await supabase
//         .from('game_cricket_states')
//         .update({
//           striker_member_id: cricketState.non_striker_member_id,
//           non_striker_member_id: cricketState.striker_member_id,
//         })
//         .eq('id', cricketState.id);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-cricket-state', selectedGameId] });
//       toast.success('Batters swapped');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to swap batters'),
//   });

//   const recordCricketBall = useMutation({
//     mutationFn: async ({
//       runs,
//       extraType,
//       wicketType,
//       outPlayerId,
//       notes,
//     }: {
//       runs: number;
//       extraType?: 'wide' | 'no_ball' | null;
//       wicketType?: string | null;
//       outPlayerId?: string | null;
//       notes?: string;
//     }) => {
//       if (!selectedGameId || !user?.id || selectedGame?.game_type !== 'cricket') throw new Error('Select a cricket game first');
//       if (!cricketState?.batting_team_id || !cricketState?.bowling_team_id) throw new Error('Set batting and bowling teams first');

//       const isLegalBall = !extraType;
//       const currentOver = cricketState.current_over ?? 0;
//       const currentBall = cricketState.current_ball_in_over ?? 0;
//       const nextBallCount = isLegalBall ? currentBall + 1 : currentBall;
//       const completedOver = nextBallCount >= 6;
//       const nextOver = completedOver ? currentOver + 1 : currentOver;
//       const nextBall = completedOver ? 0 : nextBallCount;
//       const marker = `${currentOver}.${isLegalBall ? currentBall + 1 : currentBall}`;
//       const battingTeam = teams.find((team) => team.id === cricketState.batting_team_id);
//       const strikerStats = getCricketStats(cricketState.striker_member_id);
//       const bowlerStats = getCricketStats(cricketState.bowler_member_id);
//       const descriptionParts = [
//         notes?.trim(),
//         wicketType ? `Wicket: ${wicketType.replace('_', ' ')}` : null,
//         outPlayerId ? `Out: ${getMemberName(outPlayerId)}` : null,
//         extraType ? `Extra: ${extraType.replace('_', ' ')}` : null,
//       ].filter(Boolean);

//       const scoreInsert = await supabase.from('scores').insert({
//         game_id: selectedGameId,
//         team_id: cricketState.batting_team_id,
//         points: runs,
//         description: descriptionParts.join(' · ') || `${runs} run${runs === 1 ? '' : 's'}`,
//         created_by: user.id,
//         score_type: wicketType ? 'wicket' : extraType ? 'bonus' : 'points',
//         over_marker: marker,
//       });
//       if (scoreInsert.error) throw scoreInsert.error;

//       const statOps: PromiseLike<{ error: { message?: string } | null }>[] = [];

//       if (cricketState.striker_member_id) {
//         statOps.push(
//           supabase.from('game_cricket_player_stats').upsert({
//             game_id: selectedGameId,
//             member_id: cricketState.striker_member_id,
//             team_id: cricketState.batting_team_id,
//             runs_scored: (strikerStats?.runs_scored ?? 0) + (extraType ? 0 : runs),
//             balls_faced: (strikerStats?.balls_faced ?? 0) + (isLegalBall ? 1 : 0),
//             fours: (strikerStats?.fours ?? 0) + (runs === 4 && !extraType ? 1 : 0),
//             sixes: (strikerStats?.sixes ?? 0) + (runs === 6 && !extraType ? 1 : 0),
//             is_out: wicketType ? (outPlayerId ? cricketState.striker_member_id === outPlayerId : true) : (strikerStats?.is_out ?? false),
//             wicket_type: wicketType && (!outPlayerId || cricketState.striker_member_id === outPlayerId) ? wicketType : (strikerStats?.wicket_type ?? null),
//             dismissed_by_member_id: wicketType && wicketType !== 'run_out' ? cricketState.bowler_member_id : (strikerStats?.dismissed_by_member_id ?? null),
//             overs_bowled_balls: strikerStats?.overs_bowled_balls ?? 0,
//             maidens: strikerStats?.maidens ?? 0,
//             runs_conceded: strikerStats?.runs_conceded ?? 0,
//             wickets_taken: strikerStats?.wickets_taken ?? 0,
//             wides: strikerStats?.wides ?? 0,
//             no_balls: strikerStats?.no_balls ?? 0,
//             run_outs_involved: strikerStats?.run_outs_involved ?? 0,
//           }, { onConflict: 'game_id,member_id' }),
//         );
//       }

//       if (cricketState.bowler_member_id) {
//         statOps.push(
//           supabase.from('game_cricket_player_stats').upsert({
//             game_id: selectedGameId,
//             member_id: cricketState.bowler_member_id,
//             team_id: cricketState.bowling_team_id,
//             runs_scored: bowlerStats?.runs_scored ?? 0,
//             balls_faced: bowlerStats?.balls_faced ?? 0,
//             fours: bowlerStats?.fours ?? 0,
//             sixes: bowlerStats?.sixes ?? 0,
//             is_out: bowlerStats?.is_out ?? false,
//             wicket_type: bowlerStats?.wicket_type ?? null,
//             dismissed_by_member_id: bowlerStats?.dismissed_by_member_id ?? null,
//             overs_bowled_balls: (bowlerStats?.overs_bowled_balls ?? 0) + (isLegalBall ? 1 : 0),
//             maidens: bowlerStats?.maidens ?? 0,
//             runs_conceded: (bowlerStats?.runs_conceded ?? 0) + runs,
//             wickets_taken: (bowlerStats?.wickets_taken ?? 0) + (wicketType && wicketType !== 'run_out' ? 1 : 0),
//             wides: (bowlerStats?.wides ?? 0) + (extraType === 'wide' ? 1 : 0),
//             no_balls: (bowlerStats?.no_balls ?? 0) + (extraType === 'no_ball' ? 1 : 0),
//             run_outs_involved: (bowlerStats?.run_outs_involved ?? 0) + (wicketType === 'run_out' ? 1 : 0),
//           }, { onConflict: 'game_id,member_id' }),
//         );
//       }

//       if (battingTeam) {
//         const updatedTeam = await supabase
//           .from('game_teams')
//           .update({
//             overs: nextOver + nextBall / 10,
//             wickets: (battingTeam.wickets ?? 0) + (wicketType ? 1 : 0),
//           })
//           .eq('id', battingTeam.id);
//         if (updatedTeam.error) throw updatedTeam.error;
//       }

//       let nextStrikerMemberId = cricketState.striker_member_id;
//       let nextNonStrikerMemberId = cricketState.non_striker_member_id;

//       if (wicketType && outPlayerId) {
//         if (outPlayerId === cricketState.striker_member_id) nextStrikerMemberId = null;
//         if (outPlayerId === cricketState.non_striker_member_id) nextNonStrikerMemberId = null;
//       } else {
//         if (runs % 2 === 1) {
//           nextStrikerMemberId = cricketState.non_striker_member_id;
//           nextNonStrikerMemberId = cricketState.striker_member_id;
//         }
//         if (completedOver) {
//           const swapHold = nextStrikerMemberId;
//           nextStrikerMemberId = nextNonStrikerMemberId;
//           nextNonStrikerMemberId = swapHold;
//         }
//       }

//       const stateUpdate = await supabase
//         .from('game_cricket_states')
//         .update({
//           current_over: nextOver,
//           current_ball_in_over: nextBall,
//           last_wicket_type: wicketType ?? cricketState.last_wicket_type,
//           last_out_member_id: outPlayerId ?? cricketState.last_out_member_id,
//           striker_member_id: nextStrikerMemberId,
//           non_striker_member_id: nextNonStrikerMemberId,
//         })
//         .eq('id', cricketState.id);
//       if (stateUpdate.error) throw stateUpdate.error;

//       if (wicketType && outPlayerId) {
//         const memberOutUpdate = await supabase.from('game_team_members').update({ is_playing: false }).eq('id', outPlayerId);
//         if (memberOutUpdate.error) throw memberOutUpdate.error;
//       }

//       const statResults = await Promise.all(statOps);
//       const statError = statResults.find((result) => result.error)?.error;
//       if (statError) throw statError;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-scores', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-scores-all'] });
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       qc.invalidateQueries({ queryKey: ['game-cricket-state', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-cricket-player-stats', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-team-members', selectedGameId] });
//       setCricketSetup((current) => ({ ...current, wicket_type: 'bowled', out_player_id: '', notes: '' }));
//       toast.success('Ball recorded');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to record ball'),
//   });

//   const quickScore = useMutation({
//     mutationFn: async ({ team, points, scoreType, description, wicketDelta = 0 }: { team: TeamRow; points: number; scoreType: string; description: string; wicketDelta?: number }) => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       const updates: { wickets?: number } = {};
//       if (wicketDelta !== 0) {
//         updates.wickets = Math.max(0, (team.wickets ?? 0) + wicketDelta);
//       }

//       if (Object.keys(updates).length > 0) {
//         const teamUpdate = await supabase.from('game_teams').update(updates).eq('id', team.id);
//         if (teamUpdate.error) throw teamUpdate.error;
//       }

//       const scoreInsert = await supabase.from('scores').insert({
//         game_id: selectedGameId,
//         team_id: team.id,
//         points,
//         description,
//         created_by: user.id,
//         score_type: scoreType,
//       });
//       if (scoreInsert.error) throw scoreInsert.error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       qc.invalidateQueries({ queryKey: ['game-scores', selectedGameId] });
//       qc.invalidateQueries({ queryKey: ['game-scores-all'] });
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update score'),
//   });

//   const addMemory = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       if (!memoryFile) throw new Error('Choose a memory photo first');
//       const uploadedUrl = await uploadFile(memoryFile);
//       const { error } = await supabase.from('game_memories').insert({
//         game_id: selectedGameId,
//         user_id: user.id,
//         image_url: uploadedUrl,
//         description: memoryDescription.trim() || null,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setMemoryDescription('');
//       setMemoryFile(null);
//       qc.invalidateQueries({ queryKey: ['game-memories', selectedGameId] });
//       toast.success('Memory uploaded');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to upload memory'),
//   });

//   const deleteMemory = useMutation({
//     mutationFn: async (memoryId: string) => {
//       await invokeGameMemoryDelete(memoryId);
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-memories', selectedGameId] });
//       toast.success('Memory deleted from Cloudinary and database');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to delete memory'),
//   });

//   const addCommentary = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || !user?.id) throw new Error('Select a game first');
//       const { error } = await supabase.from('game_commentary').insert({
//         game_id: selectedGameId,
//         team_id: commentaryForm.team_id || null,
//         commentary: commentaryForm.commentary.trim(),
//         over_marker: commentaryForm.over_marker.trim() || null,
//         created_by: user.id,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setCommentaryForm(blankCommentary);
//       qc.invalidateQueries({ queryKey: ['game-commentary', selectedGameId] });
//       toast.success('Commentary posted');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to post commentary'),
//   });

//   const updateStatus = useMutation({
//     mutationFn: async ({ gameId, status }: { gameId: string; status: GameRow['status'] }) => {
//       const { error } = await supabase.from('games').update({ status }).eq('id', gameId);
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['games'] });
//       toast.success('Game updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update game'),
//   });

//   const markWinner = useMutation({
//     mutationFn: async (teamId: string) => {
//       if (!selectedGameId) throw new Error('Select a game first');
//       const [gameResult, ...teamResults] = await Promise.all([
//         supabase.from('games').update({ winner_team_id: teamId, status: 'completed' }).eq('id', selectedGameId),
//         ...teams.map((team) => supabase.from('game_teams').update({ is_winner: team.id === teamId }).eq('id', team.id)),
//       ]);
//       if (gameResult.error) throw gameResult.error;
//       const teamError = teamResults.find((result) => result.error)?.error;
//       if (teamError) throw teamError;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['games'] });
//       qc.invalidateQueries({ queryKey: ['game-teams', selectedGameId] });
//       toast.success('Winner saved');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to save winner'),
//   });

//   const savePermission = useMutation({
//     mutationFn: async () => {
//       if (!selectedGameId || !user?.id || !permissionForm.user_id) throw new Error('Choose a user first');
//       const { error } = await supabase.from('game_permissions').upsert({
//         game_id: selectedGameId,
//         user_id: permissionForm.user_id,
//         granted_by: user.id,
//         can_manage_game: permissionForm.can_manage_game,
//         can_manage_teams: permissionForm.can_manage_teams,
//         can_update_scores: permissionForm.can_update_scores,
//         can_control_timer: permissionForm.can_control_timer,
//         can_add_commentary: permissionForm.can_add_commentary,
//         can_upload_memories: permissionForm.can_upload_memories,
//       }, { onConflict: 'game_id,user_id' });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setPermissionForm(emptyPermissionForm);
//       qc.invalidateQueries({ queryKey: ['game-permissions', selectedGameId] });
//       toast.success('Permission updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to save permission'),
//   });

//   React.useEffect(() => {
//     if (!villageId) return undefined;

//     const channel = supabase
//       .channel(`games-live-${villageId}`)
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, () => qc.invalidateQueries({ queryKey: ['games'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_teams' }, () => {
//         qc.invalidateQueries({ queryKey: ['game-teams'] });
//         qc.invalidateQueries({ queryKey: ['game-teams-all'] });
//       })
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'scores' }, () => {
//         qc.invalidateQueries({ queryKey: ['game-scores'] });
//         qc.invalidateQueries({ queryKey: ['game-scores-all'] });
//       })
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_commentary' }, () => qc.invalidateQueries({ queryKey: ['game-commentary'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_memories' }, () => qc.invalidateQueries({ queryKey: ['game-memories'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_cricket_states' }, () => qc.invalidateQueries({ queryKey: ['game-cricket-state'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_cricket_player_stats' }, () => qc.invalidateQueries({ queryKey: ['game-cricket-player-stats'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_team_members' }, () => qc.invalidateQueries({ queryKey: ['game-team-members'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_substitutions' }, () => qc.invalidateQueries({ queryKey: ['game-substitutions'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_permissions' }, () => qc.invalidateQueries({ queryKey: ['game-permissions'] }))
//       .on('postgres_changes', { event: '*', schema: 'public', table: 'game_timers' }, () => qc.invalidateQueries({ queryKey: ['game-timers-all'] }))
//       .subscribe();

//     return () => {
//       supabase.removeChannel(channel);
//     };
//   }, [qc, villageId]);

//   const upsertTimer = useMutation({
//     mutationFn: async (action: 'start' | 'pause' | 'reset') => {
//       if (!selectedGameId) throw new Error('Select a game first');

//       const currentTimer = timers.find((timer) => timer.game_id === selectedGameId) ?? null;
//       const elapsed = currentTimer?.paused_elapsed_seconds ?? 0;
//       const liveElapsed = currentTimer?.is_active && currentTimer.start_time
//         ? Math.max(0, Math.floor((Date.now() - new Date(currentTimer.start_time).getTime()) / 1000))
//         : 0;

//       if (action === 'reset') {
//         if (!currentTimer) return;
//         const { error } = await supabase
//           .from('game_timers')
//           .update({ is_active: false, start_time: null, end_time: null, paused_elapsed_seconds: 0, timer_mode: selectedGame?.match_duration_minutes ? 'countdown' : 'running' })
//           .eq('id', currentTimer.id);
//         if (error) throw error;
//         return;
//       }

//       if (action === 'pause' && currentTimer) {
//         const { error } = await supabase
//           .from('game_timers')
//           .update({ is_active: false, end_time: new Date().toISOString(), paused_elapsed_seconds: elapsed + liveElapsed })
//           .eq('id', currentTimer.id);
//         if (error) throw error;
//         return;
//       }

//       if (currentTimer) {
//         const { error } = await supabase
//           .from('game_timers')
//           .update({
//             is_active: true,
//             start_time: new Date().toISOString(),
//             end_time: null,
//             timer_mode: currentTimer.timer_mode ?? (selectedGame?.match_duration_minutes ? 'countdown' : 'running'),
//           })
//           .eq('id', currentTimer.id);
//         if (error) throw error;
//         return;
//       }

//       const { error } = await supabase.from('game_timers').insert({
//         game_id: selectedGameId,
//         start_time: new Date().toISOString(),
//         is_active: true,
//         paused_elapsed_seconds: 0,
//         timer_mode: selectedGame?.match_duration_minutes ? 'countdown' : 'running',
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ['game-timers-all'] });
//       toast.success('Timer updated');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to update timer'),
//   });

//   const deleteGame = useMutation({
//     mutationFn: async (gameId: string) => {
//       const { data: gameMemories, error: memoriesError } = await supabase
//         .from('game_memories')
//         .select('id')
//         .eq('game_id', gameId);

//       if (memoriesError) throw memoriesError;

//       for (const memory of gameMemories ?? []) {
//         await invokeGameMemoryDelete(memory.id);
//       }

//       const childDeletes = await Promise.all([
//         supabase.from('game_team_members').delete().eq('game_id', gameId),
//         supabase.from('game_substitutions').delete().eq('game_id', gameId),
//         supabase.from('game_cricket_player_stats').delete().eq('game_id', gameId),
//         supabase.from('game_cricket_states').delete().eq('game_id', gameId),
//         supabase.from('scores').delete().eq('game_id', gameId),
//         supabase.from('game_commentary').delete().eq('game_id', gameId),
//         supabase.from('game_permissions').delete().eq('game_id', gameId),
//         supabase.from('game_timers').delete().eq('game_id', gameId),
//         supabase.from('game_teams').delete().eq('game_id', gameId),
//       ]);

//       const childError = childDeletes.find((result) => result.error)?.error;
//       if (childError) throw childError;

//       const { error } = await supabase.from('games').delete().eq('id', gameId);
//       if (error) throw error;
//     },
//     onSuccess: (_, gameId) => {
//       setDeleteGameId(null);
//       if (selectedGameId === gameId) {
//         const fallbackGame = filteredGames.find((game) => game.id !== gameId) ?? games.find((game) => game.id !== gameId) ?? null;
//         setSelectedGameId(fallbackGame?.id ?? null);
//       }
//       qc.invalidateQueries({ queryKey: ['games'] });
//       qc.invalidateQueries({ queryKey: ['game-teams'] });
//       qc.invalidateQueries({ queryKey: ['game-team-members'] });
//       qc.invalidateQueries({ queryKey: ['game-substitutions'] });
//       qc.invalidateQueries({ queryKey: ['game-cricket-player-stats'] });
//       qc.invalidateQueries({ queryKey: ['game-cricket-state'] });
//       qc.invalidateQueries({ queryKey: ['game-scores'] });
//       qc.invalidateQueries({ queryKey: ['game-commentary'] });
//       qc.invalidateQueries({ queryKey: ['game-memories'] });
//       qc.invalidateQueries({ queryKey: ['game-permissions'] });
//       qc.invalidateQueries({ queryKey: ['game-timers-all'] });
//       toast.success('Game deleted');
//     },
//     onError: (error) => toast.error(error instanceof Error ? error.message : 'Failed to delete game'),
//   });

//   if (!currentVillage) {
//     return <div className="p-6 text-sm text-muted-foreground">Select a village first.</div>;
//   }

//   return (
//     <div className="mx-auto max-w-7xl px-4 py-6">
//       <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
//         <div className="flex items-start gap-3">
//           <div className="flex h-12 w-12 items-center justify-center rounded-3xl bg-gradient-to-br from-warning/25 via-warning/15 to-primary/15 shadow-sm">
//             <Trophy size={22} className="text-warning" />
//           </div>
//           <div>
//             <h1 className="text-2xl font-bold text-foreground">Village Festival Games</h1>
//             <p className="text-sm text-muted-foreground">Sports control room for festival matches, live scores, commentary, timers, and village viewing.</p>
//           </div>
//         </div>
//         {isAdminLevel && (
//           <Button className="btn-primary-gradient" onClick={() => {
//             if (showCreateGame && !editingGameId) {
//               setShowCreateGame(false);
//               setGameForm(blankGame);
//               return;
//             }
//             setEditingGameId(null);
//             setGameForm(blankGame);
//             setShowCreateGame(true);
//           }}>
//             <Plus size={14} className="mr-1.5" />
//             {showCreateGame && !editingGameId ? 'Close Form' : 'Create Game'}
//           </Button>
//         )}
//       </div>

//       <div className="mb-6 grid gap-4 md:grid-cols-4">
//         <div className="rounded-3xl border bg-card p-4">
//           <p className="text-xs uppercase tracking-wide text-muted-foreground">Live Games</p>
//           <p className="mt-2 text-2xl font-semibold">{games.filter((game) => game.status === 'ongoing').length}</p>
//         </div>
//         <div className="rounded-3xl border bg-card p-4">
//           <p className="text-xs uppercase tracking-wide text-muted-foreground">Upcoming</p>
//           <p className="mt-2 text-2xl font-semibold">{games.filter((game) => game.status === 'planned').length}</p>
//         </div>
//         <div className="rounded-3xl border bg-card p-4">
//           <p className="text-xs uppercase tracking-wide text-muted-foreground">Completed</p>
//           <p className="mt-2 text-2xl font-semibold">{games.filter((game) => game.status === 'completed').length}</p>
//         </div>
//         <div className="rounded-3xl border bg-card p-4">
//           <p className="text-xs uppercase tracking-wide text-muted-foreground">Festival Coverage</p>
//           <p className="mt-2 text-sm text-muted-foreground">Multiple matches can run in parallel with live viewing from home.</p>
//         </div>
//       </div>

//       <div className="mb-6 flex flex-wrap gap-2">
//         {[
//           { value: 'ongoing', label: 'Live Games' },
//           { value: 'planned', label: 'Upcoming Games' },
//           { value: 'completed', label: 'Completed Games' },
//           { value: 'all', label: 'All Games' },
//         ].map((filter) => (
//           <button
//             key={filter.value}
//             type="button"
//             onClick={() => setStatusFilter(filter.value as 'all' | 'ongoing' | 'planned' | 'completed')}
//             className={cn(
//               'rounded-full border px-4 py-2 text-sm transition-colors',
//               statusFilter === filter.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground',
//             )}
//           >
//             {filter.label}
//           </button>
//         ))}
//       </div>

//       {showCreateGame && isAdminLevel && (
//         <div className="mb-6 rounded-3xl border bg-card p-5">
//           <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
//             <div><Label>Game title</Label><Input className="mt-1.5" value={gameForm.title} onChange={(event) => setGameForm((current) => ({ ...current, title: event.target.value }))} /></div>
//             <div><Label>Festival date</Label><Input className="mt-1.5" type="date" value={gameForm.festival_date} onChange={(event) => setGameForm((current) => ({ ...current, festival_date: event.target.value }))} /></div>
//             <div><Label>Game type</Label><select className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm" value={gameForm.game_type} onChange={(event) => setGameForm((current) => ({ ...current, game_type: event.target.value, max_players_per_team: current.max_players_per_team || suggestedTeamLimits[event.target.value] || '' }))}><option value="kabaddi">Kabaddi</option><option value="cricket">Cricket</option><option value="volleyball">Volleyball</option><option value="tug_of_war">Tug of War</option><option value="running">Running</option><option value="custom">Custom</option></select></div>
//             <div><Label>Scoring mode</Label><select className="mt-1.5 h-10 w-full rounded-md border bg-background px-3 text-sm" value={gameForm.scoring_mode} onChange={(event) => setGameForm((current) => ({ ...current, scoring_mode: event.target.value }))}><option value="points">Target points</option><option value="time">Timed match</option><option value="overs">Overs based</option></select></div>
//             <div><Label>Target score</Label><Input className="mt-1.5" type="number" value={gameForm.target_score} onChange={(event) => setGameForm((current) => ({ ...current, target_score: event.target.value }))} /></div>
//             <div><Label>Duration in minutes</Label><Input className="mt-1.5" type="number" value={gameForm.match_duration_minutes} onChange={(event) => setGameForm((current) => ({ ...current, match_duration_minutes: event.target.value }))} /></div>
//             <div><Label>Overs limit</Label><Input className="mt-1.5" type="number" value={gameForm.overs_limit} onChange={(event) => setGameForm((current) => ({ ...current, overs_limit: event.target.value }))} /></div>
//             <div><Label>Max players / team</Label><Input className="mt-1.5" type="number" value={gameForm.max_players_per_team} onChange={(event) => setGameForm((current) => ({ ...current, max_players_per_team: event.target.value }))} /></div>
//             <div><Label>Venue</Label><Input className="mt-1.5" value={gameForm.venue} onChange={(event) => setGameForm((current) => ({ ...current, venue: event.target.value }))} /></div>
//           </div>
//           <div className="mt-3"><Label>Description</Label><Textarea className="mt-1.5" rows={2} value={gameForm.description} onChange={(event) => setGameForm((current) => ({ ...current, description: event.target.value }))} /></div>
//           <div className="mt-3"><Label>Rules and notes</Label><Textarea className="mt-1.5" rows={2} value={gameForm.rules_summary} onChange={(event) => setGameForm((current) => ({ ...current, rules_summary: event.target.value }))} /></div>
//           <div className="mt-4 flex justify-end gap-2">
//             <Button variant="outline" onClick={() => { setShowCreateGame(false); setEditingGameId(null); setGameForm(blankGame); }}>Cancel</Button>
//             <Button className="btn-primary-gradient" onClick={() => (editingGameId ? updateGame.mutate() : createGame.mutate())} loading={createGame.isPending || updateGame.isPending} loadingText={editingGameId ? 'Saving...' : 'Creating...'} disabled={!gameForm.title.trim()}>{editingGameId ? 'Save Changes' : 'Create Game'}</Button>
//           </div>
//         </div>
//       )}

//       <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
//         <aside className="rounded-3xl border bg-card p-4">
//           <div className="mb-3 flex items-center justify-between">
//             <h2 className="font-semibold">Games Board</h2>
//             <span className="text-xs text-muted-foreground">{filteredGames.length} shown</span>
//           </div>
//           <div className="space-y-3">
//             {gamesQuery.isLoading && <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Loading games...</div>}
//             {!gamesQuery.isLoading && filteredGames.length === 0 && <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No games in this filter yet.</div>}
//             {filteredGames.map((game) => (
//               <button key={game.id} type="button" onClick={() => setSelectedGameId(game.id)} className={cn('w-full rounded-3xl border p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md', selectedGameId === game.id ? 'border-primary bg-primary/5 shadow-sm' : 'border-border bg-background')}>
//                 <div className="mb-3 flex items-start justify-between gap-3">
//                   <div>
//                     <div className="flex items-center gap-2">
//                       {game.status === 'ongoing' && <Radio size={12} className="text-destructive" />}
//                       <p className="font-semibold">{game.title}</p>
//                     </div>
//                     <p className="text-xs text-muted-foreground capitalize">{game.game_type} Â· {game.scoring_mode}</p>
//                   </div>
//                   <Badge variant="outline" className={cn('capitalize', getStatusBadgeClass(game.status))}>{game.status === 'ongoing' ? 'LIVE' : game.status}</Badge>
//                 </div>
//                 <div className="rounded-2xl bg-muted/30 px-3 py-3">
//                   <p className="text-xs font-medium text-foreground leading-relaxed">{getGameScoreSummary(game.id)}</p>
//                 </div>
//                 <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
//                   <span>{game.festival_date ? formatIndiaDate(game.festival_date) : 'No date'}{game.venue ? ` Â· ${game.venue}` : ''}</span>
//                   <span className="font-medium">{formatSeconds(getTimerSeconds(game, timerForGame(game.id)))}</span>
//                 </div>
//                 <div className="mt-2 flex items-center justify-between text-xs">
//                   <span className="text-muted-foreground">{teamsForGame(game.id).map((team) => team.name).join(' vs ') || 'Teams pending'}</span>
//                   <span className="font-medium text-primary">{selectedGameId === game.id ? 'Viewing' : 'View Match'}</span>
//                 </div>
//               </button>
//             ))}
//           </div>
//         </aside>

//         <section className="rounded-3xl border bg-card p-5">
//           {!selectedGame && <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">Select a game to manage it.</div>}
//           {selectedGame && (
//             <>
//               <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
//                 <div>
//                   <div className="flex items-center gap-2"><h2 className="text-2xl font-bold">{selectedGame.title}</h2><Badge variant="outline" className={cn('capitalize', getStatusBadgeClass(selectedGame.status))}>{selectedGame.status === 'ongoing' ? 'LIVE' : selectedGame.status}</Badge></div>
//                   <p className="mt-1 text-sm text-muted-foreground">{selectedGame.description || 'Live village match control room.'}</p>
//                   <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
//                     <span className="rounded-full bg-muted px-2.5 py-1">{selectedGame.festival_date ? formatIndiaDate(selectedGame.festival_date) : 'Date not set'}</span>
//                     {selectedGame.venue && <span className="rounded-full bg-muted px-2.5 py-1">{selectedGame.venue}</span>}
//                     {selectedGame.target_score && <span className="rounded-full bg-muted px-2.5 py-1">Target {selectedGame.target_score}</span>}
//                     {selectedGame.match_duration_minutes && <span className="rounded-full bg-muted px-2.5 py-1">{selectedGame.match_duration_minutes} min</span>}
//                     {selectedGame.overs_limit && <span className="rounded-full bg-muted px-2.5 py-1">{selectedGame.overs_limit} overs</span>}
//                   </div>
//                 </div>
//                 {canManageGame && (
//                   <div className="flex flex-wrap gap-2">
//                     {selectedGame.status === 'planned' && <Button size="sm" className="btn-primary-gradient" onClick={() => updateStatus.mutate({ gameId: selectedGame.id, status: 'ongoing' })} loading={updateStatus.isPending} loadingText="Starting..."><Play size={13} className="mr-1.5" />Start</Button>}
//                     {selectedGame.status !== 'completed' && <Button size="sm" variant="outline" onClick={() => updateStatus.mutate({ gameId: selectedGame.id, status: 'completed' })} loading={updateStatus.isPending} loadingText="Saving...">Complete</Button>}
//                     {isAdminLevel && <Button size="sm" variant="outline" onClick={() => { setEditingGameId(selectedGame.id); setGameForm(toGameForm(selectedGame)); setShowCreateGame(true); }}><Pencil size={13} className="mr-1.5" />Edit</Button>}
//                     {isAdminLevel && <Button size="sm" variant="destructive" onClick={() => setDeleteGameId(selectedGame.id)}><Trash2 size={13} className="mr-1.5" />Delete</Button>}
//                   </div>
//                 )}
//               </div>

//               <div className="mb-5 grid gap-4 md:grid-cols-3">
//                 <div className="rounded-2xl border bg-background p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Teams</p><p className="mt-2 text-2xl font-semibold">{teams.length}</p><p className="mt-1 text-xs text-muted-foreground">Store rosters and manage parallel matches.</p></div>
//                 <div className="rounded-2xl border bg-background p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Score Events</p><p className="mt-2 text-2xl font-semibold">{scores.length}</p><p className="mt-1 text-xs text-muted-foreground">Save runs, raids, wickets, bonuses, and notes.</p></div>
//                 <div className="rounded-2xl border bg-background p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Live Timer</p><p className="mt-2 text-2xl font-semibold">{formatSeconds(getTimerSeconds(selectedGame, selectedTimer))}</p><p className="mt-1 text-xs text-muted-foreground">{selectedTimer?.is_active ? 'Timer is running now' : 'Ready for the next whistle.'}</p></div>
//               </div>

//               {selectedGame.status === 'completed' && selectedGame.winner_team_id && (
//                 <div className="mb-5 rounded-2xl border border-warning/30 bg-warning/10 p-4">
//                   <p className="text-sm font-semibold text-foreground">ðŸ† Winner {getTeamName(selectedGame.winner_team_id)}</p>
//                   <p className="mt-1 text-xs text-muted-foreground">Match completed and result locked for viewers.</p>
//                 </div>
//               )}

//               <div className="mb-5 rounded-2xl border bg-background p-4">
//                 <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
//                   <div>
//                     <p className="text-xs uppercase tracking-wide text-muted-foreground">Match Controls</p>
//                     <p className="mt-1 text-sm text-muted-foreground">Use timer and live status controls while the match is happening on the ground.</p>
//                   </div>
//                   <div className="flex flex-wrap gap-2">
//                     {canControlTimer && (
//                       <>
//                         <Button size="sm" variant="outline" onClick={() => upsertTimer.mutate('start')} loading={upsertTimer.isPending} loadingText="Saving...">
//                           {selectedTimer?.is_active ? <Play size={13} className="mr-1.5" /> : <Clock3 size={13} className="mr-1.5" />}
//                           {selectedTimer ? (selectedTimer.is_active ? 'Restart' : 'Resume') : 'Start Timer'}
//                         </Button>
//                         {selectedTimer && <Button size="sm" variant="outline" onClick={() => upsertTimer.mutate('pause')} loading={upsertTimer.isPending} loadingText="Saving..."><Pause size={13} className="mr-1.5" />Pause</Button>}
//                         {selectedTimer && <Button size="sm" variant="outline" onClick={() => upsertTimer.mutate('reset')} loading={upsertTimer.isPending} loadingText="Saving..."><Square size={13} className="mr-1.5" />Reset</Button>}
//                       </>
//                     )}
//                     <div className="rounded-full border px-3 py-2 text-xs text-muted-foreground"><Eye size={12} className="mr-1 inline-block" />Villagers can watch live updates here</div>
//                   </div>
//                 </div>
//               </div>

//               <Tabs defaultValue="overview">
//                 <TabsList className="flex h-auto w-full flex-wrap justify-start gap-2 rounded-2xl bg-muted/50 p-2">
//                   <TabsTrigger className="min-w-[110px] flex-1 sm:flex-none" value="overview">Overview</TabsTrigger>
//                   <TabsTrigger className="min-w-[110px] flex-1 sm:flex-none" value="live">Live</TabsTrigger>
//                   <TabsTrigger className="min-w-[110px] flex-1 sm:flex-none" value="commentary">Commentary</TabsTrigger>
//                   <TabsTrigger className="min-w-[110px] flex-1 sm:flex-none" value="memories">Memories</TabsTrigger>
//                   {canAssignPermissions && <TabsTrigger className="min-w-[110px] flex-1 sm:flex-none" value="permissions">Permissions</TabsTrigger>}
//                 </TabsList>

//                 <TabsContent value="overview" className="mt-5 space-y-5">
//                   <div className="rounded-2xl border bg-background p-4">
//                     <h3 className="font-semibold">Match plan</h3>
//                     <p className="mt-2 text-sm text-muted-foreground">{selectedGame.rules_summary || 'No special rules added yet.'}</p>
//                   </div>

//                   <div className="rounded-2xl border bg-background p-4">
//                     <h3 className="font-semibold">Match Staff</h3>
//                     <div className="mt-3 flex flex-wrap gap-2">
//                       {permissions.length === 0 && <p className="text-sm text-muted-foreground">No moderators assigned yet. Admin can assign live roles.</p>}
//                       {permissions.map((permission) => {
//                         const labels = permissionLabels.filter((item) => permission[item.key]).map((item) => item.label);
//                         return <div key={permission.id} className="rounded-full border px-3 py-2 text-sm">{(villageMembers.find((member) => member.user_id === permission.user_id)?.full_name) || 'Assigned staff'}<span className="text-xs text-muted-foreground"> Â· {labels.join(', ') || 'View only'}</span></div>;
//                       })}
//                     </div>
//                   </div>

//                   {canManageTeams && (
//                     <div className="rounded-2xl border p-4">
//                       <div className="mb-3 flex items-center gap-2"><Users size={16} className="text-primary" /><h3 className="font-semibold">{editingTeamId ? 'Edit team' : 'Add team'}</h3></div>
//                       <div className="grid gap-3 md:grid-cols-3">
//                         <Input placeholder="Team name" value={teamForm.name} onChange={(event) => setTeamForm((current) => ({ ...current, name: event.target.value }))} />
//                         <Input placeholder="Captain name" value={teamForm.captain_name} onChange={(event) => setTeamForm((current) => ({ ...current, captain_name: event.target.value }))} />
//                         <Input type="color" value={teamForm.color_tag} onChange={(event) => setTeamForm((current) => ({ ...current, color_tag: event.target.value }))} />
//                       </div>
//                       <div className="mt-3 flex justify-end gap-2">
//                         {editingTeamId && <Button variant="outline" onClick={() => { setEditingTeamId(null); setTeamForm(blankTeam); }}>Cancel</Button>}
//                         <Button onClick={() => (editingTeamId ? updateTeam.mutate() : createTeam.mutate())} loading={createTeam.isPending || updateTeam.isPending} loadingText="Saving..." disabled={!teamForm.name.trim()}>{editingTeamId ? 'Save Team' : 'Add Team'}</Button>
//                       </div>
//                     </div>
//                   )}

//                   <div className="grid gap-4 xl:grid-cols-2">
//                     {teams.map((team) => {
//                       const membersForTeam = getTeamMembers(team.id);
//                       const draft = memberDrafts[team.id] ?? { member_name: '', role: 'player', jersey_number: '' };
//                       return (
//                         <div key={team.id} className="rounded-2xl border p-4">
//                           <div className="mb-3 flex items-start justify-between gap-3">
//                             <div>
//                               <div className="flex items-center gap-2"><span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: team.color_tag ?? '#16a34a' }} /><p className="font-semibold">{team.name}</p></div>
//                               <p className="text-xs text-muted-foreground">Captain: {team.captain_name || 'Not set'} Â· Score {getTeamTotal(team.id)}{maxPlayersPerTeam ? ` Â· ${membersForTeam.length}/${maxPlayersPerTeam} players` : ''}</p>
//                             </div>
//                             <div className="flex flex-wrap gap-2">
//                               {canManageTeams && <Button size="sm" variant="outline" onClick={() => { setEditingTeamId(team.id); setTeamForm({ name: team.name, captain_name: team.captain_name ?? '', color_tag: team.color_tag ?? '#16a34a' }); }}>Edit Team</Button>}
//                               {canManageTeams && <Button size="sm" variant="outline" onClick={() => deleteTeam.mutate(team.id)} loading={deleteTeam.isPending} loadingText="Deleting...">Delete Team</Button>}
//                               {canManageGame && <Button size="sm" variant="outline" onClick={() => markWinner.mutate(team.id)} loading={markWinner.isPending} loadingText="Saving...">{team.is_winner ? 'Winner' : 'Mark Winner'}</Button>}
//                             </div>
//                           </div>
//                           <div className="space-y-2">
//                             {membersForTeam.length === 0 && <p className="text-sm text-muted-foreground">No members yet.</p>}
//                             {membersForTeam.map((member) => {
//                               const draft = memberEditDrafts[member.id] ?? { member_name: member.member_name, role: member.role, jersey_number: member.jersey_number ?? '' };
//                               const replacement = replacementDrafts[member.id] ?? { player_in_name: '', note: '' };
//                               return (
//                                 <div key={member.id} className="rounded-xl bg-muted/30 px-3 py-3 text-sm">
//                                   {editingMemberId === member.id ? (
//                                     <div className="space-y-2">
//                                       <div className="grid gap-2 md:grid-cols-3">
//                                         <Input value={draft.member_name} onChange={(event) => setMemberEditDrafts((current) => ({ ...current, [member.id]: { ...draft, member_name: event.target.value } }))} />
//                                         <Input value={draft.role} onChange={(event) => setMemberEditDrafts((current) => ({ ...current, [member.id]: { ...draft, role: event.target.value } }))} />
//                                         <Input value={draft.jersey_number} onChange={(event) => setMemberEditDrafts((current) => ({ ...current, [member.id]: { ...draft, jersey_number: event.target.value } }))} />
//                                       </div>
//                                       <div className="flex flex-wrap gap-2">
//                                         <Button size="sm" onClick={() => updateMember.mutate({ memberId: member.id, member: draft })} loading={updateMember.isPending} loadingText="Saving...">Save</Button>
//                                         <Button size="sm" variant="outline" onClick={() => setEditingMemberId(null)}>Cancel</Button>
//                                       </div>
//                                     </div>
//                                   ) : (
//                                     <>
//                                       <div className="flex items-start justify-between gap-3">
//                                         <div>{member.member_name}<span className="text-xs text-muted-foreground"> · {member.role}{member.jersey_number ? ` · #${member.jersey_number}` : ''}{team.captain_name === member.member_name ? ' · Captain' : ''}{member.is_playing === false ? ' · Out' : ' · Playing'}</span></div>
//                                         {canManageTeams && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setEditingMemberId(member.id); setMemberEditDrafts((current) => ({ ...current, [member.id]: draft })); }}>Edit</Button><Button size="sm" variant="outline" onClick={() => deleteMember.mutate(member.id)} loading={deleteMember.isPending} loadingText="Removing...">Delete</Button></div>}
//                                       </div>
//                                       {canManageTeams && (
//                                         <div className="mt-3 flex flex-wrap gap-2">
//                                           <Button size="sm" variant="outline" onClick={() => updatePlayerStatus.mutate({ memberId: member.id, isPlaying: !(member.is_playing !== false) })} loading={updatePlayerStatus.isPending} loadingText="Saving...">
//                                             {member.is_playing === false ? 'Mark Playing' : 'Mark Out'}
//                                           </Button>
//                                         </div>
//                                       )}
//                                       {canManageTeams && (
//                                         <div className="mt-3 rounded-xl border border-dashed p-3">
//                                           <p className="mb-2 text-xs font-medium text-muted-foreground">Substitute player</p>
//                                           <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
//                                             <Input placeholder="IN: Player name" value={replacement.player_in_name} onChange={(event) => setReplacementDrafts((current) => ({ ...current, [member.id]: { ...replacement, player_in_name: event.target.value } }))} />
//                                             <Input placeholder="Reason / note" value={replacement.note} onChange={(event) => setReplacementDrafts((current) => ({ ...current, [member.id]: { ...replacement, note: event.target.value } }))} />
//                                             <Button size="sm" onClick={() => substituteMember.mutate({ member, replacement })} loading={substituteMember.isPending} loadingText="Saving..." disabled={!replacement.player_in_name.trim()}>Replace</Button>
//                                           </div>
//                                         </div>
//                                       )}
//                                     </>
//                                   )}
//                                 </div>
//                               );
//                             })}
//                           </div>
//                           {canManageTeams && (
//                             <div className="mt-3 rounded-2xl border border-dashed p-3">
//                               <div className="grid gap-2 md:grid-cols-3">
//                                 <Input placeholder="Member name" value={draft.member_name} onChange={(event) => setMemberDrafts((current) => ({ ...current, [team.id]: { ...draft, member_name: event.target.value } }))} />
//                                 <Input placeholder="Role" value={draft.role} onChange={(event) => setMemberDrafts((current) => ({ ...current, [team.id]: { ...draft, role: event.target.value } }))} />
//                                 <Input placeholder="Jersey no." value={draft.jersey_number} onChange={(event) => setMemberDrafts((current) => ({ ...current, [team.id]: { ...draft, jersey_number: event.target.value } }))} />
//                               </div>
//                               <div className="mt-2 flex justify-end">
//                                 <Button size="sm" onClick={() => addMember.mutate({ teamId: team.id, member: draft })} loading={addMember.isPending} loadingText="Adding..." disabled={!draft.member_name.trim() || teamIsFull(team.id)}>{teamIsFull(team.id) ? 'Team Full' : 'Add Member'}</Button>
//                               </div>
//                             </div>
//                           )}
//                         </div>
//                       );
//                     })}
//                   </div>
//                 </TabsContent>

//                 <TabsContent value="live" className="mt-5 space-y-5">
//                   {selectedGame.game_type === 'cricket' && (
//                     <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
//                       <div className="rounded-3xl border bg-background p-4">
//                         <div className="mb-4 flex items-center justify-between gap-3">
//                           <div>
//                             <p className="text-xs uppercase tracking-wide text-muted-foreground">Cricket Control Room</p>
//                             <p className="mt-1 text-lg font-semibold">Ball-by-ball live setup</p>
//                           </div>
//                           <Badge variant="outline" className="bg-primary/10 text-primary">Over {currentOverBallLabel}</Badge>
//                         </div>

//                         <div className="grid gap-3 md:grid-cols-2">
//                           <div>
//                             <Label>Batting team</Label>
//                             <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.batting_team_id} onChange={(event) => setCricketSetup((current) => ({ ...current, batting_team_id: event.target.value }))}>
//                               <option value="">Select batting team</option>
//                               {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
//                             </select>
//                           </div>
//                           <div>
//                             <Label>Bowling team</Label>
//                             <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.bowling_team_id} onChange={(event) => setCricketSetup((current) => ({ ...current, bowling_team_id: event.target.value }))}>
//                               <option value="">Select bowling team</option>
//                               {teams.filter((team) => team.id !== cricketSetup.batting_team_id).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
//                             </select>
//                           </div>
//                           <div>
//                             <Label>Striker</Label>
//                             <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.striker_member_id} onChange={(event) => setCricketSetup((current) => ({ ...current, striker_member_id: event.target.value }))}>
//                               <option value="">Select striker</option>
//                               {getPlayingMembers(cricketSetup.batting_team_id).map((member) => <option key={member.id} value={member.id}>{member.member_name}</option>)}
//                             </select>
//                           </div>
//                           <div>
//                             <Label>Non-striker</Label>
//                             <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.non_striker_member_id} onChange={(event) => setCricketSetup((current) => ({ ...current, non_striker_member_id: event.target.value }))}>
//                               <option value="">Select non-striker</option>
//                               {getPlayingMembers(cricketSetup.batting_team_id).filter((member) => member.id !== cricketSetup.striker_member_id).map((member) => <option key={member.id} value={member.id}>{member.member_name}</option>)}
//                             </select>
//                           </div>
//                           <div>
//                             <Label>Current bowler</Label>
//                             <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.bowler_member_id} onChange={(event) => setCricketSetup((current) => ({ ...current, bowler_member_id: event.target.value }))}>
//                               <option value="">Select bowler</option>
//                               {getPlayingMembers(cricketSetup.bowling_team_id).map((member) => <option key={member.id} value={member.id}>{member.member_name}</option>)}
//                             </select>
//                           </div>
//                           <div className="flex items-end gap-2">
//                             <Button className="flex-1" onClick={() => saveCricketSetup.mutate()} loading={saveCricketSetup.isPending} loadingText="Saving...">Save Setup</Button>
//                             <Button variant="outline" onClick={() => swapBatters.mutate()} loading={swapBatters.isPending} loadingText="Swapping..." disabled={!cricketState?.striker_member_id || !cricketState?.non_striker_member_id}>Swap Batters</Button>
//                           </div>
//                         </div>
//                       </div>

//                       <div className="rounded-3xl border bg-background p-4">
//                         <p className="text-xs uppercase tracking-wide text-muted-foreground">Live Cricket Summary</p>
//                         <div className="mt-3 grid gap-3 sm:grid-cols-3">
//                           <div className="rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs text-muted-foreground">Striker</p>
//                             <p className="mt-1 font-semibold">{getMemberName(cricketState?.striker_member_id ?? null)}</p>
//                             <p className="mt-1 text-xs text-muted-foreground">{getCricketStats(cricketState?.striker_member_id ?? null)?.runs_scored ?? 0} runs · {getCricketStats(cricketState?.striker_member_id ?? null)?.balls_faced ?? 0} balls</p>
//                           </div>
//                           <div className="rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs text-muted-foreground">Non-striker</p>
//                             <p className="mt-1 font-semibold">{getMemberName(cricketState?.non_striker_member_id ?? null)}</p>
//                             <p className="mt-1 text-xs text-muted-foreground">{getCricketStats(cricketState?.non_striker_member_id ?? null)?.runs_scored ?? 0} runs · {getCricketStats(cricketState?.non_striker_member_id ?? null)?.balls_faced ?? 0} balls</p>
//                           </div>
//                           <div className="rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs text-muted-foreground">Bowler</p>
//                             <p className="mt-1 font-semibold">{getMemberName(cricketState?.bowler_member_id ?? null)}</p>
//                             <p className="mt-1 text-xs text-muted-foreground">{getCricketStats(cricketState?.bowler_member_id ?? null)?.wickets_taken ?? 0} wickets · {getCricketStats(cricketState?.bowler_member_id ?? null)?.runs_conceded ?? 0} runs</p>
//                           </div>
//                         </div>
//                         <div className="mt-3 grid gap-3 sm:grid-cols-2">
//                           <div className="rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs text-muted-foreground">Batting</p>
//                             <p className="mt-1 font-semibold">{getTeamName(cricketState?.batting_team_id ?? null)}</p>
//                           </div>
//                           <div className="rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs text-muted-foreground">Bowling</p>
//                             <p className="mt-1 font-semibold">{getTeamName(cricketState?.bowling_team_id ?? null)}</p>
//                           </div>
//                         </div>
//                         <div className="mt-3 rounded-2xl border bg-muted/20 p-3">
//                           <p className="text-xs text-muted-foreground">Last wicket</p>
//                           <p className="mt-1 text-sm font-medium">{cricketState?.last_wicket_type ? `${cricketState.last_wicket_type.replace('_', ' ')} · ${getMemberName(cricketState.last_out_member_id)}` : 'No wicket yet'}</p>
//                         </div>
//                       </div>
//                     </div>
//                   )}

//                   {teams.length >= 2 && (
//                     <div className="rounded-3xl border bg-background p-4">
//                       <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
//                         <div>
//                           <p className="text-xs uppercase tracking-wide text-muted-foreground">Current Matchup</p>
//                           <p className="mt-1 text-lg font-semibold">{teams.slice(0, 2).map((team) => team.name).join(' vs ')}</p>
//                         </div>
//                         <div className="flex flex-wrap gap-2 text-xs">
//                           {teams.slice(0, 2).map((team) => (
//                             <span key={`${team.id}-opponent`} className="rounded-full border px-3 py-2 text-muted-foreground">
//                               {team.name} facing {getOppositeTeams(team.id)}
//                             </span>
//                           ))}
//                         </div>
//                       </div>
//                     </div>
//                   )}
//                   <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
//                     <div className="space-y-4">
//                       <Card className="overflow-hidden rounded-3xl border">
//                         <CardContent className="p-0">
//                           <div className="grid gap-0 md:grid-cols-[1fr_auto_1fr]">
//                             {teams.slice(0, 2).map((team, index) => (
//                               <div
//                                 key={team.id}
//                                 className={cn(
//                                   'p-6',
//                                   leadingTeamId === team.id ? 'bg-primary/8' : 'bg-background',
//                                   index === 0 ? 'border-b md:border-b-0 md:border-r' : '',
//                                 )}
//                               >
//                                 <div className="flex items-start justify-between gap-3">
//                                   <div>
//                                     <div className="flex items-center gap-2">
//                                       <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: team.color_tag ?? '#16a34a' }} />
//                                       <p className="text-lg font-semibold">{team.name}</p>
//                                     </div>
//                                     <p className="mt-2 text-xs uppercase tracking-wide text-muted-foreground">Opposite: {getOppositeTeams(team.id)}</p>
//                                     <p className="mt-4 text-sm text-muted-foreground">Score</p>
//                                     <p className="text-5xl font-bold tracking-tight">{getTeamTotal(team.id)}</p>
//                                     <p className="mt-2 text-xs text-muted-foreground">{team.wickets ?? 0} wickets · {team.overs ?? 0} overs</p>
//                                     {selectedGame.game_type === 'cricket' && (
//                                       <div className="mt-3 rounded-2xl border bg-muted/25 p-3">
//                                         <div className="flex flex-wrap items-center justify-between gap-2">
//                                           <div>
//                                             <p className="text-xs uppercase tracking-wide text-muted-foreground">Overs Control</p>
//                                             <p className="text-sm font-medium">{team.overs ?? 0} / {selectedGame.overs_limit ?? 'No limit'} overs</p>
//                                           </div>
//                                           {canUpdateScores && (
//                                             <div className="flex flex-wrap gap-2">
//                                               {[0.1, 0.5, 1].map((step) => (
//                                                 <Button key={`${team.id}-${step}`} size="sm" variant="outline" onClick={() => updateTeamOvers.mutate({ teamId: team.id, overs: (team.overs ?? 0) + step })} loading={updateTeamOvers.isPending} loadingText="Saving...">
//                                                   +{step} over
//                                                 </Button>
//                                               ))}
//                                               <Button size="sm" variant="outline" onClick={() => updateTeamOvers.mutate({ teamId: team.id, overs: Math.max(0, (team.overs ?? 0) - 0.1) })} loading={updateTeamOvers.isPending} loadingText="Saving...">
//                                                 -0.1
//                                               </Button>
//                                             </div>
//                                           )}
//                                         </div>
//                                         {canUpdateScores && (
//                                           <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
//                                             <Input placeholder="Set overs manually" value={overDrafts[team.id] ?? String(team.overs ?? 0)} onChange={(event) => setOverDrafts((current) => ({ ...current, [team.id]: event.target.value }))} />
//                                             <Button size="sm" onClick={() => updateTeamOvers.mutate({ teamId: team.id, overs: Number(overDrafts[team.id] ?? team.overs ?? 0) })} loading={updateTeamOvers.isPending} loadingText="Saving...">
//                                               Update Overs
//                                             </Button>
//                                           </div>
//                                         )}
//                                       </div>
//                                     )}
//                                     {selectedGame.game_type === 'cricket' && (
//                                       <div className="mt-3 rounded-2xl border bg-muted/25 p-3">
//                                         <p className="text-xs uppercase tracking-wide text-muted-foreground">Wicket Status</p>
//                                         <p className="mt-1 text-sm font-medium">Last out: {latestWicketEventByTeam[team.id]?.description || 'No wicket update yet'}</p>
//                                         <p className="mt-2 text-xs text-muted-foreground">Still in: {getPlayingMembers(team.id).map((member) => member.member_name).join(', ') || 'No active players marked'}</p>
//                                       </div>
//                                     )}
//                                     {canUpdateScores && (
//                                       <div className="mt-4 flex flex-wrap gap-2">
//                                         {(selectedGame.game_type === 'cricket' ? [
//                                           { label: '+1', points: 1, type: 'points', description: 'Single run' },
//                                           { label: '+2', points: 2, type: 'points', description: 'Two runs' },
//                                           { label: '+4', points: 4, type: 'points', description: 'Four' },
//                                           { label: '+6', points: 6, type: 'points', description: 'Six' },
//                                           { label: 'Wicket', points: 0, type: 'wicket', description: 'Wicket fell', wicketDelta: 1 },
//                                           { label: '-1', points: -1, type: 'note', description: 'Correction' },
//                                         ] : [
//                                           { label: '+1', points: 1, type: 'points', description: 'Point added' },
//                                           { label: '+2', points: 2, type: 'points', description: 'Two points added' },
//                                           { label: 'Bonus', points: 1, type: 'bonus', description: 'Bonus point' },
//                                           { label: '-1', points: -1, type: 'note', description: 'Point correction' },
//                                         ]).map((action) => (
//                                           <Button
//                                             key={`${team.id}-${action.label}`}
//                                             size="sm"
//                                             variant="outline"
//                                             onClick={() => quickScore.mutate({ team, points: action.points, scoreType: action.type, description: action.description, wicketDelta: action.wicketDelta ?? 0 })}
//                                             loading={quickScore.isPending}
//                                             loadingText="Saving..."
//                                           >
//                                             {action.label}
//                                           </Button>
//                                         ))}
//                                       </div>
//                                     )}
//                                   </div>
//                                   <div className="flex flex-col items-end gap-2">
//                                     {leadingTeamId === team.id && <Badge className="bg-primary text-primary-foreground">Leading</Badge>}
//                                     {selectedGame.winner_team_id === team.id && <Badge className="bg-success text-success-foreground">Winner</Badge>}
//                                   </div>
//                                 </div>
//                               </div>
//                             ))}
//                             {teams.length >= 2 && (
//                               <div className="flex items-center justify-center bg-muted/40 px-6 py-8 text-center">
//                                 <div>
//                                   <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Match</p>
//                                   <p className="mt-2 text-3xl font-bold">VS</p>
//                                   <p className="mt-2 text-xs text-muted-foreground">{formatSeconds(getTimerSeconds(selectedGame, selectedTimer))}</p>
//                                 </div>
//                               </div>
//                             )}
//                           </div>
//                         </CardContent>
//                       </Card>

//                       {teams.length > 2 && (
//                         <div className="grid gap-4 md:grid-cols-2">
//                           {teams.slice(2).map((team) => (
//                             <Card key={team.id} className={cn('rounded-2xl', leadingTeamId === team.id ? 'border-primary/40 bg-primary/5' : '')}>
//                               <CardContent className="p-5">
//                                 <div className="flex items-start justify-between gap-3">
//                                   <div>
//                                     <p className="font-semibold">{team.name}</p>
//                                     <p className="mt-2 text-3xl font-bold">{getTeamTotal(team.id)}</p>
//                                     <p className="text-xs text-muted-foreground">Score: {getTeamTotal(team.id)}</p>
//                                   </div>
//                                   {leadingTeamId === team.id && <Badge className="bg-primary text-primary-foreground">Leading</Badge>}
//                                 </div>
//                               </CardContent>
//                             </Card>
//                           ))}
//                         </div>
//                       )}
//                     </div>

//                     <div className="rounded-3xl border bg-background p-4 shadow-sm">
//                       {selectedGame.game_type === 'cricket' && (
//                         <div className="mb-4 rounded-2xl border bg-muted/20 p-4">
//                           <div className="mb-3 flex items-center justify-between gap-3">
//                             <div>
//                               <p className="text-xs uppercase tracking-wide text-muted-foreground">Ball Entry</p>
//                               <p className="mt-1 text-sm font-medium">Easy buttons for each delivery</p>
//                             </div>
//                             <Badge variant="outline">Over {currentOverBallLabel}</Badge>
//                           </div>
//                           <div className="grid gap-2 sm:grid-cols-4">
//                             {[0, 1, 2, 3, 4, 6].map((runs) => (
//                               <Button key={`ball-${runs}`} variant="outline" onClick={() => recordCricketBall.mutate({ runs, notes: `${runs} run${runs === 1 ? '' : 's'}` })} loading={recordCricketBall.isPending} loadingText="Saving..." disabled={!cricketState?.batting_team_id || !cricketState?.bowling_team_id}>
//                                 {runs}
//                               </Button>
//                             ))}
//                             <Button variant="outline" onClick={() => recordCricketBall.mutate({ runs: 1, extraType: 'wide', notes: 'Wide ball' })} loading={recordCricketBall.isPending} loadingText="Saving..." disabled={!cricketState?.batting_team_id}>Wide</Button>
//                             <Button variant="outline" onClick={() => recordCricketBall.mutate({ runs: 1, extraType: 'no_ball', notes: 'No ball' })} loading={recordCricketBall.isPending} loadingText="Saving..." disabled={!cricketState?.batting_team_id}>No Ball</Button>
//                           </div>
//                           <div className="mt-3 grid gap-3 md:grid-cols-3">
//                             <div>
//                               <Label>Wicket type</Label>
//                               <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.wicket_type} onChange={(event) => setCricketSetup((current) => ({ ...current, wicket_type: event.target.value }))}>
//                                 <option value="bowled">Bowled</option>
//                                 <option value="caught">Caught</option>
//                                 <option value="lbw">LBW</option>
//                                 <option value="run_out">Run out</option>
//                                 <option value="stumped">Stumped</option>
//                                 <option value="hit_wicket">Hit wicket</option>
//                               </select>
//                             </div>
//                             <div>
//                               <Label>Out player</Label>
//                               <select className="mt-1.5 h-11 w-full rounded-xl border bg-background px-3 text-sm" value={cricketSetup.out_player_id} onChange={(event) => setCricketSetup((current) => ({ ...current, out_player_id: event.target.value }))}>
//                                 <option value="">Select batter out</option>
//                                 {getPlayingMembers(cricketSetup.batting_team_id || cricketState?.batting_team_id || '').map((member) => <option key={member.id} value={member.id}>{member.member_name}</option>)}
//                               </select>
//                             </div>
//                             <div>
//                               <Label>Ball note</Label>
//                               <Input className="mt-1.5 h-11 rounded-xl" placeholder="Caught at deep midwicket" value={cricketSetup.notes} onChange={(event) => setCricketSetup((current) => ({ ...current, notes: event.target.value }))} />
//                             </div>
//                           </div>
//                           <div className="mt-3 flex flex-wrap gap-2">
//                             <Button variant="destructive" onClick={() => recordCricketBall.mutate({ runs: 0, wicketType: cricketSetup.wicket_type, outPlayerId: cricketSetup.out_player_id || null, notes: cricketSetup.notes })} loading={recordCricketBall.isPending} loadingText="Saving..." disabled={!cricketSetup.out_player_id}>
//                               Record Wicket
//                             </Button>
//                           </div>
//                         </div>
//                       )}

//                       <div className="mb-4 flex items-center gap-2"><Calendar size={16} className="text-primary" /><h3 className="font-semibold">Detailed score control</h3></div>
//                       {canUpdateScores ? (
//                         <>
//                           <div className="space-y-3">
//                             <div className="grid gap-3 sm:grid-cols-2">
//                               <div className="rounded-2xl border bg-muted/20 p-3">
//                                 <p className="text-xs uppercase tracking-wide text-muted-foreground">Step 1</p>
//                                 <p className="mt-1 text-sm font-medium">Choose the team</p>
//                               </div>
//                               <div className="rounded-2xl border bg-muted/20 p-3">
//                                 <p className="text-xs uppercase tracking-wide text-muted-foreground">Step 2</p>
//                                 <p className="mt-1 text-sm font-medium">Add the score type and match note</p>
//                               </div>
//                             </div>

//                             <select className="h-11 w-full rounded-xl border bg-background px-3 text-sm" value={scoreForm.team_id} onChange={(event) => setScoreForm((current) => ({ ...current, team_id: event.target.value }))}>
//                               <option value="">Select team</option>
//                               {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
//                             </select>

//                             <div className="grid gap-2 sm:grid-cols-3">
//                               {(selectedGame.game_type === 'cricket'
//                                 ? [
//                                     { label: 'Single', points: '1', score_type: 'points', description: 'Single run' },
//                                     { label: 'Boundary', points: '4', score_type: 'points', description: 'Four runs' },
//                                     { label: 'Six', points: '6', score_type: 'points', description: 'Six runs' },
//                                     { label: 'Wicket', points: '0', score_type: 'wicket', description: 'Player out' },
//                                     { label: 'Over End', points: '0', score_type: 'over', description: 'Over completed' },
//                                     { label: 'Correction', points: '-1', score_type: 'note', description: 'Score correction' },
//                                   ]
//                                 : [
//                                     { label: '+1 Point', points: '1', score_type: 'points', description: 'Point added' },
//                                     { label: '+2 Points', points: '2', score_type: 'points', description: 'Two points added' },
//                                     { label: 'Bonus', points: '1', score_type: 'bonus', description: 'Bonus point' },
//                                     { label: 'Raid Out', points: '0', score_type: 'wicket', description: 'Player out' },
//                                     { label: 'Play Note', points: '0', score_type: 'note', description: 'Match note' },
//                                     { label: 'Correction', points: '-1', score_type: 'note', description: 'Score correction' },
//                                   ]).map((template) => (
//                                 <button
//                                   key={template.label}
//                                   type="button"
//                                   onClick={() => setScoreForm((current) => ({ ...current, points: template.points, score_type: template.score_type, description: template.description }))}
//                                   className="rounded-2xl border bg-card px-3 py-3 text-left text-sm transition-colors hover:border-primary hover:bg-primary/5"
//                                 >
//                                   <p className="font-medium">{template.label}</p>
//                                   <p className="mt-1 text-xs text-muted-foreground">{template.description}</p>
//                                 </button>
//                               ))}
//                             </div>

//                             <div className="grid gap-3 md:grid-cols-2">
//                               <Input className="h-11 rounded-xl" type="number" placeholder="Points / runs" value={scoreForm.points} onChange={(event) => setScoreForm((current) => ({ ...current, points: event.target.value }))} />
//                               <select className="h-11 w-full rounded-xl border bg-background px-3 text-sm" value={scoreForm.score_type} onChange={(event) => setScoreForm((current) => ({ ...current, score_type: event.target.value }))}>
//                                 <option value="points">Points</option>
//                                 <option value="bonus">Bonus</option>
//                                 <option value="wicket">Wicket</option>
//                                 <option value="over">Over</option>
//                                 <option value="note">Note</option>
//                               </select>
//                             </div>
//                             <Input className="h-11 rounded-xl" placeholder="Over / raid / ball marker" value={scoreForm.over_marker} onChange={(event) => setScoreForm((current) => ({ ...current, over_marker: event.target.value }))} />
//                             <div className="rounded-2xl border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">Use quick buttons for simple scoring. Use this form when you want wicket player details, over markers, or correction notes.</div>
//                             <Textarea className="rounded-2xl" rows={4} placeholder="Describe what happened in this play. Example: Ravi out bowled by Mahesh, 4th over. Or: Tigers got bonus point on raid." value={scoreForm.description} onChange={(event) => setScoreForm((current) => ({ ...current, description: event.target.value }))} />
//                           </div>
//                           <div className="mt-4 rounded-2xl border bg-muted/20 p-3">
//                             <p className="text-xs uppercase tracking-wide text-muted-foreground">Preview</p>
//                             <p className="mt-1 text-sm font-medium">
//                               {scoreForm.team_id ? getTeamName(scoreForm.team_id) : 'Choose a team'} · {scoreForm.points || '0'} · {scoreForm.score_type}
//                             </p>
//                             <p className="mt-1 text-xs text-muted-foreground">
//                               {scoreForm.description || 'Add a note so villagers understand what happened.'}
//                             </p>
//                           </div>
//                           <div className="mt-3 flex justify-end">
//                             <Button className="min-w-[160px]" onClick={() => addScore.mutate()} loading={addScore.isPending} loadingText="Saving..." disabled={!scoreForm.team_id || scoreForm.points === ''}>Save Score Event</Button>
//                           </div>
//                         </>
//                       ) : <p className="text-sm text-muted-foreground">You have view-only access for live scoring on this game.</p>}

//                       <div className="mt-5 border-t pt-4">
//                         <h4 className="mb-2 font-medium">Recent events</h4>
//                         <div className="space-y-2">
//                           {scores.length === 0 && <p className="text-sm text-muted-foreground">No score events yet.</p>}
//                           {scores.slice(0, 8).map((entry) => (
//                             <div key={entry.id} className="rounded-2xl border bg-muted/20 px-4 py-3">
//                               <div className="flex items-center justify-between gap-3 text-sm"><span className="font-medium">{getTeamName(entry.team_id)}</span><span className="text-xs text-muted-foreground">{formatIndiaTime(entry.timestamp)}</span></div>
//                               <div className="mt-2 flex flex-wrap gap-2">
//                                 <Badge variant="outline" className="bg-background">{entry.points !== 0 ? `${entry.points > 0 ? '+' : ''}${entry.points}` : '0'}</Badge>
//                                 <Badge variant="outline" className="bg-background capitalize">{entry.score_type}</Badge>
//                                 {entry.over_marker && <Badge variant="outline" className="bg-background">{entry.over_marker}</Badge>}
//                               </div>
//                               {entry.description && <p className="mt-1 text-sm">{entry.description}</p>}
//                               {entry.score_type === 'wicket' && <p className="mt-1 text-xs text-destructive">Wicket update: {entry.description || 'Player out'}</p>}
//                             </div>
//                           ))}
//                         </div>
//                       </div>

//                       <div className="mt-5 border-t pt-4">
//                         <h4 className="mb-2 font-medium">Substitutions</h4>
//                         <div className="space-y-2">
//                           {substitutions.length === 0 && <p className="text-sm text-muted-foreground">No substitutions yet.</p>}
//                           {substitutions.slice(0, 6).map((entry) => (
//                             <div key={entry.id} className="rounded-2xl border bg-muted/20 px-4 py-3">
//                               <div className="flex items-center justify-between gap-3 text-sm">
//                                 <span className="font-medium">{teams.find((team) => team.id === entry.team_id)?.name ?? 'Team'}</span>
//                                 <span className="text-xs text-muted-foreground">{formatIndiaTime(entry.created_at)}</span>
//                               </div>
//                               <p className="mt-1 text-sm">OUT: {entry.player_out_name} · IN: {entry.player_in_name}</p>
//                               {entry.note && <p className="mt-1 text-xs text-muted-foreground">{entry.note}</p>}
//                             </div>
//                           ))}
//                         </div>
//                       </div>
//                     </div>
//                   </div>

//                   {selectedGame.game_type === 'cricket' && (
//                     <div className="grid gap-4 xl:grid-cols-2">
//                       <div className="rounded-3xl border bg-background p-4">
//                         <h3 className="font-semibold">Batting Card</h3>
//                         <div className="mt-3 space-y-2">
//                           {getTeamMembers(cricketState?.batting_team_id ?? '').length === 0 && <p className="text-sm text-muted-foreground">Choose batting team to see batter stats.</p>}
//                           {getTeamMembers(cricketState?.batting_team_id ?? '').map((member) => {
//                             const stats = getCricketStats(member.id);
//                             return (
//                               <div key={`bat-${member.id}`} className="rounded-2xl border bg-muted/20 px-4 py-3">
//                                 <div className="flex items-center justify-between gap-3">
//                                   <div>
//                                     <p className="font-medium">{member.member_name}</p>
//                                     <p className="text-xs text-muted-foreground">{member.id === cricketState?.striker_member_id ? 'Striker' : member.id === cricketState?.non_striker_member_id ? 'Non-striker' : member.is_playing === false ? 'Out' : 'Waiting'}</p>
//                                   </div>
//                                   <div className="text-right text-sm">
//                                     <p>{stats?.runs_scored ?? 0} ({stats?.balls_faced ?? 0})</p>
//                                     <p className="text-xs text-muted-foreground">4s {stats?.fours ?? 0} · 6s {stats?.sixes ?? 0}</p>
//                                   </div>
//                                 </div>
//                               </div>
//                             );
//                           })}
//                         </div>
//                       </div>

//                       <div className="rounded-3xl border bg-background p-4">
//                         <h3 className="font-semibold">Bowling Card</h3>
//                         <div className="mt-3 space-y-2">
//                           {getTeamMembers(cricketState?.bowling_team_id ?? '').length === 0 && <p className="text-sm text-muted-foreground">Choose bowling team to see bowler stats.</p>}
//                           {getTeamMembers(cricketState?.bowling_team_id ?? '').map((member) => {
//                             const stats = getCricketStats(member.id);
//                             return (
//                               <div key={`bowl-${member.id}`} className="rounded-2xl border bg-muted/20 px-4 py-3">
//                                 <div className="flex items-center justify-between gap-3">
//                                   <div>
//                                     <p className="font-medium">{member.member_name}</p>
//                                     <p className="text-xs text-muted-foreground">{member.id === cricketState?.bowler_member_id ? 'Current bowler' : 'Bowler squad'}</p>
//                                   </div>
//                                   <div className="text-right text-sm">
//                                     <p>{Math.floor((stats?.overs_bowled_balls ?? 0) / 6)}.{(stats?.overs_bowled_balls ?? 0) % 6} overs</p>
//                                     <p className="text-xs text-muted-foreground">{stats?.wickets_taken ?? 0} wickets · {stats?.runs_conceded ?? 0} runs</p>
//                                   </div>
//                                 </div>
//                               </div>
//                             );
//                           })}
//                         </div>
//                       </div>
//                     </div>
//                   )}
//                 </TabsContent>

//                 <TabsContent value="memories" className="mt-5 space-y-5">
//                   <div className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
//                     <div className="rounded-2xl border p-4">
//                       <div className="mb-3 flex items-center gap-2"><ImagePlus size={16} className="text-primary" /><h3 className="font-semibold">Festival memories</h3></div>
//                       {canUploadMemories ? (
//                         <>
//                           <div className="space-y-3">
//                             <Input type="file" accept="image/*" onChange={(event) => setMemoryFile(event.target.files?.[0] ?? null)} />
//                             <Textarea rows={3} placeholder="Add a small note like: Finals opening moment, crowd support, winning raid..." value={memoryDescription} onChange={(event) => setMemoryDescription(event.target.value)} />
//                           </div>
//                           <div className="mt-3 flex justify-end">
//                             <Button onClick={() => addMemory.mutate()} loading={addMemory.isPending} loadingText="Uploading..." disabled={!memoryFile}>Upload Memory</Button>
//                           </div>
//                         </>
//                       ) : (
//                         <p className="text-sm text-muted-foreground">You can view memories for this match. Only admins or assigned memory moderators can upload.</p>
//                       )}
//                     </div>

//                     <div className="rounded-2xl border p-4">
//                       <div className="mb-3 flex items-center gap-2"><Camera size={16} className="text-primary" /><h3 className="font-semibold">Match gallery</h3></div>
//                       <div className="grid gap-3 sm:grid-cols-2">
//                         {memories.length === 0 && <p className="text-sm text-muted-foreground">No memories uploaded yet.</p>}
//                         {memories.map((memory) => (
//                           <div key={memory.id} className="overflow-hidden rounded-2xl border bg-background">
//                             {memory.image_url ? (
//                               <img src={memory.image_url} alt={memory.description || 'Game memory'} className="h-48 w-full object-cover" />
//                             ) : (
//                               <div className="flex h-48 items-center justify-center bg-muted/20 text-sm text-muted-foreground">No image</div>
//                             )}
//                             <div className="p-3">
//                               <p className="text-sm font-medium">{memory.description || 'Festival moment'}</p>
//                               <p className="mt-1 text-xs text-muted-foreground">{formatIndiaDateTime(memory.created_at)}</p>
//                               {canUploadMemories && (
//                                 <div className="mt-3 flex justify-end">
//                                   <Button size="sm" variant="outline" onClick={() => deleteMemory.mutate(memory.id)} loading={deleteMemory.isPending} loadingText="Deleting...">
//                                     Delete Memory
//                                   </Button>
//                                 </div>
//                               )}
//                             </div>
//                           </div>
//                         ))}
//                       </div>
//                     </div>
//                   </div>
//                 </TabsContent>
//                 <TabsContent value="commentary" className="mt-5 space-y-5">
//                   {canAddCommentary && (
//                     <div className="rounded-2xl border p-4">
//                       <div className="mb-3 flex items-center gap-2"><MessageSquareText size={16} className="text-primary" /><h3 className="font-semibold">Post live commentary</h3></div>
//                       <div className="grid gap-3 md:grid-cols-[1fr_180px]">
//                         <Textarea rows={3} placeholder="Crowd is cheering, second innings started..." value={commentaryForm.commentary} onChange={(event) => setCommentaryForm((current) => ({ ...current, commentary: event.target.value }))} />
//                         <div className="space-y-3">
//                           <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={commentaryForm.team_id} onChange={(event) => setCommentaryForm((current) => ({ ...current, team_id: event.target.value }))}>
//                             <option value="">Whole match</option>
//                             {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
//                           </select>
//                           <Input placeholder="Over / minute" value={commentaryForm.over_marker} onChange={(event) => setCommentaryForm((current) => ({ ...current, over_marker: event.target.value }))} />
//                           <Button className="w-full" onClick={() => addCommentary.mutate()} loading={addCommentary.isPending} loadingText="Posting..." disabled={!commentaryForm.commentary.trim()}>Post Update</Button>
//                         </div>
//                       </div>
//                     </div>
//                   )}

//                   <div className="rounded-2xl border p-4">
//                     <h3 className="mb-3 font-semibold">Viewer feed</h3>
//                       <div className="space-y-3">
//                         {commentary.length === 0 && <p className="text-sm text-muted-foreground">No commentary yet.</p>}
//                       {commentary.map((entry) => (
//                         <div key={entry.id} className="rounded-2xl border bg-background px-4 py-3">
//                           <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="rounded-full bg-muted px-2 py-1">{formatIndiaDateTime(entry.created_at)}</span><span className="rounded-full bg-primary/10 px-2 py-1 text-primary">{(villageMembers.find((member) => member.user_id === entry.created_by)?.full_name) || 'Moderator'}</span>{entry.team_id && <span className="rounded-full bg-muted px-2 py-1">{getTeamName(entry.team_id)}</span>}{entry.over_marker && <span className="rounded-full bg-muted px-2 py-1">{entry.over_marker}</span>}</div>
//                           <p className="text-sm leading-relaxed">{entry.commentary}</p>
//                         </div>
//                       ))}
//                     </div>
//                   </div>
//                 </TabsContent>

//                 {canAssignPermissions && (
//                   <TabsContent value="permissions" className="mt-5 space-y-5">
//                     <div className="rounded-2xl border p-4">
//                       <div className="mb-3 flex items-center gap-2"><Shield size={16} className="text-primary" /><h3 className="font-semibold">Per-game permissions</h3></div>
//                       <div className="mb-3">
//                         <Input
//                           placeholder="Search user by name"
//                           value={permissionSearch}
//                           onChange={(event) => setPermissionSearch(event.target.value)}
//                         />
//                       </div>
//                       <div className="grid gap-3 lg:grid-cols-[1fr_repeat(6,auto)]">
//                         <select className="h-10 rounded-md border bg-background px-3 text-sm" value={permissionForm.user_id} onChange={(event) => setPermissionForm((current) => ({ ...current, user_id: event.target.value }))}>
//                           <option value="">Choose user</option>
//                           {filteredPermissionMembers.map((member) => <option key={member.user_id} value={member.user_id}>{member.full_name || member.user_id}</option>)}
//                         </select>
//                         {permissionLabels.map((permission) => (
//                           <label key={permission.key} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm">
//                             <input type="checkbox" checked={permissionForm[permission.key]} onChange={(event) => setPermissionForm((current) => ({ ...current, [permission.key]: event.target.checked }))} />
//                             <span>{permission.label}</span>
//                           </label>
//                         ))}
//                       </div>
//                       <div className="mt-3 flex justify-end">
//                         <Button onClick={() => savePermission.mutate()} loading={savePermission.isPending} loadingText="Saving..." disabled={!permissionForm.user_id}>Save Permission</Button>
//                       </div>
//                     </div>

//                     <div className="rounded-2xl border p-4">
//                       <h3 className="mb-3 font-semibold">Assigned match staff</h3>
//                       <div className="space-y-2">
//                         {permissions.length === 0 && <p className="text-sm text-muted-foreground">No special permissions assigned yet.</p>}
//                         {permissions.map((permission) => {
//                           const member = villageMembers.find((profile) => profile.user_id === permission.user_id);
//                           const labels = permissionLabels.filter((item) => permission[item.key]).map((item) => item.label);
//                           return <div key={permission.id} className="rounded-xl bg-muted/30 px-3 py-3"><p className="font-medium">{member?.full_name || permission.user_id}</p><p className="mt-1 text-xs text-muted-foreground">{labels.join(' Â· ') || 'View only'}</p></div>;
//                         })}
//                       </div>
//                     </div>
//                   </TabsContent>
//                 )}
//               </Tabs>
//             </>
//           )}
//         </section>
//       </div>

//       <AlertDialog open={!!deleteGameId} onOpenChange={(open) => !open && setDeleteGameId(null)}>
//         <AlertDialogContent>
//           <AlertDialogHeader>
//             <AlertDialogTitle>Delete Game?</AlertDialogTitle>
//             <AlertDialogDescription>Are you sure you want to delete this game? This will remove the game, teams, players, scores, commentary, memories, permissions, and timer data.</AlertDialogDescription>
//           </AlertDialogHeader>
//           <AlertDialogFooter>
//             <AlertDialogCancel disabled={deleteGame.isPending}>Cancel</AlertDialogCancel>
//             <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={(event) => { event.preventDefault(); if (deleteGameId) deleteGame.mutate(deleteGameId); }}>
//               {deleteGame.isPending ? 'Deleting...' : 'Delete Game'}
//             </AlertDialogAction>
//           </AlertDialogFooter>
//         </AlertDialogContent>
//       </AlertDialog>
//     </div>
//   );
// };

// export default GamesPage;

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ChevronRight, Clock, Edit2, Play, Pause, Square,
  Plus, Trash2, Trophy, Zap, RotateCcw, Radio, Shield,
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

// ─── Types ────────────────────────────────────────────────────────────────────

type GameRow = {
  id: string; title: string; description: string | null;
  festival_date: string | null; venue: string | null;
  game_type: string; scoring_mode: string; target_score: number | null;
  match_duration_minutes: number | null; overs_limit: number | null;
  max_players_per_team?: number | null; rules_summary: string | null;
  status: 'planned' | 'ongoing' | 'completed'; winner_team_id: string | null;
};

type TeamRow = {
  id: string; game_id: string; name: string; captain_name: string | null;
  color_tag: string | null; score_adjustment: number; wickets: number;
  overs: number; is_winner: boolean;
};

type MemberRow = {
  id: string; game_id: string; team_id: string; member_name: string;
  role: string; jersey_number: string | null; is_playing?: boolean;
};

type ScoreRow = {
  id: string; game_id: string; team_id: string | null; points: number;
  description: string | null; score_type: string; over_marker: string | null;
  timestamp: string;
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

type VillageMember = { user_id: string; full_name: string | null };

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
  '#ef4444','#f97316','#eab308','#22c55e','#3b82f6','#8b5cf6','#ec4899','#14b8a6',
];

const SCORE_ACTIONS: Record<string, { label: string; points: number; type: string; color: string }[]> = {
  kabaddi: [
    { label: '+1 Raid', points: 1, type: 'raid', color: '#3b82f6' },
    { label: '+2 Super Raid', points: 2, type: 'super_raid', color: '#8b5cf6' },
    { label: '+1 Bonus', points: 1, type: 'bonus', color: '#22c55e' },
    { label: '+1 Tackle', points: 1, type: 'tackle', color: '#f97316' },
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
    background: 'var(--card)', border: '1.5px solid var(--border)', borderRadius: 16,
    overflow: 'hidden', cursor: onClick ? 'pointer' : undefined, ...style,
  }}>{children}</div>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
    {children}
  </div>
);

const IconBtn: React.FC<{ icon: React.ReactNode; onClick: () => void; color?: string; title?: string; size?: number }> = ({ icon, onClick, color, title, size = 32 }) => (
  <button onClick={onClick} title={title} style={{
    width: size, height: size, borderRadius: 8, border: '1.5px solid var(--border)',
    background: 'var(--background)', cursor: 'pointer', display: 'flex',
    alignItems: 'center', justifyContent: 'center', color: color ?? 'var(--muted-foreground)',
    transition: 'all .15s', flexShrink: 0,
  }}>{icon}</button>
);

const Divider: React.FC = () => (
  <div style={{ height: 1, background: 'var(--border)', margin: '0 -1px' }} />
);

const selectStyle: React.CSSProperties = {
  height: 40, borderRadius: 8, border: '1.5px solid var(--border)',
  background: 'var(--background)', padding: '0 10px', fontSize: 13, width: '100%',
  color: 'var(--foreground)',
};

// ─── Screen type ──────────────────────────────────────────────────────────────

type Screen =
  | { type: 'dashboard' }
  | { type: 'create'; editing?: GameRow }
  | { type: 'match'; gameId: string; tab: 'live' | 'teams' | 'players' | 'commentary' | 'permissions' | 'result' };

// ─── Main component ───────────────────────────────────────────────────────────

const GamesPage: React.FC = () => {
  const { user, role } = useAuth();
  const { currentVillage } = useVillage();
  const qc = useQueryClient();
  const villageId = currentVillage?.id ?? null;
  const isAdminLevel = role === 'super_admin' || role === 'admin';

  const [screen, setScreen] = React.useState<Screen>({ type: 'dashboard' });
  const [statusFilter, setStatusFilter] = React.useState<'all' | 'ongoing' | 'planned' | 'completed'>('ongoing');
  const [deleteGameId, setDeleteGameId] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(Date.now);

  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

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
    if (!timer) return game.match_duration_minutes ? game.match_duration_minutes * 60 : null;
    const elapsed = (timer.paused_elapsed_seconds ?? 0) + (timer.is_active && timer.start_time ? Math.max(0, Math.floor((now - new Date(timer.start_time).getTime()) / 1000)) : 0);
    const mode = timer.timer_mode ?? (game.match_duration_minutes ? 'countdown' : 'running');
    if (mode === 'running') return elapsed;
    return Math.max(0, (game.match_duration_minutes ?? 0) * 60 - elapsed);
  };

  const deleteGame = useMutation({
    mutationFn: async (gameId: string) => {
      const tables = ['game_cricket_player_stats', 'game_cricket_states', 'game_memories', 'game_permissions', 'game_timers', 'game_commentary', 'game_substitutions', 'scores', 'game_team_members', 'game_teams'];
      for (const table of tables) {
        const { error } = await supabase.from(table as never).delete().eq('game_id', gameId);
        if (error) throw error;
      }
      const { error } = await supabase.from('games').delete().eq('id', gameId);
      if (error) throw error;
    },
    onSuccess: () => {
      setDeleteGameId(null);
      if (screen.type === 'match' && screen.gameId === deleteGameId) setScreen({ type: 'dashboard' });
      qc.invalidateQueries({ queryKey: ['games'] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      qc.invalidateQueries({ queryKey: ['game-timers-all'] });
      toast.success('Game deleted');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to delete game'),
  });

  const filteredGames = games.filter(g => statusFilter === 'all' ? true : g.status === statusFilter);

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
        now={now}
      />
    );
  }

  // ── Dashboard ──
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '16px 12px 80px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', margin: 0 }}>🎪 Village Games</h1>
          <p style={{ fontSize: 13, color: 'var(--muted-foreground)', margin: '2px 0 0' }}>Festival match management</p>
        </div>
        {isAdminLevel && (
          <button
            onClick={() => setScreen({ type: 'create' })}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '10px 18px',
              background: 'var(--primary)', color: 'var(--primary-foreground)',
              border: 'none', borderRadius: 12, fontWeight: 700, fontSize: 14, cursor: 'pointer',
            }}
          >
            <Plus size={16} /> New Game
          </button>
        )}
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 20 }}>
        {([['ongoing', '🟢 Live', '#22c55e'], ['planned', '🟡 Upcoming', '#f59e0b'], ['completed', '✓ Done', '#6b7280']] as const).map(([status, label, color]) => (
          <div key={status} style={{ padding: '12px 14px', borderRadius: 14, border: `1.5px solid ${color}30`, background: `${color}08`, textAlign: 'center' }}>
            <div style={{ fontSize: 22, fontWeight: 900, color }}>{games.filter(g => g.status === status).length}</div>
            <div style={{ fontSize: 12, color: 'var(--muted-foreground)', fontWeight: 600 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, overflowX: 'auto', paddingBottom: 4 }}>
        {([['all', 'All'], ['ongoing', '● Live'], ['planned', 'Upcoming'], ['completed', 'Completed']] as const).map(([v, l]) => (
          <button key={v} onClick={() => setStatusFilter(v)} style={{
            padding: '7px 16px', borderRadius: 999, fontWeight: 600, fontSize: 13,
            border: '1.5px solid', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all .15s',
            background: statusFilter === v ? 'var(--primary)' : 'var(--background)',
            color: statusFilter === v ? 'var(--primary-foreground)' : 'var(--muted-foreground)',
            borderColor: statusFilter === v ? 'var(--primary)' : 'var(--border)',
          }}>{l}</button>
        ))}
      </div>

      {/* Games list */}
      {gamesQuery.isLoading ? (
        <p style={{ color: 'var(--muted-foreground)', textAlign: 'center', marginTop: 60 }}>Loading games…</p>
      ) : filteredGames.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted-foreground)' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🏆</div>
          <p style={{ fontWeight: 600 }}>No games found</p>
          <p style={{ fontSize: 13 }}>{isAdminLevel ? 'Create your first game!' : 'Check back soon for live matches.'}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredGames.map(game => {
            const gTeams = teamsForGame(game.id);
            const timer = timerForGame(game.id);
            const timerSecs = getTimerSeconds(game, timer);

            return (
              <Card key={game.id} style={{ borderLeft: `4px solid ${statusColor(game.status)}` }}>
                <div style={{ padding: '16px 20px' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 20 }}>{gameEmoji(game.game_type)}</span>
                        <span style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em' }}>{game.title}</span>
                        <Badge color={statusColor(game.status)}>{statusLabel(game.status)}</Badge>
                      </div>
                      {game.venue && <p style={{ fontSize: 12, color: 'var(--muted-foreground)', margin: '4px 0 0' }}>📍 {game.venue}{game.festival_date ? ` · ${new Date(game.festival_date).toLocaleDateString('en-IN')}` : ''}</p>}
                    </div>
                    {timerSecs !== null && (
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: 20, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: timer?.is_active ? '#22c55e' : 'var(--foreground)' }}>{formatSecs(timerSecs)}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted-foreground)', fontWeight: 600 }}>{timer?.is_active ? 'RUNNING' : 'PAUSED'}</div>
                      </div>
                    )}
                  </div>

                  {gTeams.length > 0 ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                      {gTeams.slice(0, 2).map((team, i) => {
                        const total = getTeamTotal(team.id, game.id);
                        const teamColor = team.color_tag ?? (i === 0 ? '#3b82f6' : '#ef4444');
                        const isWinner = game.winner_team_id === team.id;
                        return (
                          <div key={team.id} style={{
                            flex: 1, minWidth: 100, padding: '10px 14px', borderRadius: 12,
                            background: `${teamColor}12`, border: `1.5px solid ${teamColor}30`,
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 600, color: teamColor, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                {isWinner ? '🏆 ' : ''}{team.name}
                              </div>
                              {team.captain_name && <div style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>C: {team.captain_name}</div>}
                              {game.game_type === 'cricket' && (
                                <div style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                                  {team.wickets ?? 0} wkts · {team.overs ?? 0} ovs
                                </div>
                              )}
                            </div>
                            <div style={{ fontSize: 28, fontWeight: 900, color: teamColor, fontVariantNumeric: 'tabular-nums' }}>{total}</div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 12, background: 'var(--muted)', fontSize: 13, color: 'var(--muted-foreground)' }}>
                      No teams added yet
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      onClick={() => setScreen({ type: 'match', gameId: game.id, tab: game.status === 'ongoing' ? 'live' : 'teams' })}
                      style={{
                        flex: 1, padding: '9px 0', borderRadius: 10, fontWeight: 700, fontSize: 13,
                        background: 'var(--primary)', color: 'var(--primary-foreground)',
                        border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}
                    >
                      {game.status === 'ongoing' ? <><Radio size={14} /> View Live</> : <><ChevronRight size={14} /> Open Match</>}
                    </button>
                    {isAdminLevel && (
                      <>
                        <IconBtn icon={<Edit2 size={14} />} onClick={() => setScreen({ type: 'create', editing: game })} title="Edit" />
                        <IconBtn icon={<Trash2 size={14} />} onClick={() => setDeleteGameId(game.id)} color="#ef4444" title="Delete" />
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!deleteGameId} onOpenChange={open => !open && setDeleteGameId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this game?</AlertDialogTitle>
            <AlertDialogDescription>All teams, players, scores, commentary, and permissions will be permanently removed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteGame.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={e => { e.preventDefault(); if (deleteGameId) deleteGame.mutate(deleteGameId); }}>
              {deleteGame.isPending ? 'Deleting…' : 'Delete Game'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

// ─── GameCreateScreen ─────────────────────────────────────────────────────────

const GameCreateScreen: React.FC<{
  editing?: GameRow; villageId: string; userId: string;
  onBack: () => void; onSaved: (id: string) => void;
}> = ({ editing, villageId, userId, onBack, onSaved }) => {
  const qc = useQueryClient();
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
        rules_summary: form.rules_summary.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('games').update(payload).eq('id', editing.id);
        if (error) throw error;
        return editing.id;
      } else {
        const { data, error } = await supabase.from('games').insert({ ...payload, village_id: villageId, created_by: userId, status: 'planned' }).select('id').single();
        if (error) throw error;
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
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted-foreground)', fontWeight: 600, fontSize: 14, marginBottom: 20, padding: 0 }}>
        <ArrowLeft size={16} /> Dashboard
      </button>

      <h2 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 24px', letterSpacing: '-0.02em' }}>
        {editing ? '✏️ Edit Game' : '🆕 Create New Game'}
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
                  borderColor: form.game_type === g.value ? 'var(--primary)' : 'var(--border)',
                  background: form.game_type === g.value ? 'var(--primary)' : 'var(--background)',
                  color: form.game_type === g.value ? 'var(--primary-foreground)' : 'var(--foreground)',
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
            <Input type="number" placeholder={selectedType?.defaultPlayers.toString()} {...inp('max_players_per_team')} />
          </Field>
        </div>

        <Field label="Notes / Rules (optional)">
          <Textarea placeholder="Any special rules for this match…" rows={3} {...inp('rules_summary')} />
        </Field>

        <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
          <button onClick={onBack} style={{ flex: 1, padding: '12px 0', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--background)', fontWeight: 700, cursor: 'pointer' }}>
            Cancel
          </button>
          <button
            onClick={() => save.mutate()}
            disabled={!form.title.trim() || save.isPending}
            style={{
              flex: 2, padding: '12px 0', borderRadius: 12, border: 'none',
              background: 'var(--primary)', color: 'var(--primary-foreground)',
              fontWeight: 700, fontSize: 15, cursor: 'pointer', opacity: !form.title.trim() ? 0.5 : 1,
            }}
          >
            {save.isPending ? 'Saving…' : editing ? 'Save Changes' : '→ Create & Add Teams'}
          </button>
        </div>
      </div>
    </div>
  );
};

// ─── MatchScreen ──────────────────────────────────────────────────────────────

const MatchScreen: React.FC<{
  game: GameRow; tab: string;
  onTabChange: (t: 'live' | 'teams' | 'players' | 'commentary' | 'permissions' | 'result') => void;
  onBack: () => void; onEdit: () => void; onDelete: () => void;
  userId: string; isAdminLevel: boolean; now: number;
}> = ({ game, tab, onTabChange, onBack, onEdit, onDelete, userId, isAdminLevel, now }) => {
  const qc = useQueryClient();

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
      const { data, error } = await supabase.from('game_timers').select('*').eq('game_id', game.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? null) as TimerRow | null;
    },
  });

  const permissionsQuery = useQuery({
    queryKey: ['game-permissions', game.id],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_permissions').select('*').eq('game_id', game.id);
      if (error) throw error;
      return (data ?? []) as PermissionRow[];
    },
  });

  const cricketStateQuery = useQuery({
    queryKey: ['game-cricket-state', game.id],
    enabled: game.game_type === 'cricket',
    queryFn: async () => {
      const { data, error } = await supabase.from('game_cricket_states').select('*').eq('game_id', game.id).single();
      if (error && error.code !== 'PGRST116') throw error;
      return (data ?? null) as CricketStateRow | null;
    },
  });

  const villageMembersQuery = useQuery({
    queryKey: ['village-members-game'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('user_id, full_name').eq('status', 'active').order('full_name');
      if (error) throw error;
      return (data ?? []) as VillageMember[];
    },
  });

  const teams = teamsQuery.data ?? [];
  const scores = scoresQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const commentary = commentaryQuery.data ?? [];
  const timer = timerQuery.data ?? null;
  const permissions = permissionsQuery.data ?? [];
  const cricketState = cricketStateQuery.data ?? null;
  const villageMembers = villageMembersQuery.data ?? [];

  const myPerm = permissions.find(p => p.user_id === userId);
  const canManage = isAdminLevel || !!myPerm?.can_manage_game;
  const canScores = canManage || !!myPerm?.can_update_scores;
  const canCommentary = canManage || !!myPerm?.can_add_commentary;
  const canTimer = canManage || !!myPerm?.can_control_timer || canScores;
  const canTeams = canManage || !!myPerm?.can_manage_teams;

  const getTeamTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const getTimerSecs = (): number | null => {
    if (!timer) return game.match_duration_minutes ? game.match_duration_minutes * 60 : null;
    const elapsed = (timer.paused_elapsed_seconds ?? 0) + (timer.is_active && timer.start_time ? Math.max(0, Math.floor((now - new Date(timer.start_time).getTime()) / 1000)) : 0);
    const mode = timer.timer_mode ?? (game.match_duration_minutes ? 'countdown' : 'running');
    return mode === 'running' ? elapsed : Math.max(0, (game.match_duration_minutes ?? 0) * 60 - elapsed);
  };

  const timerSecs = getTimerSecs();
  const leadingTeam = teams.length > 0 ? teams.reduce((best, t) => getTeamTotal(t.id) > getTeamTotal(best.id) ? t : best, teams[0]) : null;

  const startTimer = useMutation({
    mutationFn: async () => {
      if (timer) {
        const { error } = await supabase.from('game_timers').update({ is_active: true, start_time: new Date().toISOString() }).eq('id', timer.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('game_timers').insert({ game_id: game.id, is_active: true, start_time: new Date().toISOString(), paused_elapsed_seconds: 0, timer_mode: game.match_duration_minutes ? 'countdown' : 'running' });
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['game-timer', game.id] }); qc.invalidateQueries({ queryKey: ['game-timers-all'] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const pauseTimer = useMutation({
    mutationFn: async () => {
      if (!timer) return;
      const elapsed = (timer.paused_elapsed_seconds ?? 0) + (timer.start_time ? Math.max(0, Math.floor((now - new Date(timer.start_time).getTime()) / 1000)) : 0);
      const { error } = await supabase.from('game_timers').update({ is_active: false, paused_elapsed_seconds: elapsed }).eq('id', timer.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['game-timer', game.id] }); qc.invalidateQueries({ queryKey: ['game-timers-all'] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const resetTimer = useMutation({
    mutationFn: async () => {
      if (!timer) return;
      const { error } = await supabase.from('game_timers').update({ is_active: false, start_time: null, paused_elapsed_seconds: 0 }).eq('id', timer.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['game-timer', game.id] }); qc.invalidateQueries({ queryKey: ['game-timers-all'] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const setStatus = useMutation({
    mutationFn: async (status: 'planned' | 'ongoing' | 'completed') => {
      const patch: Record<string, unknown> = { status };
      if (status === 'completed' && leadingTeam) patch.winner_team_id = leadingTeam.id;
      const { error } = await supabase.from('games').update(patch).eq('id', game.id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['games'] }); toast.success('Match status updated'); },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const TABS = [
    { key: 'live', label: '📊 Scoreboard' },
    { key: 'teams', label: '🛡️ Teams' },
    { key: 'players', label: '👤 Players' },
    { key: 'commentary', label: '🎙️ Commentary' },
    ...(canManage ? [{ key: 'permissions', label: '🔑 Permissions' }] : []),
    ...(game.status === 'completed' ? [{ key: 'result', label: '🏆 Result' }] : []),
  ];

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '16px 12px 80px' }}>
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted-foreground)', fontWeight: 600, fontSize: 14, marginBottom: 16, padding: 0 }}>
        <ArrowLeft size={16} /> All Games
      </button>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 22 }}>{gameEmoji(game.game_type)}</span>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{game.title}</h2>
            <Badge color={statusColor(game.status)}>{statusLabel(game.status)}</Badge>
          </div>
          {game.venue && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>📍 {game.venue}</p>}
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
          {canTimer && (
            <>
              {timer?.is_active
                ? <button onClick={() => pauseTimer.mutate()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, background: '#f59e0b', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}><Pause size={14} /> Pause Timer</button>
                : <button onClick={() => startTimer.mutate()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, background: '#3b82f6', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}><Clock size={14} /> {timer ? 'Resume Timer' : 'Start Timer'}</button>
              }
              <button onClick={() => resetTimer.mutate()} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, background: 'var(--background)', border: '1.5px solid var(--border)', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}><RotateCcw size={14} /> Reset</button>
            </>
          )}
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 4, marginBottom: 20, borderBottom: '2px solid var(--border)' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => onTabChange(t.key as never)} style={{
            padding: '8px 14px', borderRadius: '10px 10px 0 0', fontWeight: 600, fontSize: 13,
            border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all .15s',
            background: tab === t.key ? 'var(--primary)' : 'transparent',
            color: tab === t.key ? 'var(--primary-foreground)' : 'var(--muted-foreground)',
            borderBottom: tab === t.key ? '2px solid var(--primary)' : '2px solid transparent',
            marginBottom: -2,
          }}>{t.label}</button>
        ))}
      </div>

      {tab === 'live' && (
        <LiveTab game={game} teams={teams} scores={scores} timer={timer} timerSecs={timerSecs} members={members} cricketState={cricketState} canScores={canScores} userId={userId} qc={qc} now={now} />
      )}
      {tab === 'teams' && (
        <TeamsTab game={game} teams={teams} canTeams={canTeams} userId={userId} qc={qc} />
      )}
      {tab === 'players' && (
        <PlayersTab game={game} teams={teams} members={members} canTeams={canTeams} userId={userId} qc={qc} />
      )}
      {tab === 'commentary' && (
        <CommentaryTab game={game} teams={teams} commentary={commentary} villageMembers={villageMembers} canCommentary={canCommentary} userId={userId} qc={qc} />
      )}
      {tab === 'permissions' && canManage && (
        <PermissionsTab game={game} permissions={permissions} villageMembers={villageMembers} userId={userId} isAdminLevel={isAdminLevel} qc={qc} />
      )}
      {tab === 'result' && (
        <ResultTab game={game} teams={teams} scores={scores} members={members} />
      )}
    </div>
  );
};

// ─── LiveTab ──────────────────────────────────────────────────────────────────

const LiveTab: React.FC<{
  game: GameRow; teams: TeamRow[]; scores: ScoreRow[]; timer: TimerRow | null;
  timerSecs: number | null; members: MemberRow[]; cricketState: CricketStateRow | null;
  canScores: boolean; userId: string; qc: ReturnType<typeof useQueryClient>; now: number;
}> = ({ game, teams, scores, timer, timerSecs, members, cricketState, canScores, userId, qc }) => {

  const [selectedTeamId, setSelectedTeamId] = React.useState<string>('');
  // Wicket dialog state
  const [wicketDialog, setWicketDialog] = React.useState(false);
  const [wicketType, setWicketType] = React.useState('bowled');
  const [outPlayerId, setOutPlayerId] = React.useState('');
  // Cricket setup state
  const [cricketSetup, setCricketSetup] = React.useState({
    batting_team_id: cricketState?.batting_team_id ?? '',
    bowling_team_id: cricketState?.bowling_team_id ?? '',
    striker_member_id: cricketState?.striker_member_id ?? '',
    non_striker_member_id: cricketState?.non_striker_member_id ?? '',
    bowler_member_id: cricketState?.bowler_member_id ?? '',
  });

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

  const getTeamTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const getTeamWickets = (teamId: string) =>
    scores.filter(s => s.team_id === teamId && s.score_type === 'wicket').length;

  const getPlayingMembers = (teamId: string) => members.filter(m => m.team_id === teamId);

  // ── Score insert - FIX: timestamp is generated server-side via DEFAULT now() ──
  // The 400 error was caused by missing required fields or wrong column names.
  // We send only the fields the table expects; timestamp uses DB default.
  const addScore = useMutation({
    mutationFn: async ({ teamId, points, type, description }: { teamId: string; points: number; type: string; description?: string }) => {
      if (!teamId) throw new Error('Select a team first');
      const payload: Record<string, unknown> = {
        game_id: game.id,
        team_id: teamId,
        points: Number(points),
        score_type: type,
        description: description ?? null,
        created_by: userId,
      };
      // Include over_marker for cricket
      if (game.game_type === 'cricket' && cricketState) {
        payload.over_marker = `${cricketState.current_over}.${cricketState.current_ball_in_over + 1}`;
      }
      const { error } = await supabase.from('scores').insert(payload);
      if (error) throw error;

      // Update wickets count on game_teams if this is a wicket event
      if (type === 'wicket') {
        const team = teams.find(t => t.id === teamId);
        if (team) {
          await supabase.from('game_teams').update({ wickets: (team.wickets ?? 0) + 1 }).eq('id', teamId);
        }
      }

      // Advance cricket ball counter
      if (game.game_type === 'cricket' && cricketState && type !== 'wide' && type !== 'no_ball') {
        const nextBall = (cricketState.current_ball_in_over ?? 0) + 1;
        const completedOver = nextBall >= 6;
        await supabase.from('game_cricket_states').update({
          current_ball_in_over: completedOver ? 0 : nextBall,
          current_over: completedOver ? (cricketState.current_over ?? 0) + 1 : (cricketState.current_over ?? 0),
          ...(type === 'wicket' ? { last_wicket_type: wicketType, last_out_member_id: outPlayerId || null } : {}),
        }).eq('id', cricketState.id);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-scores', game.id] });
      qc.invalidateQueries({ queryKey: ['game-scores-all'] });
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-cricket-state', game.id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to add score'),
  });

  const undoScore = useMutation({
    mutationFn: async (scoreId: string) => {
      const { error } = await supabase.from('scores').delete().eq('id', scoreId);
      if (error) throw error;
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
      const payload = {
        game_id: game.id,
        batting_team_id: cricketSetup.batting_team_id || null,
        bowling_team_id: cricketSetup.bowling_team_id || null,
        striker_member_id: cricketSetup.striker_member_id || null,
        non_striker_member_id: cricketSetup.non_striker_member_id || null,
        bowler_member_id: cricketSetup.bowler_member_id || null,
        current_over: cricketState?.current_over ?? 0,
        current_ball_in_over: cricketState?.current_ball_in_over ?? 0,
        last_wicket_type: cricketState?.last_wicket_type ?? null,
        last_out_member_id: cricketState?.last_out_member_id ?? null,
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

  const actions = SCORE_ACTIONS[game.game_type] ?? SCORE_ACTIONS.custom;
  const scoreActions = actions.filter(a => a.type !== 'wicket');
  const maxScore = teams.length > 0 ? Math.max(...teams.map(t => getTeamTotal(t.id)), 1) : 1;

  const scoreEventLabel = (s: ScoreRow) => {
    const icons: Record<string, string> = {
      six: '💥 Six!', four: '🔵 Four', wicket: '🔴 Wicket', run: '🏃 Run',
      raid: '⚡ Raid', super_raid: '🚀 Super Raid', tackle: '💪 Tackle', bonus: '⭐ Bonus',
      point: '✅ Point', wide: '↔️ Wide', no_ball: '🚫 No Ball', tag: '🏃 Tag', place: '🏅 Place',
    };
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
    const outPlayerName = members.find(m => m.id === outPlayerId)?.member_name ?? '';
    addScore.mutate({
      teamId: battingTeamId,
      points: 0,
      type: 'wicket',
      description: `Wicket: ${wicketType.replace('_', ' ')}${outPlayerName ? ` — ${outPlayerName}` : ''}`,
    });
    setWicketDialog(false);
    setOutPlayerId('');
    setWicketType('bowled');
  };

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
                  <div key={team.id} style={{ textAlign: i % 2 === 0 && teams.length === 2 ? 'left' : (i === 1 && teams.length === 2 ? 'right' : 'center') }}>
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
                );
              })}
              {teams.length === 2 && (
                <div style={{ textAlign: 'center', color: '#475569', fontWeight: 800, fontSize: 18 }}>VS</div>
              )}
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
                  {getPlayingMembers(cricketSetup.bowling_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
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
                  style={{ padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--background)', cursor: 'pointer', fontWeight: 700, fontSize: 13 }}
                >
                  ↕️ Swap
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Score Controls */}
      {canScores && teams.length > 0 && game.status === 'ongoing' && (
        <Card>
          <div style={{ padding: '16px 20px' }}>
            <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Zap size={16} style={{ color: '#f59e0b' }} /> Score Controls
            </h3>

            {/* Team selector (skip for cricket - use batting team) */}
            {game.game_type !== 'cricket' && (
              <div style={{ marginBottom: 14 }}>
                <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Scoring for team</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {teams.map(team => {
                    const color = team.color_tag ?? '#3b82f6';
                    const sel = selectedTeamId === team.id;
                    return (
                      <button key={team.id} onClick={() => setSelectedTeamId(team.id)} style={{
                        padding: '8px 18px', borderRadius: 10, fontWeight: 700, fontSize: 14,
                        border: `2px solid ${color}`, cursor: 'pointer', transition: 'all .15s',
                        background: sel ? color : 'transparent', color: sel ? '#fff' : color,
                      }}>{team.name}</button>
                    );
                  })}
                </div>
              </div>
            )}

            {game.game_type === 'cricket' && !cricketState?.batting_team_id && (
              <div style={{ padding: 12, borderRadius: 10, background: '#f59e0b15', border: '1.5px solid #f59e0b30', marginBottom: 14, fontSize: 13 }}>
                ⚠️ Set up batting/bowling teams in Cricket Control Room above before scoring.
              </div>
            )}

            <Divider />

            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: 10 }}>
                {scoreActions.map(action => (
                  <button
                    key={action.type + action.points}
                    onClick={() => {
                      const teamId = game.game_type === 'cricket' ? (cricketState?.batting_team_id ?? '') : selectedTeamId;
                      if (!teamId) { toast.error('Select a team first'); return; }
                      addScore.mutate({ teamId, points: action.points, type: action.type });
                    }}
                    disabled={addScore.isPending || (game.game_type === 'cricket' ? !cricketState?.batting_team_id : !selectedTeamId)}
                    style={{
                      padding: '16px 8px', borderRadius: 12, fontWeight: 800, fontSize: 15,
                      border: `2px solid ${action.color}40`, background: `${action.color}15`,
                      color: action.color, cursor: 'pointer', transition: 'all .15s',
                    }}>
                    {action.label}
                  </button>
                ))}

                {/* Wicket button */}
                {(game.game_type === 'cricket' || game.game_type === 'kabaddi') && (
                  <button
                    onClick={handleWicketClick}
                    disabled={addScore.isPending || (game.game_type === 'cricket' ? !cricketState?.batting_team_id : !selectedTeamId)}
                    style={{
                      padding: '16px 8px', borderRadius: 12, fontWeight: 800, fontSize: 15,
                      border: '2px solid #ef444440', background: '#ef444415',
                      color: '#ef4444', cursor: 'pointer', transition: 'all .15s',
                    }}>
                    🔴 Wicket
                  </button>
                )}
              </div>

              {/* Custom score input */}
              <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <CustomScoreInput
                  game={game}
                  teams={teams}
                  selectedTeamId={selectedTeamId}
                  cricketState={cricketState}
                  addScore={addScore}
                />
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Wicket Dialog */}
      <AlertDialog open={wicketDialog} onOpenChange={open => !open && setWicketDialog(false)}>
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
            <AlertDialogCancel>Cancel</AlertDialogCancel>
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
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 10, background: 'var(--muted)', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: s.score_type === 'wicket' ? '#ef4444' : color }}>{label}</span>
                      {team && <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>{team.name}</span>}
                      {s.description && <span style={{ fontSize: 11, color: 'var(--muted-foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.description}</span>}
                      {s.over_marker && <span style={{ fontSize: 11, color: '#fbbf24' }}>({s.over_marker})</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{new Date(s.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                      {canScores && <IconBtn icon={<RotateCcw size={12} />} onClick={() => undoScore.mutate(s.id)} title="Undo" size={26} />}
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
  addScore: ReturnType<typeof useMutation<void, Error, { teamId: string; points: number; type: string; description?: string }>>;
}> = ({ game, teams, selectedTeamId, cricketState, addScore }) => {
  const [pts, setPts] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [teamOverride, setTeamOverride] = React.useState('');

  const effectiveTeam = game.game_type === 'cricket' ? (cricketState?.batting_team_id ?? '') : (teamOverride || selectedTeamId);

  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%', paddingTop: 4, borderTop: '1px solid var(--border)' }}>
      <p style={{ width: '100%', margin: 0, fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Custom Score Entry</p>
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
          addScore.mutate({ teamId: effectiveTeam, points: Number(pts), type: 'custom', description: desc.trim() || undefined });
          setPts(''); setDesc('');
        }}
        disabled={!pts || !effectiveTeam || addScore.isPending}
        style={{ padding: '8px 16px', borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-foreground)', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !pts || !effectiveTeam ? 0.5 : 1 }}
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
  const [form, setForm] = React.useState({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] });
  const [editId, setEditId] = React.useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (editId) {
        const { error } = await supabase.from('game_teams').update({ name: form.name, captain_name: form.captain_name || null, color_tag: form.color_tag }).eq('id', editId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('game_teams').insert({ game_id: game.id, name: form.name, captain_name: form.captain_name || null, color_tag: form.color_tag, created_by: userId });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      setForm({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] });
      setEditId(null);
      toast.success(editId ? 'Team updated' : 'Team added');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      for (const table of ['game_team_members', 'scores', 'game_commentary', 'game_substitutions']) {
        await supabase.from(table as never).delete().eq('team_id', id);
      }
      const { error } = await supabase.from('game_teams').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-teams', game.id] });
      qc.invalidateQueries({ queryKey: ['game-teams-all'] });
      toast.success('Team deleted');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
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
                <p style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Team Color</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {TEAM_COLORS.map(c => (
                    <button key={c} onClick={() => setForm(f => ({ ...f, color_tag: c }))} style={{
                      width: 32, height: 32, borderRadius: '50%', background: c, border: form.color_tag === c ? '3px solid var(--foreground)' : '3px solid transparent', cursor: 'pointer', transition: 'all .15s',
                    }} />
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {editId && (
                  <button onClick={() => { setEditId(null); setForm({ name: '', captain_name: '', color_tag: TEAM_COLORS[0] }); }} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--background)', fontWeight: 700, cursor: 'pointer' }}>
                    Cancel
                  </button>
                )}
                <button onClick={() => save.mutate()} disabled={!form.name.trim() || save.isPending} style={{ flex: 2, padding: '10px 0', borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-foreground)', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !form.name.trim() ? 0.5 : 1 }}>
                  {save.isPending ? 'Saving…' : editId ? 'Save Changes' : 'Add Team'}
                </button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {teams.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'var(--muted-foreground)', padding: 40 }}>No teams yet. {canTeams ? 'Add a team above.' : ''}</p>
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
                    {team.captain_name && <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>Captain: {team.captain_name}</div>}
                    {game.game_type === 'cricket' && (
                      <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
                        Wickets: {team.wickets ?? 0} · Overs: {team.overs ?? 0}
                      </div>
                    )}
                  </div>
                </div>
                {canTeams && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <IconBtn icon={<Edit2 size={14} />} onClick={() => { setEditId(team.id); setForm({ name: team.name, captain_name: team.captain_name ?? '', color_tag: team.color_tag ?? TEAM_COLORS[0] }); }} title="Edit" />
                    <IconBtn icon={<Trash2 size={14} />} onClick={() => del.mutate(team.id)} color="#ef4444" title="Delete" />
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
}> = ({ game, teams, members, canTeams, userId, qc }) => {
  const [drafts, setDrafts] = React.useState<Record<string, { member_name: string; role: string; jersey_number: string }>>({});
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editDraft, setEditDraft] = React.useState({ member_name: '', role: 'player', jersey_number: '' });

  const getDraft = (teamId: string) => drafts[teamId] ?? { member_name: '', role: 'player', jersey_number: '' };

  const addMember = useMutation({
    mutationFn: async ({ teamId }: { teamId: string }) => {
      const d = getDraft(teamId);
      if (!d.member_name.trim()) throw new Error('Enter player name');
      const { error } = await supabase.from('game_team_members').insert({
        game_id: game.id, team_id: teamId,
        member_name: d.member_name.trim(), role: d.role,
        jersey_number: d.jersey_number.trim() || null, created_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: (_, { teamId }) => {
      setDrafts(d => ({ ...d, [teamId]: { member_name: '', role: 'player', jersey_number: '' } }));
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player added');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const updateMember = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      const { error } = await supabase.from('game_team_members').update({
        member_name: editDraft.member_name.trim(), role: editDraft.role, jersey_number: editDraft.jersey_number.trim() || null,
      }).eq('id', editingId);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player updated');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  const deleteMember = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('game_team_members').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['game-team-members', game.id] });
      toast.success('Player removed');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {teams.map(team => {
        const color = team.color_tag ?? '#3b82f6';
        const teamMembers = members.filter(m => m.team_id === team.id);
        const draft = getDraft(team.id);
        const isFull = !!(game.max_players_per_team && teamMembers.length >= game.max_players_per_team);

        return (
          <Card key={team.id} style={{ borderLeft: `4px solid ${color}` }}>
            <div style={{ padding: '16px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, fontWeight: 800, fontSize: 16, color }}>{team.name}</h3>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                    {teamMembers.length}{game.max_players_per_team ? `/${game.max_players_per_team}` : ''} players
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {teamMembers.length === 0 && (
                  <p style={{ fontSize: 13, color: 'var(--muted-foreground)', fontStyle: 'italic' }}>No players yet</p>
                )}
                {teamMembers.map(m => {
                  const isEditing = editingId === m.id;
                  const roleIcons: Record<string, string> = { captain: '⭐', vice_captain: '🥈', wicket_keeper: '🧤', substitute: '🔄', player: '👤' };
                  return (
                    <div key={m.id} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Input style={{ flex: 2, minWidth: 100 }} value={editDraft.member_name} onChange={e => setEditDraft(d => ({ ...d, member_name: e.target.value }))} placeholder="Name" />
                          <select style={{ ...selectStyle, flex: 1, minWidth: 80 }} value={editDraft.role} onChange={e => setEditDraft(d => ({ ...d, role: e.target.value }))}>
                            <option value="player">Player</option>
                            <option value="captain">Captain</option>
                            <option value="vice_captain">Vice Captain</option>
                            <option value="wicket_keeper">WK</option>
                            <option value="substitute">Sub</option>
                          </select>
                          <Input style={{ width: 60 }} value={editDraft.jersey_number} onChange={e => setEditDraft(d => ({ ...d, jersey_number: e.target.value }))} placeholder="#" />
                          <button onClick={() => updateMember.mutate()} style={{ padding: '8px 12px', borderRadius: 8, background: '#22c55e', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Save</button>
                          <button onClick={() => setEditingId(null)} style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--background)', border: '1.5px solid var(--border)', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>Cancel</button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 16 }}>{roleIcons[m.role] ?? '👤'}</span>
                            <div>
                              <span style={{ fontWeight: 700, fontSize: 14 }}>{m.member_name}</span>
                              {m.jersey_number && <span style={{ fontSize: 12, color: 'var(--muted-foreground)', marginLeft: 6 }}>#{m.jersey_number}</span>}
                              <div style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{m.role.replace('_', ' ')}</div>
                            </div>
                          </div>
                          {canTeams && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <IconBtn icon={<Edit2 size={12} />} onClick={() => { setEditingId(m.id); setEditDraft({ member_name: m.member_name, role: m.role, jersey_number: m.jersey_number ?? '' }); }} title="Edit" size={28} />
                              <IconBtn icon={<Trash2 size={12} />} onClick={() => deleteMember.mutate(m.id)} color="#ef4444" title="Remove" size={28} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {canTeams && !isFull && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Input style={{ flex: 2, minWidth: 120 }} placeholder="Player name" value={draft.member_name} onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), member_name: e.target.value } }))} />
                  <select style={{ ...selectStyle, flex: 1, minWidth: 90 }} value={draft.role} onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), role: e.target.value } }))}>
                    <option value="player">Player</option>
                    <option value="captain">Captain</option>
                    <option value="vice_captain">Vice Captain</option>
                    <option value="wicket_keeper">WK</option>
                    <option value="substitute">Sub</option>
                  </select>
                  <Input style={{ width: 60 }} placeholder="#" value={draft.jersey_number} onChange={e => setDrafts(d => ({ ...d, [team.id]: { ...getDraft(team.id), jersey_number: e.target.value } }))} />
                  <button onClick={() => addMember.mutate({ teamId: team.id })} disabled={!draft.member_name.trim() || addMember.isPending} style={{ padding: '8px 14px', borderRadius: 8, background: color, color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !draft.member_name.trim() ? 0.5 : 1 }}>
                    <Plus size={16} />
                  </button>
                </div>
              )}
              {isFull && canTeams && (
                <p style={{ fontSize: 12, color: '#f59e0b', fontWeight: 600 }}>⚠️ Team is full ({game.max_players_per_team} players max)</p>
              )}
            </div>
          </Card>
        );
      })}
      {teams.length === 0 && (
        <p style={{ textAlign: 'center', color: 'var(--muted-foreground)', padding: 40 }}>Add teams first before adding players.</p>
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
              <button onClick={() => post.mutate()} disabled={!text.trim() || post.isPending} style={{ padding: '8px 20px', borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-foreground)', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !text.trim() ? 0.5 : 1 }}>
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
            <p style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>No commentary yet. Be the first to post!</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {commentary.map(entry => {
                const author = villageMembers.find(m => m.user_id === entry.created_by)?.full_name ?? 'Moderator';
                const team = teams.find(t => t.id === entry.team_id);
                const color = team?.color_tag ?? '#6b7280';
                return (
                  <div key={entry.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--muted)', borderLeft: team ? `3px solid ${color}` : '3px solid var(--border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>{author}</span>
                      {team && <Badge color={color} style={{ fontSize: 10 }}>{team.name}</Badge>}
                      <span style={{ fontSize: 11, color: 'var(--muted-foreground)', marginLeft: 'auto' }}>{new Date(entry.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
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

// ─── PermissionsTab ───────────────────────────────────────────────────────────

const PermissionsTab: React.FC<{
  game: GameRow; permissions: PermissionRow[]; villageMembers: VillageMember[];
  userId: string; isAdminLevel: boolean; qc: ReturnType<typeof useQueryClient>;
}> = ({ game, permissions, villageMembers, qc }) => {
  const [search, setSearch] = React.useState('');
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

  const filteredMembers = villageMembers.filter(m =>
    (m.full_name ?? '').toLowerCase().includes(search.toLowerCase()) &&
    !permissions.some(p => p.user_id === m.user_id)
  );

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

  const permMemberName = (userId: string) =>
    villageMembers.find(m => m.user_id === userId)?.full_name ?? userId;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Info */}
      <div style={{ padding: '12px 16px', borderRadius: 12, background: '#3b82f610', border: '1.5px solid #3b82f630', fontSize: 13 }}>
        <Shield size={14} style={{ display: 'inline', marginRight: 6, color: '#3b82f6' }} />
        Admins always have full access. Here you can grant specific permissions to regular village members for this match.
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
                onChange={e => { setSearch(e.target.value); setForm(f => ({ ...f, user_id: '' })); }}
              />
              {search && filteredMembers.length > 0 && (
                <div style={{ marginTop: 4, border: '1.5px solid var(--border)', borderRadius: 10, overflow: 'hidden', maxHeight: 200, overflowY: 'auto' }}>
                  {filteredMembers.slice(0, 8).map(m => (
                    <div
                      key={m.user_id}
                      onClick={() => { setForm(f => ({ ...f, user_id: m.user_id })); setSearch(m.full_name ?? m.user_id); }}
                      style={{
                        padding: '10px 14px', cursor: 'pointer', fontSize: 14, fontWeight: form.user_id === m.user_id ? 700 : 400,
                        background: form.user_id === m.user_id ? 'var(--primary)' : 'var(--background)',
                        color: form.user_id === m.user_id ? 'var(--primary-foreground)' : 'var(--foreground)',
                      }}
                    >
                      {m.full_name ?? m.user_id}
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
            <p style={{ margin: '0 0 14px', fontSize: 13, fontWeight: 600, color: 'var(--muted-foreground)' }}>
              Editing permissions for: <strong style={{ color: 'var(--foreground)' }}>{permMemberName(form.user_id)}</strong>
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8, marginBottom: 14 }}>
            {PERMISSION_LABELS.map(({ key, label }) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', cursor: 'pointer', background: (form as Record<string, unknown>)[key] ? '#22c55e15' : 'var(--background)', borderColor: (form as Record<string, unknown>)[key] ? '#22c55e' : 'var(--border)', fontSize: 13, fontWeight: 600, transition: 'all .15s' }}>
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
              <button onClick={() => { setEditingPermId(null); setForm({ user_id: '', can_manage_game: false, can_manage_teams: false, can_update_scores: true, can_add_commentary: true, can_upload_memories: false, can_control_timer: false }); }} style={{ flex: 1, padding: '10px 0', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--background)', fontWeight: 700, cursor: 'pointer' }}>
                Cancel
              </button>
            )}
            <button
              onClick={() => save.mutate()}
              disabled={!form.user_id || save.isPending}
              style={{ flex: 2, padding: '10px 0', borderRadius: 10, background: 'var(--primary)', color: 'var(--primary-foreground)', border: 'none', fontWeight: 700, cursor: 'pointer', opacity: !form.user_id ? 0.5 : 1 }}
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
          {permissions.length === 0 ? (
            <p style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>No special permissions assigned yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {permissions.map(perm => {
                const memberName = permMemberName(perm.user_id);
                const grantedLabels = PERMISSION_LABELS.filter(({ key }) => (perm as Record<string, unknown>)[key]).map(({ label }) => label);
                return (
                  <div key={perm.id} style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--muted)', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{memberName}</div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {grantedLabels.length > 0
                          ? grantedLabels.map(l => <Badge key={l} color="#22c55e" style={{ fontSize: 10 }}>{l}</Badge>)
                          : <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontStyle: 'italic' }}>View only</span>
                        }
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <IconBtn icon={<Edit2 size={12} />} onClick={() => startEdit(perm)} title="Edit" size={28} />
                      <IconBtn icon={<Trash2 size={12} />} onClick={() => revoke.mutate(perm.id)} color="#ef4444" title="Revoke" size={28} />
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
}> = ({ game, teams, scores, members }) => {
  const getTotal = (teamId: string) =>
    (teams.find(t => t.id === teamId)?.score_adjustment ?? 0) +
    scores.filter(s => s.team_id === teamId).reduce((sum, s) => sum + Number(s.points || 0), 0);

  const winner = game.winner_team_id
    ? teams.find(t => t.id === game.winner_team_id)
    : teams.reduce<TeamRow | null>((best, t) => !best || getTotal(t.id) > getTotal(best.id) ? t : best, null);
  const winnerColor = winner?.color_tag ?? '#eab308';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 560, margin: '0 auto' }}>
      {winner && (
        <div style={{
          padding: '32px 20px', borderRadius: 20, textAlign: 'center',
          background: `linear-gradient(135deg, ${winnerColor}20, ${winnerColor}05)`,
          border: `2px solid ${winnerColor}40`,
        }}>
          <div style={{ fontSize: 56, marginBottom: 8 }}>🏆</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted-foreground)', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: 6 }}>Winner</div>
          <div style={{ fontSize: 32, fontWeight: 900, color: winnerColor, letterSpacing: '-0.02em' }}>{winner.name}</div>
          {winner.captain_name && <div style={{ marginTop: 6, fontSize: 14, color: 'var(--muted-foreground)' }}>Captain: {winner.captain_name}</div>}
        </div>
      )}

      <Card>
        <div style={{ padding: '18px 20px' }}>
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>📊 Final Scores</h3>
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
                      <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginBottom: 4 }}>
                        {team.wickets ?? 0} wickets · {team.overs ?? 0} overs
                      </div>
                    )}
                    <div style={{ height: 6, borderRadius: 4, background: 'var(--muted)', overflow: 'hidden' }}>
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
          <h3 style={{ margin: '0 0 14px', fontWeight: 700, fontSize: 15 }}>📋 Match Summary</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--muted-foreground)' }}>Game Type</span>
              <span style={{ fontWeight: 600 }}>{gameEmoji(game.game_type)} {GAME_TYPES.find(g => g.value === game.game_type)?.label ?? game.game_type}</span>
            </div>
            {game.venue && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted-foreground)' }}>Venue</span><span style={{ fontWeight: 600 }}>{game.venue}</span></div>}
            {game.festival_date && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted-foreground)' }}>Date</span><span style={{ fontWeight: 600 }}>{new Date(game.festival_date).toLocaleDateString('en-IN')}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted-foreground)' }}>Total Events</span><span style={{ fontWeight: 600 }}>{scores.length}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted-foreground)' }}>Players</span><span style={{ fontWeight: 600 }}>{members.length}</span></div>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default GamesPage;