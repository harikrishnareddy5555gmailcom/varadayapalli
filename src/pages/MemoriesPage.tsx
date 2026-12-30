// import React, { useRef, useState, useCallback } from 'react';
// import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
// import { formatDistanceToNow } from 'date-fns';
// import { Camera, MapPin, Trash2, X, Loader2, ImagePlus, BookHeart, Play, Video, XCircle } from 'lucide-react';
// import { supabase } from '@/services/supabaseService';
// import { useAuth } from '@/contexts/AuthContext';
// import { useVillage } from '@/contexts/VillageContext';
// import { Button } from '@/components/ui/button';
// import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
// import { toast } from 'sonner';
// import { cn } from '@/lib/utils';
// import { compressImages } from '@/lib/imageCompression';
// import { downloadFile } from '@/lib/download';
// import MediaLightbox, { MediaItem } from '@/components/MediaLightbox';

// interface Memory {
//   id: string;
//   caption: string | null;
//   image_urls: string[];
//   location_tag: string | null;
//   created_at: string;
//   author_id: string;
//   profiles: { full_name: string; avatar_url: string | null } | null;
// }

// function isVideo(url: string) {
//   return /\.(mp4|mov|webm|ogg|m4v)(\?|$)/i.test(url);
// }

// function toMediaItems(urls: string[]): MediaItem[] {
//   return urls.map(url => ({ url, type: isVideo(url) ? 'video' : 'image' }));
// }

// interface UploadProgress {
//   loaded: number;
//   total: number;
//   fileName: string;
//   fileIndex: number;
//   totalFiles: number;
// }

// const MemoriesPage: React.FC = () => {
//   const { user, profile, role } = useAuth();
//   const { currentVillage } = useVillage();
//   const qc = useQueryClient();

//   const [caption, setCaption] = useState('');
//   const [locationTag, setLocationTag] = useState('');
//   const [showLocation, setShowLocation] = useState(false);
//   const [mediaFiles, setMediaFiles] = useState<File[]>([]);
//   const [mediaPreviews, setMediaPreviews] = useState<{ url: string; type: 'image' | 'video' }[]>([]);
//   const [uploading, setUploading] = useState(false);
//   const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
//   const [lightbox, setLightbox] = useState<{ items: MediaItem[]; index: number } | null>(null);

//   // Abort controller ref for cancellation
//   const abortRef = useRef<AbortController | null>(null);
//   const isCancelledRef = useRef(false);
//   const fileInputRef = useRef<HTMLInputElement>(null);

//   const isAdmin = role === 'admin' || role === 'super_admin' || role === 'moderator';

//   const { data: memories = [], isLoading } = useQuery({
//     queryKey: ['memories', currentVillage?.id],
//     queryFn: async () => {
//       const { data, error } = await (supabase as any)
//         .from('memories')
//         .select('*, profiles!memories_author_id_fkey(full_name, avatar_url)')
//         .eq('village_id', currentVillage!.id)
//         .order('created_at', { ascending: false });
//       if (error) throw error;
//       return (data ?? []) as Memory[];
//     },
//     enabled: !!currentVillage?.id,
//   });

//   const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
//     const files = Array.from(e.target.files ?? []).slice(0, 6 - mediaFiles.length);
//     if (!files.length) return;
//     // Images max 20MB, videos max 500MB
//     const valid = files.filter(f => {
//       if (f.type.startsWith('video/')) return f.size <= 500 * 1024 * 1024;
//       return f.size <= 20 * 1024 * 1024;
//     });
//     if (valid.length < files.length) toast.error('Some files exceed limits (images: 20MB, videos: 500MB)');

//     const newPreviews = valid.map(f => ({
//       url: URL.createObjectURL(f),
//       type: f.type.startsWith('video/') ? 'video' as const : 'image' as const,
//     }));
//     setMediaFiles(prev => [...prev, ...valid].slice(0, 6));
//     setMediaPreviews(prev => [...prev, ...newPreviews].slice(0, 6));
//     if (fileInputRef.current) fileInputRef.current.value = '';
//   };

//   const removeMedia = (i: number) => {
//     URL.revokeObjectURL(mediaPreviews[i].url);
//     setMediaFiles(f => f.filter((_, idx) => idx !== i));
//     setMediaPreviews(p => p.filter((_, idx) => idx !== i));
//   };

//   const handleCancel = useCallback(() => {
//     isCancelledRef.current = true;
//     abortRef.current?.abort();
//     setUploading(false);
//     setUploadProgress(null);
//     toast.info('Upload cancelled');
//   }, []);

//   /**
//    * Upload a file with XMLHttpRequest so we can track progress + cancel.
//    * Returns the public URL.
//    */
//   const uploadWithProgress = useCallback(
//     (file: File, path: string, bucket: string, fileIndex: number, totalFiles: number): Promise<string> => {
//       return new Promise((resolve, reject) => {
//         if (isCancelledRef.current) { reject(new Error('cancelled')); return; }

//         // Get upload URL via Supabase signed URL approach
//         // We'll use fetch with manual progress tracking via XHR
//         const url = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/${bucket}/${path}`;
//         const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
//         const { data: { session } } = { data: { session: null as any } };

//         // Use XHR for progress
//         const xhr = new XMLHttpRequest();

//         // Store abort handle
//         const prevAbort = abortRef.current;
//         abortRef.current = new AbortController();
//         abortRef.current.signal.addEventListener('abort', () => xhr.abort());

//         xhr.upload.addEventListener('progress', (e) => {
//           if (e.lengthComputable) {
//             setUploadProgress({
//               loaded: e.loaded,
//               total: e.total,
//               fileName: file.name,
//               fileIndex,
//               totalFiles,
//             });
//           }
//         });

//         xhr.addEventListener('load', async () => {
//           if (xhr.status >= 200 && xhr.status < 300) {
//             const { data } = supabase.storage.from(bucket).getPublicUrl(path);
//             resolve(data.publicUrl);
//           } else {
//             reject(new Error(`Upload failed: ${xhr.statusText}`));
//           }
//         });

//         xhr.addEventListener('error', () => reject(new Error('Upload network error')));
//         xhr.addEventListener('abort', () => reject(new Error('cancelled')));

//         xhr.open('POST', url);

//         // Get session for auth header
//         supabase.auth.getSession().then(({ data: { session } }) => {
//           if (isCancelledRef.current) { xhr.abort(); reject(new Error('cancelled')); return; }
//           xhr.setRequestHeader('Authorization', `Bearer ${session?.access_token ?? key}`);
//           xhr.setRequestHeader('x-upsert', 'false');
//           xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
//           xhr.send(file);
//         });
//       });
//     },
//     [],
//   );

//   const uploadMedia = async (): Promise<string[]> => {
//     const urls: string[] = [];
//     isCancelledRef.current = false;

//     const imageFiles = mediaFiles.filter(f => f.type.startsWith('image/'));
//     const videoFiles = mediaFiles.filter(f => f.type.startsWith('video/'));
//     const totalFiles = imageFiles.length + videoFiles.length;
//     let fileIndex = 0;

//     // Compress images (no quality loss — just resize if oversized)
//     const compressed = await compressImages(imageFiles, 'memory');
//     for (const file of compressed) {
//       if (isCancelledRef.current) throw new Error('cancelled');
//       const ext = 'webp';
//       const path = `${user!.id}/memories/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
//       const publicUrl = await uploadWithProgress(file, path, 'memory-gallery', fileIndex, totalFiles);
//       urls.push(publicUrl);
//       fileIndex++;
//     }

//     // Upload videos as-is (NO compression — preserve quality)
//     for (const file of videoFiles) {
//       if (isCancelledRef.current) throw new Error('cancelled');
//       const ext = file.name.split('.').pop() ?? 'mp4';
//       const path = `${user!.id}/memories/vid-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
//       const publicUrl = await uploadWithProgress(file, path, 'memory-gallery', fileIndex, totalFiles);
//       urls.push(publicUrl);
//       fileIndex++;
//     }
//     return urls;
//   };

//   const addMutation = useMutation({
//     mutationFn: async () => {
//       if (!mediaFiles.length && !caption.trim()) throw new Error('Add at least one photo/video or a caption');
//       setUploading(true);
//       const mediaUrls = await uploadMedia();
//       setUploading(false);
//       setUploadProgress(null);
//       const { error } = await (supabase as any).from('memories').insert({
//         village_id: currentVillage!.id,
//         author_id: user!.id,
//         caption: caption.trim() || null,
//         image_urls: mediaUrls,
//         location_tag: locationTag.trim() || null,
//       });
//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setCaption('');
//       setLocationTag('');
//       setShowLocation(false);
//       mediaPreviews.forEach(p => URL.revokeObjectURL(p.url));
//       setMediaFiles([]);
//       setMediaPreviews([]);
//       qc.invalidateQueries({ queryKey: ['memories'] });
//       toast.success('Memory shared! 📸');
//     },
//     onError: (e: Error) => {
//       setUploading(false);
//       setUploadProgress(null);
//       if (e.message !== 'cancelled') toast.error(e.message);
//     },
//   });

//   const deleteMutation = useMutation({
//     mutationFn: async (id: string) => {
//       const { error } = await (supabase as any).from('memories').delete().eq('id', id);
//       if (error) throw error;
//     },
//     onSuccess: () => { qc.invalidateQueries({ queryKey: ['memories'] }); toast.success('Memory removed'); },
//   });

//   const isPending = addMutation.isPending || uploading;

//   // Progress display
//   const progressPercent = uploadProgress
//     ? Math.round((uploadProgress.loaded / uploadProgress.total) * 100)
//     : 0;

//   return (
//     <div className="p-4 lg:p-6 max-w-2xl mx-auto space-y-4">
//       {/* Header */}
//       <div className="flex items-center gap-3">
//         <BookHeart size={24} className="text-primary" />
//         <div>
//           <h1 className="text-2xl font-bold text-foreground">Village Memories</h1>
//           <p className="text-muted-foreground text-sm">Share moments & milestones / గ్రామ జ్ఞాపకాలు</p>
//         </div>
//       </div>

//       {/* Add Memory Card */}
//       <div className="vcp-card p-4">
//         <div className="flex gap-3">
//           <Avatar className="w-9 h-9 flex-shrink-0">
//             <AvatarImage src={profile?.avatar_url ?? ''} />
//             <AvatarFallback className="bg-primary text-primary-foreground text-sm font-bold">
//               {profile?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
//             </AvatarFallback>
//           </Avatar>
//           <div className="flex-1">
//             <textarea
//               placeholder="Share a village memory, celebration or special moment... 🎉"
//               value={caption}
//               onChange={e => setCaption(e.target.value)}
//               className="w-full resize-none bg-muted/50 rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground border-0 outline-none focus:ring-1 focus:ring-primary/50 min-h-[70px]"
//             />

//             {/* Media Previews */}
//             {mediaPreviews.length > 0 && (
//               <div className={cn("mt-2 gap-1.5", mediaPreviews.length === 1 ? "flex" : "grid grid-cols-3")}>
//                 {mediaPreviews.map((item, i) => (
//                   <div key={i} className="relative group rounded-lg overflow-hidden bg-black">
//                     {item.type === 'video' ? (
//                       <div className="w-full h-24 flex flex-col items-center justify-center bg-muted/60 gap-1">
//                         <Video size={20} className="text-primary" />
//                         <span className="text-xs text-muted-foreground">{mediaFiles[i]?.name?.slice(0, 14) ?? 'Video'}</span>
//                         <span className="text-[10px] text-muted-foreground/70">
//                           {mediaFiles[i] ? (mediaFiles[i].size / (1024 * 1024)).toFixed(1) + ' MB' : ''}
//                         </span>
//                       </div>
//                     ) : (
//                       <img src={item.url} alt="" className="w-full h-24 object-cover" />
//                     )}
//                     <button
//                       onClick={() => removeMedia(i)}
//                       className="absolute top-1 right-1 w-5 h-5 bg-black/70 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
//                     >
//                       <X size={10} className="text-white" />
//                     </button>
//                   </div>
//                 ))}
//               </div>
//             )}

//             {/* Upload Progress Bar */}
//             {isPending && uploadProgress && (
//               <div className="mt-3 space-y-1.5">
//                 <div className="flex items-center justify-between text-xs text-muted-foreground">
//                   <span className="flex items-center gap-1.5">
//                     <Loader2 size={12} className="animate-spin text-primary" />
//                     Uploading {uploadProgress.fileIndex + 1} of {uploadProgress.totalFiles}
//                     {' · '}<span className="text-foreground font-medium truncate max-w-[120px]">{uploadProgress.fileName}</span>
//                   </span>
//                   <span className="font-semibold text-primary">{progressPercent}%</span>
//                 </div>
//                 <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
//                   <div
//                     className="h-full bg-primary rounded-full transition-all duration-300"
//                     style={{ width: `${progressPercent}%` }}
//                   />
//                 </div>
//                 <p className="text-[10px] text-muted-foreground">
//                   {(uploadProgress.loaded / (1024 * 1024)).toFixed(1)} MB / {(uploadProgress.total / (1024 * 1024)).toFixed(1)} MB
//                 </p>
//               </div>
//             )}

//             {isPending && !uploadProgress && (
//               <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
//                 <Loader2 size={12} className="animate-spin text-primary" />
//                 Preparing upload…
//               </div>
//             )}

//             {showLocation && (
//               <div className="mt-2 flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2">
//                 <MapPin size={14} className="text-primary flex-shrink-0" />
//                 <input
//                   type="text"
//                   placeholder="Add location..."
//                   value={locationTag}
//                   onChange={e => setLocationTag(e.target.value)}
//                   className="flex-1 text-sm bg-transparent border-0 outline-none text-foreground placeholder:text-muted-foreground"
//                 />
//                 <button onClick={() => setShowLocation(false)}><X size={14} className="text-muted-foreground" /></button>
//               </div>
//             )}

//             <div className="flex items-center justify-between mt-3">
//               <div className="flex gap-1">
//                 {!isPending && (
//                   <>
//                     <button
//                       onClick={() => setShowLocation(!showLocation)}
//                       className={cn("p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors", showLocation && "text-primary bg-primary/10")}
//                       title="Add location"
//                     >
//                       <MapPin size={16} />
//                     </button>
//                     <button
//                       onClick={() => fileInputRef.current?.click()}
//                       disabled={mediaPreviews.length >= 6}
//                       className={cn("p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors", mediaPreviews.length >= 6 && "opacity-40 cursor-not-allowed")}
//                       title="Add photos or videos (max 6)"
//                     >
//                       <ImagePlus size={16} />
//                     </button>
//                   </>
//                 )}
//                 <input
//                   ref={fileInputRef}
//                   type="file"
//                   accept="image/*,video/*"
//                   multiple
//                   className="hidden"
//                   onChange={handleFileSelect}
//                 />
//               </div>
//               <div className="flex gap-2">
//                 {/* Cancel button during upload */}
//                 {isPending && (
//                   <Button
//                     size="sm"
//                     variant="outline"
//                     className="text-xs border-destructive/30 text-destructive hover:bg-destructive/10"
//                     onClick={handleCancel}
//                   >
//                     <XCircle size={13} className="mr-1" /> Cancel
//                   </Button>
//                 )}
//                 <Button
//                   size="sm"
//                   className="btn-primary-gradient text-xs"
//                   onClick={() => addMutation.mutate()}
//                   disabled={isPending || (!caption.trim() && mediaFiles.length === 0)}
//                 >
//                   {isPending
//                     ? <><Loader2 size={13} className="animate-spin mr-1" />Uploading…</>
//                     : <><Camera size={13} className="mr-1" />Share Memory</>}
//                 </Button>
//               </div>
//             </div>
//           </div>
//         </div>
//       </div>

//       {/* Lightbox */}
//       {lightbox && (
//         <MediaLightbox
//           items={lightbox.items}
//           initialIndex={lightbox.index}
//           onClose={() => setLightbox(null)}
//         />
//       )}

//       {/* Memories Grid */}
//       {isLoading ? (
//         Array.from({ length: 3 }).map((_, i) => <div key={i} className="vcp-card h-64 animate-pulse" />)
//       ) : memories.length === 0 ? (
//         <div className="vcp-card p-12 text-center">
//           <Camera size={40} className="mx-auto mb-3 text-muted-foreground/40" />
//           <p className="text-muted-foreground text-sm">No memories shared yet. Be the first!</p>
//           <p className="text-muted-foreground/60 text-xs mt-1">ఇంకా జ్ఞాపకాలు పంచుకోలేదు</p>
//         </div>
//       ) : (
//         <div className="space-y-4">
//           {memories.map(memory => {
//             const mediaItems = toMediaItems(memory.image_urls);
//             return (
//               <div key={memory.id} className="vcp-card p-4">
//                 {/* Author */}
//                 <div className="flex items-center justify-between mb-3">
//                   <div className="flex items-center gap-2.5">
//                     <Avatar className="w-9 h-9">
//                       <AvatarImage src={memory.profiles?.avatar_url ?? ''} />
//                       <AvatarFallback className="bg-primary/15 text-primary font-bold text-sm">
//                         {memory.profiles?.full_name?.charAt(0)?.toUpperCase() ?? 'U'}
//                       </AvatarFallback>
//                     </Avatar>
//                     <div>
//                       <p className="font-semibold text-sm text-foreground">{memory.profiles?.full_name ?? 'Unknown'}</p>
//                       <div className="flex items-center gap-2 text-xs text-muted-foreground">
//                         <span>{formatDistanceToNow(new Date(memory.created_at), { addSuffix: true })}</span>
//                         {memory.location_tag && (
//                           <><span>·</span><MapPin size={11} /><span>{memory.location_tag}</span></>
//                         )}
//                       </div>
//                     </div>
//                   </div>
//                   {(user?.id === memory.author_id || isAdmin) && (
//                     <button
//                       onClick={() => deleteMutation.mutate(memory.id)}
//                       className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
//                       title="Delete memory"
//                     >
//                       <Trash2 size={14} />
//                     </button>
//                   )}
//                 </div>

//                 {memory.caption && (
//                   <p className="text-sm text-foreground leading-relaxed mb-3">{memory.caption}</p>
//                 )}

//                 {/* Media Grid */}
//                 {mediaItems.length > 0 && (
//                   <div className={cn(
//                     "rounded-xl overflow-hidden",
//                     mediaItems.length === 1 && "aspect-video",
//                     mediaItems.length === 2 && "grid grid-cols-2 gap-0.5",
//                     mediaItems.length >= 3 && "grid grid-cols-3 gap-0.5",
//                   )}>
//                     {mediaItems.map((item, i) => (
//                       <div
//                         key={i}
//                         className={cn(
//                           "relative overflow-hidden cursor-pointer group",
//                           mediaItems.length === 1 ? "h-full" : "h-40",
//                           "bg-muted"
//                         )}
//                         onClick={() => setLightbox({ items: mediaItems, index: i })}
//                       >
//                         {item.type === 'video' ? (
//                           <div className="w-full h-full flex items-center justify-center bg-black/80 relative">
//                             <video
//                               src={item.url}
//                               className="w-full h-full object-cover opacity-60"
//                               muted
//                               preload="metadata"
//                             />
//                             <div className="absolute inset-0 flex items-center justify-center">
//                               <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center shadow-lg group-hover:bg-white transition-colors">
//                                 <Play size={20} className="text-black ml-0.5" />
//                               </div>
//                             </div>
//                           </div>
//                         ) : (
//                           <img
//                             src={item.url}
//                             alt=""
//                             className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
//                             loading="lazy"
//                           />
//                         )}
//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             );
//           })}
//         </div>
//       )}
//     </div>
//   );
// };

// export default MemoriesPage;
// import React, { useState, useRef, useMemo } from "react";
// import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
// import { formatDistanceToNow } from "date-fns";
// import {
//   Camera,
//   Loader2,
//   Trash2,
//   Heart,
//   MessageCircle,
//   Star,
//   Download
// } from "lucide-react";

// import { supabase } from "@/services/supabaseService";
// import { useAuth } from "@/contexts/AuthContext";
// import { useVillage } from "@/contexts/VillageContext";

// import { Button } from "@/components/ui/button";
// import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
// import { toast } from "sonner";

// import { compressImages } from "@/lib/imageCompression";
import { StatusCompressionService } from "@/features/status/services/StatusCompressionService";
// import CommentsModal from "@/components/memories/CommentsModal";

// interface Memory {
//   id: string;
//   caption: string | null;
//   image_urls: string[];
//   location_tag: string | null;
//   created_at: string;
//   author_id: string;
//   is_featured: boolean;
//   profiles: {
//     full_name: string;
//     avatar_url: string | null;
//   } | null;
// }

// function isVideo(url: string) {
//   return /\.(mp4|mov|webm|ogg|m4v)$/i.test(url);
// }

// export default function MemoriesPage() {
//   const { user, profile, role } = useAuth();
//   const { currentVillage } = useVillage();
//   const qc = useQueryClient();

//   const fileInputRef = useRef<HTMLInputElement>(null);

//   const [caption, setCaption] = useState("");
//   const [mediaFiles, setMediaFiles] = useState<File[]>([]);
//   const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
//   const [uploading, setUploading] = useState(false);
//   const [commentMemoryId, setCommentMemoryId] = useState<string | null>(null);


//   const isAdmin =
//     role === "admin" || role === "super_admin" || role === "moderator";
//   const isSuperAdmin = role === "super_admin";

//   /*
//   ==========================
//   FETCH MEMORIES
//   ==========================
//   */

//  const { data: memories = [], isLoading } = useQuery({
//   queryKey: ["memories", currentVillage?.id],
//   enabled: !!currentVillage?.id,
//   queryFn: async () => {

//     const { data, error } = await (supabase as any)
//       .from("memories")
//       .select(`
//         id,
//         caption,
//         image_urls,
//         location_tag,
//         created_at,
//         author_id,
//         is_featured,
//         profiles(full_name, avatar_url)
//       `)
//       .eq("village_id", currentVillage!.id)
//       .eq("is_hidden", false)
//       .order("created_at", { ascending: false });

//     if (error) throw error;

//     return data ?? [];

//   }
// });

//   /*
//   ==========================
//   GROUP MEMORIES BY YEAR
//   ==========================
//   */

//   const grouped = useMemo(() => {
//     const groups: Record<string, Memory[]> = {};

//     memories.forEach((m) => {
//       const year = new Date(m.created_at).getFullYear().toString();

//       if (!groups[year]) groups[year] = [];

//       groups[year].push(m);
//     });

//     return groups;
//   }, [memories]);

//   /*
//   ==========================
//   UPLOAD MEDIA
//   ==========================
//   */

//   const uploadMedia = async () => {
//     const urls: string[] = [];

//     const imageFiles = mediaFiles.filter((f) =>
//       f.type.startsWith("image/")
//     );

//     const videoFiles = mediaFiles.filter((f) =>
//       f.type.startsWith("video/")
//     );

//     const compressed = await compressImages(imageFiles, "memory");

//     for (const file of compressed) {
//       const path = `${user!.id}/memories/${Date.now()}-${Math.random()}.webp`;

//       const { error } = await supabase.storage
//         .from("memory-gallery")
//         .upload(path, file);

//       if (error) throw error;

//       const { data } = supabase.storage
//         .from("memory-gallery")
//         .getPublicUrl(path);

//       urls.push(data.publicUrl);
//     }

//     for (const file of videoFiles) {
//       const ext = file.name.split(".").pop() ?? "mp4";

//       const path = `${user!.id}/memories/${Date.now()}-${Math.random()}.${ext}`;

//       const { error } = await supabase.storage
//         .from("memory-gallery")
//         .upload(path, file);

//       if (error) throw error;

//       const { data } = supabase.storage
//         .from("memory-gallery")
//         .getPublicUrl(path);

//       urls.push(data.publicUrl);
//     }

//     return urls;
//   };

//   /*
//   ==========================
//   ADD MEMORY
//   ==========================
//   */

//   const addMutation = useMutation({
//     mutationFn: async () => {
//       if (!caption.trim() && mediaFiles.length === 0)
//         throw new Error("Add text or media");

//       setUploading(true);

//       const mediaUrls = await uploadMedia();

//       const { error } = await supabase.from("memories").insert({
//         village_id: currentVillage!.id,
//         author_id: user!.id,
//         caption,
//         image_urls: mediaUrls
//       });

//       if (error) throw error;
//     },

//     onSuccess: () => {
//       setCaption("");
//       setMediaFiles([]);
//       setMediaPreviews([]);
//       setUploading(false);

