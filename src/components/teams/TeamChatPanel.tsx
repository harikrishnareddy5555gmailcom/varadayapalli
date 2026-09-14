import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  MessageCircle, Send, Trash2, Loader2, X, ChevronDown
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { format, isToday, isYesterday } from 'date-fns';
import { cn } from '@/lib/utils';
import { sendTeamMembersNotification } from '@/lib/notifications';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Message {
  id: string;
  team_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles: { full_name: string } | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatMsgTime(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return format(d, 'HH:mm');
  if (isYesterday(d)) return `Yesterday ${format(d, 'HH:mm')}`;
  return format(d, 'dd MMM, HH:mm');
}

function dateSeparatorLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  return format(d, 'dd MMMM yyyy');
}

function isSameDay(a: string, b: string) {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

// Avatar color based on user id (consistent per user)
const AVATAR_COLORS = [
  'bg-purple-100 text-purple-800',
  'bg-teal-100 text-teal-800',
  'bg-amber-100 text-amber-800',
  'bg-pink-100 text-pink-800',
  'bg-blue-100 text-blue-800',
  'bg-green-100 text-green-800',
];
function avatarColor(userId: string) {
  let n = 0;
  for (let i = 0; i < userId.length; i++) n += userId.charCodeAt(i);
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}

// ── TeamChatPanel ─────────────────────────────────────────────────────────────

interface TeamChatPanelProps {
  team: { id: string; name: string; village_id?: string };
  isAdmin: boolean;
}

export const TeamChatPanel: React.FC<TeamChatPanelProps> = ({ team, isAdmin }) => {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Fetch messages ──────────────────────────────────────────────────────────

  const { data: messages = [], isLoading } = useQuery<Message[]>({
    queryKey: ['team-messages', team.id],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('team_messages')
        .select('*, profiles(full_name)')
        .eq('team_id', team.id)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return [...(data ?? [])].reverse();
    },
  });

  // ── Realtime subscription ───────────────────────────────────────────────────

  useEffect(() => {
    const channel = (supabase as any)
      .channel(`team-chat-${team.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'team_messages',
          filter: `team_id=eq.${team.id}`,
        },
        async (payload: any) => {
          // Fetch the full message with profile join
          const { data } = await (supabase as any)
            .from('team_messages')
            .select('*, profiles(full_name)')
            .eq('id', payload.new.id)
            .single();

          if (data) {
            queryClient.setQueryData<Message[]>(
              ['team-messages', team.id],
              (old = []) => old.some((message) => message.id === data.id) ? old : [...old, data].slice(-100)
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'team_messages',
          filter: `team_id=eq.${team.id}`,
        },
        (payload: any) => {
          queryClient.setQueryData<Message[]>(
            ['team-messages', team.id],
            (old = []) => old.filter((m) => m.id !== payload.old.id)
          );
        }
      )
      .subscribe();

    return () => {
      (supabase as any).removeChannel(channel);
    };
  }, [team.id, queryClient]);

  // ── Auto-scroll to bottom on new messages ──────────────────────────────────

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      setShowScrollBtn(true);
    }
  }, [messages.length]);

  // Scroll to bottom on first load
  useEffect(() => {
    if (!isLoading) {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'instant' }), 50);
    }
  }, [isLoading]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setShowScrollBtn(!nearBottom);
  };

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowScrollBtn(false);
  };

  // ── Send message ────────────────────────────────────────────────────────────

  const sendMessage = useMutation({
    mutationFn: async (content: string) => {
      if (!content.trim()) return;
      const { error } = await (supabase as any).from('team_messages').insert({
        team_id: team.id,
        user_id: user!.id,
        content: content.trim(),
      });
      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      const targetVillageId = team.village_id || currentVillage?.id || '';
      if (targetVillageId) {
        sendTeamMembersNotification({
          teamId: team.id,
          villageId: targetVillageId,
          title: `💬 ${team.name}: New Message`,
          message: variables.trim().substring(0, 100),
          type: 'general',
          actionUrl: `/teams?team=${team.id}&tab=chat`,
          excludeUserId: user!.id,
        }).catch(err => console.warn('Failed to send team chat notification:', err));
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSend = () => {
    if (!text.trim()) return;
    sendMessage.mutate(text);
    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // ── Delete message ──────────────────────────────────────────────────────────

//   const deleteMessage = useMutation({
//     mutationFn: async (id: string) => {
//       const { error } = await (supabase as any).from('team_messages').delete().eq('id', id);
//       if (error) throw error;
//     },
//     onError: (e: Error) => toast.error(e.message),
//   });

const deleteMessage = useMutation({
  mutationFn: async (id: string) => {
    const { error } = await (supabase as any)
      .from('team_messages')
      .delete()
      .eq('id', id);
    if (error) throw new Error(error.message);
    return id;
  },
  onSuccess: (deletedId) => {
    // Optimistically remove from cache immediately
    queryClient.setQueryData<Message[]>(
      ['team-messages', team.id],
      (old = []) => old.filter((m) => m.id !== deletedId)
    );
    toast.success('Message deleted');
  },
  onError: (e: Error) => {
    toast.error(`Could not delete: ${e.message}`);
  },
});


  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="mt-4 pt-4 border-t border-border flex flex-col gap-2">

      {/* Header */}
      <div className="flex items-center gap-1.5">
        <MessageCircle size={13} className="text-primary" />
        <h5 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Group Chat
        </h5>
        <span className="text-[10px] text-muted-foreground ml-auto">
          {messages.length} message{messages.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Message list */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative flex flex-col gap-1 overflow-y-auto max-h-80 pr-1 scroll-smooth"
        style={{ minHeight: 120 }}
      >
        {isLoading ? (
          <div className="flex justify-center items-center py-8">
            <Loader2 size={18} className="animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2">
            <MessageCircle size={28} className="text-muted-foreground/30" />
            <p className="text-xs text-muted-foreground">No messages yet. Say something!</p>
          </div>
        ) : (
          <>
            {messages.map((msg, i) => {
              const isOwn = msg.user_id === user?.id;
              const canDelete = isOwn || isAdmin;
              const prevMsg = messages[i - 1];
              const showDate = !prevMsg || !isSameDay(prevMsg.created_at, msg.created_at);
              const showAvatar = !prevMsg || prevMsg.user_id !== msg.user_id || showDate;
              const name = msg.profiles?.full_name ?? 'Unknown';
              const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

              return (
                <React.Fragment key={msg.id}>
                  {/* Date separator */}
                  {showDate && (
                    <div className="flex items-center gap-2 my-2">
                      <div className="flex-1 h-px bg-border" />
                      <span className="text-[10px] text-muted-foreground px-2 flex-shrink-0">
                        {dateSeparatorLabel(msg.created_at)}
                      </span>
                      <div className="flex-1 h-px bg-border" />
                    </div>
                  )}

                  {/* Message bubble */}
                  <div className={cn('flex items-end gap-2 group', isOwn ? 'flex-row-reverse' : 'flex-row')}>

                    {/* Avatar — only on first in a run */}
                    <div className="w-7 flex-shrink-0 flex items-end mb-0.5">
                      {showAvatar && !isOwn && (
                        <Avatar className="w-7 h-7">
                          <AvatarFallback className={cn('text-[10px] font-bold', avatarColor(msg.user_id))}>
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                      )}
                    </div>

                    <div className={cn('flex flex-col max-w-[72%]', isOwn ? 'items-end' : 'items-start')}>
                      {/* Sender name (only on first in run, other user only) */}
                      {showAvatar && !isOwn && (
                        <span className="text-[10px] font-semibold text-muted-foreground mb-0.5 ml-1">
                          {name}
                        </span>
                      )}

                      <div className="flex items-end gap-1.5">
                        {/* Delete button — appears on hover */}
                        {canDelete && (
                            <button
                                onClick={() => {
                                if (deleteMessage.isPending) return;
                                deleteMessage.mutate(msg.id);
                                }}
                                className={cn(
                                'opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 mb-1',
                                deleteMessage.isPending
                                    ? 'text-muted-foreground cursor-wait'
                                    : 'text-muted-foreground hover:text-destructive',
                                isOwn ? 'order-first' : 'order-last'
                                )}
                                title="Delete message"
                            >
                                {deleteMessage.isPending
                                ? <Loader2 size={10} className="animate-spin" />
                                : <Trash2 size={10} />
                                }
                            </button>
                            )}

                        {/* Bubble */}
                        <div
                          className={cn(
                            'rounded-2xl px-3 py-2 text-xs leading-relaxed break-words',
                            isOwn
                              ? 'bg-primary text-primary-foreground rounded-br-sm'
                              : 'bg-muted text-foreground rounded-bl-sm'
                          )}
                        >
                          {msg.content}
                        </div>
                      </div>

                      {/* Timestamp */}
                      <span className="text-[9px] text-muted-foreground mt-0.5 mx-1">
                        {formatMsgTime(msg.created_at)}
                      </span>
                    </div>

                    {/* Own avatar spacer */}
                    {isOwn && <div className="w-7 flex-shrink-0" />}
                  </div>
                </React.Fragment>
              );
            })}
            <div ref={bottomRef} />
          </>
        )}

        {/* Scroll to bottom button */}
        {showScrollBtn && (
          <button
            onClick={scrollToBottom}
            className="sticky bottom-2 self-center bg-primary text-primary-foreground rounded-full p-1.5 shadow-sm hover:opacity-90 transition-opacity"
          >
            <ChevronDown size={14} />
          </button>
        )}
      </div>

      {/* Input bar */}
      <div className="flex items-center gap-2 pt-1">
        <Avatar className="w-6 h-6 flex-shrink-0">
          <AvatarFallback className={cn('text-[9px] font-bold', user ? avatarColor(user.id) : '')}>
            {user?.email?.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message…"
          className="flex-1 h-8 text-sm rounded-full bg-muted border-0 focus-visible:ring-1 focus-visible:ring-primary/50"
          maxLength={1000}
          disabled={sendMessage.isPending}
        />
        <Button
          size="icon"
          className="h-8 w-8 rounded-full btn-primary-gradient flex-shrink-0"
          onClick={handleSend}
          disabled={!text.trim() || sendMessage.isPending}
        >
          {sendMessage.isPending
            ? <Loader2 size={14} className="animate-spin" />
            : <Send size={14} />}
        </Button>
      </div>
    </div>
  );
};

export default TeamChatPanel;
