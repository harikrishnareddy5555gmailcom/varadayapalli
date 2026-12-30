// import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
// import { User, Session } from '@supabase/supabase-js';
// import { supabase } from '@/services/supabaseService';
// import type { Database } from '@/integrations/supabase/types';

// type Profile = Database['public']['Tables']['profiles']['Row'];
// type AppRole = 'super_admin' | 'admin' | 'moderator' | 'user';

// interface AuthContextType {
//   user: User | null;
//   session: Session | null;
//   profile: Profile | null;
//   role: AppRole | null;
//   loading: boolean;
//   signUp: (data: SignUpData) => Promise<{ error: Error | null }>;
//   signIn: (mobile: string, password: string) => Promise<{ error: Error | null }>;
//   signOut: () => Promise<void>;
//   refreshProfile: () => Promise<void>;
// }

// interface SignUpData {
//   fullName: string;
//   mobileNumber: string;
//   password: string;
//   email?: string;
//   gender?: string;
// }

// const defaultAuthContext: AuthContextType = {
//   user: null,
//   session: null,
//   profile: null,
//   role: null,
//   loading: true,
//   signUp: async () => ({ error: null }),
//   signIn: async () => ({ error: null }),
//   signOut: async () => {},
//   refreshProfile: async () => {},
// };

// const AuthContext = createContext<AuthContextType>(defaultAuthContext);

// export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const [user, setUser] = useState<User | null>(null);
//   const [session, setSession] = useState<Session | null>(null);
//   const [profile, setProfile] = useState<Profile | null>(null);
//   const [role, setRole] = useState<AppRole | null>(null);
//   const [loading, setLoading] = useState(true);
//   const mountedRef = useRef(true);

//   const fetchProfile = async (userId: string) => {
//     try {
//       const [profileRes, rolesRes] = await Promise.all([
//         supabase.from('profiles').select('*').eq('user_id', userId).single(),
//         supabase.from('user_roles').select('role').eq('user_id', userId),
//       ]);
//       if (!mountedRef.current) return;

//       setProfile(profileRes.data ?? null);

//       const rolesData = rolesRes.data as Array<{ role: AppRole }> | null;
//       const roleOrder: Record<AppRole, number> = { super_admin: 1, admin: 2, moderator: 3, user: 4 };
//       const topRole = rolesData && rolesData.length > 0
//         ? [...rolesData].sort((a, b) => (roleOrder[a.role] ?? 99) - (roleOrder[b.role] ?? 99))[0].role
//         : null;
//       setRole(topRole);
//     } catch {
//       if (!mountedRef.current) return;
//       setProfile(null);
//       setRole(null);
//     }
//   };

//   const refreshProfile = async () => {
//     if (user) await fetchProfile(user.id);
//   };

//   useEffect(() => {
//     mountedRef.current = true;

//     // Safety timeout ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â never stay stuck loading beyond 8s
//     const timeout = setTimeout(() => {
//       if (mountedRef.current) setLoading(false);
//     }, 8000);

//     // Step 1: Restore session from storage first
//     supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
//       if (!mountedRef.current) return;
//       setSession(initialSession);
//       setUser(initialSession?.user ?? null);

//       if (initialSession?.user) {
//         fetchProfile(initialSession.user.id).finally(() => {
//           if (mountedRef.current) {
//             clearTimeout(timeout);
//             setLoading(false);
//           }
//         });
//       } else {
//         clearTimeout(timeout);
//         setLoading(false);
//       }
//     });

//     // Step 2: Listen for subsequent auth changes
//     const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
//     if (!mountedRef.current) return;

//     // ÃƒÂ°Ã…Â¸Ã¢â‚¬ÂÃ‚Â¥ IMPORTANT: ignore noisy events
//     if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
//       return;
//     }

//     setSession(newSession);
//     setUser(newSession?.user ?? null);

//     if (event === 'SIGNED_OUT') {
//       setProfile(null);
//       setRole(null);
//       setLoading(false);
//       return;
//     }

//     if (event === 'SIGNED_IN' && newSession?.user) {
//       fetchProfile(newSession.user.id).finally(() => {
//         if (mountedRef.current) setLoading(false);
//       });
//     }
//   });

//     return () => {
//       mountedRef.current = false;
//       clearTimeout(timeout);
//       subscription.unsubscribe();
//     };
//   }, []);

//   const signUp = async ({ fullName, mobileNumber, password, email, gender }: SignUpData) => {
//     try {
//       // Always use mobile-based fake email as primary auth identifier
//       const authEmail = `${mobileNumber}@villageconnect.app`;
//       const { error } = await supabase.auth.signUp({
//         email: authEmail,
//         password,
//         options: {
//           data: {
//             full_name: fullName,
//             mobile_number: mobileNumber,
//             gender: gender ?? null,
//             ...(email && email.trim() ? { real_email: email.trim() } : {}),
//           },
//           // No emailRedirectTo ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â email confirmation is disabled globally
//         },
//       });
//       return { error };
//     } catch (err) {
//       return { error: err as Error };
//     }
//   };