//       qc.invalidateQueries({ queryKey: ["memories"] });

//       toast.success("Memory shared!");
//     },

//     onError: (e: any) => {
//       setUploading(false);
//       toast.error(e.message);
//     }
//   });

//   /*
//   ==========================
//   DELETE MEMORY
//   ==========================
//   */

//   const deleteMutation = useMutation({
//     mutationFn: async (id: string) => {
//       const { error } = await supabase
//         .from("memories")
//         .delete()
//         .eq("id", id);

//       if (error) throw error;
//     },

//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ["memories"] });
//       toast.success("Memory deleted");
//     }
//   });

//   /*
//   ==========================
//   LIKE MEMORY
//   ==========================
//   */

//   const likeMutation = useMutation({
//   mutationFn: async (memoryId: string) => {

//     const { data: existing } = await (supabase as any)
//       .from("memory_likes")
//       .select("id")
//       .eq("memory_id", memoryId)
//       .eq("user_id", user!.id)
//       .maybeSingle();

//     if (existing) {
//       const { error } = await (supabase as any)
//         .from("memory_likes")
//         .delete()
//         .eq("id", existing.id);

//       if (error) throw error;
//     } else {
//       const { error } = await (supabase as any)
//         .from("memory_likes")
//         .insert({
//           memory_id: memoryId,
//           user_id: user!.id
//         });

//       if (error) throw error;
//     }
//   },

//   onSuccess: () => {
//     qc.invalidateQueries({ queryKey: ["memories"] });
//   }
// });

//   /*
//   ==========================
//   FEATURE MEMORY
//   ==========================
//   */

//   const featureMutation = useMutation({
//     mutationFn: async (memoryId: string) => {
//       const { error } = await supabase
//         .from("memories")
//         .update({ is_featured: true } as any)
//         .eq("id", memoryId);

//       if (error) throw error;
//     },

//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ["memories"] });
//       toast.success("Memory featured");
//     }
//   });

//   /*
//   ==========================
//   FILE SELECT
//   ==========================
//   */

//   const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
//     const files = Array.from(e.target.files ?? []).slice(0, 6);

//     const previews = files.map((f) => URL.createObjectURL(f));

//     setMediaFiles(files);
//     setMediaPreviews(previews);
//   };

//   /*
//   ==========================
//   UI
//   ==========================
//   */

//   return (
//     <div className="max-w-2xl mx-auto p-4 space-y-4">

//       <h1 className="text-2xl font-bold">Village Memories</h1>

//       {/* Upload Card */}

//       <div className="border rounded-xl p-4">

//         <div className="flex gap-3">

//           <Avatar>
//             <AvatarImage src={profile?.avatar_url ?? ""} />
//             <AvatarFallback>
//               {profile?.full_name?.charAt(0) ?? "U"}
//             </AvatarFallback>
//           </Avatar>

//           <div className="flex-1">

//             <textarea
//               placeholder="Share a village memory..."
//               value={caption}
//               onChange={(e) => setCaption(e.target.value)}
//               className="w-full border rounded-lg p-2"
//             />

//             {/* PREVIEWS */}

//             {mediaPreviews.length > 0 && (
//               <div className="grid grid-cols-3 gap-2 mt-2">
//                 {mediaPreviews.map((p, i) => (
//                   <img
//                     key={p}
//                     src={p}
//                     alt="preview"
//                     className="h-24 object-cover rounded"
//                   />
//                 ))}
//               </div>
//             )}

//             <div className="flex justify-between mt-2">

//               <button onClick={() => fileInputRef.current?.click()}>
//                 <Camera />
//               </button>

//               <Button
//                 onClick={() => addMutation.mutate()}
//                 disabled={uploading}
//               >
//                 {uploading ? (
//                   <Loader2 className="animate-spin" />
//                 ) : (
//                   "Share"
//                 )}
//               </Button>

//             </div>

//             <input
//               ref={fileInputRef}
//               type="file"
//               multiple
//               accept="image/*,video/*"
//               hidden
//               onChange={handleFileSelect}
//             />

//           </div>

//         </div>

//       </div>

//       {/* MEMORIES */}

//       {isLoading ? (
//         <Loader2 className="animate-spin" />
//       ) : (
//         Object.entries(grouped).map(([year, mems]) => (
//           <div key={year}>

//             <h2 className="text-lg font-semibold mb-2">{year}</h2>

//             <div className="space-y-4">

//               {mems.map((memory) => (

//                 <div key={memory.id} className="border rounded-xl p-4">

//                   {/* AUTHOR */}

//                   <div className="flex justify-between">

//                     <div className="flex gap-2">

//                       <Avatar>

//                         <AvatarImage
//                           src={memory.profiles?.avatar_url ?? ""}
//                         />

//                         <AvatarFallback>
//                           {memory.profiles?.full_name?.charAt(0) ?? "U"}
//                         </AvatarFallback>

//                       </Avatar>

//                       <div>

//                         <p className="font-semibold text-sm">
//                           {memory.profiles?.full_name ?? "User"}
//                         </p>

//                         <p className="text-xs text-muted-foreground">
//                           {formatDistanceToNow(
//                             new Date(memory.created_at),
//                             { addSuffix: true }
//                           )}
//                         </p>

//                       </div>

//                     </div>

//                     {(memory.author_id === user?.id || isAdmin) && (

//                       <button
//                         onClick={() =>
//                           deleteMutation.mutate(memory.id)
//                         }
//                       >
//                         <Trash2 size={16} />
//                       </button>

//                     )}

//                   </div>

//                   {/* CAPTION */}

//                   {memory.caption && (
//                     <p className="mt-2 text-sm">{memory.caption}</p>
//                   )}

//                   {/* MEDIA */}

//                   <div className="grid grid-cols-3 gap-1 mt-2">

//                     {memory.image_urls?.map((url) => (

//                       <div key={url} className="relative">

//                         {isVideo(url) ? (

//                           <video
//                             src={url}
//                             controls
//                             className="w-full h-32 object-cover"
//                           >
//                             <track kind="captions" />
//                           </video>

//                         ) : (

//                           <img
//                             src={url}
//                             alt="memory"
//                             className="w-full h-32 object-cover"
//                           />

//                         )}

//                       </div>

//                     ))}

//                   </div>

//                   {/* ACTIONS */}

//                   <div className="flex gap-4 mt-3 text-sm">

//                     <button
//                       onClick={() => likeMutation.mutate(memory.id)}
//                       className="flex items-center gap-1"
//                     >
//                       <Heart size={16} /> Like
//                     </button>

//                     <button
//                       onClick={() => setCommentMemoryId(memory.id)}
//                       className="flex items-center gap-1"
//                     >
//                       <MessageCircle size={16} /> Comment
//                     </button>

//                     {memory.image_urls?.length > 0 && (
//                       <a
//                         href={memory.image_urls[0]}
//                         download
//                         className="flex items-center gap-1"
//                       >
//                         <Download size={16} /> Download
//                       </a>
//                     )}

//                     {(isAdmin || isSuperAdmin) && !memory.is_featured && (

//                       <button
//                         onClick={() =>
//                           featureMutation.mutate(memory.id)
//                         }
//                         className="flex items-center gap-1"
//                       >
//                         <Star size={16} /> Feature
//                       </button>

//                     )}

//                   </div>

//                 </div>

//               ))}

//             </div>

//           </div>
//         ))
//       )}

//       {commentMemoryId && (
//         <CommentsModal
//           memoryId={commentMemoryId}
//           isOpen={true}
//           onClose={() => setCommentMemoryId(null)}
//         />
//       )}

//     </div>
//   );
// }


/**
 * MemoriesPage.tsx — Village Connect
 *
 * ✅ All bugs fixed + new features:
 *   - Comments visible immediately after posting (panel stays open, auto-scroll)
 *   - Video compression (canvas + MediaRecorder, 720p, 1.5Mbps) before upload
 *   - Delete: admin / super_admin / moderator / owner can delete
 *   - Feature toggle (on ↔ off)
 *   - Like toggle with live count + filled heart
 *   - Upload progress bar (XHR) + cancel
 *   - Video compression progress bar
 *   - Full-screen lightbox: zoom, play, swipe, thumbnail strip, keyboard nav
 *   - Search: name, caption, location
 *   - Filter: All / Photos / Videos / Featured
 *   - Filter by year
 *   - Media type + count badges on each card
 *   - Beautiful warm village aesthetic
 */

/**
 * MemoriesPage.tsx — Village Connect
 *
 * ══════════════════════════════════════════════════════════════
 * SUPABASE SQL — run ALL of these in your SQL Editor
 * Your schema: user_roles(id, user_id, village_id, role, assigned_by, created_at)
 *              profiles(id, user_id, village_id, full_name, ...)
 * ══════════════════════════════════════════════════════════════
 *
 * STEP 1 — Allow admins to feature/unfeature any memory:
 *
 *   DROP POLICY IF EXISTS "admins_can_feature_memories" ON public.memories;
 *   CREATE POLICY "admins_can_feature_memories"
 *   ON public.memories
 *   FOR UPDATE
 *   USING (
 *     author_id = auth.uid()
 *     OR EXISTS (
 *       SELECT 1 FROM public.user_roles
 *       WHERE user_roles.user_id = auth.uid()
 *       AND user_roles.role IN ('admin', 'super_admin', 'moderator')
 *     )
 *   )
 *   WITH CHECK (true);
 *
 * STEP 2 — Allow authenticated users to read comments:
 *
 *   DROP POLICY IF EXISTS "read_comments" ON public.memory_comments;
 *   CREATE POLICY "read_comments"
 *   ON public.memory_comments
 *   FOR SELECT
 *   USING (auth.uid() IS NOT NULL);
 *
 * STEP 3 — Allow authenticated users to add comments:
 *
 *   DROP POLICY IF EXISTS "add_comments" ON public.memory_comments;
 *   CREATE POLICY "add_comments"
 *   ON public.memory_comments
 *   FOR INSERT
 *   WITH CHECK (auth.uid() = user_id);
 *
 * STEP 4 — Allow users to delete their own comments, admins delete any:
 *
 *   DROP POLICY IF EXISTS "delete_comments" ON public.memory_comments;
 *   CREATE POLICY "delete_comments"
 *   ON public.memory_comments
 *   FOR DELETE
 *   USING (
 *     user_id = auth.uid()
 *     OR EXISTS (
 *       SELECT 1 FROM public.user_roles
 *       WHERE user_roles.user_id = auth.uid()
 *       AND user_roles.role IN ('admin', 'super_admin', 'moderator')
 *     )
 *   );
 *
 * ══════════════════════════════════════════════════════════════
 */






/**
 * MemoriesPage.tsx — Village Connect
 *
 * ══════════════════════════════════════════════════════════════
 * REQUIRED SQL — Run ALL in Supabase SQL Editor:
 * ══════════════════════════════════════════════════════════════
 *
 * -- 1. Feature memories policy
 * DROP POLICY IF EXISTS "admins_can_feature_memories" ON public.memories;
 * CREATE POLICY "admins_can_feature_memories" ON public.memories FOR UPDATE
 * USING (author_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * )) WITH CHECK (true);
 *
 * -- 2. Comments policies
 * DROP POLICY IF EXISTS "read_comments" ON public.memory_comments;
 * CREATE POLICY "read_comments" ON public.memory_comments
 * FOR SELECT USING (auth.uid() IS NOT NULL);
 *
 * DROP POLICY IF EXISTS "add_comments" ON public.memory_comments;
 * CREATE POLICY "add_comments" ON public.memory_comments
 * FOR INSERT WITH CHECK (auth.uid() = user_id);
 *
 * DROP POLICY IF EXISTS "delete_comments" ON public.memory_comments;
 * CREATE POLICY "delete_comments" ON public.memory_comments FOR DELETE
 * USING (user_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * ));
 *
 * -- 3. OPTIONAL: Add reaction column to memory_likes (for emoji reactions)
 * --    Without this column, all reactions show as ❤️ — everything still works.
 * --    Add this when you want different emoji reactions to be stored:
 * ALTER TABLE public.memory_likes
 *   ADD COLUMN IF NOT EXISTS reaction TEXT NOT NULL DEFAULT '❤️';
 *
 * ══════════════════════════════════════════════════════════════
 */



/**
 * MemoriesPage.tsx — Village Connect
 *
 * ══════════════════════════════════════════════════════════════
 * REQUIRED SQL — Run in Supabase SQL Editor:
 *
 * -- 1. Feature memories (admins)
 * DROP POLICY IF EXISTS "admins_can_feature_memories" ON public.memories;
 * CREATE POLICY "admins_can_feature_memories" ON public.memories FOR UPDATE
 * USING (author_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * )) WITH CHECK (true);
 *
 * -- 2. Comments read/write
 * DROP POLICY IF EXISTS "read_comments" ON public.memory_comments;
 * CREATE POLICY "read_comments" ON public.memory_comments
 * FOR SELECT USING (auth.uid() IS NOT NULL);
 * DROP POLICY IF EXISTS "add_comments" ON public.memory_comments;
 * CREATE POLICY "add_comments" ON public.memory_comments
 * FOR INSERT WITH CHECK (auth.uid() = user_id);
 * DROP POLICY IF EXISTS "delete_comments" ON public.memory_comments;
 * CREATE POLICY "delete_comments" ON public.memory_comments FOR DELETE
 * USING (user_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * ));
 *
 * -- 3. Add reaction column (REQUIRED for emoji reactions to work)
 * ALTER TABLE public.memory_likes
 *   ADD COLUMN IF NOT EXISTS reaction TEXT NOT NULL DEFAULT '❤️';
 *
 * ══════════════════════════════════════════════════════════════
 */


/**
 * MemoriesPage.tsx — Village Connect
 *
 * ══════════════════════════════════════════════════════════════
 * REQUIRED SQL — Run ALL in Supabase SQL Editor:
 *
 * -- 1. Feature memories (admins)
 * DROP POLICY IF EXISTS "admins_can_feature_memories" ON public.memories;
 * CREATE POLICY "admins_can_feature_memories" ON public.memories FOR UPDATE
 * USING (author_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * )) WITH CHECK (true);
 *
 * -- 2. Comments
 * DROP POLICY IF EXISTS "read_comments" ON public.memory_comments;
 * CREATE POLICY "read_comments" ON public.memory_comments
 * FOR SELECT USING (auth.uid() IS NOT NULL);
 * DROP POLICY IF EXISTS "add_comments" ON public.memory_comments;
 * CREATE POLICY "add_comments" ON public.memory_comments
 * FOR INSERT WITH CHECK (auth.uid() = user_id);
 * DROP POLICY IF EXISTS "delete_comments" ON public.memory_comments;
 * CREATE POLICY "delete_comments" ON public.memory_comments FOR DELETE
 * USING (user_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * ));
 *
 * -- 3. ONE like per person (CRITICAL — prevents duplicate likes)
 * ALTER TABLE public.memory_likes
 *   DROP CONSTRAINT IF EXISTS memory_likes_memory_id_user_id_key;
 * ALTER TABLE public.memory_likes
 *   ADD CONSTRAINT memory_likes_memory_id_user_id_key
 *   UNIQUE (memory_id, user_id);
 *
 * -- 4. Emoji reactions column
 * ALTER TABLE public.memory_likes
 *   ADD COLUMN IF NOT EXISTS reaction TEXT NOT NULL DEFAULT '❤️';
 *
 * ══════════════════════════════════════════════════════════════
 */



/**
 * MemoriesPage.tsx — Village Connect
 *
 * ══════════════════════════════════════════════════════════════
 * REQUIRED SQL — Run ALL in Supabase SQL Editor:
 *
 * -- 1. Feature memories (admins)
 * DROP POLICY IF EXISTS "admins_can_feature_memories" ON public.memories;
 * CREATE POLICY "admins_can_feature_memories" ON public.memories FOR UPDATE
 * USING (author_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * )) WITH CHECK (true);
 *
 * -- 2. Comments
 * DROP POLICY IF EXISTS "read_comments" ON public.memory_comments;
 * CREATE POLICY "read_comments" ON public.memory_comments
 * FOR SELECT USING (auth.uid() IS NOT NULL);
 * DROP POLICY IF EXISTS "add_comments" ON public.memory_comments;
 * CREATE POLICY "add_comments" ON public.memory_comments
 * FOR INSERT WITH CHECK (auth.uid() = user_id);
 * DROP POLICY IF EXISTS "delete_comments" ON public.memory_comments;
 * CREATE POLICY "delete_comments" ON public.memory_comments FOR DELETE
 * USING (user_id = auth.uid() OR EXISTS (
 *   SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid()
 *   AND user_roles.role IN ('admin','super_admin','moderator')
 * ));
 *
 * -- 3. ONE like per person (CRITICAL — prevents duplicate likes)
 * ALTER TABLE public.memory_likes
 *   DROP CONSTRAINT IF EXISTS memory_likes_memory_id_user_id_key;
 * ALTER TABLE public.memory_likes
 *   ADD CONSTRAINT memory_likes_memory_id_user_id_key
 *   UNIQUE (memory_id, user_id);
 *
 * -- 4. Emoji reactions column
 * ALTER TABLE public.memory_likes
 *   ADD COLUMN IF NOT EXISTS reaction TEXT NOT NULL DEFAULT '❤️';
 *
 * ══════════════════════════════════════════════════════════════
 */

import React, {
  useState, useRef, useMemo, useCallback, useEffect,
} from "react";
import { Capacitor } from "@capacitor/core";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, format } from "date-fns";
import {
  Camera, Loader2, Trash2, Heart, MessageCircle, Star, MapPin,
  ImagePlus, X, Play, Video as VideoIcon, Download, BookHeart,
  XCircle, ZoomIn, ChevronLeft, ChevronRight, Search, SlidersHorizontal,
  Image as ImageIcon, Send, Maximize2, Filter, Zap, ZapOff, SmilePlus,
  CheckCircle2, WifiOff, Users, PlusCircle, ArrowUp, Plus, ArrowDown, RotateCcw, ArrowLeft, Pause, MoreVertical,
  Volume2, VolumeX, Flag,
} from "lucide-react";
import { ReportModal } from "@/components/ReportModal";
import { supabase } from "@/services/supabaseService";
import { uploadFile } from "@/services/storageService";
import { useAuth } from "@/contexts/AuthContext";
import { useVillage } from "@/contexts/VillageContext";
import { useTranslation } from "@/contexts/LanguageContext";
import { useMemoriesUploadQueue, PendingMemoryUpload, MemoryUploadFileItem } from "@/hooks/useMemoriesUploadQueue";
import { MultiVideoUploadManager } from "@/components/memories/MultiVideoUploadManager";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { compressImages } from "@/lib/imageCompression";
import { downloadFile } from "@/lib/download";
import { getOptimizedImageUrl, getVideoThumbnailUrl } from "@/lib/utils";
import { AppleEmoji, QUICK_EMOJI_ITEMS, formatInstaTime, parseCommentContent, buildCommentThreads, RichEmojiText } from "@/lib/commentUtils";

import { useOverlayBackNavigation } from "@/hooks/useOverlayBackNavigation";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

interface Memory {
  id: string;
  caption: string | null;
  image_urls: string[];
  location_tag: string | null;
  created_at: string;
  author_id: string;
  is_featured: boolean;
  is_hidden?: boolean;
  updated_at?: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
  profiles: { full_name: string; avatar_url: string | null } | null;
  deleted_by_profile?: { full_name: string; avatar_url: string | null } | null;
  like_count: number;
  comment_count: number;
  user_liked: boolean;
  user_reaction: string;
  liked_by: { user_id: string; full_name: string | null; avatar_url: string | null; reaction: string }[];
}

interface Comment {
  id: string;
  comment: string;
  created_at: string;
  user_id: string;
  profiles: { full_name: string; avatar_url: string | null } | null;
}

interface UploadJob {
  id: string;
  file: File;
  preview: string;
  type: "image" | "video";
  status: "queued" | "compressing" | "uploading" | "done" | "error" | "paused";
  progress: number;
  compressProgress: number;
  publicUrl?: string;
  error?: string;
  originalSize: number;
  compressedSize?: number;
  retryCount: number;
  startedAt?: number;
  lastProgressAt?: number;
  trimStart?: number;
  trimEnd?: number;
  quality?: "standard" | "hd";
  postId?: string;
  speedInfo?: {
    speedMBs: number;
    etaSec: number | null;
  };
  hasCompression?: boolean;
  isPreCompressed?: boolean;
}

interface LightboxItem { url: string; type: "image" | "video"; }
type MediaFilter = "all" | "photos" | "videos" | "featured";
interface DeleteConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  confirmClassName?: string;
  onConfirm: () => void;
}

const REACTIONS = ["❤️", "😂", "😮", "😢", "🙏", "🔥"] as const;

// ─────────────────────────────────────────────────────────────────────────────
// EMOJI DATA
// ─────────────────────────────────────────────────────────────────────────────

const EMOJI_GROUPS = [
  { label: "😊", emojis: ["😀","😂","🥰","😍","🤩","😎","🥳","😊","🙏","❤️","🔥","✨","💯","👏","🎉","🎊","💪","🌟","⭐","🏆","😢","😮","🤔","😴","🤣","😇","🥲","😤","🤗","🫶"] },
  { label: "🏘️", emojis: ["🏘️","🌾","🌻","🌳","🌿","🐄","🐓","🌅","🌄","🏞️","🌈","🌺","🍃","🌙","⛅","🌤️","🏡","🚜","🌽","🥭","🌴","🌵","🦋","🐦","🐝","🌸","🍀","🌱","🌊","⛰️"] },
  { label: "🎉", emojis: ["🎂","🎁","🎈","🪔","🙌","💐","🥂","🍰","🎵","🎶","🎷","🥁","🎺","🎸","💃","🕺","🎭","🎪","🎠","🎡","🪅","🎊","🎋","🎍","🎐","🎑","🎃","🎄","🎆","🎇"] },
  { label: "👨‍👩‍👧", emojis: ["👨‍👩‍👧‍👦","👨‍👩‍👦","👩‍👦","👴","👵","🧑‍🌾","👶","🧒","👧","🧑","👦","👩","👨","🤝","👋","🫂","💑","🫶","🤲","🙌","🫡","💁","🙋","🤷","💪","🦾","👐","🙏","✌️","🤞"] },
];

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

function isVideo(u: string) {
  if (!u) return false;
  return u.includes('/video/upload/') || u.includes('/video/') || /\.(mp4|mov|webm|ogg|m4v|mkv|avi|3gp)(\?|$)/i.test(u);
}
function fmtSize(b: number) { return b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(1) + " MB"; }
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function isMissingRpc(error: any, fnName: string) {
  const message = error?.message ?? "";
  return typeof message === "string" && message.includes(`Could not find the function public.${fnName}`);
}
function isMissingSoftDeleteColumns(error: any) {
  const message = error?.message ?? "";
  return typeof message === "string" && (
    message.includes("deleted_at")
    || message.includes("deleted_by")
    || message.includes("is_hidden")
  );
}
function toEdgeFunctionErrorMessage(error: Error) {
  const message = error?.message ?? "Unknown error";
  if (message.includes("Failed to send a request to the Edge Function")) {
    return "Permanent delete is unavailable because the Supabase Edge Function `memory-delete` is not reachable. Deploy the function and add the Cloudinary server secrets.";
  }
  return message;
}

const IS_NATIVE_APP = Capacitor.isNativePlatform();

function formatMediaTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0:00";
  const total = Math.floor(value);
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function uploadStatusText(job: UploadJob) {
  if (job.status === "queued") return "Waiting";
  if (job.status === "compressing") return job.type === "video" ? "Optimizing video" : "Optimizing";
  if (job.status === "uploading") return "Uploading";
  if (job.status === "paused") return "Waiting for network";
  if (job.status === "done") {
    if (job.compressedSize && job.compressedSize < job.originalSize) {
      const saved = (((job.originalSize - job.compressedSize) / job.originalSize) * 100).toFixed(0);
      return `Uploaded · compressed ${saved}%`;
    }
    return "Uploaded original";
  }
  return job.error ?? "Failed";
}

function uploadPercent(job: UploadJob) {
  if (job.status === "done" || job.isPreCompressed) return 100;
  if (job.status === "compressing") {
    return Math.min(100, Math.max(1, Math.round(job.compressProgress || 0)));
  }
  if (job.status === "uploading") {
    if (job.hasCompression || (job.compressProgress && job.compressProgress > 0)) {
      return Math.min(99, Math.round(45 + (job.progress || 0) * 0.55));
    }
    return Math.min(99, Math.round(job.progress || 0));
  }
  return 0;
}

