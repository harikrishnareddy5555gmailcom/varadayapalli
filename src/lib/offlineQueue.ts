import { supabase } from '@/services/supabaseService';
import { toast } from 'sonner';

export interface OfflineMutation {
  id: string;
  type: 'like' | 'comment';
  payload: any;
  createdAt: number;
}

const OFFLINE_QUEUE_KEY = 'vc-offline-queue:v1';

export function getOfflineQueue(): OfflineMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineMutation[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {}
}

export function addToOfflineQueue(type: 'like' | 'comment', payload: any) {
  const queue = getOfflineQueue();
  const newItem: OfflineMutation = {
    id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    type,
    payload,
    createdAt: Date.now(),
  };

  // If liking, we can overwrite any pending like for the same post to prevent duplicate sync issues
  if (type === 'like') {
    const filtered = queue.filter(
      (item) => !(item.type === 'like' && item.payload.postId === payload.postId)
    );
    filtered.push(newItem);
    saveOfflineQueue(filtered);
  } else {
    queue.push(newItem);
    saveOfflineQueue(queue);
  }

  toast.info('Offline: Action queued. It will sync automatically when connection returns.');
}

async function executeMutation(item: OfflineMutation): Promise<boolean> {
  const sb = supabase as any;
  try {
    if (item.type === 'like') {
      const { postId, userId, shouldLike } = item.payload;
      if (shouldLike) {
        const { error } = await sb
          .from('likes')
          .upsert({ post_id: postId, user_id: userId }, { onConflict: 'post_id,user_id', ignoreDuplicates: false });
        if (error) throw error;
      } else {
        const { error } = await sb
          .from('likes')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', userId);
        if (error) throw error;
      }
    } else if (item.type === 'comment') {
      const { postId, authorId, content } = item.payload;
      const { error } = await sb
        .from('comments')
        .insert({ post_id: postId, author_id: authorId, content });
      if (error) throw error;
    }
    return true;
  } catch (error) {
    console.error('Failed to sync offline item:', item, error);
    return false;
  }
}

export async function processOfflineQueue(queryClient: any, villageId?: string): Promise<number> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return 0;

  let syncedCount = 0;
  const remaining: OfflineMutation[] = [];

  for (const item of queue) {
    const success = await executeMutation(item);
    if (success) {
      syncedCount += 1;
    } else {
      remaining.push(item);
    }
  }

  saveOfflineQueue(remaining);

  if (syncedCount > 0) {
    toast.success(`Synced ${syncedCount} offline updates!`);
    if (queryClient) {
      if (villageId) {
        queryClient.invalidateQueries({ queryKey: ['posts', villageId] });
      } else {
        queryClient.invalidateQueries({ queryKey: ['posts'] });
      }
    }
  }

  return syncedCount;
}

export function registerOfflineSync(queryClient: any, getVillageId: () => string | undefined) {
  if (typeof window === 'undefined') return () => {};

  const handleOnline = () => {
    void processOfflineQueue(queryClient, getVillageId());
  };

  window.addEventListener('online', handleOnline);
  return () => {
    window.removeEventListener('online', handleOnline);
  };
}
