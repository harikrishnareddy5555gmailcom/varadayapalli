import { describe, expect, it } from 'vitest';
import { VME_VERSION, getEngineInfo } from './index.js';

describe('media-engine foundation smoke test', () => {
  it('exports version string', () => {
    expect(VME_VERSION).toBe('1.0.0');
  });

  it('returns engine info', () => {
    const info = getEngineInfo();
    expect(info.name).toBe('Universal Media Engine');
    expect(info.version).toBe('1.0.0');
  });
});
