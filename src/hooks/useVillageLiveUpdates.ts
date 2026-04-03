import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';

type LiveTableConfig = {
  table: string;
  villageScoped?: boolean;
  queryPrefixes: string[];
};

const FAST_REFRESH_MS = 5_000;

const matchesQueryPrefix = (queryKey: unknown[], prefixes: string[]) =>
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
] as const;

export const useVillageLiveUpdates = () => {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const channelsRef = useRef<ReturnType<typeof supabase.channel>[]>([]);

  const villageId = currentVillage?.id ?? null;

  const liveConfigs = useMemo(
    () =>
      LIVE_TABLES.map((config) => ({
        ...config,
        channelName: villageId
          ? `live:${config.table}:${villageId}`
          : `live:${config.table}:global`,
      })),
    [villageId]
  );

  useEffect(() => {
    if (!user) return;

    channelsRef.current.forEach((channel) => {
      supabase.removeChannel(channel);
    });
    channelsRef.current = [];

    liveConfigs.forEach((config) => {
      const channel = supabase.channel(config.channelName);

      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: config.table,
          ...(config.villageScoped && villageId ? { filter: `village_id=eq.${villageId}` } : {}),
        },
        () => {
          queryClient.refetchQueries({
            predicate: (query) => matchesQueryPrefix(query.queryKey, config.queryPrefixes),
            type: 'active',
          });
        }
      );

      channel.subscribe();
      channelsRef.current.push(channel);
    });

    return () => {
      channelsRef.current.forEach((channel) => {
        supabase.removeChannel(channel);
      });
      channelsRef.current = [];
    };
  }, [liveConfigs, queryClient, user, villageId]);

  useEffect(() => {
    if (!user) return;

    const refreshActiveData = () => {
      if (document.hidden || !navigator.onLine) return;

      ACTIVE_REFRESH_QUERY_KEYS.forEach((queryKey) => {
        queryClient.refetchQueries({
          queryKey: [...queryKey],
          type: 'active',
        });
      });
    };

    const intervalId = window.setInterval(refreshActiveData, FAST_REFRESH_MS);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        refreshActiveData();
      }
    };

    window.addEventListener('focus', refreshActiveData);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshActiveData);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [queryClient, user]);
};
