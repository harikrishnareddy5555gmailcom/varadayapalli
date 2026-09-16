import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  signInWithPassword,
  signOut,
  getSession,
  getUser,
  onAuthStateChange,
  updateUser,
  verifyOtp,
  normalizeMobileNumber,
  toSyntheticEmail,
  isSyntheticEmail,
  toApplicationUser,
} from '../services/authService';
import { supabase } from '../services/supabaseService';

describe('authService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('signInWithPassword', () => {
    it('delegates to supabase.auth.signInWithPassword with exact credentials', async () => {
      const mockResult = {
        data: {
          user: { id: 'user-123', email: '9876543210@villageconnect.app' },
          session: { access_token: 'token-abc' },
        },
        error: null,
      };

      const spy = vi.spyOn(supabase.auth, 'signInWithPassword').mockResolvedValue(mockResult as any);

      const result = await signInWithPassword({
        email: '9876543210@villageconnect.app',
        password: 'securePassword123',
      });

      expect(spy).toHaveBeenCalledWith({
        email: '9876543210@villageconnect.app',
        password: 'securePassword123',
      });
      expect(result).toEqual(mockResult);
    });

    it('returns error when auth fails', async () => {
      const mockError = new Error('Invalid login credentials');
      vi.spyOn(supabase.auth, 'signInWithPassword').mockResolvedValue({
        data: { user: null, session: null },
        error: mockError,
      } as any);

      const result = await signInWithPassword({
        email: 'bad@example.com',
        password: 'wrong',
      });

      expect(result.error).toEqual(mockError);
      expect(result.data.user).toBeNull();
    });
  });

  describe('signOut', () => {
    it('delegates to supabase.auth.signOut without options', async () => {
      const spy = vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null });

      const result = await signOut();

      expect(spy).toHaveBeenCalledWith(undefined);
      expect(result).toEqual({ error: null });
    });

    it('delegates to supabase.auth.signOut with scope option', async () => {
      const spy = vi.spyOn(supabase.auth, 'signOut').mockResolvedValue({ error: null });

      const result = await signOut({ scope: 'local' });

      expect(spy).toHaveBeenCalledWith({ scope: 'local' });
      expect(result).toEqual({ error: null });
    });
  });

  describe('getSession', () => {
    it('delegates to supabase.auth.getSession and returns session data', async () => {
      const mockSession = {
        data: {
          session: { access_token: 'test-token', user: { id: 'u1' } },
        },
        error: null,
      };

      const spy = vi.spyOn(supabase.auth, 'getSession').mockResolvedValue(mockSession as any);

      const result = await getSession();

      expect(spy).toHaveBeenCalled();
      expect(result).toEqual(mockSession);
    });
  });

  describe('getUser', () => {
    it('delegates to supabase.auth.getUser', async () => {
      const mockUser = {
        data: { user: { id: 'u1', email: 'test@example.com' } },
        error: null,
      };

      const spy = vi.spyOn(supabase.auth, 'getUser').mockResolvedValue(mockUser as any);

      const result = await getUser();

      expect(spy).toHaveBeenCalled();
      expect(result).toEqual(mockUser);
    });
  });

  describe('onAuthStateChange', () => {
    it('delegates callback to supabase.auth.onAuthStateChange', () => {
      const mockSubscription = {
        data: {
          subscription: { unsubscribe: vi.fn(), id: 'sub-1', callback: vi.fn() },
        },
      };

      const spy = vi.spyOn(supabase.auth, 'onAuthStateChange').mockReturnValue(mockSubscription as any);
      const callback = vi.fn();

      const result = onAuthStateChange(callback);

      expect(spy).toHaveBeenCalledWith(callback);
      expect(result).toEqual(mockSubscription);
    });
  });

  describe('updateUser', () => {
    it('delegates to supabase.auth.updateUser', async () => {
      const mockResponse = {
        data: { user: { id: 'u1' } },
        error: null,
      };

      const spy = vi.spyOn(supabase.auth, 'updateUser').mockResolvedValue(mockResponse as any);

      const result = await updateUser({ password: 'newPassword123' });

      expect(spy).toHaveBeenCalledWith({ password: 'newPassword123' });
      expect(result).toEqual(mockResponse);
    });
  });

  describe('verifyOtp', () => {
    it('delegates to supabase.auth.verifyOtp', async () => {
      const mockResponse = {
        data: { user: { id: 'u1' }, session: { access_token: 'abc' } },
        error: null,
      };

      const spy = vi.spyOn(supabase.auth, 'verifyOtp').mockResolvedValue(mockResponse as any);

      const result = await verifyOtp({
        token_hash: 'hash-123',
        type: 'recovery',
      });

      expect(spy).toHaveBeenCalledWith({
        token_hash: 'hash-123',
        type: 'recovery',
      });
      expect(result).toEqual(mockResponse);
    });
  });

  describe('Synthetic Email Contract & ApplicationUser (Phase 1F)', () => {
    it('normalizes mobile numbers by stripping non-digits and truncating to 10 digits', () => {
      expect(normalizeMobileNumber('98765-43210')).toBe('9876543210');
      expect(normalizeMobileNumber('9876543210123')).toBe('9876543210');
      expect(normalizeMobileNumber('(987) 654 3210')).toBe('9876543210');
    });

    it('formats normalized mobile numbers into canonical synthetic email', () => {
      expect(toSyntheticEmail('9876543210')).toBe('9876543210@villageconnect.app');
      expect(toSyntheticEmail('98765-43210')).toBe('9876543210@villageconnect.app');
    });

    it('validates synthetic emails', () => {
      expect(isSyntheticEmail('9876543210@villageconnect.app')).toBe(true);
      expect(isSyntheticEmail('user@example.com')).toBe(false);
      expect(isSyntheticEmail('123@villageconnect.app')).toBe(false);
    });

    it('maps provider User to provider-neutral ApplicationUser', () => {
      const mockSupabaseUser = {
        id: 'usr-456',
        email: '9876543210@villageconnect.app',
        user_metadata: {
          full_name: 'Harikrishna Reddy',
          mobile_number: '9876543210',
        },
      } as any;

      const appUser = toApplicationUser(mockSupabaseUser);
      expect(appUser).toEqual({
        id: 'usr-456',
        email: '9876543210@villageconnect.app',
        mobileNumber: '9876543210',
        fullName: 'Harikrishna Reddy',
      });
    });

    it('returns null when toApplicationUser receives null', () => {
      expect(toApplicationUser(null)).toBeNull();
    });
  });
});