//   /**
//    * Sign in with mobile number + password.
//    * Tries mobile@villageconnect.app first (the fake email format).
//    * Also tries the real email if the user registered with one.
//    * Status checks:
//    * - 'active'   ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ success
//    * - 'pending'  ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ sign out + return error
//    * - 'banned' / 'suspended' ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ sign out + return error
//    */
//   const signIn = async (mobile: string, password: string) => {
//     try {
//       const fakeEmail = `${mobile}@villageconnect.app`;
//       const { data, error } = await supabase.auth.signInWithPassword({ email: fakeEmail, password });
//       if (error) {
//         // Could be a "Email not confirmed" error ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â surface it clearly
//         if (error.message?.toLowerCase().includes('email not confirmed')) {
//           return { error: new Error('Your account email is not confirmed. Please contact your village admin.') };
//         }
//         return { error };
//       }

//       // Fetch profile to check status ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â use maybeSingle to avoid throwing on not found
//       if (data.user) {
//         const { data: profileData, error: profileError } = await supabase
//           .from('profiles')
//           .select('status')
//           .eq('user_id', data.user.id)
//           .maybeSingle();

//         if (profileError) {
//           // Profile fetch failed but auth succeeded ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â allow login, profile may load later
//           return { error: null };
//         }

//         if (!profileData) {
//           // No profile yet ÃƒÂ¢Ã¢â€šÂ¬Ã¢â‚¬Â allow login, profile creation may be pending via trigger
//           return { error: null };
//         }

//         if (profileData.status === 'pending') {
//           await supabase.auth.signOut();
//           return { error: new Error('Your account is pending admin approval. Please wait for activation.') };
//         }
//         if (profileData.status === 'banned') {
//           await supabase.auth.signOut();
//           return { error: new Error('Your account has been banned. Contact your village admin.') };
//         }
//         if (profileData.status === 'suspended') {
//           await supabase.auth.signOut();
//           return { error: new Error('Your account is suspended. Contact your village admin.') };
//         }
//       }

//       return { error: null };
//     } catch (err) {
//       return { error: err as Error };
//     }
//   };

//   const signOut = async () => {
//     await supabase.auth.signOut();
//     setUser(null);
//     setSession(null);
//     setProfile(null);
//     setRole(null);
//   };

//   return (
//     <AuthContext.Provider value={{ user, session, profile, role, loading, signUp, signIn, signOut, refreshProfile }}>
//       {children}
//     </AuthContext.Provider>
//   );
// };

// export const useAuth = () => useContext(AuthContext);


// import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
// import { User, Session } from '@supabase/supabase-js';
// import { supabase } from '@/services/supabaseService';
// import type { Database } from '@/integrations/supabase/types';

// type Profile = Database['public']['Tables']['profiles']['Row'];
// type AppRole = 'super_admin' | 'admin' | 'moderator' | 'user';

// interface AuthContextType {
//   user: User | null;
//   session: Session | null;
//   profile: Profile | null;
//   role: AppRole | null;
//   loading: boolean;
//   signUp: (data: SignUpData) => Promise<{ error: Error | null }>;
//   signIn: (mobile: string, password: string) => Promise<{ error: Error | null }>;
//   signOut: () => Promise<void>;
//   refreshProfile: () => Promise<void>;
// }

// interface SignUpData {
//   fullName: string;
//   mobileNumber: string;
//   password: string;
//   email?: string;
//   gender?: string;
// }

// const AuthContext = createContext<AuthContextType>({
//   user: null,
//   session: null,
//   profile: null,
//   role: null,
//   loading: true,
//   signUp: async () => ({ error: null }),
//   signIn: async () => ({ error: null }),
//   signOut: async () => {},
//   refreshProfile: async () => {},
// });

// export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const [user, setUser] = useState<User | null>(null);
//   const [session, setSession] = useState<Session | null>(null);
//   const [profile, setProfile] = useState<Profile | null>(null);
//   const [role, setRole] = useState<AppRole | null>(null);
//   const [loading, setLoading] = useState(true);

//   const mountedRef = useRef(true);

//   // ================= PROFILE =================
//   const fetchProfile = async (userId: string) => {
//     try {
//       const [profileRes, rolesRes] = await Promise.all([
//         supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
//         supabase.from('user_roles').select('role').eq('user_id', userId),
//       ]);

//       if (!mountedRef.current) return;

//       setProfile(profileRes.data ?? null);

//       const rolesData = rolesRes.data as Array<{ role: AppRole }> | null;

