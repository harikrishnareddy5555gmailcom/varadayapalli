/**
 * villageDataService.ts — Phase 1C Safe Database Portability Abstraction
 *
 * Domain data access boundary for `villages` entity.
 *
 * Design:
 *   React Component / Context
 *             ↓
 *     villageDataService
 *             ↓
 *   Current Provider: Supabase Client (authenticated, respecting RLS)
 *
 * This provides a clean seam for future database/backend migration without
 * altering component logic or breaking query semantics.
 */

import { supabase } from '@/services/supabaseService';
import type { Database } from '@/integrations/supabase/types';

export type VillageRow = Database['public']['Tables']['villages']['Row'];
export type VillageUpdate = Database['public']['Tables']['villages']['Update'];

export interface VillageSummary {
  id: string;
  name: string;
}

/**
 * Fetch all active villages ordered alphabetically by name.
 * Respects RLS (public read allowed on active villages).
 */
export async function getActiveVillages(): Promise<VillageRow[]> {
  const { data, error } = await supabase
    .from('villages')
    .select('*')
    .eq('is_active', true)
    .order('name');

  if (error) throw error;
  return data ?? [];
}

/**
 * Fetch minimal village summary (id and name) for registration/selection dropdowns.
 */
export async function getVillageSummaries(): Promise<VillageSummary[]> {
  const { data, error } = await supabase
    .from('villages')
    .select('id, name');

  if (error) throw error;
  return data ?? [];
}

/**
 * Update a village record by id.
 * Respects RLS (requires admin role for the village).
 */
export async function updateVillage(
  id: string,
  updates: VillageUpdate
): Promise<void> {
  const { error } = await supabase
    .from('villages')
    .update(updates)
    .eq('id', id);

  if (error) throw error;
}
