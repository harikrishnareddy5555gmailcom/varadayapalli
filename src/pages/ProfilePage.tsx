import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/services/supabaseService';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Phone, Briefcase, Edit2, Save, X, Loader2, KeyRound, Eye, EyeOff, ShieldCheck, Fingerprint, Lock, Trash2, LogOut, Info, AlertTriangle, Shield, ExternalLink, Clock } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatIndiaMonthYear } from '@/lib/dateTime';
import { compressImage } from '@/lib/imageCompression';
import { uploadMedia } from '@/services/mediaService';
import {
  submitAccountDeletionRequest,
  getMyDeletionRequest,
  cancelAccountDeletionRequest,
} from '@/services/accountDeletionService';
import { format, formatDistanceToNow } from 'date-fns';
import {
  authenticateWithDeviceSecurity,
  clearPinLock,
  getAppSecuritySettings,
  isAppLockSupported,
  isBiometricSupported,
  setBiometricLockEnabled,
  setPinLock,
} from '@/lib/appSecurity';
import MediaLightbox from '@/components/MediaLightbox';
import { WhatsAppAvatarEditorModal } from '@/components/profile/WhatsAppAvatarEditorModal';
import { WhatsAppProfileViewerModal } from '@/components/profile/WhatsAppProfileViewerModal';
import { Image as ImageIcon } from 'lucide-react';
import { useAppVersion } from '@/lib/version';

