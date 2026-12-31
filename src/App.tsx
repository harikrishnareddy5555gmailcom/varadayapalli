import React from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, dehydrate, hydrate } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { VillageProvider } from "@/contexts/VillageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AppLayout } from "@/components/layout/AppLayout";
import LoadingScreen from "@/components/LoadingScreen";
import { Fingerprint, Loader2, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { useVillage } from "@/contexts/VillageContext";
import { useVillageLiveUpdates } from "@/hooks/useVillageLiveUpdates";
import { resolveSharedPostRoute } from "@/lib/shareLinks";
import { useGlobalBackButton } from "@/hooks/useGlobalBackButton";
import {
  clearPushListeners,
  isNativePushEnabled,
  registerPushNotifications,
  updateRegisteredPushToken,
} from "@/lib/pushNotifications";
import { requestEssentialMobilePermissions } from "@/lib/mobilePermissions";
import { useUpcomingReminders } from "@/hooks/useUpcomingReminders";
import {
  getAppSecuritySettings,
  markAppUnlocked,
  markAppBackgrounded,
  shouldPromptForAppUnlock,
  shouldPromptForAppUnlockAfterResume,
  shouldUseAppLock,
  unlockAppWithDeviceSecurity,
  verifyAppPin,
} from "@/lib/appSecurity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/services/supabaseService";
import { OtaUpdateBanner } from "@/components/OtaUpdateBanner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { initializeOtaBootGuard, confirmOtaBootSuccess } from "@/lib/ota/otaService";

const LoginPage = React.lazy(() => import("@/pages/auth/LoginPage"));
const RegisterPage = React.lazy(() => import("@/pages/auth/RegisterPage"));
const PendingApprovalPage = React.lazy(() => import("@/pages/auth/PendingApprovalPage"));
const ForgotPasswordPage = React.lazy(() => import("@/pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = React.lazy(() => import("@/pages/auth/ResetPasswordPage"));
const FeedPage = React.lazy(() => import("@/pages/FeedPage"));
const ProfilePage = React.lazy(() => import("@/pages/ProfilePage"));
const ComplaintsPage = React.lazy(() => import("@/pages/ComplaintsPage"));
const EventsPage = React.lazy(() => import("@/pages/EventsPage"));
const BusinessDirectoryPage = React.lazy(() => import("@/pages/BusinessDirectoryPage"));
const ProjectsPage = React.lazy(() => import("@/pages/ProjectsPage"));
const DiscussionsPage = React.lazy(() => import("@/pages/DiscussionsPage"));
const AdminDashboard = React.lazy(() => import("@/pages/admin/AdminDashboard"));
const UserManagementPage = React.lazy(() => import("@/pages/admin/UserManagementPage"));
const SettingsPage = React.lazy(() => import("@/pages/admin/SettingsPage"));
const AuditLogPage = React.lazy(() => import("@/pages/admin/AuditLogPage"));
const NotFound = React.lazy(() => import("@/pages/NotFound"));
const MapPage = React.lazy(() => import("@/pages/MapPage"));
const TeamsPage = React.lazy(() => import("@/pages/TeamsPage"));
const VillageManagementPage = React.lazy(() => import("@/pages/admin/VillageManagementPage"));
const DonationsPage = React.lazy(() => import("@/pages/DonationsPage"));
const MembersPage = React.lazy(() => import("@/pages/MembersPage"));
const VillageStatsPage = React.lazy(() => import("@/pages/VillageStatsPage"));
const MemoriesPage = React.lazy(() => import("@/pages/MemoriesPage"));
const PollsPage = React.lazy(() => import("@/pages/PollsPage"));
const VillagePaymentSettingsPage = React.lazy(() => import("@/pages/admin/VillagePaymentSettingsPage"));
const SharePostRedirectPage = React.lazy(() => import("@/pages/SharePostRedirectPage"));
const AppDownloadPage = React.lazy(() => import("@/pages/AppDownloadPage"));
const GamesPage = React.lazy(() => import("@/pages/GamesPage"));
const DocumentsPage = React.lazy(() => import("@/pages/DocumentsPage"));
const AiAssistantPage = React.lazy(() => import("@/pages/AiAssistantPage"));
const PrivacyPolicyPage = React.lazy(() => import("@/pages/PrivacyPolicyPage"));
const PublicDeleteAccountPage = React.lazy(() => import("@/pages/PublicDeleteAccountPage"));
const AccountDeletionRequestsPage = React.lazy(() => import("@/pages/admin/AccountDeletionRequestsPage"));
const AdminReportsPage = React.lazy(() => import("@/pages/admin/AdminReportsPage"));

const QUERY_CACHE_STORAGE_KEY = "vc-query-cache:v1";
const QUERY_CACHE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;
const CORE_PERSISTED_QUERY_PREFIXES = new Set([
  "villages",
  "posts",
  "complaints",
  "polls",
  "memories",
  "documents",
  "document-folders",
  "memory-comments",
  "village-statuses",
  "discussions",
  "discussion-replies",
  "events",
  "businesses",
  "projects",
  "members",
  "teams",
  "dons",
  "exps",
  "camps",
]);

function buildPersistedQueryState(queryClient: QueryClient, allowedPrefixes?: Set<string>) {
  return dehydrate(queryClient, {
    shouldDehydrateQuery: (query) => {
      if (query.state.status !== "success") return false;
      if (!allowedPrefixes) return true;

      const prefix = Array.isArray(query.queryKey) ? query.queryKey[0] : undefined;
      return typeof prefix === "string" && allowedPrefixes.has(prefix);
    },
  });
}

function restorePersistedQueryCache(queryClient: QueryClient) {
  if (typeof window === "undefined") return;

  try {
    const raw = window.localStorage.getItem(QUERY_CACHE_STORAGE_KEY);
    if (!raw) return;

    const parsed = JSON.parse(raw) as { timestamp?: number; state?: unknown };
    if (!parsed?.timestamp || !parsed.state) {
      window.localStorage.removeItem(QUERY_CACHE_STORAGE_KEY);
      return;
    }

    if (Date.now() - parsed.timestamp > QUERY_CACHE_MAX_AGE_MS) {
      window.localStorage.removeItem(QUERY_CACHE_STORAGE_KEY);
      return;
    }

    hydrate(queryClient, parsed.state as Parameters<typeof hydrate>[1]);
  } catch {
    window.localStorage.removeItem(QUERY_CACHE_STORAGE_KEY);
  }
}

function persistQueryCache(queryClient: QueryClient) {
  if (typeof window === "undefined") return;

  const writeState = (state: unknown) => {
    window.localStorage.setItem(
      QUERY_CACHE_STORAGE_KEY,
      JSON.stringify({
        timestamp: Date.now(),
        state,
      }),
    );
  };

  try {
    writeState(buildPersistedQueryState(queryClient));
  } catch {
    try {
      writeState(buildPersistedQueryState(queryClient, CORE_PERSISTED_QUERY_PREFIXES));
    } catch {
      // Ignore storage quota failures and keep the app usable.
    }
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error: any) => {
        // Stop retry storm on client / auth / not found errors
        const status =
          error?.status ||
          error?.statusCode ||
          (typeof error?.code === 'number' ? error.code : parseInt(error?.code, 10));
        if ([400, 401, 403, 404, 409, 422, 502, 503, 504, 520, 521, 522, 523, 524, 525].includes(status)) {
          return false;
        }
        const errorCode = String(error?.code || '');
        const errorMsg = String(error?.message || '').toLowerCase();
        if (
          ['PGRST002', 'PGRST003', '57P03', '53300'].includes(errorCode) ||
          error?.name === 'AuthSessionMissingError' ||
          errorMsg.includes('jwt') ||
          errorMsg.includes('relationship') ||
          errorMsg.includes('service unavailable') ||
          errorMsg.includes('gateway timeout') ||
          errorMsg.includes('shutting down') ||
          errorMsg.includes('could not query the database') ||
          errorMsg.includes('failed to fetch')
        ) {
          return false;
        }
        return failureCount < 1;
      },
      staleTime: 5 * 60_000, // 5 minutes — reduces refetch churn
      gcTime: 10 * 60_000,   // 10 minutes cache
      refetchOnWindowFocus: false, // prevents unnecessary fetches on tab switch
      placeholderData: (previousData: any) => previousData,
    },
  },
});

