import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  hasVillageStatusFeature,
  subscribeVillageStatusFeatureAvailable,
  subscribeVillageStatusFeatureUnavailable,
} from '@/lib/villageStatusFeature';

type LiveTableConfig = {
  table: string;
  villageScoped?: boolean;
  queryPrefixes: string[];
};

const FAST_REFRESH_MS = 2 * 60_000;
const REALTIME_FALLBACK_REFRESH_MS = 10 * 60_000;
const INVALIDATION_DEBOUNCE_MS = 1000;
const INVALIDATION_JITTER_MS = 1000;

const REALTIME_MANAGED_KEYS = new Set([
  'games',
  'game-timer',
  'game-timers-all',
  'game-teams',
  'game-teams-all',
  'game-team-members',
  'game-scores',
  'game-scores-all',
  'game-commentary',
  'game-permissions',
  'game-kabaddi-state',
  'game-cricket-state',
  'game-cricket-player-stats',
  'game-memories',
  'team-messages'
]);

const matchesQueryPrefix = (queryKey: readonly unknown[], prefixes: string[]) =>
  prefixes.includes(String(queryKey[0] ?? ''));

const LIVE_TABLES: LiveTableConfig[] = [
  {
    table: 'posts',
    villageScoped: true,
    queryPrefixes: ['posts', 'stats-posts-week', 'stats-activity', 'posts-count'],
  },
  {
    table: 'comments',
    queryPrefixes: ['posts', 'comments', 'stats-activity'],
  },
  {
    table: 'complaints',
    villageScoped: true,
    queryPrefixes: ['complaints', 'map-complaints', 'stats-complaints', 'stats-activity'],
  },
  {
    table: 'polls',
    villageScoped: true,
    queryPrefixes: ['polls'],
  },
  {
    table: 'poll_votes',
    queryPrefixes: ['all-votes', 'my-votes', 'vote-details', 'polls'],
  },
  {
    table: 'villages',
    queryPrefixes: ['villages', 'map-businesses', 'map-complaints', 'village-payment'],
  },
  {
    table: 'events',
    villageScoped: true,
    queryPrefixes: ['events', 'stats-events'],
  },
  {
    table: 'event_programs',
    queryPrefixes: ['events', 'event-programs'],
  },
  {
    table: 'discussions',
    villageScoped: true,
    queryPrefixes: ['discussions', 'stats-activity'],
  },
  {
    table: 'discussion_replies',
    queryPrefixes: ['discussions', 'discussion-replies'],
  },
  {
    table: 'projects',
    villageScoped: true,
    queryPrefixes: ['projects'],
  },
  {
    table: 'project_updates',
    queryPrefixes: ['projects', 'project-updates'],
  },
  {
    table: 'teams',
    villageScoped: true,
    queryPrefixes: ['teams'],
  },
  {
    table: 'team_tasks',
    queryPrefixes: ['teams', 'team-tasks'],
  },
  {
    table: 'team_members',
    queryPrefixes: ['teams', 'team-members', 'village-users'],
  },
  {
    table: 'businesses',
    villageScoped: true,
    queryPrefixes: ['businesses', 'map-businesses'],
  },
  {
    table: 'profiles',
    villageScoped: true,
    queryPrefixes: [
      'members',
      'all-users',
      'pending-users',
      'active-users-count',
      'village-users',
      'stats-members',
      'notifications',
      'teams',
      'team-members',
      'discussions',
      'events',
      'projects',
      'posts',
      'businesses',
      'memories',
    ],
  },
  {
    table: 'user_roles',
    queryPrefixes: ['all-users', 'pending-users', 'active-users-count', 'v-admin-roles', 'aperms', 'all-perms'],
  },
  {
    table: 'memories',
    villageScoped: true,
    queryPrefixes: ['memories', 'memory-comments'],
  },
  {
    table: 'village_statuses',
    villageScoped: true,
    queryPrefixes: ['village-statuses', 'notifications'],
  },
  {
    table: 'village_status_views',
    queryPrefixes: ['village-statuses'],
  },
  {
    table: 'village_status_reactions',
    queryPrefixes: ['village-statuses'],
  },
  {
    table: 'village_status_hidden_users',
    queryPrefixes: ['village-statuses', 'village-status-hidden-ids'],
  },
  {
    table: 'village_notification_settings',
    queryPrefixes: ['village-notification-settings', 'notifications'],
  },
  {
    table: 'memory_comments',
    queryPrefixes: ['memories', 'memory-comments'],
  },
  {
    table: 'donations',
    villageScoped: true,
    queryPrefixes: ['dons', 'total-donations-count', 'stats-donations'],
  },
  {
    table: 'expenses',
    villageScoped: true,
    queryPrefixes: ['exps'],
  },
  {
    table: 'donation_campaigns',
    villageScoped: true,
    queryPrefixes: ['camps', 'dons', 'exps'],
  },
  {
    table: 'games',
    villageScoped: true,
    queryPrefixes: ['games'],
  },
  {
    table: 'game_teams',
    queryPrefixes: ['games', 'game-teams', 'game-teams-all'],
  },
  {
    table: 'game_team_members',
    queryPrefixes: ['games', 'game-team-members'],
  },
  {
    table: 'scores',
    queryPrefixes: ['games', 'game-scores', 'game-scores-all'],
  },
  {
    table: 'game_commentary',
    queryPrefixes: ['game-commentary'],
  },
  {
    table: 'game_permissions',
    queryPrefixes: ['game-permissions'],
  },
  {
    table: 'game_timers',
    queryPrefixes: ['games', 'game-timer', 'game-timers-all'],
  },
  {
    table: 'game_kabaddi_states',
    queryPrefixes: ['game-kabaddi-state'],
  },
  {
    table: 'game_cricket_states',
    queryPrefixes: ['game-cricket-state'],
  },
  {
    table: 'game_cricket_player_stats',
    queryPrefixes: ['game-cricket-player-stats'],
  },
  {
    table: 'game_memories',
    queryPrefixes: ['game-memories'],
  },
];