//       const roleOrder: Record<AppRole, number> = {
//         super_admin: 1,
//         admin: 2,
//         moderator: 3,
//         user: 4,
//       };

//       const topRole =
//         rolesData && rolesData.length > 0
//           ? [...rolesData].sort(
//               (a, b) =>
//                 (roleOrder[a.role] ?? 99) - (roleOrder[b.role] ?? 99)
//             )[0].role
//           : null;

//       setRole(topRole);
//     } catch {
//       if (!mountedRef.current) return;
//       setProfile(null);
//       setRole(null);
//     }
//   };

//   const refreshProfile = async () => {
//     if (user) await fetchProfile(user.id);
//   };

//   // ================= AUTH INIT =================
//   useEffect(() => {
//     mountedRef.current = true;

//     const timeout = setTimeout(() => {
//       if (mountedRef.current) setLoading(false);
//     }, 8000);

//     // Restore session
//     supabase.auth.getSession().then(({ data: { session } }) => {
//       if (!mountedRef.current) return;

//       setSession(session);
//       setUser(session?.user ?? null);

//       if (session?.user) {
//         fetchProfile(session.user.id).finally(() => {
//           clearTimeout(timeout);
//           if (mountedRef.current) setLoading(false);
//         });
//       } else {
//         clearTimeout(timeout);
//         setLoading(false);
//       }
//     });

//     // Listen auth changes
//     const { data: { subscription } } = supabase.auth.onAuthStateChange(
//       (event, session) => {
//         if (!mountedRef.current) return;

//         // ÃƒÂ°Ã…Â¸Ã¢â‚¬ÂÃ‚Â¥ Ignore noisy events
//         if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
//           return;
//         }

//         setSession(session);
//         setUser(session?.user ?? null);

//         if (event === 'SIGNED_OUT') {
//           setProfile(null);
//           setRole(null);
//           setLoading(false);
//           return;
//         }

//         if (event === 'SIGNED_IN' && session?.user) {
//           setTimeout(async () => {
//             const { data } = await supabase.auth.getSession();

//             if (data.session?.access_token) {
//               fetchProfile(session.user.id);
//             }
//           }, 1200); // ÃƒÂ°Ã…Â¸Ã¢â‚¬ÂÃ‚Â¥ increase delay
//           setLoading(false);
//         }
//       }
//     );

//     return () => {
//       mountedRef.current = false;
//       clearTimeout(timeout);
//       subscription.unsubscribe();
//     };
//   }, []);

//   // ================= SIGN UP =================
//   const signUp = async ({
//     fullName,
//     mobileNumber,
//     password,
//     email,
//     gender,
//   }: SignUpData) => {
//     try {
//       const authEmail = `${mobileNumber}@villageconnect.app`;

//       const { error } = await supabase.auth.signUp({
//         email: authEmail,
//         password,
//         options: {
//           data: {
//             full_name: fullName,
//             mobile_number: mobileNumber,
//             gender: gender ?? null,
//             ...(email && email.trim()
//               ? { real_email: email.trim() }
//               : {}),
//           },
//         },
//       });

//       return { error };
//     } catch (err) {
//       return { error: err as Error };
//     }
//   };

//   // ================= SIGN IN =================
//   const signIn = async (mobile: string, password: string) => {
//     try {
//       const fakeEmail = `${mobile}@villageconnect.app`;

//       const { data, error } =
//         await supabase.auth.signInWithPassword({
//           email: fakeEmail,
//           password,
//         });

//       if (error) {
//         if (error.message?.toLowerCase().includes('email not confirmed')) {
//           return {
//             error: new Error(
//               'Your account email is not confirmed. Contact admin.'
//             ),
//           };
//         }
//         return { error };
//       }

//       if (data.user) {
//         const { data: profileData } = await supabase
//           .from('profiles')
//           .select('status')
//           .eq('user_id', data.user.id)
//           .maybeSingle();

//         if (profileData?.status === 'pending') {
//           await supabase.auth.signOut();
//           return {
//             error: new Error('Account pending admin approval'),
//           };
//         }

//         if (profileData?.status === 'banned') {
//           await supabase.auth.signOut();
//           return {
//             error: new Error('Account banned'),
//           };
//         }

//         if (profileData?.status === 'suspended') {
//           await supabase.auth.signOut();
//           return {
//             error: new Error('Account suspended'),
//           };
//         }
//       }

//       return { error: null };
//     } catch (err) {
//       return { error: err as Error };
//     }
//   };

//   // ================= SIGN OUT =================
//   const signOut = async () => {
//     await supabase.auth.signOut();
//     setUser(null);
//     setSession(null);
//     setProfile(null);
//     setRole(null);
//   };

