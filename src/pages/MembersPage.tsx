import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { useVillage } from '@/contexts/VillageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslation } from '@/contexts/LanguageContext';
import { Users, Search, Briefcase, Phone, Lock } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import MediaLightbox from '@/components/MediaLightbox';

interface Member {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  occupation: string | null;
  bio: string | null;
  skills: string[] | null;
  mobile_number: string | null;
  gender: string | null;
  show_mobile: boolean;
  show_email: boolean;
  show_occupation: boolean;
  status: string;
  created_at: string;
}

const MembersPage: React.FC = () => {
  const { currentVillage } = useVillage();
  const { role } = useAuth();
  const { t } = useTranslation();
  const isSuperAdmin = role === 'super_admin';

  const [search, setSearch] = useState('');
  const [occupationFilter, setOccupationFilter] = useState('all');

  const { data: members = [], isLoading } = useQuery<Member[]>({
    queryKey: ['members', currentVillage?.id],
    enabled: !!currentVillage,
    queryFn: async () => {
      // Fetch all active profiles
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('user_id, full_name, avatar_url, occupation, bio, skills, mobile_number, gender, show_mobile, show_email, show_occupation, status, created_at')
        .eq('village_id', currentVillage!.id)
        .eq('status', 'active')
        .order('full_name', { ascending: true });
      if (error) throw error;

      // Use security-definer function to get super_admin IDs (works for all users)
      const { data: superAdminIds } = await (supabase as any).rpc('get_super_admin_ids');
      const superAdminSet = new Set((superAdminIds ?? []) as string[]);

      // Filter out protected accounts from the public members list
      return ((profiles ?? []) as Member[]).filter(p => !superAdminSet.has(p.user_id));
    },
  });

  const occupations = useMemo(() => {
    const set = new Set<string>();
    members.forEach(m => { if (m.occupation && m.show_occupation) set.add(m.occupation); });
    return Array.from(set).sort();
  }, [members]);

  const filtered = useMemo(() => {
    return members.filter(m => {
      const q = search.toLowerCase();
      const matchSearch = !q ||
        m.full_name?.toLowerCase().includes(q) ||
        (m.show_occupation && m.occupation?.toLowerCase().includes(q)) ||
        m.bio?.toLowerCase().includes(q) ||
        m.skills?.some(s => s.toLowerCase().includes(q));
      const matchOccupation = occupationFilter === 'all' || m.occupation === occupationFilter;
      return matchSearch && matchOccupation;
    });
  }, [members, search, occupationFilter]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 bg-secondary rounded-xl flex items-center justify-center flex-shrink-0">
          <Users size={20} className="text-secondary-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">{t('membersDirectory')}</h1>
          <p className="text-xs text-muted-foreground">
            {isLoading ? t('loading') : `${filtered.length} ${t('members')} in ${currentVillage?.name}`}
          </p>
        </div>
      </div>

      {/* Privacy notice */}
      <div className="mb-4 p-3 bg-info/10 border border-info/20 rounded-xl text-xs text-info-foreground">
        {t('memberPrivacyNotice')}
      </div>

      {/* Search + Filter */}
      <div className="flex flex-col sm:flex-row gap-2 mb-5">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('searchMembersPlaceholder')}
            className="pl-8"
          />
        </div>
        <Select value={occupationFilter} onValueChange={setOccupationFilter}>
          <SelectTrigger className="w-full sm:w-[200px]">
            <Briefcase size={13} className="mr-2 text-muted-foreground" />
            <SelectValue placeholder={t('allOccupations')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('allOccupations')}</SelectItem>
            {occupations.map(occ => (
              <SelectItem key={occ} value={occ}>{occ}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Results */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 size={24} className="animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">👥</div>
          <p className="font-medium text-foreground">{t('noMembersFound')}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {search || occupationFilter !== 'all' ? t('adjustFilters') : t('noActiveMembers')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map(member => (
            <MemberCard key={member.user_id} member={member} isSuperAdmin={isSuperAdmin} />
          ))}
        </div>
      )}
    </div>
  );
};

