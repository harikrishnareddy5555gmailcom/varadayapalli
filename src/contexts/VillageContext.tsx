import React, { createContext, useCallback, useContext, useEffect, useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabaseService';
import { getActiveVillages } from '@/services/villageDataService';
import type { Database } from '@/integrations/supabase/types';

type Village = Database['public']['Tables']['villages']['Row'];
const CURRENT_VILLAGE_STORAGE_KEY = 'vc-current-village:v1';

function readStoredVillage(): Village | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(CURRENT_VILLAGE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Village;
  } catch {
    window.localStorage.removeItem(CURRENT_VILLAGE_STORAGE_KEY);
    return null;
  }
}

function writeStoredVillage(village: Village | null) {
  if (typeof window === 'undefined') return;

  if (!village) {
    window.localStorage.removeItem(CURRENT_VILLAGE_STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(CURRENT_VILLAGE_STORAGE_KEY, JSON.stringify(village));
}

interface VillageContextType {
  currentVillage: Village | null;
  villages: Village[];
  loading: boolean;
  setCurrentVillage: (v: Village) => void;
  refreshVillage: () => Promise<void>;
}

const VillageContext = createContext<VillageContextType | undefined>(undefined);

export const VillageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentVillage, setCurrentVillageState] = useState<Village | null>(() => readStoredVillage());
  const queryClient = useQueryClient();

  const setCurrentVillage = useCallback((village: Village) => {
    setCurrentVillageState(village);
    writeStoredVillage(village);
  }, []);

  useEffect(() => {
    writeStoredVillage(currentVillage);
  }, [currentVillage]);

  const { data: villages = [], isLoading } = useQuery({
    queryKey: ['villages'],
    initialData: () => {
      const stored = readStoredVillage();
      return stored ? [stored] : undefined;
    },
    staleTime: 10 * 60_000,
    queryFn: getActiveVillages,
  });

  useEffect(() => {
    if (!villages.length) return;

    if (currentVillage) {
      const matchingVillage = villages.find((v) => v.id === currentVillage.id);
      if (matchingVillage) {
        setCurrentVillageState((prev) => {
          if (!prev) return matchingVillage;
          const hasChanged =
            prev.app_version !== matchingVillage.app_version ||
            prev.app_download_url !== matchingVillage.app_download_url ||
            prev.name !== matchingVillage.name ||
            prev.updated_at !== matchingVillage.updated_at;
          return hasChanged ? matchingVillage : prev;
        });
        return;
      }
    }

    setCurrentVillage(villages[0]);
  }, [currentVillage, setCurrentVillage, villages]);

  const refreshVillage = useCallback(async () => {
    const result = await queryClient.fetchQuery({
      queryKey: ['villages'],
      queryFn: getActiveVillages,
    });
    if (currentVillage && result) {
      const updated = (result as Village[]).find(v => v.id === currentVillage.id);
      if (updated) setCurrentVillage(updated);
    }
  }, [currentVillage, queryClient, setCurrentVillage]);

  const isVillageLoading = (!currentVillage && villages.length === 0) || (isLoading && !currentVillage);

  const value = useMemo(() => ({
    currentVillage,
    villages,
    loading: isVillageLoading,
    setCurrentVillage,
    refreshVillage,
  }), [currentVillage, villages, isVillageLoading, setCurrentVillage, refreshVillage]);

  return (
    <VillageContext.Provider value={value}>
      {children}
    </VillageContext.Provider>
  );
};

export const useVillage = () => {
  const ctx = useContext(VillageContext);
  if (!ctx) throw new Error('useVillage must be used within VillageProvider');
  return ctx;
};