function scrollMemoriesViewportToTop(behavior: ScrollBehavior = "smooth") {
  const scrollContainer = document.getElementById("app-scroll-container");
  if (scrollContainer) {
    scrollContainer.scrollTo({ top: 0, behavior });
    return;
  }

  window.scrollTo({ top: 0, behavior });
}

// async function triggerDownload(url: string, hint?: string) {
//   const fname = (raw: string) => {
//     const ext = raw.split("?")[0].split(".").pop()?.toLowerCase() ?? "file";
//     return hint ?? `village-memory.${ext === "webm" ? "mp4" : ext}`;
//   };
//   try {
//     // const m = url.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)/);
//     // if (m) {
//     //   const { data, error } = await supabase.storage.from(m[1]).download(m[2].split("?")[0]);
//     //   if (!error && data) {
//     //     const ext = m[2].split(".").pop()?.toLowerCase() ?? "mp4";
//     //     const mimes: Record<string, string> = { mp4:"video/mp4", webm:"video/webm", mov:"video/quicktime", jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png", webp:"image/webp", gif:"image/gif" };
//     //     const blob = new Blob([data], { type: mimes[ext] ?? data.type });
//     //     const bUrl = URL.createObjectURL(blob);
//     //     const a = document.createElement("a");
//     //     a.href = bUrl; a.download = fname(url);
//     //     document.body.appendChild(a); a.click(); document.body.removeChild(a);
//     //     setTimeout(() => URL.revokeObjectURL(bUrl), 30_000);
//     //     return;
//     //   }
//     // }

//     async function triggerDownload(url: string, hint?: string) {

//       const filename = hint || url.split("/").pop() || "file";

//       try {

//         const link = document.createElement("a");

//         link.href = url;
//         link.download = filename;

//         document.body.appendChild(link);

//         link.click();

//         document.body.removeChild(link);

//       } catch (error) {

//         toast.error("Download failed");

//       }

//     }
//     const a = document.createElement("a"); a.href = url; a.download = fname(url);
//     document.body.appendChild(a); a.click(); document.body.removeChild(a);
//   } catch { toast.error("Download failed — try long-pressing to save"); }
// }
    async function triggerDownload(url, hint) {
      await downloadFile(url, hint);
    }

// ─────────────────────────────────────────────────────────────────────────────
// EMOJI PICKER
// ─────────────────────────────────────────────────────────────────────────────

function EmojiPicker({ onSelect, onClose, position = "top" }: {
  onSelect: (e: string) => void; onClose: () => void; position?: "top" | "bottom";
}) {
  const [tab, setTab] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent | TouchEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    setTimeout(() => { document.addEventListener("mousedown", h); document.addEventListener("touchstart", h, { passive: true }); }, 50);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("touchstart", h); };
  }, [onClose]);
  const pos = position === "top" ? "bottom-full left-1/2 -translate-x-1/2 mb-2" : "top-full left-1/2 -translate-x-1/2 mt-2";
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div ref={ref} className={`absolute ${pos} z-50 rounded-2xl shadow-2xl overflow-hidden bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700`}
        style={{ width: "min(280px, 88vw)", animation: "ePop 0.14s cubic-bezier(0.34,1.56,0.64,1)" }}>
        <style>{`@keyframes ePop{from{opacity:0;transform:translateX(-50%) scale(0.85)}to{opacity:1;transform:translateX(-50%) scale(1)}}.etab{padding:8px 0;font-size:13px;font-weight:700;cursor:pointer;border-bottom:2px solid transparent;flex:1}.etab.on{color:#f97316;border-color:#f97316;background:rgba(249,115,22,0.07)}.etab:not(.on){color:#9ca3af}.ebtn{width:33px;height:33px;display:flex;align-items:center;justify-content:center;font-size:18px;border-radius:8px;cursor:pointer;transition:transform .12s cubic-bezier(.34,1.56,.64,1)}.ebtn:hover{transform:scale(1.45);background:rgba(249,115,22,.1)}.ebtn:active{transform:scale(.9)}`}</style>
        <div className="flex border-b border-gray-100 dark:border-gray-700">
          {EMOJI_GROUPS.map((g, i) => <button key={i} onClick={() => setTab(i)} className={`etab ${tab === i ? "on" : ""}`}>{g.label}</button>)}
        </div>
        <div className="p-1.5 grid max-h-40 overflow-y-auto" style={{ gridTemplateColumns: "repeat(8,1fr)", gap: "2px" }}>
          {EMOJI_GROUPS[tab].emojis.map((e, i) => <button key={i} className="ebtn" onClick={() => { onSelect(e); onClose(); }}>{e}</button>)}
        </div>
      </div>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// REACTION BAR
// Desktop: click = ❤️, hover shows bubble with smiley hint
// Mobile:  tap = ❤️, long-press (400ms) = show bubble
// Both: selecting emoji changes/toggles reaction; same emoji again = unlike
// super_admin: Users icon shows who liked with their emoji
// ─────────────────────────────────────────────────────────────────────────────

