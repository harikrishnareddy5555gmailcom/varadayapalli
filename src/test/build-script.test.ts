import { describe, expect, it } from 'vitest';

import { sanitizeBuildArgs } from '../../scripts/build.mjs';

describe('sanitizeBuildArgs', () => {
  it('ignores the stray passed token from npm run build passed', () => {
    expect(sanitizeBuildArgs(['passed'])).toEqual([]);
  });

  it('ignores the trailing-period variant from terminal history', () => {
    expect(sanitizeBuildArgs(['passed.'])).toEqual([]);
  });

  it('keeps real Vite build options intact', () => {
    expect(sanitizeBuildArgs(['--mode', 'production'])).toEqual(['--mode', 'production']);
  });
});