//   return (
//     <AuthContext.Provider
//       value={{
//         user,
//         session,
//         profile,
//         role,
//         loading,
//         signUp,
//         signIn,
//         signOut,
//         refreshProfile,
//       }}
//     >
//       {children}
//     </AuthContext.Provider>
//   );
// };

// export const useAuth = () => useContext(AuthContext);

import React, { createContext, useContext, useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/services/supabaseService';
import { getSession as authGetSession, signOut as authSignOut, getUser as authGetUser } from '@/services/authService';
import { toast } from 'sonner';
import type { Database } from '@/integrations/supabase/types';
import { sendPushNotification } from '@/lib/pushNotifications';

type Profile = Database['public']['Tables']['profiles']['Row'];
type AppRole = 'super_admin' | 'admin' | 'moderator' | 'user';
type AuthSnapshot = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  role: AppRole | null;
  savedAt: string;
};

const AUTH_SNAPSHOT_STORAGE_KEY = 'vc-auth-snapshot:v1';

function isOffline() {
  return typeof navigator !== 'undefined' && !navigator.onLine;
}

function readAuthSnapshot(): AuthSnapshot | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(AUTH_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;

    const snapshot = JSON.parse(raw) as AuthSnapshot;
    // Self-healing: if snapshot contains known deleted/broken avatar asset, sanitize it immediately
    if (snapshot?.profile?.avatar_url && snapshot.profile.avatar_url.includes('fs2wbjkjzlqjvltxglke')) {
      snapshot.profile.avatar_url = null;
      writeAuthSnapshot(snapshot);
    }
    return snapshot;
  } catch {
    window.localStorage.removeItem(AUTH_SNAPSHOT_STORAGE_KEY);
    return null;
  }
}

