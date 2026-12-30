import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useTranslation } from '@/contexts/LanguageContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { MessageSquare, Plus, X, Send, Loader2, ChevronDown, ChevronUp, Trash2, Heart, Flag } from 'lucide-react';
import { ReportModal } from '@/components/ReportModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { AppleEmoji, QUICK_EMOJI_ITEMS, formatInstaTime, parseCommentContent, buildCommentThreads, RichEmojiText } from '@/lib/commentUtils';

const DiscussionRepliesSection: React.FC<{
  discussionId: string;
  discussionAuthorId: string;
  isAdmin: boolean;
  onReport?: (params: { contentType: 'discussion_reply'; contentId: string; contentSnippet: string; reportedUserId?: string | null }) => void;
}> = ({ discussionId, discussionAuthorId, isAdmin, onReport }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [replyText, setReplyText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; authorName: string; rootReplyId: string } | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [visibleReplyCounts, setVisibleReplyCounts] = useState<Record<string, number>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const [likedReplyIds, setLikedReplyIds] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set<string>();
    try {
      const stored = localStorage.getItem(`vc_liked_discussion_replies_${user?.id || 'anon'}`);
      return stored ? new Set<string>(JSON.parse(stored)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });
  const [replyLikeCounts, setReplyLikeCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    try {
      const stored = localStorage.getItem(`vc_liked_discussion_replies_${user.id}`);
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr) && arr.length > 0) {
          setLikedReplyIds(prev => new Set([...prev, ...arr]));
        }
      }
    } catch {}
  }, [user?.id]);

  const { data: rawReplies = [], isLoading } = useQuery({
    queryKey: ['discussion-replies', discussionId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('discussion_replies')
        .select('*, profiles!discussion_replies_author_id_profiles_fkey(full_name, avatar_url)')
        .eq('discussion_id', discussionId)
        .order('created_at');
      return data ?? [];
    },
  });

  const replyThreads = useMemo(() => buildCommentThreads(rawReplies), [rawReplies]);

  const toggleReplyLike = (replyId: string) => {
    const isCurrentlyLiked = likedReplyIds.has(replyId);
    const willLike = !isCurrentlyLiked;

    setLikedReplyIds(prev => {
      const next = new Set(prev);
      if (willLike) next.add(replyId);
      else next.delete(replyId);
      try {
        localStorage.setItem(`vc_liked_discussion_replies_${user?.id || 'anon'}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    setReplyLikeCounts(prev => {
      const current = prev[replyId] ?? 0;
      return {
        ...prev,
        [replyId]: willLike ? current + 1 : Math.max(0, current - 1),
      };
    });
  };

  const addReply = useMutation({
    mutationFn: async () => {
      const trimmed = replyText.trim();
      if (!trimmed) throw new Error('Write a reply first');
      const finalContent = replyTo ? `@${replyTo.authorName} ${trimmed}` : trimmed;
      const { error } = await (supabase as any).from('discussion_replies').insert({
        discussion_id: discussionId,
        author_id: user!.id,
        content: finalContent,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      const activeRoot = replyTo?.rootReplyId;
      setReplyText('');
      setReplyTo(null);
      if (activeRoot) {
        setExpandedThreads(prev => ({ ...prev, [activeRoot]: true }));
      }
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
      queryClient.invalidateQueries({ queryKey: ['discussion-replies', discussionId] });
      toast.success('Reply added');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteReply = useMutation({
    mutationFn: async (replyId: string) => {
      const { error } = await (supabase as any).from('discussion_replies').delete().eq('id', replyId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
      queryClient.invalidateQueries({ queryKey: ['discussion-replies', discussionId] });
      toast.success('Reply deleted');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mt-3 pt-3 border-t border-border/40 animate-fade-in-up">
      {/* Replies List */}
      <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
        {isLoading ? (
          <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-primary" /></div>
        ) : replyThreads.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-2">No replies yet. Start the conversation! 💬</p>
        ) : (
          replyThreads.map((thread) => {
            const authorName = thread.profiles?.full_name || 'Member';
            const parsed = parseCommentContent(thread.content);
            const isTopicStarter = thread.author_id === discussionAuthorId;
            const isLiked = likedReplyIds.has(thread.id);
            const canDel = thread.author_id === user?.id || isAdmin;
            const isExpanded = !!expandedThreads[thread.id];
            const replyCount = thread.replies.length;
            const currentReplyLimit = visibleReplyCounts[thread.id] ?? 5;
            const visibleReplies = thread.replies.slice(0, currentReplyLimit);
            const remainingReplies = replyCount - currentReplyLimit;

            return (
              <div key={thread.id} className="py-1.5 border-b border-border/20 last:border-b-0">
                {/* Top-level Root Reply */}
                <div className="flex gap-2.5 items-start group">
                  <Avatar className="w-7 h-7 sm:w-8 sm:h-8 flex-shrink-0 mt-0.5 ring-1 ring-border/40">
                    <AvatarImage src={thread.profiles?.avatar_url ?? ''} />
                    <AvatarFallback className="text-[11px] bg-primary/15 text-primary font-bold">
                      {authorName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="leading-snug">
                      <span className="text-xs font-bold text-foreground mr-1.5">{authorName}</span>
                      <span className="text-[11px] text-muted-foreground mr-1.5 font-normal">
                        {formatInstaTime(thread.created_at)}
                      </span>
                      {isTopicStarter && (
                        <span className="text-[10px] font-medium text-primary mr-1.5">
                          • Topic Starter
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-foreground/95 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                      <RichEmojiText text={parsed.body || thread.content} />
                    </p>

                    <div className="flex items-center gap-3 mt-1 text-[11px] font-semibold text-muted-foreground">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo({ id: thread.id, authorName, rootReplyId: thread.id });
                          setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                          setTimeout(() => {
                            inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            inputRef.current?.focus();
                          }, 80);
                        }}
                        className="hover:text-primary transition-colors"
                      >
                        Reply
                      </button>
                      {canDel && (
                        <button
                          type="button"
                          onClick={() => deleteReply.mutate(thread.id)}
                          className="hover:text-destructive text-muted-foreground/60 transition-colors"
                          title="Delete reply"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                      {user && user.id !== thread.author_id && (
                        <button
                          type="button"
                          onClick={() => onReport?.({
                            contentType: 'discussion_reply',
                            contentId: thread.id,
                            contentSnippet: thread.content,
                            reportedUserId: thread.author_id,
                          })}
                          className="hover:text-red-500 text-muted-foreground/60 transition-colors"
                          title="Report reply"
                        >
                          <Flag size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleReplyLike(thread.id)}
                    className="text-muted-foreground hover:text-destructive p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                    title="Like reply"
                  >
                    <Heart
                      size={13}
                      className={isLiked ? "fill-destructive text-destructive" : ""}
                    />
                    {(replyLikeCounts[thread.id] ?? 0) > 0 && (
                      <span className="text-[10px] text-muted-foreground font-semibold leading-none">
                        {replyLikeCounts[thread.id]}
                      </span>
                    )}
                  </button>
                </div>

                {/* Nested Sub-replies */}
                {replyCount > 0 && (
                  <div className="pl-9 sm:pl-10 mt-1.5">
                    {!isExpanded ? (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                          setVisibleReplyCounts(prev => ({ ...prev, [thread.id]: Math.min(5, replyCount) }));
                        }}
                        className="flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-primary py-1 transition-colors"
                      >
                        <span className="w-5 h-[1.5px] bg-muted-foreground/40" />
                        <span>View {replyCount} {replyCount === 1 ? 'reply' : 'replies'}</span>
                      </button>
                    ) : (
                      <div className="space-y-2 mt-1">
                        {visibleReplies.map((reply) => {
                          const replyAuthor = reply.profiles?.full_name || 'Member';
                          const replyParsed = parseCommentContent(reply.content);
                          const isReplyLiked = likedReplyIds.has(reply.id);
                          const canDelReply = reply.author_id === user?.id || isAdmin;

                          return (
                            <div key={reply.id} className="flex gap-2 items-start group">
                              <Avatar className="w-6 h-6 flex-shrink-0 mt-0.5 ring-1 ring-border/30">
                                <AvatarImage src={reply.profiles?.avatar_url ?? ''} />
                                <AvatarFallback className="text-[10px] bg-primary/10 text-primary font-bold">
                                  {replyAuthor.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>

                              <div className="flex-1 min-w-0">
                                <div className="leading-snug">
                                  <span className="text-xs font-bold text-foreground mr-1.5">{replyAuthor}</span>
                                  <span className="text-[11px] text-muted-foreground mr-1.5 font-normal">
                                    {formatInstaTime(reply.created_at)}
                                  </span>
                                  {reply.author_id === discussionAuthorId && (
                                    <span className="text-[10px] font-medium text-primary mr-1.5">
                                      • Topic Starter
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-foreground/95 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                  <RichEmojiText text={replyParsed.body || reply.content} />
                                </p>

                                <div className="flex items-center gap-3 mt-1 text-[11px] font-semibold text-muted-foreground">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo({ id: reply.id, authorName: replyAuthor, rootReplyId: thread.id });
                                      setTimeout(() => {
                                        inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                        inputRef.current?.focus();
                                      }, 80);
                                    }}
                                    className="hover:text-primary transition-colors"
                                  >
                                    Reply
                                  </button>
                                  {canDelReply && (
                                    <button
                                      type="button"
                                      onClick={() => deleteReply.mutate(reply.id)}
                                      className="hover:text-destructive text-muted-foreground/60 transition-colors"
                                      title="Delete reply"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                  {user && user.id !== reply.author_id && (
                                    <button
                                      type="button"
                                      onClick={() => onReport?.({
                                        contentType: 'discussion_reply',
                                        contentId: reply.id,
                                        contentSnippet: reply.content,
                                        reportedUserId: reply.author_id,
                                      })}
                                      className="hover:text-red-500 text-muted-foreground/60 transition-colors"
                                      title="Report reply"
                                    >
                                      <Flag size={11} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => toggleReplyLike(reply.id)}
                                className="text-muted-foreground hover:text-destructive p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                                title="Like reply"
                              >
                                <Heart
                                  size={12}
                                  className={isReplyLiked ? "fill-destructive text-destructive" : ""}
                                />
                                {(replyLikeCounts[reply.id] ?? 0) > 0 && (
                                  <span className="text-[9px] text-muted-foreground font-semibold leading-none">
                                    {replyLikeCounts[reply.id]}
                                  </span>
                                )}
                              </button>
                            </div>
                          );
                        })}

                        <div className="flex items-center gap-3 pt-1">
                          {remainingReplies > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setVisibleReplyCounts(prev => ({
                                  ...prev,
                                  [thread.id]: Math.min(replyCount, currentReplyLimit + 5),
                                }));
                              }}
                              className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary py-0.5 transition-colors"
                            >
                              <span className="w-4 h-[1.5px] bg-muted-foreground/40" />
                              <span>View {Math.min(5, remainingReplies)} more {remainingReplies === 1 ? 'reply' : 'replies'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedThreads(prev => ({ ...prev, [thread.id]: false }))}
                            className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary py-0.5 transition-colors"
                          >
                            <span className="w-4 h-[1.5px] bg-muted-foreground/40" />
                            <span>Hide replies</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* WhatsApp / Apple Styled Quick Emoji Reaction Bar */}
      <div className="flex items-center justify-between px-2 py-1.5 my-2 border-t border-border/30 overflow-x-auto no-scrollbar gap-1 bg-muted/20 rounded-xl">
        {QUICK_EMOJI_ITEMS.map((item) => (
          <button
            key={item.char}
            type="button"
            onClick={() => {
              setReplyText(prev => prev + item.char);
              inputRef.current?.focus();
            }}
            className="p-1 rounded-full hover:scale-125 active:scale-95 transition-transform flex items-center justify-center shrink-0"
            title={`Add ${item.title}`}
          >
            <AppleEmoji char={item.char} code={item.code} size={22} alt={item.title} />
          </button>
        ))}
      </div>

      {/* Reply-to targeting badge */}
      {replyTo && (
        <div className="mb-2 flex items-center justify-between bg-primary/10 border border-primary/20 rounded-full px-3 py-1 text-xs text-primary shadow-sm animate-in fade-in slide-in-from-bottom-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] opacity-75 shrink-0">Replying to</span>
            <span className="font-semibold truncate text-[11px]">@{replyTo.authorName}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="hover:text-destructive transition-colors p-0.5"
            title="Cancel reply"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Reply Input */}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={replyText}
          onChange={e => setReplyText(e.target.value)}
          placeholder={replyTo ? `Reply to @${replyTo.authorName}…` : 'Write a reply…'}
          className="flex-1 bg-muted/60 rounded-full px-4 py-2 text-xs outline-none focus:ring-2 focus:ring-primary/40 text-foreground placeholder:text-muted-foreground border border-border/40"
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              addReply.mutate();
            }
          }}
        />
        <button
          type="button"
          onClick={() => addReply.mutate()}
          disabled={!replyText.trim() || addReply.isPending}
          className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 transition-colors shrink-0"
        >
          {addReply.isPending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} className="ml-0.5" />}
        </button>
      </div>
    </div>
  );
};

const DiscussionsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleteDiscussionId, setDeleteDiscussionId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    contentType: 'discussion' | 'discussion_reply';
    contentId: string;
    contentSnippet: string;
    reportedUserId?: string | null;
  } | null>(null);

  const { data: discussions = [], isLoading } = useQuery({
    queryKey: ['discussions', currentVillage?.id],
    enabled: !!currentVillage,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('discussions')
        .select('*, profiles!discussions_author_id_profiles_fkey(full_name, avatar_url), discussion_replies(id)')
        .eq('village_id', currentVillage!.id)
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const createDiscussion = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('Title is required');
      const { error } = await (supabase as any).from('discussions').insert({
        village_id: currentVillage!.id,
        author_id: user!.id,
        title,
        body: body || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setShowForm(false); setTitle(''); setBody('');
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
      toast.success('Discussion started!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteDiscussion = useMutation({
    mutationFn: async (id: string) => {
      await (supabase as any).from('discussion_replies').delete().eq('discussion_id', id);
      const { error } = await (supabase as any).from('discussions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      setDeleteDiscussionId(null);
      if (expanded === deleteDiscussionId) setExpanded(null);
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
      toast.success('Discussion deleted');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteTarget = (discussions as any[]).find((d: any) => d.id === deleteDiscussionId);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-accent/20 rounded-xl flex items-center justify-center">
            <MessageSquare size={20} className="text-accent-foreground" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">{t('discussionsTitle')}</h1>
            <p className="text-xs text-muted-foreground">{t('discussionsSub')}</p>
          </div>
        </div>
        <Button size="sm" className="btn-primary-gradient" onClick={() => setShowForm(!showForm)}>
          {showForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
          {showForm ? t('cancel') : t('newTopic')}
        </Button>
      </div>

      {/* Create Form */}
      {showForm && (
        <div className="vcp-card p-5 mb-5 animate-fade-in-up">
          <h3 className="font-semibold text-foreground mb-4">{t('startDiscussion')}</h3>
          <div className="space-y-3">
            <div>
              <Label className="text-sm">{t('title')} *</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="What do you want to discuss?" className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">{t('description')} ({t('optional')})</Label>
              <Textarea value={body} onChange={e => setBody(e.target.value)} placeholder="Add more context..." className="mt-1 resize-none" rows={3} />
            </div>
            <Button className="btn-primary-gradient w-full" onClick={() => createDiscussion.mutate()} disabled={createDiscussion.isPending}>
              {createDiscussion.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              {t('postDiscussion')}
            </Button>
          </div>
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : (discussions as any[]).length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">💬</div>
          <p className="font-medium text-foreground">{t('noDiscussionsYet')}</p>
          <p className="text-sm text-muted-foreground mt-1">{t('beFirstDiscuss')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(discussions as any[]).map((d: any) => {
            const isOpen = expanded === d.id;
            const replyCount = d.discussion_replies?.length ?? 0;
            return (
              <div key={d.id} className="vcp-card p-4">
                <div className="flex gap-3">
                  <Avatar className="w-9 h-9 flex-shrink-0">
                    <AvatarFallback className="bg-primary/15 text-primary font-bold text-sm">
                      {d.profiles?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-sm text-foreground">{d.title}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {d.profiles?.full_name} · {formatDistanceToNow(new Date(d.created_at), { addSuffix: true })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {user && user.id !== d.author_id && (
                          <button
                            onClick={() => setReportTarget({
                              contentType: 'discussion',
                              contentId: d.id,
                              contentSnippet: d.title + (d.body ? ': ' + d.body : ''),
                              reportedUserId: d.author_id,
                            })}
                            className="p-1 rounded text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors flex-shrink-0"
                            title="Report discussion"
                          >
                            <Flag size={14} />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => setDeleteDiscussionId(d.id)}
                            className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors flex-shrink-0"
                            title="Delete discussion"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    {d.body && <p className="text-sm text-muted-foreground mt-2 leading-relaxed"><RichEmojiText text={d.body} /></p>}

                    <button
                      onClick={() => setExpanded(isOpen ? null : d.id)}
                      className="flex items-center gap-1 text-xs text-primary mt-2 hover:underline"
                    >
                      {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                    </button>

                    {isOpen && (
                      <DiscussionRepliesSection
                        discussionId={d.id}
                        discussionAuthorId={d.author_id}
                        isAdmin={isAdmin}
                        onReport={setReportTarget}
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteDiscussionId} onOpenChange={open => !open && setDeleteDiscussionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteDiscussion')}</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently delete "<strong>{deleteTarget?.title}</strong>" and all its replies. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteDiscussionId && deleteDiscussion.mutate(deleteDiscussionId)}
              disabled={deleteDiscussion.isPending}
            >
              {deleteDiscussion.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              {t('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {reportTarget && (
        <ReportModal
          isOpen={!!reportTarget}
          onClose={() => setReportTarget(null)}
          contentType={reportTarget.contentType}
          contentId={reportTarget.contentId}
          contentSnippet={reportTarget.contentSnippet}
          reportedUserId={reportTarget.reportedUserId}
        />
      )}
    </div>
  );
};

export default DiscussionsPage;
