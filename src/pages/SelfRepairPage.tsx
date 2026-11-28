import React, { useState, useEffect } from 'react';
import { Wrench, CheckCircle, AlertTriangle, GitBranch, Play, Terminal, Shield } from 'lucide-react';

export const SelfRepairPage: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [diagnosis, setDiagnosis] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [checkpointTag, setCheckpointTag] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const fetchStatus = async () => {
    try {
      const res = await fetch('/api/platform/repair/status');
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history || []);
      }
    } catch {
      // Offline fallback
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleRunDiagnosis = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/platform/repair/diagnose', { method: 'POST' });
      const data = await res.json();
      setDiagnosis(res.ok ? data : { hasErrors: true, typeErrors: [data.error || `HTTP ${res.status}`], buildErrors: [], testErrors: [] });
    } catch (err: any) {
      setDiagnosis({ hasErrors: true, typeErrors: [err.message], buildErrors: [], testErrors: [] });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCheckpoint = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/platform/repair/checkpoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: checkpointTag || 'manual_checkpoint' }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setActionMessage(data.error || 'No checkpoint was created.');
      } else {
        setActionMessage(`Checkpoint created: ${data.tag}`);
        setCheckpointTag('');
        void fetchStatus();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/5 to-transparent p-6 border border-blue-500/20 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-500/20">
            <Wrench className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0D0303]">Autonomous Self-Repair Center</h1>
            <p className="text-sm text-neutral-500">
              Source code inspection, automated TypeScript/build diagnosis, Git checkpoints, and verification.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleRunDiagnosis}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-all shadow-md"
          >
            <Play className="h-4 w-4" /> Run Full Diagnostics
          </button>
          <button
            type="button"
            disabled
            title="Safe file-level rollback is not implemented."
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-100 text-neutral-500 border border-neutral-200 font-medium text-sm cursor-not-allowed"
          >
            <Shield className="h-4 w-4 text-amber-500" /> Rollback unavailable
          </button>
        </div>
      </div>

      {actionMessage && (
        <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {actionMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Diagnostic Results Card */}
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <Terminal className="h-4 w-4 text-blue-600" /> Project Health Diagnosis
            </h2>

            {!diagnosis ? (
              <p className="text-sm text-neutral-500 py-6 text-center">
                Click "Run Full Diagnostics" to inspect TypeScript errors, build outputs, and automated test suites.
              </p>
            ) : (
              <div className="space-y-4">
                <div className={`p-4 rounded-xl flex items-center justify-between border ${
                  diagnosis.hasErrors ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}>
                  <div className="flex items-center gap-3">
                    {diagnosis.hasErrors ? <AlertTriangle className="h-5 w-5 text-amber-600" /> : <CheckCircle className="h-5 w-5 text-emerald-600" />}
                    <span className="font-semibold text-sm">
                      {diagnosis.hasErrors ? 'Issues Detected Across Repositories' : 'All TypeScript and Automated Test Suites Passing Cleanly'}
                    </span>
                  </div>
                </div>

                {diagnosis.typeErrors?.length > 0 && (
                  <div className="p-3 bg-neutral-900 rounded-xl font-mono text-xs text-rose-400 space-y-1">
                    <p className="text-neutral-400 font-semibold mb-1">TypeScript Compiler Output:</p>
                    {diagnosis.typeErrors.map((err: string, i: number) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}

                {diagnosis.checks && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Live subsystem checks</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        ['Backend', diagnosis.checks.backend?.status],
                        ['Python worker', diagnosis.checks.pythonWorker?.status],
                        ['Sandbox', diagnosis.checks.pythonWorker?.sandboxAvailable ? 'available' : 'unavailable'],
                        ['Browser automation', diagnosis.checks.browserAutomation?.status],
                        ['Computer', diagnosis.checks.computer?.status],
                        ['AI providers', `${(diagnosis.checks.providers || []).filter((p: any) => p.status === 'connected').length}/${(diagnosis.checks.providers || []).length} connected`],
                        ['MCP servers', `${(diagnosis.checks.mcpServers || []).filter((s: any) => s.status === 'connected').length}/${(diagnosis.checks.mcpServers || []).length} connected`],
                      ].map(([label, status]) => (
                        <div key={label} className="flex justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs">
                          <span className="text-neutral-600">{label}</span>
                          <span className="font-semibold text-neutral-900">{status || 'unknown'}</span>
                        </div>
                      ))}
                    </div>
                    {diagnosis.checks.pythonWorker?.sandboxMessage && (
                      <p className="text-xs text-amber-700">{diagnosis.checks.pythonWorker.sandboxMessage}</p>
                    )}
                    {diagnosis.repair?.suggestedActions?.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-neutral-700">Suggested next steps (not applied)</p>
                        <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-neutral-600">
                          {diagnosis.repair.suggestedActions.map((action: string, index: number) => (
                            <li key={index}>{action}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Git Checkpoints */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-blue-600" /> Create Git Checkpoint
            </h2>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Checkpoint label (e.g. before_auth_refactor)"
                value={checkpointTag}
                onChange={(e) => setCheckpointTag(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 px-3 py-2 text-xs focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                onClick={handleCreateCheckpoint}
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-neutral-900 text-white font-medium text-xs hover:bg-neutral-800"
              >
                Save Safe Checkpoint
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
