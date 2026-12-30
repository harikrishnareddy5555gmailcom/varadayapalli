import React, { useState } from 'react';
import { useTranslation } from '@/contexts/LanguageContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  Calendar, Plus, X, MapPin, Clock, Loader2, Users, Pencil, Trash2,
  ChevronDown, ChevronUp, ListChecks, Bell, BellOff, Flag
} from 'lucide-react';
import { ReportModal } from '@/components/ReportModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { writeAuditLog } from '@/lib/auditLog';
import {
  formatIndiaDateForInput,
  formatIndiaDateParts,
  formatIndiaDateTimeRange,
  formatIndiaTimeForInput,
  formatTimeValue12Hour,
  parseIndiaDateTimeToIso,
} from '@/lib/dateTime';
import { broadcastVillageNotification, notifyAdminsNewEvent } from '@/lib/notifications';
import {
  isEventMuted,
  isAllEventsMuted,
  toggleEventMute,
  toggleAllEventsMute,
  syncUserEventMutes,
} from '@/lib/eventNotificationPreferences';

export type EventStatus = 'upcoming' | 'ongoing' | 'past';

export function getEventStatus(eventDate: string | Date, endDate?: string | Date | null): EventStatus {
  const now = Date.now();
  const start = new Date(eventDate).getTime();
  const end = endDate ? new Date(endDate).getTime() : start + 3 * 60 * 60 * 1000;

  if (now < start) return 'upcoming';
  if (now >= start && now <= end) return 'ongoing';
  return 'past';
}

interface Event {
  id: string;
  title: string;

  description: string | null;
  event_date: string;
  end_date: string | null;
  location_tag: string | null;
  created_by: string;
  village_id: string;
  profiles?: { full_name: string } | null;
}

interface EventProgram {
  id: string;
  event_id: string;
  title: string;
  description: string | null;
  start_time: string | null;
  end_time: string | null;
  created_by: string;
}

