/**
 * authService.ts â€” Phase 1D Safe Authentication Portability Abstraction
 *
 * Authentication service boundary around the authentication provider.
 *
 * Design:
 *   React Components / Context (AuthContext, ResetPasswordPage, etc.)
 *             â†“
 *        authService
 *             â†“
 *   Current Provider: Supabase Auth (authenticated client)
 *
 * Principle: ADD ABSTRACTION; DON'T REPLACE WORKING AUTHENTICATION.
 *
 * All functions delegate directly to the underlying Supabase Auth client,
 * maintaining identical signatures, return types, and error structures.
 */

import { supabase } from '@/services/supabaseService';
import type {
  Session,
  User,
  AuthChangeEvent,
  AuthResponse,
  UserResponse,
  VerifyOtpParams,
  UserAttributes,
} from '@supabase/supabase-js';

export interface SignInCredentials {
  email: string;
  password: string;
}

export interface SignOutParams {
  scope?: 'global' | 'local' | 'others';
}

/**
 * Sign in using email and password against the auth provider.
 */
export async function signInWithPassword(credentials: SignInCredentials): Promise<AuthResponse> {
  return await supabase.auth.signInWithPassword(credentials);
}

/**
 * Sign out the current user session.
 */
export async function signOut(options?: SignOutParams): Promise<{ error: Error | null }> {
  return await supabase.auth.signOut(options);
}

/**
 * Retrieve the current active session.
 */
export async function getSession(): Promise<{ data: { session: Session | null }; error: Error | null }> {
  return await supabase.auth.getSession();
}

/**
 * Retrieve the current authenticated user.
 */
export async function getUser(): Promise<UserResponse> {
  return await supabase.auth.getUser();
}

/**
 * Listen to auth state changes.
 */
export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
) {
  return supabase.auth.onAuthStateChange(callback);
}

/**
 * Update user attributes (e.g., password).
 */
export async function updateUser(attributes: UserAttributes): Promise<UserResponse> {
  return await supabase.auth.updateUser(attributes);
}

/**
 * Verify OTP (e.g., password recovery token).
 */
export async function verifyOtp(params: VerifyOtpParams): Promise<AuthResponse> {
  return await supabase.auth.verifyOtp(params);
}

/**
 * Provider-Neutral Application User Model (Phase 1F)
 */
export interface ApplicationUser {
  id: string;
  email?: string | null;
  mobileNumber?: string | null;
  fullName?: string | null;
}

/**
 * Normalizes a mobile number string to standard 10 digits.
 */
export function normalizeMobileNumber(value: string): string {
  const digits = (value || '').replace(/\D/g, '');
  if (digits.length > 10) {
    return digits.slice(0, 10);
  }
  return digits;
}

/**
 * Constructs the canonical synthetic email format for mobile authentication.
 */
export function toSyntheticEmail(mobileNumber: string): string {
  const normalized = normalizeMobileNumber(mobileNumber);
  return `${normalized}@villageconnect.app`;
}

/**
 * Validates whether an email matches the canonical synthetic format.
 */
export function isSyntheticEmail(email: string): boolean {
  return /^\d{10}@villageconnect\.app$/i.test(email.trim());
}

/**
 * Converts a provider-specific User object into the provider-neutral ApplicationUser.
 */
export function toApplicationUser(user: User | null): ApplicationUser | null {
  if (!user) return null;
  const rawEmail = user.email ?? null;
  const metadata = (user.user_metadata || {}) as Record<string, any>;
  const mobile = metadata.mobile_number || (rawEmail && isSyntheticEmail(rawEmail) ? rawEmail.split('@')[0] : null);
  return {
    id: user.id,
    email: rawEmail,
    mobileNumber: mobile,
    fullName: metadata.full_name ?? null,
  };
}

