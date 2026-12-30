import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from '@/contexts/LanguageContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow, isPast } from 'date-fns';
import {
  BarChart2, Plus, Trash2, CheckCircle, Clock, Users, X, Loader2, VoteIcon, TrendingUp, Flag
} from 'lucide-react';
import { ReportModal } from '@/components/ReportModal';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useSearchParams } from 'react-router-dom';
import { broadcastVillageNotification, buildNotificationPath } from '@/lib/notifications';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';

interface Poll {
  id: string;
  question: string;
  options: { text: string }[];
  is_active: boolean;
  ends_at: string | null;
  created_at: string;
  created_by: string;
  profiles: { full_name: string; avatar_url: string | null } | null;
}

interface PollVote {
  poll_id: string;
  user_id: string;
  option_index: number;
}

// Animated bar for poll results
const AnimatedBar: React.FC<{ pct: number; isMyChoice: boolean; isWinner: boolean }> = ({ pct, isMyChoice, isWinner }) => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setWidth(pct), 80);
    return () => clearTimeout(timer);
  }, [pct]);

  return (
    <div
      className={cn(
        "absolute inset-y-0 left-0 rounded-2xl transition-all duration-1000 ease-out border-r border-black/5 shadow-[inset_0_2px_4px_rgba(255,255,255,0.45)]",
        isMyChoice
          ? "bg-gradient-to-r from-primary/70 to-primary/35 dark:from-primary/45 dark:to-primary/20"
          : isWinner
          ? "bg-gradient-to-r from-emerald-500/70 to-emerald-500/35 dark:from-emerald-500/45 dark:to-emerald-500/20"
          : "bg-gradient-to-r from-slate-400/75 to-slate-300/40 dark:from-slate-700/80 dark:to-slate-800/40"
      )}
      style={{
        width: `${width}%`,
        backgroundImage: `linear-gradient(to bottom, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 50%, rgba(0,0,0,0.1) 100%), repeating-linear-gradient(45deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 8px, transparent 8px, transparent 16px)`
      }}
    />
  );
};

const PollsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const qc = useQueryClient();
  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';
  const isSuperAdmin = role === 'super_admin';

  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [endsAt, setEndsAt] = useState('');
  const [reportTarget, setReportTarget] = useState<{
    contentType: 'poll';
    contentId: string;
    contentSnippet: string;
    reportedUserId?: string | null;
  } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [reactions, setReactions] = useState<{
    id: string;
    pollId: string;
    optionIndex: number;
    x: number;
    y: number;
    emoji: string;
    xOffset: number;
    xOffsetFar: number;
    rotMid: number;
    rotEnd: number;
    scale: number;
    duration: number;
  }[]>([]);

  useOverlayBackNavigation(showCreate, () => setShowCreate(false), 'poll-create');

  const { data: polls = [], isLoading } = useQuery({
    queryKey: ['polls', currentVillage?.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('polls')
        .select('*, profiles!polls_created_by_fkey(full_name, avatar_url)')
        .eq('village_id', currentVillage!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Poll[];
    },
    enabled: !!currentVillage?.id,
  });

  const { data: myVotes = [] } = useQuery({
    queryKey: ['my-votes', currentVillage?.id, user?.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('poll_votes')
        .select('poll_id, option_index')
        .eq('user_id', user!.id);
      return (data ?? []) as PollVote[];
    },
    enabled: !!user?.id,
  });

  const { data: allVotes = [] } = useQuery({
    queryKey: ['all-votes', currentVillage?.id],
    queryFn: async () => {
      const pollIds = polls.map(p => p.id);
      if (!pollIds.length) return [];
      const { data } = await (supabase as any)
        .from('poll_votes')
        .select('poll_id, option_index, user_id')
        .in('poll_id', pollIds);
      return (data ?? []) as PollVote[];
    },
    enabled: polls.length > 0,
  });

  const { data: voteDetails = [] } = useQuery({
    queryKey: ['vote-details', currentVillage?.id],
    queryFn: async () => {
      const pollIds = polls.map(p => p.id);
      if (!pollIds.length) return [];
      const { data } = await (supabase as any)
        .from('poll_votes')
        .select('poll_id, option_index, user_id, profiles!poll_votes_user_id_fkey(full_name, avatar_url)')
        .in('poll_id', pollIds);
      return (data ?? []) as any[];
    },
    enabled: polls.length > 0 && isSuperAdmin,
  });

  const createPollMutation = useMutation({
    mutationFn: async () => {
      const validOptions = options.filter(o => o.trim());
      if (!question.trim()) throw new Error('Question is required');
      if (validOptions.length < 2) throw new Error('At least 2 options required');
      const { data, error } = await (supabase as any).from('polls').insert({
        village_id: currentVillage!.id,
        created_by: user!.id,
        question: question.trim(),
        options: validOptions.map(text => ({ text: text.trim() })),
        is_active: true,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      }).select('id, question').single();
      if (error) throw error;
      await broadcastVillageNotification({
        villageId: currentVillage!.id,
        title: 'New poll is live',
        message: `${profile?.full_name ?? 'An admin'} created a poll: "${data.question}"`,
        type: 'general',
        actionUrl: buildNotificationPath('/polls', 'poll', data.id),
        referenceId: data.id,
        excludeUserId: user!.id,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['polls'] });
      toast.success('Poll created!');
      setShowCreate(false);
      setQuestion('');
      setOptions(['', '']);
      setEndsAt('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const voteMutation = useMutation({
    mutationFn: async ({ pollId, optionIndex }: { pollId: string; optionIndex: number }) => {
      // Remove old vote if exists
      await (supabase as any)
        .from('poll_votes')
        .delete()
        .eq('poll_id', pollId)
        .eq('user_id', user!.id);

      // Insert new vote
      const { error } = await (supabase as any).from('poll_votes').insert({
        poll_id: pollId,
        user_id: user!.id,
        option_index: optionIndex,
      });
      if (error) throw error;
    },
    onMutate: async ({ pollId, optionIndex }) => {
      // Cancel outgoing queries
      await qc.cancelQueries({ queryKey: ['my-votes', currentVillage?.id, user?.id] });
      await qc.cancelQueries({ queryKey: ['all-votes', currentVillage?.id] });

      // Snapshot old data
      const oldMyVotes = qc.getQueryData(['my-votes', currentVillage?.id, user?.id]) as PollVote[];
      const oldAllVotes = qc.getQueryData(['all-votes', currentVillage?.id]) as PollVote[];

      // Optimistically update my votes
      const newMyVotes = oldMyVotes?.filter(v => v.poll_id !== pollId) ?? [];
      newMyVotes.push({ poll_id: pollId, user_id: user!.id, option_index: optionIndex });
      qc.setQueryData(['my-votes', currentVillage?.id, user?.id], newMyVotes);

      // Optimistically update all votes
      const newAllVotes = (oldAllVotes ?? []).filter(v => !(v.poll_id === pollId && v.user_id === user!.id));
      newAllVotes.push({ poll_id: pollId, user_id: user!.id, option_index: optionIndex });
      qc.setQueryData(['all-votes', currentVillage?.id], newAllVotes);

      return { oldMyVotes, oldAllVotes };
    },
    onSuccess: () => {
      // Soft sync in background - no refetch needed
      qc.invalidateQueries({ queryKey: ['vote-details', currentVillage?.id] });
      toast.success('Vote recorded! ✅');
    },
    onError: (_error, _variables, context) => {
      // Revert on error
      if (context?.oldMyVotes) {
        qc.setQueryData(['my-votes', currentVillage?.id, user?.id], context.oldMyVotes);
      }
      if (context?.oldAllVotes) {
        qc.setQueryData(['all-votes', currentVillage?.id], context.oldAllVotes);
      }
      toast.error('Vote failed. Please try again.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('polls').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['polls'] }); toast.success('Poll deleted'); },
  });

  const getVotesForPoll = (pollId: string) => allVotes.filter(v => v.poll_id === pollId);
  const getMyVote = (pollId: string) => myVotes.find(v => v.poll_id === pollId);
  const getPollClosed = (poll: Poll) => !poll.is_active || (poll.ends_at ? isPast(new Date(poll.ends_at)) : false);

  React.useEffect(() => {
    const targetPollId = searchParams.get('poll');
    if (!targetPollId || !polls.some((poll) => poll.id === targetPollId)) return;

    window.requestAnimationFrame(() => {
      document.getElementById(`poll-${targetPollId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('poll');
    setSearchParams(nextParams, { replace: true });
  }, [polls, searchParams, setSearchParams]);

  return (
    <div className="p-4 lg:p-6 max-w-2xl mx-auto space-y-4 relative">
      <style>{`
        @keyframes floatUp3D {
          0% {
            transform: translate3d(0, 0, 0) scale(0.3) rotate(0deg);
            opacity: 0;
          }
          15% {
            opacity: 1;
            transform: translate3d(var(--x-offset), -30px, 30px) scale(var(--scale)) rotate(var(--rot-mid));
          }
          100% {
            transform: translate3d(var(--x-offset-far), -180px, 100px) scale(0.4) rotate(var(--rot-end));
            opacity: 0;
          }
        }
        .animate-float-3d {
          position: absolute;
          pointer-events: none;
          font-size: 1.75rem;
          animation: floatUp3D var(--duration) cubic-bezier(0.1, 0.8, 0.3, 1) forwards;
          will-change: transform, opacity;
          z-index: 50;
        }
      `}</style>
      {/* Header */}
      <div className="overflow-hidden rounded-[28px] border border-primary/15 bg-[linear-gradient(135deg,rgba(19,78,45,0.96),rgba(22,101,52,0.88)_52%,rgba(180,123,26,0.80))] p-5 text-white shadow-[0_18px_50px_rgba(20,63,41,0.18)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-white/85 mb-3">
              <TrendingUp size={12} />
              {t('communityVoice')}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{t('pollsTitle')}</h1>
            <p className="text-sm text-white/70 mt-1">{t('pollsSub')}</p>
          </div>
          {isAdmin && (
            <Button size="sm" className="bg-white/15 border border-white/25 text-white hover:bg-white/25 rounded-full px-4" onClick={() => setShowCreate(true)}>
              <Plus size={14} className="mr-1.5" />{t('createPoll')}
            </Button>
          )}
        </div>
        {polls.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-2.5 text-center">
              <p className="text-xl font-bold text-white">{polls.length}</p>
              <p className="text-[11px] text-white/60 uppercase tracking-wide mt-0.5">{t('total')}</p>
            </div>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-2.5 text-center">
              <p className="text-xl font-bold text-white">{polls.filter(p => !getPollClosed(p)).length}</p>
              <p className="text-[11px] text-white/60 uppercase tracking-wide mt-0.5">{t('active')}</p>
            </div>
            <div className="rounded-2xl border border-white/14 bg-white/10 px-3 py-2.5 text-center">
              <p className="text-xl font-bold text-white">{allVotes.length}</p>
              <p className="text-[11px] text-white/60 uppercase tracking-wide mt-0.5">{t('votes')}</p>
            </div>
          </div>
        )}
      </div>

      {/* Create Poll Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('createPoll')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium">{t('question')} <span className="text-destructive">*</span></Label>
              <Input
                placeholder="What do you want to ask?"
                value={question}
                onChange={e => setQuestion(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium">{t('optionsLabel')} (min 2) <span className="text-destructive">*</span></Label>
              {options.map((opt, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    placeholder={`Option ${i + 1}`}
                    value={opt}
                    onChange={e => setOptions(prev => prev.map((o, idx) => idx === i ? e.target.value : o))}
                  />
                  {options.length > 2 && (
                    <button onClick={() => setOptions(prev => prev.filter((_, idx) => idx !== i))} className="text-destructive hover:text-destructive/80">
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
              {options.length < 6 && (
                <button onClick={() => setOptions(prev => [...prev, ''])} className="text-sm text-primary hover:underline">+ {t('add')} option</button>
              )}
            </div>
            <div>
              <Label className="text-sm font-medium">End Date/Time <span className="text-muted-foreground text-xs font-normal">({t('optional')})</span></Label>
              <Input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} className="mt-1.5" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>{t('cancel')}</Button>
            <Button className="btn-primary-gradient" onClick={() => createPollMutation.mutate()} loading={createPollMutation.isPending} loadingText="Creating Poll...">
              {t('createPoll')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Polls List */}
      {isLoading ? (
        Array.from({ length: 3 }).map((_, i) => <div key={i} className="vcp-card h-40 animate-pulse" />)
      ) : polls.length === 0 ? (
        <div className="vcp-card p-12 text-center">
          <BarChart2 size={40} className="mx-auto mb-3 text-muted-foreground/40" />
          <p className="text-muted-foreground text-sm">{t('noPollsYet')}</p>
          {isAdmin && <p className="text-muted-foreground/60 text-xs mt-1">Create a poll to get village opinions!</p>}
        </div>
      ) : (
        polls.map(poll => {
          const pollVotes = getVotesForPoll(poll.id);
          const myVote = getMyVote(poll.id);
          const totalVotes = pollVotes.length;
          const isClosed = getPollClosed(poll);
          const hasVoted = !!myVote;
          const showResults = hasVoted || isClosed;
          // find the winning option index
          const voteCounts = (poll.options as { text: string }[]).map((_, i) => pollVotes.filter(v => v.option_index === i).length);
          const maxVotes = Math.max(...voteCounts, 0);

          return (
            <div
              key={poll.id}
              id={`poll-${poll.id}`}
              className={cn(
                "rounded-[28px] border border-border/70 bg-card/95 shadow-[0_16px_40px_rgba(20,63,41,0.08)] scroll-mt-24 transition-all relative",
                isClosed && "opacity-80",
                searchParams.get('poll') === poll.id && "ring-2 ring-primary/40 shadow-lg"
              )}
            >
              {/* Poll Header */}
              <div className={cn(
                "px-5 py-4 border-b border-border/60 rounded-t-[27px]",
                isClosed
                  ? "bg-muted/30"
                  : "bg-[radial-gradient(circle_at_top_right,_rgba(34,197,94,0.06),_transparent_50%)]"
              )}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <Avatar className="w-9 h-9 ring-2 ring-white/70 shadow-sm flex-shrink-0">
                      <AvatarImage src={poll.profiles?.avatar_url ?? ''} />
                      <AvatarFallback className="text-primary font-bold text-xs" style={{ backgroundColor: 'hsla(var(--primary), 0.15)' }}>
                        {poll.profiles?.full_name?.charAt(0) ?? 'A'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{poll.profiles?.full_name}</p>
                      <p className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(poll.created_at), { addSuffix: true })}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
                      isClosed
                        ? "bg-muted/60 text-muted-foreground"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                    )}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", isClosed ? "bg-muted-foreground" : "bg-emerald-500 animate-pulse")} />
                      {isClosed ? t('closed') : t('active')}
                    </span>
                    {isAdmin && (
                      <button onClick={() => deleteMutation.mutate(poll.id)} className="text-muted-foreground hover:text-destructive p-1.5 rounded-full hover:bg-destructive/10 transition-colors" title="Delete poll">
                        <Trash2 size={14} />
                      </button>
                    )}
                    {user && user.id !== poll.created_by && (
                      <button
                        onClick={() => setReportTarget({
                          contentType: 'poll',
                          contentId: poll.id,
                          contentSnippet: poll.question,
                          reportedUserId: poll.created_by,
                        })}
                        className="text-muted-foreground hover:text-red-500 p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors"
                        title="Report poll"
                      >
                        <Flag size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="mt-3 font-semibold text-foreground text-base leading-snug">{poll.question}</h3>
              </div>

              {/* Options with animated bar graphs */}
              <div className="p-5 space-y-3">
                {(poll.options as { text: string }[]).map((opt, i) => {
                  const votes = voteCounts[i];
                  const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
                  const isMyChoice = myVote?.option_index === i;
                  const isWinner = showResults && votes === maxVotes && votes > 0;

                  return (
                    <button
                      key={i}
                      onClick={(e) => {
                        if (isClosed || voteMutation.isPending) return;
                        
                        // Mutate
                        voteMutation.mutate({ pollId: poll.id, optionIndex: i });

                        // Spawn 3D floating reactions
                        const rect = e.currentTarget.getBoundingClientRect();
                        const clickX = e.clientX - rect.left;
                        const clickY = e.clientY - rect.top;

                        const newReactions = Array.from({ length: 6 }).map(() => {
                          const id = Math.random().toString(36).substring(2) + Date.now();
                          const emojiList = ['👍', '🎉', '🔥', '❤️', '🗳️', '🚀', '🌟', '👏', '🥳'];
                          const emoji = emojiList[Math.floor(Math.random() * emojiList.length)];
                          
                          return {
                            id,
                            pollId: poll.id,
                            optionIndex: i,
                            x: clickX + (Math.random() * 40 - 20),
                            y: clickY + (Math.random() * 20 - 10),
                            emoji,
                            xOffset: Math.random() * 100 - 50,
                            xOffsetFar: Math.random() * 200 - 100,
                            rotMid: Math.random() * 60 - 30,
                            rotEnd: Math.random() * 180 - 90,
                            scale: 0.9 + Math.random() * 0.5,
                            duration: 1.1 + Math.random() * 0.5,
                          };
                        });

                        setReactions(prev => [...prev, ...newReactions]);
                        newReactions.forEach(r => {
                          setTimeout(() => {
                            setReactions(prev => prev.filter(item => item.id !== r.id));
                          }, 1700);
                        });
                      }}
                      disabled={isClosed || voteMutation.isPending}
                      className={cn(
                        "w-full text-left rounded-2xl relative transition-all group border-b-4 border-r border-black/10 shadow-sm",
                        !isClosed 
                          ? "hover:-translate-y-[2px] hover:shadow-md cursor-pointer active:translate-y-[2px] active:border-b-2 active:shadow-inner" 
                          : "cursor-default",
                        isMyChoice
                          ? "ring-2 ring-primary border-primary/50 shadow-[0_4px_12px_rgba(34,197,94,0.15)]"
                          : !isClosed ? "hover:ring-1 hover:ring-primary/30" : "",
                      )}
                      style={{
                        backgroundColor: isMyChoice ? 'hsla(var(--primary), 0.03)' : undefined
                      }}
                    >
                      {/* Background + animated fill */}
                      <div 
                        className="absolute inset-0 rounded-2xl border-b border-r border-black/5" 
                        style={{
                          backgroundColor: isMyChoice 
                            ? 'hsla(var(--primary), 0.08)' 
                            : 'hsla(var(--muted), 0.4)'
                        }}
                      />
                      {showResults && (
                        <AnimatedBar
                          pct={pct}
                          isMyChoice={isMyChoice}
                          isWinner={isWinner}
                        />
                      )}

                      {/* Content */}
                      <div className="relative flex items-center justify-between px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isMyChoice ? (
                            <CheckCircle size={16} className="text-primary flex-shrink-0" />
                          ) : showResults ? (
                            <span className={cn(
                              "h-4 w-4 rounded-full border-2 flex-shrink-0 transition-colors",
                              "border-muted-foreground/30"
                            )} />
                          ) : (
                            <span className="h-4 w-4 rounded-full border-2 border-border flex-shrink-0" />
                          )}
                          <span className={cn(
                            "text-sm font-medium truncate",
                            isMyChoice ? "text-primary" : "text-foreground"
                          )}>{opt.text}</span>
                          {isWinner && <span className="text-xs">🏆</span>}
                        </div>
                        {showResults && (
                          <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                            <span className={cn(
                              "text-sm font-bold",
                              isMyChoice ? "text-primary" : "text-foreground"
                            )}>{pct}%</span>
                            <span className="text-xs text-muted-foreground">{votes}</span>
                          </div>
                        )}
                      </div>

                      {/* Floating dynamic emoji particles */}
                      {reactions
                        .filter(r => r.pollId === poll.id && r.optionIndex === i)
                        .map(r => (
                          <span
                            key={r.id}
                            className="animate-float-3d"
                            style={{
                              left: `${r.x}px`,
                              top: `${r.y}px`,
                              '--x-offset': `${r.xOffset}px`,
                              '--x-offset-far': `${r.xOffsetFar}px`,
                              '--rot-mid': `${r.rotMid}deg`,
                              '--rot-end': `${r.rotEnd}deg`,
                              '--scale': r.scale,
                              '--duration': `${r.duration}s`,
                            } as React.CSSProperties}
                          >
                            {r.emoji}
                          </span>
                        ))}

                      {/* Super admin voter list */}
                      {isSuperAdmin && showResults && votes > 0 && (
                        <div className="relative px-4 pb-3 -mt-1">
                          <div className="flex flex-wrap gap-1.5">
                            {voteDetails
                              .filter(v => v.poll_id === poll.id && v.option_index === i)
                              .map((voter: any, idx: number) => (
                                <span key={voter.id || voter.user_id || `voter-${idx}`} className="text-[11px] text-primary px-2 py-0.5 rounded-full" style={{ backgroundColor: 'hsla(var(--primary), 0.1)' }}>
                                  {voter.profiles?.full_name || 'Village Member'}
                                </span>
                              ))}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Footer */}
              <div className="px-5 pb-4 -mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5 rounded-full bg-muted/50 px-2.5 py-1.5">
                  <Users size={11} />
                  {totalVotes} {t('votes')}
                </span>
                {poll.ends_at && (
                  <span className="flex items-center gap-1.5 rounded-full bg-muted/50 px-2.5 py-1.5">
                    <Clock size={11} />
                    {isClosed ? t('closed') : `Ends ${formatDistanceToNow(new Date(poll.ends_at), { addSuffix: true })}`}
                  </span>
                )}
                {!isClosed && (
                  <span className="ml-auto text-primary font-semibold">
                    {hasVoted ? '✓ Vote cast — tap to change' : 'Tap to vote'}
                  </span>
                )}
              </div>
            </div>
          );
        })
      )}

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

export default PollsPage;
