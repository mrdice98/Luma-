import React, { useState, useEffect } from 'react';
import {
  Monitor,
  Play,
  Pause,
  AlertOctagon,
  Camera,
  Terminal,
  Shield,
  RefreshCw,
  CheckCircle,
  Eye,
  Sliders,
  Sparkles,
} from 'lucide-react';

export const ComputerControlPage: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<any>({
    status: 'unavailable',
    currentApp: 'Unknown',
    currentTitle: '',
    inspectionError: undefined,
    activityFeed: [],
    permissions: {
      readOnly: true,
      normalInteraction: true,
      fileOperations: true,
      terminalOperations: true,
      sensitiveOperations: false,
    },
    emergencyStopped: false,
  });
  const [psCommand, setPsCommand] = useState('');
  const [psOutput, setPsOutput] = useState<{ stdout: string; stderr: string; exitCode: number } | null>(null);
  const [actionError, setActionError] = useState('');

  const fetchState = async () => {
    try {
      const res = await fetch('/api/platform/computer/state');
      if (res.ok) {
        const data = await res.json();
        setState(data);
      } else {
        setState((prev: any) => ({ ...prev, status: 'unavailable', inspectionError: `HTTP ${res.status}` }));
      }
    } catch (err) {
      setState((prev: any) => ({
        ...prev,
        status: 'unavailable',
        inspectionError: err instanceof Error ? err.message : 'Computer-use service unavailable.',
      }));
    }
  };

  useEffect(() => {
    fetchState();
    const interval = setInterval(fetchState, 3000);
    return () => clearInterval(interval);
  }, []);

  const handleEmergencyStop = async () => {
    setLoading(true);
    try {
      await fetch('/api/platform/computer/emergency-stop', { method: 'POST' });
      await fetchState();
    } finally {
      setLoading(false);
    }
  };

  const handleResume = async () => {
    setLoading(true);
    try {
      await fetch('/api/platform/computer/resume', { method: 'POST' });
      await fetchState();
    } finally {
      setLoading(false);
    }
  };

  const handleScreenshot = async () => {
    setLoading(true);
    setActionError('');
    try {
      const res = await fetch('/api/platform/computer/screenshot', { method: 'POST' });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data.error || `Screenshot failed (HTTP ${res.status}).`);
      }
      await fetchState();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Screenshot failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunPS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!psCommand.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/platform/computer/powershell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: psCommand }),
      });
      const data = await res.json();
      setPsOutput(data);
      await fetchState();
    } catch (err: any) {
      setPsOutput({ stdout: '', stderr: err.message, exitCode: 1 });
    } finally {
      setLoading(false);
    }
  };

  const togglePermission = async (key: string) => {
    const updated = { ...state.permissions, [key]: !state.permissions[key] };
    try {
      await fetch('/api/platform/computer/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      setState((prev: any) => ({ ...prev, permissions: updated }));
    } catch {
      // Ignored
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-orange-500/10 via-amber-500/5 to-transparent p-6 border border-orange-500/20 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#FF5A1F] text-white shadow-lg shadow-orange-500/20">
            <Monitor className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#0D0303]">Computer Control Center</h1>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                state.emergencyStopped
                  ? 'bg-red-100 text-red-800 border border-red-200'
                  : state.status !== 'unavailable' && !state.inspectionError
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border border-amber-200'
              }`}>
                {state.emergencyStopped ? 'HALTED' : state.status !== 'unavailable' && !state.inspectionError ? 'CONNECTED' : 'UNAVAILABLE'}
              </span>
            </div>
            <p className="text-sm text-neutral-500">
              Windows UI Automation, active screen capture, PowerShell runtime, and desktop interaction.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {state.emergencyStopped ? (
            <button
              onClick={handleResume}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-all shadow-md"
            >
              <Play className="h-4 w-4" /> Resume Control
            </button>
          ) : (
            <button
              onClick={handleEmergencyStop}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm transition-all shadow-lg shadow-red-600/30 animate-pulse"
            >
              <AlertOctagon className="h-4 w-4" /> EMERGENCY STOP
            </button>
          )}
          <button
            onClick={handleScreenshot}
            disabled={loading || state.emergencyStopped}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-200 font-medium text-sm transition-all shadow-sm"
          >
            <Camera className="h-4 w-4 text-[#FF5A1F]" /> Capture Screen
          </button>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {/* Main Grid: Status & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Desktop Telemetry & Action Feed */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <Eye className="h-4 w-4 text-[#FF5A1F]" /> Active Application Context
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Foreground Process</span>
                <p className="text-lg font-bold text-neutral-800 mt-1">{state.currentApp || 'Desktop'}</p>
              </div>
              <div className="p-4 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Window Title</span>
                <p className="text-sm font-medium text-neutral-700 mt-1 truncate">{state.currentTitle || 'No active window title available'}</p>
              </div>
            </div>

            {state.lastScreenshotPath && (
              <div className="pt-2">
                <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block mb-2">Live Viewport Preview</span>
                <div className="relative rounded-xl overflow-hidden border border-neutral-200 bg-neutral-900 aspect-video max-h-72 flex items-center justify-center">
                  <img src={state.lastScreenshotPath} alt="Desktop Viewport" className="w-full h-full object-contain" />
                </div>
              </div>
            )}
          </div>

          {/* PowerShell Terminal Runner */}
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#FF5A1F]" /> Host PowerShell
            </h2>
            <p className="text-xs text-amber-700">
              Disabled: this Windows host has no verified execution sandbox. Use the approved CLI runner only when its isolated container is available.
            </p>
            <form onSubmit={handleRunPS} className="flex gap-2">
              <input
                type="text"
                placeholder="Get-Process | Select-Object -First 5"
                value={psCommand}
                onChange={(e) => setPsCommand(e.target.value)}
                disabled
                className="flex-1 rounded-xl border border-neutral-200 px-4 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/30"
              />
              <button
                type="submit"
                disabled
                className="px-5 py-2.5 rounded-xl bg-[#0D0303] text-white text-sm font-semibold hover:bg-neutral-800 transition-colors"
              >
                Execute
              </button>
            </form>

            {psOutput && (
              <div className="rounded-xl bg-neutral-900 p-4 font-mono text-xs text-neutral-100 space-y-2 overflow-x-auto max-h-60">
                {psOutput.stdout && <pre className="text-emerald-400">{psOutput.stdout}</pre>}
                {psOutput.stderr && <pre className="text-rose-400">{psOutput.stderr}</pre>}
                <div className="text-neutral-500 pt-1 text-[11px]">Exit Code: {psOutput.exitCode}</div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Security & Permissions */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#FF5A1F]" /> Control Permissions
            </h2>
            <div className="space-y-3">
              {[
                { key: 'readOnly', label: 'Read Screen & Files', desc: 'Inspect visible UI and directories' },
                { key: 'normalInteraction', label: 'Mouse & Keyboard', desc: 'Clicks, navigation, and text entry' },
                { key: 'fileOperations', label: 'File Operations', desc: 'Create, update, and manage files' },
                { key: 'terminalOperations', label: 'PowerShell Terminal', desc: 'Execute approved CLI scripts' },
                { key: 'sensitiveOperations', label: 'Sensitive Actions', desc: 'Software installs and system changes' },
              ].map(({ key, label, desc }) => (
                <div key={key} className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 border border-neutral-100">
                  <div className="pr-2">
                    <p className="text-xs font-semibold text-neutral-800">{label}</p>
                    <p className="text-[11px] text-neutral-500">{desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.permissions[key]}
                    onChange={() => togglePermission(key)}
                    className="h-4 w-4 text-[#FF5A1F] rounded border-neutral-300 focus:ring-[#FF5A1F]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Activity Feed */}
          <div className="rounded-2xl bg-white p-6 border border-black/10 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#FF5A1F]" /> Desktop Action Log
            </h2>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {state.activityFeed?.length === 0 ? (
                <p className="text-xs text-neutral-400 py-4 text-center">No desktop actions recorded yet.</p>
              ) : (
                state.activityFeed.map((entry: any, i: number) => (
                  <div key={i} className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-100 text-xs">
                    <div className="flex justify-between items-center text-neutral-400 text-[10px] mb-1">
                      <span className="font-semibold text-neutral-700">{entry.action}</span>
                      <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-neutral-600 break-words">{entry.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