restorePersistedQueryCache(queryClient);

const LegacyAppLockScreen = ({ onUnlock, unlocking }: { onUnlock: () => void; unlocking: boolean }) => (
  <div className="fixed inset-0 z-[9999] flex min-h-screen items-center justify-center bg-background px-5">
    <div className="w-full max-w-sm rounded-lg border bg-card p-6 text-center shadow-sm animate-pop-3d">
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-3xl animate-float-3d">🔒</div>
      <h2 className="text-xl font-bold text-foreground">Village Connect Locked</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Use your fingerprint or phone screen lock to continue.
      </p>
      <Button className="mt-5 w-full" onClick={onUnlock} loading={unlocking} loadingText="Checking...">
        Unlock
      </Button>
    </div>
  </div>
);

const AppLockScreen = ({
  onUnlock,
  onPinUnlock,
  unlocking,
}: {
  onUnlock: () => void;
  onPinUnlock: (pin: string) => Promise<boolean>;
  unlocking: boolean;
}) => {
  const [pin, setPin] = React.useState("");
  const [checkingPin, setCheckingPin] = React.useState(false);
  const settings = getAppSecuritySettings();

  const submitPin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pin) return;

    setCheckingPin(true);
    const unlocked = await onPinUnlock(pin);
    if (!unlocked) setPin("");
    setCheckingPin(false);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex min-h-screen items-center justify-center bg-background px-5">
      <div className="w-full max-w-sm rounded-lg border bg-card p-6 text-center shadow-sm animate-pop-3d">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary animate-float-3d">
          <LockKeyhole size={30} />
        </div>
        <h2 className="text-xl font-bold text-foreground">Village Connect Locked</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Unlock with your app PIN or phone security.
        </p>

        {settings.pinEnabled && (
          <form className="mt-5 space-y-3" onSubmit={submitPin}>
            <Input
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              type="password"
              placeholder="Enter app PIN"
              className="text-center text-lg tracking-[0.25em]"
            />
            <Button className="w-full" type="submit" loading={checkingPin} loadingText="Checking...">
              Unlock with PIN
            </Button>
          </form>
        )}

        {settings.biometricEnabled && (
          <Button className="mt-3 w-full" variant={settings.pinEnabled ? "outline" : "default"} onClick={onUnlock} loading={unlocking} loadingText="Checking...">
            <Fingerprint size={16} />
            Use Phone Lock
          </Button>
        )}
      </div>
    </div>
  );
};

