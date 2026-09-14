import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from '@/contexts/LanguageContext';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  ArrowLeft,
  Download,
  Eye,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  Cloud,
  Check,
} from 'lucide-react';
import { supabase } from '@/services/supabaseService';
import {
  cacheDocument,
  createFileAccessUrl,
  getCachedDocument,
  getCachedDocumentIds,
  removeCachedDocument,
} from '@/services/documentCacheService';
import { PdfViewerModal } from '@/components/PdfViewerModal';
import { uploadFile } from '@/services/storageService';
import { useAuth } from '@/contexts/AuthContext';
import { useVillage } from '@/contexts/VillageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { downloadFile } from '@/lib/download';

const DOCUMENT_BUCKET = 'documents';
const MAX_FILE_SIZE = 75 * 1024 * 1024;
const ACCEPTED_DOCUMENT_TYPES = [
  'image/*',
  'video/*',
  'application/pdf',
  '.pdf',
  '.xls',
  '.xlsx',
  '.csv',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.txt',
].join(',');

interface DocumentFolder {
  id: string;
  village_id: string;
  parent_id: string | null;
  name: string;
  created_by: string;
  created_at: string;
}

interface VillageDocument {
  id: string;
  village_id: string;
  folder_id: string | null;
  uploaded_by: string;
  title: string;
  file_name: string;
  file_path: string;
  file_url: string | null;
  storage_provider: 'supabase' | 'cloudinary';
  file_type: string | null;
  file_size: number;
  created_at: string;
  profiles?: { full_name: string; avatar_url: string | null } | null;
}

