/**
 * VmeEngineTest.tsx
 *
 * DEVELOPMENT TEST COMPONENT — NOT FOR PRODUCTION USE.
 *
 * This component is an isolated smoke test panel for the VME integration.
 * It does NOT connect to any existing Village upload or compression flow.
 * The existing compressVideoSilent() pipeline is completely unchanged.
 *
 * It must only be rendered inside a dev/debug/admin area.
 * It must never appear in the normal user experience.
 */

import React, { useState, useCallback } from 'react';
import {
  runVmeSmokeTest,
  type VmeSmokeTestResult,
  type WebCodecsCapabilityFlags,
} from '@/services/media/vme-smoke-test';

// ─── Types ────────────────────────────────────────────────────────────────────

type TestStatus = 'idle' | 'running' | 'success' | 'error';

// ─── Sub-components ───────────────────────────────────────────────────────────

interface StatusBadgeProps {
  status: TestStatus;
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const styles: Record<TestStatus, string> = {
    idle: 'vme-badge-idle',
    running: 'vme-badge-running',
    success: 'vme-badge-success',
    error: 'vme-badge-error',
  };

  const labels: Record<TestStatus, string> = {
    idle: '⬜ Not tested',
    running: '⏳ Running…',
    success: '✅ Success',
    error: '❌ Error',
  };

  return (
    <span
      id="vme-status-badge"
      className={`vme-status-badge ${styles[status]}`}
      aria-live="polite"
    >
      {labels[status]}
    </span>
  );
};

interface ChecklistRowProps {
  label: string;
  value: boolean | undefined;
  id: string;
}

const ChecklistRow: React.FC<ChecklistRowProps> = ({ label, value, id }) => (
  <div id={id} className="vme-checklist-row">
    <span className="vme-checklist-icon">{value === true ? '✅' : value === false ? '❌' : '—'}</span>
    <span className="vme-checklist-label">{label}</span>
  </div>
);

interface WebCodecsFlagsTableProps {
  flags: WebCodecsCapabilityFlags;
}

const WebCodecsFlagsTable: React.FC<WebCodecsFlagsTableProps> = ({ flags }) => (
  <div id="vme-webcodecs-flags" className="vme-section">
    <h3 className="vme-section-title">Browser WebCodecs API Presence</h3>
    <p className="vme-section-subtitle">
      Capability detection only — no codec operations were performed.
    </p>
    <div className="vme-checklist">
      <ChecklistRow id="vme-flag-videodecoder" label="VideoDecoder" value={flags.videoDecoder} />
      <ChecklistRow id="vme-flag-videoencoder" label="VideoEncoder" value={flags.videoEncoder} />
      <ChecklistRow id="vme-flag-audiodecoder" label="AudioDecoder" value={flags.audioDecoder} />
      <ChecklistRow id="vme-flag-audioencoder" label="AudioEncoder" value={flags.audioEncoder} />
      <ChecklistRow id="vme-flag-videoframe" label="VideoFrame" value={flags.videoFrame} />
      <ChecklistRow id="vme-flag-audiodata" label="AudioData" value={flags.audioData} />
    </div>
  </div>
);

interface CapabilityProfilePanelProps {
  result: VmeSmokeTestResult;
}