const ACTIVE_REFRESH_QUERY_KEYS = [
  ['posts'],
  ['comments'],
  ['complaints'],
  ['polls'],
  ['all-votes'],
  ['my-votes'],
  ['vote-details'],
  ['villages'],
  ['notifications'],
  ['discussions'],
  ['discussion-replies'],
  ['events'],
  ['event-programs'],
  ['projects'],
  ['project-updates'],
  ['teams'],
  ['team-tasks'],
  ['team-members'],
  ['businesses'],
  ['members'],
  ['memories'],
  ['memory-comments'],
  ['village-statuses'],
  ['village-notification-settings'],
  ['dons'],
  ['exps'],
  ['camps'],
  ['all-users'],
  ['pending-users'],
  ['active-users-count'],
  ['stats-members'],
  ['stats-posts-week'],
  ['stats-complaints'],
  ['stats-events'],
  ['stats-donations'],
  ['stats-activity'],
  ['games'],
  ['game-teams'],
  ['game-teams-all'],
  ['game-team-members'],
  ['game-scores'],
  ['game-scores-all'],
  ['game-commentary'],
  ['game-permissions'],
  ['game-timer'],
  ['game-timers-all'],
  ['game-kabaddi-state'],
  ['game-cricket-state'],
  ['game-cricket-player-stats'],
  ['game-memories'],
] as const;