function writeAuthSnapshot(snapshot: AuthSnapshot | null) {
  if (typeof window === 'undefined') return;

  if (!snapshot?.user) {
    window.localStorage.removeItem(AUTH_SNAPSHOT_STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(AUTH_SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
}

function normalizeMobileNumber(value: string) {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length > 10) { return digits.slice(-10); }
  return digits;
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function friendlySignUpError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lowerMessage = message.toLowerCase();

  if (lowerMessage.includes('profiles_email_lower_unique_idx')) {
    return new Error('Email is already registered');
  }

  if (lowerMessage.includes('profiles_mobile_number_unique_idx')) {
    return new Error('Mobile number is already registered');
  }

  return error instanceof Error ? error : new Error(message || 'Registration failed');
}

// ================= TYPES =================
interface SignUpData {
  fullName: string;
  mobileNumber: string;
  password: string;
  email: string;
  gender?: string;
  villageId: string;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole | null;
  loading: boolean;
  profileLoaded: boolean;
  signUp: (data: SignUpData) => Promise<{ error: Error | null }>;
  signIn: (mobile: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  profile: null,
  role: null,
  loading: true,
  profileLoaded: false,
  signUp: async () => ({ error: null }),
  signIn: async () => ({ error: null }),
  signOut: async () => {},
  refreshProfile: async () => {},
});

// ================= PROVIDER =================
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const cachedSnapshotRef = useRef<AuthSnapshot | null>(readAuthSnapshot());
  const initialSnapshot = cachedSnapshotRef.current;

  const [user, setUserState] = useState<User | null>(initialSnapshot?.user ?? null);
  const userRef = useRef<User | null>(initialSnapshot?.user ?? null);
  const setUser = useCallback((u: User | null) => {
    userRef.current = u;
    setUserState(u);
  }, []);

  const [session, setSessionState] = useState<Session | null>(initialSnapshot?.session ?? null);
  const sessionRef = useRef<Session | null>(initialSnapshot?.session ?? null);
  const setSession = useCallback((s: Session | null) => {
    sessionRef.current = s;
    setSessionState(s);
  }, []);

  const [profile, setProfileState] = useState<Profile | null>(initialSnapshot?.profile ?? null);
  const profileRef = useRef<Profile | null>(initialSnapshot?.profile ?? null);
  const setProfile = useCallback((p: Profile | null) => {
    profileRef.current = p;
    setProfileState(p);
  }, []);

  const [role, setRoleState] = useState<AppRole | null>(initialSnapshot?.role ?? null);
  const roleRef = useRef<AppRole | null>(initialSnapshot?.role ?? null);
  const setRole = useCallback((r: AppRole | null) => {
    roleRef.current = r;
    setRoleState(r);
  }, []);

  const [loading, setLoading] = useState<boolean>(() => !initialSnapshot?.user && !isOffline());
  const [profileLoaded, setProfileLoaded] = useState<boolean>(() => !initialSnapshot?.user || isOffline());

  const mountedRef = useRef(true);

  useEffect(() => {
    const nextSnapshot: AuthSnapshot | null = user
      ? {
          session,
          user,
          profile,
          role,
          savedAt: new Date().toISOString(),
        }
      : null;

    cachedSnapshotRef.current = nextSnapshot;
    writeAuthSnapshot(nextSnapshot);
  }, [profile, role, session, user]);

  // Self-heal: listen for avatar load failures to update current user's profile and localStorage snapshot
  useEffect(() => {
    const handleAvatarError = (event: Event) => {
      const customEvent = event as CustomEvent<{ url?: string }>;
      const failedUrl = customEvent?.detail?.url;
      if (!failedUrl) return;

      if (profileRef.current?.avatar_url === failedUrl) {
        setProfile((prev) => (prev ? { ...prev, avatar_url: null } : null));
        if (cachedSnapshotRef.current?.profile) {
          cachedSnapshotRef.current = {
            ...cachedSnapshotRef.current,
            profile: { ...cachedSnapshotRef.current.profile, avatar_url: null },
          };
          writeAuthSnapshot(cachedSnapshotRef.current);
        }
      }
    };

    window.addEventListener('vc:avatar-error', handleAvatarError);
    return () => window.removeEventListener('vc:avatar-error', handleAvatarError);
  }, [setProfile]);

  // ================= HANDLE INVALID SESSION =================
  const handleInvalidSession = useCallback(async (message?: string) => {
    try {
      cachedSnapshotRef.current = null;
      writeAuthSnapshot(null);
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('vc-query-cache:v1');
        window.dispatchEvent(new CustomEvent('vc:clear-query-cache'));
      }
      await authSignOut({ scope: 'local' }).catch(() => {});
    } catch {
      // Ignore cleanup error
    } finally {
      setUser(null);
      setSession(null);
      setProfile(null);
      setRole(null);
      setProfileLoaded(true);
      setLoading(false);
      if (message) {
        toast.error(message);
      }
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    }
  }, [setUser, setSession, setProfile, setRole]);

  // ================= FETCH PROFILE =================
  const profileFetchInFlightRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);
  const lastProfileReverifyAtRef = useRef<number>(0);

  const fetchProfile = useCallback(async (userId: string) => {
    if (profileFetchInFlightRef.current?.userId === userId) {
      return profileFetchInFlightRef.current.promise;
    }

    const promise = (async () => {
      try {
        const [profileRes, rolesRes] = await Promise.all([
          supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('user_roles').select('role').eq('user_id', userId),
        ]);

        if (!mountedRef.current) return;

        // Handle temporary network/database failure - do not sign out
        if (profileRes.error) {
          const cachedSnapshot = cachedSnapshotRef.current;
          if (cachedSnapshot?.user?.id === userId && cachedSnapshot.profile) {
            setProfile(cachedSnapshot.profile);
            setRole(cachedSnapshot.role ?? null);
          }
          setProfileLoaded(true);
          return;
        }

        // Definitively check for deleted / invalid user
        if (profileRes.data === null && !isOffline()) {
          const { data: authUserData, error: authUserError } = await authGetUser();
          if (!mountedRef.current) return;

          const isAuthInvalid =
            !authUserData?.user && !authUserError
              ? true
              : Boolean(
                  authUserError &&
                  (authUserError.status === 401 ||
                   authUserError.status === 403 ||
                   authUserError.message?.toLowerCase().includes('not found') ||
                   authUserError.name === 'AuthSessionMissingError')
                );

          if (isAuthInvalid) {
            await handleInvalidSession('Your account is no longer available. Please sign in with another account.');
            return;
          }
        }

        const fetchedProfile = profileRes.data ? { ...profileRes.data } : null;
        if (fetchedProfile?.avatar_url && fetchedProfile.avatar_url.includes('fs2wbjkjzlqjvltxglke')) {
          fetchedProfile.avatar_url = null;
          void supabase.from('profiles').update({ avatar_url: null }).eq('user_id', userId);
        }

        setProfile(fetchedProfile);

        const rolesData = rolesRes.data as Array<{ role: AppRole }> | null;

        const roleOrder: Record<AppRole, number> = {
          super_admin: 1,
          admin: 2,
          moderator: 3,
          user: 4,
        };

        const topRole =
          rolesData && rolesData.length > 0
            ? [...rolesData].sort(
                (a, b) =>
                  (roleOrder[a.role] ?? 99) - (roleOrder[b.role] ?? 99)
              )[0].role
            : null;

        setRole(topRole);
        setProfileLoaded(true);
      } catch {
        if (!mountedRef.current) return;

        const cachedSnapshot = cachedSnapshotRef.current;
        if (cachedSnapshot?.user?.id === userId && (isOffline() || cachedSnapshot.profile || cachedSnapshot.role)) {
          setProfile(cachedSnapshot.profile ?? null);
          setRole(cachedSnapshot.role ?? null);
          setProfileLoaded(true);
          return;
        }

        setProfile(null);
        setRole(null);
        setProfileLoaded(true);
      } finally {
        if (profileFetchInFlightRef.current?.userId === userId) {
          profileFetchInFlightRef.current = null;
        }
      }
    })();

    profileFetchInFlightRef.current = { userId, promise };
    return promise;
  }, [setProfile, setRole, handleInvalidSession]);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  // ================= AUTH INIT =================
  useEffect(() => {
    mountedRef.current = true;
    const cachedSnapshot = cachedSnapshotRef.current;

    const timeout = setTimeout(() => {
      if (mountedRef.current) {
        setLoading(false);
        setProfileLoaded(true);
      }
    }, 1500);

    authGetSession().then(async ({ data: { session }, error }) => {
      if (!mountedRef.current) return;

      if (error) {
        if (error.message?.includes('Refresh Token') || error.message?.includes('refresh_token')) {
          cachedSnapshotRef.current = null;
          writeAuthSnapshot(null);
          void authSignOut({ scope: 'local' }).catch(() => {});
        }
      }

      if (session?.user) {
        setSession(session);
        setUser(session.user);

        // When online, quickly verify if user still exists in auth
        if (!isOffline()) {
          const { data: authUserData, error: authUserError } = await authGetUser();
          if (!mountedRef.current) return;

          const isAuthInvalid =
            !authUserData?.user && !authUserError
              ? true
              : Boolean(
                  authUserError &&
                  (authUserError.status === 401 ||
                   authUserError.status === 403 ||
                   authUserError.message?.toLowerCase().includes('not found') ||
                   authUserError.name === 'AuthSessionMissingError')
                );

          if (isAuthInvalid) {
            await handleInvalidSession('Your account is no longer available. Please sign in with another account.');
            clearTimeout(timeout);
            setLoading(false);
            return;
          }
        }

        fetchProfile(session.user.id).finally(() => {
          clearTimeout(timeout);
          if (mountedRef.current) {
            setProfileLoaded(true);
            setLoading(false);
          }
        });
      } else if (cachedSnapshot?.user && isOffline()) {
        setSession(cachedSnapshot.session ?? null);
        setUser(cachedSnapshot.user ?? null);
        setProfile(cachedSnapshot.profile ?? null);
        setRole(cachedSnapshot.role ?? null);
        setProfileLoaded(true);
        clearTimeout(timeout);
        setLoading(false);
      } else {
        cachedSnapshotRef.current = null;
        writeAuthSnapshot(null);
        void authSignOut({ scope: 'local' }).catch(() => {});
        setSession(null);
        setUser(null);
        setProfile(null);
        setRole(null);
        setProfileLoaded(true);
        clearTimeout(timeout);
        setLoading(false);
      }
    }).catch(() => {
      if (!mountedRef.current) return;

      if (cachedSnapshot?.user && isOffline()) {
        setSession(cachedSnapshot.session ?? null);
        setUser(cachedSnapshot.user ?? null);
        setProfile(cachedSnapshot.profile ?? null);
        setRole(cachedSnapshot.role ?? null);
        setProfileLoaded(true);
      } else {
        cachedSnapshotRef.current = null;
        writeAuthSnapshot(null);
        void authSignOut({ scope: 'local' }).catch(() => {});
        setSession(null);
        setUser(null);
        setProfile(null);
        setRole(null);
        setProfileLoaded(true);
      }

      clearTimeout(timeout);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mountedRef.current) return;

        if (event === 'INITIAL_SESSION') return;

        const currentSession = sessionRef.current;
        const currentUser = userRef.current;

        const sessionChanged = session?.access_token !== currentSession?.access_token;
        const userChanged = session?.user?.id !== currentUser?.id;

        if (sessionChanged || userChanged) {
          setSession(session);
          setUser(session?.user ?? null);
        }

        if (event === 'SIGNED_OUT') {
          if (isOffline() && cachedSnapshotRef.current?.user) {
            setSession(cachedSnapshotRef.current.session ?? null);
            setUser(cachedSnapshotRef.current.user ?? null);
            setProfile(cachedSnapshotRef.current.profile ?? null);
            setRole(cachedSnapshotRef.current.role ?? null);
            setProfileLoaded(true);
            setLoading(false);
            return;
          }

          cachedSnapshotRef.current = null;
          writeAuthSnapshot(null);
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem('vc-query-cache:v1');
          }
          setSession(null);
          setUser(null);
          setProfile(null);
          setRole(null);
          setProfileLoaded(true);
          setLoading(false);
          return;
        }

        if (session?.user) {
          if (userChanged || !profileRef.current) {
            setTimeout(() => {
              if (mountedRef.current && userRef.current?.id === session.user.id) {
                fetchProfile(session.user.id);
              }
            }, 1200);
          }
          setLoading(false);
          return;
        }

        setProfile(null);
        setRole(null);
        setProfileLoaded(true);
        setLoading(false);
      }
    );

    return () => {
      mountedRef.current = false;
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, [fetchProfile, setSession, setUser, setProfile, setRole, handleInvalidSession]);

  // ================= WINDOW FOCUS & VISIBILITY RE-VERIFICATION =================
  useEffect(() => {
    const PROFILE_REVERIFY_COOLDOWN_MS = 30_000;

    const handleReverify = () => {
      if (isOffline() || !userRef.current?.id) return;
      const now = Date.now();
      if (now - lastProfileReverifyAtRef.current < PROFILE_REVERIFY_COOLDOWN_MS) return;
      lastProfileReverifyAtRef.current = now;
      void fetchProfile(userRef.current.id);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleReverify();
      }
    };

    window.addEventListener('focus', handleReverify);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', handleReverify);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchProfile]);

  // ================= SIGN UP =================
  const signUp = useCallback(async ({
    fullName,
    mobileNumber,
    password,
    email,
    gender,
    villageId,
  }: SignUpData) => {
    try {
      const normalizedMobile = normalizeMobileNumber(mobileNumber);
      const normalizedEmail = normalizeEmail(email);

      if (normalizedMobile.length !== 10) {
        return { error: new Error('Enter valid 10 digit mobile number') };
      }

      if (!normalizedEmail) {
        return { error: new Error('Email is required for password reset') };
      }

      const { data: duplicateData, error: duplicateError } = await (supabase as any).rpc(
        'signup_identifier_exists',
        {
          _email: normalizedEmail,
          _mobile_number: normalizedMobile,
        }
      );

      if (duplicateError) return { error: duplicateError };

      const duplicate = Array.isArray(duplicateData) ? duplicateData[0] : duplicateData;

      if (duplicate?.email_exists) {
        return { error: new Error('Email is already registered') };
      }

      if (duplicate?.mobile_exists) {
        return { error: new Error('Mobile number is already registered') };
      }

      // Always use mobile-based synthetic email as primary auth identifier for reliable mobile+password login
      const authEmail = `${normalizedMobile}@villageconnect.app`;

      // 1ÃƒÂ¯Ã‚Â¸Ã‚ÂÃƒÂ¢Ã†â€™Ã‚Â£ CREATE AUTH USER
      const { data, error } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            mobile_number: normalizedMobile,
            real_email: normalizedEmail,
            gender: gender ?? null,
            village_id: villageId,
          },
        },
      });

      if (error) return { error: friendlySignUpError(error) };

      const user = data.user;

      if (!user) {
        return { error: new Error('User not created') };
      }

      // 2ÃƒÂ¯Ã‚Â¸Ã‚ÂÃƒÂ¢Ã†â€™Ã‚Â£ INSERT PROFILE (ÃƒÂ°Ã…Â¸Ã¢â‚¬ÂÃ‚Â¥ CRITICAL FIX)
      const { error: profileError } = await supabase
        .from('profiles')
        .upsert({
          user_id: user.id,
          full_name: fullName.trim(),
          mobile_number: normalizedMobile,
          email: normalizedEmail,
          gender: gender ?? null,
          village_id: villageId,
          status: 'pending',
        }, {
          onConflict: 'user_id',
        });

      if (profileError) return { error: friendlySignUpError(profileError) };

      await sendPushNotification({
        villageId,
        title: 'New registration',
        message: `${fullName.trim() || 'A new member'} is waiting for approval.`,
        type: 'new_registration',
        actionUrl: '/admin/users',
        referenceId: user.id,
        excludeUserId: user.id,
        audience: 'registration_admins',
      }).catch((pushError) => {
        console.error('New registration push failed', pushError);
      });

      // 3ÃƒÂ¯Ã‚Â¸Ã‚ÂÃƒÂ¢Ã†â€™Ã‚Â£ ASSIGN DEFAULT ROLE
      const { error: roleError } = await supabase
        .from('user_roles')
        .insert({
          user_id: user.id,
          role: 'user',
          village_id: villageId,
        });

      if (roleError) return { error: roleError };

      return { error: null };
    } catch (err) {
      return { error: err as Error };
    }
  }, []);

  // ================= SIGN IN =================
  const signIn = useCallback(async (identifier: string, password: string) => {
    try {
      const cleanInput = (identifier || '').trim();
      const normalizedMobile = normalizeMobileNumber(cleanInput);
      const isMobile = normalizedMobile.length === 10 && !cleanInput.includes('@');

      const primaryEmail = isMobile
        ? `${normalizedMobile}@villageconnect.app`
        : cleanInput.toLowerCase();

      let { data, error } =
        await supabase.auth.signInWithPassword({
          email: primaryEmail,
          password,
        });

      // If mobile login failed with invalid credentials, check if user was registered with real email (legacy fallback)
      if (error && isMobile) {
        try {
          const { data: realEmail } = await (supabase as any).rpc('get_login_email_by_mobile', {
            _mobile_number: normalizedMobile,
          });

          if (realEmail && typeof realEmail === 'string' && realEmail.trim().toLowerCase() !== primaryEmail) {
            const fallbackResult = await supabase.auth.signInWithPassword({
              email: realEmail.trim().toLowerCase(),
              password,
            });
            if (!fallbackResult.error) {
              data = fallbackResult.data;
              error = null;
            }
          }
        } catch {
          // Fallback failed or RPC not present
        }

        // Direct table lookup fallback if RPC is not present or failed
        if (error) {
          try {
            const { data: profileRow } = await supabase
              .from('profiles')
              .select('email')
              .eq('mobile_number', normalizedMobile)
              .maybeSingle();

            if (profileRow?.email && profileRow.email.trim().toLowerCase() !== primaryEmail) {
              const fallbackResult = await supabase.auth.signInWithPassword({
                email: profileRow.email.trim().toLowerCase(),
                password,
              });
              if (!fallbackResult.error) {
                data = fallbackResult.data;
                error = null;
              }
            }
          } catch {
            // Table fallback failed
          }
        }
      }

      // If user entered email directly on login page, but their auth account uses <mobile>@villageconnect.app
      if (error && !isMobile && cleanInput.includes('@')) {
        try {
          const { data: profileInfo } = await (supabase as any).rpc('get_password_reset_info', {
            _email: cleanInput.toLowerCase(),
          });
          const targetMobile = Array.isArray(profileInfo) ? profileInfo[0]?.mobile_number : profileInfo?.mobile_number;
          if (targetMobile) {
            const cleanDigits = targetMobile.replace(/\D/g, '');
            const mob = cleanDigits.length > 10 ? cleanDigits.slice(-10) : cleanDigits;
            const mobileEmail = mob + '@villageconnect.app';
            const fallbackResult = await supabase.auth.signInWithPassword({
              email: mobileEmail,
              password,
            });
            if (!fallbackResult.error) {
              data = fallbackResult.data;
              error = null;
            }
          }
        } catch {
          // Keep original error
        }

        // Direct table lookup fallback if RPC is not present
        if (error) {
          try {
            const { data: profileRow } = await supabase
              .from('profiles')
              .select('mobile_number')
              .eq('email', cleanInput.toLowerCase())
              .maybeSingle();

            if (profileRow?.mobile_number) {
              const cleanDigits = profileRow.mobile_number.replace(/\D/g, '');
              const mob = cleanDigits.length > 10 ? cleanDigits.slice(-10) : cleanDigits;
              if (mob.length === 10) {
                const mobileEmail = mob + '@villageconnect.app';
                const fallbackResult = await supabase.auth.signInWithPassword({
                  email: mobileEmail,
                  password,
                });
                if (!fallbackResult.error) {
                  data = fallbackResult.data;
                  error = null;
                }
              }
            }
          } catch {}
        }
      }

      if (error) {
        if (error.message?.toLowerCase().includes('email not confirmed')) {
          return { error: new Error('Your account email is not confirmed. Contact admin.') };
        }
        return { error };
      }

      if (data.user) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('status')
          .eq('user_id', data.user.id)
          .maybeSingle();

        if (profileData?.status === 'pending') {
          await authSignOut();
          return { error: new Error('Account pending admin approval') };
        }

        if (profileData?.status === 'banned') {
          await authSignOut();
          return { error: new Error('Account banned') };
        }

        if (profileData?.status === 'suspended') {
          await authSignOut();
          return { error: new Error('Account suspended') };
        }
      }

      return { error: null };
    } catch (err) {
      return { error: err as Error };
    }
  }, []);

  // ================= SIGN OUT =================
  const signOut = useCallback(async () => {
    try {
      if (user?.id) {
        await supabase
          .from('profiles')
          .update({ last_seen_at: '1970-01-01T00:00:00Z' })
          .eq('user_id', user.id);
      }
      await authSignOut();
    } catch (e) {
      console.error('Error resetting active status on logout:', e);
    } finally {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('vc-query-cache:v1');
        window.dispatchEvent(new CustomEvent('vc:clear-query-cache'));
      }
      cachedSnapshotRef.current = null;
      writeAuthSnapshot(null);
      setUser(null);
      setSession(null);
      setProfile(null);
      setRole(null);
      setProfileLoaded(false);
    }
  }, [user?.id]);

  const value = useMemo(
    () => ({
      user,
      session,
      profile,
      role,
      loading,
      profileLoaded,
      signUp,
      signIn,
      signOut,
      refreshProfile,
    }),
    [user, session, profile, role, loading, profileLoaded, signUp, signIn, signOut, refreshProfile]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
