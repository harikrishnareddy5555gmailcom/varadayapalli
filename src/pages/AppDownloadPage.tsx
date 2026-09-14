import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, Smartphone } from 'lucide-react';
import { supabase } from '@/services/supabaseService';
import { APP_RELEASE_FILENAME } from '@/lib/download';
import { PUBLIC_SITE_URL } from '@/lib/shareLinks';

type AppRelease = {
  name: string | null;
  app_download_url: string | null;
  app_version: string | null;
  app_release_notes: string | null;
  app_released_at: string | null;
};

const AppDownloadPage: React.FC = () => {
  const { data: release, isLoading, error } = useQuery<AppRelease | null>({
    queryKey: ['public-app-download'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('villages')
        .select('name, app_download_url, app_version, app_release_notes, app_released_at')
        .eq('is_active', true)
        .not('app_download_url', 'is', null)
        .order('app_released_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return data ?? null;
    },
  });

  const downloadUrl = release?.app_download_url;

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground">
      <section className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-md flex-col justify-center">
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Smartphone size={22} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold leading-tight">Varadayapalli Village App</h1>
              <p className="truncate text-xs text-muted-foreground">{PUBLIC_SITE_URL}</p>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" />
              Checking latest app...
            </div>
          ) : error ? (
            <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              Could not load the latest APK. Please try again.
            </div>
          ) : downloadUrl ? (
            <div className="space-y-4">
              <div className="rounded-lg bg-muted p-3">
                <p className="text-sm font-semibold">
                  Latest APK{release?.app_version ? `: ${release.app_version}` : ''}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {release?.app_release_notes || 'Download and install the latest app.'}
                </p>
              </div>

              <a
                href={downloadUrl}
                download={APP_RELEASE_FILENAME}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <Download size={17} />
                Download APK
              </a>

              <p className="text-center text-xs text-muted-foreground">
                After download, open the APK file and allow install if Android asks.
              </p>
            </div>
          ) : (
            <div className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              No APK release is available right now.
            </div>
          )}
        </div>
      </section>
    </main>
  );
};

export default AppDownloadPage;
