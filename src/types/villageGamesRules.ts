// ─── Village Games Rules Engine Types & Presets ────────────────────────────

export interface VillageCricketRules {
  playersPerTeam: number;            // 1 to 25 (e.g. 1 solo, 6, 7, 8, 11)
  ballsPerOver: number;              // 4, 5, or 6 (default: 6)
  maxOversPerBowler?: number;        // e.g. 2, 3
  widePoints: number;                // 1, 2, or more
  wideReball: boolean;               // whether wide delivery must be re-bowled
  consecutiveWideLimit: number;      // 0 = disabled; 2 = two continuous wides; 3 = three continuous wides
  consecutiveWideAction: 'out' | 'penalty_point' | 'none'; // what happens when continuous wides reached
  noBallPoints: number;              // 1, 2, etc.
  noBallReball: boolean;
  noBallFreeHit: boolean;
  allowLegByes: boolean;             // false in village gully cricket (bat only)
  wicketPenaltyRuns: number;         // e.g. 0 standard, or -5 in box cricket
  lastManStanding: boolean;          // true if last batter can bat solo (1 player team or single remaining batter)
}

export interface VillageKabaddiRules {
  playersPerTeam: number;            // 2, 3, 4, 5, 6, 7, 8, 10, or custom
  raidTimerSeconds: number;          // 0 (unlimited), 15, 20, 25, 30, 45
  bonusPointEnabled: boolean;        // true = bonus line active, false = mud ground rule (no bonus)
  minDefendersForBonus: number;      // 5, 6, 7
  superTackleEnabled: boolean;       // true/false
  superTackleDefenders: number;      // 2 or 3
  superTacklePoints: number;         // 2 or 3
  allOutPoints: number;              // 2 or 3
  doOrDieEnabled: boolean;           // true/false
  doOrDieThreshold: 2 | 3;           // 2 empty raids -> 3rd DOD, or 3 empty raids -> 4th DOD
  customPlayerCount?: number | null; // direct numeric hand-written player strength
}

export interface VillageVolleyballRules {
  mode: 'single_set' | 'best_of_3' | 'best_of_5';
  pointsPerSet: number;              // 15, 21, 25
  winByTwoPoints: boolean;
}

export interface VillageCustomRules {
  pointButtons: number[];            // e.g. [1, 2, 3, 5, -1]
  targetScoreWins: boolean;
}

export interface VillageAdminDelegation {
  canAdminEditRules?: boolean;       // super admin allows admin to edit village rules live
  canAdminEditBalls?: boolean;       // super admin allows admin to edit ball-by-ball history
  canAdminAdjustScoreDirectly?: boolean; // super admin allows admin direct score +/- overrides
  canAdminManagePlayers?: boolean;   // super admin allows admin to add/remove players without restrictions
  scoringOnlyMode?: boolean;         // restricts admin to only tap score buttons (no team/timer controls)
}

export interface VillageUiTheme {
  accentColor?: string;              // custom tournament color
  layoutStyle?: 'compact' | 'broadcast' | 'minimal';
  soundEffectsEnabled?: boolean;
}

export interface VillageRulesConfig {
  version: 1;
  preset: 'standard' | 'village_box' | 'village_mud' | 'custom';
  customNotes?: string;
  cricket?: Partial<VillageCricketRules>;
  kabaddi?: Partial<VillageKabaddiRules>;
  volleyball?: Partial<VillageVolleyballRules>;
  custom?: Partial<VillageCustomRules>;
  delegation?: Partial<VillageAdminDelegation>;
  uiTheme?: Partial<VillageUiTheme>;
}

export const DEFAULT_CRICKET_RULES: VillageCricketRules = {
  playersPerTeam: 11,
  ballsPerOver: 6,
  maxOversPerBowler: undefined,
  widePoints: 1,
  wideReball: true,
  consecutiveWideLimit: 0,
  consecutiveWideAction: 'none',
  noBallPoints: 1,
  noBallReball: true,
  noBallFreeHit: false,
  allowLegByes: true,
  wicketPenaltyRuns: 0,
  lastManStanding: false,
};

