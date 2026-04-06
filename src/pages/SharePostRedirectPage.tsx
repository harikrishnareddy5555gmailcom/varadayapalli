import React, { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Loader2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { buildAppPostShareUrl } from '@/lib/shareLinks';

const SharePostRedirectPage: React.FC = () => {
  const { postId } = useParams<{ postId: string }>();
  const navigate = useNavigate();

  useEffect(() => {
    if (!postId) {
      navigate('/feed', { replace: true });
      return;
    }

    const webTarget = `/feed?post=${encodeURIComponent(postId)}`;
    const appTarget = buildAppPostShareUrl(postId);

    if (Capacitor.isNativePlatform()) {
      navigate(webTarget, { replace: true });
      return;
    }

    let fallbackTriggered = false;
    let pageHidden = false;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pageHidden = true;
      }
    };

    const fallbackTimer = window.setTimeout(() => {
      if (!pageHidden && !fallbackTriggered) {
        fallbackTriggered = true;
        navigate(webTarget, { replace: true });
      }
    }, 1400);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.location.href = appTarget;

    return () => {
      window.clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [navigate, postId]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin text-primary" />
        <h1 className="text-lg font-semibold text-foreground">Opening post...</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          If the app is installed, it will open there. Otherwise we&apos;ll continue in the website.
        </p>
      </div>
    </div>
  );
};

export default SharePostRedirectPage;