type PreviewState = {
  document: VillageDocument;
  url: string;
  kind: 'image' | 'video' | 'pdf' | 'other';
} | null;

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function sanitizePathPart(value: string) {
  return value
    .replace(/[\\/:*?"<>|#%{}^~[\]`]/g, '_')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

function getFileKind(doc: VillageDocument): 'image' | 'video' | 'pdf' | 'spreadsheet' | 'other' {
  const type = (doc.file_type ?? '').toLowerCase();
  const name = doc.file_name.toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (
    type.includes('spreadsheet') ||
    type.includes('excel') ||
    name.endsWith('.xls') ||
    name.endsWith('.xlsx') ||
    name.endsWith('.csv')
  ) {
    return 'spreadsheet';
  }
  return 'other';
}

function DocumentIcon({ doc }: { doc: VillageDocument }) {
  const kind = getFileKind(doc);
  if (kind === 'image') return <FileImage size={22} className="text-emerald-600" />;
  if (kind === 'pdf') return <FileText size={22} className="text-red-600" />;
  if (kind === 'spreadsheet') return <FileSpreadsheet size={22} className="text-green-700" />;
  return <File size={22} className="text-muted-foreground" />;
}

const DocumentsPage: React.FC = () => {
  const { user, role } = useAuth();
  const { t } = useTranslation();
  const { currentVillage } = useVillage();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<PreviewState>(null);
  const [pdfModal, setPdfModal] = useState<{ url: string; doc: VillageDocument } | null>(null);

  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [cachingIds, setCachingIds] = useState<Set<string>>(new Set());

  React.useEffect(() => {
    async function loadCachedIds() {
      try {
        const ids = await getCachedDocumentIds();
        setCachedIds(new Set(ids));
      } catch (e) {
        console.warn('Failed to load cached document IDs:', e);
      }
    }
    void loadCachedIds();
  }, []);

  const handleCacheDocument = async (doc: VillageDocument) => {
    if (cachingIds.has(doc.id)) return;
    setCachingIds((prev) => {
      const next = new Set(prev);
      next.add(doc.id);
      return next;
    });

    try {
      const url = await createFileAccessUrl(doc);
      const res = await fetch(url);
      if (!res.ok) throw new Error('Network response was not OK');
      const blob = await res.blob();
      await cacheDocument(doc.id, doc.file_name, blob, doc.file_type || blob.type);
      setCachedIds((prev) => {
        const next = new Set(prev);
        next.add(doc.id);
        return next;
      });
      toast.success(`${doc.file_name} is now cached and available offline!`);
    } catch (e) {
      console.error('Pre-caching document failed:', e);
      toast.error(`Failed to cache ${doc.file_name}`);
    } finally {
      setCachingIds((prev) => {
        const next = new Set(prev);
        next.delete(doc.id);
        return next;
      });
    }
  };

  const canManageDocuments = role === 'admin' || role === 'super_admin' || role === 'moderator';
  const canDeleteDocuments = role === 'admin' || role === 'super_admin';

  const { data: folders = [], isLoading: loadingFolders } = useQuery({
    queryKey: ['document-folders', currentVillage?.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('village_document_folders')
        .select('*')
        .eq('village_id', currentVillage!.id)
        .order('name', { ascending: true });
      if (error) throw error;
      return (data ?? []) as DocumentFolder[];
    },
    enabled: !!currentVillage?.id && !!user?.id,
  });

  const { data: documents = [], isLoading: loadingDocuments } = useQuery({
    queryKey: ['documents', currentVillage?.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('village_documents')
        .select('*, profiles!village_documents_uploaded_by_fkey(full_name, avatar_url)')
        .eq('village_id', currentVillage!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as VillageDocument[];
    },
    enabled: !!currentVillage?.id && !!user?.id,
  });

  const currentFolder = folders.find((folder) => folder.id === currentFolderId) ?? null;
  const breadcrumbs = useMemo(() => {
    const trail: DocumentFolder[] = [];
    let cursor = currentFolder;
    while (cursor) {
      trail.unshift(cursor);
      cursor = folders.find((folder) => folder.id === cursor?.parent_id) ?? null;
    }
    return trail;
  }, [currentFolder, folders]);

  const visibleFolders = folders.filter((folder) => folder.parent_id === currentFolderId);
  const visibleDocuments = documents.filter((doc) => doc.folder_id === currentFolderId);
  const normalizedSearch = search.trim().toLowerCase();
  const filteredFolders = normalizedSearch
    ? folders.filter((folder) => folder.name.toLowerCase().includes(normalizedSearch))
    : visibleFolders;
  const filteredDocuments = normalizedSearch
    ? documents.filter((doc) =>
        [doc.title, doc.file_name, doc.profiles?.full_name ?? ''].some((value) =>
          value.toLowerCase().includes(normalizedSearch),
        ),
      )
    : visibleDocuments;

  const refreshDocuments = () => {
    queryClient.invalidateQueries({ queryKey: ['document-folders', currentVillage?.id] });
    queryClient.invalidateQueries({ queryKey: ['documents', currentVillage?.id] });
  };

  const createFolder = useMutation({
    mutationFn: async () => {
      if (!currentVillage || !user) throw new Error('No village selected');
      if (!canManageDocuments) throw new Error('Only admins and moderators can add folders');
      const name = newFolderName.trim();
      if (!name) throw new Error('Enter a folder name');
      const { error } = await (supabase as any).from('village_document_folders').insert({
        village_id: currentVillage.id,
        parent_id: currentFolderId,
        name,
        created_by: user.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNewFolderName('');
      refreshDocuments();
      toast.success('Folder created');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const uploadFiles = async (files: File[]) => {
    if (!currentVillage || !user) throw new Error('No village selected');
    if (!canManageDocuments) throw new Error('Only admins and moderators can upload documents');
    if (!files.length) return;

    const oversized = files.find((file) => file.size > MAX_FILE_SIZE);
    if (oversized) {
      throw new Error(`${oversized.name} is larger than 75 MB`);
    }

    setUploading(true);
    try {
      for (const file of files) {
        const cleanName = sanitizePathPart(file.name) || `document-${Date.now()}`;
        const path = `${currentVillage.id}/${currentFolderId ?? 'root'}/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}-${cleanName}`;

        let storageProvider: 'supabase' | 'cloudinary' = 'supabase';
        let filePath = path;
        let fileUrl: string | null = null;

        try {
          const { error: uploadError } = await supabase.storage
            .from(DOCUMENT_BUCKET)
            .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
          if (uploadError) throw uploadError;
        } catch (error) {
          fileUrl = await uploadFile(file, () => {});
          storageProvider = 'cloudinary';
          filePath = fileUrl;
        }

        const { error: insertError } = await (supabase as any).from('village_documents').insert({
          village_id: currentVillage.id,
          folder_id: currentFolderId,
          uploaded_by: user.id,
          title: file.name.replace(/\.[^.]+$/, ''),
          file_name: file.name,
          file_path: filePath,
          file_url: fileUrl,
          storage_provider: storageProvider,
          file_type: file.type || null,
          file_size: file.size,
        });
        if (insertError) {
          if (storageProvider === 'supabase') {
            await supabase.storage.from(DOCUMENT_BUCKET).remove([filePath]);
          }
          throw insertError;
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!files.length) return;
    try {
      await uploadFiles(files);
      refreshDocuments();
      toast.success(`${files.length} file${files.length === 1 ? '' : 's'} uploaded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed');
    }
  };

  const createFileAccessUrl = async (doc: VillageDocument) => {
    if (doc.storage_provider === 'cloudinary') {
      if (!doc.file_url) throw new Error('File URL is missing');
      return doc.file_url;
    }
    const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(doc.file_path, 60 * 60);
    if (error) throw error;
    return data.signedUrl;
  };

  const handleView = async (doc: VillageDocument) => {
    try {
      let url: string;
      const cachedBlob = await getCachedDocument(doc.id);
      if (cachedBlob) {
        url = URL.createObjectURL(cachedBlob);
      } else {
        url = await createFileAccessUrl(doc);
        if (navigator.onLine) {
          try {
            const res = await fetch(url);
            if (res.ok) {
              const blob = await res.blob();
              await cacheDocument(doc.id, doc.file_name, blob, doc.file_type || blob.type);
              setCachedIds((prev) => {
                const next = new Set(prev);
                next.add(doc.id);
                return next;
              });
            }
          } catch (e) {
            console.warn('Background caching failed:', e);
          }
        }
      }

      const kind = getFileKind(doc);
      if (kind === 'pdf') {
        setPdfModal({ url, doc });
        return;
      }
      if (kind === 'spreadsheet' || kind === 'other') {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      setPreview({ document: doc, url, kind });
    } catch (error) {
      if (!navigator.onLine) {
        toast.error('This file is not cached and you are currently offline.');
      } else {
        toast.error(error instanceof Error ? error.message : 'Could not open file');
      }
    }
  };

  const handleDownload = async (doc: VillageDocument) => {
    try {
      let url: string;
      const cachedBlob = await getCachedDocument(doc.id);
      if (cachedBlob) {
        url = URL.createObjectURL(cachedBlob);
      } else {
        url = await createFileAccessUrl(doc);
        if (navigator.onLine) {
          try {
            const res = await fetch(url);
            if (res.ok) {
              const blob = await res.blob();
              await cacheDocument(doc.id, doc.file_name, blob, doc.file_type || blob.type);
              setCachedIds((prev) => {
                const next = new Set(prev);
                next.add(doc.id);
                return next;
              });
            }
          } catch (e) {
            console.warn('Background caching failed:', e);
          }
        }
      }

      await downloadFile(url, doc.file_name, {
        folder: `${currentVillage?.name ?? 'Village'}/Documents`,
      });
    } catch (error) {
      if (!navigator.onLine) {
        toast.error('This file is not cached and you are currently offline.');
      } else {
        toast.error(error instanceof Error ? error.message : 'Download failed');
      }
    }
  };

  const deleteDocument = useMutation({
    mutationFn: async (doc: VillageDocument) => {
      if (!canDeleteDocuments) throw new Error('Only admins can delete documents permanently');
      if (doc.storage_provider === 'supabase') {
        const { error: storageError } = await supabase.storage.from(DOCUMENT_BUCKET).remove([doc.file_path]);
        if (storageError) throw storageError;
      }
      const { error } = await (supabase as any).from('village_documents').delete().eq('id', doc.id);
      if (error) throw error;

      try {
        await removeCachedDocument(doc.id);
        setCachedIds((prev) => {
          const next = new Set(prev);
          next.delete(doc.id);
          return next;
        });
      } catch (e) {
        console.warn('Failed to remove from local cache:', e);
      }

      return doc.storage_provider;
    },
    onSuccess: () => {
      refreshDocuments();
      toast.success('Document permanently deleted');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteFolder = useMutation({
    mutationFn: async (folder: DocumentFolder) => {
      if (!canDeleteDocuments) throw new Error('Only admins can delete folders');
      const hasChildren =
        folders.some((item) => item.parent_id === folder.id) || documents.some((item) => item.folder_id === folder.id);
      if (hasChildren) throw new Error('Empty the folder before deleting it');
      const { error } = await (supabase as any).from('village_document_folders').delete().eq('id', folder.id);
      if (error) throw error;
    },
    onSuccess: () => {
      refreshDocuments();
      toast.success('Folder deleted');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const openParentFolder = () => {
    setCurrentFolderId(currentFolder?.parent_id ?? null);
  };

  const isLoading = loadingFolders || loadingDocuments;

  return (
    <div className="p-4 lg:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <Folder size={24} />
            <h1 className="text-2xl font-bold text-foreground">{t('documentsTitle')}</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {t('documentsSub')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_DOCUMENT_TYPES}
            className="hidden"
            onChange={handleFileSelect}
          />
          {canManageDocuments && (
            <Button onClick={() => fileInputRef.current?.click()} disabled={uploading || !currentVillage}>
              {uploading ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
              {t('upload')}
            </Button>
          )}
        </div>
      </div>

      <div className="vcp-card p-4 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          {canManageDocuments && (
            <div className="flex-1">
              <Label htmlFor="folder-name">{t('newFolder')}</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  id="folder-name"
                  value={newFolderName}
                  onChange={(event) => setNewFolderName(event.target.value)}
                  onKeyDown={(event) => event.key === 'Enter' && !createFolder.isPending && createFolder.mutate()}
                  placeholder={currentFolder ? `${t('createInside')} ${currentFolder.name}` : t('createInDocuments')}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => createFolder.mutate()}
                  disabled={createFolder.isPending || !newFolderName.trim()}
                >
                  {createFolder.isPending ? <Loader2 size={16} className="animate-spin" /> : <FolderPlus size={16} />}
                  {t('add')}
                </Button>
              </div>
            </div>
          )}
          <div className="relative w-full lg:w-80">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('searchDocumentsPlaceholder')}
              className="pl-9"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            className={cn('font-medium', currentFolderId ? 'text-muted-foreground hover:text-primary' : 'text-primary')}
            onClick={() => setCurrentFolderId(null)}
          >
            Documents
          </button>
          {breadcrumbs.map((folder) => (
            <React.Fragment key={folder.id}>
              <span className="text-muted-foreground">/</span>
              <button
                className={cn(
                  'font-medium',
                  folder.id === currentFolderId ? 'text-primary' : 'text-muted-foreground hover:text-primary',
                )}
                onClick={() => setCurrentFolderId(folder.id)}
              >
                {folder.name}
              </button>
            </React.Fragment>
          ))}
          {currentFolder && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={openParentFolder}>
              <ArrowLeft size={15} />
              Back
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="vcp-card p-10 flex justify-center">
          <Loader2 className="animate-spin text-primary" size={28} />
        </div>
      ) : filteredFolders.length === 0 && filteredDocuments.length === 0 ? (
        <div className="vcp-card p-10 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Folder size={28} />
          </div>
          <h3 className="font-semibold text-foreground">{t('noDocumentsHere')}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {canManageDocuments
              ? t('noDocumentsSubAdmin')
              : t('noDocumentsSubUser')}
          </p>
          {canManageDocuments && (
            <Button className="mt-4" onClick={() => fileInputRef.current?.click()}>
              <Plus size={16} />
              {t('upload')} Files
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredFolders.map((folder) => (
            <div key={folder.id} className="vcp-card p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  onClick={() => setCurrentFolderId(folder.id)}
                >
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    <Folder size={23} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-foreground">{folder.name}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {folders.filter((item) => item.parent_id === folder.id).length} {t('folders')},{' '}
                      {documents.filter((item) => item.folder_id === folder.id).length} {t('files')}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {format(new Date(folder.created_at), 'dd MMM yyyy')}
                    </span>
                  </span>
                </button>
                {canDeleteDocuments && (
                  <button
                    type="button"
                    className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => deleteFolder.mutate(folder)}
                    title={t('delete')}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}

          {filteredDocuments.map((doc) => (
            <div key={doc.id} className="vcp-card p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-muted">
                  <DocumentIcon doc={doc} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-semibold text-foreground" title={doc.title}>{doc.title}</p>
                    {cachedIds.has(doc.id) ? (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded-full flex-shrink-0 border border-emerald-200/30" title="Available offline on this device">
                        <Check size={10} /> Saved
                      </span>
                    ) : cachingIds.has(doc.id) ? (
                      <span className="flex items-center gap-0.5 text-[9px] font-bold text-primary animate-pulse flex-shrink-0">
                        <Loader2 size={10} className="animate-spin" /> Saving...
                      </span>
                    ) : (
                      <button
                        onClick={() => handleCacheDocument(doc)}
                        className="text-muted-foreground hover:text-primary transition-colors p-0.5 rounded hover:bg-muted/80 flex-shrink-0"
                        title="Download to local cache for offline reading"
                      >
                        <Cloud size={13} />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-muted-foreground" title={doc.file_name}>{doc.file_name}</p>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{formatBytes(doc.file_size)}</span>
                    <span>{format(new Date(doc.created_at), 'dd MMM yyyy')}</span>
                    {doc.profiles?.full_name && <span>{t('reportedBy')} {doc.profiles.full_name}</span>}
                  </div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" onClick={() => handleView(doc)}>
                  <Eye size={15} />
                  {t('view')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleDownload(doc)}>
                  <Download size={15} />
                  {t('download')}
                </Button>
              </div>
              {canDeleteDocuments && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-2 w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => deleteDocument.mutate(doc)}
                  disabled={deleteDocument.isPending}
                >
                  <Trash2 size={15} />
                  {t('delete')}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="max-w-5xl p-0 overflow-hidden">
          {preview && (
            <>
              <DialogHeader className="border-b px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <DialogTitle className="truncate text-base">{preview.document.file_name}</DialogTitle>
                  <Button variant="ghost" size="icon" onClick={() => setPreview(null)}>
                    <X size={18} />
                  </Button>
                </div>
              </DialogHeader>
              <div className="h-[75vh] bg-muted/40">
                {preview.kind === 'image' ? (
                  <img src={preview.url} alt={preview.document.file_name} className="h-full w-full object-contain" />
                ) : preview.kind === 'video' ? (
                  <video src={preview.url} controls className="h-full w-full bg-black object-contain" />
                ) : (
                  <iframe title={preview.document.file_name} src={preview.url} className="h-full w-full border-0" />
                )}
              </div>
              <div className="flex justify-end gap-2 border-t p-3">
                <Button variant="outline" onClick={() => handleDownload(preview.document)}>
                  <Download size={16} />
                  {t('download')}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <PdfViewerModal
        isOpen={!!pdfModal}
        url={pdfModal?.url ?? null}
        fileName={pdfModal?.doc.file_name ?? 'Document.pdf'}
        fileSize={pdfModal?.doc.file_size}
        onClose={() => setPdfModal(null)}
        onDownload={() => pdfModal && handleDownload(pdfModal.doc)}
      />
    </div>
  );
};

export default DocumentsPage;