const ProfilePage: React.FC = () => {
  const { profile, role, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const versionInfo = useAppVersion();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleSignOut = async () => {
    try {
      setLoggingOut(true);
      await signOut();
      toast.success('Logged out successfully');
      navigate('/login');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to log out');
    } finally {
      setLoggingOut(false);
    }
  };
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [occupation, setOccupation] = useState(profile?.occupation ?? '');
  const [uploading, setUploading] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [localAvatarUrl, setLocalAvatarUrl] = useState<string | null | undefined>(undefined);
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [editorImageSrc, setEditorImageSrc] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Password change state
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [securitySettings, setSecuritySettings] = useState(() => getAppSecuritySettings());
  const [avatarZoomOpen, setAvatarZoomOpen] = useState(false);
  const [settingBiometric, setSettingBiometric] = useState(false);
  const [appPin, setAppPin] = useState('');
  const [confirmAppPin, setConfirmAppPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // Account deletion request state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [submittingDeletion, setSubmittingDeletion] = useState(false);
  const [cancellingRequest, setCancellingRequest] = useState(false);

  const { data: myDeletionRequest, refetch: refetchDeletionRequest } = useQuery({
    queryKey: ['my-deletion-request', profile?.user_id],
    queryFn: async () => {
      const res = await getMyDeletionRequest();
      return res.data;
    },
    enabled: !!profile?.user_id,
  });

  const handleRequestAccountDeletion = async () => {
    if (!profile?.user_id) return;
    if (deleteConfirmInput.trim().toLowerCase() !== 'delete') {
      toast.error('Please type "DELETE" to confirm your deletion request.');
      return;
    }

    setSubmittingDeletion(true);
    try {
      const res = await submitAccountDeletionRequest(deletionReason.trim() || undefined);
      if (!res.success) {
        toast.error(res.error || 'Failed to submit deletion request');
        return;
      }

      toast.success(res.message || 'Account deletion request submitted. A Super Admin will review it.');
      setDeleteModalOpen(false);
      setDeleteConfirmInput('');
      setDeletionReason('');
      await refetchDeletionRequest();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit deletion request');
    } finally {
      setSubmittingDeletion(false);
    }
  };

  const handleCancelDeletionRequest = async (requestId?: string) => {
    setCancellingRequest(true);
    try {
      const res = await cancelAccountDeletionRequest(requestId);
      if (!res.success) {
        toast.error(res.error || 'Failed to cancel deletion request');
        return;
      }
      toast.success(res.message || 'Deletion request cancelled successfully.');
      await refetchDeletionRequest();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to cancel deletion request');
    } finally {
      setCancellingRequest(false);
    }
  };

  const appLockSupported = isAppLockSupported();
  const avatarUrl = localAvatarUrl !== undefined ? localAvatarUrl : profile?.avatar_url ?? null;

  useEffect(() => {
    setLocalAvatarUrl(undefined);
  }, [profile?.avatar_url]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: fullName, bio, occupation })
        .eq('user_id', profile!.user_id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshProfile();
      setEditing(false);
      toast.success('Profile updated!');
    },
    onError: () => toast.error('Failed to update profile'),
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      // Re-authenticate by signing in again with current password
      const email = `${profile!.mobile_number}@villageconnect.app`;
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: currentPw });
      if (signInErr) throw new Error('Current password is incorrect');
      const { error } = await supabase.auth.updateUser({ password: newPw });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success('Password changed successfully!');
      setPwOpen(false);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to change password'),
  });

  const handlePasswordSubmit = () => {
    if (!currentPw) return toast.error('Enter your current password');
    if (newPw.length < 6) return toast.error('New password must be at least 6 characters');
    if (newPw !== confirmPw) return toast.error('Passwords do not match');
    if (newPw === currentPw) return toast.error('New password must differ from current password');
    passwordMutation.mutate();
  };

  const refreshSecuritySettings = () => {
    setSecuritySettings(getAppSecuritySettings());
  };

  const handleEnableBiometric = async () => {
    if (!isBiometricSupported()) {
      toast.info('Fingerprint and phone screen lock require the Android mobile app. You can use App PIN below for security on this browser.');
      return;
    }
    setSettingBiometric(true);
    try {
      const unlocked = await authenticateWithDeviceSecurity();
      if (!unlocked) {
        toast.error('Fingerprint or phone screen lock is not available on this device.');
        return;
      }
      setBiometricLockEnabled(true);
      refreshSecuritySettings();
      toast.success('Phone lock enabled for app open.');
    } catch {
      toast.error('Phone lock setup was cancelled.');
    } finally {
      setSettingBiometric(false);
    }
  };

  const handleDisableBiometric = () => {
    setBiometricLockEnabled(false);
    refreshSecuritySettings();
    toast.success('Phone lock disabled.');
  };

  const handleSetAppPin = async () => {
    if (!/^\d{4,6}$/.test(appPin)) return toast.error('Enter a 4 to 6 digit PIN');
    if (appPin !== confirmAppPin) return toast.error('PINs do not match');

    setSavingPin(true);
    try {
      await setPinLock(appPin);
      setAppPin('');
      setConfirmAppPin('');
      refreshSecuritySettings();
      toast.success('App PIN enabled.');
    } finally {
      setSavingPin(false);
    }
  };

  const handleClearAppPin = () => {
    clearPinLock();
    refreshSecuritySettings();
    toast.success('App PIN removed.');
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setEditorImageSrc(reader.result as string);
      setEditorOpen(true);
      setActionSheetOpen(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveCroppedAvatar = async (croppedFile: File) => {
    if (!profile) return;
    setUploading(true);
    try {
      const uploadedUrl = await uploadMedia(croppedFile);
      const { data, error } = await supabase.functions.invoke('profile-avatar-update', {
        body: { avatarUrl: uploadedUrl },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setLocalAvatarUrl(uploadedUrl);
      await refreshProfile();
      toast.success('Profile photo updated!');
      setEditorOpen(false);
      setEditorImageSrc(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to upload profile photo');
    } finally {
      setUploading(false);
    }
  };


  const handleRemoveAvatar = async () => {
    if (!avatarUrl || !profile) return;
    if (!window.confirm('Remove your profile photo permanently?')) return;

    setRemovingAvatar(true);
    try {
      const { data, error } = await supabase.functions.invoke('profile-avatar-update', {
        body: { avatarUrl: null },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setLocalAvatarUrl(null);
      setAvatarZoomOpen(false);
      await refreshProfile();
      toast.success('Profile photo deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove profile photo');
    } finally {
      setRemovingAvatar(false);
    }
  };

  const roleColors: Record<string, string> = {
    super_admin: 'bg-primary/15 text-primary border-primary/30',
    admin: 'bg-primary/15 text-primary border-primary/30',
    moderator: 'bg-info/15 text-info border-info/30',
    user: 'bg-muted text-muted-foreground border-border',
  };

  if (!profile) return null;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
      {/* Avatar & Name Banner */}
      <div className="vcp-card p-6">
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative group">
            {/* WhatsApp Profile Avatar with Click-to-View */}
            <button
              type="button"
              disabled={!avatarUrl}
              onClick={() => avatarUrl && setAvatarZoomOpen(true)}
              className={cn('rounded-full transition-transform active:scale-95 block', avatarUrl ? 'cursor-zoom-in' : 'cursor-default')}
              aria-label="Open full profile photo"
            >
              <Avatar className="w-24 h-24 ring-4 ring-primary/20 shadow-md">
                <AvatarImage src={avatarUrl ?? ''} className="object-cover" />
                <AvatarFallback className="bg-primary text-primary-foreground text-3xl font-bold">
                  {profile.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
                </AvatarFallback>
              </Avatar>
            </button>

            {/* WhatsApp Camera Icon Badge to open Action Sheet */}
            <button
              type="button"
              onClick={() => setActionSheetOpen(true)}
              disabled={uploading}
              className="absolute -bottom-1 -right-1 w-9 h-9 bg-[#25d366] hover:bg-[#20bd5a] text-black rounded-full flex items-center justify-center border-2 border-background shadow-lg transition-all active:scale-90 hover:scale-105"
              title="Profile photo options"
              aria-label="Profile photo options"
            >
              {uploading ? (
                <Loader2 size={16} className="animate-spin text-black" />
              ) : (
                <Camera size={16} className="text-black" />
              )}
            </button>

            {/* Hidden file inputs for Camera and Gallery */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={handleFileSelected}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileSelected}
            />

            {avatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarZoomOpen(true)}
                className="absolute -bottom-1 -left-1 w-7 h-7 bg-background rounded-full flex items-center justify-center border-2 border-primary/30 text-primary shadow-sm hover:scale-105 transition-transform"
                aria-label="View profile photo"
                title="View full photo"
              >
                <Eye size={12} />
              </button>
            )}
          </div>
          <div className="text-center sm:text-left flex-1">
            <h2 className="text-2xl font-bold text-foreground">{profile.full_name}</h2>
            <p className="text-muted-foreground text-sm flex items-center gap-1.5 mt-1 justify-center sm:justify-start">
              <Phone size={13} />
              {profile.mobile_number ?? 'No mobile'}
            </p>
            {role && (
              <span className={`inline-block mt-2 border rounded-full px-3 py-0.5 text-xs font-medium capitalize ${roleColors[role] ?? roleColors.user}`}>
                {role === 'super_admin' ? 'admin' : role.replace('_', ' ')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (editing) {
                  setFullName(profile.full_name);
                  setBio(profile.bio ?? '');
                  setOccupation(profile.occupation ?? '');
                }
                setEditing(!editing);
              }}
            >
              {editing ? <><X size={14} className="mr-1" />Cancel</> : <><Edit2 size={14} className="mr-1" />Edit Profile</>}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              disabled={loggingOut}
              className="text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
            >
              {loggingOut ? <Loader2 size={14} className="mr-1 animate-spin" /> : <LogOut size={14} className="mr-1" />}
              Log Out
            </Button>
          </div>
        </div>
        {avatarUrl && (
          <div className="mt-4 flex justify-center sm:justify-start sm:pl-[116px] gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActionSheetOpen(true)}
              className="text-xs"
            >
              <Camera size={13} className="mr-1.5 text-[#25d366]" />
              Change Photo
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRemoveAvatar}
              disabled={uploading || removingAvatar}
              className="text-destructive hover:text-destructive text-xs"
            >
              {removingAvatar ? <Loader2 size={13} className="mr-1.5 animate-spin" /> : <Trash2 size={13} className="mr-1.5" />}
              Remove Photo
            </Button>
          </div>
        )}
      </div>

      {/* Edit / View Details */}
      <div className="vcp-card p-5 space-y-4">
        <h3 className="font-semibold text-foreground">About</h3>

        {editing ? (
          <div className="space-y-4">
            <div>
              <Label className="text-sm">Full Name</Label>
              <Input value={fullName} onChange={e => setFullName(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">Occupation / వృత్తి</Label>
              <Input
                value={occupation}
                onChange={e => setOccupation(e.target.value)}
                placeholder="e.g. Farmer, Teacher, Business Owner"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-sm">Bio / పరిచయం</Label>
              <Textarea
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="Tell your village about yourself..."
                className="mt-1 resize-none"
                rows={3}
              />
            </div>
            <Button
              className="btn-primary-gradient"
              onClick={() => updateMutation.mutate()}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? <Loader2 size={14} className="mr-2 animate-spin" /> : <Save size={14} className="mr-2" />}
              Save Changes
            </Button>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            {profile.occupation && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Briefcase size={14} className="text-primary" />
                <span>{profile.occupation}</span>
              </div>
            )}
            {profile.bio ? (
              <p className="text-foreground leading-relaxed">{profile.bio}</p>
            ) : (
              <p className="text-muted-foreground italic">No bio yet. Click Edit Profile to add one.</p>
            )}
            {profile.skills && profile.skills.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {profile.skills.map(s => (
                  <Badge key={s} variant="secondary">{s}</Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {appLockSupported && (
      <div className="vcp-card p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-2">
            <Lock size={17} className="mt-0.5 text-primary" />
            <div>
              <h3 className="font-semibold text-foreground">App Lock</h3>
              <p className="text-sm text-muted-foreground">Protect opening this app with PIN or device security.</p>
            </div>
          </div>
          <Badge variant={securitySettings.biometricEnabled || securitySettings.pinEnabled ? 'default' : 'secondary'}>
            {securitySettings.biometricEnabled || securitySettings.pinEnabled ? 'Enabled' : 'Off'}
          </Badge>
        </div>

        <div className="rounded-md border border-border p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Fingerprint size={16} className="text-primary" />
              <div>
                <p className="text-sm font-medium text-foreground">Fingerprint / phone screen lock</p>
                <p className="text-xs text-muted-foreground">
                  {isBiometricSupported()
                    ? 'Uses your mobile device security.'
                    : 'Supported on mobile app. Use App PIN below on this browser.'}
                </p>
              </div>
            </div>
            {securitySettings.biometricEnabled ? (
              <Button type="button" variant="outline" size="sm" onClick={handleDisableBiometric}>
                Disable
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={handleEnableBiometric} loading={settingBiometric} loadingText="Checking...">
                Enable
              </Button>
            )}
          </div>
        </div>

        <div className="rounded-md border border-border p-3 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-foreground">App PIN</p>
              <p className="text-xs text-muted-foreground">Set a 4 to 6 digit PIN for app open.</p>
            </div>
            {securitySettings.pinEnabled && (
              <Button type="button" variant="outline" size="sm" onClick={handleClearAppPin}>
                Remove PIN
              </Button>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={appPin}
              onChange={e => setAppPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={securitySettings.pinEnabled ? 'New PIN' : '4-6 digit PIN'}
            />
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={confirmAppPin}
              onChange={e => setConfirmAppPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Confirm PIN"
            />
          </div>
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={handleSetAppPin}
            loading={savingPin}
            loadingText="Saving..."
          >
            {securitySettings.pinEnabled ? 'Update PIN' : 'Set PIN'}
          </Button>
        </div>
      </div>
      )}

      {/* Change Password */}
      <div className="vcp-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-primary" />
            <h3 className="font-semibold text-foreground">Change Password</h3>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPwOpen(v => !v);
              setCurrentPw('');
              setNewPw('');
              setConfirmPw('');
            }}
          >
            {pwOpen ? <><X size={14} className="mr-1" />Cancel</> : <><Edit2 size={14} className="mr-1" />Change</>}
          </Button>
        </div>

        {pwOpen && (
          <div className="space-y-4">
            {/* Current password */}
            <div>
              <Label className="text-sm">Current Password</Label>
              <div className="relative mt-1">
                <Input
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPw}
                  onChange={e => setCurrentPw(e.target.value)}
                  placeholder="Enter current password"
                  className="pr-10"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowCurrent(v => !v)}
                >
                  {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {/* New password */}
            <div>
              <Label className="text-sm">New Password</Label>
              <div className="relative mt-1">
                <Input
                  type={showNew ? 'text' : 'password'}
                  value={newPw}
                  onChange={e => setNewPw(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="pr-10"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowNew(v => !v)}
                >
                  {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {/* Strength indicator */}
              {newPw.length > 0 && (
                <div className="mt-1.5 flex gap-1">
                  {[1, 2, 3, 4].map(i => (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        newPw.length >= i * 3
                          ? i <= 1 ? 'bg-destructive' : i <= 2 ? 'bg-warning' : i <= 3 ? 'bg-info' : 'bg-success'
                          : 'bg-muted'
                      }`}
                    />
                  ))}
                  <span className="text-xs text-muted-foreground ml-1">
                    {newPw.length < 4 ? 'Weak' : newPw.length < 7 ? 'Fair' : newPw.length < 10 ? 'Good' : 'Strong'}
                  </span>
                </div>
              )}
            </div>

            {/* Confirm password */}
            <div>
              <Label className="text-sm">Confirm New Password</Label>
              <div className="relative mt-1">
                <Input
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPw}
                  onChange={e => setConfirmPw(e.target.value)}
                  placeholder="Re-enter new password"
                  className={`pr-10 ${confirmPw && confirmPw !== newPw ? 'border-destructive focus-visible:ring-destructive' : ''}`}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowConfirm(v => !v)}
                >
                  {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {confirmPw && confirmPw !== newPw && (
                <p className="text-xs text-destructive mt-1">Passwords do not match</p>
              )}
              {confirmPw && confirmPw === newPw && newPw.length >= 6 && (
                <p className="text-xs text-success mt-1 flex items-center gap-1"><ShieldCheck size={12} /> Passwords match</p>
              )}
            </div>

            <Button
              className="btn-primary-gradient"
              onClick={handlePasswordSubmit}
              disabled={passwordMutation.isPending}
            >
              {passwordMutation.isPending ? <Loader2 size={14} className="mr-2 animate-spin" /> : <KeyRound size={14} className="mr-2" />}
              Update Password
            </Button>
          </div>
        )}

        {!pwOpen && (
          <p className="text-sm text-muted-foreground">Keep your account secure by using a strong, unique password.</p>
        )}
      </div>

      {/* Account Status */}
      <div className="vcp-card p-5">
        <h3 className="font-semibold text-foreground mb-3">Account Status</h3>
        <div className="flex items-center gap-3">
          <div className={`w-2.5 h-2.5 rounded-full ${profile.status === 'active' ? 'bg-success animate-pulse-green' : 'bg-warning'}`} />
          <span className="text-sm capitalize text-foreground font-medium">{profile.status}</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-muted-foreground">Joined {formatIndiaMonthYear(profile.created_at)}</span>
        </div>
      </div>

      {/* About & App Information */}
      <div className="vcp-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <Info size={16} className="text-primary" />
            About & App Information
          </h3>
          <Badge variant="outline" className="text-[11px] font-mono capitalize">
            {versionInfo.platform}
          </Badge>
        </div>

        <div className="divide-y divide-border/40 text-xs">
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-muted-foreground">App Name</span>
            <span className="font-medium text-foreground">{versionInfo.appName}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-muted-foreground">Native App Version</span>
            <span className="font-mono font-medium text-foreground">
              {versionInfo.nativeVersion}
              {versionInfo.nativeBuild ? ` (${versionInfo.nativeBuild})` : ''}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-muted-foreground">Web Bundle Version</span>
            <span className="font-mono font-medium text-foreground">{versionInfo.webVersion}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between">
            <span className="text-muted-foreground">API Compatibility</span>
            <span className="font-mono font-medium text-foreground">{versionInfo.apiVersion}</span>
          </div>
        </div>
      </div>

      {/* Logout Card */}
      <div className="vcp-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <LogOut size={16} className="text-destructive" />
              Log Out
            </h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              Sign out of your account on this device
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={handleSignOut}
            disabled={loggingOut}
            className="w-full sm:w-auto flex items-center justify-center gap-2"
          >
            {loggingOut ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />}
            <span>Log Out</span>
          </Button>
        </div>
      </div>

      {/* Privacy & Legal Policies */}
      <div className="vcp-card p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Shield size={16} className="text-primary" />
              Privacy &amp; Data Rights
            </h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              Review how your village data is protected and learn about your data rights
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link to="/privacy">
                <Shield size={14} />
                Privacy Policy
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link to="/delete-account">
                <ExternalLink size={14} />
                Data Deletion Info
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Danger Zone: Account Deletion Request */}
      {myDeletionRequest && (myDeletionRequest.status === 'pending' || myDeletionRequest.status === 'under_review') ? (
        <div className="vcp-card p-5 border-amber-500/40 bg-amber-500/5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Clock size={16} className="text-amber-600 dark:text-amber-400" />
                <h3 className="font-semibold text-amber-700 dark:text-amber-400">
                  Account Scheduled for Permanent Deletion
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                  30-Day Lifecycle
                </span>
              </div>
              <p className="text-xs text-foreground font-medium mt-1.5">
                {myDeletionRequest.scheduled_for ? (
                  <>
                    Your account is scheduled for permanent purge on{' '}
                    <span className="font-bold underline text-amber-700 dark:text-amber-300">
                      {format(new Date(myDeletionRequest.scheduled_for), 'PPP')}
                    </span>{' '}
                    ({formatDistanceToNow(new Date(myDeletionRequest.scheduled_for), { addSuffix: true })}).
                  </>
                ) : (
                  <>Your deletion request was submitted on {format(new Date(myDeletionRequest.requested_at), 'PPP')}.</>
                )}
              </p>
              <div className="p-2.5 rounded-lg bg-background/80 border border-amber-500/20 text-[11px] text-muted-foreground mt-2 space-y-1">
                <p>• <strong>Personal Login & Avatar:</strong> Will be permanently destroyed on the scheduled date.</p>
                <p>• <strong>Village Content Preserved:</strong> Posts, memories, and comments will remain in the village archive under neutral name <em>"Village Member"</em>.</p>
                <p>• You can cancel this deletion request anytime before the scheduled date.</p>
              </div>
              {myDeletionRequest.reason && (
                <p className="text-xs text-muted-foreground mt-2 italic">
                  Reason provided: "{myDeletionRequest.reason}"
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleCancelDeletionRequest(myDeletionRequest.id)}
              disabled={cancellingRequest}
              className="w-full sm:w-auto text-xs border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 gap-1.5 flex-shrink-0"
            >
              {cancellingRequest ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
              <span>Cancel Deletion Request</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="vcp-card p-5 border-destructive/40 bg-destructive/5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-destructive flex items-center gap-2">
                <AlertTriangle size={16} />
                Danger Zone: Request Account Deletion
              </h3>
              <p className="text-sm text-muted-foreground mt-0.5">
                Schedules your personal account for permanent deletion (30-day grace period)
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setDeleteConfirmInput('');
                setDeletionReason('');
                setDeleteModalOpen(true);
              }}
              className="w-full sm:w-auto flex items-center justify-center gap-2"
            >
              <Trash2 size={14} />
              <span>Request Deletion</span>
            </Button>
          </div>
        </div>
      )}

      {/* Request Deletion Modal */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-[10020] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !submittingDeletion && setDeleteModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-card border-2 border-destructive/40 rounded-2xl shadow-2xl p-6 space-y-4 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-bold text-destructive text-lg flex items-center gap-2">
                <AlertTriangle size={20} />
                Request Account Deletion
              </h3>
              {!submittingDeletion && (
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                  className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="space-y-3 text-xs text-muted-foreground">
              <p className="font-semibold text-sm text-foreground">
                30-Day Deletion Grace Period
              </p>
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs space-y-1 text-left">
                <p>• Your deletion request will be scheduled for permanent purge 30 days from today.</p>
                <p>• You may cancel this deletion request at any time during the 30 days.</p>
                <p>• <strong>Personal Data:</strong> Your login credentials, session, and Cloudinary avatar will be destroyed.</p>
                <p>• <strong>Community Content Preserved:</strong> Posts, memories, comments, and discussions survive in the village archive and will be attributed to <em>"Village Member"</em>.</p>
                <p>• <strong>Financial Records:</strong> Past donations remain intact with anonymous attribution to preserve village balance sheets.</p>
              </div>

              <div className="space-y-1.5 pt-1">
                <Label className="text-xs text-foreground font-medium">Reason for Deletion (optional)</Label>
                <Textarea
                  placeholder="Help us understand why you are requesting deletion..."
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  disabled={submittingDeletion}
                  className="text-xs h-20"
                />
              </div>

              <p className="pt-1">
                To confirm this request, type <strong className="text-destructive font-mono bg-destructive/20 px-1 py-0.5 rounded">DELETE</strong> below:
              </p>
              <Input
                type="text"
                placeholder="Type DELETE to confirm"
                value={deleteConfirmInput}
                onChange={(e) => setDeleteConfirmInput(e.target.value)}
                disabled={submittingDeletion}
                className="text-xs font-mono"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteModalOpen(false)}
                disabled={submittingDeletion}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleRequestAccountDeletion}
                disabled={submittingDeletion || deleteConfirmInput.trim().toLowerCase() !== 'delete'}
                className="gap-2 text-xs"
              >
                {submittingDeletion ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Submit Deletion Request</span>
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* WhatsApp-style Profile Photo Action Sheet Dialog */}
      {actionSheetOpen && (
        <div
          className="fixed inset-0 z-[10010] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-4 animate-in fade-in"
          onClick={() => setActionSheetOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-card border border-border rounded-2xl shadow-2xl p-5 space-y-4 animate-in slide-in-from-bottom-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-semibold text-foreground text-base">Profile photo</h3>
              <button
                type="button"
                onClick={() => setActionSheetOpen(false)}
                className="p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>

            {/* WhatsApp-style Grid of Actions */}
            <div className="grid grid-cols-3 gap-4 pt-1 text-center">
              {/* Camera Option */}
              <button
                type="button"
                onClick={() => {
                  setActionSheetOpen(false);
                  cameraInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-2 group p-2 rounded-xl hover:bg-muted transition-colors"
              >
                <div className="w-13 h-13 w-12 h-12 rounded-full bg-[#25d366]/15 text-[#25d366] flex items-center justify-center group-hover:scale-105 transition-transform shadow-sm">
                  <Camera size={22} />
                </div>
                <span className="text-xs font-medium text-foreground">Camera</span>
              </button>

              {/* Gallery Option */}
              <button
                type="button"
                onClick={() => {
                  setActionSheetOpen(false);
                  galleryInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-2 group p-2 rounded-xl hover:bg-muted transition-colors"
              >
                <div className="w-12 h-12 rounded-full bg-blue-500/15 text-blue-500 flex items-center justify-center group-hover:scale-105 transition-transform shadow-sm">
                  <ImageIcon size={22} />
                </div>
                <span className="text-xs font-medium text-foreground">Gallery</span>
              </button>

              {/* View Full Photo (if exists) */}
              {avatarUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    setActionSheetOpen(false);
                    setAvatarZoomOpen(true);
                  }}
                  className="flex flex-col items-center gap-2 group p-2 rounded-xl hover:bg-muted transition-colors"
                >
                  <div className="w-12 h-12 rounded-full bg-purple-500/15 text-purple-500 flex items-center justify-center group-hover:scale-105 transition-transform shadow-sm">
                    <Eye size={22} />
                  </div>
                  <span className="text-xs font-medium text-foreground">View</span>
                </button>
              ) : (
                <div />
              )}

              {/* Remove Photo (if exists) */}
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setActionSheetOpen(false);
                    handleRemoveAvatar();
                  }}
                  className="flex flex-col items-center gap-2 group p-2 rounded-xl hover:bg-muted transition-colors col-span-3 mt-1 border-t border-border pt-3 text-destructive"
                >
                  <div className="flex items-center gap-2">
                    <Trash2 size={16} />
                    <span className="text-xs font-medium">Remove profile photo</span>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp-style Interactive Avatar Cropper & Adjuster Modal */}
      {editorOpen && editorImageSrc && (
        <WhatsAppAvatarEditorModal
          imageSrc={editorImageSrc}
          saving={uploading}
          onCancel={() => {
            setEditorOpen(false);
            setEditorImageSrc(null);
          }}
          onDone={handleSaveCroppedAvatar}
        />
      )}

      {/* WhatsApp Full-Screen Profile Photo Viewer Modal */}
      {avatarZoomOpen && avatarUrl && (
        <WhatsAppProfileViewerModal
          avatarUrl={avatarUrl}
          fullName={profile.full_name || 'Profile photo'}
          onClose={() => setAvatarZoomOpen(false)}
          onEditPhoto={() => {
            setAvatarZoomOpen(false);
            setActionSheetOpen(true);
          }}
          onDeletePhoto={handleRemoveAvatar}
          canEdit={true}
        />
      )}
    </div>
  );
};

export default ProfilePage;
