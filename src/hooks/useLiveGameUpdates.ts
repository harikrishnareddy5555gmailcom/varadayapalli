import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';

interface UseLiveGameUpdatesOptions {
  villageId?: string | null;
  enabled: boolean; // True ONLY when on /games AND at least one match is live/active
}

/**
 * On-demand, event-driven Realtime channel for live Games scoring.
 *
 * - Opens ZERO sockets when the user is outside /games OR when no match is live.
 * - Patches React Query cache directly in memory whenever a score/timer/state write arrives
 *   (zero redundant HTTP polling or refetch storms on Supabase Free Tier).
 * - Immediately unsubscribes on unmount or when all matches finish.
 */
export const useLiveGameUpdates = ({ villageId, enabled }: UseLiveGameUpdatesOptions) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !villageId) return;

    const channelName = `live:games:${villageId}`;
    const channel = supabase.channel(channelName);

    const patchByGameId = (
      singleKey: string,
      listKey: string | null,
      payload: any
    ) => {
      const newRow = payload.new as Record<string, unknown> | null;
      const oldRow = payload.old as Record<string, unknown> | null;
      const gameId = String(newRow?.game_id ?? oldRow?.game_id ?? '');
      if (!gameId) return;

      if (payload.eventType === 'DELETE') {
        queryClient.setQueryData([singleKey, gameId], null);
        if (listKey) {
          queryClient.setQueriesData<Record<string, unknown>[]>(
            { queryKey: [listKey] },
            (old = []) => old.filter((row) => row.game_id !== gameId)
          );
        }
      } else if (newRow) {
        queryClient.setQueryData([singleKey, gameId], newRow);
        if (listKey) {
          queryClient.setQueriesData<Record<string, unknown>[]>(
            { queryKey: [listKey] },
            (old = []) => {
              const exists = old.some((row) => row.game_id === gameId);
              return exists
                ? old.map((row) => (row.game_id === gameId ? newRow : row))
                : [...old, newRow];
            }
          );
        }
      }
    };

    const patchListById = (singleKey: string, listKey: string | null, payload: any) => {
      const newRow = payload.new as Record<string, unknown> | null;
      const oldRow = payload.old as Record<string, unknown> | null;
      const gameId = String(newRow?.game_id ?? oldRow?.game_id ?? '');
      if (!gameId) return;

      const apply = (old: Record<string, unknown>[] = []) => {
        if (payload.eventType === 'DELETE') {
          return old.filter((row) => row.id !== oldRow?.id);
        }
        if (newRow) {
          const exists = old.some((row) => row.id === newRow.id);
          return exists
            ? old.map((row) => (row.id === newRow.id ? newRow : row))
            : [...old, newRow];
        }
        return old;
      };

      queryClient.setQueryData<Record<string, unknown>[]>([singleKey, gameId], apply);
      if (listKey) {
        queryClient.setQueriesData<Record<string, unknown>[]>({ queryKey: [listKey] }, apply);
      }
    };

    channel
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games', filter: `village_id=eq.${villageId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ['games'], refetchType: 'active' });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scores' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['game-scores'], refetchType: 'active' });
          queryClient.invalidateQueries({ queryKey: ['game-scores-all'], refetchType: 'active' });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_commentary' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['game-commentary'], refetchType: 'active' });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_kabaddi_states' },
        (payload) => patchByGameId('game-kabaddi-state', null, payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_cricket_states' },
        (payload) => patchByGameId('game-cricket-state', null, payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_timers' },
        (payload) => patchByGameId('game-timer', 'game-timers-all', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_teams' },
        (payload) => patchListById('game-teams', 'game-teams-all', payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_team_members' },
        (payload) => patchListById('game-team-members', null, payload)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'game_cricket_player_stats' },
        () => {
          queryClient.invalidateQueries({ queryKey: ['game-cricket-player-stats'], refetchType: 'active' });
        }
      );

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, queryClient, villageId]);
};
