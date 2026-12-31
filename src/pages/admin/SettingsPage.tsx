import React, { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@/services/supabaseService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Settings, Globe, Save, Loader2, MapPin, Users, Navigation, CheckCircle, Trash2, Mail, MessageSquare, ShieldCheck, KeyRound, Eye, EyeOff, X, Upload, Download, Package, Bell, Newspaper, QrCode, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { getCurrentLocation, getLocationErrorMessage } from '@/lib/geolocation';
import { broadcastVillageNotification } from '@/lib/notifications';
import { APP_RELEASE_FILENAME, downloadFile } from '@/lib/download';
import { buildPublicAppDownloadUrl } from '@/lib/shareLinks';
import { defaultVillageNotificationSettings, VillageNotificationSettings } from '@/hooks/useVillageNotificationSettings';
import {
  CategoryPreferences,
  defaultCategoryPreferences,
  mergeCategoryPreferences,
  NotificationCategory,
  simpleNotificationGroups,
  isTableMarkedAsMissing,
  markTableAsMissing,
} from '@/lib/notificationPreferences';

// Fix Leaflet icons in Vite
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const villagePinIcon = L.divIcon({
  className: '',
  html: `<div style="
    background:hsl(142,70%,30%);border:3px solid white;border-radius:50% 50% 50% 0;
    transform:rotate(-45deg);width:38px;height:38px;
    display:flex;align-items:center;justify-content:center;
    box-shadow:0 3px 12px rgba(0,0,0,0.4);cursor:grab;">
    <span style="transform:rotate(45deg);font-size:16px;line-height:1;">🏘️</span>
  </div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 38],
  popupAnchor: [0, -42],
});

function MapClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function RecenterMap({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.setView([lat, lng], 14); }, [lat, lng, map]);
  return null;
}

const DEFAULT_LAT = 17.385;
const DEFAULT_LNG = 78.4867;

const SettingsPage: React.FC = () => {
  const { role, profile } = useAuth();
  const { currentVillage, refreshVillage } = useVillage();
  const queryClient = useQueryClient();
  const appFileRef = useRef<HTMLInputElement>(null);
  const isSuperAdmin = role === 'super_admin';
  const isAdmin = role === 'admin' || isSuperAdmin;

  // Password change state
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [name, setName] = useState(currentVillage?.name ?? '');
  const [description, setDescription] = useState(currentVillage?.description ?? '');
  const [district, setDistrict] = useState(currentVillage?.district ?? '');
  const [state, setState] = useState(currentVillage?.state ?? '');
  const [population, setPopulation] = useState(String(currentVillage?.population ?? ''));

  // Location state
  const [villageLat, setVillageLat] = useState<number | null>(
    currentVillage?.latitude ? Number(currentVillage.latitude) : null
  );
  const [villageLng, setVillageLng] = useState<number | null>(
    currentVillage?.longitude ? Number(currentVillage.longitude) : null
  );
  const [mapKey, setMapKey] = useState(0);
  const [latInput, setLatInput] = useState(currentVillage?.latitude?.toString() ?? '');
  const [lngInput, setLngInput] = useState(currentVillage?.longitude?.toString() ?? '');

  const [aiAssistantEnabled, setAiAssistantEnabled] = useState<boolean>(
    Boolean((currentVillage as any)?.ai_assistant_enabled)
  );

  const toggleAiAssistant = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!currentVillage) return enabled;
      const { error } = await (supabase as any)
        .from('villages')
        .update({ ai_assistant_enabled: enabled })
        .eq('id', currentVillage.id);
      if (error) throw error;
      return enabled;
    },
    onSuccess: async (enabled) => {
      setAiAssistantEnabled(enabled);
      await refreshVillage();
      queryClient.invalidateQueries({ queryKey: ['villages'] });
      toast.success(enabled ? 'Village AI enabled for all users' : 'Village AI disabled for regular users');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update Village AI setting');
    },
  });

  // Password reset method toggles (cast to any since types not yet regenerated)
  const [resetEmailEnabled, setResetEmailEnabled] = useState<boolean>(
    (currentVillage as any)?.reset_via_email_enabled ?? true
  );
  const [resetOtpEnabled, setResetOtpEnabled] = useState<boolean>(
    (currentVillage as any)?.reset_via_otp_enabled ?? true
  );
  const [appVersion, setAppVersion] = useState((currentVillage as any)?.app_version ?? '');
  const [appReleaseNotes, setAppReleaseNotes] = useState((currentVillage as any)?.app_release_notes ?? '');
  const [appFile, setAppFile] = useState<File | null>(null);
  const [notificationCenterEnabled, setNotificationCenterEnabled] = useState(true);
  const [pushNotificationsEnabled, setPushNotificationsEnabled] = useState(true);
  const [feedNotificationsEnabled, setFeedNotificationsEnabled] = useState(true);
  const [statusNotificationsEnabled, setStatusNotificationsEnabled] = useState(true);
  const [feedDisplayName, setFeedDisplayName] = useState('Village Updates');
  const [allowUserCustomization, setAllowUserCustomization] = useState(true);
  const [categoryPreferences, setCategoryPreferences] = useState(defaultCategoryPreferences());
  const appDownloadUrl = ((currentVillage as any)?.app_download_url ?? '') as string;
  const publicAppDownloadUrl = buildPublicAppDownloadUrl();
  const appReleaseQrImgSrc = appDownloadUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(publicAppDownloadUrl)}&margin=10`
    : '';

  const copyAppDownloadLink = async () => {
    if (!appDownloadUrl) return;
    try {
      await navigator.clipboard.writeText(appDownloadUrl);
      toast.success('APK download link copied');
    } catch {
      toast.error('Could not copy download link');
    }
  };

  const copyPublicAppDownloadLink = async () => {
    try {
      await navigator.clipboard.writeText(publicAppDownloadUrl);
      toast.success('Website download link copied');
    } catch {
      toast.error('Could not copy website link');
    }
  };

  const notificationSettingsQuery = useQuery<VillageNotificationSettings>({
    queryKey: ['village-notification-settings', currentVillage?.id],
    enabled: !!currentVillage?.id,
    queryFn: async () => {
      if (isTableMarkedAsMissing('village_notification_settings')) {
        try {
          const key = `fallback_village_notification_settings_${currentVillage!.id}`;
          const localData = localStorage.getItem(key);
          if (localData) {
            return JSON.parse(localData) as VillageNotificationSettings;
          }
        } catch (_) {}
        return defaultVillageNotificationSettings(currentVillage!.id);
      }

      try {
        const { data, error } = await (supabase as any)
          .from('village_notification_settings')
          .select('*')
          .eq('village_id', currentVillage!.id)
          .maybeSingle();

        if (error) {
          if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
            markTableAsMissing('village_notification_settings');
            try {
              const key = `fallback_village_notification_settings_${currentVillage!.id}`;
              const localData = localStorage.getItem(key);
              if (localData) {
                return JSON.parse(localData) as VillageNotificationSettings;
              }
            } catch (_) {}
            return defaultVillageNotificationSettings(currentVillage!.id);
          }
          if (error.code !== 'PGRST116') throw error;
        }
        return (data ?? defaultVillageNotificationSettings(currentVillage!.id)) as VillageNotificationSettings;
      } catch (err: any) {
        if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
          markTableAsMissing('village_notification_settings');
          try {
            const key = `fallback_village_notification_settings_${currentVillage!.id}`;
            const localData = localStorage.getItem(key);
            if (localData) {
              return JSON.parse(localData) as VillageNotificationSettings;
            }
          } catch (_) {}
          return defaultVillageNotificationSettings(currentVillage!.id);
        }
        throw err;
      }
    },
  });

  useEffect(() => {
    if (currentVillage) {
      setName(currentVillage.name);
      setDescription(currentVillage.description ?? '');
      setDistrict(currentVillage.district);
      setState(currentVillage.state);
      setPopulation(String(currentVillage.population ?? ''));
      const la = currentVillage.latitude ? Number(currentVillage.latitude) : null;
      const lo = currentVillage.longitude ? Number(currentVillage.longitude) : null;
      setVillageLat(la);
      setVillageLng(lo);
      setLatInput(la?.toString() ?? '');
      setLngInput(lo?.toString() ?? '');
      setMapKey(k => k + 1);
      setResetEmailEnabled((currentVillage as any).reset_via_email_enabled ?? true);
      setResetOtpEnabled((currentVillage as any).reset_via_otp_enabled ?? true);
      setAppVersion((currentVillage as any).app_version ?? '');
      setAppReleaseNotes((currentVillage as any).app_release_notes ?? '');
      setAppFile(null);
    }
  }, [currentVillage?.id]);

  useEffect(() => {
    const settings = notificationSettingsQuery.data;
    if (!settings) return;
    setNotificationCenterEnabled(settings.notification_center_enabled);
    setPushNotificationsEnabled(settings.push_notifications_enabled);
    setFeedNotificationsEnabled(settings.feed_notifications_enabled);
    setStatusNotificationsEnabled(settings.status_notifications_enabled);
    setFeedDisplayName(settings.feed_display_name || 'Village Updates');
    setAllowUserCustomization(settings.allow_user_customization ?? true);
    setCategoryPreferences(mergeCategoryPreferences(settings.category_preferences as CategoryPreferences));
  }, [notificationSettingsQuery.data]);

  const updateCategoryPreference = (
    category: NotificationCategory,
    channel: 'inApp' | 'push',
    value: boolean,
  ) => {
    setCategoryPreferences((current) => ({
      ...current,
      [category]: {
        ...current[category],
        [channel]: value,
      },
    }));
  };

  const setCategoryGroup = (categories: NotificationCategory[], value: boolean) => {
    setCategoryPreferences((current) => {
      const next = { ...current };
      categories.forEach((category) => {
        next[category] = { inApp: value, push: value };
      });
      return next;
    });
  };

  const isCategoryGroupEnabled = (categories: NotificationCategory[]) =>
    categories.every((category) => categoryPreferences[category]?.inApp !== false || categoryPreferences[category]?.push !== false);

  const mapCenter: [number, number] = [
    villageLat ?? DEFAULT_LAT,
    villageLng ?? DEFAULT_LNG,
  ];

  const handleGeolocate = async () => {
    try {
      const location = await getCurrentLocation();
      const la = parseFloat(location.latitude.toFixed(6));
      const lo = parseFloat(location.longitude.toFixed(6));
      setVillageLat(la);
      setVillageLng(lo);
      setLatInput(la.toString());
      setLngInput(lo.toString());
      setMapKey(k => k + 1);
      toast.success('Location detected');
    } catch (error) {
      toast.error(getLocationErrorMessage(error));
    }
  };

  const handleManualInput = () => {
    const la = parseFloat(latInput);
    const lo = parseFloat(lngInput);
    if (!isNaN(la) && !isNaN(lo)) {
      setVillageLat(la);
      setVillageLng(lo);
      setMapKey(k => k + 1);
    }
  };

  const handleRemovePin = () => {
    setVillageLat(null);
    setVillageLng(null);
    setLatInput('');
    setLngInput('');
  };

  const updateVillage = useMutation({
    mutationFn: async () => {
      if (!currentVillage) return;
      const { error } = await supabase
        .from('villages')
        .update({
          name,
          description: description || null,
          district,
          state,
          population: population ? parseInt(population) : null,
          latitude: villageLat,
          longitude: villageLng,
        })
        .eq('id', currentVillage.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshVillage?.();
      queryClient.invalidateQueries({ queryKey: ['villages'] });
      toast.success('Village settings saved!');
    },
    onError: () => toast.error('Failed to save settings'),
  });

  const saveLocation = useMutation({
    mutationFn: async () => {
      if (!currentVillage) return;
      const { error } = await supabase
        .from('villages')
        .update({ latitude: villageLat, longitude: villageLng })
        .eq('id', currentVillage.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshVillage?.();
      queryClient.invalidateQueries({ queryKey: ['villages'] });
      if (villageLat && villageLng) {
        toast.success('Village location saved! It now shows accurately on the map.');
      } else {
        toast.success('Village pin removed.');
      }
    },
    onError: () => toast.error('Failed to save location'),
  });

  const saveResetMethods = useMutation({
    mutationFn: async () => {
      if (!currentVillage) return;
      if (!resetEmailEnabled && !resetOtpEnabled) {
        throw new Error('At least one password reset method must be enabled.');
      }
      const { error } = await (supabase as any)
        .from('villages')
        .update({
          reset_via_email_enabled: resetEmailEnabled,
          reset_via_otp_enabled: resetOtpEnabled,
        })
        .eq('id', currentVillage.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refreshVillage?.();
      queryClient.invalidateQueries({ queryKey: ['villages'] });
      toast.success('Password reset settings saved!');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save reset settings'),
  });

  const publishAppUpdate = useMutation({
    mutationFn: async () => {
      if (!currentVillage?.id) throw new Error('Missing village');
      if (!appFile) throw new Error('Choose an APK file first');

      const extension = appFile.name.split('.').pop()?.toLowerCase() || 'apk';
      if (extension !== 'apk') throw new Error('Please upload an Android APK file');

      const safeVersion = (appVersion.trim() || new Date().toISOString().slice(0, 10)).replace(/[^a-zA-Z0-9._-]/g, '-');
      const path = `${currentVillage.id}/${Date.now()}-${safeVersion}/${APP_RELEASE_FILENAME}`;

      const { error: uploadError } = await (supabase as any).storage
        .from('app-releases')
        .upload(path, appFile, {
          contentType: appFile.type || 'application/vnd.android.package-archive',
          upsert: false,
        });
      if (uploadError) throw uploadError;

      const { data: publicUrlData } = (supabase as any).storage
        .from('app-releases')
        .getPublicUrl(path);
      const downloadUrl = publicUrlData?.publicUrl;
      if (!downloadUrl) throw new Error('Could not create download link');

      const { error: updateError } = await (supabase as any)
        .from('villages')
        .update({
          app_download_url: downloadUrl,
          app_version: appVersion.trim() || null,
          app_release_notes: appReleaseNotes.trim() || null,
          app_released_at: new Date().toISOString(),
        })
        .eq('id', currentVillage.id);
      if (updateError) throw updateError;

      try {
        await broadcastVillageNotification({
          villageId: currentVillage.id,
          title: appVersion.trim() ? `App update ${appVersion.trim()} available` : 'New app update available',
          message: appReleaseNotes.trim() || 'Tap Download to install the latest Village Connect app.',
          type: 'announcement',
          actionUrl: publicAppDownloadUrl,
          excludeUserId: null,
        });
      } catch (notifErr) {
        console.warn('App update notification broadcast error:', notifErr);
      }

      return downloadUrl as string;
    },
    onSuccess: async () => {
      setAppFile(null);
      if (appFileRef.current) appFileRef.current.value = '';
      await refreshVillage?.();
      queryClient.invalidateQueries({ queryKey: ['villages'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('App update published and notification sent');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to publish app update'),
  });

  const saveNotificationSettings = useMutation({
    mutationFn: async () => {
      if (!currentVillage?.id) throw new Error('Missing village');
      const payload = {
        village_id: currentVillage.id,
        notification_center_enabled: notificationCenterEnabled,
        push_notifications_enabled: pushNotificationsEnabled,
        feed_notifications_enabled: feedNotificationsEnabled,
        status_notifications_enabled: statusNotificationsEnabled,
        feed_display_name: feedDisplayName.trim() || 'Village Updates',
        allow_user_customization: allowUserCustomization,
        category_preferences: categoryPreferences,
      };

      if (isTableMarkedAsMissing('village_notification_settings')) {
        try {
          const key = `fallback_village_notification_settings_${currentVillage.id}`;
          localStorage.setItem(key, JSON.stringify(payload));
          queryClient.setQueryData(
            ['village-notification-settings', currentVillage.id],
            payload
          );
          return;
        } catch (e) {
          console.error(e);
        }
      }

      try {
        const { error } = await (supabase as any)
          .from('village_notification_settings')
          .upsert(payload, { onConflict: 'village_id' });
        if (error) {
          if (error.status === 404 || error.code === '42P01' || error.code === 'PGRST105') {
            markTableAsMissing('village_notification_settings');
            const key = `fallback_village_notification_settings_${currentVillage.id}`;
            localStorage.setItem(key, JSON.stringify(payload));
            queryClient.setQueryData(
              ['village-notification-settings', currentVillage.id],
              payload
            );
            return;
          }
          throw error;
        }
      } catch (err: any) {
        if (err?.status === 404 || err?.code === '42P01' || err?.code === 'PGRST105') {
          markTableAsMissing('village_notification_settings');
          const key = `fallback_village_notification_settings_${currentVillage.id}`;
          localStorage.setItem(key, JSON.stringify(payload));
          queryClient.setQueryData(
            ['village-notification-settings', currentVillage.id],
            payload
          );
          return;
        }
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['village-notification-settings', currentVillage?.id] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Notification settings saved');
    },
    onError: (e: any) => toast.error(e?.message || 'Failed to save notification settings'),
  });

  if (!currentVillage) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={24} className="animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-muted rounded-xl flex items-center justify-center">
          <Settings size={20} className="text-muted-foreground" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">Settings</h1>
          <p className="text-xs text-muted-foreground">Village platform configuration</p>
        </div>
      </div>

      {/* Village Info */}
      <div className="vcp-card p-5">
        <div className="flex items-center gap-2 mb-4">
          <Globe size={16} className="text-primary" />
          <h2 className="font-semibold text-foreground">Village Information</h2>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-sm">Village Name</Label>
              <Input
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={!isAdmin}
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-sm">Population</Label>
              <div className="relative mt-1">
                <Users size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="number"
                  value={population}
                  onChange={e => setPopulation(e.target.value)}
                  disabled={!isAdmin}
                  className="pl-8"
                />
              </div>
            </div>
            <div>
              <Label className="text-sm">District</Label>
              <div className="relative mt-1">
                <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={district} onChange={e => setDistrict(e.target.value)} disabled={!isAdmin} className="pl-8" />
              </div>
            </div>
            <div>
              <Label className="text-sm">State</Label>
              <Input value={state} onChange={e => setState(e.target.value)} disabled={!isAdmin} className="mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-sm">Description</Label>
            <Textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              disabled={!isAdmin}
              rows={3}
              className="mt-1 resize-none"
              placeholder="Brief description of the village..."
            />
          </div>

          {isAdmin ? (
            <Button className="btn-primary-gradient" onClick={() => updateVillage.mutate()} disabled={updateVillage.isPending}>
              {updateVillage.isPending ? <Loader2 size={14} className="mr-2 animate-spin" /> : <Save size={14} className="mr-2" />}
              Save Changes
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground italic">Only admins can edit village settings.</p>
          )}
        </div>
      </div>

      {/* ── Password Recovery Methods ── */}
      {isSuperAdmin && (
        <div className="vcp-card p-5">
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck size={16} className="text-primary" />
            <h2 className="font-semibold text-foreground">Password Recovery Methods</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            Control which recovery options are shown to users on the "Forgot Password" page. At least one must stay enabled.
          </p>

          <div className="space-y-4">
            {/* Email Link Toggle */}
            <div className="flex items-start justify-between gap-4 p-3 rounded-xl bg-muted/40 border border-border">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Mail size={15} className="text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Via Email Link</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Sends a password reset link to the user's registered email address.
                  </p>
                </div>
              </div>
              <Switch
                checked={resetEmailEnabled}
                onCheckedChange={(val) => {
                  if (!val && !resetOtpEnabled) {
                    toast.error('At least one reset method must be enabled');
                    return;
                  }
                  setResetEmailEnabled(val);
                }}
                className="flex-shrink-0 mt-1"
              />
            </div>

            {/* Mobile OTP Toggle */}
            <div className="flex items-start justify-between gap-4 p-3 rounded-xl bg-muted/40 border border-border">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <MessageSquare size={15} className="text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">Via Mobile OTP</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Sends a 6-digit OTP to the user's registered mobile number via SMS.
                  </p>
                </div>
              </div>
              <Switch
                checked={resetOtpEnabled}
                onCheckedChange={(val) => {
                  if (!val && !resetEmailEnabled) {
                    toast.error('At least one reset method must be enabled');
                    return;
                  }
                  setResetOtpEnabled(val);
                }}
                className="flex-shrink-0 mt-1"
              />
            </div>

            <Button
              className="btn-primary-gradient"
              onClick={() => saveResetMethods.mutate()}
              disabled={saveResetMethods.isPending}
            >
              {saveResetMethods.isPending
                ? <><Loader2 size={14} className="mr-2 animate-spin" />Saving...</>
                : <><Save size={14} className="mr-2" />Save Recovery Settings</>
              }
            </Button>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <div className="vcp-card p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold text-foreground">Village AI Page (Feature Control)</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                When disabled, the Village AI page is hidden and disabled for all regular users and admins. Super Admin can still preview it.
              </p>
            </div>
            <Switch
              checked={aiAssistantEnabled}
              disabled={toggleAiAssistant.isPending}
              onCheckedChange={(val) => toggleAiAssistant.mutate(val)}
              className="flex-shrink-0 mt-1"
            />
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <div className="vcp-card p-5">
          <div className="flex items-center gap-2 mb-1">
            <Bell size={16} className="text-primary" />
            <h2 className="font-semibold text-foreground">Notification Center Controls</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-4">
            These settings apply to every user in this village.
          </p>

          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Notifications</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Show the bell and save alerts.</p>
                  </div>
                  <Switch checked={notificationCenterEnabled} onCheckedChange={setNotificationCenterEnabled} />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Phone alerts</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Ring phones for allowed alerts.</p>
                  </div>
                  <Switch checked={pushNotificationsEnabled} onCheckedChange={setPushNotificationsEnabled} disabled={!notificationCenterEnabled} />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">Member choice</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Let users mute normal updates.</p>
                  </div>
                  <Switch checked={allowUserCustomization} onCheckedChange={setAllowUserCustomization} disabled={!notificationCenterEnabled} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-muted/40 p-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">Feed posts</p>
                  <p className="text-xs text-muted-foreground mt-0.5">New posts and announcements.</p>
                </div>
                <Switch checked={feedNotificationsEnabled} onCheckedChange={(value) => {
                  setFeedNotificationsEnabled(value);
                  updateCategoryPreference('feed', 'inApp', value);
                  updateCategoryPreference('feed', 'push', value);
                }} disabled={!notificationCenterEnabled} />
              </div>

              <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-muted/40 p-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">Village status</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Short daily village updates.</p>
                </div>
                <Switch checked={statusNotificationsEnabled} onCheckedChange={(value) => {
                  setStatusNotificationsEnabled(value);
                  updateCategoryPreference('status', 'inApp', value);
                  updateCategoryPreference('status', 'push', value);
                }} disabled={!notificationCenterEnabled} />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-sm font-semibold text-foreground">Other alert groups</p>
              <p className="text-xs text-muted-foreground mt-0.5">Simple controls for common village work.</p>

              <div className="mt-3 grid gap-3">
                {simpleNotificationGroups.filter((group) => group.key !== 'village_updates').map((group) => (
                  <div key={group.key} className="flex items-start justify-between gap-4 rounded-lg bg-background/70 p-3">
                    <div>
                      <p className="text-sm font-medium text-foreground">{group.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{group.description}</p>
                    </div>
                    <Switch
                      checked={isCategoryGroupEnabled(group.categories)}
                      onCheckedChange={(value) => setCategoryGroup(group.categories, value)}
                      disabled={!notificationCenterEnabled}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <div className="flex items-center gap-2">
                <Newspaper size={15} className="text-primary" />
                <Label className="text-sm font-semibold">Feed Page Name</Label>
              </div>
              <Input value={feedDisplayName} onChange={(e) => setFeedDisplayName(e.target.value)} placeholder="Village Feed" className="mt-2" />
              <p className="mt-1 text-xs text-muted-foreground">This name appears on the feed page and related notification text.</p>
            </div>

            <Button
              className="btn-primary-gradient"
              onClick={() => saveNotificationSettings.mutate()}
              disabled={saveNotificationSettings.isPending || notificationSettingsQuery.isLoading}
            >
              {saveNotificationSettings.isPending
                ? <><Loader2 size={14} className="mr-2 animate-spin" />Saving...</>
                : <><Save size={14} className="mr-2" />Save Notification Settings</>
              }
            </Button>
          </div>
        </div>
      )}

      {/* Village Location Map — editable by admin + super_admin */}
      <div className="vcp-card p-5">
        {isSuperAdmin && (
          <div className="mb-5 border-b border-border pb-5">
            <div className="flex items-center gap-2 mb-1">
              <Package size={16} className="text-primary" />
              <h2 className="font-semibold text-foreground">App Update Download</h2>
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              Upload a new APK and notify village members. The notification button downloads the app directly.
            </p>

            <div className="space-y-3">
              {appDownloadUrl && (
                <div className="grid gap-3 rounded-xl border border-border bg-muted/40 p-3 sm:grid-cols-[auto_1fr_auto] sm:items-center">
                  <div className="flex items-center justify-center rounded-lg border border-border bg-background p-2">
                    <img src={appReleaseQrImgSrc} alt="Latest APK download QR code" className="h-32 w-32 object-contain" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <QrCode size={15} className="text-primary" />
                      <p className="text-sm font-semibold text-foreground">
                        Scan to download latest app{(currentVillage as any).app_version ? `: ${(currentVillage as any).app_version}` : ''}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Open phone camera or scanner, scan this code, then download the APK in browser.
                    </p>
                    <p className="truncate text-xs font-medium text-primary">
                      {publicAppDownloadUrl}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {(currentVillage as any).app_release_notes || 'Ready to download'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 sm:flex-col">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => downloadFile(appDownloadUrl, APP_RELEASE_FILENAME)}
                    >
                      <Download size={14} className="mr-2" /> Download
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={copyPublicAppDownloadLink}
                    >
                      <Globe size={14} className="mr-2" /> Copy Website
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={copyAppDownloadLink}
                    >
                      <Copy size={14} className="mr-2" /> Copy APK Link
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-sm">Version</Label>
                  <Input
                    value={appVersion}
                    onChange={(e) => setAppVersion(e.target.value)}
                    placeholder="e.g. 1.0.3"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-sm">APK File</Label>
                  <Input
                    ref={appFileRef}
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    onChange={(e) => setAppFile(e.target.files?.[0] ?? null)}
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label className="text-sm">Update Message</Label>
                <Textarea
                  value={appReleaseNotes}
                  onChange={(e) => setAppReleaseNotes(e.target.value)}
                  rows={3}
                  className="mt-1 resize-none"
                  placeholder="Short message shown in the notification..."
                />
              </div>

              <Button
                className="btn-primary-gradient"
                onClick={() => publishAppUpdate.mutate()}
                disabled={publishAppUpdate.isPending || !appFile}
              >
                {publishAppUpdate.isPending
                  ? <><Loader2 size={14} className="mr-2 animate-spin" />Publishing...</>
                  : <><Upload size={14} className="mr-2" />Publish and Notify</>
                }
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <MapPin size={16} className="text-primary" />
            <h2 className="font-semibold text-foreground">Village Location on Map</h2>
          </div>
          {villageLat && villageLng && (
            <span className="text-xs text-success flex items-center gap-1 bg-success/10 border border-success/20 rounded-full px-2 py-0.5">
              <CheckCircle size={11} /> Location set
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mb-4">
          Set the exact location of your village — this pin will show on the Village Map for all residents. <strong>Click</strong> on the map to place, <strong>drag</strong> to move, or <strong>remove</strong> the pin.
        </p>

        {!isAdmin ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            🔒 Only admins can set the village location.
          </div>
        ) : (
          <>
            {/* Coordinate inputs + geolocate */}
            <div className="flex items-end gap-2 mb-3">
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Latitude</Label>
                <Input
                  value={latInput}
                  onChange={e => setLatInput(e.target.value)}
                  onBlur={handleManualInput}
                  placeholder="e.g. 14.4673"
                  className="mt-0.5 h-9 text-sm"
                />
              </div>
              <div className="flex-1">
                <Label className="text-xs text-muted-foreground">Longitude</Label>
                <Input
                  value={lngInput}
                  onChange={e => setLngInput(e.target.value)}
                  onBlur={handleManualInput}
                  placeholder="e.g. 78.8242"
                  className="mt-0.5 h-9 text-sm"
                />
              </div>
              <Button type="button" variant="outline" className="h-9 text-xs whitespace-nowrap" onClick={handleGeolocate}>
                <Navigation size={12} className="mr-1" /> My Location
              </Button>
              {(villageLat || villageLng) && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 text-xs whitespace-nowrap text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={handleRemovePin}
                >
                  <Trash2 size={12} className="mr-1" /> Remove
                </Button>
              )}
            </div>

            {/* Map */}
            <div className="rounded-xl overflow-hidden border border-border mb-3" style={{ height: 320, position: 'relative' }}>
              <MapContainer
                key={mapKey}
                center={mapCenter}
                zoom={villageLat ? 14 : 5}
                style={{ width: '100%', height: '100%' }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <MapClickHandler onPick={(la, lo) => {
                  setVillageLat(la);
                  setVillageLng(lo);
                  setLatInput(la.toFixed(6));
                  setLngInput(lo.toFixed(6));
                }} />
                {villageLat && villageLng && (
                  <>
                    <RecenterMap lat={villageLat} lng={villageLng} />
                    <Marker
                      position={[villageLat, villageLng]}
                      icon={villagePinIcon}
                      draggable={true}
                      eventHandlers={{
                        dragend(e) {
                          const pos = (e.target as L.Marker).getLatLng();
                          setVillageLat(pos.lat);
                          setVillageLng(pos.lng);
                          setLatInput(pos.lat.toFixed(6));
                          setLngInput(pos.lng.toFixed(6));
                        }
                      }}
                    />
                  </>
                )}
              </MapContainer>

              {/* Hint overlay */}
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-[1000] bg-background/90 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs text-muted-foreground pointer-events-none shadow whitespace-nowrap">
                {villageLat && villageLng
                  ? `📍 ${villageLat.toFixed(5)}, ${villageLng.toFixed(5)} — Drag pin to move`
                  : '👆 Click anywhere on the map to place village pin'}
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                className="btn-primary-gradient flex-1"
                onClick={() => saveLocation.mutate()}
                disabled={saveLocation.isPending}
              >
                {saveLocation.isPending
                  ? <><Loader2 size={14} className="mr-2 animate-spin" />Saving...</>
                  : villageLat && villageLng
                    ? <><MapPin size={14} className="mr-2" />Save Village Location</>
                    : <><Trash2 size={14} className="mr-2" />Remove Village Pin</>
                }
              </Button>
            </div>
          </>
        )}
      </div>

      {/* Village Stats */}
      <div className="vcp-card p-5">
        <h2 className="font-semibold text-foreground mb-3">Village Details</h2>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[
            { label: 'Village ID', value: currentVillage.id.slice(0, 8) + '...' },
            { label: 'Country', value: currentVillage.country },
            { label: 'Status', value: currentVillage.is_active ? '✅ Active' : '❌ Inactive' },
            { label: 'Theme Color', value: currentVillage.theme_color ?? '#16a34a' },
          ].map(item => (
            <div key={item.label} className="bg-muted/40 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="font-medium text-foreground mt-0.5">{item.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Change Password ── */}
      <div className="vcp-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound size={16} className="text-primary" />
            <h2 className="font-semibold text-foreground">Change Password</h2>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPwOpen(v => !v);
              setCurrentPw(''); setNewPw(''); setConfirmPw('');
            }}
          >
            {pwOpen ? <><X size={14} className="mr-1" />Cancel</> : <>Change</>}
          </Button>
        </div>

        {!pwOpen && (
          <p className="text-sm text-muted-foreground">Keep your account secure with a strong, unique password.</p>
        )}

        {pwOpen && (
          <ChangePasswordForm
            profile={profile}
            onDone={() => { setPwOpen(false); setCurrentPw(''); setNewPw(''); setConfirmPw(''); }}
            currentPw={currentPw} setCurrentPw={setCurrentPw}
            newPw={newPw} setNewPw={setNewPw}
            confirmPw={confirmPw} setConfirmPw={setConfirmPw}
            showCurrent={showCurrent} setShowCurrent={setShowCurrent}
            showNew={showNew} setShowNew={setShowNew}
            showConfirm={showConfirm} setShowConfirm={setShowConfirm}
          />
        )}
      </div>
    </div>
  );
};

// ── Inline password change form ──────────────────────────────────────────────
interface CPFProps {
  profile: any;
  onDone: () => void;
  currentPw: string; setCurrentPw: (v: string) => void;
  newPw: string; setNewPw: (v: string) => void;
  confirmPw: string; setConfirmPw: (v: string) => void;
  showCurrent: boolean; setShowCurrent: (v: boolean) => void;
  showNew: boolean; setShowNew: (v: boolean) => void;
  showConfirm: boolean; setShowConfirm: (v: boolean) => void;
}

const ChangePasswordForm: React.FC<CPFProps> = ({
  profile, onDone,
  currentPw, setCurrentPw, newPw, setNewPw, confirmPw, setConfirmPw,
  showCurrent, setShowCurrent, showNew, setShowNew, showConfirm, setShowConfirm,
}) => {
  const passwordMutation = useMutation({
    mutationFn: async () => {
      const email = `${profile!.mobile_number}@villageconnect.app`;
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: currentPw });
      if (signInErr) throw new Error('Current password is incorrect');
      const { error } = await supabase.auth.updateUser({ password: newPw });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Password changed!'); onDone(); },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to change password'),
  });

  const handleSubmit = () => {
    if (!currentPw) return toast.error('Enter your current password');
    if (newPw.length < 6) return toast.error('New password must be at least 6 characters');
    if (newPw !== confirmPw) return toast.error('Passwords do not match');
    if (newPw === currentPw) return toast.error('New password must differ from current');
    passwordMutation.mutate();
  };

  const strengthLabel = newPw.length < 4 ? 'Weak' : newPw.length < 7 ? 'Fair' : newPw.length < 10 ? 'Good' : 'Strong';

  return (
    <div className="space-y-4">
      {/* Current password */}
      <div>
        <Label className="text-sm">Current Password</Label>
        <div className="relative mt-1">
          <Input type={showCurrent ? 'text' : 'password'} value={currentPw} onChange={e => setCurrentPw(e.target.value)} placeholder="Enter current password" className="pr-10" />
          <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowCurrent(!showCurrent)}>
            {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      </div>
      {/* New password */}
      <div>
        <Label className="text-sm">New Password</Label>
        <div className="relative mt-1">
          <Input type={showNew ? 'text' : 'password'} value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="Min. 6 characters" className="pr-10" />
          <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowNew(!showNew)}>
            {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        {newPw.length > 0 && (
          <div className="mt-1.5 flex gap-1 items-center">
            {[1,2,3,4].map(i => (
              <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${newPw.length >= i * 3 ? i <= 1 ? 'bg-destructive' : i <= 2 ? 'bg-warning' : i <= 3 ? 'bg-info' : 'bg-success' : 'bg-muted'}`} />
            ))}
            <span className="text-xs text-muted-foreground ml-1">{strengthLabel}</span>
          </div>
        )}
      </div>
      {/* Confirm password */}
      <div>
        <Label className="text-sm">Confirm New Password</Label>
        <div className="relative mt-1">
          <Input type={showConfirm ? 'text' : 'password'} value={confirmPw} onChange={e => setConfirmPw(e.target.value)} placeholder="Re-enter new password" className={`pr-10 ${confirmPw && confirmPw !== newPw ? 'border-destructive' : ''}`} />
          <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" onClick={() => setShowConfirm(!showConfirm)}>
            {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        {confirmPw && confirmPw !== newPw && <p className="text-xs text-destructive mt-1">Passwords do not match</p>}
        {confirmPw && confirmPw === newPw && newPw.length >= 6 && <p className="text-xs text-success mt-1">✓ Passwords match</p>}
      </div>
      <Button className="btn-primary-gradient" onClick={handleSubmit} disabled={passwordMutation.isPending}>
        {passwordMutation.isPending ? <><Loader2 size={14} className="mr-2 animate-spin" />Updating…</> : <><KeyRound size={14} className="mr-2" />Update Password</>}
      </Button>
    </div>
  );
};

export default SettingsPage;