function QueryCachePersistence() {
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    let persistTimer: number | null = null;

    const flush = () => {
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      persistQueryCache(queryClient);
    };

    const handleClearQueryCache = () => {
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      try {
        queryClient.clear();
        window.localStorage.removeItem(QUERY_CACHE_STORAGE_KEY);
      } catch {}
    };

    window.addEventListener("vc:clear-query-cache", handleClearQueryCache);

    const unsubscribe = queryClient.getQueryCache().subscribe(() => {
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
      }

      persistTimer = window.setTimeout(() => {
        persistQueryCache(queryClient);
        persistTimer = null;
      }, 750);
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };

    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      unsubscribe();
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
      }
      window.removeEventListener("vc:clear-query-cache", handleClearQueryCache);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}

// Guards as layout routes (use Outlet — avoids React Router ref warning)
function AuthGuard() {
  const { user, profile, loading, profileLoaded } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!user) {
    const redirectTarget = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirectTarget)}`} replace />;
  }

  const online = typeof navigator !== "undefined" ? navigator.onLine : true;
  if (online && !profileLoaded) {
    return <LoadingScreen />;
  }

  if (online && profileLoaded && !profile) {
    return <Navigate to="/login" replace />;
  }

  if (profile?.status === "pending") return <Navigate to="/pending-approval" replace />;
  if (profile?.status === "banned" || profile?.status === "suspended") {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: "hsl(120 20% 97%)" }}>
        <div className="text-center p-8">
          <p style={{ fontSize: "2rem", marginBottom: "0.75rem" }}>🚫</p>
          <h2 style={{ fontWeight: 700, fontSize: "1.25rem", marginBottom: "0.5rem" }}>Account Suspended</h2>
          <p style={{ color: "hsl(140 15% 45%)", fontSize: "0.875rem" }}>Contact your village admin for help.</p>
        </div>
      </div>
    );
  }

  return (
    <AppLayout>
      <React.Suspense
        fallback={
          <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 gap-3 animate-in fade-in duration-150">
            <div className="w-9 h-9 rounded-full border-2 border-emerald-500/20 border-t-emerald-500 animate-spin" />
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">Loading page...</span>
          </div>
        }
      >
        <Outlet />
      </React.Suspense>
    </AppLayout>
  );
}

function AdminGuard() {
  const { role, loading, profileLoaded, profile } = useAuth();
  if (loading || (!profileLoaded && !profile)) return <LoadingScreen />;
  if (role !== "admin" && role !== "super_admin" && role !== "moderator") {
    return <Navigate to="/feed" replace />;
  }
  return <Outlet />;
}

function GuestGuard() {
  const { user, profile, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user && profile?.status === "active") return <Navigate to="/feed" replace />;
  if (user && profile?.status === "pending") return <Navigate to="/pending-approval" replace />;
  return <Outlet />;
}

function ComingSoon({ title, emoji }: { title: string; emoji: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
      <div className="text-6xl mb-4">{emoji}</div>
      <h2 className="text-2xl font-bold mb-2">{title}</h2>
      <p style={{ color: "hsl(140 15% 45%)" }}>This section is coming soon!</p>
      <p style={{ color: "hsl(140 15% 45%)", fontSize: "0.75rem", marginTop: "0.25rem" }}>మరింత త్వరలో అందుబాటులోకి వస్తుంది</p>
    </div>
  );
}

function AppBehaviorManager() {
  const { user, profile } = useAuth();
  const { currentVillage } = useVillage();
  const location = useLocation();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (typeof window !== 'undefined' && (window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery') || window.location.search.includes('token_hash'))) {
      if (location.pathname !== '/reset-password') {
        navigate(`/reset-password${window.location.search}${window.location.hash}`, { replace: true });
      }
    }
  }, [location.pathname, navigate]);

  const reconnectPendingRef = React.useRef(typeof navigator !== "undefined" ? !navigator.onLine : false);
  const activityStartedAtRef = React.useRef<number | null>(null);
  const [appLocked, setAppLocked] = React.useState(() => shouldPromptForAppUnlock());
  const [unlocking, setUnlocking] = React.useState(false);

  const getHistoryIndex = React.useCallback(() => {
    const historyState = window.history.state as { idx?: number } | null;
    return typeof historyState?.idx === "number" ? historyState.idx : null;
  }, []);

  useVillageLiveUpdates();
  useGlobalBackButton();

  const unlockApp = React.useCallback(async () => {
    if (!shouldUseAppLock()) {
      setAppLocked(false);
      return;
    }

    setUnlocking(true);
    try {
      const unlocked = await unlockAppWithDeviceSecurity();
      setAppLocked(!unlocked);
      if (!unlocked) {
        toast.error("Phone lock or fingerprint is not available.");
      }
    } catch {
      setAppLocked(true);
      toast.error("Unlock cancelled.");
    } finally {
      setUnlocking(false);
    }
  }, []);

  const unlockAppWithPin = React.useCallback(async (pin: string) => {
    const unlocked = await verifyAppPin(pin);
    setAppLocked(!unlocked);
    if (!unlocked) {
      toast.error("Incorrect app PIN.");
    }
    return unlocked;
  }, []);

  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void requestEssentialMobilePermissions();
  }, []);

  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void initializeOtaBootGuard().then((bootOk) => {
      if (bootOk) {
        confirmOtaBootSuccess();
      }
    });
  }, []);

  React.useEffect(() => {
    if (!shouldUseAppLock()) return;
    if (appLocked && getAppSecuritySettings().biometricEnabled) {
      void unlockApp();
    }
  }, [appLocked, unlockApp]);

  React.useEffect(() => {
    if (!isNativePushEnabled() || !user?.id || profile?.status !== "active") {
      void clearPushListeners();
      return;
    }

    void registerPushNotifications({
      userId: user.id,
      villageId: currentVillage?.id,
      navigate,
      queryClient,
    });

    return () => {
      void clearPushListeners();
    };
  }, [currentVillage?.id, navigate, profile?.status, user?.id]);

  React.useEffect(() => {
    if (!isNativePushEnabled() || !user?.id || profile?.status !== "active") return;
    void updateRegisteredPushToken(user.id, currentVillage?.id);
  }, [currentVillage?.id, profile?.status, user?.id]);

  useUpcomingReminders({ villageId: currentVillage?.id, userId: user?.id });

  React.useEffect(() => {
    if (!user?.id || profile?.status !== "active") {
      activityStartedAtRef.current = null;
      return;
    }

    const HEARTBEAT_INTERVAL_MS = 120_000;
    const MIN_COOLDOWN_MS = 30_000;
    const MAX_BACKOFF_MS = 5 * 60_000;
    let inFlight = false;
    let lastAttemptAt = 0;
    let nextAllowedAt = 0;
    let consecutiveFailures = 0;

    const recordActivity = async (includeElapsed: boolean, force = false) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (inFlight) return;

      const now = Date.now();
      if (!force) {
        if (now < nextAllowedAt) return;
        if (lastAttemptAt > 0 && now - lastAttemptAt < MIN_COOLDOWN_MS) return;
      }

      inFlight = true;
      lastAttemptAt = now;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session?.access_token) return;

        const startedAt = activityStartedAtRef.current ?? now;
        const elapsedSeconds = includeElapsed ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
        activityStartedAtRef.current = now;

        const { error } = await (supabase as any).rpc("record_user_activity", {
          _active_seconds: Math.min(elapsedSeconds, 120),
        });

        if (error) {
          consecutiveFailures += 1;
          nextAllowedAt = Date.now() + Math.min(MAX_BACKOFF_MS, HEARTBEAT_INTERVAL_MS * Math.pow(2, consecutiveFailures - 1));
        } else {
          consecutiveFailures = 0;
          nextAllowedAt = 0;
        }
      } catch {
        consecutiveFailures += 1;
        nextAllowedAt = Date.now() + Math.min(MAX_BACKOFF_MS, HEARTBEAT_INTERVAL_MS * Math.pow(2, consecutiveFailures - 1));
      } finally {
        inFlight = false;
      }
    };

    activityStartedAtRef.current = Date.now();
    void recordActivity(false);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void recordActivity(true);
      }
    }, HEARTBEAT_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void recordActivity(true);
      } else {
        activityStartedAtRef.current = Date.now();
        void recordActivity(false);
      }
    };

    const onBeforeUnload = () => void recordActivity(true, true);

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", onBeforeUnload);

    // Native Android/iOS background/foreground lifecycle hook
    let removeAppStateListener: (() => void) | null = null;
    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/app")
        .then(({ App: NativeApp }) =>
          NativeApp.addListener("appStateChange", ({ isActive }) => {
            if (!isActive) {
              void recordActivity(true, true);
            } else {
              activityStartedAtRef.current = Date.now();
              void recordActivity(false);
            }
          })
        )
        .then((handle) => {
          removeAppStateListener = () => {
            void handle.remove().catch(() => {});
          };
        })
        .catch(() => {});
    }

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (removeAppStateListener) {
        removeAppStateListener();
      }
    };
  }, [profile?.status, user?.id]);

  const fallbackPath = React.useMemo(() => {
    if (!user) return "/login";
    if (profile?.status === "pending") return "/pending-approval";
    return "/feed";
  }, [profile?.status, user]);

  React.useEffect(() => {
    const onOffline = () => {
      reconnectPendingRef.current = true;
      toast.error("Internet disconnected. The app will refresh when the connection returns.");
    };

    const onOnline = () => {
      if (!reconnectPendingRef.current) return;
      reconnectPendingRef.current = false;
      toast.success("Internet restored. Refreshing now...");
      window.setTimeout(() => window.location.reload(), 350);
    };

    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  React.useEffect(() => {
    const isStandalone = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
    const shouldGuardBackNavigation = Capacitor.isNativePlatform() || isStandalone;

    if (!shouldGuardBackNavigation) return;

    window.history.replaceState({ ...(window.history.state ?? {}), __appGuard: true }, "", window.location.href);

    const onPopState = () => {
      if ((window as typeof window & { __vcOverlayOpen?: boolean }).__vcOverlayOpen) {
        return;
      }

      const historyIndex = getHistoryIndex();
      const currentPath = window.location.pathname;

      if (historyIndex !== null && historyIndex > 0) {
        return;
      }

      window.history.pushState({ ...(window.history.state ?? {}), __appGuard: true }, "", window.location.href);

      if (currentPath !== fallbackPath) {
        navigate(fallbackPath, { replace: true });
      }
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [fallbackPath, getHistoryIndex, location.pathname, navigate]);

  React.useEffect(() => {
    if (!user || !currentVillage) return;

    queryClient.refetchQueries({
      queryKey: ["posts", currentVillage.id],
      type: "active",
    });
    queryClient.refetchQueries({
      queryKey: ["complaints", currentVillage.id],
      type: "active",
    });
    queryClient.refetchQueries({
      queryKey: ["polls", currentVillage.id],
      type: "active",
    });
  }, [currentVillage, currentVillage?.id, user]);

  // Preload primary village route bundles during idle time so page switching while uploading is instant
  React.useEffect(() => {
    if (!user) return;
    const preloadRoutes = () => {
      import("@/pages/EventsPage");
      import("@/pages/ComplaintsPage");
      import("@/pages/BusinessDirectoryPage");
      import("@/pages/ProjectsPage");
      import("@/pages/DiscussionsPage");
      import("@/pages/PollsPage");
      import("@/pages/MemoriesPage");
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        (window as any).requestIdleCallback(preloadRoutes);
      } else {
        setTimeout(preloadRoutes, 1500);
      }
    }
  }, [user]);

  React.useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const appPlugin = (window as Window & { Capacitor?: { Plugins?: Record<string, any> } }).Capacitor?.Plugins?.App;
    if (!appPlugin) return;

    const openSharedRoute = (incomingUrl?: string | null) => {
      if (!incomingUrl) return;
      const target = resolveSharedPostRoute(incomingUrl);
      if (!target) return;
      navigate(target, { replace: true });
    };

    void appPlugin.getLaunchUrl?.()
      .then((result: { url?: string } | undefined) => {
        openSharedRoute(result?.url);
      })
      .catch(() => {});

    let removeListener: (() => void) | undefined;
    let removeStateListener: (() => void) | undefined;

    void appPlugin.addListener?.("appUrlOpen", (event: { url?: string }) => {
      openSharedRoute(event?.url);
    }).then((listener: { remove?: () => void } | undefined) => {
      removeListener = listener?.remove;
    }).catch(() => {});

    void appPlugin.addListener?.("appStateChange", (event: { isActive?: boolean }) => {
      if (event.isActive === false) {
        markAppBackgrounded();
        return;
      }

      if (event.isActive && shouldPromptForAppUnlockAfterResume()) {
        setAppLocked(true);
      } else if (event.isActive && !shouldUseAppLock()) {
        markAppUnlocked();
        setAppLocked(false);
      }
    }).then((listener: { remove?: () => void } | undefined) => {
      removeStateListener = listener?.remove;
    }).catch(() => {});

    return () => {
      removeListener?.();
      removeStateListener?.();
    };
  }, [navigate]);

  if (appLocked) {
    return <AppLockScreen onUnlock={unlockApp} onPinUnlock={unlockAppWithPin} unlocking={unlocking} />;
  }

  return null;
}


function RootRedirect() {
  const hasRecovery =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('type=recovery') ||
     window.location.search.includes('token_hash') ||
     window.location.search.includes('type=recovery'));

  if (hasRecovery) {
    return <Navigate to={`/reset-password${window.location.search}${window.location.hash}`} replace />;
  }

  return <Navigate to="/feed" replace />;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />

      {/* Guest-only */}
      <Route element={<GuestGuard />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      {/* Public — accessible regardless of auth state */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/share/post/:postId" element={<SharePostRedirectPage />} />
      <Route path="/download" element={<AppDownloadPage />} />
      <Route path="/privacy" element={<PrivacyPolicyPage />} />
      <Route path="/delete-account" element={<PublicDeleteAccountPage />} />

      <Route path="/pending-approval" element={<PendingApprovalPage />} />

      {/* Protected — wrapped in AppLayout via AuthGuard */}
      <Route element={<AuthGuard />}>
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/discussions" element={<DiscussionsPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/complaints" element={<ComplaintsPage />} />
        <Route path="/businesses" element={<BusinessDirectoryPage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/map" element={<MapPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/teams" element={<TeamsPage />} />
        <Route path="/donations" element={<DonationsPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route path="/stats" element={<VillageStatsPage />} />
        <Route path="/memories" element={<MemoriesPage />} />
        <Route path="/polls" element={<PollsPage />} />
        <Route path="/games" element={<GamesPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/ai-assistant" element={<AiAssistantPage />} />
      </Route>

      {/* Admin — also wrapped in AppLayout via AuthGuard, then AdminGuard */}
      <Route element={<AuthGuard />}>
        <Route element={<AdminGuard />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<UserManagementPage />} />
          <Route path="/admin/audit" element={<AuditLogPage />} />
          <Route path="/admin/settings" element={<SettingsPage />} />
          <Route path="/admin/villages" element={<VillageManagementPage />} />
          <Route path="/admin/payment" element={<VillagePaymentSettingsPage />} />
          <Route path="/admin/deletion-requests" element={<AccountDeletionRequestsPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <QueryCachePersistence />
    <TooltipProvider>
      <Toaster />
      <Sonner richColors position="top-right" />
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <VillageProvider>
                <AppBehaviorManager />
                <OtaUpdateBanner />
                <ErrorBoundary>
                  <React.Suspense
                    fallback={
                      <div className="flex items-center justify-center min-h-[40vh] p-6 text-emerald-600">
                        <Loader2 size={32} className="animate-spin" />
                      </div>
                    }
                  >
                    <AppRoutes />
                  </React.Suspense>
                </ErrorBoundary>
              </VillageProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
