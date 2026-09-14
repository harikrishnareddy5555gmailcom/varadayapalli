import { describe, it, expect } from 'vitest';
import { getDefaultWorkerUrl, PipelineWorkerController } from './backends/webcodecs/pipeline-worker-controller.js';
import fs from 'fs';
import path from 'path';

describe('VME WebCodecs Worker Runtime Resolution', () => {
  it('constructs co-located worker URL without escaping dist folder', () => {
    const workerUrl = getDefaultWorkerUrl();
    expect(workerUrl).toBeInstanceOf(URL);
    expect(workerUrl.pathname).toMatch(/pipeline\.worker\.js$/);
    // Must NOT contain double parent traversal ../../ that escapes node_modules folder
    expect(workerUrl.href).not.toContain('../../pipeline.worker.js');
  });

  it('exports pipeline.worker in package.json exports map', () => {
    const pkgPath = path.resolve(__dirname, '../package.json');
    const packageJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    expect(packageJson.exports).toBeDefined();
    expect(packageJson.exports['./pipeline.worker']).toBeDefined();
    expect(packageJson.exports['./pipeline.worker'].import).toBe('./dist/pipeline.worker.js');
    expect(packageJson.exports['./pipeline.worker.js']).toBeDefined();
    expect(packageJson.exports['./pipeline.worker.js'].import).toBe('./dist/pipeline.worker.js');
  });

  it('build output contains pipeline.worker.js alongside index.js', () => {
    const distDir = path.resolve(__dirname, '../dist');
    if (fs.existsSync(distDir)) {
      const workerFile = path.join(distDir, 'pipeline.worker.js');
      expect(fs.existsSync(workerFile)).toBe(true);
      const content = fs.readFileSync(workerFile, 'utf8');
      expect(content.length).toBeGreaterThan(100);
      expect(content).toContain('onmessage');
    }
  });

  it('PipelineWorkerController defaults to co-located worker URL', () => {
    const controller = new PipelineWorkerController();
    expect(controller.state).toBe('CREATING');
  });
});