function ReactionBar({ memory, currentUserId, isSuperAdmin, onReact }: {
  memory: Memory; currentUserId?: string; isSuperAdmin: boolean;
  onReact: (memoryId: string, emoji: string) => void;
}) {
  const [showBubble, setShowBubble] = useState(false);
  const [showWho, setShowWho] = useState(false);
  // ── Double-click / rapid-click prevention ──────────────────────────────────
  // isPending tracks whether a like request is in-flight.
  // Any click while pending is silently ignored — prevents count inflation.
  const isPendingRef = useRef(false);
  const [hovered, setHovered] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Long-press (mobile) / hover-delay (desktop)
  const startHold = useCallback(() => {
    didLongPress.current = false;
    holdTimer.current = setTimeout(() => {
      didLongPress.current = true;
      setShowBubble(true);
    }, 400);
  }, []);
  const cancelHold = useCallback(() => {
    if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; }
  }, []);

  // Desktop hover — show bubble after 300ms hover
  const onMouseEnter = useCallback(() => {
    setHovered(true);
    hoverTimer.current = setTimeout(() => setShowBubble(true), 300);
  }, []);
  const onMouseLeave = useCallback(() => {
    setHovered(false);
    if (hoverTimer.current) { clearTimeout(hoverTimer.current); hoverTimer.current = null; }
    // Don't close if mouse moved into bubble
    setTimeout(() => {
      if (!bubbleRef.current?.matches(":hover")) setShowBubble(false);
    }, 150);
  }, []);

  const handleTap = useCallback((e: React.MouseEvent) => {
    if (didLongPress.current) return;
    if (showBubble) return; // bubble is open
    if (isPendingRef.current) return; // request in-flight — ignore double click
    isPendingRef.current = true;
    onReact(memory.id, "❤️");
    setTimeout(() => { isPendingRef.current = false; }, 1500); // re-enable after 1.5s
  }, [memory.id, onReact, showBubble]);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    cancelHold();
    if (!didLongPress.current) {
      e.preventDefault();
      if (isPendingRef.current) return; // ignore if in-flight
      isPendingRef.current = true;
      onReact(memory.id, "❤️");
      setTimeout(() => { isPendingRef.current = false; }, 1500);
    }
    didLongPress.current = false;
  }, [cancelHold, memory.id, onReact]);

  // Close bubble on outside click
  useEffect(() => {
    if (!showBubble) return;
    const h = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (bubbleRef.current && !bubbleRef.current.contains(target)) setShowBubble(false);
    };
    setTimeout(() => {
      document.addEventListener("mousedown", h);
      document.addEventListener("touchstart", h, { passive: true });
    }, 50);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("touchstart", h); };
  }, [showBubble]);

  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);

  const userEmoji = memory.user_liked ? (memory.user_reaction || "❤️") : null;

  return (
    <div className="relative flex items-center gap-0.5">
      <button
        onMouseDown={startHold}
        onMouseUp={cancelHold}
        onMouseLeave={(e) => { cancelHold(); onMouseLeave(); }}
        onMouseEnter={onMouseEnter}
        onTouchStart={() => startHold()}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={cancelHold}
        onClick={handleTap}
        title="Like · hover or hold for more reactions"
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-sm font-medium transition-all active:scale-90 select-none ${
          memory.user_liked ? "bg-rose-50 dark:bg-rose-950/40" : "text-gray-400 dark:text-gray-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
        }`}
      >
        <span className="text-base leading-none" style={{
          filter: memory.user_liked ? "none" : "grayscale(1) opacity(0.45)",
          transform: memory.user_liked ? "scale(1.15)" : "scale(1)",
          display: "inline-block", transition: "transform 0.15s",
        }}>
          {userEmoji ?? "❤️"}
        </span>
        <span className={`text-xs font-bold tabular-nums ${memory.user_liked ? "text-rose-500" : ""}`}>{memory.like_count}</span>
      </button>

      {isSuperAdmin && memory.like_count > 0 && (
        <button onClick={() => setShowWho((v) => !v)} title="See who liked"
          className="p-1.5 rounded-xl text-gray-300 dark:text-gray-600 hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-all">
          <Users size={13} />
        </button>
      )}

      {/* Reaction bubble — shown on hover (desktop) or long-press (mobile) */}
      {showBubble && (
        <div
          ref={bubbleRef}
          className="absolute bottom-full left-0 mb-2 z-50"
          onMouseEnter={() => { if (hoverTimer.current) clearTimeout(hoverTimer.current); }}
          onMouseLeave={() => setShowBubble(false)}
        >
          <div className="flex items-center gap-0.5 bg-white dark:bg-gray-800 rounded-full shadow-2xl border border-gray-100 dark:border-gray-700 px-2 py-1.5"
            style={{ animation: "rPop 0.18s cubic-bezier(0.34,1.56,0.64,1)" }}>
            <style>{`@keyframes rPop{from{opacity:0;transform:scale(.4) translateY(12px)}to{opacity:1;transform:scale(1) translateY(0)}}.rbtn{width:38px;height:38px;display:flex;align-items:center;justify-content:center;font-size:24px;border-radius:50%;cursor:pointer;transition:transform .15s cubic-bezier(.34,1.56,.64,1),background .1s}.rbtn:hover{transform:scale(1.55) translateY(-5px);background:rgba(249,115,22,.1)}.rbtn:active{transform:scale(.85)}`}</style>
            {REACTIONS.map((r) => (
              <button key={r} className={`rbtn ${memory.user_reaction === r && memory.user_liked ? "ring-2 ring-orange-400 rounded-full" : ""}`}
                title={r} onClick={(e) => { e.stopPropagation(); if (!isPendingRef.current) { isPendingRef.current = true; onReact(memory.id, r); setTimeout(() => { isPendingRef.current = false; }, 1500); } setShowBubble(false); }}>
                {r}
              </button>
            ))}
          </div>
          <div className="flex justify-start pl-4">
            <div className="w-3 h-3 bg-white dark:bg-gray-800 border-r border-b border-gray-100 dark:border-gray-700 rotate-45 -mt-1.5" />
          </div>
          <div className="fixed inset-0 z-[-1]" onClick={() => setShowBubble(false)} />
        </div>
      )}

      {/* Who liked — super_admin only */}
      {isSuperAdmin && showWho && (
        <div className="absolute bottom-full left-0 mb-1 z-50 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 p-3 w-56">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[11px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Liked by ({memory.like_count})</p>
            <button onClick={() => setShowWho(false)} className="text-gray-300 hover:text-gray-500"><X size={12} /></button>
          </div>
          {memory.liked_by.length === 0
            ? <p className="text-xs text-gray-400 py-2 text-center">No data yet</p>
            : <div className="space-y-2 max-h-44 overflow-y-auto">
                {memory.liked_by.map((u) => (
                  <div key={u.user_id} className="flex items-center gap-2">
                    <Avatar className="w-7 h-7 flex-shrink-0">
                      <AvatarImage src={u.avatar_url ?? ""} />
                      <AvatarFallback className="text-[9px] bg-orange-100 dark:bg-orange-900/30 text-orange-600">
                        {u.full_name?.charAt(0)?.toUpperCase() ?? "U"}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-xs text-gray-700 dark:text-gray-300 truncate flex-1">{u.full_name ?? "Unknown"}</span>
                    <span className="text-lg leading-none flex-shrink-0">{u.reaction}</span>
                  </div>
                ))}
              </div>
          }
          <div className="fixed inset-0 z-[-1]" onClick={() => setShowWho(false)} />
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MEDIA LIGHTBOX
// ─────────────────────────────────────────────────────────────────────────────

function MediaLightbox({ items, initialIndex, onClose, canDeleteCurrent = false, onDeleteCurrent }: {
  items: LightboxItem[]; initialIndex: number; onClose: () => void; canDeleteCurrent?: boolean; onDeleteCurrent?: (url: string) => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [downloading, setDownloading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoWrapRef = useRef<HTMLDivElement | null>(null);
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef(1);
  const current = items[index];
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [autoplayMutedFallback, setAutoplayMutedFallback] = useState(false);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !isMuted;
    video.muted = nextMuted;
    if (!nextMuted) {
      const v = volume > 0 ? volume : 1.0;
      video.volume = v;
      setVolume(v);
      setAutoplayMutedFallback(false);
    }
    setIsMuted(nextMuted);
  }, [isMuted, volume]);

  const handleUnmute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    const v = volume > 0 ? volume : 1.0;
    video.volume = v;
    setVolume(v);
    setIsMuted(false);
    setAutoplayMutedFallback(false);
    if (video.paused) {
      video.play().catch(() => {});
    }
  }, [volume]);

  // Autoplay with sound on load/item change, falling back to muted if blocked by browser autoplay policy
  useEffect(() => {
    const video = videoRef.current;
    if (!video || current?.type !== "video") return;

    video.volume = volume > 0 ? volume : 1.0;
    video.muted = false;
    setIsMuted(false);
    setAutoplayMutedFallback(false);

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setIsVideoPlaying(true);
        })
        .catch(() => {
          // If browser blocks unmuted autoplay, fallback to muted autoplay so playback begins
          video.muted = true;
          setIsMuted(true);
          setAutoplayMutedFallback(true);
          video.play()
            .then(() => setIsVideoPlaying(true))
            .catch(() => setIsVideoPlaying(false));
        });
    }
  }, [index, current?.url]);

  const isImage = current?.type === "image";
  const isVideoItem = current?.type === "video";

  useOverlayBackNavigation(true, onClose, "memories-lightbox");

  const clampZoom = useCallback((next: number) => Math.min(4, Math.max(1, next)), []);
  const toggleVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        if (autoplayMutedFallback || isMuted) {
          video.muted = false;
          setIsMuted(false);
          setAutoplayMutedFallback(false);
        }
        video.volume = volume > 0 ? volume : 1.0;
        await video.play();
        setIsVideoPlaying(true);
      } catch {
        setIsVideoPlaying(false);
      }
    } else {
      video.pause();
      setIsVideoPlaying(false);
    }
  }, [autoplayMutedFallback, isMuted, volume]);
  const seekTo = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = value;
    setVideoCurrentTime(value);
  }, []);
  const toggleFullscreen = useCallback(() => {
    const target = videoRef.current;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;

    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }

    if (target?.requestFullscreen) {
      void target.requestFullscreen();
      return;
    }

    video?.webkitEnterFullscreen?.();
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + items.length) % items.length);
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % items.length);
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [items.length, onClose]);

  useEffect(() => {
    if (items.length === 0) {
      onClose();
      return;
    }
    if (index >= items.length) {
      setIndex(items.length - 1);
    }
  }, [index, items.length, onClose]);

  useEffect(() => {
    setZoom(1);
    setIsVideoPlaying(false);
    setVideoCurrentTime(0);
    setVideoDuration(0);
    setPlaybackRate(1);
    setShowSpeedMenu(false);
    pinchStartDistanceRef.current = null;
    pinchStartZoomRef.current = 1;
  }, [index]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.playbackRate = playbackRate;
  }, [playbackRate, index]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.97)", backdropFilter: "blur(16px)" }}
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute left-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20 sm:left-4"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
      >
        <ArrowLeft size={14} />
        Back
      </button>
      <button
        onClick={onClose}
        className="absolute right-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white hover:bg-white/25"
        style={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
      >
        <X size={18} />
      </button>

      {items.length > 1 && (
        <div
          className="absolute left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/60 px-4 py-1.5 text-xs text-white/80"
          style={{ top: "calc(env(safe-area-inset-top, 0px) + 0.75rem)" }}
        >
          {index + 1} / {items.length}
        </div>
      )}

      {items.length > 1 && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => (i - 1 + items.length) % items.length);
            }}
            className="absolute left-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white hover:bg-white/25"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIndex((i) => (i + 1) % items.length);
            }}
            className="absolute right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white hover:bg-white/25"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      <div className="flex h-[100dvh] w-full items-center justify-center px-3 pb-28 pt-16 sm:px-16" onClick={(e) => e.stopPropagation()}>
        {current?.type === "video" ? (
          <div ref={videoWrapRef} className="relative flex h-full w-full items-center justify-center">
            <video
              key={current.url}
              ref={videoRef}
              src={current.url}
              crossOrigin="anonymous"
              playsInline
              preload="auto"
              muted={isMuted}
              disablePictureInPicture
              controlsList="nodownload noplaybackrate noremoteplayback"
              className="h-full max-h-full w-full max-w-full cursor-pointer rounded-2xl object-contain shadow-2xl"
              onClick={toggleVideo}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setVideoDuration(v.duration || 0);
                v.volume = volume > 0 ? volume : 1.0;
                v.muted = isMuted;
              }}
              onTimeUpdate={(e) => setVideoCurrentTime(e.currentTarget.currentTime)}
              onPlay={(e) => {
                setIsVideoPlaying(true);
                if (!isMuted) {
                  e.currentTarget.muted = false;
                  e.currentTarget.volume = volume > 0 ? volume : 1.0;
                }
              }}
              onPause={() => setIsVideoPlaying(false)}
              onEnded={() => setIsVideoPlaying(false)}
            />
            {isMuted && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleUnmute();
                }}
                className="absolute top-4 right-4 z-30 flex items-center gap-1.5 rounded-full bg-black/80 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white shadow-xl border border-white/20 transition-all active:scale-95 hover:bg-black/95 animate-pulse"
                title="Tap to turn on sound"
              >
                <VolumeX size={15} className="text-amber-400" />
                <span>Tap for Sound</span>
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                void toggleVideo();
              }}
              className={`absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-900 shadow-2xl transition-all hover:scale-105 hover:bg-white ${isVideoPlaying ? "opacity-0 hover:opacity-100" : "opacity-100"}`}
              aria-label={isVideoPlaying ? "Pause video" : "Play video"}
            >
              {isVideoPlaying ? <Pause size={26} /> : <Play size={28} className="ml-1" />}
            </button>
          </div>
        ) : (
          <img
            key={current?.url}
            src={current?.url}
            alt=""
            className="h-full max-h-full w-full max-w-full select-none rounded-2xl object-contain shadow-2xl"
            style={{ transform: `scale(${zoom})`, transition: "transform 120ms ease-out" }}
            draggable={false}
            onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
            onWheel={(e) => {
              e.stopPropagation();
              const delta = e.deltaY > 0 ? -0.1 : 0.1;
              setZoom((z) => clampZoom(z + delta));
            }}
            onTouchStart={(e) => {
              if (e.touches.length !== 2) return;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchStartDistanceRef.current = Math.hypot(dx, dy);
              pinchStartZoomRef.current = zoom;
            }}
            onTouchMove={(e) => {
              if (e.touches.length !== 2 || !pinchStartDistanceRef.current) return;
              e.preventDefault();
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy);
              const ratio = dist / pinchStartDistanceRef.current;
              setZoom(clampZoom(pinchStartZoomRef.current * ratio));
            }}
            onTouchEnd={() => {
              if (pinchStartDistanceRef.current !== null) {
                pinchStartDistanceRef.current = null;
                pinchStartZoomRef.current = zoom;
              }
            }}
          />
        )}
      </div>

      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {items.length > 1 && (
          <div className="flex gap-1.5">
            {items.map((it, i) => (
              <button key={i} onClick={() => setIndex(i)} className={`h-9 w-9 overflow-hidden rounded-lg border-2 transition-all ${i === index ? "scale-110 border-white" : "border-white/20 opacity-50"}`}>
                {it.type === "video" ? (
                  <div className="relative h-full w-full bg-gray-700">
                    <img src={getVideoThumbnailUrl(it.url, 200)} alt="" className="h-full w-full object-cover opacity-80" loading={IS_NATIVE_APP ? "eager" : "lazy"} decoding="async" />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25"><Play size={9} className="text-white" /></div>
                  </div>
                ) : (
                  <img src={getOptimizedImageUrl(it.url, 200)} alt="" className="h-full w-full object-cover" loading={IS_NATIVE_APP ? "eager" : "lazy"} decoding="async" />
                )}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2">
          {isVideoItem && (
            <div className="flex w-[min(88vw,560px)] items-center gap-2 rounded-2xl border border-white/10 bg-black/70 px-3 py-2 text-white shadow-xl backdrop-blur-sm">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleVideo();
                }}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
                aria-label={isVideoPlaying ? "Pause video" : "Play video"}
              >
                {isVideoPlaying ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
              </button>
              <span className="w-10 flex-shrink-0 text-center text-[10px] text-white/75">{formatMediaTime(videoCurrentTime)}</span>
              <input
                type="range"
                min={0}
                max={videoDuration || videoCurrentTime || 0}
                step="0.1"
                value={Math.min(videoCurrentTime, videoDuration || videoCurrentTime)}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="min-w-0 flex-1 accent-orange-400"
                aria-label="Video playback position"
              />
              <span className="w-10 flex-shrink-0 text-center text-[10px] text-white/75">{formatMediaTime(videoDuration)}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMute();
                  }}
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors"
                  aria-label={isMuted ? "Unmute video" : "Mute video"}
                  title={isMuted ? "Unmute video" : "Mute video"}
                >
                  {isMuted ? <VolumeX size={15} className="text-amber-400" /> : <Volume2 size={15} />}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    e.stopPropagation();
                    const newVol = parseFloat(e.target.value);
                    setVolume(newVol);
                    if (videoRef.current) {
                      videoRef.current.volume = newVol;
                      if (newVol > 0 && isMuted) {
                        videoRef.current.muted = false;
                        setIsMuted(false);
                      } else if (newVol === 0 && !isMuted) {
                        videoRef.current.muted = true;
                        setIsMuted(true);
                      }
                    }
                  }}
                  className="w-14 sm:w-20 h-1 accent-orange-400 bg-white/25 rounded-lg cursor-pointer"
                  aria-label="Volume level"
                  title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
                />
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFullscreen();
                }}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                aria-label="Fullscreen"
              >
                <Maximize2 size={14} />
              </button>
              <div className="relative flex-shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSpeedMenu((v) => !v);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                  aria-label="Playback speed"
                >
                  <MoreVertical size={15} />
                </button>
                {showSpeedMenu && (
                  <div className="absolute bottom-10 right-0 w-28 overflow-hidden rounded-xl border border-white/10 bg-black/90 py-1 text-xs shadow-2xl">
                    {[0.5, 1, 1.25, 1.5, 2].map((rate) => (
                      <button
                        key={rate}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPlaybackRate(rate);
                          setShowSpeedMenu(false);
                        }}
                        className={`block w-full px-3 py-2 text-left hover:bg-white/10 ${playbackRate === rate ? "text-orange-300" : "text-white"}`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {canDeleteCurrent && current?.url && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (!onDeleteCurrent) return;
                onDeleteCurrent(current.url);
              }}
              className="flex items-center gap-1.5 rounded-full border border-red-300/20 bg-red-500/90 px-4 py-2 text-xs text-white hover:bg-red-500"
            >
              <Trash2 size={13} />
              Delete
            </button>
          )}

          <button
            onClick={async (e) => {
              e.stopPropagation();
              if (downloading || !current?.url) return;
              setDownloading(true);
              await triggerDownload(current.url, current.type === "video" ? "village-memory.mp4" : undefined);
              setDownloading(false);
            }}
            disabled={downloading}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/10 px-4 py-2 text-xs text-white hover:bg-white/20 disabled:opacity-60"
          >
            {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            {downloading ? "Saving..." : "Download"}
          </button>

          <button
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-red-500/85 px-4 py-2 text-xs text-white hover:bg-red-500"
          >
            <X size={13} />
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function CommentsPanel({ memoryId, memoryAuthorId, currentUserId, isAdmin }: {
  memoryId: string; memoryAuthorId?: string; currentUserId?: string; isAdmin: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; authorName: string; rootCommentId: string } | null>(null);
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({});
  const [visibleReplyCounts, setVisibleReplyCounts] = useState<Record<string, number>>({});
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set<string>();
    try {
      const stored = localStorage.getItem(`vc_liked_memory_comments_${user?.id || 'anon'}`);
      return stored ? new Set<string>(JSON.parse(stored)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });
  const [commentLikeCounts, setCommentLikeCounts] = useState<Record<string, number>>({});

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const qKey = useMemo(() => ["memory-comments", memoryId], [memoryId]);

  useEffect(() => {
    if (typeof window === "undefined" || !user?.id) return;
    try {
      const stored = localStorage.getItem(`vc_liked_memory_comments_${user.id}`);
      if (stored) {
        const arr = JSON.parse(stored);
        if (Array.isArray(arr) && arr.length > 0) {
          setLikedCommentIds(prev => new Set([...prev, ...arr]));
        }
      }
    } catch {}
  }, [user?.id]);

  const { data: rawComments = [], isLoading } = useQuery({
    queryKey: qKey, refetchOnMount: "always", staleTime: 0,
    queryFn: async () => {
      const { data: raw, error: e1 } = await (supabase as any).from("memory_comments")
        .select("id, comment, created_at, user_id").eq("memory_id", memoryId).order("created_at", { ascending: true });
      if (e1) throw e1;
      if (!raw?.length) return [];
      const uids = [...new Set(raw.map((c: any) => c.user_id as string))];
      const { data: profs } = await (supabase as any).from("profiles").select("user_id, full_name, avatar_url").in("user_id", uids);
      const map: Record<string, any> = {};
      (profs ?? []).forEach((p: any) => { map[p.user_id] = p; });
      return raw.map((c: any) => ({ ...c, profiles: map[c.user_id] ?? null })) as Comment[];
    },
  });

  const commentThreads = useMemo(() => buildCommentThreads(rawComments as any[]), [rawComments]);

  const toggleCommentLike = (commentId: string) => {
    const isCurrentlyLiked = likedCommentIds.has(commentId);
    const willLike = !isCurrentlyLiked;

    setLikedCommentIds(prev => {
      const next = new Set(prev);
      if (willLike) next.add(commentId);
      else next.delete(commentId);
      try {
        localStorage.setItem(`vc_liked_memory_comments_${user?.id || 'anon'}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    setCommentLikeCounts(prev => {
      const current = prev[commentId] ?? 0;
      return {
        ...prev,
        [commentId]: willLike ? current + 1 : Math.max(0, current - 1),
      };
    });
  };

  const addComment = useMutation({
    mutationFn: async (txt: string) => {
      const payload: any = {
        memory_id: memoryId,
        user_id: user!.id,
        comment: txt,
      };
      const { data, error } = await (supabase as any).from("memory_comments")
        .insert(payload).select("id, comment, created_at, user_id").single();
      if (error) throw error;
      return data;
    },
    onMutate: async (txt: string) => {
      await qc.cancelQueries({ queryKey: qKey });
      const prev = qc.getQueryData<Comment[]>(qKey) ?? [];
      qc.setQueryData<Comment[]>(qKey, [...prev, {
        id: `opt-${Date.now()}`,
        comment: txt,
        created_at: new Date().toISOString(),
        user_id: user!.id,
        profiles: { full_name: user?.user_metadata?.full_name || "You", avatar_url: null },
      }]);
      return { prev };
    },
    onSuccess: () => {
      const activeRoot = replyTo?.rootCommentId;
      setText("");
      setReplyTo(null);
      if (activeRoot) {
        setExpandedThreads(prev => ({ ...prev, [activeRoot]: true }));
      }
      qc.invalidateQueries({ queryKey: qKey });
      qc.invalidateQueries({ queryKey: ["memories"] });
    },
    onError: (e: any, _, ctx) => {
      if (ctx?.prev) qc.setQueryData<Comment[]>(qKey, ctx.prev);
      toast.error("Comment failed: " + (e?.message ?? "Unknown"));
    },
  });

  const deleteComment = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("memory_comments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qKey });
      qc.invalidateQueries({ queryKey: ["memories"] });
      toast.success("Comment removed");
    },
  });

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const finalContent = replyTo ? `@${replyTo.authorName} ${trimmed}` : trimmed;
    addComment.mutate(finalContent);
  };

  const insertEmoji = (e: string) => {
    const el = inputRef.current;
    if (!el) { setText((v) => v + e); return; }
    const s = el.selectionStart ?? text.length, end = el.selectionEnd ?? text.length;
    const next = text.slice(0, s) + e + text.slice(end);
    setText(next);
    setTimeout(() => { el.focus(); el.setSelectionRange(s + e.length, s + e.length); }, 0);
  };

  return (
    <div ref={panelRef} className="border-t border-orange-100 dark:border-gray-700 bg-gradient-to-b from-orange-50/40 dark:from-gray-800/30 to-transparent rounded-b-2xl w-full max-w-full overflow-hidden">
      <div ref={listRef} className="max-h-72 overflow-y-auto px-3.5 sm:px-4 pt-3 pb-2 space-y-3" style={{ scrollBehavior: "smooth" }}>
        {isLoading ? (
          <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-orange-400" /></div>
        ) : commentThreads.length === 0 ? (
          <p className="text-center text-xs text-gray-400 dark:text-gray-500 py-3">No comments yet. Be the first to comment! 💬</p>
        ) : (
          commentThreads.map((thread) => {
            const isOpt = thread.id.startsWith("opt-");
            const canDel = thread.author_id === currentUserId || isAdmin;
            const authorName = thread.profiles?.full_name || (isOpt ? "You" : "Member");
            const parsed = parseCommentContent(thread.content);
            const isAuthor = memoryAuthorId && thread.author_id === memoryAuthorId;
            const isLiked = likedCommentIds.has(thread.id);
            const isExpanded = !!expandedThreads[thread.id];
            const replyCount = thread.replies.length;
            const currentReplyLimit = visibleReplyCounts[thread.id] ?? 5;
            const visibleReplies = thread.replies.slice(0, currentReplyLimit);
            const remainingReplies = replyCount - currentReplyLimit;

            return (
              <div key={thread.id} className={`py-1.5 border-b border-orange-100/50 dark:border-gray-700/50 last:border-b-0 ${isOpt ? "opacity-60" : ""}`}>
                {/* Top-level Root Comment */}
                <div className="flex gap-2.5 items-start group">
                  <Avatar className="w-7 h-7 sm:w-8 sm:h-8 flex-shrink-0 mt-0.5 ring-1 ring-orange-200/50 dark:ring-gray-600">
                    <AvatarImage src={thread.profiles?.avatar_url ?? ""} />
                    <AvatarFallback className="bg-gradient-to-br from-teal-400 to-emerald-500 text-white text-[10px] font-bold">
                      {authorName.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="leading-snug">
                      <span className="text-xs font-bold text-gray-800 dark:text-gray-200 mr-1.5">{authorName}</span>
                      <span className="text-[11px] text-gray-400 dark:text-gray-500 mr-1.5 font-normal">
                        {isOpt ? "Sending…" : formatInstaTime(thread.created_at)}
                      </span>
                      {isAuthor && (
                        <span className="text-[10px] font-medium text-orange-500 dark:text-orange-400 mr-1.5">
                          • Author
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-gray-800 dark:text-gray-200 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                      <RichEmojiText text={parsed.body || thread.content} />
                    </p>

                    <div className="flex items-center gap-3 mt-1 text-[11px] font-semibold text-gray-400 dark:text-gray-500">
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTo({ id: thread.id, authorName, rootCommentId: thread.id });
                          setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                          setTimeout(() => {
                            inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            inputRef.current?.focus();
                          }, 80);
                        }}
                        className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                      >
                        Reply
                      </button>
                      {canDel && !isOpt && (
                        <button
                          type="button"
                          onClick={() => deleteComment.mutate(thread.id)}
                          className="hover:text-red-500 text-gray-400 dark:text-gray-500 transition-colors"
                          title="Delete comment"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleCommentLike(thread.id)}
                    className="text-gray-300 dark:text-gray-600 hover:text-red-500 p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                    title="Like comment"
                  >
                    <Heart
                      size={13}
                      className={isLiked ? "fill-red-500 text-red-500" : ""}
                    />
                    {(commentLikeCounts[thread.id] ?? 0) > 0 && (
                      <span className="text-[10px] text-gray-400 font-semibold leading-none">
                        {commentLikeCounts[thread.id]}
                      </span>
                    )}
                  </button>
                </div>

                {/* Sub-replies Section (Indented) */}
                {replyCount > 0 && (
                  <div className="pl-9 sm:pl-10 mt-1.5">
                    {!isExpanded ? (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedThreads(prev => ({ ...prev, [thread.id]: true }));
                          setVisibleReplyCounts(prev => ({ ...prev, [thread.id]: Math.min(5, replyCount) }));
                        }}
                        className="flex items-center gap-2 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-orange-600 py-1 transition-colors"
                      >
                        <span className="w-5 h-[1.5px] bg-gray-300 dark:bg-gray-600" />
                        <span>View {replyCount} {replyCount === 1 ? 'reply' : 'replies'}</span>
                      </button>
                    ) : (
                      <div className="space-y-2 mt-1">
                        {visibleReplies.map((reply) => {
                          const replyAuthor = reply.profiles?.full_name || 'Member';
                          const replyParsed = parseCommentContent(reply.content);
                          const isReplyLiked = likedCommentIds.has(reply.id);
                          const canDelReply = reply.author_id === currentUserId || isAdmin;

                          return (
                            <div key={reply.id} className="flex gap-2 items-start group">
                              <Avatar className="w-6 h-6 flex-shrink-0 mt-0.5 ring-1 ring-orange-200/40 dark:ring-gray-600">
                                <AvatarImage src={reply.profiles?.avatar_url ?? ""} />
                                <AvatarFallback className="text-[10px] bg-gradient-to-br from-teal-400 to-emerald-500 text-white font-bold">
                                  {replyAuthor.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>

                              <div className="flex-1 min-w-0">
                                <div className="leading-snug">
                                  <span className="text-xs font-bold text-gray-800 dark:text-gray-200 mr-1.5">{replyAuthor}</span>
                                  <span className="text-[11px] text-gray-400 dark:text-gray-500 mr-1.5 font-normal">
                                    {formatInstaTime(reply.created_at)}
                                  </span>
                                  {memoryAuthorId && reply.author_id === memoryAuthorId && (
                                    <span className="text-[10px] font-medium text-orange-500 dark:text-orange-400 mr-1.5">
                                      • Author
                                    </span>
                                  )}
                                </div>

                                <p className="text-xs text-gray-800 dark:text-gray-200 mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                                  <RichEmojiText text={replyParsed.body || reply.content} />
                                </p>

                                <div className="flex items-center gap-3 mt-1 text-[11px] font-semibold text-gray-400 dark:text-gray-500">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo({ id: reply.id, authorName: replyAuthor, rootCommentId: thread.id });
                                      setTimeout(() => {
                                        inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                        inputRef.current?.focus();
                                      }, 80);
                                    }}
                                    className="hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                                  >
                                    Reply
                                  </button>
                                  {canDelReply && (
                                    <button
                                      type="button"
                                      onClick={() => deleteComment.mutate(reply.id)}
                                      className="hover:text-red-500 text-gray-400 dark:text-gray-500 transition-colors"
                                      title="Delete reply"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => toggleCommentLike(reply.id)}
                                className="text-gray-300 dark:text-gray-600 hover:text-red-500 p-1 transition-colors shrink-0 mt-0.5 flex flex-col items-center gap-0.5 min-w-[20px]"
                                title="Like reply"
                              >
                                <Heart
                                  size={12}
                                  className={isReplyLiked ? "fill-red-500 text-red-500" : ""}
                                />
                                {(commentLikeCounts[reply.id] ?? 0) > 0 && (
                                  <span className="text-[9px] text-gray-400 font-semibold leading-none">
                                    {commentLikeCounts[reply.id]}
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
                              className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-orange-600 py-0.5 transition-colors"
                            >
                              <span className="w-4 h-[1.5px] bg-gray-300 dark:bg-gray-600" />
                              <span>View {Math.min(5, remainingReplies)} more {remainingReplies === 1 ? 'reply' : 'replies'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedThreads(prev => ({ ...prev, [thread.id]: false }))}
                            className="flex items-center gap-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-orange-600 py-0.5 transition-colors"
                          >
                            <span className="w-4 h-[1.5px] bg-gray-300 dark:bg-gray-600" />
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
      <div className="flex items-center justify-between px-3 py-1.5 border-t border-orange-100/70 dark:border-gray-700/60 overflow-x-auto no-scrollbar gap-1 bg-white/50 dark:bg-gray-800/40">
        {QUICK_EMOJI_ITEMS.map((item) => (
          <button
            key={item.char}
            type="button"
            onClick={() => {
              setText(prev => prev + item.char);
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
        <div className="mx-3 mb-1.5 flex items-center justify-between bg-orange-100/70 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-900/50 rounded-full px-3 py-1 text-xs text-orange-700 dark:text-orange-300 shadow-sm animate-in fade-in slide-in-from-bottom-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] opacity-75 shrink-0">Replying to</span>
            <span className="font-semibold truncate text-[11px]">@{replyTo.authorName}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="hover:text-red-500 transition-colors p-0.5"
            title="Cancel reply"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Comment Input */}
      <div className="relative flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 w-full max-w-full min-w-0 box-border border-t border-orange-100/70 dark:border-gray-700/50">
        <Avatar className="w-7 h-7 flex-shrink-0">
          <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white text-[10px] font-bold">
            {user?.email?.charAt(0)?.toUpperCase() ?? "U"}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0 flex items-center bg-white dark:bg-gray-700 rounded-2xl border border-gray-200 dark:border-gray-600 px-2.5 sm:px-3 py-1.5 gap-1.5 focus-within:ring-2 focus-within:ring-orange-200 transition-all shadow-sm">
          <button type="button" onClick={() => setShowEmoji((v) => !v)} className="text-gray-400 hover:text-orange-400 flex-shrink-0">
            <SmilePlus size={16} />
          </button>
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
            placeholder={replyTo ? `Reply to @${replyTo.authorName}…` : "Write a comment…"}
            className="flex-1 text-sm bg-transparent outline-none text-gray-700 dark:text-gray-200 placeholder:text-gray-400 min-w-0"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!text.trim()}
            className="w-7 h-7 rounded-full bg-orange-500 hover:bg-orange-600 disabled:opacity-40 flex items-center justify-center flex-shrink-0 transition-all"
          >
            <Send size={12} className="text-white ml-0.5" />
          </button>
        </div>
        {showEmoji && <EmojiPicker onSelect={insertEmoji} onClose={() => setShowEmoji(false)} position="top" />}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// UPLOAD MANAGER — per-file progress, shows "queued" files added during upload
// ─────────────────────────────────────────────────────────────────────────────

function UploadManager({ jobs, onRemove, isOnline }: {
  jobs: UploadJob[]; onRemove: (id: string) => void; isOnline: boolean;
}) {
  if (!jobs.length) return null;
  return (
    <div className="space-y-1.5">
      {!isOnline && (
        <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-xl px-3 py-2 border border-amber-100 dark:border-amber-800">
          <WifiOff size={12} /> Offline — uploads will resume automatically when connected
        </div>
      )}
      {jobs.map((job) => (
        <div key={job.id} className="flex items-center gap-2.5 bg-gray-50 dark:bg-gray-800/60 rounded-xl p-2.5 border border-gray-100 dark:border-gray-700">
          <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-gray-200 dark:bg-gray-700">
            {job.type === "video" ? <div className="w-full h-full bg-gray-800 flex items-center justify-center"><VideoIcon size={14} className="text-orange-400" /></div>
              : <img src={job.preview} alt="" className="w-full h-full object-cover" />}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300 truncate max-w-[140px]">{job.file.name}</span>
              <div className="flex items-center gap-1 flex-shrink-0 ml-1">
                {(job.status === "done" || job.isPreCompressed) && <CheckCircle2 size={13} className="text-emerald-500" />}
                {job.status === "error" && <span className="text-[10px] text-red-500">Failed</span>}
                {job.status === "paused" && <WifiOff size={12} className="text-amber-500" />}
                {!job.isPreCompressed && (job.status === "uploading" || job.status === "compressing") && <span className="text-[10px] font-bold text-orange-500">{`${uploadPercent(job)}%`}</span>}
                {job.status !== "uploading" && <button onClick={() => onRemove(job.id)} className="text-gray-300 hover:text-gray-500 ml-0.5"><X size={13} /></button>}
              </div>
            </div>
            {job.status === "queued" && (
              job.isPreCompressed ? (
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <CheckCircle2 size={11} className="text-emerald-500" />
                  Ready to share · {fmtSize(job.compressedSize || job.originalSize)}
                  {job.compressedSize && job.compressedSize < job.originalSize ? ` (${(((job.originalSize - job.compressedSize) / job.originalSize) * 100).toFixed(0)}% smaller)` : ""}
                </div>
              ) : (
                <div className="text-[10px] text-gray-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-600 animate-pulse inline-block" /> Queued · {fmtSize(job.originalSize)}
                </div>
              )
            )}
            {!job.isPreCompressed && (job.status === "compressing" || job.status === "uploading") && (
              <div>
                <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      job.status === "compressing"
                        ? "bg-cyan-500"
                        : "bg-gradient-to-r from-orange-400 to-rose-400"
                    }`}
                    style={{ width: `${uploadPercent(job)}%` }}
                  />
                </div>
                <span className={`text-[10px] mt-0.5 block font-medium ${job.status === "compressing" ? "text-cyan-500" : "text-orange-500"}`}>
                  {job.status === "compressing"
                    ? `Optimizing ${job.type === "video" ? "video" : "photo"} (${job.compressProgress}%)…`
                    : `Uploading to cloud (${job.progress}%) · ${fmtSize(job.compressedSize || job.originalSize)}`}
                </span>
              </div>
            )}
            {job.status === "paused" && <span className="text-[10px] text-amber-500">Waiting for connection…</span>}
            {job.status === "done" && <span className="text-[10px] text-emerald-600 font-medium">Ready{job.compressedSize && job.compressedSize < job.originalSize ? ` · saved ${(((job.originalSize - job.compressedSize) / job.originalSize) * 100).toFixed(0)}%` : ""}</span>}
            {job.status === "error" && <span className="text-[10px] text-red-400">{job.error ?? "Upload failed"}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// IN-FLIGHT VIDEO PREVIEW & WHATSAPP PROGRESS RING
// ─────────────────────────────────────────────────────────────────────────────

function InFlightVideoPlayerModal({
  video,
  onClose,
}: {
  video: { url: string; title?: string; sizeInfo?: string } | null;
  onClose: () => void;
}) {
  if (!video) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 bg-black/85 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-gray-900 rounded-2xl overflow-hidden border border-gray-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800/80 bg-gray-950/70">
          <div className="min-w-0 pr-2">
            <p className="text-xs font-bold text-gray-200 truncate">
              {video.title || "Video Quality Check"}
            </p>
            {video.sizeInfo && (
              <p className="text-[11px] text-emerald-400 mt-0.5 font-medium">{video.sizeInfo}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Video Player */}
        <div className="relative aspect-video w-full bg-black flex items-center justify-center">
          <video
            src={video.url}
            controls
            autoPlay
            playsInline
            className="w-full h-full object-contain"
          />
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-gray-950/80 flex items-center justify-between text-xs text-gray-400">
          <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
            <CheckCircle2 size={13} /> Verified quality · In-flight player
          </span>
          <button
            onClick={onClose}
            className="px-3.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function WhatsAppProgressRing({
  file,
  onCancel,
  onRetry,
  onPlay,
  onPause,
  onResume,
  size = 56,
}: {
  file: MemoryUploadFileItem;
  onCancel: () => void;
  onRetry: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  size?: number;
}) {
  const percent = file.overallProgress || 0;
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - percent / 100);

  const isError = file.status === "error";
  const isDone = file.status === "done";
  const isCompressing = file.status === "compressing";
  const isPaused = file.status === "paused";

  return (
    <div className="relative flex flex-col items-center justify-center select-none pointer-events-auto">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        {/* SVG Progress Ring */}
        <svg
          className="w-full h-full -rotate-90 transform"
          viewBox={`0 0 ${size} ${size}`}
        >
          {/* Background Track Circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            className="stroke-white/30"
            strokeWidth={strokeWidth}
            fill="rgba(0, 0, 0, 0.45)"
          />
          {/* Active Running Loading Circle (Continuously spins so user sees live motion immediately on mobile) */}
          {!isDone && !isError && !isPaused && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              className={`${
                isCompressing ? "stroke-cyan-400" : "stroke-emerald-400"
              } animate-spin opacity-85`}
              style={{
                transformOrigin: `${size / 2}px ${size / 2}px`,
                animationDuration: isCompressing ? "1.2s" : "1.6s",
              }}
              strokeWidth={strokeWidth}
              strokeDasharray={`${circumference * 0.28} ${circumference * 0.72}`}
              strokeLinecap="round"
              fill="none"
            />
          )}
          {/* Animated Progress Stroke */}
          {!isDone && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              className={`${
                isError
                  ? "stroke-red-500"
                  : isPaused
                  ? "stroke-amber-400"
                  : isCompressing
                  ? "stroke-cyan-300"
                  : "stroke-emerald-400"
              } transition-all duration-300 ease-out`}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="none"
            />
          )}
        </svg>

        {/* Center Action Button */}
        {isDone ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onPlay) onPlay();
            }}
            className="absolute inset-0 m-auto w-9 h-9 rounded-full bg-emerald-500/90 hover:bg-emerald-600 text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform"
            title="Play video"
          >
            <Play size={16} className="text-white ml-0.5 fill-white" />
          </button>
        ) : isError ? (
          <div className="absolute inset-0 m-auto flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRetry(); }}
              className="w-7 h-7 rounded-full bg-red-500/90 hover:bg-red-600 text-white flex items-center justify-center active:scale-90 transition-transform shadow-md"
              title="Retry upload"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onCancel(); }}
              className="w-7 h-7 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center active:scale-90 transition-transform shadow-md"
              title="Remove file"
            >
              <X size={13} />
            </button>
          </div>
        ) : isPaused ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onResume) onResume();
            }}
            className="absolute inset-0 m-auto w-9 h-9 rounded-full bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center active:scale-90 transition-transform shadow-lg shadow-amber-500/40"
            title="Resume upload"
          >
            <Play size={16} className="text-white ml-0.5 fill-white" />
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onPause) onPause();
            }}
            className="absolute inset-0 m-auto w-8 h-8 rounded-full bg-black/50 hover:bg-amber-500 text-white flex items-center justify-center active:scale-90 transition-transform shadow-md group/pause"
            title="Pause upload to prioritize another file"
          >
            <Pause size={14} className="text-white fill-white" />
          </button>
        )}
      </div>

      {/* WhatsApp Status Pill */}
      <div className="mt-1.5 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-sm border border-white/10 text-white text-[10px] font-medium flex items-center gap-1 shadow-md max-w-full truncate">
        {isDone ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onPlay) onPlay();
            }}
            className="text-emerald-400 font-semibold hover:underline flex items-center gap-1"
          >
            <CheckCircle2 size={11} /> Ready · Play
          </button>
        ) : isError ? (
          <span className="text-red-400 font-semibold">Failed · Tap retry</span>
        ) : isPaused ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onResume) onResume();
            }}
            className="text-amber-300 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
          >
            <Play size={9} className="fill-amber-300" /> Paused · Tap to resume
          </button>
        ) : isCompressing ? (
          <>
            <Loader2 size={11} className="text-cyan-400 animate-spin flex-shrink-0" />
            <span className="text-cyan-300 font-semibold">Optimizing {percent > 0 ? `${percent}%` : "1%"}</span>
          </>
        ) : (
          <>
            <Loader2 size={11} className="text-emerald-400 animate-spin flex-shrink-0" />
            <span className="text-emerald-400 font-bold">{percent}%</span>
            {file.speedInfo && file.speedInfo.speedMBs > 0 && (
              <span className="text-white/70 text-[9px] truncate">
                · {file.speedInfo.speedMBs.toFixed(1)}MB/s
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function PendingMemoryCard({
  upload,
  onCancel,
  onCancelFile,
  onPauseFile,
  onResumeFile,
  onRetryFile,
  onPlayVideo,
}: {
  upload: PendingMemoryUpload;
  onCancel: () => void;
  onCancelFile: (fileId: string) => void;
  onPauseFile: (fileId: string) => void;
  onResumeFile: (fileId: string) => void;
  onRetryFile: (fileId: string) => void;
  onPlayVideo: (video: { url: string; title?: string; sizeInfo?: string }) => void;
}) {
  const isVideoFile = (f: MemoryUploadFileItem) => f.fileType === "video";
  const doneCount = upload.files.filter((f) => f.status === "done").length;
  const isLiveOnFeed = !!upload.supabaseMemoryId;

  const getPlayHandler = (f: MemoryUploadFileItem) => {
    return () => {
      const sizeInfo = f.compressedSize && f.compressedSize < f.originalSize
        ? `${fmtSize(f.originalSize)} → ${fmtSize(f.compressedSize)} (${(((f.originalSize - f.compressedSize) / f.originalSize) * 100).toFixed(0)}% saved)`
        : fmtSize(f.fileSize);
      onPlayVideo({ url: f.previewUrl, title: f.fileName, sizeInfo });
    };
  };

  const renderMediaGrid = () => {
    if (!upload.files.length) return null;

    if (upload.files.length === 1) {
      const file = upload.files[0];
      return (
        <div
          className="rounded-xl overflow-hidden relative aspect-video bg-black dark:bg-gray-900 cursor-pointer group"
          onClick={file.status === "done" && isVideoFile(file) ? getPlayHandler(file) : undefined}
        >
          {isVideoFile(file) ? (
            <video src={file.previewUrl} className="w-full h-full object-cover opacity-60" muted playsInline />
          ) : (
            <img src={file.previewUrl} alt="" className="w-full h-full object-cover opacity-75" />
          )}
          {/* Top-Right Per-File Remove Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCancelFile(file.id);
            }}
            className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-md active:scale-95"
            title={`Remove this ${isVideoFile(file) ? "video" : "image"}`}
          >
            <X size={14} />
          </button>
          <div className="absolute inset-0 flex items-center justify-center bg-black/25">
            <WhatsAppProgressRing
              file={file}
              onCancel={() => onCancelFile(file.id)}
              onPause={() => onPauseFile(file.id)}
              onResume={() => onResumeFile(file.id)}
              onRetry={() => onRetryFile(file.id)}
              onPlay={isVideoFile(file) ? getPlayHandler(file) : undefined}
              size={64}
            />
          </div>
        </div>
      );
    }

    if (upload.files.length === 2) {
      return (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl overflow-hidden h-60">
          {upload.files.map((file) => (
            <div
              key={file.id}
              className="relative h-full bg-black dark:bg-gray-900 overflow-hidden cursor-pointer group"
              onClick={file.status === "done" && isVideoFile(file) ? getPlayHandler(file) : undefined}
            >
              {isVideoFile(file) ? (
                <video src={file.previewUrl} className="w-full h-full object-cover opacity-60" muted playsInline />
              ) : (
                <img src={file.previewUrl} alt="" className="w-full h-full object-cover opacity-75" />
              )}
              {/* Top-Right Per-File Remove Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCancelFile(file.id);
                }}
                className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-md active:scale-95"
                title={`Remove this ${isVideoFile(file) ? "video" : "image"}`}
              >
                <X size={14} />
              </button>
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <WhatsAppProgressRing
                  file={file}
                  onCancel={() => onCancelFile(file.id)}
                  onPause={() => onPauseFile(file.id)}
                  onResume={() => onResumeFile(file.id)}
                  onRetry={() => onRetryFile(file.id)}
                  onPlay={isVideoFile(file) ? getPlayHandler(file) : undefined}
                  size={52}
                />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (upload.files.length === 3) {
      return (
        <div className="grid grid-cols-12 grid-rows-2 gap-1.5 rounded-xl overflow-hidden h-72">
          <div
            className="relative col-span-7 row-span-2 h-full bg-black overflow-hidden cursor-pointer group"
            onClick={upload.files[0].status === "done" && isVideoFile(upload.files[0]) ? getPlayHandler(upload.files[0]) : undefined}
          >
            {isVideoFile(upload.files[0]) ? (
              <video src={upload.files[0].previewUrl} className="w-full h-full object-cover opacity-60" muted playsInline />
            ) : (
              <img src={upload.files[0].previewUrl} alt="" className="w-full h-full object-cover opacity-75" />
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancelFile(upload.files[0].id);
              }}
              className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-md active:scale-95"
              title={`Remove this ${isVideoFile(upload.files[0]) ? "video" : "image"}`}
            >
              <X size={14} />
            </button>
            <div className="absolute inset-0 flex items-center justify-center bg-black/25">
              <WhatsAppProgressRing
                file={upload.files[0]}
                onCancel={() => onCancelFile(upload.files[0].id)}
                onPause={() => onPauseFile(upload.files[0].id)}
                onResume={() => onResumeFile(upload.files[0].id)}
                onRetry={() => onRetryFile(upload.files[0].id)}
                onPlay={isVideoFile(upload.files[0]) ? getPlayHandler(upload.files[0]) : undefined}
                size={52}
              />
            </div>
          </div>
          {upload.files.slice(1, 3).map((file) => (
            <div
              key={file.id}
              className="relative col-span-5 h-full bg-black overflow-hidden cursor-pointer group"
              onClick={file.status === "done" && isVideoFile(file) ? getPlayHandler(file) : undefined}
            >
              {isVideoFile(file) ? (
                <video src={file.previewUrl} className="w-full h-full object-cover opacity-60" muted playsInline />
              ) : (
                <img src={file.previewUrl} alt="" className="w-full h-full object-cover opacity-75" />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCancelFile(file.id);
                }}
                className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-md active:scale-95"
                title={`Remove this ${isVideoFile(file) ? "video" : "image"}`}
              >
                <X size={13} />
              </button>
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <WhatsAppProgressRing
                  file={file}
                  onCancel={() => onCancelFile(file.id)}
                  onPause={() => onPauseFile(file.id)}
                  onResume={() => onResumeFile(file.id)}
                  onRetry={() => onRetryFile(file.id)}
                  onPlay={isVideoFile(file) ? getPlayHandler(file) : undefined}
                  size={46}
                />
              </div>
            </div>
          ))}
        </div>
      );
    }

    // 4 or more files
    const visibleFiles = upload.files.slice(0, 4);
    return (
      <div className="grid grid-cols-2 gap-1.5 rounded-xl overflow-hidden h-72">
        {visibleFiles.map((file, idx) => (
          <div
            key={file.id}
            className="relative h-full bg-black overflow-hidden cursor-pointer group"
            onClick={file.status === "done" && isVideoFile(file) ? getPlayHandler(file) : undefined}
          >
            {isVideoFile(file) ? (
              <video src={file.previewUrl} className="w-full h-full object-cover opacity-60" muted playsInline />
            ) : (
              <img src={file.previewUrl} alt="" className="w-full h-full object-cover opacity-75" />
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancelFile(file.id);
              }}
              className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-black/60 hover:bg-red-600 text-white flex items-center justify-center transition-colors shadow-md active:scale-95"
              title={`Remove this ${isVideoFile(file) ? "video" : "image"}`}
            >
              <X size={13} />
            </button>
            <div className="absolute inset-0 flex items-center justify-center bg-black/25">
              <WhatsAppProgressRing
                file={file}
                onCancel={() => onCancelFile(file.id)}
                onPause={() => onPauseFile(file.id)}
                onResume={() => onResumeFile(file.id)}
                onRetry={() => onRetryFile(file.id)}
                onPlay={isVideoFile(file) ? getPlayHandler(file) : undefined}
                size={46}
              />
            </div>
            {idx === 3 && upload.files.length > 4 && (
              <div className="absolute bottom-2 right-2 bg-black/75 text-white text-[11px] font-bold px-2 py-0.5 rounded-full shadow">
                +{upload.files.length - 4} more
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-orange-200/80 dark:border-orange-900/40 overflow-hidden transition-all p-3 sm:p-4 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Avatar className="w-9 h-9 sm:w-10 sm:h-10 ring-2 ring-orange-200 dark:ring-orange-900/40">
              <AvatarImage src={upload.authorAvatar ?? ""} />
              <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white font-bold text-sm">
                {upload.authorName?.charAt(0)?.toUpperCase() ?? "U"}
              </AvatarFallback>
            </Avatar>
            <div className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-gray-800 flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-semibold text-sm text-gray-900 dark:text-gray-100 leading-tight">
                {upload.authorName}
              </p>
              {isLiveOnFeed ? (
                <span className="text-[10px] font-bold bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full flex items-center gap-1 border border-green-200/60 dark:border-green-800/40">
                  <CheckCircle2 size={10} className="text-green-600" /> Live on feed · {doneCount} of {upload.files.length} uploaded
                </span>
              ) : (
                <span className="text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Loader2 size={10} className="animate-spin" /> Uploading in background...
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
              {isLiveOnFeed
                ? "✨ Post is live in village! Remaining files syncing in background · అందరికీ కనిపిస్తోంది"
                : "Only you see this · Persists even if you leave or reload · అందరికీ అప్‌లోడ్ పూర్తయ్యాక కనిపిస్తుంది"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition-colors"
          title="Cancel and discard"
        >
          <X size={18} />
        </button>
      </div>

      {/* Caption */}
      {upload.caption && (
        <div className="mb-3 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed">
          <RichEmojiText text={upload.caption} />
        </div>
      )}

      {/* Location */}
      {upload.locationTag && (
        <div className="flex items-center gap-1 text-[11px] text-orange-500 dark:text-orange-400 font-medium mb-2.5">
          <MapPin size={12} />
          <span>{upload.locationTag}</span>
        </div>
      )}

      {/* Media Grid with WhatsApp circular progress */}
      {renderMediaGrid()}

      {/* Footer */}
      <div className="mt-3 pt-2.5 border-t border-gray-100 dark:border-gray-700/60 flex items-center justify-between text-xs text-gray-400 dark:text-gray-500">
        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>{upload.files.length} file{upload.files.length > 1 ? "s" : ""} · Tap ready videos to test play</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-red-500 hover:text-red-600 font-medium text-[11px] hover:underline"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────
// MEDIA THUMB
// ─────────────────────────────────────────────────────────────────────────────

function VideoThumbnailFrame({ url, width, className = "" }: { url: string; width: number; className?: string }) {
  const [err, setErr] = useState(false);
  if (err) {
    return (
      <video
        src={url}
        className={`w-full h-full object-cover opacity-80 ${className}`}
        muted
        preload="metadata"
        playsInline
      />
    );
  }
  return (
    <img
      src={getVideoThumbnailUrl(url, width)}
      alt="Video preview"
      className={`w-full h-full object-cover opacity-80 ${className}`}
      loading={IS_NATIVE_APP ? "eager" : "lazy"}
      decoding="async"
      onError={() => setErr(true)}
    />
  );
}

function MediaThumb({ item, onClick, className = "" }: { item: LightboxItem; onClick: () => void; className?: string }) {
  return (
    <div className={`relative overflow-hidden cursor-pointer group bg-gray-100 dark:bg-gray-800 ${className}`} onClick={onClick}>
      {item.type === "video" ? (
        <>
          <VideoThumbnailFrame url={item.url} width={400} className="group-hover:scale-105 transition-transform duration-300" />
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition-colors">
            <div className="w-10 h-10 rounded-full bg-white/90 shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform">
              <Play size={16} className="text-gray-800 ml-0.5" />
            </div>
          </div>
        </>
      ) : (
        <>
          <img
            src={getOptimizedImageUrl(item.url, 400)}
            alt=""
            className="block w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading={IS_NATIVE_APP ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
          <ZoomIn size={14} className="absolute bottom-1.5 right-1.5 text-white opacity-0 group-hover:opacity-90 drop-shadow transition-opacity" />
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MEMORY CARD
// ─────────────────────────────────────────────────────────────────────────────

function MemoryCard({ memory, currentUserId, isAdmin, isSuperAdmin, canDeleteAsAdmin, onDelete, onDeleteMedia, onReact, onFeature, onOpenLightbox, gridCols = 1 }: {
  memory: Memory; currentUserId?: string; isAdmin: boolean; isSuperAdmin: boolean; canDeleteAsAdmin: boolean;
  gridCols?: 1 | 2 | 3;
  onDelete: (id: string) => void; onDeleteMedia: (memoryId: string, mediaUrl: string) => void; onReact: (id: string, emoji: string) => void;
  onFeature: (id: string, featured: boolean) => void;
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
}) {
  const [showComments, setShowComments] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    contentType: 'memory';
    contentId: string;
    contentSnippet: string;
    reportedUserId?: string | null;
  } | null>(null);
  // In grid view (2 or 3 cols), show compact card with just media + minimal info
  const isCompact = gridCols > 1;
  const canDelete = memory.author_id === currentUserId || canDeleteAsAdmin || isSuperAdmin;
  const canFeature = isAdmin || isSuperAdmin;
  const canDeleteMedia = canDelete && ((memory.image_urls?.length ?? 0) > 1 || !!memory.caption?.trim());
  const mediaItems: LightboxItem[] = (memory.image_urls ?? []).map((url) => ({ url, type: isVideo(url) ? "video" : "image" }));
  const photoCount = mediaItems.filter((m) => m.type === "image").length;
  const videoCount = mediaItems.filter((m) => m.type === "video").length;
  const remainingMediaCount = mediaItems.length;

  const handleDeleteMedia = (e: React.MouseEvent, url: string) => {
    e.stopPropagation();
    if (!canDeleteMedia) {
      if ((memory.image_urls?.length ?? 0) <= 1 && !memory.caption?.trim()) {
        toast.error("Add a caption before removing the last media item.");
      }
      return;
    }
    onDeleteMedia(memory.id, url);
  };

  const renderMediaDeleteButton = (url: string) => {
    if (!canDelete) return null;
    return (
      <button
        onClick={(e) => handleDeleteMedia(e, url)}
        className={`absolute top-1.5 right-1.5 z-10 rounded-full p-1.5 transition-all ${
          canDeleteMedia
            ? "bg-black/65 text-white hover:bg-red-500"
            : "bg-black/40 text-white/70 cursor-not-allowed"
        }`}
        title={canDeleteMedia ? "Remove this media" : "Cannot remove the last media without a caption"}
      >
        <X size={11} />
      </button>
    );
  };

  const renderGrid = () => {
    if (!mediaItems.length) return null;
    if (mediaItems.length === 1) {
      const item = mediaItems[0];
      return (
        <div className="rounded-xl overflow-hidden cursor-pointer relative group aspect-video bg-black dark:bg-gray-900" onClick={() => onOpenLightbox(mediaItems, 0)}>
          {renderMediaDeleteButton(item.url)}
          {item.type === "video" ? (
            <><VideoThumbnailFrame url={item.url} width={600} className="group-hover:scale-105 transition-transform duration-500" />
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
              <div className="w-14 h-14 rounded-full bg-white/90 shadow-2xl flex items-center justify-center group-hover:scale-110 transition-transform"><Play size={24} className="text-gray-800 ml-0.5" /></div>
            </div></>
          ) : (
            <><img
              src={getOptimizedImageUrl(item.url, 600)}
              alt=""
              className="block w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
              loading={IS_NATIVE_APP ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors flex items-end justify-end p-2">
              <div className="bg-black/40 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity"><ZoomIn size={13} /></div>
            </div></>
          )}
        </div>
      );
    }
    if (mediaItems.length === 2) {
      return (
        <div className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden h-60">
          {mediaItems.map((item, i) => (
            <div key={item.url} className="relative h-full">
              {renderMediaDeleteButton(item.url)}
              <MediaThumb item={item} className="h-full" onClick={() => onOpenLightbox(mediaItems, i)} />
            </div>
          ))}
        </div>
      );
    }
    if (mediaItems.length === 3) {
      return (
        <div className="grid grid-cols-12 grid-rows-2 gap-1 rounded-xl overflow-hidden h-72">
          <div className="relative col-span-7 row-span-2 h-full">
            {renderMediaDeleteButton(mediaItems[0].url)}
            <MediaThumb item={mediaItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
          </div>
          {mediaItems.slice(1).map((item, i) => (
            <div key={item.url} className="relative col-span-5 h-full">
              {renderMediaDeleteButton(item.url)}
              <MediaThumb item={item} className="h-full" onClick={() => onOpenLightbox(mediaItems, i + 1)} />
            </div>
          ))}
        </div>
      );
    }

    if (mediaItems.length === 4) {
      return (
        <div className="grid grid-cols-12 grid-rows-6 gap-1 rounded-xl overflow-hidden h-80">
          <div className="relative col-start-1 col-span-7 row-start-1 row-span-6 h-full">
            {renderMediaDeleteButton(mediaItems[0].url)}
            <MediaThumb item={mediaItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
          </div>
          <div className="relative col-start-8 col-span-5 row-start-1 row-span-2 h-full">
            {renderMediaDeleteButton(mediaItems[1].url)}
            <MediaThumb item={mediaItems[1]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 1)} />
          </div>
          <div className="relative col-start-8 col-span-2 row-start-3 row-span-4 h-full">
            {renderMediaDeleteButton(mediaItems[2].url)}
            <MediaThumb item={mediaItems[2]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 2)} />
          </div>
          <div className="relative col-start-10 col-span-3 row-start-3 row-span-4 h-full">
            {renderMediaDeleteButton(mediaItems[3].url)}
            <MediaThumb item={mediaItems[3]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 3)} />
          </div>
        </div>
      );
    }

    const visibleItems = mediaItems.slice(0, 5);
    const hiddenCount = mediaItems.length - visibleItems.length;

    return (
      <div className="grid grid-cols-12 grid-rows-6 gap-1 rounded-xl overflow-hidden h-80">
        <div className="relative col-start-1 col-span-7 row-start-1 row-span-6 h-full">
          {renderMediaDeleteButton(visibleItems[0].url)}
          <MediaThumb item={visibleItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
        </div>

        <div className="relative col-start-8 col-span-5 row-start-1 row-span-2 h-full">
          {renderMediaDeleteButton(visibleItems[1].url)}
          <MediaThumb item={visibleItems[1]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 1)} />
        </div>

        <div className="relative col-start-8 col-span-2 row-start-3 row-span-2 h-full">
          {renderMediaDeleteButton(visibleItems[2].url)}
          <MediaThumb item={visibleItems[2]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 2)} />
        </div>

        <div className="relative col-start-10 col-span-3 row-start-3 row-span-2 h-full">
          {renderMediaDeleteButton(visibleItems[3].url)}
          <MediaThumb item={visibleItems[3]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 3)} />
        </div>

        <div className="relative col-start-8 col-span-5 row-start-5 row-span-2 h-full">
          {renderMediaDeleteButton(visibleItems[4].url)}
          <MediaThumb item={visibleItems[4]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 4)} />
          {hiddenCount > 0 && (
            <div
              className="absolute inset-0 z-[5] flex cursor-pointer flex-col items-center justify-center bg-black/55 backdrop-blur-[1px]"
              onClick={() => onOpenLightbox(mediaItems, 4)}
            >
              <span className="text-2xl font-extrabold text-white">+{hiddenCount}</span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/70">Open all</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Compact tile for grid view — media thumbnail with rich overlay info
  if (isCompact && mediaItems.length > 0) {
    const first = mediaItems[0];
    return (
      <div
        className="relative rounded-xl overflow-hidden cursor-pointer group bg-gray-100 dark:bg-gray-800"
        style={{ aspectRatio: "1", border: memory.is_featured ? "2px solid #fbbf24" : "none" }}
        onClick={() => onOpenLightbox(mediaItems, 0)}
      >
        {renderMediaDeleteButton(first.url)}
        {first.type === "video"
          ? <><img src={getVideoThumbnailUrl(first.url, 400)} alt="" className="w-full h-full object-cover opacity-80" loading={IS_NATIVE_APP ? "eager" : "lazy"} decoding="async" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
                <div className="w-8 h-8 rounded-full bg-white/90 flex items-center justify-center"><Play size={14} className="text-gray-800 ml-0.5" /></div>
              </div></>
          : <><img
              src={getOptimizedImageUrl(first.url, 400)}
              alt=""
              className="block w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading={IS_NATIVE_APP ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
            />
              {mediaItems.length > 1 && <div className="absolute top-1.5 right-1.5 bg-black/60 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">+{mediaItems.length - 1}</div>}</>}

        {/* Persistent bottom info bar — visible always when gridCols===3 is too small for text */}
        {gridCols === 2 && (memory.caption || memory.location_tag) && (
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-2 pt-4 pb-1.5">
            {memory.caption && <p className="text-white text-[10px] leading-tight truncate font-medium">{memory.caption}</p>}
            {memory.location_tag && <p className="text-white/70 text-[9px] flex items-center gap-0.5 truncate mt-0.5"><MapPin size={7} />{memory.location_tag}</p>}
          </div>
        )}

        {/* Hover overlay — shows full info: caption, location, likes, comments */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/0 flex flex-col justify-end p-2 opacity-0 group-hover:opacity-100 transition-all duration-200">
          {memory.caption && (
            <p className="text-white text-[10px] leading-snug line-clamp-2 font-medium mb-1">{memory.caption}</p>
          )}
          {memory.location_tag && (
            <p className="text-white/75 text-[9px] flex items-center gap-0.5 mb-1 truncate">
              <MapPin size={7} />{memory.location_tag}
            </p>
          )}
          <div className="flex items-center gap-2 text-white text-[10px]">
            <span className="flex items-center gap-0.5">
              <span className="text-sm leading-none">{memory.user_liked ? (memory.user_reaction || "❤️") : "🤍"}</span>
              <span className="font-bold">{memory.like_count}</span>
            </span>
            {memory.comment_count > 0 && (
              <span className="flex items-center gap-0.5">
                <MessageCircle size={9} />
                <span className="font-bold">{memory.comment_count}</span>
              </span>
            )}
            <span className="ml-auto text-white/60 text-[8px]">
              {memory.profiles?.full_name?.split(" ")[0] ?? ""}
            </span>
          </div>
        </div>
        {memory.is_featured && <div className="absolute top-1.5 left-1.5 bg-amber-400 rounded-full p-0.5"><Star size={9} className="text-white fill-white" /></div>}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm overflow-hidden transition-shadow hover:shadow-md dark:shadow-black/20"
      style={{ border: memory.is_featured ? "1.5px solid #fbbf24" : "1px solid #f3f4f6" }}>
      <style>{`.dark .mc-b{border-color:#374151!important}`}</style>
      {memory.is_featured && <div className="bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 px-4 py-1.5 flex items-center gap-1.5"><Star size={11} className="text-white fill-white" /><span className="text-[11px] font-extrabold text-white tracking-widest uppercase">Featured Memory</span></div>}
      <div className="p-3 sm:p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <Avatar className="w-9 h-9 sm:w-10 sm:h-10 ring-2 ring-orange-100 dark:ring-orange-900/40">
              <AvatarImage src={memory.profiles?.avatar_url ?? ""} />
              <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white font-bold text-sm">{memory.profiles?.full_name?.charAt(0)?.toUpperCase() ?? "U"}</AvatarFallback>
            </Avatar>
            <div>
              <p className="font-semibold text-sm text-gray-900 dark:text-gray-100 leading-tight">{memory.profiles?.full_name ?? "Village Member"}</p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                <span>{formatDistanceToNow(new Date(memory.created_at), { addSuffix: true })}</span>
                {memory.location_tag && <><span>·</span><MapPin size={9} /><span className="text-orange-500 font-medium">{memory.location_tag}</span></>}
                {photoCount > 0 && <span className="flex items-center gap-0.5 bg-gray-100 dark:bg-gray-700 rounded-full px-1.5 py-0.5"><ImageIcon size={8} className="text-gray-500" /> {photoCount}</span>}
                {videoCount > 0 && <span className="flex items-center gap-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-500 rounded-full px-1.5 py-0.5"><VideoIcon size={8} /> {videoCount}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            {canFeature && <button onClick={() => onFeature(memory.id, !memory.is_featured)} className={`p-1.5 rounded-xl transition-all ${memory.is_featured ? "text-amber-500 bg-amber-50 dark:bg-amber-950/40" : "text-gray-300 dark:text-gray-600 hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"}`}><Star size={14} className={memory.is_featured ? "fill-amber-500" : ""} /></button>}
            {canDelete && <button onClick={() => onDelete(memory.id)} className="p-1.5 rounded-xl text-gray-300 dark:text-gray-600 hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"><Trash2 size={14} /></button>}
            {currentUserId && currentUserId !== memory.author_id && (
              <button
                onClick={() => setReportTarget({
                  contentType: 'memory',
                  contentId: memory.id,
                  contentSnippet: memory.caption || 'Village Memory',
                  reportedUserId: memory.author_id,
                })}
                className="p-1.5 rounded-xl text-gray-300 dark:text-gray-600 hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"
                title="Report memory"
              >
                <Flag size={14} />
              </button>
            )}
          </div>
        </div>
        {memory.caption && <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed mb-3 whitespace-pre-wrap">{memory.caption}</p>}
        {mediaItems.length > 0 && <div className="mb-3">{renderGrid()}</div>}
        {remainingMediaCount > 5 && (
          <div className="mb-3 -mt-1 flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-[11px] text-gray-500 dark:bg-gray-700/40 dark:text-gray-400">
            <span>{remainingMediaCount} media items in this post</span>
            <button onClick={() => onOpenLightbox(mediaItems, 0)} className="font-semibold text-orange-500 hover:text-orange-600">Open all</button>
          </div>
        )}
        <div className="flex items-center gap-0.5 pt-2 border-t border-gray-50 dark:border-gray-700/50 flex-wrap">
          <ReactionBar memory={memory} currentUserId={currentUserId} isSuperAdmin={isSuperAdmin} onReact={onReact} />
          <button onClick={() => setShowComments((v) => !v)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-sm font-medium transition-all ${showComments ? "text-blue-600 bg-blue-50 dark:bg-blue-950/40" : "text-gray-400 dark:text-gray-500 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/30"}`}>
            <MessageCircle size={15} /><span className="text-xs font-bold">{memory.comment_count}</span>
          </button>
          {mediaItems.length > 0 && <button onClick={() => onOpenLightbox(mediaItems, 0)} className="p-1.5 rounded-xl text-gray-300 dark:text-gray-600 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all"><Maximize2 size={14} /></button>}
          {mediaItems.length > 0 && <button onClick={async (e) => { e.stopPropagation(); if (downloading) return; setDownloading(true); await triggerDownload(mediaItems[0].url, mediaItems[0].type === "video" ? "village-memory.mp4" : undefined); setDownloading(false); }} disabled={downloading} className="p-1.5 rounded-xl text-gray-300 dark:text-gray-600 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all disabled:opacity-50">{downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}</button>}
          <span className="ml-auto text-[10px] text-gray-300 dark:text-gray-600 font-medium pr-1">{format(new Date(memory.created_at), "dd MMM yyyy")}</span>
        </div>
      </div>
      {showComments && (
        <CommentsPanel
          memoryId={memory.id}
          memoryAuthorId={memory.profiles?.user_id || (memory as any).user_id || (memory as any).created_by || (memory as any).author_id}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
        />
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
}

// ─────────────────────────────────────────────────────────────────────────────
// MEDIA COLLAGE GRID & DELETED CARD
// ─────────────────────────────────────────────────────────────────────────────

function MediaCollageGrid({
  mediaItems,
  onOpenLightbox,
  renderMediaDeleteButton,
}: {
  mediaItems: LightboxItem[];
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
  renderMediaDeleteButton?: (url: string) => React.ReactNode;
}) {
  if (!mediaItems.length) return null;

  if (mediaItems.length === 1) {
    const item = mediaItems[0];
    return (
      <div
        className="rounded-xl overflow-hidden cursor-pointer relative group aspect-video bg-black dark:bg-gray-900"
        onClick={() => onOpenLightbox(mediaItems, 0)}
      >
        {renderMediaDeleteButton?.(item.url)}
        {item.type === "video" ? (
          <>
            <VideoThumbnailFrame url={item.url} width={600} className="group-hover:scale-[1.02] transition-transform duration-500" />
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition-colors">
              <div className="w-14 h-14 rounded-full bg-white/90 shadow-2xl flex items-center justify-center group-hover:scale-110 transition-transform">
                <Play size={24} className="text-gray-800 ml-0.5" />
              </div>
            </div>
          </>
        ) : (
          <>
            <img
              src={getOptimizedImageUrl(item.url, 600)}
              alt=""
              className="block w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
              loading={IS_NATIVE_APP ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors flex items-end justify-end p-2">
              <div className="bg-black/40 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <ZoomIn size={13} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (mediaItems.length === 2) {
    return (
      <div className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden h-60">
        {mediaItems.map((item, i) => (
          <div key={item.url} className="relative h-full">
            {renderMediaDeleteButton?.(item.url)}
            <MediaThumb item={item} className="h-full" onClick={() => onOpenLightbox(mediaItems, i)} />
          </div>
        ))}
      </div>
    );
  }

  if (mediaItems.length === 3) {
    return (
      <div className="grid grid-cols-12 grid-rows-2 gap-1 rounded-xl overflow-hidden h-72">
        <div className="relative col-span-7 row-span-2 h-full">
          {renderMediaDeleteButton?.(mediaItems[0].url)}
          <MediaThumb item={mediaItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
        </div>
        {mediaItems.slice(1).map((item, i) => (
          <div key={item.url} className="relative col-span-5 h-full">
            {renderMediaDeleteButton?.(item.url)}
            <MediaThumb item={item} className="h-full" onClick={() => onOpenLightbox(mediaItems, i + 1)} />
          </div>
        ))}
      </div>
    );
  }

  if (mediaItems.length === 4) {
    return (
      <div className="grid grid-cols-12 grid-rows-6 gap-1 rounded-xl overflow-hidden h-80">
        <div className="relative col-start-1 col-span-7 row-start-1 row-span-6 h-full">
          {renderMediaDeleteButton?.(mediaItems[0].url)}
          <MediaThumb item={mediaItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
        </div>
        <div className="relative col-start-8 col-span-5 row-start-1 row-span-2 h-full">
          {renderMediaDeleteButton?.(mediaItems[1].url)}
          <MediaThumb item={mediaItems[1]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 1)} />
        </div>
        <div className="relative col-start-8 col-span-2 row-start-3 row-span-4 h-full">
          {renderMediaDeleteButton?.(mediaItems[2].url)}
          <MediaThumb item={mediaItems[2]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 2)} />
        </div>
        <div className="relative col-start-10 col-span-3 row-start-3 row-span-4 h-full">
          {renderMediaDeleteButton?.(mediaItems[3].url)}
          <MediaThumb item={mediaItems[3]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 3)} />
        </div>
      </div>
    );
  }

  const visibleItems = mediaItems.slice(0, 5);
  const hiddenCount = mediaItems.length - visibleItems.length;

  return (
    <div className="grid grid-cols-12 grid-rows-6 gap-1 rounded-xl overflow-hidden h-80">
      <div className="relative col-start-1 col-span-7 row-start-1 row-span-6 h-full">
        {renderMediaDeleteButton?.(visibleItems[0].url)}
        <MediaThumb item={visibleItems[0]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 0)} />
      </div>
      <div className="relative col-start-8 col-span-5 row-start-1 row-span-2 h-full">
        {renderMediaDeleteButton?.(visibleItems[1].url)}
        <MediaThumb item={visibleItems[1]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 1)} />
      </div>
      <div className="relative col-start-8 col-span-2 row-start-3 row-span-2 h-full">
        {renderMediaDeleteButton?.(visibleItems[2].url)}
        <MediaThumb item={visibleItems[2]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 2)} />
      </div>
      <div className="relative col-start-10 col-span-3 row-start-3 row-span-2 h-full">
        {renderMediaDeleteButton?.(visibleItems[3].url)}
        <MediaThumb item={visibleItems[3]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 3)} />
      </div>
      <div className="relative col-start-8 col-span-5 row-start-5 row-span-2 h-full">
        {renderMediaDeleteButton?.(visibleItems[4].url)}
        <MediaThumb item={visibleItems[4]} className="h-full" onClick={() => onOpenLightbox(mediaItems, 4)} />
        {hiddenCount > 0 && (
          <div
            className="absolute inset-0 z-[5] flex cursor-pointer flex-col items-center justify-center bg-black/55 backdrop-blur-[1px]"
            onClick={() => onOpenLightbox(mediaItems, 4)}
          >
            <span className="text-2xl font-extrabold text-white">+{hiddenCount}</span>
            <span className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/70">Open all</span>
          </div>
        )}
      </div>
    </div>
  );
}

function DeletedMemoryCard({
  memory,
  onRestore,
  onPermanentDelete,
  onOpenLightbox,
}: {
  memory: Memory;
  onRestore: (id: string) => void;
  onPermanentDelete: (id: string) => void;
  onOpenLightbox: (items: LightboxItem[], index: number) => void;
}) {
  const mediaItems: LightboxItem[] = (memory.image_urls ?? []).map((url) => ({ url, type: isVideo(url) ? "video" : "image" }));
  const photoCount = mediaItems.filter((m) => m.type === "image").length;
  const videoCount = mediaItems.filter((m) => m.type === "video").length;
  const deletedByName = memory.deleted_by_profile?.full_name ?? "Unknown user";
  const deletedAtLabel = memory.deleted_at
    ? formatDistanceToNow(new Date(memory.deleted_at), { addSuffix: true })
    : "recently";

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm overflow-hidden border border-red-100 dark:border-red-950/40 transition-shadow hover:shadow-md">
      {/* Top Banner Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-red-100 bg-red-50/80 px-3 sm:px-4 py-2.5 dark:border-red-950/40 dark:bg-red-950/20">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-red-700 dark:text-red-300 truncate">Deleted Memory</p>
            <p className="text-[10px] text-red-500/90 dark:text-red-400 truncate">
              Deleted by <span className="font-semibold">{deletedByName}</span> · {deletedAtLabel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto justify-end">
          {mediaItems.length > 0 && (
            <button
              onClick={() => onOpenLightbox(mediaItems, 0)}
              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-[11px] sm:text-xs font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/50 dark:bg-gray-900 dark:text-red-300 shadow-sm active:scale-95"
            >
              <Maximize2 size={11} />
              <span>View</span>
            </button>
          )}
          <button
            onClick={() => onRestore(memory.id)}
            className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-2.5 py-1 text-[11px] sm:text-xs font-bold text-white transition-colors hover:bg-emerald-600 shadow-sm active:scale-95"
          >
            <RotateCcw size={11} />
            <span>Restore</span>
          </button>
          <button
            onClick={() => onPermanentDelete(memory.id)}
            className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-2.5 py-1 text-[11px] sm:text-xs font-bold text-white transition-colors hover:bg-red-700 shadow-sm active:scale-95"
          >
            <Trash2 size={11} />
            <span>Delete<span className="hidden sm:inline"> Permanently</span></span>
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-4 space-y-3">
        {/* Author Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar className="w-9 h-9 sm:w-10 sm:h-10 ring-2 ring-red-100 dark:ring-red-900/40">
              <AvatarImage src={memory.profiles?.avatar_url ?? ""} />
              <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white font-bold text-sm">
                {memory.profiles?.full_name?.charAt(0)?.toUpperCase() ?? "U"}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-semibold text-sm text-gray-900 dark:text-gray-100 leading-tight">
                {memory.profiles?.full_name ?? "Village Member"}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                <span>{format(new Date(memory.created_at), "dd MMM yyyy")}</span>
                {memory.location_tag && <><span>·</span><MapPin size={9} /><span className="text-orange-500 font-medium">{memory.location_tag}</span></>}
                {photoCount > 0 && <span className="flex items-center gap-0.5 bg-gray-100 dark:bg-gray-700 rounded-full px-1.5 py-0.5"><ImageIcon size={8} className="text-gray-500" /> {photoCount}</span>}
                {videoCount > 0 && <span className="flex items-center gap-0.5 bg-blue-50 dark:bg-blue-950/40 text-blue-500 rounded-full px-1.5 py-0.5"><VideoIcon size={8} /> {videoCount}</span>}
              </div>
            </div>
          </div>
        </div>

        {memory.caption && (
          <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
            {memory.caption}
          </p>
        )}

        {/* Media Collage Grid */}
        {mediaItems.length > 0 && (
          <MediaCollageGrid mediaItems={mediaItems} onOpenLightbox={onOpenLightbox} />
        )}
      </div>
    </div>
  );
}

function WhatsAppUploadManager({ jobs, onRemove, onCancel, onRetry, onUpdateJob, isOnline }: {
  jobs: UploadJob[];
  onRemove: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onUpdateJob: (id: string, patch: Partial<UploadJob>) => void;
  isOnline: boolean;
}) {
  const { t } = useTranslation();
  const [editingJob, setEditingJob] = useState<UploadJob | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const videoPreviewUrl = useCallback((url: string) => {
    if (IS_NATIVE_APP && !url.startsWith("blob:") && !url.startsWith("http")) {
      return Capacitor.convertFileSrc(url);
    }
    return url;
  }, []);

  if (!jobs.length) return null;

  const hasActive = jobs.some((j) => ["queued", "compressing", "uploading", "paused"].includes(j.status));

  return (
    <div className="space-y-2">
      {!isOnline && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          <WifiOff size={13} /> {t('waitingForInternet')}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {jobs.map((job) => {
          const percent = uploadPercent(job);
          const busy = ["queued", "compressing", "uploading", "paused"].includes(job.status);

          return (
            <div key={job.id} className="relative aspect-square overflow-hidden rounded-2xl bg-gray-100 shadow-sm ring-1 ring-gray-100 dark:bg-gray-900 dark:ring-gray-700 transition-all duration-300">
              {job.type === "video" ? (
                <video src={videoPreviewUrl(job.preview)} className="h-full w-full object-cover" muted playsInline preload="metadata" />
              ) : (
                <img src={job.preview} alt="" className="h-full w-full object-cover" />
              )}

              {/* Bottom text bar */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2 text-white">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold leading-tight">{job.file.name}</p>
                    <p className="text-[9px] text-white/80 leading-none mt-0.5">{uploadStatusText(job)} · {fmtSize(job.originalSize)}</p>
                  </div>
                  {job.type === "video" && <VideoIcon size={12} className="mb-0.5 flex-shrink-0 text-white/80" />}
                </div>
              </div>

              {/* Premium Circular Progress Overlay when compressing or uploading or queued */}
              {busy && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/35 backdrop-blur-[0.5px] transition-all">
                  <button
                    onClick={() => onCancel(job.id)}
                    className="relative flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white transition-all hover:scale-105 hover:bg-black/75 active:scale-95"
                    title="Cancel upload"
                  >
                    {job.status !== "paused" ? (
                      <svg className="absolute inset-0 w-full h-full -rotate-90">
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="rgba(255, 255, 255, 0.2)"
                          strokeWidth="2.5"
                          fill="transparent"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="#10b981" /* emerald-500 */
                          strokeWidth="2.5"
                          fill="transparent"
                          strokeDasharray={2 * Math.PI * 20}
                          strokeDashoffset={2 * Math.PI * 20 * (1 - percent / 100)}
                          strokeLinecap="round"
                          className="transition-all duration-300"
                        />
                      </svg>
                    ) : (
                      <svg className="absolute inset-0 w-full h-full">
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="rgba(255, 255, 255, 0.4)"
                          strokeWidth="2.5"
                          fill="transparent"
                          strokeDasharray="4 4"
                        />
                      </svg>
                    )}
                    {job.status === "paused" ? <WifiOff size={16} className="text-amber-400" /> : <X size={15} />}
                  </button>
                </div>
              )}

              {/* Done checkmark overlay */}
              {job.status === "done" && (
                <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg animate-scaleIn">
                  <CheckCircle2 size={14} />
                </div>
              )}

              {/* Error overlay */}
              {job.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 p-2 text-center">
                  <p className="text-[10px] font-semibold text-red-400 mb-2 line-clamp-2">{job.error ?? "Failed"}</p>
                  <button
                    onClick={() => onRetry(job.id)}
                    className="rounded-full bg-red-500 hover:bg-red-600 px-3 py-1 text-[10px] font-bold text-white shadow-lg transition-all active:scale-95"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Dismiss & Edit buttons when not uploading/compressing/queued */}
              {!busy && (
                <>
                  <button
                    onClick={() => onRemove(job.id)}
                    className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/80 hover:text-white shadow-md hover:bg-black/80 transition-all active:scale-90"
                    aria-label="Remove file"
                  >
                    <X size={12} />
                  </button>
                  {job.type === "video" && (
                    <button
                      onClick={() => setEditingJob(job)}
                      className="absolute left-2 top-2 flex h-6 px-2 items-center justify-center rounded-full bg-black/60 text-white/80 hover:text-white shadow-md hover:bg-black/80 transition-all active:scale-90 text-[10px] font-bold"
                    >
                      <SlidersHorizontal size={10} className="mr-1" /> Edit
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl bg-[#e7ffdb] px-3 py-2 text-xs text-gray-700 shadow-sm dark:bg-emerald-950/30 dark:text-emerald-100">
        {hasActive ? t('uploadingInBackground') : t('readyToShare')}
      </div>

      {/* Editing Modal */}
      {editingJob && typeof document !== "undefined" && (
        <div className="fixed inset-0 z-[99999] bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm bg-gray-900 rounded-2xl overflow-hidden shadow-2xl border border-gray-800">
            <div className="flex items-center justify-between p-3 border-b border-gray-800">
              <h3 className="text-white font-bold text-sm">Edit Video</h3>
              <button onClick={() => setEditingJob(null)} className="text-gray-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 flex flex-col gap-4">
              <video
                ref={videoRef}
                src={videoPreviewUrl(editingJob.preview)}
                className="w-full h-48 object-contain bg-black rounded-lg"
                controls
                playsInline
              />
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-gray-400">Trim Start (seconds)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={editingJob.trimStart ?? 0}
                    onChange={(e) => setEditingJob({ ...editingJob, trimStart: parseFloat(e.target.value) || 0 })}
                    className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-400">Trim End (seconds)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    placeholder="Leave empty for full length"
                    value={editingJob.trimEnd ?? ""}
                    onChange={(e) => setEditingJob({ ...editingJob, trimEnd: e.target.value ? parseFloat(e.target.value) : undefined })}
                    className="w-full mt-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="flex items-center justify-between pt-2">
                  <label className="text-xs font-semibold text-gray-400">Upload Quality</label>
                  <button
                    onClick={() => setEditingJob({ ...editingJob, quality: editingJob.quality === "hd" ? "standard" : "hd" })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${editingJob.quality === "hd" ? "bg-amber-500/20 text-amber-400 border border-amber-500/50" : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/50"}`}
                  >
                    {editingJob.quality === "hd" ? "✨ HD Quality" : "⚡ Fast (720p)"}
                  </button>
                </div>
              </div>
            </div>
            <div className="p-3 border-t border-gray-800 flex justify-end gap-2">
              <button onClick={() => setEditingJob(null)} className="px-4 py-2 text-xs font-bold text-gray-400 hover:text-white transition-colors">
                Cancel
              </button>
              <button
                onClick={() => {
                  onUpdateJob(editingJob.id, {
                    trimStart: editingJob.trimStart,
                    trimEnd: editingJob.trimEnd,
                    quality: editingJob.quality,
                  });
                  setEditingJob(null);
                }}
                className="px-4 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-500 transition-colors"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CreatePostPanel({ profile, user, compressEnabled, setCompressEnabled, uploadJobs, setUploadJobs, isOnline, onSubmit, isSubmitting, fileInputRef, openComposerSignal, onCancelUpload, onRetryUpload }: {
  profile: any; user: any; compressEnabled: boolean; setCompressEnabled: (v: boolean) => void;
  uploadJobs: UploadJob[]; setUploadJobs: React.Dispatch<React.SetStateAction<UploadJob[]>>;
  isOnline: boolean; onSubmit: (caption: string, locationTag: string) => Promise<boolean>;
  isSubmitting: boolean; fileInputRef: React.RefObject<HTMLInputElement>; openComposerSignal: number;
  onCancelUpload: (id: string) => void; onRetryUpload: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [caption, setCaption] = useState("");
  const [locationTag, setLocationTag] = useState("");
  const [showLocation, setShowLocation] = useState(false);
  const [showEmojiCaption, setShowEmojiCaption] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  const doneCount = uploadJobs.filter((j) => j.status === "done").length;

  const focusCaptionComposer = useCallback(() => {
    window.setTimeout(() => {
      const el = captionRef.current;
      if (!el) return;
      el.focus();
      const cursor = el.value.length;
      el.setSelectionRange(cursor, cursor);
    }, 180);
  }, []);

  useEffect(() => {
    if (openComposerSignal === 0) return;
    setIsExpanded(true);
    focusCaptionComposer();
  }, [focusCaptionComposer, openComposerSignal]);

  const insertCaptionEmoji = (emoji: string) => {
    const el = captionRef.current;
    if (!el) { setCaption((v) => v + emoji); return; }
    const s = el.selectionStart ?? caption.length, end = el.selectionEnd ?? caption.length;
    setCaption(caption.slice(0, s) + emoji + caption.slice(end));
    setTimeout(() => { el.focus(); el.setSelectionRange(s + emoji.length, s + emoji.length); }, 0);
  };

  const removeJob = (id: string) => {
    setUploadJobs((prev) => { const j = prev.find((x) => x.id === id); if (j) URL.revokeObjectURL(j.preview); return prev.filter((x) => x.id !== id); });
  };

  const updateJobLocal = (id: string, patch: Partial<UploadJob>) => {
    setUploadJobs((prev) => prev.map((j) => j.id === id ? { ...j, ...patch } : j));
  };

  const handleShare = async () => {
    const wasShared = await onSubmit(caption, locationTag);
    if (!wasShared) return;

    setCaption("");
    setLocationTag("");
    setShowLocation(false);
    setShowEmojiCaption(false);
    setIsExpanded(false);
  };

  if (!isExpanded) {
    // Collapsed: show a "Create Memory" button + mini upload count badge
    return (
      <button
        onClick={() => {
          setIsExpanded(true);
          focusCaptionComposer();
        }}
        className="w-full flex items-center gap-3 bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-orange-100 dark:border-gray-700 px-4 py-3 hover:shadow-md transition-all group"
      >
        <Avatar className="w-9 h-9 ring-2 ring-orange-100 dark:ring-orange-900/40 flex-shrink-0">
          <AvatarImage src={profile?.avatar_url ?? ""} />
          <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white font-bold text-sm">
            {profile?.full_name?.charAt(0)?.toUpperCase() ?? "U"}
          </AvatarFallback>
        </Avatar>
        <span className="flex-1 text-sm text-gray-400 dark:text-gray-500 text-left">{t('shareMemoryPlaceholder')}</span>
        <div className="flex items-center gap-2">
          {uploadJobs.length > 0 && (
            <span className="text-[10px] font-bold bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 px-2 py-0.5 rounded-full">
              {doneCount}/{uploadJobs.length}
            </span>
          )}
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-rose-500 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
            <Plus size={16} className="text-white" />
          </div>
        </div>
      </button>
    );
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-orange-100 dark:border-gray-700 p-3 sm:p-4">
      {/* Header with collapse */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Avatar className="w-8 h-8 ring-2 ring-orange-100 dark:ring-orange-900/40">
            <AvatarImage src={profile?.avatar_url ?? ""} />
            <AvatarFallback className="bg-gradient-to-br from-orange-400 to-rose-500 text-white font-bold text-xs">
              {profile?.full_name?.charAt(0)?.toUpperCase() ?? "U"}
            </AvatarFallback>
          </Avatar>
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t('newMemory')}</span>
        </div>
        <button onClick={() => setIsExpanded(false)} className="p-1.5 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 transition-all">
          <ArrowDown size={16} />
        </button>
      </div>

      <div className="space-y-2.5">
        <div className="relative">
          <textarea ref={captionRef} placeholder={t('shareMemoryPlaceholder')} value={caption} onChange={(e) => setCaption(e.target.value)}
            disabled={isSubmitting} rows={2}
            className="w-full resize-none rounded-xl bg-orange-50/50 dark:bg-gray-700/50 border border-orange-100 dark:border-gray-600 px-3 py-2.5 pr-9 text-sm text-gray-800 dark:text-gray-200 placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-orange-200 dark:focus:ring-orange-800 transition-all disabled:opacity-60" />
          <button onClick={() => setShowEmojiCaption((v) => !v)} className="absolute top-2.5 right-2.5 text-gray-300 dark:text-gray-500 hover:text-orange-400"><SmilePlus size={15} /></button>
          {showEmojiCaption && <EmojiPicker onSelect={(e) => { insertCaptionEmoji(e); setShowEmojiCaption(false); }} onClose={() => setShowEmojiCaption(false)} position="bottom" />}
        </div>

        {showLocation && (
          <div className="flex items-center gap-2 bg-orange-50 dark:bg-orange-950/30 rounded-xl px-3 py-2 border border-orange-100 dark:border-orange-800/40">
            <MapPin size={13} className="text-orange-400 flex-shrink-0" />
            <input type="text" placeholder={t('addLocationTag')} value={locationTag} onChange={(e) => setLocationTag(e.target.value)}
              className="flex-1 text-sm bg-transparent outline-none text-gray-700 dark:text-gray-200 placeholder:text-gray-400" />
            <button onClick={() => { setShowLocation(false); setLocationTag(""); }}><X size={13} className="text-gray-400 hover:text-gray-600" /></button>
          </div>
        )}

        {/* Selected media thumbnail preview strip (before posting) */}
        {uploadJobs.filter((j) => !j.postId).length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto py-1 scrollbar-thin">
            {uploadJobs.filter((j) => !j.postId).map((job) => (
              <div key={job.id} className="relative w-16 h-16 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-700 flex-shrink-0 border border-orange-200 dark:border-gray-600 group">
                {job.type === "video" ? (
                  <>
                    <video src={job.preview} className="w-full h-full object-cover" />
                    <div className="absolute bottom-1 left-1 bg-black/60 rounded px-1 text-[9px] text-white flex items-center gap-0.5">
                      <Play size={8} className="fill-white" />
                    </div>
                  </>
                ) : (
                  <img src={job.preview} alt="" className="w-full h-full object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => removeJob(job.id)}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-red-500 text-white flex items-center justify-center transition-colors shadow"
                  title="Remove"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-16 h-16 rounded-xl border-2 border-dashed border-orange-200 dark:border-gray-600 hover:border-orange-400 flex flex-col items-center justify-center text-gray-400 hover:text-orange-500 transition-colors flex-shrink-0"
              title="Add more"
            >
              <Plus size={16} />
              <span className="text-[9px] mt-0.5 font-medium">Add</span>
            </button>
          </div>
        )}

        {/* Compress toggle */}
        <div className="flex items-center gap-2.5 py-0.5">
          <button type="button" role="switch" aria-checked={compressEnabled} onClick={() => setCompressEnabled(!compressEnabled)}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none flex-shrink-0 ${compressEnabled ? "bg-orange-500" : "bg-gray-200 dark:bg-gray-600"}`}>
            <span className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${compressEnabled ? "translate-x-4" : "translate-x-0.5"}`} />
          </button>
          <div className="flex items-center gap-1.5 min-w-0">
            {compressEnabled ? <Zap size={11} className="text-orange-500 flex-shrink-0" /> : <ZapOff size={11} className="text-gray-400 flex-shrink-0" />}
            <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {compressEnabled ? t('smartCompressOn') : t('originalUploadOn')}
            </span>
          </div>
        </div>



        {/* Action row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-0.5 items-center">
            <button onClick={() => setShowLocation(!showLocation)}
              className={`p-2 rounded-xl transition-colors ${showLocation ? "text-orange-500 bg-orange-50 dark:bg-orange-950/30" : "text-gray-400 dark:text-gray-500 hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30"}`}>
              <MapPin size={15} />
            </button>
            <button onClick={() => fileInputRef.current?.click()} title="Add photos/videos"
              className="p-2 rounded-xl text-gray-400 dark:text-gray-500 hover:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-950/30 transition-colors">
              <ImagePlus size={15} />
            </button>
            {uploadJobs.filter(j => !j.postId).length > 0 && (
              <span className="text-xs text-gray-400 dark:text-gray-500 ml-1">
                {uploadJobs.filter(j => !j.postId).length} file{uploadJobs.filter(j => !j.postId).length > 1 ? "s" : ""}
                {doneCount > 0 && <span className="text-green-500"> · {doneCount} ✓</span>}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            {isSubmitting && (
              <button onClick={() => {}} className="flex items-center gap-1.5 text-xs text-red-500 border border-red-200 dark:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl px-3 py-1.5">
                <Loader2 size={12} className="animate-spin" /> {t('uploading')}
              </button>
            )}
            <button onClick={handleShare}
              disabled={isSubmitting || (!caption.trim() && uploadJobs.filter((j) => !j.postId && j.status !== "done").length === 0 && doneCount === 0)}
              className="flex items-center gap-1.5 text-xs font-bold bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white px-3.5 py-1.5 rounded-xl disabled:opacity-40 disabled:cursor-not-allowed shadow-sm active:scale-95 transition-all">
              {isSubmitting ? <><Loader2 size={12} className="animate-spin" /> {t('uploading')}</> : <><Camera size={12} /> {t('shareMemoryBtn')}</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────

export default function MemoriesPage() {
  const { user, profile, role } = useAuth();
  const { currentVillage } = useVillage();
  const qc = useQueryClient();
  const { t } = useTranslation();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [compressEnabled, setCompressEnabled] = useState(true);
  // Global upload jobs queue — persists across re-renders, survives tab switches
  // const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const {
    pendingUploads,
    enqueueUpload,
    cancelUpload,
    cancelFileItem,
    pauseFile,
    resumeFile,
    retryFile,
    pauseAll,
    resumeAll,
    retryFailed,
  } = useMemoriesUploadQueue();
  const [previewVideo, setPreviewVideo] = useState<{ url: string; title?: string; sizeInfo?: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  // Keep refs so async callbacks always have latest values
  const uploadJobsRef = useRef<UploadJob[]>([]);
  const memoryIdRef = useRef<string | null>(null);
  const compressRef = useRef(true);
  const userRef = useRef(user);
  const isOnlineRef = useRef(navigator.onLine);

  uploadJobsRef.current = uploadJobs;
  compressRef.current = compressEnabled;
  userRef.current = user;
  isOnlineRef.current = isOnline;

  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number; canDeleteCurrent?: boolean; onDeleteCurrent?: (url: string) => void } | null>(null);
  // Grid size: 1 = single column (large), 2 = 2 cols, 3 = 3 cols (small thumbnails)
  const [gridCols, setGridCols] = useState<1 | 2 | 3>(1);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartCols = useRef<1 | 2 | 3>(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [superAdminView, setSuperAdminView] = useState<"feed" | "deleted">("feed");
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(null);
  const [openComposerSignal, setOpenComposerSignal] = useState(0);

  const isAdmin = role === "admin" || role === "super_admin" || role === "moderator";
  const isSuperAdmin = role === "super_admin";
  const canDeleteAsAdmin = role === "admin" || role === "super_admin";

  const openCreateComposer = useCallback(() => {
    scrollMemoriesViewportToTop();
    setOpenComposerSignal((value) => value + 1);
  }, []);

  // ── Online/offline — pause uploads but don't cancel ───────────────────────
  useEffect(() => {
    const goOnline = () => {
      isOnlineRef.current = true;
      setIsOnline(true);
      setUploadJobs((prev) => prev.map((j) => j.status === "paused" ? { ...j, status: "queued" as const } : j));
      toast.success("🌐 Back online — uploads resuming");
    };
    const goOffline = () => {
      isOnlineRef.current = false;
      setIsOnline(false);
      setUploadJobs((prev) => prev.map((j) =>
        ["uploading","compressing","queued"].includes(j.status) ? { ...j, status: "paused" as const, progress: 0 } : j
      ));
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => { window.removeEventListener("online", goOnline); window.removeEventListener("offline", goOffline); };
  }, []);

  const uploadAbortMap = useRef<Map<string, AbortController>>(new Map());

  // Cleanup: revoke all preview object URLs on unmount to prevent memory leaks
  useEffect(() => {
    const jobs = uploadJobsRef.current;
    const abortMap = uploadAbortMap.current;
    return () => {
      jobs.forEach((j) => {
        try { URL.revokeObjectURL(j.preview); } catch {}
      });
      abortMap.forEach((controller) => { try { controller.abort(); } catch {} });
      abortMap.clear();
    };
  }, []);

  // Tab visibility — XHR uploads continue even in hidden tabs.
  // When tab becomes visible again, refresh the feed.
  useEffect(() => {
    const onVis = () => { if (!document.hidden) qc.invalidateQueries({ queryKey: ["memories"] }); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [qc]);

  // Warn user before closing or refreshing tab if uploads are in progress
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasActive = uploadJobsRef.current.some((j) =>
        ["compressing", "uploading", "queued"].includes(j.status)
      );
      if (hasActive) {
        e.preventDefault();
        e.returnValue = "Uploads are in progress. Leaving now will cancel unfinished uploads.";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  // ── Fetch memories ─────────────────────────────────────────────────────────
  const { data: memories = [], isLoading } = useQuery({
    queryKey: ["memories", currentVillage?.id],
    enabled: !!currentVillage?.id,
    queryFn: async () => {
      const fullBaseSelect = `id, caption, image_urls, location_tag, created_at, updated_at, author_id,
        is_featured, is_hidden, deleted_at, deleted_by,
        profiles:profiles!memories_author_id_fkey(full_name, avatar_url),
        deleted_by_profile:profiles!memories_deleted_by_fkey(full_name, avatar_url)`;
      const legacyBaseSelect = `id, caption, image_urls, location_tag, created_at, updated_at, author_id,
        is_featured,
        profiles:profiles!memories_author_id_fkey(full_name, avatar_url)`;

      const runQuery = async (baseSelect: string, includeReaction: boolean) => {
        const likesSelect = includeReaction ? "memory_likes(user_id, reaction)" : "memory_likes(user_id)";
        return await (supabase as any)
          .from("memories")
          .select(`${baseSelect}, ${likesSelect}, memory_comments(id)`)
          .eq("village_id", currentVillage!.id)
          .order("created_at", { ascending: false });
      };

      let hasReactionCol = true;
      let supportsSoftDelete = true;
      let result = await runQuery(fullBaseSelect, true);

      if (result.error?.message?.includes("reaction")) {
        hasReactionCol = false;
        result = await runQuery(fullBaseSelect, false);
      }

      if (result.error) {
        supportsSoftDelete = false;
        hasReactionCol = true;
        result = await runQuery(legacyBaseSelect, true);

        if (result.error?.message?.includes("reaction")) {
          hasReactionCol = false;
          result = await runQuery(legacyBaseSelect, false);
        }
      }

      if (result.error) throw result.error;
      return await buildMemoryList(result.data ?? [], user?.id, isSuperAdmin, hasReactionCol, supportsSoftDelete);
    },
  });

  async function buildMemoryList(
    data: any[],
    userId: string | undefined,
    superAdmin: boolean,
    hasReactionCol: boolean,
    supportsSoftDelete: boolean,
  ): Promise<Memory[]> {
    const list: Memory[] = data.map((m) => {
      const likes: any[] = m.memory_likes ?? [];
      const ul = likes.find((l) => l.user_id === userId);
      return {
        ...m,
        is_hidden: supportsSoftDelete ? !!m.is_hidden : false,
        deleted_at: supportsSoftDelete ? (m.deleted_at ?? null) : null,
        deleted_by: supportsSoftDelete ? (m.deleted_by ?? null) : null,
        deleted_by_profile: supportsSoftDelete ? (m.deleted_by_profile ?? null) : null,
        like_count: likes.length,
        comment_count: m.memory_comments?.length ?? 0,
        user_liked: !!ul,
        user_reaction: ul ? (hasReactionCol ? (ul.reaction ?? "❤️") : "❤️") : "❤️",
        liked_by: [],
      };
    });

    if (superAdmin && list.length > 0) {
      const allUids = [...new Set(data.flatMap((m) => (m.memory_likes ?? []).map((l: any) => l.user_id as string)))];
      if (allUids.length > 0) {
        const { data: profs } = await (supabase as any).from("profiles").select("user_id, full_name, avatar_url").in("user_id", allUids);
        const pm: Record<string, any> = {};
        (profs ?? []).forEach((p: any) => { pm[p.user_id] = p; });
        list.forEach((m, idx) => {
          m.liked_by = (data[idx].memory_likes ?? []).map((l: any) => ({
            user_id: l.user_id,
            full_name: pm[l.user_id]?.full_name ?? null,
            avatar_url: pm[l.user_id]?.avatar_url ?? null,
            reaction: hasReactionCol ? (l.reaction ?? "❤️") : "❤️",
          }));
        });
      }
    }
    return list;
  }

  // ── Derived ────────────────────────────────────────────────────────────────
  const activeMemories = useMemo(
    () => memories.filter((memory) => !memory.deleted_at && !memory.is_hidden),
    [memories],
  );

  const deletedMemories = useMemo(
    () => memories.filter((memory) => !!memory.deleted_at),
    [memories],
  );

  const availableYears = useMemo(() => {
    const s = new Set(activeMemories.map((m) => new Date(m.created_at).getFullYear().toString()));
    return Array.from(s).sort((a, b) => Number(b) - Number(a));
  }, [activeMemories]);

  const filteredMemories = useMemo(() => {
    let list = activeMemories;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((m) => m.profiles?.full_name?.toLowerCase().includes(q) || m.caption?.toLowerCase().includes(q) || m.location_tag?.toLowerCase().includes(q));
    }
    if (mediaFilter === "photos") list = list.filter((m) => (m.image_urls ?? []).some((u) => !isVideo(u)));
    else if (mediaFilter === "videos") list = list.filter((m) => (m.image_urls ?? []).some((u) => isVideo(u)));
    else if (mediaFilter === "featured") list = list.filter((m) => m.is_featured);
    if (yearFilter !== "all") list = list.filter((m) => new Date(m.created_at).getFullYear().toString() === yearFilter);
    return list;
  }, [activeMemories, searchQuery, mediaFilter, yearFilter]);

  const grouped = useMemo(() => {
    const g: Record<string, Memory[]> = {};
    filteredMemories.forEach((m) => { const y = new Date(m.created_at).getFullYear().toString(); if (!g[y]) g[y] = []; g[y].push(m); });
    return Object.entries(g).sort(([a], [b]) => Number(b) - Number(a));
  }, [filteredMemories]);

  const totalPhotos = useMemo(() => activeMemories.flatMap((m) => m.image_urls ?? []).filter((u) => !isVideo(u)).length, [activeMemories]);
  const totalVideos = useMemo(() => activeMemories.flatMap((m) => m.image_urls ?? []).filter((u) => isVideo(u)).length, [activeMemories]);
  const activeFiltersCount = [searchQuery.trim() !== "", mediaFilter !== "all", yearFilter !== "all"].filter(Boolean).length;

  const updateJob = useCallback((id: string, patch: Partial<UploadJob>) => {
    uploadJobsRef.current = uploadJobsRef.current.map((j) => j.id === id ? { ...j, ...patch } : j);
    setUploadJobs((prev) => prev.map((j) => j.id === id ? { ...j, ...patch } : j));
  }, []);

  const eagerControllersRef = useRef<Map<string, AbortController>>(new Map());

  const startEagerCompression = useCallback(async (jobId: string, file: File, type: "image" | "video") => {
    if (!compressRef.current) {
      updateJob(jobId, { compressProgress: 100, isPreCompressed: true, status: "queued" });
      return;
    }

    const controller = new AbortController();
    eagerControllersRef.current.set(jobId, controller);
    updateJob(jobId, { status: "compressing", compressProgress: 1 });

    try {
      if (type === "image") {
        const [cf] = await compressImages([file], "memory");
        if (controller.signal.aborted) return;
        updateJob(jobId, {
          status: "queued",
          file: cf,
          compressProgress: 100,
          compressedSize: cf.size,
          isPreCompressed: true,
        });
      } else {
        const isStandardSmallVideo =
          file.size < 60 * 1024 * 1024 &&
          (file.name.toLowerCase().endsWith(".mp4") ||
            file.name.toLowerCase().endsWith(".webm") ||
            file.type.includes("mp4") ||
            file.type.includes("webm"));

        if (isStandardSmallVideo) {
          updateJob(jobId, {
            status: "queued",
            compressProgress: 100,
            compressedSize: file.size,
            isPreCompressed: true,
          });
        } else {
          const { file: cf, wasCompressed } = await StatusCompressionService.compressVideo(
            file,
            (pct) => {
              if (!controller.signal.aborted) {
                updateJob(jobId, { compressProgress: Math.max(1, Math.min(99, pct)) });
              }
            },
            controller.signal,
            undefined,
            undefined,
            "standard",
            jobId
          );
          if (controller.signal.aborted) return;
          updateJob(jobId, {
            status: "queued",
            file: wasCompressed ? cf : file,
            compressProgress: 100,
            compressedSize: wasCompressed ? cf.size : file.size,
            isPreCompressed: true,
          });
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        console.warn("[Memories] Eager compression fallback:", err);
        updateJob(jobId, {
          status: "queued",
          compressProgress: 100,
          isPreCompressed: true,
        });
      }
    } finally {
      eagerControllersRef.current.delete(jobId);
    }
  }, [updateJob]);

  // ── File select — ALWAYS additive + Eagerly starts background compression ───
  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    const valid = files.filter((f) => f.type.startsWith("video/") ? f.size <= 1024 * 1024 * 1024 : f.size <= 20 * 1024 * 1024);
    if (valid.length < files.length) toast.error("Some files exceed size limits (images 20MB, videos 1GB)");
    const newJobs: UploadJob[] = valid.map((f) => ({
      id: uid(),
      file: f,
      preview: URL.createObjectURL(f),
      type: f.type.startsWith("video/") ? "video" : "image",
      status: "queued",
      progress: 0,
      compressProgress: 0,
      originalSize: f.size,
      retryCount: 0,
      hasCompression: compressRef.current,
      isPreCompressed: false,
    }));
    setUploadJobs((prev) => [...prev, ...newJobs]);
    if (fileInputRef.current) fileInputRef.current.value = "";

    // Eagerly pre-compress all selected items immediately upon selection!
    newJobs.forEach((job) => {
      startEagerCompression(job.id, job.file, job.type);
    });
  }, [startEagerCompression]);

  const removeJob = useCallback((id: string) => {
    const eagerCtrl = eagerControllersRef.current.get(id);
    if (eagerCtrl) {
      eagerCtrl.abort();
      eagerControllersRef.current.delete(id);
    }
    setUploadJobs((prev) => { const j = prev.find((x) => x.id === id); if (j) URL.revokeObjectURL(j.preview); return prev.filter((x) => x.id !== id); });
  }, []);

  const cancelJob = useCallback((id: string) => {
    const eagerCtrl = eagerControllersRef.current.get(id);
    if (eagerCtrl) {
      eagerCtrl.abort();
      eagerControllersRef.current.delete(id);
    }
    const job = uploadJobsRef.current.find((j) => j.id === id);
    if (!job) return;

    const controller = uploadAbortMap.current.get(id);
    if (controller) {
      controller.abort();
      uploadAbortMap.current.delete(id);
    }

    try { URL.revokeObjectURL(job.preview); } catch {}
    uploadJobsRef.current = uploadJobsRef.current.filter((j) => j.id !== id);
    setUploadJobs((prev) => prev.filter((j) => j.id !== id));

    setPendingPosts((prev) =>
      prev
        .map((p) => ({ ...p, jobIds: p.jobIds.filter((jId) => jId !== id) }))
        .filter((p) => p.jobIds.length > 0 || !!p.caption.trim())
    );
  }, []);

  const cancelPendingPost = useCallback((tempId: string) => {
    const pending = pendingPostsRef.current.find((p) => p.tempId === tempId);
    if (!pending) return;

    pending.jobIds.forEach((id) => {
      const controller = uploadAbortMap.current.get(id);
      if (controller) {
        controller.abort();
        uploadAbortMap.current.delete(id);
      }
      const job = uploadJobsRef.current.find((j) => j.id === id);
      if (job) {
        try { URL.revokeObjectURL(job.preview); } catch {}
      }
    });

    const jobSet = new Set(pending.jobIds);
    uploadJobsRef.current = uploadJobsRef.current.filter((j) => !jobSet.has(j.id));
    setUploadJobs((prev) => prev.filter((j) => !jobSet.has(j.id)));
    setPendingPosts((prev) => prev.filter((p) => p.tempId !== tempId));
    committingPostsRef.current.delete(tempId);
    toast.info("Upload cancelled");
  }, []);

  const retryJob = useCallback((id: string) => {
    setUploadJobs((prev) => prev.map((j) => j.id === id
      ? { ...j, status: "queued" as const, error: undefined, progress: 0, compressProgress: 0, retryCount: j.retryCount + 1, startedAt: undefined, lastProgressAt: undefined }
      : j
    ));
  }, []);

  // ── Upload file — XHR with PUT (Supabase storage requires PUT), survives tab switches ──
  // const uploadFile = useCallback(async (job: UploadJob): Promise<string> => {
  //   if (!isOnlineRef.current) { updateJob(job.id, { status: "paused" }); throw new Error("offline"); }
  //   return new Promise((resolve, reject) => {
  //     const bucket = "memory-gallery";
  //     const isVid = job.type === "video";
  //     const ext = job.file.name.split(".").pop() ?? (isVid ? "mp4" : "webp");
  //     const path = `${userRef.current!.id}/memories/${isVid ? "vid-" : ""}${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  //     // Use PUT for Supabase storage (POST also works but PUT is the correct method)
  //     const url = `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/${bucket}/${path}`;
  //     const xhr = new XMLHttpRequest();

  //     // Store XHR reference so cancelJob() can abort it
  //     xhrMap.current.set(job.id, xhr);

  //     xhr.upload.addEventListener("progress", (ev) => {
  //       if (ev.lengthComputable) updateJob(job.id, { progress: Math.round((ev.loaded / ev.total) * 100) });
  //     });
  //     xhr.addEventListener("load", () => {
  //       xhrMap.current.delete(job.id);
  //       if (xhr.status >= 200 && xhr.status < 300) {
  //         resolve(supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl);
  //       } else {
  //         reject(new Error(`Upload failed: ${xhr.status} ${xhr.statusText}`));
  //       }
  //     });
  //     xhr.addEventListener("error", () => {
  //       xhrMap.current.delete(job.id);
  //       updateJob(job.id, { status: "paused" });
  //       reject(new Error("network error"));
  //     });
  //     xhr.addEventListener("abort", () => {
  //       xhrMap.current.delete(job.id);
  //       reject(new Error("Cancelled by user"));
  //     });
  //     // PUT is the correct method for Supabase storage uploads
  //     xhr.open("PUT", url);
  //     supabase.auth.getSession().then(({ data: { session } }) => {
  //       xhr.setRequestHeader("Authorization", `Bearer ${session?.access_token ?? ""}`);
  //       xhr.setRequestHeader("x-upsert", "true"); // upsert=true with PUT allows re-upload same path
  //       xhr.setRequestHeader("Content-Type", job.file.type || "application/octet-stream");
  //       xhr.send(job.file);
  //     });
  //   });
  // }, [updateJob]);



  // ── Submit — Backed by persistent memoriesUploadService ─────────────────────
  const handleSubmit = useCallback(async (caption: string, locationTag: string): Promise<boolean> => {
    const unsubmittedJobs = uploadJobsRef.current.filter((j) => !j.postId);
    const hasJobs = unsubmittedJobs.length > 0;

    if (!hasJobs && !caption.trim()) {
      toast.error("Add a caption or some media");
      return false;
    }

    if (!isOnlineRef.current) {
      toast.error("No internet connection");
      return false;
    }

    // 1. Text-only memory: insert to Supabase directly
    if (!hasJobs) {
      setIsSubmitting(true);
      try {
        const { data: insertedMemory, error } = await supabase
          .from("memories")
          .insert({
            village_id: currentVillage!.id,
            author_id: user!.id,
            caption: caption.trim() || null,
            image_urls: [],
            location_tag: locationTag || null,
          })
          .select("id, caption, image_urls, location_tag, created_at, updated_at, author_id, is_featured, is_hidden, deleted_at, deleted_by")
          .single();

        if (error) throw error;

        qc.setQueryData<Memory[]>(["memories", currentVillage?.id], (old) => {
          const nextMemory: Memory = {
            id: insertedMemory.id,
            caption: insertedMemory.caption,
            image_urls: [],
            location_tag: insertedMemory.location_tag,
            created_at: insertedMemory.created_at,
            updated_at: insertedMemory.updated_at,
            author_id: insertedMemory.author_id,
            is_featured: insertedMemory.is_featured ?? false,
            is_hidden: insertedMemory.is_hidden ?? false,
            deleted_at: insertedMemory.deleted_at ?? null,
            deleted_by: insertedMemory.deleted_by ?? null,
            deleted_by_profile: null,
            profiles: {
              full_name: profile?.full_name ?? "Village Member",
              avatar_url: profile?.avatar_url ?? null,
            },
            like_count: 0,
            comment_count: 0,
            user_liked: false,
            user_reaction: "❤️",
            liked_by: [],
          };
          return [nextMemory, ...(old ?? []).filter((m) => m.id !== nextMemory.id)];
        });
        qc.invalidateQueries({ queryKey: ["memories", currentVillage?.id] });
        toast.success("Memory shared!");
        return true;
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to share memory");
        return false;
      } finally {
        setIsSubmitting(false);
      }
    }

    // 2. With media: hand over to persistent background service (IndexedDB + Cloudinary)
    try {
      await enqueueUpload({
        villageId: currentVillage!.id,
        authorId: user!.id,
        authorName: profile?.full_name ?? "Village Member",
        authorAvatar: profile?.avatar_url ?? null,
        caption: caption.trim(),
        locationTag: locationTag || undefined,
        files: unsubmittedJobs.map((j) => ({
          file: j.file,
          type: j.type,
          preview: j.preview,
          isPreCompressed: j.isPreCompressed,
        })),
        compressEnabled: compressRef.current,
      });

      // Clear local composer jobs (they are now managed globally!)
      setUploadJobs([]);
      uploadJobsRef.current = [];

      toast.info("Uploading in background... Safe to navigate or refresh!");
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Failed to start upload");
      return false;
    }
  }, [currentVillage, user, profile, qc, enqueueUpload]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).rpc("soft_delete_memory", {
        p_memory_id: id,
      });
      if (!error) return { mode: "soft" as const };

      if (isMissingRpc(error, "soft_delete_memory")) {
        const { error: updateError } = await (supabase as any)
          .from("memories")
          .update({
            deleted_at: new Date().toISOString(),
            deleted_by: user!.id,
            is_hidden: true,
            is_featured: false,
          })
          .eq("id", id);

        if (!updateError) return { mode: "soft-fallback" as const };

        if (isMissingSoftDeleteColumns(updateError)) {
          const { error: deleteError } = await (supabase as any)
            .from("memories")
            .delete()
            .eq("id", id);
          if (deleteError) throw deleteError;
          return { mode: "hard" as const };
        }

        throw updateError;
      }

      throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({queryKey: ["memories", currentVillage?.id]});
      toast.success("Memory deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).rpc("restore_memory", {
        p_memory_id: id,
      });
      if (!error) return;

      if (isMissingRpc(error, "restore_memory")) {
        const { error: updateError } = await (supabase as any)
          .from("memories")
          .update({
            deleted_at: null,
            deleted_by: null,
            is_hidden: false,
          })
          .eq("id", id);

        if (!updateError) return;

        if (isMissingSoftDeleteColumns(updateError)) {
          throw new Error("Restore is not available.");
        }

        throw updateError;
      }
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["memories", currentVillage?.id] });
      toast.success("Memory restored");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMediaMutation = useMutation({
    mutationFn: async ({ memoryId, mediaUrl }: { memoryId: string; mediaUrl: string }) => {
      const target = memories.find((memory) => memory.id === memoryId);
      if (!target) throw new Error("Memory not found");

      const nextUrls = (target.image_urls ?? []).filter((url) => url !== mediaUrl);
      if (nextUrls.length === 0 && !target.caption?.trim()) {
        throw new Error("Cannot remove the last media item from a memory without a caption.");
      }

      const { error } = await (supabase as any)
        .from("memories")
        .update({ image_urls: nextUrls })
        .eq("id", memoryId);

      if (error) throw error;
      return { memoryId, mediaUrl, nextUrls };
    },
    onMutate: async ({ memoryId, mediaUrl }) => {
      await qc.cancelQueries({ queryKey: ["memories", currentVillage?.id] });
      const prev = qc.getQueryData<Memory[]>(["memories", currentVillage?.id]);
      qc.setQueryData<Memory[]>(["memories", currentVillage?.id], (old) =>
        (old ?? []).map((memory) =>
          memory.id === memoryId
            ? { ...memory, image_urls: (memory.image_urls ?? []).filter((url) => url !== mediaUrl) }
            : memory
        )
      );
      setLightbox((prevLightbox) => {
        if (!prevLightbox) return prevLightbox;
        const nextItems = prevLightbox.items.filter((item) => item.url !== mediaUrl);
        if (nextItems.length === 0) return null;
        return {
          ...prevLightbox,
          items: nextItems,
          index: Math.min(prevLightbox.index, nextItems.length - 1),
        };
      });
      return { prev };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["memories", currentVillage?.id] });
      toast.success("Media deleted");
    },
    onError: (e: Error, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["memories", currentVillage?.id], ctx.prev);
      toast.error(e.message);
    },
  });

 const permanentDeleteMutation = useMutation({
  mutationFn: async (id: string) => {
    let edgeFnSuccess = false;
    try {
      const { data, error } = await supabase.functions.invoke("memory-delete", {
        body: { memoryId: id },
      });
      if (!error && !data?.error) {
        edgeFnSuccess = true;
      }
    } catch {
      // Edge function failed or is not deployed
    }

    if (!edgeFnSuccess) {
      // Direct database delete fallback (handles 404 edge function gracefully)
      const { error: dbError } = await (supabase as any)
        .from("memories")
        .delete()
        .eq("id", id);
      if (dbError) throw new Error(dbError.message || "Failed to delete memory");
    }
  },
  onSuccess: () => {
    qc.invalidateQueries({ queryKey: ["memories", currentVillage?.id] });
    toast.success("Memory permanently deleted");
  },
  onError: (e: Error) => toast.error(e?.message || "Unable to delete memory. Please try again."),
});

  const requestPostDelete = useCallback((memoryId: string) => {
    setDeleteConfirm({
      title: "Delete memory?",
      description: "Are you sure you want to delete this memory?",
      confirmLabel: "Delete",
      confirmClassName: "bg-red-600 hover:bg-red-700",
      onConfirm: () => deleteMutation.mutate(memoryId),
    });
  }, [deleteMutation]);

  const requestMediaDelete = useCallback((memoryId: string, mediaUrl: string) => {
    setDeleteConfirm({
      title: "Delete media?",
      description: "Are you sure you want to delete this file?",
      confirmLabel: "Delete",
      confirmClassName: "bg-red-600 hover:bg-red-700",
      onConfirm: () => deleteMediaMutation.mutate({ memoryId, mediaUrl }),
    });
  }, [deleteMediaMutation]);

  const requestPermanentDelete = useCallback((memoryId: string) => {
    setDeleteConfirm({
      title: "Delete memory?",
      description: "Are you sure you want to delete this memory?",
      confirmLabel: "Delete",
      confirmClassName: "bg-red-600 hover:bg-red-700",
      onConfirm: () => permanentDeleteMutation.mutate(memoryId),
    });
  }, [permanentDeleteMutation]);

  const reactMutation = useMutation({
    mutationFn: async ({ memoryId, emoji }: { memoryId: string; emoji: string }) => {
      // ── SAFE TOGGLE UPSERT ─────────────────────────────────────────────────
      // Step 1: read current state once with .maybeSingle()
      const { data: existing, error: fetchErr } = await (supabase as any)
        .from("memory_likes")
        .select("id, reaction")
        .eq("memory_id", memoryId)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (fetchErr && fetchErr.code !== "PGRST116") throw fetchErr;

      if (existing) {
        // Already reacted — toggle off if same emoji, otherwise update
        if ((existing.reaction ?? "❤️") === emoji) {
          // UNLIKE: remove the row
          const { error } = await (supabase as any)
            .from("memory_likes").delete().eq("id", existing.id);
          if (error) throw error;
        } else {
          // CHANGE REACTION: update in place
          const { error } = await (supabase as any)
            .from("memory_likes").update({ reaction: emoji }).eq("id", existing.id);
          if (error) {
            // reaction column may not exist yet — just delete + re-insert without it
            if (error.message?.includes("reaction") || error.code === "PGRST204") {
              await (supabase as any).from("memory_likes").delete().eq("id", existing.id);
              await (supabase as any).from("memory_likes")
                .insert({ memory_id: memoryId, user_id: user!.id });
            } else throw error;
          }
        }
      } else {
        // No existing row — UPSERT to handle any remaining race conditions
        // onConflict with the unique constraint guarantees at-most-one row
        const { error } = await (supabase as any)
          .from("memory_likes")
          .upsert(
            { memory_id: memoryId, user_id: user!.id, reaction: emoji },
            { onConflict: "memory_id,user_id", ignoreDuplicates: false }
          );
        if (error) {
          if (error.message?.includes("reaction") || error.code === "PGRST204") {
            // reaction column missing — insert without it (will ignore duplicate)
            const { error: e2 } = await (supabase as any)
              .from("memory_likes")
              .insert({ memory_id: memoryId, user_id: user!.id });
            if (e2 && e2.code !== "23505") throw e2;
          } else throw error;
        }
      }
    },
    // Optimistic update: immediately reflect the new like state in UI
    onMutate: async ({ memoryId, emoji }) => {
      await qc.cancelQueries({ queryKey: ["memories", currentVillage?.id] });
      const prev = qc.getQueryData<Memory[]>(["memories", currentVillage?.id]);
      qc.setQueryData<Memory[]>(["memories", currentVillage?.id], (old) =>
        (old ?? []).map((m) => {
          if (m.id !== memoryId) return m;
          const alreadyLiked = m.user_liked;
          const sameEmoji = (m.user_reaction ?? "❤️") === emoji;
          if (alreadyLiked && sameEmoji) {
            // Toggle off
            return { ...m, user_liked: false, like_count: Math.max(0, m.like_count - 1) };
          } else if (alreadyLiked) {
            // Change emoji
            return { ...m, user_reaction: emoji };
          } else {
            // New like
            return { ...m, user_liked: true, user_reaction: emoji, like_count: m.like_count + 1 };
          }
        })
      );
      return { prev };
    },
    onError: (e: Error, _, ctx) => {
      if (ctx?.prev) qc.setQueryData(["memories", currentVillage?.id], ctx.prev);
      toast.error(e.message);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["memories", currentVillage?.id] }),
  });

  const featureMutation = useMutation({
    mutationFn: async ({ id, featured }: { id: string; featured: boolean }) => {
      const { data: roleRow } = await (supabase as any).from("user_roles").select("role")
        .eq("user_id", user!.id).in("role", ["admin","super_admin","moderator"]).maybeSingle();
      const mem = memories.find((m) => m.id === id);
      if (!roleRow && mem?.author_id !== user?.id) throw new Error("Permission denied — need admin role");
      const { data, error } = await (supabase as any).from("memories").update({ is_featured: featured }).eq("id", id).select("id");
      if (error) throw new Error(`Supabase error: ${error.message}. Run STEP 1 SQL from file header.`);
      if (!data?.length) throw new Error("RLS blocked update. Run STEP 1 SQL from file header.");
    },
    onSuccess: (_, { featured }) => { qc.invalidateQueries({ queryKey: ["memories"] }); toast.success(featured ? "⭐ Featured!" : "Feature removed"); },
    onError: (e: Error) => toast.error(e.message, { duration: 8000 }),
  });

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 via-orange-50/70 to-rose-50/50 dark:from-gray-950 dark:via-gray-900 dark:to-gray-950">
      <div className="h-1 bg-gradient-to-r from-orange-400 via-rose-400 to-amber-400" />

      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-4 sm:py-6 space-y-4">

        {/* HEADER */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-orange-400 to-rose-500 flex items-center justify-center shadow-lg shadow-orange-200/60 dark:shadow-orange-900/30 flex-shrink-0">
              <BookHeart size={20} className="text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-gray-50 leading-tight truncate" style={{ fontFamily: "'Georgia', serif", letterSpacing: "-0.02em" }}>
                {t('villageMemories')}
              </h1>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5 truncate">{t('shareMoments')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <div className="flex gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl px-2 py-1.5 shadow-sm">
                <ImageIcon size={10} className="text-orange-400" />
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300">{totalPhotos}</span>
              </div>
              <div className="flex items-center gap-1 bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 rounded-xl px-2 py-1.5 shadow-sm">
                <VideoIcon size={10} className="text-blue-400" />
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300">{totalVideos}</span>
              </div>
              {!isOnline && (
                <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-800 rounded-xl px-2 py-1.5">
                  <WifiOff size={10} className="text-amber-500" />
                </div>
              )}
            </div>
            {isSuperAdmin && (
              <div className="flex items-center gap-1 rounded-2xl border border-red-100 bg-white p-1 shadow-sm dark:border-red-950/40 dark:bg-gray-800">
                <button
                  onClick={() => setSuperAdminView("feed")}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${superAdminView === "feed" ? "bg-orange-500 text-white" : "text-gray-500 hover:text-orange-500"}`}
                >
                  Live Feed
                </button>
                <button
                  onClick={() => setSuperAdminView("deleted")}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${superAdminView === "deleted" ? "bg-red-500 text-white" : "text-gray-500 hover:text-red-500"}`}
                >
                  Deleted
                  <span className="ml-1 rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">{deletedMemories.length}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* CREATE POST — collapsible */}
        <CreatePostPanel
          profile={profile}
          user={user}
          compressEnabled={compressEnabled}
          setCompressEnabled={setCompressEnabled}
          uploadJobs={uploadJobs}
          setUploadJobs={setUploadJobs}
          isOnline={isOnline}
          onSubmit={handleSubmit}
          isSubmitting={isSubmitting}
          fileInputRef={fileInputRef}
          openComposerSignal={openComposerSignal}
          onCancelUpload={cancelJob}
          onRetryUpload={retryJob}
        />
        <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple hidden onChange={handleFileSelect} />


        {(!isSuperAdmin || superAdminView === "feed") && (
        <>
        {/* SEARCH & FILTERS */}
        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input type="text" placeholder={t('searchMemories')} value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl pl-9 pr-8 py-2.5 text-sm text-gray-700 dark:text-gray-200 placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-orange-200 dark:focus:ring-orange-800 shadow-sm" />
              {searchQuery && <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"><X size={13} /></button>}
            </div>
            <button onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all shadow-sm ${activeFiltersCount > 0 || showFilters ? "bg-orange-500 text-white border-orange-500" : "bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-orange-200 hover:text-orange-500"}`}>
              <SlidersHorizontal size={14} />
              {activeFiltersCount > 0 && <span className="w-4 h-4 rounded-full bg-white text-orange-600 text-[10px] font-bold flex items-center justify-center">{activeFiltersCount}</span>}
            </button>
          </div>

          {showFilters && (
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-3.5 space-y-3">
              <div>
                <p className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2">Content Type</p>
                <div className="flex flex-wrap gap-1.5">
                  {([{ v:"all",l:t('all'),e:"🏘️" },{ v:"photos",l:t('photos'),e:"📷" },{ v:"videos",l:t('videos'),e:"🎥" },{ v:"featured",l:t('featured'),e:"⭐" }] as const).map(({ v, l, e }) => (
                    <button key={v} onClick={() => setMediaFilter(v)}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${mediaFilter === v ? "bg-orange-500 text-white" : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-orange-50 dark:hover:bg-orange-950/30 hover:text-orange-600"}`}>
                      {e} {l}
                    </button>
                  ))}
                </div>
              </div>
              {availableYears.length > 1 && (
                <div>
                  <p className="text-[11px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2">Year</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => setYearFilter("all")} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${yearFilter === "all" ? "bg-orange-500 text-white" : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-orange-50 hover:text-orange-600"}`}>{t('allYears')}</button>
                    {availableYears.map((y) => <button key={y} onClick={() => setYearFilter(y)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${yearFilter === y ? "bg-orange-500 text-white" : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-orange-50 hover:text-orange-600"}`}>{y}</button>)}
                  </div>
                </div>
              )}
              {activeFiltersCount > 0 && <button onClick={() => { setSearchQuery(""); setMediaFilter("all"); setYearFilter("all"); }} className="text-xs text-red-400 hover:text-red-500 flex items-center gap-1"><X size={11} /> {t('clearFilters')}</button>}
            </div>
          )}

          {(searchQuery || mediaFilter !== "all" || yearFilter !== "all") && (
            <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 px-1">
              <Filter size={11} /> Showing <strong>{filteredMemories.length}</strong> of <strong>{activeMemories.length}</strong>
            </div>
          )}
        </div>

        {/* FEED — with pinch zoom + grid size controls */}
        {/* Grid size controls */}
        <div className="flex items-center justify-between px-1">
          <span className="text-xs text-gray-400 dark:text-gray-500">
            {filteredMemories.length} {filteredMemories.length === 1 ? "memory" : "memories"}
          </span>
          <div className="flex items-center gap-1 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 p-0.5 shadow-sm">
            {([1,2,3] as const).map((n) => (
              <button key={n} onClick={() => setGridCols(n)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${gridCols === n ? "bg-orange-500 text-white shadow-sm" : "text-gray-400 dark:text-gray-500 hover:text-gray-600"}`}>
                {n === 1 ? "▬" : n === 2 ? "▥" : "⊞"}
              </button>
            ))}
          </div>
        </div>
        {/* Persistent Pending Uploads & Multi-Video Upload Manager */}
        {pendingUploads.length > 0 && (
          <div className="space-y-4 mb-4">
            {pendingUploads.map((upload) => (
              <div key={upload.id} className="space-y-3">
                <MultiVideoUploadManager
                  upload={upload}
                  onCancelUpload={(uid) => cancelUpload(uid)}
                  onCancelFile={(uid, fid) => cancelFileItem(uid, fid)}
                  onPauseFile={(uid, fid) => pauseFile(uid, fid)}
                  onResumeFile={(uid, fid) => resumeFile(uid, fid)}
                  onRetryFile={(uid, fid) => retryFile(uid, fid)}
                  onPauseAll={(uid) => pauseAll(uid)}
                  onResumeAll={(uid) => resumeAll(uid)}
                  onRetryFailed={(uid) => retryFailed(uid)}
                  onPlayVideo={(v) => setPreviewVideo(v)}
                />
              </div>
            ))}
          </div>
        )}

        {/* FEED */}
        {isLoading ? (
          <div className="space-y-4">{[1,2,3].map((i) => <div key={i} className="bg-white dark:bg-gray-800 rounded-2xl h-64 animate-pulse border border-gray-100 dark:border-gray-700" style={{ animationDelay: `${i * 0.12}s` }} />)}</div>
        ) : filteredMemories.length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-10 text-center border border-gray-100 dark:border-gray-700">
            <div className="w-14 h-14 rounded-full bg-orange-50 dark:bg-orange-950/30 flex items-center justify-center mx-auto mb-3">
              {activeFiltersCount > 0 ? <Search size={24} className="text-orange-300" /> : <Camera size={24} className="text-orange-300" />}
            </div>
            <p className="text-gray-500 dark:text-gray-400 text-sm font-semibold">{activeFiltersCount > 0 ? "No memories match" : "No memories yet"}</p>
            <p className="text-gray-400 dark:text-gray-500 text-xs mt-1">{activeFiltersCount > 0 ? "Try different filters" : "Be the first! · ఇంకా జ్ఞాపకాలు లేవు"}</p>
          </div>
        ) : (
          <div className="space-y-5"
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchStartDist.current = Math.sqrt(dx*dx + dy*dy);
                pinchStartCols.current = gridCols;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchStartDist.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.sqrt(dx*dx + dy*dy);
                const ratio = dist / pinchStartDist.current;
                if (ratio > 1.3 && pinchStartCols.current > 1) {
                  setGridCols((v) => Math.max(1, v - 1) as 1|2|3);
                  pinchStartDist.current = null;
                } else if (ratio < 0.7 && pinchStartCols.current < 3) {
                  setGridCols((v) => Math.min(3, v + 1) as 1|2|3);
                  pinchStartDist.current = null;
                }
              }
            }}
            onTouchEnd={() => { pinchStartDist.current = null; }}
          >
            {grouped.map(([year, mems]) => (
              <div key={year}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-orange-200 dark:via-orange-800/40 to-transparent" />
                  <div className="flex items-center gap-1.5 bg-white dark:bg-gray-800 border border-orange-100 dark:border-gray-700 rounded-full px-3 py-1 shadow-sm">
                    <span className="text-xs font-extrabold text-orange-500 tracking-widest">{year}</span>
                    <span className="text-[10px] text-gray-400 dark:text-gray-500">· {mems.length}</span>
                  </div>
                  <div className="h-px flex-1 bg-gradient-to-r from-transparent via-orange-200 dark:via-orange-800/40 to-transparent" />
                </div>
                <div className={gridCols === 1 ? "space-y-4" : `grid gap-2 ${gridCols === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                  {mems.map((memory) => (
                    <MemoryCard key={memory.id} memory={memory} currentUserId={user?.id} isAdmin={isAdmin} isSuperAdmin={isSuperAdmin} canDeleteAsAdmin={canDeleteAsAdmin}
                      gridCols={gridCols}
                      onDelete={requestPostDelete}
                      onDeleteMedia={requestMediaDelete}
                      onReact={(id, emoji) => reactMutation.mutate({ memoryId: id, emoji })}
                      onFeature={(id, featured) => featureMutation.mutate({ id, featured })}
                      onOpenLightbox={(items, idx) => setLightbox({
                        items,
                        index: idx,
                        canDeleteCurrent: (memory.author_id === user?.id || canDeleteAsAdmin || isSuperAdmin) && ((memory.image_urls?.length ?? 0) > 1 || !!memory.caption?.trim()),
                        onDeleteCurrent: (mediaUrl) => requestMediaDelete(memory.id, mediaUrl),
                      })} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        </>
        )}

        {isSuperAdmin && superAdminView === "deleted" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-2xl border border-red-100 bg-white/90 px-4 py-3 shadow-sm dark:border-red-950/40 dark:bg-gray-800">
              <div>
                <p className="text-sm font-bold text-gray-900 dark:text-gray-100">Deleted Memories</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Restore or permanently remove deleted memories from here.
                </p>
              </div>
              <div className="rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-600 dark:bg-red-950/30 dark:text-red-300">
                {deletedMemories.length}
              </div>
            </div>

            {deletedMemories.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-red-100 bg-white p-6 text-center dark:border-red-950/40 dark:bg-gray-800">
                <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">No deleted memories right now</p>
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">When someone deletes a memory, it will appear here for review.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {deletedMemories.map((memory) => (
                  <DeletedMemoryCard
                    key={memory.id}
                    memory={memory}
                    onRestore={(id) => {
                      if (restoreMutation.isPending) return;
                      restoreMutation.mutate(id);
                    }}
                    onPermanentDelete={(id) => {
                      requestPermanentDelete(id);
                    }}
                    onOpenLightbox={(items, index) => {
                      setLightbox({ items, index });
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create New Memory — scroll to top where CreatePostPanel is */}
      {!isLoading && filteredMemories.length > 0 && (
        <div className="flex justify-center pt-2 pb-4">
          <button
            onClick={openCreateComposer}
            className="flex items-center gap-2 bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white text-sm font-bold px-5 py-2.5 rounded-2xl shadow-lg shadow-orange-200/50 active:scale-95 transition-all"
          >
            <PlusCircle size={16} /> ＋ Create New Memory
          </button>
        </div>
      )}

      <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => { if (!open) setDeleteConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteConfirm?.title ?? "Confirm delete"}</AlertDialogTitle>
            <AlertDialogDescription>{deleteConfirm?.description ?? "This action cannot be undone."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteConfirm(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={deleteConfirm?.confirmClassName}
              onClick={() => {
                if (!deleteConfirm) return;
                deleteConfirm.onConfirm();
                setDeleteConfirm(null);
              }}
            >
              {deleteConfirm?.confirmLabel ?? "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {lightbox && <MediaLightbox items={lightbox.items} initialIndex={lightbox.index} onClose={() => setLightbox(null)} canDeleteCurrent={lightbox.canDeleteCurrent} onDeleteCurrent={lightbox.onDeleteCurrent} />}

      {previewVideo && (
        <InFlightVideoPlayerModal
          video={previewVideo}
          onClose={() => setPreviewVideo(null)}
        />
      )}



      {/* Floating scroll-to-top button */}
      <button
        onClick={openCreateComposer}
        title="Back to top"
        className="fixed bottom-6 right-4 sm:right-6 z-[140] w-12 h-12 rounded-full bg-gradient-to-br from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white shadow-xl shadow-orange-300/40 flex items-center justify-center active:scale-90 transition-all"
      >
        <ArrowDown size={20} className="rotate-180" />
      </button>
    </div>
  );
}