export const DEFAULT_KABADDI_RULES: VillageKabaddiRules = {
  playersPerTeam: 7,
  raidTimerSeconds: 30,
  bonusPointEnabled: true,
  minDefendersForBonus: 6,
  superTackleEnabled: true,
  superTackleDefenders: 3,
  superTacklePoints: 2,
  allOutPoints: 2,
  doOrDieEnabled: true,
  doOrDieThreshold: 2,
};

export const DEFAULT_VOLLEYBALL_RULES: VillageVolleyballRules = {
  mode: 'single_set',
  pointsPerSet: 25,
  winByTwoPoints: true,
};

export const DEFAULT_CUSTOM_RULES: VillageCustomRules = {
  pointButtons: [1, 2, 5, -1],
  targetScoreWins: false,
};

export const DEFAULT_ADMIN_DELEGATION: VillageAdminDelegation = {
  canAdminEditRules: false,
  canAdminEditBalls: true,
  canAdminAdjustScoreDirectly: false,
  canAdminManagePlayers: true,
  scoringOnlyMode: false,
};

export const DEFAULT_UI_THEME: VillageUiTheme = {
  accentColor: undefined,
  layoutStyle: 'compact',
  soundEffectsEnabled: true,
};

export const VILLAGE_RULE_PRESETS: Record<string, { label: string; description: string; config: Partial<VillageRulesConfig> }> = {
  standard: {
    label: 'Standard Official Rules',
    description: 'Full official regulations (ICC 6-ball cricket, PKL 7-player 30s kabaddi).',
    config: {
      preset: 'standard',
      cricket: DEFAULT_CRICKET_RULES,
      kabaddi: DEFAULT_KABADDI_RULES,
    },
  },
  village_box_cricket: {
    label: 'Village Box / Gully Cricket (8 Players)',
    description: '5-ball overs, 8 players, bat-only (no leg byes), 2 consecutive wides = 1 penalty point.',
    config: {
      preset: 'village_box',
      cricket: {
        playersPerTeam: 8,
        ballsPerOver: 5,
        widePoints: 1,
        wideReball: false,
        consecutiveWideLimit: 2,
        consecutiveWideAction: 'penalty_point',
        noBallPoints: 1,
        noBallReball: true,
        noBallFreeHit: true,
        allowLegByes: false,
        wicketPenaltyRuns: 0,
        lastManStanding: false,
      },
    },
  },
  village_cricket_solo_1: {
    label: 'Village Solo / Single Player Cricket (1 Player)',
    description: '1-vs-1 single batter box match. Last man standing enabled (solo batting).',
    config: {
      preset: 'village_box',
      cricket: {
        playersPerTeam: 1,
        ballsPerOver: 6,
        widePoints: 1,
        wideReball: true,
        consecutiveWideLimit: 2,
        consecutiveWideAction: 'penalty_point',
        noBallPoints: 1,
        noBallReball: true,
        noBallFreeHit: true,
        allowLegByes: true,
        wicketPenaltyRuns: 0,
        lastManStanding: true,
      },
    },
  },
  village_mud_kabaddi_2: {
    label: 'Village Mud Kabaddi Duel (2 Players)',
    description: '2-vs-2 direct challenge, 15s raid, no bonus line, sudden death on 2 empty raids.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 2,
        raidTimerSeconds: 15,
        bonusPointEnabled: false,
        superTackleEnabled: false,
        superTackleDefenders: 2,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_mini_kabaddi_3: {
    label: 'Village Mini Kabaddi (3 Players)',
    description: 'Fast 3-vs-3 knockout, 15s raid, no bonus, sudden-death.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 3,
        raidTimerSeconds: 15,
        bonusPointEnabled: false,
        superTackleEnabled: false,
        superTackleDefenders: 2,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_kabaddi_4: {
    label: 'Village 4-vs-4 Kabaddi (4 Players)',
    description: '4-player team, 20s raid, super tackle on 2 defenders, no bonus.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 4,
        raidTimerSeconds: 20,
        bonusPointEnabled: false,
        superTackleEnabled: true,
        superTackleDefenders: 2,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_quick_kabaddi_5: {
    label: 'Village Quick Kabaddi (5 Players)',
    description: 'Short ground 5-vs-5 team, 20s raid, super tackle on 2 defenders.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 5,
        raidTimerSeconds: 20,
        bonusPointEnabled: false,
        superTackleEnabled: true,
        superTackleDefenders: 2,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_mud_kabaddi: {
    label: 'Village Mud Kabaddi (7 Players)',
    description: 'Fast 20-second raid timer, no bonus line, sudden death on 2 empty raids.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 7,
        raidTimerSeconds: 20,
        bonusPointEnabled: false,
        superTackleEnabled: true,
        superTackleDefenders: 3,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_kabaddi_8: {
    label: 'Village Expanded Kabaddi (8 Players)',
    description: 'Extended squad 8-vs-8 format, 30s raid, bonus active on 6+ defenders.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 8,
        raidTimerSeconds: 30,
        bonusPointEnabled: true,
        minDefendersForBonus: 6,
        superTackleEnabled: true,
        superTackleDefenders: 3,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 2,
      },
    },
  },
  village_kabaddi_10: {
    label: 'Village Festival Kabaddi (10 Players)',
    description: '10-vs-10 grand match, 30s raid, bonus active, 3 empty raids DOD threshold.',
    config: {
      preset: 'village_mud',
      kabaddi: {
        playersPerTeam: 10,
        raidTimerSeconds: 30,
        bonusPointEnabled: true,
        minDefendersForBonus: 6,
        superTackleEnabled: true,
        superTackleDefenders: 3,
        superTacklePoints: 2,
        allOutPoints: 2,
        doOrDieEnabled: true,
        doOrDieThreshold: 3,
      },
    },
  },
};

export function parseVillageRules(raw: string | null | undefined): VillageRulesConfig {
  if (!raw || !raw.trim()) {
    return {
      version: 1,
      preset: 'standard',
      cricket: { ...DEFAULT_CRICKET_RULES },
      kabaddi: { ...DEFAULT_KABADDI_RULES },
      volleyball: { ...DEFAULT_VOLLEYBALL_RULES },
      custom: { ...DEFAULT_CUSTOM_RULES },
      delegation: { ...DEFAULT_ADMIN_DELEGATION },
      uiTheme: { ...DEFAULT_UI_THEME },
    };
  }

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.version === 1) {
      return {
        version: 1,
        preset: parsed.preset ?? 'custom',
        customNotes: parsed.customNotes ?? '',
        cricket: { ...DEFAULT_CRICKET_RULES, ...(parsed.cricket ?? {}) },
        kabaddi: { ...DEFAULT_KABADDI_RULES, ...(parsed.kabaddi ?? {}) },
        volleyball: { ...DEFAULT_VOLLEYBALL_RULES, ...(parsed.volleyball ?? {}) },
        custom: { ...DEFAULT_CUSTOM_RULES, ...(parsed.custom ?? {}) },
        delegation: { ...DEFAULT_ADMIN_DELEGATION, ...(parsed.delegation ?? {}) },
        uiTheme: { ...DEFAULT_UI_THEME, ...(parsed.uiTheme ?? {}) },
      };
    }
  } catch {
    // legacy plain text
  }

  return {
    version: 1,
    preset: 'standard',
    customNotes: raw,
    cricket: { ...DEFAULT_CRICKET_RULES },
    kabaddi: { ...DEFAULT_KABADDI_RULES },
    volleyball: { ...DEFAULT_VOLLEYBALL_RULES },
    custom: { ...DEFAULT_CUSTOM_RULES },
    delegation: { ...DEFAULT_ADMIN_DELEGATION },
    uiTheme: { ...DEFAULT_UI_THEME },
  };
}

export function serializeVillageRules(config: VillageRulesConfig): string {
  return JSON.stringify(config);
}
