import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@/services/supabaseService';
import { uploadFile } from '@/services/storageService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import {
  Building2, Plus, X, Phone, MapPin, Tag, Search, Loader2,
  CheckCircle, Navigation, ExternalLink, Map, Trash2,
  Pencil, Camera, Link2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { compressImages } from '@/lib/imageCompression';
import { getCurrentLocation, getLocationErrorMessage } from '@/lib/geolocation';
import MediaLightbox, { MediaItem } from '@/components/MediaLightbox';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import { formatIndiaDate } from '@/lib/dateTime';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const CATEGORIES = ['Agriculture', 'Grocery', 'Medical', 'Education', 'Transportation', 'Construction', 'Textiles', 'Food & Catering', 'Electronics', 'Other'];

function MapClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}
function RecenterMap({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.setView([lat, lng], 15); }, [lat, lng, map]);
  return null;
}

const DEFAULT_LAT = 17.385;
const DEFAULT_LNG = 78.4867;
const DEFAULT_COUNTRY_CODE = '91';

const moveItemToFront = <T,>(items: T[], index: number) => {
  if (index <= 0 || index >= items.length) return items;
  const next = [...items];
  const [selected] = next.splice(index, 1);
  next.unshift(selected);
  return next;
};

const normalizeDialablePhone = (value?: string | null) => {
  if (!value) return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  const hasPlusPrefix = trimmed.startsWith('+');
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (!digitsOnly) return null;
  if (hasPlusPrefix) return `+${digitsOnly}`;
  if (trimmed.startsWith('00')) return `+${digitsOnly.slice(2)}`;

  return digitsOnly;
};

const getWhatsAppPhone = (value?: string | null) => {
  const dialable = normalizeDialablePhone(value);
  if (!dialable) return null;

  if (dialable.startsWith('+')) {
    return dialable.slice(1);
  }

  // Default local 10-digit numbers to India. Any number already saved
  // with a country code continues to work for other countries.
  if (dialable.length === 10) {
    return `${DEFAULT_COUNTRY_CODE}${dialable}`;
  }

  return dialable;
};

// ---- Business Form (shared by create & edit) ----
interface BizFormData {
  name: string; ownerName: string; category: string;
  description: string; phone: string; address: string;
  bizLat: string; bizLng: string;
}
const emptyForm: BizFormData = { name: '', ownerName: '', category: '', description: '', phone: '', address: '', bizLat: '', bizLng: '' };