const MemberCard: React.FC<{ member: Member; isSuperAdmin: boolean }> = ({ member, isSuperAdmin }) => {
  const { t } = useTranslation();
  const [avatarZoomOpen, setAvatarZoomOpen] = useState(false);
  const initials = member.full_name
    ?.split(' ')
    .map(w => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) ?? 'U';

  const joinedYear = new Date(member.created_at).getFullYear();
  const isFemale = member.gender === 'Female';

  // Determine what to show based on privacy settings
  const showMobile = isSuperAdmin || member.show_mobile;
  const showOccupation = member.show_occupation;

  return (
    <div className="vcp-card p-4 flex gap-3 hover:shadow-card-hover transition-shadow">
      <div className="flex-shrink-0">
        <button
          type="button"
          disabled={!member.avatar_url}
          onClick={() => member.avatar_url && setAvatarZoomOpen(true)}
          className={cn('rounded-full', member.avatar_url && 'cursor-zoom-in')}
        >
          <Avatar className="w-14 h-14 ring-2 ring-primary/10">
            <AvatarImage src={member.avatar_url ?? ''} alt={member.full_name} />
            <AvatarFallback className={cn(
              'font-bold text-lg',
              isFemale ? 'bg-pink-100 text-pink-700' : 'bg-primary/10 text-primary'
            )}>
              {initials}
            </AvatarFallback>
          </Avatar>
        </button>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-1 mb-0.5">
          <div className="flex items-center gap-1.5">
            <h3 className="font-semibold text-sm text-foreground leading-tight">{member.full_name}</h3>
            {isFemale && <span className="text-xs text-pink-500">♀</span>}
          </div>
          <span className="text-[10px] text-muted-foreground whitespace-nowrap flex-shrink-0 mt-0.5">{joinedYear}</span>
        </div>

        {showOccupation && member.occupation ? (
          <div className="flex items-center gap-1 mb-1.5">
            <Briefcase size={11} className="text-primary flex-shrink-0" />
            <span className="text-xs text-muted-foreground truncate">{member.occupation}</span>
          </div>
        ) : !showOccupation && member.occupation ? (
          <div className="flex items-center gap-1 mb-1.5">
            <Lock size={11} className="text-muted-foreground/50 flex-shrink-0" />
            <span className="text-xs text-muted-foreground/50">{t('occupationPrivate')}</span>
          </div>
        ) : null}

        {member.bio && (
          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 mb-1.5">{member.bio}</p>
        )}

        {member.skills && member.skills.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {member.skills.slice(0, 4).map(skill => (
              <Badge key={skill} variant="secondary" className="text-[10px] px-1.5 py-0 h-4 font-normal">
                {skill}
              </Badge>
            ))}
            {member.skills.length > 4 && (
              <span className="text-[10px] text-muted-foreground self-center">+{member.skills.length - 4} {t('more')}</span>
            )}
          </div>
        )}

        {/* Phone — respect privacy */}
        {showMobile && member.mobile_number ? (
          <a
            href={`tel:${member.mobile_number}`}
            className="flex items-center gap-1 mt-1.5 text-[10px] text-primary hover:underline"
          >
            <Phone size={10} />
            {member.mobile_number}
          </a>
        ) : isFemale && !member.show_mobile ? (
          <div className="flex items-center gap-1 mt-1.5 text-[10px] text-muted-foreground/50">
            <Lock size={10} />
            {t('contactPrivate')}
          </div>
        ) : null}
      </div>
      {avatarZoomOpen && member.avatar_url && (
        <MediaLightbox items={[{ url: member.avatar_url, type: 'image' }]} onClose={() => setAvatarZoomOpen(false)} />
      )}
    </div>
  );
};

export default MembersPage;
