/**
 * Universal Media Engine (VME) - Real-Media Fixture Harness (VME-2B / VME-2D)
 * Provides deterministic discovery, loading, and availability gating for external real MP4 media fixtures.
 * Supports arbitrary filenames in `fixtures/real/` and `process.env.VME_REAL_FIXTURE_PATH`.
 * Cleanly separates analytical size category from benchmark fixture role.
 * Does NOT fabricate files or mock missing fixtures.
 */

export type FixtureClassification =
  | 'SYNTHETIC'
  | 'REAL_CAMERA_720P'
  | 'REAL_CAMERA_1080P_60FPS'
  | 'REAL_LONG_AUDIO_SYNC'
  | 'REAL_79MB_REFERENCE'
  | 'TINY'
  | 'SMALL'
  | 'MEDIUM'
  | 'LIGHT'
  | 'LARGE'
  | 'VERY_LARGE'
  | 'STRESS'
  | 'EXTERNAL_UNKNOWN';

export type FixtureSizeCategory =
  | 'TINY'       // < 1 MB
  | 'SMALL'      // 1 - 10 MB
  | 'MEDIUM'     // 10 - 30 MB
  | 'LIGHT'      // 30 - 100 MB (e.g. 79.79 MB reference belongs to LIGHT size category)
  | 'LARGE'      // 100 - 500 MB
  | 'VERY_LARGE' // 500 MB - 1 GB
  | 'STRESS'     // 1 GB+
  | 'UNKNOWN';

export type FixtureRole =
  | 'REFERENCE_79MB'
  | 'GENERIC_EXTERNAL';

export interface FixtureDescriptor {
  readonly fixtureName: string;
  readonly classification: FixtureClassification;
  readonly sizeCategory?: FixtureSizeCategory | undefined;
  readonly fixtureRole?: FixtureRole | undefined;
  readonly isAvailable: boolean;
  readonly path?: string | undefined;
  readonly sizeBytes?: number | undefined;
}

export class RealMediaFixtureHarness {
  static readonly DEFAULT_FIXTURE_DIR = 'fixtures/real' as const;

  static readonly KNOWN_79MB_NAMES = [
    '79_79mb_real_fixture.mp4',
    '79.79mb_real_fixture.mp4',
    'real_79mb.mp4',
    'fixture_79_79mb.mp4',
    '79_79mb_reference.mp4',
  ] as const;

  /** Reference 79.79 MB byte size: ~83,665,800 bytes */
  static readonly REFERENCE_79MB_BYTES = 83665800;

  static getStandardFixtureDirectory(): string {
    return this.DEFAULT_FIXTURE_DIR;
  }

  static getEnvironmentFixturePath(): string | undefined {
    if (typeof process !== 'undefined' && process.env && process.env.VME_REAL_FIXTURE_PATH) {
      const p = process.env.VME_REAL_FIXTURE_PATH.trim();
      return p.length > 0 ? p : undefined;
    }
    return undefined;
  }

  static isSupportedMediaExtension(filename: string): boolean {
    const lower = filename.toLowerCase().trim();
    return lower.endsWith('.mp4');
  }

  static isKnown79MbFixture(name: string, sizeBytes?: number): boolean {
    const lower = name.toLowerCase();
    const matchesName = this.KNOWN_79MB_NAMES.some(
      (n) => lower.includes(n) || lower.includes('79_79') || lower.includes('79.79'),
    );
    if (matchesName) {
      return true;
    }
    if (sizeBytes !== undefined && sizeBytes > 0) {
      // 79.79 MB is ~83.66 MB ± 500 KB
      return Math.abs(sizeBytes - this.REFERENCE_79MB_BYTES) < 500000;
    }
    return false;
  }

  static classifySizeCategory(sizeBytes?: number): FixtureSizeCategory {
    if (sizeBytes === undefined || sizeBytes <= 0) {
      return 'UNKNOWN';
    }

    const MB = 1024 * 1024;
    if (sizeBytes < 1 * MB) {
      return 'TINY';
    }
    if (sizeBytes < 10 * MB) {
      return 'SMALL';
    }
    if (sizeBytes < 30 * MB) {
      return 'MEDIUM';
    }
    if (sizeBytes < 100 * MB) {
      return 'LIGHT';
    }
    if (sizeBytes < 500 * MB) {
      return 'LARGE';
    }
    if (sizeBytes < 1024 * MB) {
      return 'VERY_LARGE';
    }
    return 'STRESS';
  }

  static classifyFixtureRole(fixtureName: string, sizeBytes?: number): FixtureRole {
    if (this.isKnown79MbFixture(fixtureName, sizeBytes)) {
      return 'REFERENCE_79MB';
    }
    return 'GENERIC_EXTERNAL';
  }

  static classify(fixtureName: string, sizeBytes?: number): FixtureClassification {
    const lower = fixtureName.toLowerCase();
    if (lower.includes('synthetic') || lower.includes('canary_test') || lower.includes('generated')) {
      return 'SYNTHETIC';
    }
    if (this.isKnown79MbFixture(lower, sizeBytes)) {
      return 'REAL_79MB_REFERENCE';
    }
    if (lower.includes('1080p') || lower.includes('60fps')) {
      return 'REAL_CAMERA_1080P_60FPS';
    }
    if (lower.includes('720p')) {
      return 'REAL_CAMERA_720P';
    }
    if (lower.includes('long') || lower.includes('drift')) {
      return 'REAL_LONG_AUDIO_SYNC';
    }
    return 'EXTERNAL_UNKNOWN';
  }

  static getDescriptor(fixtureName: string, availablePath?: string, sizeBytes?: number): FixtureDescriptor {
    const classification = this.classify(fixtureName, sizeBytes);
    const sizeCategory = this.classifySizeCategory(sizeBytes);
    const fixtureRole = this.classifyFixtureRole(fixtureName, sizeBytes);
    const isAvailable = Boolean(availablePath && sizeBytes && sizeBytes > 0);

    return {
      fixtureName,
      classification,
      sizeCategory,
      fixtureRole,
      isAvailable,
      ...(availablePath ? { path: availablePath } : {}),
      ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    };
  }

  static get79MbFixtureStatus(discoveredPath?: string, sizeBytes?: number): {
    readonly isAvailable: boolean;
    readonly status: 'AVAILABLE' | 'NOT AVAILABLE';
    readonly descriptor: FixtureDescriptor;
  } {
    const envPath = this.getEnvironmentFixturePath();
    const effectivePath = discoveredPath ?? (envPath && this.isKnown79MbFixture(envPath) ? envPath : undefined);
    const descriptor = this.getDescriptor('79_79mb_real_fixture.mp4', effectivePath, sizeBytes);
    return {
      isAvailable: descriptor.isAvailable,
      status: descriptor.isAvailable ? 'AVAILABLE' : 'NOT AVAILABLE',
      descriptor,
    };
  }
}