const BusinessDirectoryPage: React.FC = () => {
  const { user, role } = useAuth();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const isAdmin = role === 'admin' || role === 'super_admin';

  const [showForm, setShowForm] = useState(false);
  const [editingBiz, setEditingBiz] = useState<any | null>(null);
  const [form, setForm] = useState<BizFormData>(emptyForm);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [deleteBusinessId, setDeleteBusinessId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ items: MediaItem[]; index: number } | null>(null);
  const [selectedBusiness, setSelectedBusiness] = useState<any | null>(null);
  const [mapKey, setMapKey] = useState(0);

  useOverlayBackNavigation(!!selectedBusiness, () => setSelectedBusiness(null), 'business-detail');

  // Image upload state
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [locating, setLocating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formCardRef = useRef<HTMLDivElement>(null);

  const setField = (k: keyof BizFormData) => (v: string) => setForm(f => ({ ...f, [k]: v }));

  const villageLat = Number(currentVillage?.latitude) || DEFAULT_LAT;
  const villageLng = Number(currentVillage?.longitude) || DEFAULT_LNG;
  const pickedLat = form.bizLat ? parseFloat(form.bizLat) : null;
  const pickedLng = form.bizLng ? parseFloat(form.bizLng) : null;
  const mapCenter: [number, number] = [pickedLat ?? villageLat, pickedLng ?? villageLng];

  const { data: businesses = [], isLoading } = useQuery({
    queryKey: ['businesses', currentVillage?.id],
    enabled: !!currentVillage,
    queryFn: async () => {
      const { data } = await supabase
        .from('businesses')
        .select('*, profiles!businesses_owner_id_fkey(full_name, avatar_url)')
        .eq('village_id', currentVillage!.id)
        .order('is_verified', { ascending: false })
        .order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const visibleBusinesses = (businesses as any[]).filter((business: any) => {
    if (isAdmin) return true;
    if (business.is_verified) return true;
    return business.owner_id === user?.id;
  });

  const resetForm = () => {
    setShowForm(false); setEditingBiz(null); setForm(emptyForm);
    imagePreviews.forEach(u => URL.revokeObjectURL(u));
    setImageFiles([]); setImagePreviews([]);
  };

  const startEdit = (b: any) => {
    setEditingBiz(b);
    setForm({
      name: b.name, ownerName: b.owner_name ?? '', category: b.category,
      description: b.description ?? '', phone: b.phone ?? '',
      address: b.address ?? '',
      bizLat: b.latitude ? String(b.latitude) : '',
      bizLng: b.longitude ? String(b.longitude) : '',
    });
    setImageFiles([]); setImagePreviews([]);
    setShowForm(false);
    setMapKey(k => k + 1);
  };

  useEffect(() => {
    if (!showForm && !editingBiz) return;
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [showForm, editingBiz]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 5 - imageFiles.length);
    if (!files.length) return;
    const valid = files.filter(f => f.size <= 10 * 1024 * 1024);
    if (valid.length < files.length) toast.error('Some files exceed 10MB and were skipped');
    setImageFiles(prev => [...prev, ...valid].slice(0, 5));
    setImagePreviews(prev => [...prev, ...valid.map(f => URL.createObjectURL(f))].slice(0, 5));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeImage = (i: number) => {
    URL.revokeObjectURL(imagePreviews[i]);
    setImageFiles(f => f.filter((_, idx) => idx !== i));
    setImagePreviews(p => p.filter((_, idx) => idx !== i));
  };

  const makeExistingImagePrimary = (index: number) => {
    if (!editingBiz?.image_urls?.length) return;
    setEditingBiz({
      ...editingBiz,
      image_urls: moveItemToFront(editingBiz.image_urls, index),
    });
  };

  const makePreviewImagePrimary = (index: number) => {
    setImageFiles(prev => moveItemToFront(prev, index));
    setImagePreviews(prev => moveItemToFront(prev, index));
  };

  const uploadImages = async (): Promise<string[]> => {
    if (!imageFiles.length) return [];
    setUploadingImages(true);
    try {
      const compressed = await compressImages(imageFiles, 'post');
      return await Promise.all(compressed.map((file) => uploadFile(file, () => {})));
    } finally {
      setUploadingImages(false);
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error('Business name is required');
      const newImageUrls = await uploadImages();
      const { error } = await supabase.from('businesses').insert({
        village_id: currentVillage!.id,
        owner_id: user!.id,
        name: form.name,
        category: form.category || 'Other',
        description: form.description || null,
        phone: form.phone || null,
        address: form.address || null,
        owner_name: form.ownerName || null,
        is_verified: false,
        latitude: form.bizLat ? parseFloat(form.bizLat) : null,
        longitude: form.bizLng ? parseFloat(form.bizLng) : null,
        image_urls: newImageUrls,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      toast.success('Business listed! Pending admin verification.');
    },
    onError: (e: Error) => { setUploadingImages(false); toast.error(e.message); },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editingBiz || !form.name.trim()) throw new Error('Business name is required');
      if (!user?.id) throw new Error('Please sign in again and retry');
      const newImageUrls = await uploadImages();
      let query = supabase.from('businesses').update({
        name: form.name,
        category: form.category || 'Other',
        description: form.description || null,
        phone: form.phone || null,
        address: form.address || null,
        owner_name: form.ownerName || null,
        latitude: form.bizLat ? parseFloat(form.bizLat) : null,
        longitude: form.bizLng ? parseFloat(form.bizLng) : null,
        image_urls: editingBiz.image_urls?.concat(newImageUrls) ?? newImageUrls,
        updated_at: new Date().toISOString(),
      } as any).eq('id', editingBiz.id);
      if (!isAdmin) {
        query = query.eq('owner_id', user.id);
      }
      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => {
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      toast.success('Business updated!');
    },
    onError: (e: Error) => { setUploadingImages(false); toast.error(e.message); },
  });

  const verifyBusiness = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('businesses').update({ is_verified: true } as any).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['businesses'] }); toast.success('Business verified!'); },
  });

  const deleteBusiness = useMutation({
    mutationFn: async (id: string) => {
      if (!user?.id) throw new Error('Please sign in again and retry');
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Please sign in again and retry');

      const { data, error } = await supabase.functions.invoke('business-delete', {
        body: { businessId: id },
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (error) {
        throw error;
      }
      return data as { businessId?: string };
    },
    onSuccess: (data) => {
      const deletedId = data?.businessId ?? deleteBusinessId;
      setDeleteBusinessId(null);
      setSelectedBusiness((prev: any) => prev?.id === deletedId ? null : prev);
      setEditingBiz((prev: any) => prev?.id === deletedId ? null : prev);
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      toast.success('Business removed');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateBusinessImages = useMutation({
    mutationFn: async ({ id, image_urls }: { id: string; image_urls: string[] }) => {
      const { error } = await supabase.from('businesses').update({
        image_urls,
        updated_at: new Date().toISOString(),
      } as any).eq('id', id);
      if (error) throw error;
      return image_urls;
    },
    onSuccess: (image_urls, variables) => {
      queryClient.invalidateQueries({ queryKey: ['businesses'] });
      setSelectedBusiness((prev: any) => prev?.id === variables.id ? { ...prev, image_urls } : prev);
      setEditingBiz((prev: any) => prev?.id === variables.id ? { ...prev, image_urls } : prev);
      toast.success('Business images updated');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const filtered = visibleBusinesses.filter((b: any) => {
    const matchSearch = !search || b.name?.toLowerCase().includes(search.toLowerCase()) ||
      b.description?.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCat === 'all' || b.category === filterCat;
    return matchSearch && matchCat;
  });

  const handleGeolocate = async () => {
    setLocating(true);
    try {
      const location = await getCurrentLocation();
      setField('bizLat')(location.latitude.toFixed(6));
      setField('bizLng')(location.longitude.toFixed(6));
      toast.success('Location detected');
    } catch (error) {
      toast.error(getLocationErrorMessage(error));
    } finally {
      setLocating(false);
    }
  };

  const canEdit = (b: any) => isAdmin || b.owner_id === user?.id;
  const canManageBusiness = (b: any) => isAdmin || b.owner_id === user?.id;
  const canDeleteBusiness = (b: any) => isAdmin || b.owner_id === user?.id;

  const isMutating = createMutation.isPending || editMutation.isPending || uploadingImages;
  const isUpdatingBusinessImages = updateBusinessImages.isPending;

  useEffect(() => {
    if (!selectedBusiness) return;
    const nextSelected = visibleBusinesses.find((business: any) => business.id === selectedBusiness.id);
    if (!nextSelected) {
      setSelectedBusiness(null);
      return;
    }
    if (nextSelected !== selectedBusiness) {
      setSelectedBusiness(nextSelected);
    }
  }, [selectedBusiness, visibleBusinesses]);

  const openBusinessDetails = (business: any) => {
    setSelectedBusiness(business);
  };

  const saveBusinessImages = (business: any, imageUrls: string[]) => {
    updateBusinessImages.mutate({ id: business.id, image_urls: imageUrls });
  };

  const deleteExistingBusinessImage = (business: any, index: number) => {
    const nextUrls = (business.image_urls ?? []).filter((_: string, idx: number) => idx !== index);
    saveBusinessImages(business, nextUrls);
  };

  const setBusinessDisplayImage = (business: any, index: number) => {
    const nextUrls = moveItemToFront((business.image_urls ?? []) as string[], index);
    saveBusinessImages(business, nextUrls);
  };

  // ---- Shared form UI ----
  const renderForm = (isEdit: boolean) => (
    <div ref={formCardRef} className={cn("vcp-card p-5 mb-5 animate-fade-in-up", isEdit && "border-2 border-primary/30")}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-foreground">{isEdit ? 'Edit Business' : 'Add Your Business'}</h3>
        <Button size="sm" variant="ghost" onClick={resetForm}><X size={14} /></Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <Label className="text-sm">Business Name *</Label>
          <Input value={form.name} onChange={e => setField('name')(e.target.value)} placeholder="Business name" className="mt-1" />
        </div>
        <div>
          <Label className="text-sm">Owner Name</Label>
          <div className="relative mt-1">
            <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={form.ownerName} onChange={e => setField('ownerName')(e.target.value)} placeholder="Owner's name" className="pl-8" />
          </div>
        </div>
        <div>
          <Label className="text-sm">Category</Label>
          <Select value={form.category} onValueChange={setField('category')}>
            <SelectTrigger className="mt-1"><SelectValue placeholder="Select category" /></SelectTrigger>
            <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-sm">Phone</Label>
          <div className="relative mt-1">
            <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={form.phone} onChange={e => setField('phone')(e.target.value)} placeholder="9876543210 or +1 555 123 4567" className="pl-8" />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Local 10-digit numbers default to India (+91). Add your country code for other countries.</p>
        </div>
        <div className="sm:col-span-2">
          <Label className="text-sm">Address</Label>
          <div className="relative mt-1">
            <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={form.address} onChange={e => setField('address')(e.target.value)} placeholder="Full address" className="pl-8" />
          </div>
        </div>
        <div className="sm:col-span-2">
          <Label className="text-sm">Description</Label>
          <Textarea value={form.description} onChange={e => setField('description')(e.target.value)} placeholder="What does your business offer?" className="mt-1 resize-none" rows={2} />
        </div>
      </div>

      {/* Photos upload */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <Label className="text-sm block">Business Photos</Label>
          <span className="text-[11px] text-muted-foreground">First photo is used as the display picture</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Existing photos (edit mode) */}
          {isEdit && (editingBiz?.image_urls ?? []).map((url: string, i: number) => (
              <div key={url} className={cn("relative group w-20 h-20 rounded-xl overflow-hidden border", i === 0 ? "border-primary ring-2 ring-primary/20" : "border-border")}>
                <img
                  src={url}
                  alt={i === 0 ? 'Business display picture' : 'Business photo'}
                  className="w-full h-full object-contain bg-muted"
                  onClick={() =>
                    setLightbox({
                      items: (editingBiz.image_urls ?? []).map((u: string) => ({ url: u, type: 'image' as const })),
                      index: i
                    })
                  }
                />

                {i === 0 && (
                  <div className="absolute left-1 right-6 top-1 rounded bg-primary/90 px-1.5 py-0.5 text-center text-[10px] font-medium text-primary-foreground">
                    Display
                  </div>
                )}

                {canManageBusiness(editingBiz) && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (editingBiz.image_urls ?? []).filter((_: string, idx: number) => idx !== i);
                      setEditingBiz({ ...editingBiz, image_urls: updated });
                    }}
                    className="absolute top-1 right-1 w-5 h-5 bg-black/70 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100"
                  >
                    <X size={10} className="text-white" />
                  </button>
                )}

                {canManageBusiness(editingBiz) && (
                  <button
                    type="button"
                    onClick={() => makeExistingImagePrimary(i)}
                    className={cn(
                      "absolute inset-x-1 bottom-1 rounded px-1 py-0.5 text-[10px] text-white transition-opacity",
                      i === 0 ? "bg-primary/90 opacity-100" : "bg-black/70 opacity-0 group-hover:opacity-100"
                    )}
                  >
                    {i === 0 ? 'Display image' : 'Make display'}
                  </button>
                )}
              </div>
            ))}
          {/* {isEdit && (editingBiz?.image_urls ?? []).map((url: string, i: number) => (
            <div key={url} className="relative group w-20 h-20 rounded-xl overflow-hidden border border-border">
              <img src={url} alt="" className="w-full h-full object-cover cursor-pointer"
                onClick={() => setLightbox({ items: (editingBiz.image_urls ?? []).map((u: string) => ({ url: u, type: 'image' as const })), index: i })} />
            </div>
          ))} */}
          {/* New previews */}
          {imagePreviews.map((src, i) => (
            <div key={i} className={cn("relative group w-20 h-20 rounded-xl overflow-hidden border", i === 0 ? "border-primary ring-2 ring-primary/20" : "border-border")}>
              <img src={src} alt={i === 0 ? 'Selected display picture preview' : 'Selected business photo preview'} className="w-full h-full object-contain bg-muted" />
              {i === 0 && (
                <div className="absolute left-1 right-6 top-1 rounded bg-primary/90 px-1.5 py-0.5 text-center text-[10px] font-medium text-primary-foreground">
                  Display
                </div>
              )}
              <button
                type="button"
                onClick={() => removeImage(i)}
                className="absolute top-1 right-1 w-5 h-5 bg-black/70 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X size={10} className="text-white" />
              </button>
              <button
                type="button"
                onClick={() => makePreviewImagePrimary(i)}
                className={cn(
                  "absolute inset-x-1 bottom-1 rounded px-1 py-0.5 text-[10px] text-white transition-opacity",
                  i === 0 ? "bg-primary/90 opacity-100" : "bg-black/70 opacity-0 group-hover:opacity-100"
                )}
              >
                {i === 0 ? 'Display image' : 'Make display'}
              </button>
            </div>
          ))}
          {/* Add button */}
          {imageFiles.length < 5 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-20 h-20 rounded-xl border-2 border-dashed border-border hover:border-primary hover:bg-primary/5 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors"
            >
              <Camera size={18} />
              <span className="text-xs">Add</span>
            </button>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageSelect} />
        </div>
        <p className="text-xs text-muted-foreground mt-1">Up to 5 photos · Auto-compressed</p>
      </div>

      {/* Map Location Picker */}
      <div className="border border-border rounded-xl overflow-hidden mb-4">
        <div className="flex flex-col gap-2 px-4 py-2.5 bg-muted/50 border-b border-border sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <MapPin size={14} className="text-primary" />
            <span className="text-sm font-medium text-foreground">Shop Location</span>
            <span className="text-xs text-muted-foreground">(optional)</span>
          </div>
          <Button type="button" size="sm" variant="outline" className="h-8 w-full text-xs sm:h-7 sm:w-auto" onClick={handleGeolocate} loading={locating} loadingText="Detecting...">
            <Navigation size={11} className="mr-1" />Use My Location
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-3 px-4 py-2 bg-muted/30 border-b border-border sm:grid-cols-2">
          <div className="flex-1">
            <Label className="text-xs text-muted-foreground">Latitude</Label>
            <Input value={form.bizLat} onChange={e => setField('bizLat')(e.target.value)} placeholder="e.g. 14.4673" className="mt-0.5 h-8 text-sm" />
          </div>
          <div className="flex-1">
            <Label className="text-xs text-muted-foreground">Longitude</Label>
            <Input value={form.bizLng} onChange={e => setField('bizLng')(e.target.value)} placeholder="e.g. 78.8242" className="mt-0.5 h-8 text-sm" />
          </div>
        </div>
        <div style={{ height: 220, position: 'relative' }}>
          <MapContainer
            key={mapKey}
            center={mapCenter}
            zoom={pickedLat ? 15 : 13}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          >
            <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapClickHandler onPick={(la, lo) => { setField('bizLat')(la.toFixed(6)); setField('bizLng')(lo.toFixed(6)); }} />
            {pickedLat && pickedLng && (
              <>
                <RecenterMap lat={pickedLat} lng={pickedLng} />
                <Marker
                  position={[pickedLat, pickedLng]}
                  draggable={true}
                  eventHandlers={{
                    dragend(e) {
                      const pos = (e.target as L.Marker).getLatLng();
                      setField('bizLat')(pos.lat.toFixed(6));
                      setField('bizLng')(pos.lng.toFixed(6));
                    }
                  }}
                />
              </>
            )}
          </MapContainer>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-[500] bg-background/90 backdrop-blur-sm border border-border rounded-full px-3 py-1 text-xs text-muted-foreground pointer-events-none shadow">
            {pickedLat && pickedLng ? `📍 ${pickedLat.toFixed(4)}, ${pickedLng.toFixed(4)}` : '👆 Click map to pin location'}
          </div>
        </div>
      </div>

      <Button
        className="btn-primary-gradient w-full"
        onClick={() => isEdit ? editMutation.mutate() : createMutation.mutate()}
        loading={isMutating}
        loadingText={isEdit ? 'Saving Changes...' : uploadingImages ? 'Uploading Images...' : 'Submitting...'}
      >
        {isEdit ? 'Save Changes' : 'Submit for Listing'}
      </Button>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto px-3 py-5 sm:px-4 sm:py-6">
      {/* Header */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 bg-secondary rounded-xl flex items-center justify-center">
            <Building2 size={20} className="text-secondary-foreground" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-foreground sm:text-xl">Business Directory</h1>
            <p className="text-xs text-muted-foreground">Local businesses in {currentVillage?.name}</p>
          </div>
        </div>
        <Button size="sm" className="btn-primary-gradient w-full sm:w-auto" onClick={() => { setShowForm(!showForm); setEditingBiz(null); setForm(emptyForm); setMapKey(k => k + 1); }}>
          {showForm ? <X size={14} className="mr-1" /> : <Plus size={14} className="mr-1" />}
          {showForm ? 'Cancel' : 'List Business'}
        </Button>
      </div>

      {/* Create Form */}
      {showForm && !editingBiz && renderForm(false)}

      {/* Edit Form */}
      {editingBiz && renderForm(true)}

      {/* Search + Filter */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <div className="relative flex-1 min-w-[160px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search businesses..." className="pl-8" />
        </div>
        <Select value={filterCat} onValueChange={setFilterCat}>
          <SelectTrigger className="w-full sm:w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Business Grid */}
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 size={24} className="animate-spin text-primary" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="text-5xl mb-3">🏪</div>
          <p className="font-medium text-foreground">No businesses found</p>
          <p className="text-sm text-muted-foreground mt-1">Be the first to list your business!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((b: any) => {
            const bizImages: MediaItem[] = (b.image_urls ?? []).map((u: string) => ({ url: u, type: 'image' as const }));
            const dialablePhone = normalizeDialablePhone(b.phone);
            const whatsappPhone = getWhatsAppPhone(b.phone);
            return (
              <div key={b.id} className="vcp-card overflow-hidden h-full cursor-pointer transition-shadow hover:shadow-md" onClick={() => openBusinessDetails(b)}>
                {/* Photo strip */}
                {/* {bizImages.length > 0 && (
                  <div className={cn(
                    "relative overflow-hidden",
                    bizImages.length === 1 ? "h-44" : "h-36 grid gap-0.5",
                    bizImages.length === 2 && "grid-cols-2",
                    bizImages.length >= 3 && "grid-cols-3",
                  )}>
                    {bizImages.slice(0, 3).map((item, i) => (
                      <div
                        key={i}
                        className="relative overflow-hidden cursor-pointer group"
                        style={{ height: bizImages.length === 1 ? '100%' : undefined }}
                        onClick={() => setLightbox({ items: bizImages, index: i })}
                      >
                        <img src={item.url} alt="" className="w-full h-full object-contain bg-muted hover:scale-105 transition-transform duration-300" />
                        {i === 2 && bizImages.length > 3 && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                            <span className="text-white font-bold text-lg">+{bizImages.length - 3}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )} */}
                  {/* Cover Image */}
                  {bizImages.length > 0 && (
                    <div
                      className="h-44 w-full overflow-hidden cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBusinessDetails(b);
                      }}
                    >
                      <img
                        src={bizImages[0].url}
                        alt={b.name}
                        className="w-full h-full object-contain bg-muted hover:scale-105 transition-transform"
                      />
                    </div>
                  )}

                <div className="flex h-full flex-col p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {/* Owner avatar */}
                      {/* {b.profiles && (
                        <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5">
                          <AvatarImage src={b.profiles?.avatar_url ?? ''} />
                          <AvatarFallback className="bg-primary/15 text-primary text-xs font-bold">
                            {b.profiles?.full_name?.charAt(0) ?? '?'}
                          </AvatarFallback>
                        </Avatar>
                      )} */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="truncate font-semibold text-sm text-foreground">{b.name}</h4>
                          {b.is_verified && <CheckCircle size={13} className="text-success flex-shrink-0" />}
                        </div>
                        {!b.is_verified && canManageBusiness(b) && (
                          <p className="mt-0.5 text-[11px] font-medium text-amber-600">Pending admin verification</p>
                        )}
                        {b.owner_name && <p className="truncate text-xs text-muted-foreground">{b.owner_name}</p>}
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] text-secondary-foreground whitespace-nowrap">
                      <Tag size={10} />{b.category}
                    </span>
                  </div>

                  {b.description && <p className="text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-2">{b.description}</p>}

                  <div className="space-y-1 text-xs text-muted-foreground">
                    {dialablePhone && (
                      <div className="flex items-start gap-1.5 break-all">
                        <Phone size={11} className="text-primary" />
                        <a href={`tel:${dialablePhone}`} className="hover:text-primary">{b.phone}</a>
                      </div>
                    )}
                    {b.address && (
                      <div className="flex items-start gap-1.5">
                        <MapPin size={11} className="text-primary" />{b.address}
                      </div>
                    )}
                    {b.latitude && b.longitude && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${b.latitude},${b.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-primary hover:underline"
                      >
                        <Navigation size={11} />Directions
                      </a>
                    )}
                  </div>

                  {/* Creator info */}
                  <div className="mt-2 flex flex-col text-[11px] text-muted-foreground">
                    {b.profiles && (
                      <span>
                        Added by <span className="font-medium text-foreground">{b.profiles.full_name}</span>
                      </span>
                    )}
                    {b.updated_at && (
                      <span>
                        Edited {formatIndiaDate(b.updated_at)}
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {dialablePhone && (
                      <a href={`tel:${dialablePhone}`} className="flex-1 min-w-[120px]">
                        <Button size="sm" className="h-8 w-full text-xs" onClick={(e) => e.stopPropagation()}>
                          <Phone size={12} className="mr-1" />Call
                        </Button>
                      </a>
                    )}
                    {whatsappPhone && (
                      <a
                        href={`https://wa.me/${whatsappPhone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[120px]"
                      >
                        <Button size="sm" variant="outline" className="h-8 w-full text-xs border-green-500 text-green-600" onClick={(e) => e.stopPropagation()}>
                          WhatsApp
                        </Button>
                      </a>
                    )}

                    {canEdit(b) && (
                      <Button size="sm" variant="outline" className="h-8 min-w-[120px] flex-1 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(b);
                        }}>
                        <Pencil size={12} className="mr-1" />Edit
                      </Button>
                    )}
                    {isAdmin && !b.is_verified && (
                      <Button size="sm" variant="outline" className="h-8 min-w-[120px] flex-1 text-xs border-success text-success hover:bg-success/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          verifyBusiness.mutate(b.id);
                        }}>
                        <CheckCircle size={12} className="mr-1" />Verify
                      </Button>
                    )}
                    {canDeleteBusiness(b) && (
                      <Button size="sm" variant="outline" className="h-8 px-3 text-xs border-destructive text-destructive hover:bg-destructive/10"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteBusinessId(b.id);
                        }}>
                        <Trash2 size={12} />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* All Businesses Map */}
      {!isLoading && visibleBusinesses.length > 0 && (() => {
        const mappedBizs = visibleBusinesses.filter((b: any) => b.latitude && b.longitude);
        if (mappedBizs.length === 0) return null;
        const centerLat = mappedBizs.reduce((s: number, b: any) => s + Number(b.latitude), 0) / mappedBizs.length;
        const centerLng = mappedBizs.reduce((s: number, b: any) => s + Number(b.longitude), 0) / mappedBizs.length;
        return (
          <div className="vcp-card overflow-hidden mt-6">
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-border bg-muted/40">
              <Map size={15} className="text-primary" />
              <span className="text-sm font-semibold text-foreground">Businesses on Map</span>
              <span className="text-xs text-muted-foreground sm:ml-auto">{mappedBizs.length} location{mappedBizs.length !== 1 ? 's' : ''} pinned</span>
            </div>
            <div style={{ height: 360, position: 'relative' }}>
              <MapContainer
                center={[centerLat, centerLng]} zoom={14}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                scrollWheelZoom={false}
              >
                <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {mappedBizs.map((b: any) => (
                  <Marker key={b.id} position={[Number(b.latitude), Number(b.longitude)]}>
                    <Popup>
                      <div style={{ minWidth: 140 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{b.name} {b.is_verified && '✓'}</div>
                        <div style={{ fontSize: 11, color: '#6b7280' }}>{b.category}</div>
                        {b.owner_name && <div style={{ fontSize: 11, color: '#6b7280' }}>{b.owner_name}</div>}
                        {b.phone && <a href={`tel:${b.phone}`} style={{ fontSize: 11, color: '#2563eb', display: 'block', marginTop: 4 }}>{b.phone}</a>}
                        {b.address && <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>{b.address}</div>}
                        <a href={`https://www.google.com/maps?q=${b.latitude},${b.longitude}`} target="_blank" rel="noopener noreferrer"
                          style={{ fontSize: 11, color: '#2563eb', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                          <ExternalLink size={10} />Open in Maps
                        </a>
                      </div>
                    </Popup>
                  </Marker>
                ))}
              </MapContainer>
            </div>
          </div>
        );
      })()}

      {/* Lightbox */}
      {lightbox && <MediaLightbox items={lightbox.items} initialIndex={lightbox.index} onClose={() => setLightbox(null)} />}

      <Dialog open={!!selectedBusiness} onOpenChange={(open) => !open && setSelectedBusiness(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedBusiness && (() => {
            const detailImages: string[] = selectedBusiness.image_urls ?? [];
            const detailMedia: MediaItem[] = detailImages.map((url: string) => ({ url, type: 'image' as const }));
            const canManageSelectedBusiness = canManageBusiness(selectedBusiness);
            const detailDialablePhone = normalizeDialablePhone(selectedBusiness.phone);
            const detailWhatsappPhone = getWhatsAppPhone(selectedBusiness.phone);

            return (
              <>
                <DialogHeader className="flex items-start justify-between gap-4">
                  <DialogTitle className="pr-8">{selectedBusiness.name}</DialogTitle>
                  <button
                    type="button"
                    onClick={() => setSelectedBusiness(null)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    aria-label="Close business details"
                    title="Close"
                  >
                    <X size={16} />
                  </button>
                </DialogHeader>

                <div className="space-y-4">
                  {detailImages.length > 0 && (
                    <div className="space-y-3">
                      <div
                        role="button"
                        tabIndex={0}
                        className="relative overflow-hidden rounded-xl border border-border cursor-pointer group"
                        onClick={() => setLightbox({ items: detailMedia, index: 0 })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLightbox({ items: detailMedia, index: 0 });
                          }
                        }}
                      >
                        <img
                          src={detailImages[0]}
                          alt={selectedBusiness.name}
                          className="h-56 w-full object-contain bg-muted sm:h-72"
                        />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition duration-200 group-hover:bg-black/20">
                          <span className="rounded-full bg-black/70 px-3 py-1 text-xs text-white opacity-0 transition duration-200 group-hover:opacity-100">
                            Tap to enlarge
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {detailImages.map((url: string, index: number) => (
                          <div key={`${url}-${index}`} className={cn("relative overflow-hidden rounded-xl border group", index === 0 ? "border-primary ring-2 ring-primary/20" : "border-border")}>
                            <img
                              src={url}
                              alt={`${selectedBusiness.name} ${index + 1}`}
                              className="h-20 w-full cursor-pointer object-contain bg-muted sm:h-24"
                              onClick={() => setLightbox({ items: detailMedia, index })}
                            />
                            {index === 0 && (
                              <div className="absolute left-1 right-6 top-1 rounded bg-primary/90 px-1 py-0.5 text-center text-[10px] font-medium text-primary-foreground">
                                Display
                              </div>
                            )}
                            {canManageSelectedBusiness && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setBusinessDisplayImage(selectedBusiness, index)}
                                  disabled={isUpdatingBusinessImages}
                                  className={cn(
                                    "absolute inset-x-1 bottom-1 rounded px-1 py-0.5 text-[10px] text-white transition-opacity",
                                    index === 0 ? "bg-primary/90 opacity-100" : "bg-black/70 opacity-0 group-hover:opacity-100"
                                  )}
                                >
                                  {index === 0 ? 'Display image' : 'Make display'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteExistingBusinessImage(selectedBusiness, index)}
                                  disabled={isUpdatingBusinessImages}
                                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 disabled:opacity-50"
                                >
                                  <X size={10} />
                                </button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                      <Tag size={11} />{selectedBusiness.category}
                    </span>
                    {selectedBusiness.is_verified && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2 py-1 text-xs text-success">
                        <CheckCircle size={11} />Verified
                      </span>
                    )}
                    {!selectedBusiness.is_verified && canManageSelectedBusiness && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-700">
                        Pending admin verification
                      </span>
                    )}
                  </div>

                  {selectedBusiness.description && (
                    <p className="text-sm leading-relaxed text-muted-foreground">{selectedBusiness.description}</p>
                  )}

                  <div className="space-y-2 text-sm text-muted-foreground">
                    {selectedBusiness.owner_name && <div><span className="font-medium text-foreground">Owner:</span> {selectedBusiness.owner_name}</div>}
                    {detailDialablePhone && (
                      <div className="break-all"><span className="font-medium text-foreground">Phone:</span> {selectedBusiness.phone}</div>
                    )}
                    {selectedBusiness.address && <div><span className="font-medium text-foreground">Address:</span> {selectedBusiness.address}</div>}
                    {selectedBusiness.profiles?.full_name && <div><span className="font-medium text-foreground">Added by:</span> {selectedBusiness.profiles.full_name}</div>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {detailDialablePhone && (
                      <a href={`tel:${detailDialablePhone}`} className="flex-1 min-w-[140px]">
                        <Button size="sm" className="h-9 w-full text-xs">
                          <Phone size={12} className="mr-1" />Call
                        </Button>
                      </a>
                    )}
                    {detailWhatsappPhone && (
                      <a href={`https://wa.me/${detailWhatsappPhone}`} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-[140px]">
                        <Button size="sm" variant="outline" className="h-9 w-full text-xs border-green-500 text-green-600">
                          WhatsApp
                        </Button>
                      </a>
                    )}
                    {selectedBusiness.latitude && selectedBusiness.longitude && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${selectedBusiness.latitude},${selectedBusiness.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[140px]"
                      >
                        <Button size="sm" variant="outline" className="h-9 w-full text-xs">
                          <Navigation size={12} className="mr-1" />Directions
                        </Button>
                      </a>
                    )}
                    {canManageSelectedBusiness && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 min-w-[140px] flex-1 text-xs"
                        onClick={() => {
                          setSelectedBusiness(null);
                          startEdit(selectedBusiness);
                        }}
                      >
                        <Pencil size={12} className="mr-1" />Edit Business
                      </Button>
                    )}
                    {canDeleteBusiness(selectedBusiness) && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 min-w-[140px] flex-1 text-xs border-destructive text-destructive hover:bg-destructive/10"
                        onClick={() => setDeleteBusinessId(selectedBusiness.id)}
                      >
                        <Trash2 size={12} className="mr-1" />Delete Business
                      </Button>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteBusinessId} onOpenChange={open => !open && setDeleteBusinessId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Business?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently remove this business listing.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteBusinessId && deleteBusiness.mutate(deleteBusinessId)}
              disabled={deleteBusiness.isPending}
            >
              {deleteBusiness.isPending && <Loader2 size={14} className="mr-2 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BusinessDirectoryPage;