// ---- Program sub-panel ----
const ProgramsPanel: React.FC<{ event: Event; isAdmin: boolean; userId: string }> = ({ event, isAdmin, userId }) => {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const { currentVillage } = useVillage();

  const { data: programs = [], isLoading } = useQuery({
    queryKey: ['event-programs', event.id],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('event_programs')
        .select('*')
        .eq('event_id', event.id)
        .order('start_time', { ascending: true });
      return (data ?? []) as EventProgram[];
    },
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('Program title required');
      const { error } = await (supabase as any).from('event_programs').insert({
        event_id: event.id,
        village_id: currentVillage!.id,
        title: title.trim(),
        description: desc.trim() || null,
        start_time: startTime || null,
        end_time: endTime || null,
        created_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle(''); setDesc(''); setStartTime(''); setEndTime(''); setShowForm(false);
      qc.invalidateQueries({ queryKey: ['event-programs', event.id] });
      toast.success('Program added!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('event_programs').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['event-programs', event.id] }),
  });

  return (
    <div className="mt-3 pt-3 border-t border-border">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
          <ListChecks size={12} /> {t('programsSchedule')}
        </span>
        {isAdmin && (
          <button
            onClick={() => setShowForm(f => !f)}
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            <Plus size={11} /> {t('addProgram')}
          </button>
        )}
      </div>

      {showForm && isAdmin && (
        <div className="bg-muted/40 rounded-xl p-3 mb-3 space-y-2 border border-border">
          <div>
            <Label className="text-xs">{t('programTitle')} *</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('programTitlePlaceholder')} className="mt-1 h-8 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">{t('startTime')}</Label>
              <Input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} className="mt-1 h-8 text-sm" />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {startTime ? formatTimeValue12Hour(startTime) : t('ampmPreview')}
              </p>
            </div>
            <div>
              <Label className="text-xs">{t('endTime')}</Label>
              <Input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className="mt-1 h-8 text-sm" />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {endTime ? formatTimeValue12Hour(endTime) : t('optionalEndTime')}
              </p>
            </div>
          </div>
          <div>
            <Label className="text-xs">{t('description')}</Label>
            <Textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder={t('detailsPlaceholder')} className="mt-1 text-sm resize-none" rows={2} />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1 h-8 text-xs" onClick={() => setShowForm(false)}>{t('cancel')}</Button>
            <Button size="sm" className="btn-primary-gradient flex-1 h-8 text-xs" onClick={() => addMutation.mutate()} loading={addMutation.isPending} loadingText="Saving...">
              {t('save')}
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-2"><Loader2 size={14} className="animate-spin text-muted-foreground" /></div>
      ) : programs.length === 0 ? (
        <p className="text-xs text-muted-foreground italic py-1">{t('noProgramsYet')}</p>
      ) : (
        <div className="space-y-1.5">
          {programs.map(p => (
            <div key={p.id} className="flex items-start gap-2 bg-primary/5 rounded-lg px-3 py-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-foreground">{p.title}</span>
                  {(p.start_time || p.end_time) && (
                    <span className="text-xs text-primary/80 flex items-center gap-0.5">
                      <Clock size={10} />
                      {p.start_time}{p.end_time ? ` – ${p.end_time}` : ''}
                    </span>
                  )}
                </div>
                {p.description && <p className="text-xs text-muted-foreground mt-0.5">{p.description}</p>}
              </div>
              {isAdmin && (
                <button onClick={() => deleteMutation.mutate(p.id)} className="text-muted-foreground hover:text-destructive p-0.5 flex-shrink-0">
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---- Main Page ----
const EventsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, role, profile } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [endEventDate, setEndEventDate] = useState('');
  const [endEventTime, setEndEventTime] = useState('');
  const [location, setLocation] = useState('');

  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editLocation, setEditLocation] = useState('');

  const [deleteEventId, setDeleteEventId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [reportTarget, setReportTarget] = useState<{
    contentType: 'event';
    contentId: string;
    contentSnippet: string;
    reportedUserId?: string | null;
  } | null>(null);

  const [mutedEventIds, setMutedEventIds] = useState<Set<string>>(new Set());
  const [allEventsMuted, setAllEventsMuted] = useState(false);

  React.useEffect(() => {
    if (!user?.id) return;
    setAllEventsMuted(isAllEventsMuted(user.id, currentVillage?.id));
    syncUserEventMutes(user.id).then(remoteMutes => {
      setMutedEventIds(prev => new Set([...prev, ...remoteMutes]));
    });
  }, [user?.id, currentVillage?.id]);

  const handleToggleEventMute = async (eventId: string) => {
    if (!user?.id) {
      toast.error('Please sign in to manage event notifications');
      return;
    }
    const isNowMuted = await toggleEventMute(user.id, eventId);
    setMutedEventIds(prev => {
      const next = new Set(prev);
      if (isNowMuted) next.add(eventId);
      else next.delete(eventId);
      return next;
    });
    if (isNowMuted) {
      toast.success('Event notifications muted (only for your account).');
    } else {
      toast.success('Event notifications turned on for this event.');
    }
  };

  const handleToggleAllEventsMute = async () => {
    if (!user?.id) {
      toast.error('Please sign in to manage event notifications');
      return;
    }
    const isNowMuted = await toggleAllEventsMute(user.id, currentVillage?.id);
    setAllEventsMuted(isNowMuted);
    if (isNowMuted) {
      toast.success('All event notifications muted for your account.');
    } else {
      toast.success('All event notifications turned on for your account.');
    }
  };

  const { data: events = [], isLoading } = useQuery({

    queryKey: ['events', currentVillage?.id],
    enabled: !!currentVillage,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('events')
        .select('*, profiles!events_created_by_profiles_fkey(full_name)')
        .eq('village_id', currentVillage!.id)
        .order('event_date', { ascending: true });
      return (data ?? []) as Event[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim() || !eventDate) throw new Error('Title and date are required');
      const dateTime = parseIndiaDateTimeToIso(eventDate, eventTime);
      if (!dateTime) throw new Error('Valid event start date is required');

      const effectiveEndDate = endEventDate || (endEventTime ? eventDate : '');
      const endDateTime = effectiveEndDate
        ? parseIndiaDateTimeToIso(effectiveEndDate, endEventTime || '23:59')
        : null;

      if (endDateTime && new Date(endDateTime) < new Date(dateTime)) {
        throw new Error('End date/time must be after start date/time');
      }
      const payload: any = {
        village_id: currentVillage!.id,
        created_by: user!.id,
        title: title.trim(),
        description: description || null,
        event_date: dateTime,
        location_tag: location || null,
      };
      if (endDateTime) {
        payload.end_date = endDateTime;
      }

      let insertedEvent: any = null;
      try {
        const { data, error } = await (supabase as any)
          .from('events')
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        insertedEvent = data;
      } catch (err: any) {
        if (payload.end_date && (err?.code === 'PGRST204' || err?.message?.includes('end_date') || err?.status === 400)) {
          const fallbackPayload = { ...payload };
          delete fallbackPayload.end_date;
          const { data, error: fallbackError } = await (supabase as any)
            .from('events')
            .insert(fallbackPayload)
            .select()
            .single();
          if (fallbackError) throw fallbackError;
          insertedEvent = data;
        } else {
          throw err;
        }
      }

      // Broadcast to village residents and admins
      if (insertedEvent?.id && currentVillage?.id) {
        broadcastVillageNotification({
          villageId: currentVillage.id,
          title: '📅 New Event Added',
          message: `"${title.trim()}" on ${formatIndiaDateTimeRange(new Date(dateTime), endDateTime ? new Date(endDateTime) : null)}${location ? ` at ${location}` : ''}.`,
          type: 'event',
          actionUrl: '/events',
          referenceId: insertedEvent.id,
          excludeUserId: user?.id,
        }).catch(err => console.warn('Failed to broadcast event notification:', err));

        notifyAdminsNewEvent({
          villageId: currentVillage.id,
          eventId: insertedEvent.id,
          title: title.trim(),
          eventDate: dateTime,
          locationTag: location || null,
          excludeUserId: user?.id,
        }).catch(err => console.warn('Failed to dispatch event admin push notification:', err));
      }

      return insertedEvent;
    },
    onSuccess: () => {
      setShowForm(false); setTitle(''); setDescription(''); setEventDate(''); setEventTime(''); setEndEventDate(''); setEndEventTime(''); setLocation('');
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.refetchQueries({ queryKey: ['events'] });
      toast.success('Event created!');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editingEvent || !editTitle.trim() || !editDate) throw new Error('Title and date are required');
      const dateTime = parseIndiaDateTimeToIso(editDate, editTime);
      if (!dateTime) throw new Error('Valid event start date is required');

      const effectiveEndDate = editEndDate || (editEndTime ? editDate : '');
      const endDateTime = effectiveEndDate
        ? parseIndiaDateTimeToIso(effectiveEndDate, editEndTime || '23:59')
        : null;

      if (endDateTime && new Date(endDateTime) < new Date(dateTime)) {
        throw new Error('End date/time must be after start date/time');
      }

      const updatePayload: any = {
        title: editTitle.trim(),
        description: editDescription || null,
        event_date: dateTime,
        location_tag: editLocation || null,
        end_date: endDateTime,
      };

      try {
        const { data, error } = await (supabase as any)
          .from('events')
          .update(updatePayload)
          .eq('id', editingEvent.id)
          .select();
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error('Failed to update event. Row was not found or permissions denied.');
        }
      } catch (err: any) {
        if (err?.code === 'PGRST204' || err?.message?.includes('end_date') || err?.status === 400) {
          const fallbackUpdate = { ...updatePayload };
          delete fallbackUpdate.end_date;
          const { data: fallbackData, error: fallbackError } = await (supabase as any)
            .from('events')
            .update(fallbackUpdate)
            .eq('id', editingEvent.id)
            .select();
          if (fallbackError) throw fallbackError;
          if (!fallbackData || fallbackData.length === 0) {
            throw new Error('Failed to update event. Row was not found or permissions denied.');
          }
        } else {
          throw err;
        }
      }

      // Broadcast update to village residents
      if (editingEvent?.id && currentVillage?.id) {
        broadcastVillageNotification({
          villageId: currentVillage.id,
          title: '⏰ Event Rescheduled / Updated',
          message: `"${editTitle.trim()}" is scheduled for ${formatIndiaDateTimeRange(new Date(dateTime), endDateTime ? new Date(endDateTime) : null)}${editLocation ? ` at ${editLocation}` : ''}.`,
          type: 'event',
          actionUrl: '/events',
          referenceId: editingEvent.id,
          excludeUserId: user?.id,
        }).catch(err => console.warn('Failed to broadcast event update notification:', err));
      }
    },
    onSuccess: () => {
      setEditingEvent(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.refetchQueries({ queryKey: ['events'] });
      toast.success('Event updated!');
    },
    onError: (e: Error) => toast.error(e.message),

  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const ev = events.find(e => e.id === id);
      await (supabase as any).from('event_programs').delete().eq('event_id', id);
      const { error } = await (supabase as any).from('events').delete().eq('id', id);
      if (error) throw error;
      await writeAuditLog({
        action_type: 'delete', entity_type: 'event', entity_id: id,
        entity_name: ev?.title, performed_by: user!.id,
        performed_by_name: profile?.full_name, village_id: currentVillage?.id,
      });
    },
    onSuccess: () => {
      setDeleteEventId(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.refetchQueries({ queryKey: ['events'] });
      toast.success('Event deleted.');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const startEdit = (ev: Event) => {
    const date = new Date(ev.event_date);
    const endDate = ev.end_date ? new Date(ev.end_date) : null;
    setEditingEvent(ev);
    setEditTitle(ev.title);
    setEditDescription(ev.description ?? '');
    setEditDate(formatIndiaDateForInput(date));
    setEditTime(formatIndiaTimeForInput(date));
    setEditEndDate(endDate ? formatIndiaDateForInput(endDate) : '');
    setEditEndTime(endDate ? formatIndiaTimeForInput(endDate) : '');
    setEditLocation(ev.location_tag ?? '');
    setShowForm(false);
  };

  const upcoming = events.filter(e => getEventStatus(e.event_date, e.end_date) === 'upcoming');
  const ongoing = events.filter(e => getEventStatus(e.event_date, e.end_date) === 'ongoing');
  const past = events.filter(e => getEventStatus(e.event_date, e.end_date) === 'past');
  const activeEvents = [...ongoing, ...upcoming];
  const displayed = tab === 'upcoming' ? activeEvents : past;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-info/15 rounded-xl flex items-center justify-center flex-shrink-0">
            <Calendar size={20} className="text-info" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Events / కార్యక్రమాలు</h1>
            <p className="text-xs text-muted-foreground">{t('eventsSub')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleToggleAllEventsMute}
            className={cn(
              "h-8 px-2.5 text-xs transition-colors",
              allEventsMuted ? "border-muted-foreground/30 text-muted-foreground" : "border-primary/30 text-primary hover:bg-primary/5"
            )}
            title={allEventsMuted ? "Event notifications are muted for your account" : "Event notifications are enabled for your account"}
          >
            {allEventsMuted ? (
              <><BellOff size={13} className="mr-1.5 text-muted-foreground" /> Muted</>
            ) : (
              <><Bell size={13} className="mr-1.5 text-primary" /> Notifications</>
            )}
          </Button>
          {isAdmin && (
            <Button size="sm" className="btn-primary-gradient" onClick={() => { setShowForm(!showForm); setEditingEvent(null); }}>
              {showForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
              {showForm ? t('cancel') : t('addEvent')}
            </Button>
          )}
        </div>
      </div>

      {/* Create Form */}
      {showForm && isAdmin && (
        <div className="vcp-card p-5 mb-5 animate-fade-in-up">
          <h3 className="font-semibold text-foreground mb-4">{t('createEvent')}</h3>
          <div className="space-y-3">
            <div>
              <Label className="text-sm">{t('title')} *</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('eventNamePlaceholder')} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">{t('date')} *</Label>
                <Input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">{t('time')}</Label>
                <Input type="time" value={eventTime} onChange={e => setEventTime(e.target.value)} className="mt-1" />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {eventTime ? `${formatTimeValue12Hour(eventTime)} IST` : 'Choose start time in AM/PM'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">{t('endDate')}</Label>
                <Input type="date" value={endEventDate} min={eventDate || undefined} onChange={e => setEndEventDate(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">{t('endTime')}</Label>
                <Input type="time" value={endEventTime} onChange={e => setEndEventTime(e.target.value)} className="mt-1" />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {endEventTime ? `${formatTimeValue12Hour(endEventTime)} IST` : 'Optional end time in AM/PM'}
                </p>
              </div>
            </div>
            <div>
              <Label className="text-sm">{t('location')}</Label>
              <div className="relative mt-1">
                <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={location} onChange={e => setLocation(e.target.value)} placeholder={t('venueLocationPlaceholder')} className="pl-8" />
              </div>
            </div>
            <div>
              <Label className="text-sm">{t('description')}</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t('eventDetailsPlaceholder')} className="mt-1 resize-none" rows={3} />
            </div>
            <Button className="btn-primary-gradient w-full" onClick={() => createMutation.mutate()} loading={createMutation.isPending} loadingText={t('creatingEvent')}>
              {t('createEvent')}
            </Button>
          </div>
        </div>
      )}

      {/* Edit Form */}
      {editingEvent && isAdmin && (
        <div className="vcp-card p-5 mb-5 border-2 border-primary/30 animate-fade-in-up">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-foreground">{t('editEvent')}</h3>
            <Button size="sm" variant="ghost" onClick={() => setEditingEvent(null)}><X size={14} /></Button>
          </div>
          <div className="space-y-3">
            <div>
              <Label className="text-sm">{t('title')} *</Label>
              <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} placeholder={t('eventNamePlaceholder')} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">{t('date')} *</Label>
                <Input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">{t('time')}</Label>
                <Input type="time" value={editTime} onChange={e => setEditTime(e.target.value)} className="mt-1" />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {editTime ? `${formatTimeValue12Hour(editTime)} IST` : 'Choose start time in AM/PM'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">{t('endDate')}</Label>
                <Input type="date" value={editEndDate} min={editDate || undefined} onChange={e => setEditEndDate(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">{t('endTime')}</Label>
                <Input type="time" value={editEndTime} onChange={e => setEditEndTime(e.target.value)} className="mt-1" />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {editEndTime ? `${formatTimeValue12Hour(editEndTime)} IST` : 'Optional end time in AM/PM'}
                </p>
              </div>
            </div>
            <div>
              <Label className="text-sm">{t('location')}</Label>
              <div className="relative mt-1">
                <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={editLocation} onChange={e => setEditLocation(e.target.value)} placeholder={t('venueLocationPlaceholder')} className="pl-8" />
              </div>
            </div>
            <div>
              <Label className="text-sm">{t('description')}</Label>
              <Textarea value={editDescription} onChange={e => setEditDescription(e.target.value)} placeholder={t('eventDetailsPlaceholder')} className="mt-1 resize-none" rows={3} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setEditingEvent(null)}>{t('cancel')}</Button>
              <Button className="btn-primary-gradient flex-1" onClick={() => updateMutation.mutate()} loading={updateMutation.isPending} loadingText={t('saveChanges')}>
                {t('saveChanges')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-4 bg-muted p-1 rounded-xl w-fit">
        {(['upcoming', 'past'] as const).map(tabKey => (
          <button
            key={tabKey}
            onClick={() => setTab(tabKey)}
            className={cn(
              'px-4 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize',
              tab === tabKey ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t(tabKey)} ({tabKey === 'upcoming' ? activeEvents.length : past.length})
          </button>
        ))}
      </div>

      {/* Events List */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : displayed.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">{tab === 'upcoming' ? '📅' : '📂'}</div>
          <p className="font-medium text-foreground">{tab === 'upcoming' ? t('noUpcomingEvents') : t('noPastEvents')}</p>
          <p className="text-sm text-muted-foreground mt-1 telugu">
            {tab === 'upcoming' ? 'రాబోయే కార్యక్రమాలు లేవు' : 'గత కార్యక్రమాలు లేవు'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((ev) => {
            const date = new Date(ev.event_date);
            const endDate = ev.end_date ? new Date(ev.end_date) : null;
            const status = getEventStatus(ev.event_date, ev.end_date);
            const isExpanded = expandedId === ev.id;
            const indiaDateParts = formatIndiaDateParts(date);
            const isMuted = mutedEventIds.has(ev.id) || allEventsMuted;
            return (
              <div key={ev.id} className={cn(
                "vcp-card transition-all",
                status === 'past' && "opacity-80",
                status === 'ongoing' && "border-emerald-500/40 dark:border-emerald-500/30 shadow-md",
                editingEvent?.id === ev.id && "ring-2 ring-primary/40"
              )}>
                {/* Main row */}
                <div
                  className="p-4 flex gap-4 cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                >
                  {/* Date Block */}
                  <div className={cn(
                    "w-14 flex-shrink-0 rounded-xl flex flex-col items-center justify-center py-2 text-center",
                    status === 'past' ? "bg-muted" : status === 'ongoing' ? "bg-emerald-500/15 ring-1 ring-emerald-500/30" : "bg-primary/10"
                  )}>
                    <span className={cn(
                      "text-2xl font-bold leading-none",
                      status === 'past' ? "text-muted-foreground" : status === 'ongoing' ? "text-emerald-600 dark:text-emerald-400" : "text-primary"
                    )}>
                      {indiaDateParts?.day ?? '--'}
                    </span>
                    <span className={cn(
                      "text-xs font-medium uppercase mt-0.5",
                      status === 'past' ? "text-muted-foreground" : status === 'ongoing' ? "text-emerald-600/80 dark:text-emerald-400/80" : "text-primary/70"
                    )}>
                      {indiaDateParts?.month ?? '---'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-semibold text-sm text-foreground">{ev.title}</h4>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock size={11} />
                        {formatIndiaDateTimeRange(date, endDate)}
                      </span>
                      {ev.location_tag && <span className="flex items-center gap-1"><MapPin size={11} />{ev.location_tag}</span>}
                      {ev.profiles?.full_name && <span className="flex items-center gap-1"><Users size={11} />By {ev.profiles.full_name}</span>}
                    </div>
                    {ev.description && <p className="text-xs text-muted-foreground mt-2 line-clamp-2">{ev.description}</p>}
                  </div>
                  <div className="flex-shrink-0 flex flex-col items-end gap-2">
                    {status === 'ongoing' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 rounded-full px-2.5 py-0.5 font-semibold shadow-sm">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                        </span>
                        Ongoing
                      </span>
                    ) : status === 'upcoming' ? (
                      <span className="text-xs bg-primary/10 text-primary border border-primary/20 rounded-full px-2 py-0.5 font-medium">
                        {t('upcoming')}
                      </span>
                    ) : (
                      <span className="text-xs bg-muted text-muted-foreground border border-border rounded-full px-2 py-0.5 font-medium">
                        {t('past') || 'Past'}
                      </span>
                    )}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleEventMute(ev.id);
                        }}
                        className={cn(
                          "p-1 rounded-md transition-colors",
                          isMuted ? "text-muted-foreground hover:text-foreground" : "text-primary hover:bg-primary/10"
                        )}
                        title={isMuted ? "Notifications muted for you. Tap to unmute." : "Notifications on for this event. Tap to mute."}
                      >
                        {isMuted ? <BellOff size={14} /> : <Bell size={14} />}
                      </button>
                      <button className="text-muted-foreground p-1 hover:text-foreground transition-colors">
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {isAdmin && (
                        <>
                          <Button
                            size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={e => { e.stopPropagation(); startEdit(ev); }} title="Edit event"
                          >
                            <Pencil size={13} />
                          </Button>
                          <Button
                            size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={e => { e.stopPropagation(); setDeleteEventId(ev.id); }} title="Delete event"
                          >
                            <Trash2 size={13} />
                          </Button>
                        </>
                      )}
                      {user && user.id !== ev.created_by && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20"
                          onClick={e => {
                            e.stopPropagation();
                            setReportTarget({
                              contentType: 'event',
                              contentId: ev.id,
                              contentSnippet: ev.title + (ev.description ? ': ' + ev.description : ''),
                              reportedUserId: ev.created_by,
                            });
                          }}
                          title="Report event"
                        >
                          <Flag size={13} />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>


                {/* Programs panel — expands on click */}
                {isExpanded && (
                  <div className="px-4 pb-4">
                    <ProgramsPanel event={ev} isAdmin={isAdmin} userId={user!.id} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!deleteEventId} onOpenChange={open => !open && setDeleteEventId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteEvent')}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteEventConfirmDesc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteEventId && deleteMutation.mutate(deleteEventId)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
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

export default EventsPage;