export const useVillageLiveUpdates = () => {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);
  const [statusFeatureAvailable, setStatusFeatureAvailable] = useState(() => hasVillageStatusFeature());

  const villageId = currentVillage?.id ?? null;

  useEffect(() => {
    const offUnavailable = subscribeVillageStatusFeatureUnavailable(() => setStatusFeatureAvailable(false));
    const offAvailable = subscribeVillageStatusFeatureAvailable(() => setStatusFeatureAvailable(true));
    return () => {
      offUnavailable();
      offAvailable();
    };
  }, []);

  const liveConfigs = useMemo(
    () =>
      LIVE_TABLES
        .filter((config) => statusFeatureAvailable || !config.table.startsWith('village_status'))
        .map((config) => ({
          ...config,
          channelName: villageId
            ? `live:${config.table}:${villageId}`
            : `live:${config.table}:global`,
        })),
    [statusFeatureAvailable, villageId]
  );

  useEffect(() => {
    if (!user) return;

    channelsRef.current.forEach((ch) => {
      supabase.removeChannel(ch);
    });
    channelsRef.current = [];

    // Coalesce bursty realtime events with debounce + jitter to prevent thundering herd
    const pendingPrefixes = new Set<string>();
    let flushTimer: number | null = null;

    const scheduleInvalidation = (prefixes: string[]) => {
      for (const prefix of prefixes) {
        pendingPrefixes.add(prefix);
      }
      if (flushTimer !== null) return;
      const delay = INVALIDATION_DEBOUNCE_MS + Math.floor(Math.random() * INVALIDATION_JITTER_MS);
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        if (pendingPrefixes.size === 0) return;
        const batch = Array.from(pendingPrefixes);
        pendingPrefixes.clear();
        queryClient.invalidateQueries({
          predicate: (query) => matchesQueryPrefix(query.queryKey, batch),
          refetchType: 'active',
        });
      }, delay);
    };

    const channelName = villageId ? `live:all:${villageId}` : 'live:all:global';
    const channel = supabase.channel(channelName);

    liveConfigs.forEach((config) => {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: config.table,
          ...(config.villageScoped && villageId ? { filter: `village_id=eq.${villageId}` } : {}),
        },
        (payload) => {
          const newRow = payload.new as Record<string, unknown> | null;
          const oldRow = payload.old as Record<string, unknown> | null;
          const gameId = String(newRow?.game_id ?? oldRow?.game_id ?? '');

          if (config.table === 'game_kabaddi_states' && gameId) {
            if (payload.eventType === 'DELETE') {
              queryClient.setQueryData(['game-kabaddi-state', gameId], null);
            } else if (newRow) {
              queryClient.setQueryData(['game-kabaddi-state', gameId], newRow);
            }
            return;
          }

          if (config.table === 'game_timers' && gameId) {
            if (payload.eventType === 'DELETE') {
              queryClient.setQueryData(['game-timer', gameId], null);
              queryClient.setQueriesData<Record<string, unknown>[]>({ queryKey: ['game-timers-all'] }, (old = []) =>
                old.filter((row) => row.game_id !== gameId)
              );
            } else if (newRow) {
              queryClient.setQueryData(['game-timer', gameId], newRow);
              queryClient.setQueriesData<Record<string, unknown>[]>({ queryKey: ['game-timers-all'] }, (old = []) => {
                const exists = old.some((row) => row.game_id === gameId);
                return exists
                  ? old.map((row) => row.game_id === gameId ? newRow : row)
                  : [...old, newRow];
              });
            }
            return;
          }

          if (config.table === 'game_teams' && gameId) {
            if (payload.eventType === 'DELETE') {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-teams', gameId], (old = []) =>
                old.filter((row) => row.id !== oldRow?.id)
              );
              queryClient.setQueriesData<Record<string, unknown>[]>({ queryKey: ['game-teams-all'] }, (old = []) =>
                old.filter((row) => row.id !== oldRow?.id)
              );
            } else if (newRow) {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-teams', gameId], (old = []) => {
                const exists = old.some((row) => row.id === newRow.id);
                return exists ? old.map((row) => row.id === newRow.id ? newRow : row) : [...old, newRow];
              });
              queryClient.setQueriesData<Record<string, unknown>[]>({ queryKey: ['game-teams-all'] }, (old = []) => {
                const exists = old.some((row) => row.id === newRow.id);
                return exists ? old.map((row) => row.id === newRow.id ? newRow : row) : [...old, newRow];
              });
            }
            return;
          }

          if (config.table === 'game_team_members' && gameId) {
            if (payload.eventType === 'DELETE') {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-team-members', gameId], (old = []) =>
                old.filter((row) => row.id !== oldRow?.id)
              );
            } else if (newRow) {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-team-members', gameId], (old = []) => {
                const exists = old.some((row) => row.id === newRow.id);
                return exists ? old.map((row) => row.id === newRow.id ? newRow : row) : [...old, newRow];
              });
            }
            return;
          }

          if (config.table === 'game_memories' && gameId) {
            if (payload.eventType === 'DELETE') {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-memories', gameId], (old = []) =>
                old.filter((row) => row.id !== oldRow?.id)
              );
            } else if (newRow) {
              queryClient.setQueryData<Record<string, unknown>[]>(['game-memories', gameId], (old = []) => {
                const exists = old.some((row) => row.id === newRow.id);
                const next = exists ? old.map((row) => row.id === newRow.id ? newRow : row) : [newRow, ...old];
                return next;
              });
            }
            return;
          }

          if (config.table === 'poll_votes') {
            const newVote = newRow as any;
            const oldVote = oldRow as any;
            const pollId = String(newVote?.poll_id ?? oldVote?.poll_id ?? '');

            if (pollId) {
              const uId = String(newVote?.user_id ?? oldVote?.user_id ?? '');

              queryClient.setQueriesData<any[]>({ queryKey: ['all-votes'] }, (old = []) => {
                if (payload.eventType === 'DELETE') {
                  return old.filter(v => !(v.poll_id === pollId && v.user_id === uId));
                }
                if (payload.eventType === 'INSERT' && newVote) {
                  const exists = old.some(v => v.poll_id === pollId && v.user_id === uId);
                  if (exists) {
                    return old.map(v => (v.poll_id === pollId && v.user_id === uId) ? newVote : v);
                  }
                  return [...old, newVote];
                }
                return old;
              });

              if (uId === user?.id) {
                queryClient.setQueriesData<any[]>({ queryKey: ['my-votes'] }, (old = []) => {
                  if (payload.eventType === 'DELETE') {
                    return old.filter(v => v.poll_id !== pollId);
                  }
                  if (payload.eventType === 'INSERT' && newVote) {
                    const exists = old.some(v => v.poll_id === pollId);
                    if (exists) {
                      return old.map(v => v.poll_id === pollId ? newVote : v);
                    }
                    return [...old, newVote];
                  }
                  return old;
                });
              }

              queryClient.invalidateQueries({
                queryKey: ['vote-details'],
                refetchType: 'none'
              });
            }
            return;
          }

          scheduleInvalidation(config.queryPrefixes);
        }
      );
    });

    channel.subscribe((status) => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('supabase-realtime-state', {
          detail: { channel: channelName, status }
        }));
      }
    });

    channelsRef.current.push(channel);

    return () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      pendingPrefixes.clear();
      supabase.removeChannel(channel);
      channelsRef.current = [];
    };
  }, [liveConfigs, queryClient, user, villageId]);

  useEffect(() => {
    if (!user) return;

    let lastConnectedRefreshAt = 0;
    let lastRecoveryAt = 0;
    let recoveryTimer: number | null = null;
    const RECOVERY_COOLDOWN_MS = 60_000;

    const refreshActiveData = (force = false) => {
      if (document.hidden || !navigator.onLine) return;

      const isSocketConnected = typeof supabase.realtime?.isConnected === 'function'
        ? supabase.realtime.isConnected()
        : false;

      // When Realtime WebSocket is healthy, only run a slow safety-net reconcile every 10 minutes
      // instead of polling all active queries every 60s across 100-1000+ users.
      const now = Date.now();
      if (!force && isSocketConnected) {
        if (lastConnectedRefreshAt > 0 && now - lastConnectedRefreshAt < REALTIME_FALLBACK_REFRESH_MS) {
          return;
        }
        lastConnectedRefreshAt = now;
      }

      const keysToRefresh = ACTIVE_REFRESH_QUERY_KEYS.filter((queryKey) => {
        if (!statusFeatureAvailable && queryKey[0] === 'village-statuses') return false;
        if (!force && isSocketConnected && REALTIME_MANAGED_KEYS.has(String(queryKey[0]))) {
          return false;
        }
        return true;
      });

      // Stagger batch slightly so connected tabs don't fire simultaneously
      const jitterDelay = Math.floor(Math.random() * 2000);
      window.setTimeout(() => {
        if (document.hidden || !navigator.onLine) return;
        keysToRefresh.forEach((queryKey) => {
          queryClient.refetchQueries({
            queryKey: [...queryKey],
            type: 'active',
          });
        });
      }, jitterDelay);
    };

    const scheduleRecoverySync = () => {
      if (document.hidden || !navigator.onLine) return;
      const now = Date.now();
      if (lastRecoveryAt > 0 && now - lastRecoveryAt < RECOVERY_COOLDOWN_MS) return;
      lastRecoveryAt = now;
      if (recoveryTimer !== null) return;
      const jitterDelay = 1000 + Math.floor(Math.random() * 2000);
      recoveryTimer = window.setTimeout(() => {
        recoveryTimer = null;
        refreshActiveData(true);
      }, jitterDelay);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) scheduleRecoverySync();
    };

    const intervalId = window.setInterval(() => refreshActiveData(false), FAST_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', scheduleRecoverySync);

    return () => {
      window.clearInterval(intervalId);
      if (recoveryTimer !== null) {
        window.clearTimeout(recoveryTimer);
        recoveryTimer = null;
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', scheduleRecoverySync);
    };
  }, [queryClient, statusFeatureAvailable, user]);
};