const CapabilityProfilePanel: React.FC<CapabilityProfilePanelProps> = ({ result }) => {
  const profile = result.capabilityProfile;

  return (
    <div id="vme-capability-panel" className="vme-section">
      <h3 className="vme-section-title">VME Capability Profile</h3>
      <div className="vme-checklist">
        <ChecklistRow
          id="vme-cap-webcodecs"
          label="WebCodecs (VME detected)"
          value={profile?.hasWebCodecs}
        />
        <ChecklistRow
          id="vme-cap-webworkers"
          label="Web Workers"
          value={profile?.hasWebWorkers}
        />
        <ChecklistRow
          id="vme-cap-offscreencanvas"
          label="OffscreenCanvas"
          value={profile?.hasOffscreenCanvas}
        />
        <ChecklistRow
          id="vme-cap-wasm"
          label="WebAssembly"
          value={profile?.hasWasm}
        />
      </div>
      {profile && (
        <div className="vme-profile-meta">
          {profile.cpuCores !== undefined && (
            <span className="vme-meta-chip">CPU Cores: {profile.cpuCores}</span>
          )}
          {profile.memoryBudgetMb !== undefined && (
            <span className="vme-meta-chip">Memory Budget: {profile.memoryBudgetMb} MB</span>
          )}
          {profile.hardwareAcceleration && (
            <span className="vme-meta-chip">HW Accel: {profile.hardwareAcceleration}</span>
          )}
          {profile.networkType && (
            <span className="vme-meta-chip">Network: {profile.networkType}</span>
          )}
        </div>
      )}
      {profile && profile.supportedEncoders.length > 0 && (
        <div className="vme-codec-list">
          <span className="vme-codec-label">Supported Encoders:</span>
          {profile.supportedEncoders.map((enc) => (
            <span key={enc} className="vme-meta-chip">{enc}</span>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

const VmeEngineTest: React.FC = () => {
  const [status, setStatus] = useState<TestStatus>('idle');
  const [result, setResult] = useState<VmeSmokeTestResult | null>(null);

  const handleRunTest = useCallback(async () => {
    setStatus('running');
    setResult(null);

    const testResult = await runVmeSmokeTest();
    setResult(testResult);
    setStatus(testResult.success ? 'success' : 'error');
  }, []);

  return (
    <>
      <style>{VME_TEST_STYLES}</style>
      <div id="vme-engine-test-panel" className="vme-panel" role="region" aria-label="VME Engine Test">

        {/* Dev-only warning banner */}
        <div id="vme-dev-banner" className="vme-dev-banner" role="note">
          🛠️ <strong>Development test only</strong> — existing video processing is unchanged.
          This panel tests the VME package import chain in isolation.
        </div>

        {/* Header */}
        <div className="vme-header">
          <div className="vme-header-title-row">
            <span className="vme-icon" aria-hidden="true">🎬</span>
            <h2 id="vme-panel-title" className="vme-title">VME Engine Test</h2>
          </div>
          <p className="vme-subtitle">
            @universal-media-engine/media-engine · Integration Smoke Test
          </p>
        </div>

        {/* Status */}
        <div className="vme-status-row">
          <span className="vme-status-label">Status:</span>
          <StatusBadge status={status} />
        </div>

        {/* Engine info (shown once package is importable) */}
        {result?.engineInfo && (
          <div id="vme-engine-info" className="vme-engine-info">
            <span className="vme-meta-chip">
              {result.engineInfo.name} v{result.engineInfo.version}
            </span>
          </div>
        )}

        {/* Action button */}
        <button
          id="vme-init-button"
          className={`vme-button ${status === 'running' ? 'vme-button-loading' : ''}`}
          onClick={handleRunTest}
          disabled={status === 'running'}
          type="button"
          aria-busy={status === 'running'}
        >
          {status === 'running' ? '⏳ Initializing…' : '▶ Initialize VME Engine'}
        </button>

        {/* Result message */}
        {result && (
          <div
            id="vme-result-message"
            className={`vme-result-message ${result.success ? 'vme-result-success' : 'vme-result-error'}`}
            role="alert"
          >
            {result.success ? '✅ SUCCESS' : '❌ ERROR'}
            <p className="vme-result-detail">{result.message}</p>
          </div>
        )}

        {/* Error detail */}
        {result && !result.success && result.error && (
          <div id="vme-error-detail" className="vme-error-box">
            <p className="vme-error-title">Error Details</p>
            {result.error.isVmeError && (
              <>
                <p><strong>Category:</strong> {result.error.category}</p>
                <p><strong>Code:</strong> {result.error.code}</p>
              </>
            )}
            <p><strong>Message:</strong> {result.error.message}</p>
          </div>
        )}

        {/* Checklist (always shown after first run) */}
        {result && (
          <div id="vme-checklist-panel" className="vme-section">
            <h3 className="vme-section-title">Test Steps</h3>
            <div className="vme-checklist">
              <ChecklistRow
                id="vme-step-import"
                label="Package importable (getEngineInfo)"
                value={result.packageImportable}
              />
              <ChecklistRow
                id="vme-step-engine"
                label="MediaEngine.createDefaultBrowserEngine()"
                value={result.engineCreated}
              />
              <ChecklistRow
                id="vme-step-capability"
                label="BrowserCapabilityDetector.detect()"
                value={result.capabilityDetectionRan}
              />
            </div>
          </div>
        )}

        {/* WebCodecs flags (always shown after first run) */}
        {result && (
          <WebCodecsFlagsTable flags={result.webCodecsFlags} />
        )}

        {/* Full capability profile (only on success) */}
        {result?.success && result.capabilityProfile && (
          <CapabilityProfilePanel result={result} />
        )}

        {/* Footer */}
        <div className="vme-footer">
          No video was processed. No existing compression was changed.
        </div>
      </div>
    </>
  );
};

// ─── Inline styles (scoped, no Tailwind classes used here to keep isolation) ──

const VME_TEST_STYLES = `
  .vme-panel {
    font-family: 'Inter', system-ui, -apple-system, sans-serif;
    background: #0f172a;
    border: 1px solid #1e3a5f;
    border-radius: 16px;
    padding: 24px;
    max-width: 640px;
    margin: 0 auto;
    color: #e2e8f0;
    box-shadow: 0 4px 32px rgba(0,0,0,0.5);
  }
  .vme-dev-banner {
    background: #7c2d12;
    border: 1px solid #c2410c;
    border-radius: 8px;
    padding: 10px 14px;
    font-size: 13px;
    margin-bottom: 20px;
    color: #fed7aa;
    line-height: 1.5;
  }
  .vme-header { margin-bottom: 20px; }
  .vme-header-title-row { display: flex; align-items: center; gap: 10px; }
  .vme-icon { font-size: 24px; }
  .vme-title { font-size: 20px; font-weight: 700; color: #f1f5f9; margin: 0; }
  .vme-subtitle { font-size: 12px; color: #64748b; margin: 4px 0 0 34px; font-family: monospace; }
  .vme-status-row { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .vme-status-label { font-size: 13px; font-weight: 600; color: #94a3b8; }
  .vme-status-badge { font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 20px; }
  .vme-badge-idle { background: #1e293b; color: #64748b; border: 1px solid #334155; }
  .vme-badge-running { background: #172554; color: #93c5fd; border: 1px solid #1e40af; animation: vme-pulse 1s ease-in-out infinite; }
  .vme-badge-success { background: #14532d; color: #86efac; border: 1px solid #166534; }
  .vme-badge-error { background: #450a0a; color: #fca5a5; border: 1px solid #7f1d1d; }
  @keyframes vme-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.6; } }
  .vme-engine-info { margin-bottom: 14px; }
  .vme-button {
    background: linear-gradient(135deg, #1d4ed8 0%, #0ea5e9 100%);
    color: #fff;
    border: none;
    border-radius: 10px;
    padding: 10px 22px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 0.2s, transform 0.15s;
    width: 100%;
    margin-bottom: 16px;
  }
  .vme-button:hover:not(:disabled) { opacity: 0.9; transform: translateY(-1px); }
  .vme-button:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
  .vme-result-message {
    border-radius: 10px;
    padding: 14px 16px;
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 16px;
  }
  .vme-result-success { background: #14532d; color: #86efac; border: 1px solid #166534; }
  .vme-result-error { background: #450a0a; color: #fca5a5; border: 1px solid #7f1d1d; }
  .vme-result-detail { font-weight: 400; margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: inherit; opacity: 0.9; }
  .vme-error-box {
    background: #1c1917;
    border: 1px solid #44403c;
    border-radius: 8px;
    padding: 12px 14px;
    font-size: 12px;
    margin-bottom: 16px;
    color: #d4d4d8;
    line-height: 1.7;
  }
  .vme-error-title { font-weight: 700; color: #fca5a5; margin: 0 0 6px; }
  .vme-section { background: #1e293b; border-radius: 10px; padding: 14px; margin-bottom: 14px; }
  .vme-section-title { font-size: 13px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; margin: 0 0 6px; }
  .vme-section-subtitle { font-size: 11px; color: #475569; margin: 0 0 10px; }
  .vme-checklist { display: flex; flex-direction: column; gap: 6px; }
  .vme-checklist-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
  .vme-checklist-icon { font-size: 14px; width: 20px; text-align: center; }
  .vme-checklist-label { color: #cbd5e1; }
  .vme-profile-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .vme-codec-list { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }
  .vme-codec-label { font-size: 11px; color: #64748b; }
  .vme-meta-chip { background: #0f172a; color: #7dd3fc; border: 1px solid #164e63; border-radius: 20px; padding: 2px 8px; font-size: 11px; font-family: monospace; }
  .vme-footer { text-align: center; font-size: 11px; color: #334155; margin-top: 8px; padding-top: 14px; border-top: 1px solid #1e293b; }
`;

export default VmeEngineTest;
