import React, { useEffect, useState } from 'react';
import { DownloadCloud, RefreshCw, X, Sparkles, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { isAndroid, isNativePlatform } from '@/lib/platform';
import {
  applyOtaUpdate,
  checkForUpdates,
  downloadAndStageUpdate,
  loadOtaState,
} from '@/lib/ota/otaService';
import type { OtaManifest, OtaStatus } from '@/lib/ota/otaTypes';

export function OtaUpdateBanner() {
  const [manifest, setManifest] = useState<OtaManifest | null>(null);
  const [status, setStatus] = useState<OtaStatus>('idle');
  const [progressRatio, setProgressRatio] = useState<number>(0);
  const [progressStep, setProgressStep] = useState<string>('');
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    // Only active on Android native Capacitor builds
    if (!isNativePlatform() || !isAndroid()) return;

    let mounted = true;

    async function check() {
      try {
        const initialState = loadOtaState();
        if (initialState.status === 'ready_to_apply' && initialState.pendingVersion) {
          if (mounted) {
            setStatus('ready_to_apply');
          }
          return;
        }

        const result = await checkForUpdates(false);
        if (mounted && result.updateAvailable && result.manifest) {
          setManifest(result.manifest);
          setStatus('update_available');
        }
      } catch (err) {
        // Silently fail on network/check errors
      }
    }

    const timer = setTimeout(check, 3000);
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);

  if (dismissed || status === 'idle' || (!manifest && status !== 'ready_to_apply')) {
    return null;
  }

  const handleStartUpdate = async () => {
    if (!manifest) return;
    setStatus('downloading');
    setErrorMessage(null);

    try {
      await downloadAndStageUpdate(manifest, (step, ratio) => {
        setProgressStep(step);
        setProgressRatio(Math.round(ratio * 100));
      });

      // Apply update base path
      await applyOtaUpdate(manifest);
      setStatus('ready_to_apply');
    } catch (err) {
      setStatus('error');
      setErrorMessage(err instanceof Error ? err.message : 'Update failed. Please try again later.');
    }
  };

  const handleRestart = () => {
    window.location.reload();
  };

  const handleDismiss = () => {
    setDismissed(true);
  };

  return (
    <div className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto bg-card border border-emerald-500/30 rounded-xl shadow-lg p-4 animate-in fade-in slide-in-from-top duration-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-emerald-600 font-semibold text-sm">
          {status === 'ready_to_apply' ? (
            <RefreshCw className="h-4 w-4 animate-spin text-emerald-600" />
          ) : (
            <Sparkles className="h-4 w-4 text-emerald-600" />
          )}
          <span>{status === 'ready_to_apply' ? 'Update Ready' : 'App Update Available'}</span>
        </div>

        {!manifest?.mandatory && status !== 'downloading' && status !== 'verifying' && status !== 'extracting' && (
          <button
            onClick={handleDismiss}
            className="text-muted-foreground hover:text-foreground p-1 rounded-full"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-2 text-xs text-muted-foreground space-y-1">
        {manifest && (
          <p>
            Version: <span className="font-mono font-medium text-foreground">{manifest.version}</span>
          </p>
        )}
        {manifest?.changelog && (
          <p className="line-clamp-2">
            {Array.isArray(manifest.changelog) ? manifest.changelog.join(', ') : manifest.changelog}
          </p>
        )}
      </div>

      {(status === 'downloading' || status === 'verifying' || status === 'extracting') && (
        <div className="mt-3 space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{progressStep || 'Updating...'}</span>
            <span>{progressRatio}%</span>
          </div>
          <Progress value={progressRatio} className="h-1.5" />
        </div>
      )}

      {status === 'error' && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage || 'Failed to complete update.'}</span>
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {status === 'ready_to_apply' ? (
          <Button size="sm" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleRestart}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Restart App Now
          </Button>
        ) : status === 'update_available' ? (
          <>
            <Button
              size="sm"
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={handleStartUpdate}
            >
              <DownloadCloud className="h-3.5 w-3.5 mr-1.5" />
              Update Now
            </Button>
            {!manifest?.mandatory && (
              <Button size="sm" variant="outline" onClick={handleDismiss}>
                Later
              </Button>
            )}
          </>
        ) : status === 'error' ? (
          <Button size="sm" variant="outline" className="w-full" onClick={handleStartUpdate}>
            Retry Update
          </Button>
        ) : null}
      </div>
    </div>
  );
}
